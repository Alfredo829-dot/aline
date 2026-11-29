// Aline — voz: TTS neural Piper en el navegador (español) y STT gratis.
// NUNCA usa speechSynthesis (la voz del sistema).
// ElevenLabs y Deepgram son opcionales (BYOK en localStorage).
// Groq Whisper reutiliza la misma key de Groq del chat, si está.

const PIPER_WASM = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const ONNX_WASM = 'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/';
const VOICE_PRIMARY = {
  id: 'es_AR-daniela-high',
  label: 'Daniela (español, femenina)',
  url: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_AR/daniela/high/es_AR-daniela-high.onnx',
  speakerId: null
};
const VOICE_FALLBACK = {
  id: 'es_ES-sharvard-medium',
  label: 'Sharvard F (español, femenina)',
  url: 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx',
  speakerId: 1
};

function pcm2wav(pcm, channels, sampleRate) {
  const dataLen = pcm.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF');
  v.setUint32(4, 36 + dataLen, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, dataLen, true);
  let off = 44;
  for (let i = 0; i < pcm.length; i++, off += 2) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

async function cachedFetch(url, onProg) {
  const cache = await caches.open('aline-piper-v1');
  let res = await cache.match(url);
  if (!res) {
    const fresh = await fetch(url);
    if (!fresh.ok) throw new Error('No se pudo descargar la voz (' + fresh.status + ')');
    if (onProg && fresh.body) {
      const total = Number(fresh.headers.get('content-length') || 0);
      const reader = fresh.body.getReader();
      const chunks = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        if (total) onProg(loaded / total);
      }
      res = new Response(new Blob(chunks), { headers: { 'Content-Type': fresh.headers.get('Content-Type') || 'application/octet-stream' } });
      await cache.put(url, res.clone());
    } else {
      await cache.put(url, fresh.clone());
      res = fresh;
    }
  }
  return res;
}

const ALINE_VOZ = {
  audio: null,
  analyser: null,
  audioCtx: null,
  sourceNode: null,
  listening: false,
  rec: null,
  mediaStream: null,
  mediaRecorder: null,
  _piperReady: null,
  _ort: null,
  _phonemize: null,
  _session: null,
  _cfg: null,
  _voice: null,

  enabled() {
    return localStorage.getItem('aline-voz') !== 'no';
  },

  elevenKey() { return (localStorage.getItem('aline-eleven-key') || '').trim(); },
  elevenVoice() { return (localStorage.getItem('aline-eleven-voice') || '').trim(); },
  deepgramKey() { return (localStorage.getItem('aline-deepgram-key') || '').trim(); },
  groqKey() {
    const provider = localStorage.getItem('aline-provider') || 'groq';
    const key = (localStorage.getItem('aline-api') || '').trim();
    if (key && key !== '••••••••' && (provider === 'groq' || /api\.groq\.com/.test(localStorage.getItem('aline-endpoint') || ''))) return key;
    return key && provider === 'groq' ? key : (provider === 'groq' ? key : '');
  },

  setStatus(text) {
    if (window.ALINE_VRM && ALINE_VRM.setStatus) ALINE_VRM.setStatus(text);
  },

  stop() {
    if (this.audio) {
      try { this.audio.pause(); } catch (e) { /* ignore */ }
      this.audio = null;
    }
    if (window.ALINE_VRM) ALINE_VRM.resetLip();
  },

  async speak(text) {
    if (!this.enabled()) return;
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    this.stop();
    try {
      let blob;
      if (this.elevenKey()) {
        blob = await this._eleven(clean);
      } else {
        this.setStatus('Cargando voz neural…');
        blob = await this._piper(clean);
      }
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this.audio = audio;
      audio.addEventListener('ended', () => {
        URL.revokeObjectURL(url);
        if (window.ALINE_VRM) ALINE_VRM.resetLip();
        this.setStatus('3D lista');
      });
      this._hookLipSync(audio);
      await audio.play();
      this.setStatus('Hablando…');
    } catch (e) {
      console.warn('TTS', e);
      this.setStatus('No pude cargar la voz neural. ' + (e && e.message ? e.message : ''));
      // Nunca caer a speechSynthesis.
    }
  },

  async _eleven(text) {
    const voice = this.elevenVoice() || '21m00Tcm4TlvDq8ikWAM';
    const r = await fetch('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(voice), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': this.elevenKey(),
        'Accept': 'audio/mpeg'
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.45, similarity_boost: 0.75, style: 0.2 }
      })
    });
    if (!r.ok) {
      let detail = '';
      try { detail = (await r.json()).detail || ''; } catch (e) { /* ignore */ }
      throw new Error('ElevenLabs ' + r.status + (detail ? ': ' + JSON.stringify(detail).slice(0, 180) : ''));
    }
    return await r.blob();
  },

  async _piper(text) {
    const voices = [VOICE_PRIMARY, VOICE_FALLBACK];
    let lastErr;
    for (const voice of voices) {
      try {
        return await this._piperWith(voice, text);
      } catch (e) {
        lastErr = e;
        console.warn('Piper', voice.id, e);
        this._session = null;
        this._cfg = null;
        this._voice = null;
      }
    }
    throw lastErr || new Error('Piper no disponible');
  },

  async _ensureOrt() {
    if (this._ort) return this._ort;
    const ort = await import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/ort.bundle.min.mjs');
    ort.env.allowLocalModels = false;
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = ONNX_WASM;
    this._ort = ort;
    return ort;
  },

  async _phonemes(espeakVoice, text) {
    if (!this._phonemize) {
      const mod = await import(PIPER_WASM + '.js');
      const factory = mod.default || mod.createPiperPhonemize || mod;
      this._phonemize = factory;
    }
    const input = JSON.stringify([{ text: text }]);
    return await new Promise(async (resolve, reject) => {
      try {
        const phonemizer = await this._phonemize({
          print: (data) => {
            try { resolve(JSON.parse(data).phoneme_ids); }
            catch (e) { reject(e); }
          },
          printErr: (msg) => { reject(new Error(String(msg))); },
          locateFile: (url) => {
            if (url.endsWith('.wasm')) return PIPER_WASM + '.wasm';
            if (url.endsWith('.data')) return PIPER_WASM + '.data';
            return url;
          }
        });
        phonemizer.callMain(['-l', espeakVoice, '--input', input, '--espeak_data', '/espeak-ng-data']);
      } catch (e) { reject(e); }
    });
  },

  async _piperWith(voice, text) {
    const ort = await this._ensureOrt();
    if (!this._session || this._voice !== voice.id) {
      this.setStatus('Descargando voz neural (solo la primera vez)…');
      const cfgRes = await cachedFetch(voice.url + '.json');
      this._cfg = JSON.parse(await cfgRes.text());
      const modelRes = await cachedFetch(voice.url, (p) => {
        this.setStatus('Descargando voz neural… ' + Math.round(p * 100) + '%');
      });
      const buf = await modelRes.arrayBuffer();
      this._session = await ort.InferenceSession.create(buf);
      this._voice = voice.id;
    }
    const cfg = this._cfg;
    const ids = await this._phonemes(cfg.espeak.voice, text);
    const scales = new ort.Tensor('float32', [
      cfg.inference.noise_scale, cfg.inference.length_scale, cfg.inference.noise_w
    ]);
    const feeds = {
      input: new ort.Tensor('int64', ids, [1, ids.length]),
      input_lengths: new ort.Tensor('int64', [ids.length]),
      scales
    };
    const sid = voice.speakerId;
    if (sid != null && cfg.speaker_id_map && Object.keys(cfg.speaker_id_map).length) {
      feeds.sid = new ort.Tensor('int64', [sid]);
    } else if (cfg.speaker_id_map && Object.keys(cfg.speaker_id_map).length) {
      feeds.sid = new ort.Tensor('int64', [0]);
    }
    const { output } = await this._session.run(feeds);
    const pcm = output.data;
    return pcm2wav(pcm, 1, cfg.audio.sample_rate);
  },

  _hookLipSync(audio) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.audioCtx || this.audioCtx.state === 'closed') this.audioCtx = new AC();
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
      if (this.sourceNode) {
        try { this.sourceNode.disconnect(); } catch (e) { /* ignore */ }
      }
      const src = this.audioCtx.createMediaElementSource(audio);
      this.sourceNode = src;
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      analyser.connect(this.audioCtx.destination);
      this.analyser = analyser;
      const data = new Uint8Array(analyser.frequencyBinCount);
      const step = () => {
        if (!this.audio || this.audio.paused || this.audio.ended) {
          if (window.ALINE_VRM) ALINE_VRM.resetLip();
          return;
        }
        analyser.getByteFrequencyData(data);
        let sum = 0;
        const mid = Math.min(24, data.length);
        for (let i = 0; i < mid; i++) sum += data[i];
        const energy = (sum / mid) / 255;
        if (window.ALINE_VRM) ALINE_VRM.setLip(Math.min(1, energy * 1.8));
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    } catch (e) {
      console.warn('lipsync', e);
    }
  },

  // STT: primero el reconocedor del navegador (sin pitido nuestro).
  // Si no hay, Groq Whisper con la misma key. Deepgram solo si hay key opcional.
  canListen() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition || this.groqKey() || this.deepgramKey());
  },

  async toggleListen(onText) {
    if (this.listening) { this.stopListen(); return; }
    await this.startListen(onText);
  },

  async startListen(onText) {
    if (this.listening) return;
    this.stop();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      const rec = new SR();
      rec.lang = 'es-MX';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        this.listening = true;
        this.setStatus('Escuchando…');
        const btn = document.getElementById('micBtn');
        if (btn) btn.classList.add('listening');
      };
      rec.onerror = async (ev) => {
        this.stopListen();
        if (ev && (ev.error === 'not-allowed' || ev.error === 'service-not-allowed')) {
          this.setStatus('Sin permiso de micrófono');
          return;
        }
        // Si el reconocedor del navegador falla, intenta Groq/Deepgram.
        if (this.groqKey() || this.deepgramKey()) {
          try { await this._recordAndTranscribe(onText); } catch (e) {
            this.setStatus('Mic error: ' + (e.message || ev.error || ''));
          }
        } else {
          this.setStatus('Mic error: ' + (ev.error || 'desconocido'));
        }
      };
      rec.onend = () => this.stopListen();
      rec.onresult = (ev) => {
        let finalTxt = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) finalTxt += ev.results[i][0].transcript;
        }
        const t = finalTxt.trim();
        if (t && onText) onText(t);
      };
      this.rec = rec;
      rec.start();
      return;
    }
    if (this.groqKey() || this.deepgramKey()) {
      await this._recordAndTranscribe(onText);
      return;
    }
    throw new Error('Tu navegador no soporta dictado. Abre el sitio en Chrome del celular, o pega tu key de Groq en Ajustes.');
  },

  stopListen() {
    this.listening = false;
    const btn = document.getElementById('micBtn');
    if (btn) btn.classList.remove('listening');
    try { if (this.rec) this.rec.stop(); } catch (e) { /* ignore */ }
    this.rec = null;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try { this.mediaRecorder.stop(); } catch (e) { /* ignore */ }
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.setStatus && window.ALINE_VRM && ALINE_VRM.ready) this.setStatus('3D lista');
  },

  async _recordAndTranscribe(onText) {
    // MediaRecorder, SIN conectar el micrófono a los altavoces (evita el pitido).
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.mediaStream = stream;
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
      : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    this.mediaRecorder = rec;
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    this.listening = true;
    const btn = document.getElementById('micBtn');
    if (btn) btn.classList.add('listening');
    this.setStatus('Escuchando… suelta el mic para enviar');
    const stopped = new Promise((resolve, reject) => {
      rec.onstop = () => resolve();
      rec.onerror = (e) => reject(e.error || new Error('grabación'));
    });
    rec.start();
    // Si el usuario toca de nuevo, toggleListen llama stopListen y cierra el recorder.
    // También cortamos a los 8 s para no dejar el mic abierto.
    const cap = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 8000);
    await stopped;
    clearTimeout(cap);
    stream.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    this.listening = false;
    if (btn) btn.classList.remove('listening');
    const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
    if (blob.size < 1000) { this.setStatus('No se oyó nada'); return; }
    this.setStatus('Transcribiendo…');
    const text = await this._transcribe(blob);
    if (text && onText) onText(text);
  },

  async _transcribe(blob) {
    if (this.deepgramKey()) {
      const r = await fetch('https://api.deepgram.com/v1/listen?language=es&model=nova-2&smart_format=true', {
        method: 'POST',
        headers: { 'Authorization': 'Token ' + this.deepgramKey(), 'Content-Type': blob.type || 'audio/webm' },
        body: blob
      });
      if (!r.ok) throw new Error('Deepgram ' + r.status);
      const j = await r.json();
      const t = (((j.results || {}).channels || [])[0] || {}).alternatives || [];
      return ((t[0] && t[0].transcript) || '').trim();
    }
    const key = this.groqKey();
    if (!key) throw new Error('Sin key para transcribir');
    const fd = new FormData();
    fd.append('file', blob, 'audio.webm');
    fd.append('model', 'whisper-large-v3');
    fd.append('language', 'es');
    const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + key },
      body: fd
    });
    if (!r.ok) {
      let detail = '';
      try { detail = (await r.json()).error?.message || ''; } catch (e) { /* ignore */ }
      throw new Error('Groq Whisper ' + r.status + (detail ? ': ' + detail : ''));
    }
    const j = await r.json();
    return (j.text || '').trim();
  }
};

window.ALINE_VOZ = ALINE_VOZ;
window.dispatchEvent(new CustomEvent('aline-voz-ready'));
