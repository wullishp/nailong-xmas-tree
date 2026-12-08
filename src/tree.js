import * as THREE from 'three';

export const TREE_HEIGHT = 11.2;
export const TREE_RADIUS = 4.25;

/* ------------------------------------------------------------------ atlas */
// Mellow v2 sprite sheet: 8 columns × 11 rows, 192×208 per cell.
const COLS = 8;
const ROWS = 11;
const CELL_W = 192;
const CELL_H = 208;
const ASPECT = CELL_W / CELL_H;

const ROW = {
  idle: { row: 0, frames: 6, fps: 6.5 },
  'running-right': { row: 1, frames: 8, fps: 12 },
  'running-left': { row: 2, frames: 8, fps: 12 },
  waving: { row: 3, frames: 4, fps: 7 },
  jumping: { row: 4, frames: 5, fps: 11 },
  failed: { row: 5, frames: 8, fps: 9 },
  waiting: { row: 6, frames: 6, fps: 6 },
  running: { row: 7, frames: 6, fps: 11 },
  review: { row: 8, frames: 6, fps: 7 },
};

/* --------------------------------------------------------------- layout */
function layout() {
  const spots = [];
  const rows = 11;
  let i = 0;
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1);
    const y = 0.30 + Math.pow(t, 0.9) * (TREE_HEIGHT - 0.95);
    const r = TREE_RADIUS * Math.pow(1 - t, 1.02) + 0.36;
    const ringCount = Math.max(3, Math.round(11.5 - 8.4 * t));
    const twist = (row % 2 === 0 ? 1 : -1) * 0.24 + t * 2.05;
    const size = THREE.MathUtils.lerp(1.0, 0.68, t);

    for (let k = 0; k < ringCount; k++) {
      const a = (k / ringCount) * Math.PI * 2 + twist + (Math.random() - 0.5) * 0.10;
      const rr = r * (1 + (Math.random() - 0.5) * 0.08);
      // most characters rest, a few wave at you
      const state = Math.random() < 0.22 ? 'waving' : 'idle';
      const h = 2.10 * size * (0.95 + Math.random() * 0.10);
      spots.push({
        id: i++,
        x: Math.cos(a) * rr,
        y: y + (Math.random() - 0.5) * 0.13, // base of the character
        z: Math.sin(a) * rr,
        angle: a,
        height: h,
        state,
        frame: Math.random() * ROW[state].frames,
        fps: ROW[state].fps * (0.85 + Math.random() * 0.35),
        delay: Math.random() * 4,
        tint: 0.92 + Math.random() * 0.16,
        jumpT: 0,
      });
    }
  }
  return spots;
}

/* ---------------------------------------------------------------- shader */
const vertexShader = /* glsl */ `
  attribute vec2 aCell;
  attribute float aSize;
  attribute vec3 aTint;

  uniform vec2 uGrid;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uYBottom;
  uniform float uYTop;
  uniform float uLit;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vFog;
  varying float vShade;

  void main() {
    // billboard: take the instance origin, then grow in view space
    vec4 center = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec4 world = modelMatrix * center;
    vec4 mv = viewMatrix * world;

    vec2 local = position.xy;
    mv.xy += local * aSize;

    // gentle lean: shift the top of the quad sideways in world space
    float lean = sin(world.x * 0.6 + world.z * 0.4) * 0.06;
    mv.x += local.y * aSize * lean;

    gl_Position = projectionMatrix * mv;

    vFog = clamp(smoothstep(uFogNear, uFogFar, -mv.z), 0.0, 1.0);
    vShade = mix(0.82, 1.05, smoothstep(uYBottom, uYTop, world.y));
    vShade *= mix(0.55, 1.0, uLit);
    vTint = aTint;

    vec2 p = position.xy + 0.5;
    float u = (aCell.x + p.x) / uGrid.x;
    float v = 1.0 - (aCell.y + (1.0 - p.y)) / uGrid.y;
    vUv = vec2(u, v);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uFogColor;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vFog;
  varying float vShade;

  void main() {
    // the sheet is sampled through an SRGB8 texture, so the GPU has already
    // linearised it for free — doing pow(rgb, 2.2) here would be 3 extra
    // pow() calls for every pixel of every overlapping character
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.45) discard;

    vec3 col = tex.rgb * vTint * vShade;
    col = mix(col, uFogColor, vFog);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ----------------------------------------------------------------- builder */
export function buildTree() {
  const group = new THREE.Group();
  const spots = layout();
  const n = spots.length;

  const loader = new THREE.TextureLoader();
  const tex = loader.load('./assets/mellow.webp');
  tex.colorSpace = THREE.SRGBColorSpace; // hardware-linearised on sample
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;

  const geo = new THREE.PlaneGeometry(1, 1);

  const aCell = new Float32Array(n * 2);
  const aSize = new Float32Array(n);
  const aTint = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    aCell[i * 2 + 1] = ROW[spots[i].state].row;
    aSize[i] = spots[i].height * 0.5;
    const t = spots[i].tint;
    aTint[i * 3 + 0] = t;
    aTint[i * 3 + 1] = t * 0.995;
    aTint[i * 3 + 2] = t * 0.97;
  }

  const cellAttr = new THREE.InstancedBufferAttribute(aCell, 2);
  const sizeAttr = new THREE.InstancedBufferAttribute(aSize, 1);
  const tintAttr = new THREE.InstancedBufferAttribute(aTint, 3);
  cellAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCell', cellAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aTint', tintAttr);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uGrid: { value: new THREE.Vector2(COLS, ROWS) },
      uFogColor: { value: new THREE.Color(0x050a14) },
      uFogNear: { value: 18 },
      uFogFar: { value: 52 },
      uYBottom: { value: 0 },
      uYTop: { value: TREE_HEIGHT },
      uLit: { value: 1 },
    },
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    transparent: false,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  group.add(mesh);

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  function update(time) {
    for (let i = 0; i < n; i++) {
      const s = spots[i];

      // ── animation state ───────────────────────────────────────────
      let st = s.state;
      let lift = 0;
      if (s.jumpT > 0) {
        st = 'jumping';
        const k = s.jumpT;
        lift = Math.sin(k * Math.PI) * 0.55;
        s.jumpT = Math.max(0, k - 1 / 60 / 0.55);
      }

      const row = ROW[st];
      const t = time * s.fps + s.delay;
      const frame = Math.floor(t) % row.frames;

      s.frame = frame;
      aCell[i * 2 + 1] = row.row;
      aCell[i * 2 + 0] = frame;

      // ── transform ─────────────────────────────────────────────────
      const bob = Math.sin(time * 0.8 + s.delay * 2) * 0.022;
      const breathe = 1 + Math.sin(time * 0.9 + s.delay) * 0.012;
      _e.set(0, Math.PI / 2 - s.angle, 0);
      _q.setFromEuler(_e);
      _s.setScalar(breathe);
      // s.y is where the feet stand, the sprite is centred on its middle
      _p.set(s.x, s.y + s.height * 0.5 + bob + lift, s.z);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    cellAttr.needsUpdate = true;
  }

  update(0);

  return {
    group,
    spots,
    update,
    mesh,
    meshes: [mesh],
    jump(i) {
      if (spots[i]) spots[i].jumpT = 1;
    },
    setFog(color) {
      mat.uniforms.uFogColor.value.set(color);
    },
    setLit(v) {
      mat.uniforms.uLit.value = v;
    },
  };
}
