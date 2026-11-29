// Aline — lógica del simulador. Código original, sin copiar de otros repos.
// Avatar 3D VRM (sin vídeos). Chat, skills, BYOK y voz neural.
(function () {
  const $ = (s) => document.querySelector(s);
  const chatLog = $("#chatLog");
  const input = $("#chatInput");
  const sendBtn = $("#sendBtn");
  const animButtons = $("#animButtons");
  const animName = $("#animName");
  const animDesc = $("#animDesc");
  const gate = $("#gate");
  const app = $("#app");
  const ageCheck = $("#ageCheck");
  const enterBtn = $("#enterBtn");

  let current = "idle-guino";

  // --- Bloqueo con contraseña (solo el hash SHA-256 en el código, nunca la contraseña en texto) ---
  // Hash de la contraseña elegida por el usuario el 2026-11-28.
  const ALINE_PASS_HASH = "2875f3ad075f7a1e3cb9f4ed19e7b7f4021fb46f6507b1feaae052f1f67858ac";
  const lockEl = $("#lock");
  const lockInput = $("#lockInput");
  const lockBtn = $("#lockBtn");
  const lockMsg = $("#lockMsg");
  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  function startGate() {
    const saved = localStorage.getItem("aline-18");
    if (saved === "si") { showApp(); } else { gate.classList.remove("hidden"); }
  }
  function unlock() {
    localStorage.setItem("aline-unlocked", "si");
    lockEl.classList.add("hidden");
    startGate();
  }
  async function tryUnlock() {
    if (!crypto.subtle) { lockMsg.textContent = "Este navegador no soporta el bloqueo, abre el sitio por https."; return; }
    const hash = await sha256Hex(lockInput.value);
    if (hash === ALINE_PASS_HASH) { lockMsg.textContent = ""; unlock(); }
    else { lockMsg.textContent = "Contraseña incorrecta."; lockInput.value = ""; lockInput.focus(); }
  }
  // Si el HTML en caché es viejo y no trae la pantalla de bloqueo, no romper
  // toda la app: se sigue con la puerta +18 normal hasta que cargue el HTML nuevo.
  if (lockEl && lockBtn && lockInput && lockMsg) {
    lockBtn.addEventListener("click", tryUnlock);
    lockInput.addEventListener("keydown", (e) => { if (e.key === "Enter") tryUnlock(); });
  }
  ageCheck.addEventListener("change", () => { enterBtn.disabled = !ageCheck.checked; });
  enterBtn.addEventListener("click", () => {
    if (!ageCheck.checked) return;
    localStorage.setItem("aline-18", "si");
    showApp();
  });
  function startLockOrApp() {
    if (lockEl && lockBtn && lockInput && lockMsg) {
      if (localStorage.getItem("aline-unlocked") !== "si") {
        lockEl.classList.remove("hidden");
        gate.classList.add("hidden");
      } else {
        startGate();
      }
    } else {
      startGate();
    }
  }
  function showApp() {
    gate.classList.add("hidden");
    app.classList.remove("hidden");
    buildAnimButtons();
    playPose("idle-guino");
    refreshStatus();
    addMsg("aline", "Hola, soy Aline. ¿Qué quieres hacer hoy? Pídeme un beso, una mirada, o simplemente platica conmigo.");
    if (window.ALINE_VRM && ALINE_VRM._resize) ALINE_VRM._resize();
  }

  function buildAnimButtons() {
    animButtons.innerHTML = "";
    Object.entries(ALINE.animaciones).forEach(([id, a]) => {
      const b = document.createElement("button");
      b.className = "chip";
      b.type = "button";
      b.textContent = a.titulo;
      b.dataset.anim = id;
      b.addEventListener("click", () => playPose(id));
      animButtons.appendChild(b);
    });
  }
  function markActive(id) {
    document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c.dataset.anim === id));
    const a = ALINE.animaciones[id];
    if (!a) return;
    animName.textContent = "Aline — " + a.titulo;
    animDesc.textContent = a.descripcion + (a.escenario ? " · " + a.escenario : "");
  }
  function playPose(id) {
    if (!ALINE.animaciones[id]) return;
    current = id;
    markActive(id);
    if (window.ALINE_VRM && ALINE_VRM.playPose) ALINE_VRM.playPose(id);
  }
  // alias por si algún comando antiguo llama playAnimation
  window.alinePlayPose = playPose;

  const history = [];
  const aiStatus = $("#aiStatus");
  function setStatus(txt, online) {
    if (!aiStatus) return;
    aiStatus.textContent = txt;
    aiStatus.classList.toggle("online", !!online);
  }
  function refreshStatus() {
    if (typeof ALINE_AI !== "undefined" && ALINE_AI.hasKey()) {
      const c = ALINE_AI.getConfig();
      if (c.useServer && c.serverUrl) {
        setStatus("IA: Mi servidor · Llama/Mistral + SD", true);
      } else {
        setStatus("IA: " + (ALINE_AI.presets[c.provider] || {}).label + " · " + c.model, true);
      }
    } else {
      setStatus("Offline · respuestas guardadas", false);
    }
  }
  function addMsg(who, text) {
    const div = document.createElement("div");
    div.className = "msg " + who;
    div.textContent = text;
    chatLog.appendChild(div);
    chatLog.scrollTop = chatLog.scrollHeight;
    return div;
  }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function findAnimFor(text) {
    const t = " " + text.toLowerCase() + " ";
    for (const [id, a] of Object.entries(ALINE.animaciones)) {
      if (a.triggers && a.triggers.some(k => t.includes(k))) return id;
    }
    return null;
  }
  function replyOffline(text) {
    const t = text.toLowerCase();
    for (const item of ALINE.respuestas) {
      if (item.k.some(k => t.includes(k))) return pick(item.r);
    }
    return pick(ALINE.fallback);
  }
  function afterAlineSpeaks(answer) {
    if (window.ALINE_VRM && ALINE_VRM.setMood) {
      const mood = ALINE_VRM.classifyMood ? ALINE_VRM.classifyMood(answer) : "neutral";
      if (!findAnimFor(answer)) ALINE_VRM.setMood(mood);
    }
    if (window.ALINE_VOZ && ALINE_VOZ.speak) ALINE_VOZ.speak(answer);
  }
  async function sendFromText(mensajeUsuario) {
    if (!mensajeUsuario) return;
    addMsg("tu", mensajeUsuario);
    if (input) input.value = "";

    let animaTriggered = false;
    if (typeof ALINE_ANIMA !== "undefined") {
      const res = ALINE_ANIMA.procesar(mensajeUsuario);
      if (res.local) addMsg("aline", res.local);
      if (res.anima) {
        playPose(res.anima);
        animaTriggered = true;
      }
      if (res.local && mensajeUsuario.startsWith("/")) {
        history.push({ role: "assistant", content: res.local });
        return;
      }
    }
    if (!animaTriggered) {
      const anim = findAnimFor(mensajeUsuario);
      if (anim) playPose(anim);
    }

    let textoParaModelo = mensajeUsuario;
    let system = null;
    if (typeof ALINE_SKILLS !== "undefined") {
      const procesado = ALINE_SKILLS.procesar(mensajeUsuario);
      if (procesado.respuestaLocal) {
        addMsg("aline", procesado.respuestaLocal);
        history.push({ role: "assistant", content: procesado.respuestaLocal });
        afterAlineSpeaks(procesado.respuestaLocal);
        return;
      }
      if (procesado.mensaje) textoParaModelo = procesado.mensaje;
      else if (procesado.mensaje === null) return;
      if (typeof getSystemConSkills === "function") {
        system = getSystemConSkills();
      }
    }

    history.push({ role: "user", content: textoParaModelo });
    if (typeof ALINE_AI !== "undefined" && ALINE_AI.hasKey()) {
      const typing = addMsg("aline typing", "Aline está escribiendo…");
      try {
        const answer = await ALINE_AI.chat(history, system);
        typing.remove();
        addMsg("aline", answer);
        history.push({ role: "assistant", content: answer });
        refreshStatus();
        afterAlineSpeaks(answer);
        return;
      } catch (e) {
        typing.remove();
        setStatus("Offline · falló la API, revisa tu key", false);
        addMsg("error", "No pude conectar con el modelo: " + (e && e.message ? e.message : e) + ". Revisa tu key en Ajustes. Mientras tanto te contesto offline.");
        const fallback = replyOffline(textoParaModelo);
        addMsg("aline", fallback);
        history.push({ role: "assistant", content: fallback });
        afterAlineSpeaks(fallback);
        return;
      }
    }
    setTimeout(() => {
      const fallback = replyOffline(textoParaModelo);
      addMsg("aline", fallback);
      history.push({ role: "assistant", content: fallback });
      afterAlineSpeaks(fallback);
    }, 500 + Math.random() * 500);
  }
  async function send() {
    await sendFromText((input.value || "").trim());
  }
  sendBtn.addEventListener("click", send);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });

  document.querySelectorAll("[data-say]").forEach(b => {
    b.addEventListener("click", () => {
      input.value = b.dataset.say;
      send();
    });
  });

  const micBtn = $("#micBtn");
  if (micBtn) {
    micBtn.addEventListener("click", async () => {
      if (!window.ALINE_VOZ) {
        addMsg("error", "La voz todavía se está cargando. Espera un segundo y vuelve a tocar el micrófono.");
        return;
      }
      try {
        await ALINE_VOZ.toggleListen((texto) => sendFromText(texto));
      } catch (e) {
        addMsg("error", e && e.message ? e.message : "No pude usar el micrófono.");
      }
    });
  }
  input.addEventListener("focus", () => {
    if (window.ALINE_VOZ) ALINE_VOZ.stop();
  });

  const imagePrompt = $("#imagePrompt");
  const imageBtn = $("#imageBtn");
  const imageMsg = $("#imageMsg");
  const generatedImage = $("#generatedImage");
  if (imageBtn) {
    imageBtn.addEventListener("click", async () => {
      const prompt = imagePrompt.value.trim();
      if (!prompt) { imageMsg.textContent = "Describe la imagen primero."; return; }
      imageMsg.textContent = "Generando imagen… puede tardar 20-60 s.";
      imageBtn.disabled = true;
      try {
        const img = await ALINE_AI.generateImage(prompt);
        generatedImage.src = img.url;
        generatedImage.classList.remove("hidden");
        imageMsg.textContent = "Lista. Solo Aline, sin modificarla. Solo para adultos, personaje ficticio.";
      } catch (e) {
        imageMsg.textContent = "✗ " + e.message;
      } finally {
        imageBtn.disabled = false;
      }
    });
  }

  const nameInput = $("#userName");
  const apiInput = $("#apiKey");
  const imageKeyInput = $("#imageKey");
  const providerSelect = $("#provider");
  const endpointInput = $("#endpoint");
  const modelInput = $("#model");
  const serverUrlInput = $("#serverUrl");
  const useServerInput = $("#useServer");
  const saveSettings = $("#saveSettings");
  const testBtn = $("#testApi");
  const apiMsg = $("#apiMsg");
  const vozOn = $("#vozOn");
  const elevenKey = $("#elevenKey");
  const elevenVoice = $("#elevenVoice");
  const deepgramKey = $("#deepgramKey");
  const vrmFile = $("#vrmFile");
  const clearVrm = $("#clearVrm");

  function fillPreset() {
    const p = (typeof ALINE_AI !== "undefined" && ALINE_AI.presets[providerSelect.value]) || {};
    if (providerSelect.value !== "custom") {
      endpointInput.value = p.endpoint || "";
      modelInput.value = p.model || "";
    }
  }
  if (typeof ALINE_AI !== "undefined") {
    const cfg = ALINE_AI.getConfig();
    providerSelect.value = cfg.provider;
    endpointInput.value = cfg.endpoint;
    modelInput.value = cfg.model;
    if (serverUrlInput) serverUrlInput.value = cfg.serverUrl || "";
    if (useServerInput) useServerInput.checked = !!cfg.useServer;
  }
  providerSelect.addEventListener("change", fillPreset);
  nameInput.value = localStorage.getItem("aline-nombre") || "";
  apiInput.value = localStorage.getItem("aline-api") ? "••••••••" : "";
  if (imageKeyInput) imageKeyInput.value = localStorage.getItem("aline-image-key") ? "••••••••" : "";
  if (vozOn) vozOn.checked = localStorage.getItem("aline-voz") !== "no";
  if (elevenKey) elevenKey.value = localStorage.getItem("aline-eleven-key") ? "••••••••" : "";
  if (elevenVoice) elevenVoice.value = localStorage.getItem("aline-eleven-voice") || "";
  if (deepgramKey) deepgramKey.value = localStorage.getItem("aline-deepgram-key") ? "••••••••" : "";

  function saveMasked(id, inputEl) {
    if (!inputEl) return;
    const v = inputEl.value.trim();
    if (v && v !== "••••••••") localStorage.setItem(id, v);
  }
  function saveAll() {
    localStorage.setItem("aline-nombre", nameInput.value.trim());
    localStorage.setItem("aline-provider", providerSelect.value);
    localStorage.setItem("aline-endpoint", endpointInput.value.trim());
    localStorage.setItem("aline-model", modelInput.value.trim());
    if (serverUrlInput) localStorage.setItem("aline-server-url", serverUrlInput.value.trim());
    if (useServerInput) localStorage.setItem("aline-use-server", useServerInput.checked ? "si" : "no");
    if (vozOn) localStorage.setItem("aline-voz", vozOn.checked ? "si" : "no");
    saveMasked("aline-api", apiInput);
    saveMasked("aline-image-key", imageKeyInput);
    saveMasked("aline-eleven-key", elevenKey);
    saveMasked("aline-deepgram-key", deepgramKey);
    if (elevenVoice) localStorage.setItem("aline-eleven-voice", elevenVoice.value.trim());
    refreshStatus();
  }
  saveSettings.addEventListener("click", () => {
    saveAll();
    saveSettings.textContent = "Guardado ✓";
    setTimeout(() => saveSettings.textContent = "Guardar", 1500);
  });
  testBtn.addEventListener("click", async () => {
    saveAll();
    apiMsg.textContent = "Probando…";
    try {
      const answer = await ALINE_AI.chat([{ role: "user", content: "Hola, di solo: prueba ok" }]);
      apiMsg.textContent = "✓ Conectado. El modelo respondió: " + answer;
    } catch (e) {
      apiMsg.textContent = "✗ No conectó: " + e.message + ". Revisa proveedor, modelo y key.";
    }
  });
  if (vrmFile) {
    vrmFile.addEventListener("change", async () => {
      const f = vrmFile.files && vrmFile.files[0];
      if (!f) return;
      if (!window.ALINE_VRM) { apiMsg.textContent = "El avatar 3D todavía se está cargando."; return; }
      try {
        await ALINE_VRM.uploadFile(f);
        apiMsg.textContent = "Avatar 3D actualizado: " + f.name + " (solo en este teléfono).";
      } catch (e) {
        apiMsg.textContent = "✗ " + (e.message || e);
      }
    });
  }
  if (clearVrm) {
    clearVrm.addEventListener("click", async () => {
      if (!window.ALINE_VRM) return;
      await ALINE_VRM.clearUpload();
      if (vrmFile) vrmFile.value = "";
      apiMsg.textContent = "Volviste al avatar de muestra.";
    });
  }
  const DATA_KEYS = [
    "aline-18", "aline-unlocked", "aline-nombre", "aline-api", "aline-image-key",
    "aline-provider", "aline-endpoint", "aline-model", "aline-server-url",
    "aline-use-server", "aline-conversation-id", "aline-memoria", "aline-modo",
    "aline-voz", "aline-eleven-key", "aline-eleven-voice", "aline-deepgram-key"
  ];
  $("#clearData").addEventListener("click", () => {
    DATA_KEYS.forEach(k => localStorage.removeItem(k));
    window.dispatchEvent(new CustomEvent("aline-clear-data"));
    location.reload();
  });

  startLockOrApp();
})();
