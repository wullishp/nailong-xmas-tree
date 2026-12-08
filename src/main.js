import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { buildTree, TREE_HEIGHT } from './tree.js';
import {
  PALETTES, buildSnow, buildSparkles, buildTopper, buildGarland,
  buildBaubles, buildGround, buildGifts,
} from './scene.js';
import { GestureTracker } from './gesture.js';
import { Music } from './audio.js';

/* ------------------------------------------------------------------ boot */
const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const loader = $('loader');
const loaderBar = $('loader-bar');
const loaderText = $('loader-text');

const setProgress = (p, text) => {
  loaderBar.style.width = `${Math.round(p * 100)}%`;
  if (text) loaderText.textContent = text;
};

/* ------------------------------------------------------ boot timing marks */
const bootMarks = {};
const mark = (name) => { bootMarks[name] = +(performance.now()).toFixed(1); };
mark('module:loaded');

/* --------------------------------------------------------------- renderer */
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
// Cap at 1.5 instead of 2: this scene is heavy on overdraw (70+ overlapping
// billboards plus a full-screen bloom chain), so on a Retina/HiDPI panel the
// difference between 1.5x and 2x is close to 2x the pixels for no visible gain.
let PIXEL_RATIO = Math.min(devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(PIXEL_RATIO);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.72;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// nothing in this scene casts a real shadow (the characters are billboards),
// so a shadow map would cost a full extra scene pass for nothing
renderer.shadowMap.enabled = false;
mark('top:renderer');

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050a14, 0.019);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 300);
camera.position.set(0, 6.9, 23.6);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 5.85, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.enablePan = false;
controls.minDistance = 11;
controls.maxDistance = 34;
controls.minPolarAngle = 0.42;
controls.maxPolarAngle = Math.PI * 0.53;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.8;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.42;
mark('top:controls');

/* environment for the glossy materials */
// A real PMREM bake of RoomEnvironment costs ~2.5s on a cold start because it
// renders a whole cube chain. The materials only need *something* smooth to
// reflect, so build a tiny gradient cube from a canvas instead — a few ms.
function tinyEnvTexture() {
  const S = 64;
  const faces = [];
  for (let i = 0; i < 6; i++) {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, S);
    // warm from above, cool from below — reads as a soft studio light
    if (i === 2) { g.addColorStop(0, '#fff6e2'); g.addColorStop(1, '#ffe4b0'); }
    else if (i === 3) { g.addColorStop(0, '#1a2233'); g.addColorStop(1, '#0a0e16'); }
    else { g.addColorStop(0, '#e8eeff'); g.addColorStop(0.5, '#b9c6e0'); g.addColorStop(1, '#2a3346'); }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    faces.push(c);
  }
  const tex = new THREE.CubeTexture(faces);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  // PMREM would prefilter this properly, but baking one costs hundreds of ms of
  // shader compilation for a 64px gradient nobody will look at directly. Every
  // material here is fairly glossy anyway, so the raw cube is indistinguishable.
  return tex;
}
scene.environment = tinyEnvTexture();
mark('top:env');

/* ------------------------------------------------------------------ lights */
const hemi = new THREE.HemisphereLight(0xa8c6ff, 0x0a1020, 0.30);
scene.add(hemi);

const key = new THREE.DirectionalLight(0xfff4de, 1.85);
key.position.set(7, 16, 10);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 1;
key.shadow.camera.far = 48;
key.shadow.camera.left = -13;
key.shadow.camera.right = 13;
key.shadow.camera.top = 18;
key.shadow.camera.bottom = -4;
key.shadow.bias = -0.0012;
key.shadow.normalBias = 0.035;
scene.add(key);

const fill = new THREE.DirectionalLight(0x9dc4ff, 0.42);
fill.position.set(-10, 7, 6);
scene.add(fill);

const rim = new THREE.PointLight(0x6fb4ff, 26, 44, 2);
rim.position.set(-9, 10, -9);
scene.add(rim);

const warm = new THREE.PointLight(0xffb347, 18, 34, 2);
warm.position.set(7, 3.2, 7);
scene.add(warm);

const treeGlow = new THREE.PointLight(0xffcf75, 8, 26, 2);
treeGlow.position.set(0, 6.2, 0);
scene.add(treeGlow);
mark('top:lights');

/* ----------------------------------------------------------------- world */
let snow, sparkles, topper, garland, baubles, ground, gifts, tree;

function buildWorld() {
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(140, 32, 24),
    new THREE.MeshBasicMaterial({ color: 0x04060d, side: THREE.BackSide, fog: false })
  ));
  const dome = createSkyDome();
  scene.add(dome);

  ground = buildGround();
  scene.add(ground);

  tree = buildTree();
  scene.add(tree.group);

  gifts = buildGifts();
  scene.add(gifts);

  topper = buildTopper();
  topper.group.position.set(0, TREE_HEIGHT + 1.35, 0);
  scene.add(topper.group);

  garland = buildGarland();
  scene.add(garland.group);

  baubles = buildBaubles();
  scene.add(baubles.group);

  sparkles = buildSparkles(460);
  scene.add(sparkles);

  snow = buildSnow(2800);
  scene.add(snow);
}

function createSkyDome() {
  const geo = new THREE.SphereGeometry(130, 40, 28);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x0b1a30) },
      uBottom: { value: new THREE.Color(0x02030a) },
      uGlow: { value: new THREE.Color(0x1d3555) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uBottom, uGlow;
      varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        float h = clamp(vDir.y*0.5+0.5, 0.0, 1.0);
        vec3 col = mix(uBottom, uTop, pow(h, 1.3));
        float halo = smoothstep(1.0, 0.0, distance(vDir.xz, vec2(0.0)));
        col += uGlow * halo * 0.28 * (1.0 - abs(vDir.y)*0.5);
        vec2 g = floor((vDir.xz*220.0 + vDir.y*160.0));
        float s = step(0.9992, hash(g));
        col += vec3(0.85,0.92,1.0) * s * 0.7 * smoothstep(0.0,0.35,h);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

/* -------------------------------------------------------------- fireworks */
const fireworks = [];
const fwGeo = new THREE.BufferGeometry();
// shared particle pool
const MAX_P = 1400;
const pPos = new Float32Array(MAX_P * 3);
const pCol = new Float32Array(MAX_P * 3);
const pSize = new Float32Array(MAX_P);
fwGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
fwGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
fwGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));

const fwMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexColors: true,
  uniforms: { uScale: { value: 1 } },
  vertexShader: /* glsl */ `
    attribute float aSize;
    varying vec3 vC;
    uniform float uScale;
    void main(){
      vC = color;
      vec4 mv = modelViewMatrix * vec4(position,1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = aSize * uScale * (120.0 / max(-mv.z, 0.1));
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vC;
    void main(){
      vec2 d = gl_PointCoord - 0.5;
      float r = length(d);
      if(r > 0.5) discard;
      float a = pow(smoothstep(0.5, 0.0, r), 1.8);
      gl_FragColor = vec4(vC, a);
    }`,
});
const fwPoints = new THREE.Points(fwGeo, fwMat);
fwPoints.frustumCulled = false;
scene.add(fwPoints);

const particles = [];
function spawnFirework(originVec, palette) {
  const n = 130;
  const hueBase = Math.random();
  for (let i = 0; i < n; i++) {
    if (particles.length >= MAX_P) particles.shift();
    const dir = new THREE.Vector3(
      Math.random() * 2 - 1,
      Math.random() * 2 - 1,
      Math.random() * 2 - 1
    ).normalize().multiplyScalar(3.4 + Math.random() * 5.2);
    const c = new THREE.Color().setHSL(
      (hueBase + (Math.random() - 0.5) * 0.16 + 1) % 1,
      0.85,
      0.62
    );
    if (Math.random() < 0.25) c.lerp(new THREE.Color(0xffffff), 0.7);
    particles.push({
      p: originVec.clone(),
      v: dir,
      life: 0,
      max: 1.25 + Math.random() * 1.0,
      color: c,
      size: 0.9 + Math.random() * 1.5,
    });
  }
}

function updateFireworks(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    q.life += dt;
    if (q.life > q.max) { particles.splice(i, 1); continue; }
    q.v.y -= 4.2 * dt;
    q.v.multiplyScalar(1 - 1.35 * dt);
    q.p.addScaledVector(q.v, dt);
  }
  const count = Math.min(particles.length, MAX_P);
  for (let i = 0; i < count; i++) {
    const q = particles[i];
    pPos[i * 3] = q.p.x; pPos[i * 3 + 1] = q.p.y; pPos[i * 3 + 2] = q.p.z;
    const fade = 1 - q.life / q.max;
    pCol[i * 3] = q.color.r * fade; pCol[i * 3 + 1] = q.color.g * fade; pCol[i * 3 + 2] = q.color.b * fade;
    pSize[i] = q.size * (0.35 + fade * 0.9);
  }
  fwGeo.setDrawRange(0, count);
  fwGeo.attributes.position.needsUpdate = true;
  fwGeo.attributes.color.needsUpdate = true;
  fwGeo.attributes.aSize.needsUpdate = true;
}

/* ---------------------------------------------------------------- composer */
// The bloom chain compiles five shaders and needs its own render targets.
// Compiling it up front delays the first frame by seconds, so we start with a
// plain forward render and only build the composer once the tree is on screen.
let composer = null;
let bloom = null;

function buildComposer() {
  if (composer) return;
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(PIXEL_RATIO);
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.34, 0.62, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

function draw() {
  if (composer) composer.render();
  else renderer.render(scene, camera);
}

/* --------------------------------------------------------------- UI wiring */
const state = {
  palette: 'classic',
  lit: 1,
  targetLit: 1,
  snow: true,
  autoRotate: true,
  hand: null,
  gestureOn: false,
  nextFirework: 6,
};

const toastEl = $('toast');
let toastTimer = 0;
function toast(msg, ms = 2000) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), ms);
}

const music = new Music();
$('btn-music').onclick = (e) => {
  const on = music.toggle();
  e.currentTarget.classList.toggle('is-on', on);
  toast(on ? '♪ Jingle Bells' : '音乐已关闭');
};
$('btn-snow').onclick = (e) => {
  state.snow = !state.snow;
  snow.visible = state.snow;
  e.currentTarget.classList.toggle('is-on', state.snow);
};
$('btn-spin').onclick = (e) => {
  state.autoRotate = !state.autoRotate;
  controls.autoRotate = state.autoRotate;
  e.currentTarget.classList.toggle('is-on', state.autoRotate);
};
$('btn-shot').onclick = () => {
  draw();
  const url = renderer.domElement.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `nailong-tree-${Date.now()}.png`;
  a.click();
  toast('已保存截图');
};
$('btn-full').onclick = () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
};

/* palette switching */
const PALETTE_KEYS = Object.keys(PALETTES);
function cyclePalette(dir = 1) {
  const i = PALETTE_KEYS.indexOf(state.palette);
  const next = PALETTE_KEYS[(i + dir + PALETTE_KEYS.length) % PALETTE_KEYS.length];
  applyPalette(next);
  toast(`配色 · ${PALETTES[next].name}`);
}
function applyPalette(name) {
  state.palette = name;
  const p = PALETTES[name];
  warm.color.set(p.warm);
  rim.color.set(p.cool);
  treeGlow.color.set(p.warm);
  topper.star.material.emissive.set(p.star);
  topper.sprite.material.color.set(p.star);
  sparkles.material.uniforms.uColorA.value.set(p.warm);
  sparkles.material.uniforms.uColorB.value.set(p.cool);
  snow.material.uniforms.uOpacity.value = 1;
  scene.fog.color.set(p.deep);
  tree?.setFog?.(p.deep);
}

/* ------------------------------------------------------------- hand control */
const camPanel = $('cam-panel');
const posePill = $('pose-pill');
const camHint = $('cam-hint');
let tracker = null;

const POSE_LABEL = {
  none: '未检测到手',
  open: '✋ 张开 · 点亮',
  fist: '✊ 握拳 · 熄灭',
  point: '☝ 移动 · 转头',
  peace: '✌ 切换配色',
  thumbsup: '👍 放烟花',
  pinch: '👌 捏合 · 缩放',
};
let lastFired = { peace: -9, thumbsup: -9, fist: -9, open: -9 };

function handleGesture({ type, edge }) {
  const now = performance.now() / 1000;
  if (!type || type === 'none') return;
  if (!edge) return;
  if (type === 'open') {
    state.targetLit = 1;
    if (now - lastFired.open > 2) { lastFired.open = now; toast('✋ 圣诞树点亮了'); }
  } else if (type === 'fist') {
    state.targetLit = 0;
    if (now - lastFired.fist > 2) { lastFired.fist = now; toast('✊ 圣诞树熄灭了'); }
  } else if (type === 'peace' && now - lastFired.peace > 1.6) {
    lastFired.peace = now;
    cyclePalette(1);
  } else if (type === 'thumbsup' && now - lastFired.thumbsup > 1.2) {
    lastFired.thumbsup = now;
    burst();
  }
}

function burst() {
  const a = Math.random() * Math.PI * 2;
  const r = 2 + Math.random() * 3;
  spawnFirework(new THREE.Vector3(
    Math.cos(a) * r, 7.5 + Math.random() * 4, Math.sin(a) * r
  ));
}

function handleFrame(f) {
  state.hand = f;
  // x (0..1) maps to yaw, y controls pitch slightly
  const yaw = (f.x - 0.5) * Math.PI * 1.9;
  const pitch = THREE.MathUtils.clamp((f.y - 0.5) * 1.5, -0.55, 0.75);
  const dist = THREE.MathUtils.clamp(30 - f.size * 42, 12, 32);
  if (f.gesture === 'point' || f.gesture === 'open' || f.gesture === 'peace' || f.gesture === 'thumbsup' || f.gesture === 'pinch') {
    controls.autoRotate = false;
    state.autoRotate = false;
    $('btn-spin').classList.remove('is-on');
    state.handTarget = { yaw, pitch, dist };
  }
}

async function toggleGesture() {
  const btn = $('btn-gesture');
  if (state.gestureOn) {
    state.gestureOn = false;
    btn.classList.remove('is-on');
    camPanel.classList.add('is-hidden');
    tracker?.stop();
    posePill.classList.remove('is-live');
    state.handTarget = null;
    toast('手势控制已关闭');
    return;
  }

  camPanel.classList.remove('is-hidden');
  camHint.classList.remove('is-hidden');
  camHint.textContent = '正在开启摄像头…';
  btn.classList.add('is-on');
  music.ensure();

  try {
    if (!tracker) {
      tracker = new GestureTracker({
        video: $('cam'),
        overlay: $('cam-overlay'),
        onGesture: handleGesture,
        onFrame: handleFrame,
      });
    }
    await tracker.start();
    state.gestureOn = true;
    camHint.classList.add('is-hidden');
    toast('✋ 举起手掌试试');
  } catch (err) {
    console.error(err);
    btn.classList.remove('is-on');
    camHint.classList.remove('is-hidden');
    camHint.textContent = '无法访问摄像头。\n请允许权限，或用 1–6 键模拟手势。';
    toast('摄像头不可用');
  }
}
$('btn-gesture').onclick = toggleGesture;
$('cam-close').onclick = () => { if (state.gestureOn) toggleGesture(); };

/* keyboard: 1–6 simulate gestures, useful without a camera */
addEventListener('keydown', (e) => {
  if (e.key === '1') handleGesture({ type: 'open', edge: true });
  if (e.key === '2') handleGesture({ type: 'fist', edge: true });
  if (e.key === '3') handleGesture({ type: 'point', edge: true });
  if (e.key === '4') handleGesture({ type: 'peace', edge: true });
  if (e.key === '5') handleGesture({ type: 'thumbsup', edge: true });
  if (e.key === '6') cyclePalette(1);
  if (e.key === ' ') { e.preventDefault(); burst(); }
});

/* click a character to make it hop */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
canvas.addEventListener('pointerdown', (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  // billboards are scaled in the vertex shader, so raycast against the
  // per-instance centres by hand instead of the (unit) plane geometry
  let bestI = -1;
  let bestD = Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < tree.spots.length; i++) {
    const s = tree.spots[i];
    v.set(s.x, s.y, s.z);
    const distToRay = raycaster.ray.distanceToPoint(v);
    const hitR = s.height * 0.34;
    if (distToRay < hitR && v.distanceTo(camera.position) < bestD) {
      bestD = v.distanceTo(camera.position);
      bestI = i;
    }
  }
  if (bestI >= 0) {
    tree.jump(bestI);
    const s = tree.spots[bestI];
    spawnFirework(new THREE.Vector3(s.x, s.y + s.height * 0.5, s.z));
  }
});

/* ------------------------------------------------------------------ resize */
function onResize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer?.setSize(w, h);
  bloom?.setSize(w, h);
  const s = h / 900;
  sparkles.material.uniforms.uScale.value = s;
  snow.material.uniforms.uScale.value = s;
  fwMat.uniforms.uScale.value = s;
  $('cam-overlay').width = 320;
  $('cam-overlay').height = 240;
}
addEventListener('resize', onResize);

/* -------------------------------------------------------------------- loop */
const clock = new THREE.Clock();
let elapsed = 0;

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  // smooth "lit" metric used by the sparkles + glow
  state.lit += (state.targetLit - state.lit) * Math.min(1, dt * 2.6);

  // hand → camera easing
  if (state.handTarget && state.gestureOn) {
    const t = state.handTarget;
    const cur = controls.getAzimuthalAngle();
    let target = t.yaw;
    // shortest path
    while (target - cur > Math.PI) target -= Math.PI * 2;
    while (target - cur < -Math.PI) target += Math.PI * 2;
    const desired = new THREE.Spherical(
      THREE.MathUtils.lerp(controls.getDistance(), t.dist, Math.min(1, dt * 2.2)),
      Math.PI / 2 - t.pitch * 0.6,
      cur + (target - cur) * Math.min(1, dt * 3.2)
    );
    const pos = new THREE.Vector3().setFromSpherical(desired).add(controls.target);
    camera.position.lerp(pos, Math.min(1, dt * 3.4));
  }

  controls.update();

  // tree animation
  tree.update(elapsed);
  tree.setLit(state.lit);

  // topper
  topper.star.rotation.y += dt * 0.55;
  topper.star.rotation.z = Math.sin(elapsed * 0.7) * 0.08;
  topper.ring.rotation.z += dt * 0.32;
  topper.ring2.rotation.z -= dt * 0.22;
  const pulse = 1 + Math.sin(elapsed * 1.6) * 0.05;
  topper.sprite.scale.setScalar(5.2 * pulse * (0.6 + state.lit * 0.4));
  topper.sprite.material.opacity = 0.32 + state.lit * 0.30;

  // garland beads shimmer
  garland.beads.material.opacity = 0.5 + state.lit * 0.45;
  garland.tube.material.opacity = 0.22 + state.lit * 0.3;

  // sparkles
  sparkles.material.uniforms.uTime.value = elapsed;
  sparkles.material.uniforms.uOpacity.value = 0.25 + state.lit * 0.85;
  snow.material.uniforms.uTime.value = elapsed;
  treeGlow.intensity = 2 + state.lit * 14 - Math.sin(elapsed * 0.9) * 2;

  // ambient fireworks
  state.nextFirework -= dt;
  if (state.nextFirework <= 0 && state.lit > 0.4) {
    state.nextFirework = 5 + Math.random() * 5;
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 5;
    spawnFirework(new THREE.Vector3(Math.cos(a) * r, 9 + Math.random() * 4, Math.sin(a) * r));
  }
  updateFireworks(dt);

  // pose pill
  if (state.gestureOn && state.hand) {
    posePill.classList.add('is-live');
    posePill.querySelector('span').textContent = POSE_LABEL[state.hand.gesture] || '未检测到手';
  }

  draw();
  if (!bootMarks['boot:firstframe']) mark('boot:firstframe');
  adaptQuality(dt);
  requestAnimationFrame(animate);
}

/* ---------------------------------------------------- adaptive quality */
// If the machine can't hold a reasonable frame rate we step the pixel ratio
// down instead of serving a slideshow. Only ever drops, never climbs back, so
// it cannot oscillate.
let perfAccum = 0;
let perfFrames = 0;
let perfChecks = 0;
let currentRatio = PIXEL_RATIO;

function adaptQuality(dt) {
  if (perfChecks >= 3) return; // give it a few seconds of warm-up first
  perfAccum += dt;
  perfFrames++;
  if (perfAccum < 2) return;

  const fps = perfFrames / perfAccum;
  perfAccum = 0;
  perfFrames = 0;

  if (fps < 26 && currentRatio > 0.75) {
    currentRatio = Math.max(0.75, currentRatio - 0.35);
    renderer.setPixelRatio(currentRatio);
    renderer.setSize(innerWidth, innerHeight, false);
    composer?.setPixelRatio(currentRatio);
    composer?.setSize(innerWidth, innerHeight);
    perfChecks++;
  } else if (fps >= 45) {
    perfChecks = 3; // performance is fine, stop measuring
  }
}

/* ------------------------------------------------------------------ start */
async function boot() {
  mark('boot:start');

  setProgress(0.25, '搭建场景…');
  buildWorld();
  mark('boot:world');

  setProgress(0.65, '把奶龙一只只抱上树…');
  applyPalette('classic');
  onResize();
  mark('boot:palette');
  setProgress(0.85, '点亮彩灯…');

  // Compile every shader up front with one throwaway render, behind the
  // curtain. Without this the first *visible* frame pays for all of it at once
  // and the tree appears to hang.
  renderer.compile(scene, camera);
  mark('boot:compiled');

  animate();
  mark('boot:animate');

  requestAnimationFrame(() => {
    mark('boot:painted');
    setProgress(1, 'Merry Christmas');
    loader.classList.add('is-done');

    // bloom is a second full shader chain — add it once the curtain is gone
    setTimeout(() => {
      const addBloom = () => { buildComposer(); mark('boot:bloom'); };
      if ('requestIdleCallback' in window) requestIdleCallback(addBloom, { timeout: 2000 });
      else addBloom();
    }, 900);
  });

  // kept on window for the console and for screenshots
  window.__tree = {
    scene, camera, controls, state, tree, topper, applyPalette, spawnFirework,
    THREE, bootMarks, renderer, buildComposer, draw,
  };
}

boot();
