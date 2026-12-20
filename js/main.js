import { MonsterAudio } from './audio.js';
import { buildMonsterArena, sampleArenaSurface, STUNT_RINGS } from './arena.js';
import { buildMonsterTruckRig, TRUCK_MODELS } from './truck3d.js';
import { computeAiDemoInput, createTruckPhysicsState, resetTruckPose, stepTruckPhysics } from './physics.js';
import { createContactShadowTexture } from './textures.js';

const THREE = window.THREE;
const PEER_PREFIX = 'monsterturbo-';
const urlParams = new URLSearchParams(window.location.search);
const isPreviewMode = urlParams.get('mode') === 'preview' || urlParams.get('preview') === '1';

const isSoftwareGl = (() => {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

const isSmartTvUa = /SmartTV|Tizen|Web0S|WebOS|BRAVIA|AFT|HbbTV|NetCast|Viera|Android TV/i.test(navigator.userAgent);

function resolveQualityTier(pref) {
  if (pref !== 'auto') return pref;
  if (isSoftwareGl || isSmartTvUa) return 'light';
  const cores = navigator.hardwareConcurrency || 4;
  if (cores <= 2) return 'light';
  if (window.innerWidth >= 1900 && cores <= 4) return 'medium';
  return 'high';
}

function computeTargetPixelRatio(resolvedTier) {
  if (isSoftwareGl) return resolvedTier === 'ultra' ? 0.72 : 1.0;
  const dpr = window.devicePixelRatio || 1;
  if (resolvedTier === 'ultra') return Math.min(0.62, 760 / Math.max(window.innerWidth, 760));
  if (resolvedTier === 'light') return Math.min(0.84, 1180 / Math.max(window.innerWidth, 1180));
  if (resolvedTier === 'medium') return Math.min(dpr, 1.25);
  return Math.min(dpr, 2.0);
}

// DOM Elements
const mountEl = document.getElementById('canvas-mount');
const lobbyOverlay = document.getElementById('lobby-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const finishOverlay = document.getElementById('finish-overlay');
const topHud = document.getElementById('top-hud');
const bottomDock = document.getElementById('bottom-dock');
const touchLayer = document.getElementById('touch-controls');
const calloutEl = document.getElementById('trick-callout');
const balancePillEl = document.getElementById('balance-indicator');

const scoreEl = document.getElementById('hud-score');
const multEl = document.getElementById('hud-mult');
const timerEl = document.getElementById('hud-timer');
const speedEl = document.getElementById('hud-speed');
const nitroFillEl = document.getElementById('hud-nitro-fill');
const desktopHintEl = document.getElementById('desktop-hint');

const truckPickerEl = document.getElementById('truck-picker');
const startBtn = document.getElementById('start-game-btn');
const roomCodeEl = document.getElementById('room-code-display');
const qrContainer = document.getElementById('qrcode-container');
const peerStatusEl = document.getElementById('peer-status-text');
const openCtrlLink = document.getElementById('open-controller-link');
const copyCtrlBtn = document.getElementById('copy-link-btn');

const qualityCycleBtn = document.getElementById('dock-quality-btn');
const camCycleBtn = document.getElementById('dock-cam-btn');
const muteBtn = document.getElementById('dock-mute-btn');
const fsBtn = document.getElementById('dock-fs-btn');
const lobbyFsBtn = document.getElementById('lobby-fullscreen-btn');
const pauseBtn = document.getElementById('dock-pause-btn');
const flipBtn = document.getElementById('dock-upright-btn');
const resumeBtn = document.getElementById('resume-btn');
const pauseLobbyBtn = document.getElementById('pause-lobby-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const resetDisplayBtn = document.getElementById('reset-display-btn');
const sensSlider = document.getElementById('sens-slider');
const sensVal = document.getElementById('sens-val');
const brightSlider = document.getElementById('brightness-slider');
const brightVal = document.getElementById('brightness-val');
const contrastSlider = document.getElementById('contrast-slider');
const contrastVal = document.getElementById('contrast-val');
const satSlider = document.getElementById('saturation-slider');
const satVal = document.getElementById('saturation-val');

const finishScoreEl = document.getElementById('finish-score');
const finishStatsEl = document.getElementById('finish-stats');
const finishReplayBtn = document.getElementById('finish-replay-btn');
const finishLobbyBtn = document.getElementById('finish-lobby-btn');

// Settings state
let qualityPref = localStorage.getItem('mtt_quality') || 'auto';
let selectedModelId = localStorage.getItem('mtt_truck') || 'shark';
let gameMode = 'free'; // 'free' | 'show'
let camPreset = 'chase'; // 'chase' | 'arena' | 'side'
let muted = false;
let paused = false;
let inLobby = !isPreviewMode;
let showRemaining = 120;
let balanceSens = Number(localStorage.getItem('mtt_sens') || '1.0');
let displayCfg = { bright: 100, contrast: 100, sat: 100 };

// Touch detection
const isTouchDevice =
  'ontouchstart' in window ||
  navigator.maxTouchPoints > 0 ||
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const audio = new MonsterAudio();
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', () => audio.unlock(), { once: true });

if (!isPreviewMode && (window.location.hostname === 'localhost' || window.location.hostname.startsWith('ais-dev-'))) {
  const backLink = document.createElement('a');
  backLink.href = '/?painel=1';
  backLink.textContent = '← Área de Trabalho';
  Object.assign(backLink.style, {
    position: 'fixed',
    top: '10px',
    left: '12px',
    zIndex: '50',
    padding: '5px 10px',
    borderRadius: '7px',
    fontSize: '11px',
    fontWeight: '700',
    color: '#fde68a',
    background: 'rgba(11, 18, 32, 0.85)',
    border: '1px solid rgba(245, 158, 11, 0.45)',
    textDecoration: 'none',
  });
  document.body.appendChild(backLink);
}

// Three.js Color Management
if (THREE.ColorManagement) {
  if ('enabled' in THREE.ColorManagement) THREE.ColorManagement.enabled = true;
  if ('legacyMode' in THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.FogExp2(0x0b1220, 0.0052);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / Math.max(1, window.innerHeight), 0.3, 280);
camera.position.set(0, 8, 32);

const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl && window.innerWidth < 1920,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
} else if (THREE.sRGBEncoding) {
  renderer.outputEncoding = THREE.sRGBEncoding;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
mountEl.appendChild(renderer.domElement);

const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

// Lighting Rig (Warm Arena Floods + Cool Night Sky Fill)
const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x452b18, 0.95);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
keyLight.position.set(-28, 42, 24);
keyLight.shadow.camera.near = 4;
keyLight.shadow.camera.far = 140;
const sDist = 48;
keyLight.shadow.camera.left = -sDist;
keyLight.shadow.camera.right = sDist;
keyLight.shadow.camera.top = sDist;
keyLight.shadow.camera.bottom = -sDist;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);
scene.add(keyLight.target);

const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.72);
rimLight.position.set(28, 18, -28);
scene.add(rimLight);

// Build Arena & Selected Truck
const arena = buildMonsterArena(scene, maxAniso);
let truckRig = buildMonsterTruckRig(selectedModelId, maxAniso);
scene.add(truckRig.root);

// Soft ground contact shadow under truck
const contactTex = createContactShadowTexture();
const contactMat = new THREE.MeshBasicMaterial({
  map: contactTex,
  transparent: true,
  opacity: 0.72,
  depthWrite: false,
});
const contactGeo = new THREE.PlaneGeometry(5.8, 6.4);
contactGeo.rotateX(-Math.PI / 2);
const contactShadow = new THREE.Mesh(contactGeo, contactMat);
scene.add(contactShadow);

// Instanced Particle System (Dirt roosts & Crush sparks)
const MAX_PARTICLES = 110;
let activeMaxParticles = MAX_PARTICLES;
const pGeo = new THREE.SphereGeometry(0.18, 5, 5);
const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
const pMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
pMesh.frustumCulled = false;
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(pMesh);
const particles = Array.from({ length: MAX_PARTICLES }, () => ({
  active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, scale: 1, kind: 'dust',
}));
let pCursor = 0;

function spawnParticle(x, y, z, vx, vy, vz, kind) {
  const p = particles[pCursor % activeMaxParticles];
  pCursor = (pCursor + 1) % activeMaxParticles;
  p.active = true;
  p.x = x;
  p.y = y;
  p.z = z;
  p.vx = vx;
  p.vy = vy;
  p.vz = vz;
  p.life = 0;
  p.maxLife = kind === 'spark' ? 0.36 + Math.random() * 0.22 : 0.52 + Math.random() * 0.3;
  p.scale = kind === 'spark' ? 0.45 : 0.75 + Math.random() * 0.7;
  p.kind = kind;
}

// Quality System
const QUALITY_LABELS = {
  auto: 'Auto',
  high: 'Alto',
  medium: 'Médio',
  light: 'Leve (TV)',
  ultra: 'Ultra Leve',
};

function applyGraphicsQuality(pref) {
  qualityPref = pref;
  localStorage.setItem('mtt_quality', pref);
  const tier = resolveQualityTier(pref);

  const shadowsOn = !isSoftwareGl && (tier === 'high' || tier === 'medium');
  const shadowSize = tier === 'high' ? 1024 : 512;
  renderer.shadowMap.enabled = shadowsOn;
  keyLight.castShadow = shadowsOn;
  if (shadowsOn) {
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    if (keyLight.shadow.map) {
      keyLight.shadow.map.dispose();
      keyLight.shadow.map = null;
    }
  }
  renderer.shadowMap.needsUpdate = true;

  rimLight.visible = tier === 'high' || tier === 'medium';
  hemiLight.intensity = tier === 'ultra' ? 1.32 : tier === 'light' ? 1.15 : 0.95;
  activeMaxParticles = tier === 'ultra' ? 30 : tier === 'light' ? 55 : tier === 'medium' ? 85 : MAX_PARTICLES;
  for (let i = activeMaxParticles; i < MAX_PARTICLES; i++) particles[i].active = false;

  camera.far = tier === 'ultra' ? 150 : tier === 'light' ? 200 : 280;
  camera.updateProjectionMatrix();

  renderer.setPixelRatio(computeTargetPixelRatio(tier));
  renderer.setSize(window.innerWidth, window.innerHeight);
  arena.setQualityFeatures(tier);

  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.quality === pref);
  });
  if (qualityCycleBtn) {
    qualityCycleBtn.textContent = `Gráficos: ${QUALITY_LABELS[pref] || pref}`;
  }
}

function applyDisplayFilters() {
  mountEl.style.filter = `brightness(${displayCfg.bright}%) contrast(${displayCfg.contrast}%) saturate(${displayCfg.sat}%)`;
  if (brightVal) brightVal.textContent = `${displayCfg.bright}%`;
  if (contrastVal) contrastVal.textContent = `${displayCfg.contrast}%`;
  if (satVal) satVal.textContent = `${displayCfg.sat}%`;
}

// Render Truck Selection Cards in Lobby
function renderTruckCards() {
  if (!truckPickerEl) return;
  truckPickerEl.innerHTML = TRUCK_MODELS.map((m) => {
    const active = m.id === selectedModelId;
    const hex = '#' + m.bodyColor.toString(16).padStart(6, '0');
    const spHex = '#' + m.springColor.toString(16).padStart(6, '0');
    return `
      <button type="button" class="truck-card ${active ? 'active' : ''}" data-truck="${m.id}">
        <div class="truck-swatch-row">
          <span class="truck-swatch" style="background:${hex}; border-color:${spHex}"></span>
          <span class="truck-name">${m.name}</span>
        </div>
        <div class="truck-sub">${m.subtitle}</div>
      </button>
    `;
  }).join('');

  truckPickerEl.querySelectorAll('[data-truck]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTruckModel(btn.dataset.truck);
    });
  });
}

function switchTruckModel(nextId) {
  selectedModelId = nextId;
  localStorage.setItem('mtt_truck', nextId);
  scene.remove(truckRig.root);
  truckRig.dispose();
  truckRig = buildMonsterTruckRig(nextId, maxAniso);
  scene.add(truckRig.root);
  physics.modelId = nextId;
  renderTruckCards();
}

let physics = createTruckPhysicsState(selectedModelId);

// Lobby / Mode Handlers
function enterArena(modeChoice) {
  if (modeChoice) gameMode = modeChoice;
  inLobby = false;
  paused = false;
  showRemaining = 120;
  physics = createTruckPhysicsState(selectedModelId);
  lobbyOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  finishOverlay.classList.add('hidden');
  topHud.classList.remove('hidden');
  bottomDock.classList.remove('hidden');
  if (isTouchDevice) {
    touchLayer.classList.remove('hidden');
    if (desktopHintEl) desktopHintEl.classList.add('hidden');
  } else {
    touchLayer.classList.add('hidden');
  }
  audio.unlock();
}

function returnToLobby() {
  inLobby = true;
  paused = false;
  lobbyOverlay.classList.remove('hidden');
  pauseOverlay.classList.add('hidden');
  finishOverlay.classList.add('hidden');
  topHud.classList.add('hidden');
  bottomDock.classList.add('hidden');
  touchLayer.classList.add('hidden');
  audio.updateEngine(0, 0, false, false);
}

// Quality & Mode Segmented Buttons
document.querySelectorAll('[data-quality]').forEach((btn) => {
  btn.addEventListener('click', () => applyGraphicsQuality(btn.dataset.quality));
});
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    gameMode = btn.dataset.mode;
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

startBtn?.addEventListener('click', () => enterArena());
finishReplayBtn?.addEventListener('click', () => enterArena(gameMode));
finishLobbyBtn?.addEventListener('click', returnToLobby);
pauseLobbyBtn?.addEventListener('click', returnToLobby);
pauseRestartBtn?.addEventListener('click', () => enterArena(gameMode));
resumeBtn?.addEventListener('click', () => {
  paused = false;
  pauseOverlay.classList.add('hidden');
});

qualityCycleBtn?.addEventListener('click', () => {
  const order = ['auto', 'high', 'medium', 'light', 'ultra'];
  const next = order[(order.indexOf(qualityPref) + 1) % order.length];
  applyGraphicsQuality(next);
});

camCycleBtn?.addEventListener('click', () => {
  const order = ['chase', 'arena', 'side'];
  camPreset = order[(order.indexOf(camPreset) + 1) % order.length];
  const labels = { chase: 'Perto', arena: 'Arena', side: 'Lateral' };
  camCycleBtn.textContent = `Câmera: ${labels[camPreset]}`;
});

muteBtn?.addEventListener('click', () => {
  muted = !muted;
  audio.setMuted(muted);
  muteBtn.textContent = muted ? 'Som: Mudo' : 'Som: Ligado';
});

flipBtn?.addEventListener('click', () => {
  resetTruckPose(physics);
});

pauseBtn?.addEventListener('click', () => {
  if (inLobby || !finishOverlay.classList.contains('hidden')) return;
  paused = !paused;
  pauseOverlay.classList.toggle('hidden', !paused);
});

function toggleFullscreen() {
  const doc = document;
  const root = document.documentElement;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    (doc.exitFullscreen || doc.webkitExitFullscreen)?.call(doc).catch?.(() => {});
  } else {
    (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root).catch?.(() => {});
  }
}
fsBtn?.addEventListener('click', toggleFullscreen);
lobbyFsBtn?.addEventListener('click', toggleFullscreen);

if (sensSlider) {
  sensSlider.value = String(Math.round(balanceSens * 100));
  if (sensVal) sensVal.textContent = `${sensSlider.value}%`;
  sensSlider.addEventListener('input', () => {
    balanceSens = Number(sensSlider.value) / 100;
    localStorage.setItem('mtt_sens', String(balanceSens));
    if (sensVal) sensVal.textContent = `${sensSlider.value}%`;
  });
}

brightSlider?.addEventListener('input', () => {
  displayCfg.bright = Number(brightSlider.value);
  applyDisplayFilters();
});
contrastSlider?.addEventListener('input', () => {
  displayCfg.contrast = Number(contrastSlider.value);
  applyDisplayFilters();
});
satSlider?.addEventListener('input', () => {
  displayCfg.sat = Number(satSlider.value);
  applyDisplayFilters();
});
resetDisplayBtn?.addEventListener('click', () => {
  displayCfg = { bright: 100, contrast: 100, sat: 100 };
  if (brightSlider) brightSlider.value = '100';
  if (contrastSlider) contrastSlider.value = '100';
  if (satSlider) satSlider.value = '100';
  applyDisplayFilters();
});

// Keyboard + Touch + Remote Phone Inputs
const keys = new Set();
window.addEventListener(
  'keydown',
  (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    if (e.code === 'KeyR' && !inLobby) resetTruckPose(physics);
    if (e.code === 'KeyC' && !inLobby) camCycleBtn?.click();
    if (e.code === 'KeyF') toggleFullscreen();
    if (e.code === 'Escape' && !inLobby && finishOverlay.classList.contains('hidden')) {
      paused = !paused;
      pauseOverlay.classList.toggle('hidden', !paused);
    }
  },
  { passive: false }
);
window.addEventListener('keyup', (e) => keys.delete(e.code));

const extInput = { throttle: 0, brake: 0, steer: 0, pitch: 0, roll: 0, nitro: false };

// Bind On-Screen Touch Buttons cleanly with PointerCapture
function bindTouchHold(el, field, valOn, valOff) {
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    extInput[field] = valOn;
    audio.unlock();
  });
  const end = () => {
    extInput[field] = valOff;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

bindTouchHold(document.getElementById('tc-left'), 'steer', -1, 0);
bindTouchHold(document.getElementById('tc-right'), 'steer', 1, 0);
bindTouchHold(document.getElementById('tc-wheelie'), 'pitch', 1, 0);
bindTouchHold(document.getElementById('tc-moonwalk'), 'pitch', -1, 0);
bindTouchHold(document.getElementById('tc-gas'), 'throttle', 1, 0);
bindTouchHold(document.getElementById('tc-brake'), 'brake', 1, 0);
bindTouchHold(document.getElementById('tc-nitro'), 'nitro', true, false);

// PeerJS Wireless Phone QR Controller Host
const roomCode = String(Math.floor(1000 + Math.random() * 9000));
if (roomCodeEl) roomCodeEl.textContent = roomCode;
const controllerUrl = new URL(`controle.html?sala=${roomCode}`, window.location.href).href;
if (openCtrlLink) openCtrlLink.href = controllerUrl;

if (qrContainer && window.QRCode) {
  new window.QRCode(qrContainer, {
    text: controllerUrl,
    width: 196,
    height: 196,
    colorDark: '#0f172a',
    colorLight: '#ffffff',
  });
}

copyCtrlBtn?.addEventListener('click', () => {
  navigator.clipboard?.writeText(controllerUrl).then(() => {
    copyCtrlBtn.textContent = 'Link Copiado!';
    setTimeout(() => (copyCtrlBtn.textContent = 'Copiar Link'), 1800);
  });
});

if (window.Peer) {
  try {
    const peer = new window.Peer(`${PEER_PREFIX}${roomCode}`);
    peer.on('open', () => {
      if (peerStatusEl) peerStatusEl.textContent = 'Controle QR pronto';
    });
    peer.on('connection', (conn) => {
      if (peerStatusEl) peerStatusEl.textContent = 'Celular conectado!';
      conn.on('data', (raw) => {
        try {
          const msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (msg.type === 'input') {
            extInput.throttle = Number(msg.throttle) || 0;
            extInput.brake = Number(msg.brake) || 0;
            extInput.steer = Number(msg.steer) || 0;
            extInput.pitch = Number(msg.pitch) || 0;
            extInput.roll = Number(msg.roll) || 0;
            extInput.nitro = Boolean(msg.nitro);
          } else if (msg.type === 'action') {
            if (msg.action === 'camera') camCycleBtn?.click();
            if (msg.action === 'upright') resetTruckPose(physics);
            if (msg.action === 'start' && inLobby) enterArena();
            if (msg.action === 'pause' && !inLobby) pauseBtn?.click();
            if (msg.action === 'mute') muteBtn?.click();
          }
        } catch {
          // Ignore malformed message
        }
      });
      conn.on('close', () => {
        if (peerStatusEl) peerStatusEl.textContent = 'Controle QR pronto';
        Object.assign(extInput, { throttle: 0, brake: 0, steer: 0, pitch: 0, roll: 0, nitro: false });
      });
    });
  } catch {
    if (peerStatusEl) peerStatusEl.textContent = 'Use teclado ou toque';
  }
}

// Callout display timer
let calloutHideTimer = 0;
function showCallout(text, points, tone) {
  if (!calloutEl) return;
  calloutEl.textContent = points > 0 ? `${text}  +${points}` : text;
  calloutEl.className = `callout-badge tone-${tone || 'amber'}`;
  calloutEl.classList.remove('hidden');
  calloutHideTimer = 1.6;
}

// Preview Mode setup
if (isPreviewMode) {
  enterArena('free');
  lobbyOverlay.classList.add('hidden');
  topHud.classList.add('hidden');
  bottomDock.classList.add('hidden');
  touchLayer.classList.add('hidden');
}

renderTruckCards();
applyGraphicsQuality(qualityPref);
applyDisplayFilters();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(computeTargetPixelRatio(resolveQualityTier(qualityPref)));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Pre-allocated math helpers inside loop (Zero GC!)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const events = [];

let lastTime = performance.now();
let totalElapsed = 0;
let hudAccum = 0;
let frameId = 0;
let camShake = 0;

function afterDraw(cb) {
  const gl = renderer.getContext();
  const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
    if (state === gl.UNSIGNALED) {
      frameId = window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      frameId = window.setTimeout(cb, 80);
    }
  };
  frameId = window.setTimeout(poll, 5);
}

function tick() {
  const now = performance.now();
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  totalElapsed += rawDt;

  const isRunningDemo = inLobby || isPreviewMode;

  if (!paused && (isRunningDemo || finishOverlay.classList.contains('hidden'))) {
    // 2-minute show mode countdown
    if (!isRunningDemo && gameMode === 'show') {
      showRemaining -= rawDt;
      if (showRemaining <= 0) {
        showRemaining = 0;
        finishScoreEl.textContent = physics.score.toLocaleString('pt-BR');
        finishStatsEl.textContent = `Carros esmagados: ${physics.carsCrushed} · Flips: ${physics.flipsTotal} · Anéis: ${physics.ringsTotal}`;
        finishOverlay.classList.remove('hidden');
        audio.updateEngine(0, 0, false, false);
      }
    }

    // Gather inputs
    const kbGas = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
    const kbBrake = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
    const kbSteer = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const kbPitch = (keys.has('KeyQ') || keys.has('KeyZ') ? 1 : 0) - (keys.has('KeyE') || keys.has('KeyX') ? 1 : 0);
    const kbRoll = (keys.has('KeyJ') ? 1 : 0) - (keys.has('KeyL') ? 1 : 0);
    const kbNitro = keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight');

    const input = isRunningDemo
      ? computeAiDemoInput(physics, totalElapsed)
      : {
          throttle: Math.max(kbGas, extInput.throttle),
          brake: Math.max(kbBrake, extInput.brake),
          steer: Math.abs(extInput.steer) > 0.06 ? extInput.steer : kbSteer,
          pitch: Math.abs(extInput.pitch) > 0.06 ? extInput.pitch : kbPitch,
          roll: Math.abs(extInput.roll) > 0.06 ? extInput.roll : kbRoll,
          nitro: kbNitro || extInput.nitro,
        };

    // Sub-step physics at ~1/120s for ultra-stable suspension & wheelie balance
    const steps = Math.max(1, Math.min(6, Math.ceil(rawDt / (1 / 120))));
    const subDt = rawDt / steps;
    events.length = 0;
    for (let s = 0; s < steps; s++) {
      stepTruckPhysics(physics, input, subDt, events, balanceSens, isRunningDemo);
    }

    // Handle audio & callout events
    for (const ev of events) {
      if (ev.kind === 'landing') {
        audio.playLanding(ev.intensity);
        camShake = Math.max(camShake, 0.16 + ev.intensity * 0.22);
      } else if (ev.kind === 'crush') {
        audio.playCrush();
        camShake = 0.28;
        showCallout(ev.label, ev.points, ev.tone);
      } else if (ev.kind === 'ring') {
        audio.playRing();
        showCallout(ev.label, ev.points, ev.tone);
      } else if (ev.kind === 'flip' || ev.kind === 'trick') {
        audio.playTrick(ev.kind === 'flip' ? 1.15 : 1.0);
        showCallout(ev.label, ev.points, ev.tone);
      }
    }

    // Flush dirt & spark particles
    for (const pe of physics.particles) {
      spawnParticle(pe.x, pe.y, pe.z, pe.vx, pe.vy, pe.vz, pe.kind);
    }
    physics.particles.length = 0;

    // Update 3D Truck Mesh + Articulated 4-Corner Coil Springs!
    truckRig.root.position.set(physics.x, physics.y, physics.z);
    truckRig.root.rotation.set(0, physics.yaw, 0);
    truckRig.updateVisualSuspension({
      cornerOffsets: physics.cornerOffsets,
      chassisHeave: physics.chassisHeave,
      chassisPitch: physics.pitch,
      chassisRoll: physics.roll,
      wheelSpinAngle: physics.wheelSpin,
      frontSteerAngle: physics.frontSteer,
      rearSteerAngle: physics.rearSteer,
      nitroActive: physics.nitroActive,
    });

    // Contact shadow tracks dirt directly below truck
    const groundUnder = sampleArenaSurface(physics.x, physics.z);
    contactShadow.position.set(physics.x, groundUnder.height + 0.05, physics.z);
    contactShadow.rotation.y = physics.yaw;
    const hAbove = Math.max(0, physics.y - groundUnder.height - 1.5);
    const shScale = Math.max(0.55, 1.0 - hAbove * 0.05);
    contactShadow.scale.set(shScale, 1, shScale);
    contactMat.opacity = Math.max(0.18, 0.72 - hAbove * 0.05);

    // Animate glowing stunt rings gently
    for (let i = 0; i < arena.ringMeshes.length; i++) {
      const rm = arena.ringMeshes[i];
      const stRing = STUNT_RINGS[i];
      rm.rotation.z += rawDt * 1.4;
      rm.scale.setScalar(stRing.cooldown > 0 ? 0.45 : 1.0 + Math.sin(totalElapsed * 4 + i) * 0.05);
    }

    // Engine Audio
    audio.updateEngine(
      physics.rpmRatio,
      physics.nitroActive ? 1 : input.throttle,
      physics.nitroActive,
      !isRunningDemo && !paused
    );
  } else {
    audio.updateEngine(0, 0, false, false);
  }

  // Update Particle Pool
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const p = particles[i];
    if (!p.active) {
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      pMesh.setMatrixAt(i, _dummy.matrix);
      continue;
    }
    p.life += rawDt;
    if (p.life >= p.maxLife) {
      p.active = false;
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      pMesh.setMatrixAt(i, _dummy.matrix);
      continue;
    }
    p.vy -= 14 * rawDt;
    p.x += p.vx * rawDt;
    p.y += p.vy * rawDt;
    p.z += p.vz * rawDt;
    const sc = p.scale * (1 - p.life / p.maxLife);
    _dummy.position.set(p.x, p.y, p.z);
    _dummy.scale.setScalar(sc);
    _dummy.updateMatrix();
    pMesh.setMatrixAt(i, _dummy.matrix);
    _color.setHex(p.kind === 'spark' ? 0xfbbf24 : 0xa3784e);
    pMesh.setColorAt(i, _color);
  }
  pMesh.instanceMatrix.needsUpdate = true;
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;

  // Camera Choreography
  const sinY = Math.sin(physics.yaw);
  const cosY = Math.cos(physics.yaw);
  const speed = Math.hypot(physics.vx, physics.vz);
  const airZoom = Math.min(5.0, Math.max(0, (physics.y - 2.5) * 0.4));

  if (inLobby) {
    // Cinematic arena orbit around live AI truck!
    const a = totalElapsed * 0.24;
    _camTarget.set(Math.sin(a) * 34, 15, Math.cos(a) * 32);
    _lookTarget.set(physics.x * 0.4, 2.8, physics.z * 0.4);
  } else if (camPreset === 'arena') {
    _camTarget.set(physics.x - sinY * (14 + airZoom), physics.y + 7.2 + airZoom * 0.4, physics.z - cosY * (14 + airZoom));
    _lookTarget.set(physics.x + sinY * 4, physics.y + 1.2, physics.z + cosY * 4);
  } else if (camPreset === 'side') {
    // Side action view — shows off the springs, coilovers, Wheelies & Moonwalks dramatically!
    _camTarget.set(physics.x + cosY * 13.5, physics.y + 3.2 + airZoom * 0.3, physics.z - sinY * 13.5);
    _lookTarget.set(physics.x + sinY * 1.5, physics.y + 0.8, physics.z + cosY * 1.5);
  } else {
    // Crisp Chase Cam
    _camTarget.set(
      physics.x - sinY * (11.2 + airZoom * 0.55) + cosY * 2.2,
      physics.y + 4.3 + airZoom * 0.35,
      physics.z - cosY * (11.2 + airZoom * 0.55) - sinY * 2.2
    );
    _lookTarget.set(physics.x + sinY * 4.5, physics.y + 1.1, physics.z + cosY * 4.5);
  }

  camera.position.x = THREE.MathUtils.damp(camera.position.x, _camTarget.x, 6.0, rawDt);
  camera.position.y = THREE.MathUtils.damp(camera.position.y, _camTarget.y, 5.5, rawDt);
  camera.position.z = THREE.MathUtils.damp(camera.position.z, _camTarget.z, 6.0, rawDt);
  if (camShake > 0.005) {
    camera.position.x += (Math.random() - 0.5) * camShake;
    camera.position.y += (Math.random() - 0.5) * camShake;
    camShake *= Math.pow(0.04, rawDt);
  }
  camera.lookAt(_lookTarget);

  const targetFov = inLobby ? 50 : 54 + Math.min(10, speed * 0.25) + (physics.nitroActive ? 5 : 0);
  if (Math.abs(camera.fov - targetFov) > 0.1) {
    camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5, rawDt);
    camera.updateProjectionMatrix();
  }

  // Callout Timer & Throttled HUD DOM Sync
  if (calloutHideTimer > 0) {
    calloutHideTimer -= rawDt;
    if (calloutHideTimer <= 0 && calloutEl) calloutEl.classList.add('hidden');
  }

  hudAccum += rawDt;
  if (hudAccum >= 0.06 && !isRunningDemo) {
    hudAccum = 0;
    if (scoreEl) scoreEl.textContent = physics.score.toLocaleString('pt-BR');
    if (multEl) multEl.textContent = `×${physics.comboMult}`;
    if (speedEl) speedEl.textContent = String(Math.round(speed * 3.6));
    if (nitroFillEl) nitroFillEl.style.width = `${Math.round((physics.nitro / physics.nitroMax) * 100)}%`;
    if (timerEl) {
      if (gameMode === 'free') {
        timerEl.textContent = 'ARENA LIVRE';
      } else {
        const m = Math.floor(showRemaining / 60);
        const s = Math.floor(showRemaining % 60);
        timerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      }
    }
    if (balancePillEl) {
      const pDeg = Math.round(Math.abs(((physics.pitch * 180) / Math.PI) % 360));
      const rDeg = Math.round(Math.abs(((physics.roll * 180) / Math.PI) % 360));
      if (physics.capotado) {
        balancePillEl.textContent = 'CAPOTADO! APERTE R PARA DESVIRAR';
        balancePillEl.className = 'balance-pill rear';
      } else if (physics.wheelieActive) {
        balancePillEl.textContent = `EMPINADA TRASEIRA · ${pDeg}°`;
        balancePillEl.className = 'balance-pill rear';
      } else if (physics.moonwalkActive) {
        balancePillEl.textContent = `INVERTIDA FRENTE · ${pDeg}°`;
        balancePillEl.className = 'balance-pill front';
      } else if (physics.sideSkiActive) {
        balancePillEl.textContent = `2 RODAS LATERAL · ${rDeg}°`;
        balancePillEl.className = 'balance-pill front';
      } else {
        balancePillEl.className = 'balance-pill hidden';
      }
    }
  }

  renderer.render(scene, camera);
  if (isSoftwareGl) afterDraw(tick);
  else frameId = requestAnimationFrame(tick);
}

tick();
