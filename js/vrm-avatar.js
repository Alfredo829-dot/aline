// Aline — avatar 3D VRM (three.js 0.170 + @pixiv/three-vrm 3.3).
// Personaje adulto ficticio. El .vrm por defecto es una muestra oficial
// de pixiv (ver models/LICENSE.txt). El usuario puede subir el suyo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const DEFAULT_VRM = 'models/aline.vrm';
const IDB_NAME = 'aline-vrm';
const IDB_STORE = 'model';

const POSES = {
  'idle-guino': { expr: { happy: 0.35, blinkLeft: 1 }, hold: 500 },
  'idle-parque': { expr: { relaxed: 0.45, happy: 0.2 } },
  'idle-alberca': { expr: { happy: 0.4, relaxed: 0.3 } },
  'perfil-izquierda': { headY: 0.45, expr: { aa: 0.12 } },
  'idle-playa': { expr: { happy: 0.45, relaxed: 0.25 } },
  'perfil-timida': { headY: -0.35, headX: 0.12, expr: { happy: 0.2 } },
  'beso': { expr: { aa: 0.35, happy: 0.55, blink: 0.8 }, hold: 900 },
  divertido: { expr: { happy: 0.7 } },
  atrevido: { expr: { happy: 0.45, relaxed: 0.25, aa: 0.08 } },
  serio: { expr: { sad: 0.15 } },
  triste: { expr: { sad: 0.6 } },
  enojada: { expr: { angry: 0.55 } },
  neutral: { expr: {} }
};

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet() {
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const q = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get('vrm');
      q.onsuccess = () => resolve(q.result || null);
      q.onerror = () => reject(q.error);
    });
  } catch (e) {
    return null;
  }
}

async function idbSet(blob) {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const q = db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).put(blob, 'vrm');
    q.onsuccess = () => resolve();
    q.onerror = () => reject(q.error);
  });
}

async function idbClear() {
  try {
    const db = await openIdb();
    await new Promise((resolve, reject) => {
      const q = db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).delete('vrm');
      q.onsuccess = () => resolve();
      q.onerror = () => reject(q.error);
    });
  } catch (e) { /* ignore */ }
}

const ALINE_VRM = {
  vrm: null,
  renderer: null,
  scene: null,
  camera: null,
  clock: new THREE.Clock(),
  ready: false,
  lip: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
  _poseT: 0,
  _blinkT: 0,
  _nextBlink: 2 + Math.random() * 3,
  _armRest: null,
  _objectUrl: null,
  _statusEl: null,
  _animId: 0,

  setStatus(text) {
    this._statusEl = this._statusEl || document.getElementById('vrmStatus');
    if (this._statusEl) this._statusEl.textContent = text || '';
  },

  async init() {
    const canvas = document.getElementById('vrmCanvas');
    if (!canvas) return;
    const stage = canvas.parentElement;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;
    scene.add(new THREE.AmbientLight(0x404060, 0.7));
    scene.add(new THREE.HemisphereLight(0xffc6d9, 0x221018, 0.7));
    const key = new THREE.DirectionalLight(0xfff2e0, 1.15);
    key.position.set(0.6, 1.8, 2.2);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8899cc, 0.35);
    fill.position.set(-1.4, 1.0, 0.6);
    scene.add(fill);

    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
    camera.position.set(0, 1.42, 1.85);
    camera.lookAt(0, 1.32, 0);
    this.camera = camera;

    const resize = () => {
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    this._resize = resize;
    resize();
    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(stage);

    this._tick();
    this.setStatus('Cargando avatar 3D…');
    try {
      await this.loadDefaultOrSaved();
    } catch (e) {
      console.warn('VRM', e);
      this.setStatus('No se pudo cargar el avatar 3D. ' + (e && e.message ? e.message : ''));
    }
  },

  async loadDefaultOrSaved() {
    const saved = await idbGet();
    if (saved) {
      await this.loadFromBlob(saved, 'tu .vrm');
      return;
    }
    await this.loadFromUrl(DEFAULT_VRM, 'modelo de muestra');
  },

  async loadFromUrl(url, label) {
    const loader = this._loader();
    const gltf = await loader.loadAsync(url);
    this._useGltf(gltf, label);
  },

  async loadFromBlob(blob, label) {
    if (this._objectUrl) URL.revokeObjectURL(this._objectUrl);
    const url = URL.createObjectURL(blob);
    this._objectUrl = url;
    await this.loadFromUrl(url, label);
  },

  async uploadFile(file) {
    if (!file || !/\.vrm$/i.test(file.name || '')) {
      throw new Error('Elige un archivo .vrm');
    }
    await idbSet(file);
    await this.loadFromBlob(file, file.name);
  },

  async clearUpload() {
    await idbClear();
    await this.loadFromUrl(DEFAULT_VRM, 'modelo de muestra');
  },

  _loader() {
    const loader = new GLTFLoader();
    loader.crossOrigin = 'anonymous';
    loader.register((parser) => new VRMLoaderPlugin(parser));
    return loader;
  },

  _useGltf(gltf, label) {
    const vrm = gltf.userData && gltf.userData.vrm;
    if (!vrm) throw new Error('El archivo no es un VRM válido');

    if (this.vrm) {
      this.scene.remove(this.vrm.scene);
      VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }

    if (VRMUtils.removeUnnecessaryVertices) VRMUtils.removeUnnecessaryVertices(gltf.scene);
    if (VRMUtils.combineSkeletons) VRMUtils.combineSkeletons(gltf.scene);
    if (VRMUtils.rotateVRM0) VRMUtils.rotateVRM0(vrm);

    vrm.scene.traverse((o) => { o.frustumCulled = false; });
    vrm.scene.rotation.y = Math.PI;
    this.scene.add(vrm.scene);
    this.vrm = vrm;
    this._armRest = this._lowerArms();
    if (vrm.lookAt) vrm.lookAt.target = this.camera;
    this._frameCamera();
    this.ready = true;
    this.setStatus('3D lista' + (label ? ' · ' + label : ''));
    window.dispatchEvent(new CustomEvent('aline-vrm-loaded'));
  },

  _bone(name) {
    if (!this.vrm || !this.vrm.humanoid) return null;
    return this.vrm.humanoid.getNormalizedBoneNode(name);
  },

  _lowerArms() {
    const L = this._bone('leftUpperArm');
    const R = this._bone('rightUpperArm');
    const lL = this._bone('leftLowerArm');
    const rL = this._bone('rightLowerArm');
    // De la T-pose a un idle con brazos abajo. Valores para VRM 1.0.
    if (L) { L.rotation.z = 1.22; L.rotation.x = 0.08; L.rotation.y = 0.12; }
    if (R) { R.rotation.z = -1.22; R.rotation.x = 0.08; R.rotation.y = -0.12; }
    if (lL) { lL.rotation.y = 0.35; lL.rotation.z = 0.08; }
    if (rL) { rL.rotation.y = -0.35; rL.rotation.z = -0.08; }
    const save = (b) => b ? { x: b.rotation.x, y: b.rotation.y, z: b.rotation.z } : null;
    return { L: save(L), R: save(R), lL: save(lL), rL: save(rL) };
  },

  _frameCamera() {
    if (!this.vrm || !this.camera) return;
    const box = new THREE.Box3().setFromObject(this.vrm.scene);
    const size = box.getSize(new THREE.Vector3());
    const head = this._bone('head');
    const headY = head ? head.getWorldPosition(new THREE.Vector3()).y : (box.min.y + size.y * 0.82);
    const targetY = headY - 0.08;
    const dist = Math.max(1.35, Math.min(2.2, size.y * 0.85));
    this.camera.position.set(0, targetY + 0.06, dist);
    this.camera.lookAt(0, targetY, 0);
  },

  setExpression(map, holdMs) {
    const em = this.vrm && this.vrm.expressionManager;
    if (!em) return;
    const names = ['happy', 'angry', 'sad', 'relaxed', 'surprised', 'aa', 'ih', 'ou', 'ee', 'oh', 'blink', 'blinkLeft', 'blinkRight'];
    names.forEach((n) => {
      try { em.setValue(n, map && map[n] ? map[n] : 0); } catch (e) { /* expresión no existe en este modelo */ }
    });
    if (holdMs) {
      const id = ++this._poseT;
      setTimeout(() => {
        if (id !== this._poseT || !this.vrm) return;
        names.forEach((n) => {
          if (n === 'blink' || n === 'blinkLeft' || n === 'blinkRight') return;
          if (map && map[n]) {
            try { em.setValue(n, 0); } catch (e) { /* ignore */ }
          }
        });
      }, holdMs);
    }
  },

  playPose(id) {
    const p = POSES[id] || POSES.neutral;
    const head = this._bone('head');
    if (head) {
      if (p.headY != null) head.rotation.y = p.headY;
      if (p.headX != null) head.rotation.x = p.headX;
    }
    this.setExpression(p.expr || {}, p.hold || 1600);
    const label = (window.ALINE && ALINE.animaciones && ALINE.animaciones[id] && ALINE.animaciones[id].titulo) || id;
    const nameEl = document.getElementById('animName');
    const descEl = document.getElementById('animDesc');
    if (nameEl) nameEl.textContent = 'Aline — ' + label;
    if (descEl && window.ALINE && ALINE.animaciones && ALINE.animaciones[id]) {
      const a = ALINE.animaciones[id];
      descEl.textContent = (a.descripcion || '') + (a.escenario ? ' · ' + a.escenario : '');
    }
  },

  setMood(mood) {
    this.playPose(mood || 'neutral');
  },

  setLip(amount) {
    const a = Math.max(0, Math.min(1, amount || 0));
    this.lip.aa = a * 0.7;
    this.lip.oh = a * 0.35;
    this.lip.ih = a * 0.15;
  },

  resetLip() {
    this.lip.aa = this.lip.ih = this.lip.ou = this.lip.ee = this.lip.oh = 0;
  },

  classifyMood(text) {
    const t = (text || '').toLowerCase();
    if (/(jaja|jeje|lol|😂|🤣|divert|risa|chiste)/.test(t)) return 'divertido';
    if (/(beso|bésame|besame|sexy|rico|caliente|atrevid|🔥|😈|😘|muah)/.test(t)) return 'atrevido';
    if (/(triste|llor|mal |enoj|serio|cansad|😔|😢)/.test(t)) return 'triste';
    return 'neutral';
  },

  _tick() {
    this._animId = requestAnimationFrame(() => this._tick());
    const dt = this.clock.getDelta();
    const t = this.clock.elapsedTime;
    const vrm = this.vrm;
    if (vrm) {
      vrm.scene.rotation.y = Math.PI + Math.sin(t * 0.6) * 0.02;
      vrm.scene.position.y = Math.sin(t * 1.5) * 0.008;
      const head = this._bone('head');
      if (head) {
        head.rotation.z = Math.sin(t * 0.9) * 0.025;
        if (Math.abs(head.rotation.x) < 0.2) head.rotation.x = Math.sin(t * 1.05) * 0.015;
      }
      const spine = this._bone('spine') || this._bone('chest');
      if (spine) spine.rotation.x = Math.sin(t * 1.55) * 0.012;

      this._blinkT += dt;
      if (this._blinkT > this._nextBlink) {
        this._blinkT = 0;
        this._nextBlink = 2.4 + Math.random() * 4;
        const em = vrm.expressionManager;
        if (em) {
          try { em.setValue('blink', 1); } catch (e) { /* ignore */ }
          setTimeout(() => {
            try { if (vrm.expressionManager) vrm.expressionManager.setValue('blink', 0); } catch (e) { /* ignore */ }
          }, 110);
        }
      }

      const em = vrm.expressionManager;
      if (em) {
        const lip = this.lip;
        try {
          em.setValue('aa', lip.aa);
          em.setValue('ih', lip.ih);
          em.setValue('ou', lip.ou);
          em.setValue('ee', lip.ee);
          em.setValue('oh', lip.oh);
        } catch (e) { /* ignore */ }
      }
      vrm.update(dt);
    }
    if (this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera);
  }
};

window.ALINE_VRM = ALINE_VRM;
window.addEventListener('aline-clear-data', () => { idbClear(); });

ALINE_VRM.init().then(() => {
  window.dispatchEvent(new CustomEvent('aline-vrm-ready'));
}).catch((e) => {
  console.warn('VRM init', e);
  ALINE_VRM.setStatus('Error al iniciar el avatar 3D');
  window.dispatchEvent(new CustomEvent('aline-vrm-ready'));
});
