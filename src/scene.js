import * as THREE from 'three';
import { TREE_HEIGHT, TREE_RADIUS } from './tree.js';

export const PALETTES = {
  classic: { name: '经典金', warm: 0xffc247, cool: 0x7fd0ff, star: 0xfff2c4, deep: 0x0a1220 },
  ice: { name: '冰蓝', warm: 0x9fe8ff, cool: 0x9f7bff, star: 0xeafaff, deep: 0x050d18 },
  rose: { name: '圣诞红', warm: 0xff6f8b, cool: 0xffd36e, star: 0xffe6f0, deep: 0x14080c },
  mint: { name: '薄荷', warm: 0x74f0c8, cool: 0xb9ffe4, star: 0xe8fff6, deep: 0x05120f },
  royal: { name: '紫金', warm: 0xc9a2ff, cool: 0xffd76e, star: 0xf4e9ff, deep: 0x0d0718 },
};

/* ---------------------------------------------------------------- snow */
export function buildSnow(count = 2600) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 3);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3 + 0] = (Math.random() - 0.5) * 34;
    pos[i * 3 + 1] = Math.random() * 26 - 2;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    rnd[i * 3 + 0] = Math.random() * 6.28;
    rnd[i * 3 + 1] = 0.35 + Math.random() * 0.9;
    rnd[i * 3 + 2] = Math.random();
    size[i] = 0.5 + Math.random() * 1.5;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aRnd;
      attribute float aSize;
      uniform float uTime, uScale;
      varying float vA;
      void main(){
        vec3 p = position;
        float t = uTime * aRnd.y;
        p.x += sin(t*0.8 + aRnd.x)*1.5;
        p.z += cos(t*0.62 + aRnd.x*1.7)*1.5;
        p.y = mod(p.y - uTime*aRnd.y*0.85 + 2.0, 26.0) - 2.0;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uScale * (90.0 / max(-mv.z, 0.1)) * (0.55 + aRnd.z*0.7);
        vA = smoothstep(0.0, 3.0, p.y) * (0.35 + aRnd.z*0.65);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vA;
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        if(r > 0.5) discard;
        float a = smoothstep(0.5, 0.0, r);
        gl_FragColor = vec4(vec3(0.86,0.93,1.0), a*a*vA*uOpacity);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

/* ------------------------------------------------------------ sparkles */
export function buildSparkles(count = 420) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const t = Math.pow(Math.random(), 0.75);
    const y = 0.4 + t * (TREE_HEIGHT - 0.6);
    const r = TREE_RADIUS * Math.pow(1 - t, 1.06) * (0.75 + Math.random() * 0.55) + 0.35;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3 + 0] = Math.cos(a) * r;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(a) * r;
    rnd[i * 2 + 0] = Math.random() * 6.28;
    rnd[i * 2 + 1] = 1.1 + Math.random() * 2.2;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 2));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 1 },
      uColorA: { value: new THREE.Color(0xffe9a8) },
      uColorB: { value: new THREE.Color(0x9fe0ff) },
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aRnd;
      uniform float uTime, uScale;
      varying float vTw; varying float vMix;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.5 + 0.5*sin(uTime*aRnd.y + aRnd.x);
        vTw = pow(tw, 2.2);
        vMix = fract(aRnd.x*3.7);
        gl_PointSize = (2.2 + vTw*4.2) * uScale * (70.0/max(-mv.z,0.1));
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA, uColorB; uniform float uOpacity;
      varying float vTw; varying float vMix;
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        if(r>0.5) discard;
        // four-point star shape
        float star = max(0.0, 1.0 - abs(d.x)*14.0) * max(0.0, 1.0-abs(d.y)*2.4)
                   + max(0.0, 1.0 - abs(d.y)*14.0) * max(0.0, 1.0-abs(d.x)*2.4);
        float core = smoothstep(0.5, 0.0, r);
        float a = clamp(star*1.5 + core*1.2, 0.0, 1.0) * vTw;
        vec3 col = mix(uColorA, uColorB, vMix);
        gl_FragColor = vec4(col, a*uOpacity);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

/* ------------------------------------------------------------- topper */
export function buildTopper() {
  const g = new THREE.Group();
  // NOTE: no `transmission` here. A transmissive material forces three.js to
  // re-render the whole scene into a transmission buffer every frame — for one
  // small star that is a brutal cost. Emissive + clearcoat fakes the crystal.
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff0c6,
    emissive: new THREE.Color(0xffd27a),
    emissiveIntensity: 0.55,
    metalness: 0.35,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), crystalMat);
  star.scale.set(0.58, 1.45, 0.58);
  star.position.y = 0;
  g.add(star);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.016, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.55 })
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);

  const ring2 = ring.clone();
  ring2.rotation.set(Math.PI / 2.6, 0.5, 0);
  ring2.scale.setScalar(1.22);
  ring2.material = new THREE.MeshBasicMaterial({ color: 0xfff3cf, transparent: true, opacity: 0.28 });
  g.add(ring2);

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTexture(),
      color: 0xfff0c0,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.95,
    })
  );
  sprite.scale.setScalar(9);
  sprite.material.opacity = 0.55;
  g.add(sprite);

  return { group: g, star, ring, ring2, sprite };
}

function radialTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,244,214,0.75)');
  grd.addColorStop(0.45, 'rgba(255,214,130,0.20)');
  grd.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------ garland */
export function buildGarland() {
  const g = new THREE.Group();
  const turns = 6.5;
  const segments = 900;
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const y = 0.55 + t * (TREE_HEIGHT - 1.1);
    const r = (TREE_RADIUS * Math.pow(1 - t, 1.02) + 0.55) * 1.02;
    const a = t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 700, 0.026, 5, false),
    new THREE.MeshBasicMaterial({
      color: 0xffd483,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  g.add(tube);

  // glowing beads along the garland
  const beadGeo = new THREE.SphereGeometry(0.075, 10, 8);
  const count = 260;
  const beads = new THREE.InstancedMesh(
    beadGeo,
    new THREE.MeshBasicMaterial({ color: 0xfff0c8, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.95 }),
    count
  );
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const beadPts = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const p = curve.getPointAt(t);
    beadPts.push({ p, t });
    m.makeTranslation(p.x, p.y, p.z);
    beads.setMatrixAt(i, m);
    c.setHSL(0.125 - t * 0.04, 0.85, 0.72);
    beads.setColorAt(i, c);
  }
  beads.instanceColor.needsUpdate = true;
  g.add(beads);

  return { group: g, tube, beads, beadPts };
}

/* ------------------------------------------------------------- baubles */
export function buildBaubles() {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(1, 18, 14);
  // Standard, not Physical: clearcoat adds a whole extra shader branch for a
  // reflection nobody can see on a 10cm bauble.
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.9,
    roughness: 0.18,
    envMapIntensity: 1.6,
  });
  const count = 78;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const palette = [0xff5d73, 0x74e0c8, 0x9fb8ff, 0xffd76e, 0xff9fb4, 0xd7b8ff];

  for (let i = 0; i < count; i++) {
    const t = Math.pow(Math.random(), 0.8) * 0.96;
    const y = 0.7 + t * (TREE_HEIGHT - 1.4);
    const r = TREE_RADIUS * Math.pow(1 - t, 1.0) * (0.98 + Math.random() * 0.14) + 0.52;
    const a = Math.random() * Math.PI * 2;
    p.set(Math.cos(a) * r, y, Math.sin(a) * r);
    const sc = 0.075 + Math.random() * 0.11;
    s.setScalar(sc);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    c.set(palette[(Math.random() * palette.length) | 0]);
    mesh.setColorAt(i, c);
  }
  mesh.instanceColor.needsUpdate = true;
  g.add(mesh);
  return { group: g, mesh };
}

/* -------------------------------------------------------------- ground */
export function buildGround() {
  const geo = new THREE.CircleGeometry(26, 96);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(0x0b1830) }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
      void main(){
        float d = distance(vUv, vec2(0.5)) * 2.0;
        float ring = smoothstep(0.62, 0.2, d);
        vec3 col = uColor * (0.35 + ring*1.2);
        float fade = smoothstep(1.0, 0.25, d);
        gl_FragColor = vec4(col, fade * 0.85 * uOpacity);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.02;
  return m;
}

/* ----------------------------------------------------------- gifts */
export function buildGifts() {
  const g = new THREE.Group();
  const boxMat = [
    new THREE.MeshStandardMaterial({ color: 0xe2455c, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x2fb89a, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0x3d6bd8, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0xf0c14a, roughness: 0.45 }),
  ];
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c8,
    roughness: 0.30,
    metalness: 0.35,
    emissive: new THREE.Color(0x3a2d10),
  });

  const N = 9;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + 0.4;
    const r = 3.6 + Math.random() * 1.5;
    const s = 0.42 + Math.random() * 0.38;
    const box = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.86, s), boxMat[i % boxMat.length]);
    box.position.set(Math.cos(a) * r, s * 0.43, Math.sin(a) * r);
    box.rotation.y = Math.random() * Math.PI;
    g.add(box);

    const rib1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, s * 0.88, s * 0.13), ribbonMat);
    rib1.position.copy(box.position);
    rib1.rotation.copy(box.rotation);
    g.add(rib1);
    const rib2 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.13, s * 0.88, s * 1.02), ribbonMat);
    rib2.position.copy(box.position);
    rib2.rotation.copy(box.rotation);
    g.add(rib2);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(s * 0.16, s * 0.045, 8, 16), ribbonMat);
    bow.position.set(box.position.x, box.position.y + s * 0.46, box.position.z);
    bow.rotation.x = Math.PI / 2;
    g.add(bow);
  }
  return g;
}
