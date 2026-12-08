// Hero: a Stripe-style silk-ribbon DNA double helix on the fixed #gl canvas, driven by the scroll
// progress of #s-intro.
//   0.00–0.12  intro: slanted helix slowly spinning behind the intro text
//   0.12–0.25  zoom: text fades, camera dollies in, helix rolls to near-vertical in the center
//   0.25–0.62  unwind: a helicase travels down; strands above it separate and straighten
//   0.62–0.82  split: strand 1 (left) docks into railRect(); strand 2 breaks into letters at p = 0.70
//   0.82–1.00  handoff: docked strand holds, canvas fades out over 0.90–1.00, then rendering stops
//
// All geometry is computed on the CPU in client-pixel space (our own small perspective projection)
// and drawn with an orthographic camera whose units are CSS px. That makes docking into railRect()
// exact, and lets the fall event report client coordinates directly.
import * as THREE from 'three';
import {
  progress, seg, ease, clamp, lerp, onFrame, emit, railRect,
  RIBBON, BASE, RGB, reduceMotion, isPhone, S,
} from './core.js';

const canvas = document.getElementById('gl');
const introBox = document.getElementById('introBox');
const hint = document.getElementById('scrollHint');

// ---------------------------------------------------------------- model (units: helix radius = 1)
const HALF_LEN = 13;                    // helix spans y ∈ [-13, 13]
const PITCH = 3.4;                      // axis length per full turn
const KT = 2 * Math.PI / PITCH;         // twist rate (rad per unit y)
const INV_BN = 1 / Math.hypot(1, KT);   // binormal normaliser
const BP_STEP = PITCH / 24;             // base pairs: 24 per turn (dense, fine rungs)
const X0 = 1.75;                        // unwound strand distance from axis
const RIB_W = 0.7;                      // ribbon width
const HALF_RUNG = 0.85;                 // half-rung length once unwound
const P_FALL = 0.70;
const CREAM = [243 / 255, 240 / 255, 232 / 255];

// deterministic sequence (mulberry32)
function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(0x5eed);
const COMP = { A: 'T', T: 'A', C: 'G', G: 'C' };
const NB = Math.floor((2 * HALF_LEN) / BP_STEP);
const SEQ = [[], []];
for (let i = 0; i < NB; i++) {
  const c = 'ATCG'[(rand() * 4) | 0];
  SEQ[0].push(c); SEQ[1].push(COMP[c]);
}
const bpY = i => -HALF_LEN + (i + 0.5) * BP_STEP;

// ribbon gradient lookup (raw sRGB, we render without colour conversion)
const LUT = new Float32Array(256 * 3);
{
  const stops = RIBBON.map(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255));
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t)), f = t - k;
    for (let c = 0; c < 3; c++) LUT[i * 3 + c] = lerp(stops[k][c], stops[k + 1][c], f);
  }
}

// ---------------------------------------------------------------- three setup
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // additive maths in display space, like canvas 'lighter'
// Opaque clear in the page colour: identical to the page behind, and avoids premultiplied-alpha
// artefacts from additive blending. The handoff fades the canvas element itself.
renderer.setClearColor(new THREE.Color().setRGB(11 / 255, 10 / 255, 9 / 255, THREE.LinearSRGBColorSpace), 1);
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10); // y down, 1 unit = 1 CSS px

const additive = () => new THREE.LineBasicMaterial({
  vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
});

// helicase: a soft glowing ring around the axis with a translucent wedge splitting the fork
const hex3 = h => new THREE.Vector3(...[1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255));
const heliMat = new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uA: { value: hex3(RIBBON[1]) }, uB: { value: hex3(RIBBON[0]) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform float uTime, uAlpha; uniform vec3 uA, uB; varying vec2 vUv;
    void main(){
      vec2 q = vUv * 2.0 - 1.0; q.y = -q.y;               // q.y > 0 points up the helix (unwound side)
      vec2 e = vec2(q.x, (q.y + 0.08) * 2.6);              // ring seen slightly from above
      float r = length(e), ang = atan(e.y, e.x);
      float sh = 0.8 + 0.2 * sin(uTime * 2.2 + ang * 3.0);
      float ring = exp(-pow((r - 0.62) / 0.055, 2.0)) * sh;
      float ringSoft = exp(-pow((r - 0.62) / 0.2, 2.0)) * 0.25;
      float wd = abs(q.x) * 1.7 + q.y - 0.46;               // wedge pointing up into the fork
      float band = smoothstep(-0.42, -0.25, q.y);
      float wedge = smoothstep(0.03, -0.05, wd) * band;
      float edge = exp(-pow(wd / 0.025, 2.0)) * band;
      float halo = exp(-dot(q, q) * 3.0) * 0.22;
      vec3 col = mix(uA, uB, clamp(q.y * 0.7 + 0.5, 0.0, 1.0));
      vec3 c = col * (ring * 0.95 + ringSoft + wedge * 0.2 + edge * 0.55 + halo) + vec3(1.0) * (ring * 0.3 + edge * 0.15);
      gl_FragColor = vec4(c, uAlpha);
    }`,
});
const helicase = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), heliMat);
helicase.frustumCulled = false;
helicase.renderOrder = 2;
scene.add(helicase);

// ---------------------------------------------------------------- geometry buffers
let phone = isPhone();
let L = 0, M = 0;                       // lines per strand, samples per line
let strands = [], rungs = [];           // per strand: { mesh, pos, col }
let lineBase, lineProf, lineCos, lineSin;
const LET = new Float32Array(NB * 2);   // strand-2 letter anchor points (client px)

function build() {
  for (const o of [...strands, ...rungs]) { scene.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.dispose(); }
  strands = []; rungs = [];
  phone = isPhone();
  L = phone ? 22 : 56;
  M = phone ? 200 : 300;
  const jr = rng(77);
  lineBase = new Float32Array(L); lineProf = new Float32Array(L);
  lineCos = new Float32Array(L); lineSin = new Float32Array(L);
  for (let j = 0; j < L; j++) {
    const b = j / (L - 1) - 0.5;
    lineBase[j] = b + (jr() - 0.5) * 0.5 / (L - 1);     // slight irregular spacing reads as silk
    lineProf[j] = 0.3 + 0.7 * (1 - 4 * b * b);
    lineCos[j] = Math.cos(j * 0.45); lineSin[j] = Math.sin(j * 0.45);
  }
  for (let s = 0; s < 2; s++) {
    const pos = new Float32Array(L * M * 3), col = new Float32Array(L * M * 3);
    const idx = new Uint16Array(L * (M - 1) * 2);
    let k = 0;
    for (let j = 0; j < L; j++) for (let i = 0; i < M - 1; i++) { idx[k++] = j * M + i; idx[k++] = j * M + i + 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.LineSegments(g, additive());
    mesh.frustumCulled = false;
    scene.add(mesh);
    strands.push({ mesh, pos, col });

    const rp = new Float32Array(NB * 4 * 3), rc = new Float32Array(NB * 4 * 3);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3).setUsage(THREE.DynamicDrawUsage));
    rg.setAttribute('color', new THREE.BufferAttribute(rc, 3).setUsage(THREE.DynamicDrawUsage));
    const rmesh = new THREE.LineSegments(rg, additive());
    rmesh.frustumCulled = false;
    scene.add(rmesh);
    rungs.push({ mesh: rmesh, pos: rp, col: rc });
  }
}

// ---------------------------------------------------------------- per-point model + projection
const P = { x: 0, z: 0, wx: 0, wy: 0, wz: 0, hx: 0, hz: 0 };
let T = 0, spin = 0, yFork = -99, fAll = 0;

const undX = y => 0.22 * Math.sin(y * 0.33 + T * 0.55);
const undZ = y => 0.18 * Math.cos(y * 0.29 + T * 0.47);

// Strand s at axis height y: position, ribbon width vector, half-rung vector (all model space).
function strandAt(s, y) {
  const th = y * KT + spin + s * Math.PI, c = Math.cos(th), sn = Math.sin(th);
  const ux = undX(y), uz = undZ(y), side = s === 0 ? -1 : 1;
  let f = clamp((yFork - y) / 2.2); f = f * f * (3 - 2 * f); f += (1 - f) * fAll;
  const hx = c + ux, hz = sn + uz, sx = side * X0 + ux * 0.6, sz = uz * 0.3;
  P.x = hx + (sx - hx) * f; P.z = hz + (sz - hz) * f;
  // wound: ribbon lies in the cylinder surface (binormal), twisting gently toward radial
  const ph = 0.9 * Math.sin(y * 0.5 + T * 0.35 + s * 1.3), cp = Math.cos(ph), sp = Math.sin(ph);
  const wHx = cp * sn * INV_BN + sp * c, wHy = cp * KT * INV_BN, wHz = -cp * c * INV_BN + sp * sn;
  // unwound: ribbon faces the camera, rolling slightly
  const ph2 = 0.6 * Math.sin(y * 0.6 + T * 0.5 + s * 2.1), wSx = Math.cos(ph2), wSz = Math.sin(ph2);
  P.wx = (wHx + (wSx - wHx) * f) * RIB_W; P.wy = wHy * (1 - f) * RIB_W; P.wz = (wHz + (wSz - wHz) * f) * RIB_W;
  P.hx = -c * 0.94 * (1 - f) - side * HALF_RUNG * f; P.hz = -sn * 0.94 * (1 - f);
}

const cam = { cx: 0, cy: 0, a: 0, ca: 1, sa: 0, sc: 1, D: 8 };
const Q = { x: 0, y: 0, p: 1 };
function project(x, y, z) {
  const p = cam.D / (cam.D - z);
  Q.x = cam.cx + (x * cam.ca - y * cam.sa) * cam.sc * p;
  Q.y = cam.cy + (x * cam.sa + y * cam.ca) * cam.sc * p;
  Q.p = p;
}

function camStates(W, H) {
  return {
    A: { cx: W * (phone ? 0.62 : 0.6), cy: H * (phone ? 0.36 : 0.4), a: clamp(Math.atan2(W, H) * 0.85, 0.5, 1.0),
         sc: Math.hypot(W, H) / (phone ? 15 : 18), D: 9 },
    B: { cx: W * 0.5, cy: H * 0.5, a: 0.07, sc: phone ? W * 0.22 : Math.min(H / 5.2, W * 0.2), D: 6 },
  };
}

// dim the helix behind the intro text so it stays readable
let maskR = null, maskK = 0;
function textMask(x, y) {
  if (!maskR || maskK <= 0) return 1;
  const dx = Math.max(maskR.left - x, 0, x - maskR.right), dy = Math.max(maskR.top - y, 0, y - maskR.bottom);
  return 1 - 0.72 * maskK * (1 - seg(Math.hypot(dx, dy), 0, 70));
}

// ---------------------------------------------------------------- frame update
function update(p) {
  const W = innerWidth, H = innerHeight;
  const { A, B } = camStates(W, H);
  const z = reduceMotion ? (p >= 0.185 ? 1 : 0) : ease(seg(p, 0.12, 0.25));
  cam.cx = lerp(A.cx, B.cx, z); cam.cy = lerp(A.cy, B.cy, z); cam.a = lerp(A.a, B.a, z);
  cam.sc = lerp(A.sc, B.sc, z); cam.D = lerp(A.D, B.D, z);
  cam.ca = Math.cos(cam.a); cam.sa = Math.sin(cam.a);

  // visible axis range once zoomed, used for the helicase path and the dock mapping
  const yB = (H / 2) / (B.sc * Math.cos(B.a)), yA = -yB;
  yFork = p < 0.27 ? lerp(-HALF_LEN - 3, yA - 0.7, seg(p, 0.22, 0.27)) : lerp(yA - 0.7, yB + 0.9, seg(p, 0.27, 0.60));
  fAll = seg(p, 0.60, 0.62);

  // dock target (matches the rail drawn by cases.js: backbone at w-3u, rungs 11u to the left)
  const rr = railRect(), u = rr.w / 26;
  const kd = reduceMotion ? (p >= 0.66 ? 1 : 0) : seg(p, 0.62, 0.80);
  const dockX = rr.x + rr.w - 3 * u, dockW = 1.4 * u, dockTip = dockX - 11 * u;
  const lift = 1 + 0.9 * seg(p, 0.64, P_FALL);   // strand 2 rungs brighten before breaking apart

  if (maskR !== null || p < 0.25) maskR = p < 0.25 && introBox ? introBox.getBoundingClientRect() : null;

  for (let s = 0; s < 2; s++) {
    const st = strands[s], rg = rungs[s];
    const show = s === 0 || !fallen;
    st.mesh.visible = rg.mesh.visible = show;
    if (!show) continue;
    const docking = s === 0 && kd > 0;
    const pos = st.pos, col = st.col;

    // ribbon lines
    for (let i = 0; i < M; i++) {
      const y = -HALF_LEN + (2 * HALF_LEN * i) / (M - 1);
      strandAt(s, y);
      project(P.x, y, P.z);
      let sx = Q.x, sy = Q.y;
      let wvx = (P.wx * cam.ca - P.wy * cam.sa) * cam.sc * Q.p, wvy = (P.wx * cam.sa + P.wy * cam.ca) * cam.sc * Q.p;
      let depth = 0.42 + 0.58 * clamp((P.z + 1.2) / 2.4);
      let bright = clamp((HALF_LEN - Math.abs(y)) / 2), ki = 0;
      if (docking) {
        const v = (y - yA) / (yB - yA), vc = clamp(v);
        ki = reduceMotion ? kd : ease(clamp((kd - vc * 0.3) / 0.7));   // peels from the top first
        sx = lerp(sx, dockX, ki); sy = lerp(sy, rr.y + vc * rr.h, ki);
        wvx = lerp(wvx, dockW, ki); wvy *= 1 - ki;
        depth = lerp(depth, 0.9, ki);
        if (v < 0 || v > 1) bright *= 1 - ki;
      }
      bright *= depth * textMask(sx, sy);
      const dens = L / Math.max(Math.hypot(wvx, wvy), 0.75);   // energy-normalise edge-on ribbons
      const I = Math.min(0.5, 1.2 / dens) * bright;
      const g = clamp(0.52 * (sy / H) + 0.48 * (1 - sx / W) + (s ? 0.06 : -0.06));
      const gi = ((g * 255) | 0) * 3;
      const cr = lerp(LUT[gi], CREAM[0], ki), cg = lerp(LUT[gi + 1], CREAM[1], ki), cb = lerp(LUT[gi + 2], CREAM[2], ki);
      const wa = y * 1.7 + T * 0.8, wS = Math.sin(wa) * 0.03 * (1 - ki), wC = Math.cos(wa) * 0.03 * (1 - ki);
      for (let j = 0; j < L; j++) {
        const o = lineBase[j] + wS * lineCos[j] + wC * lineSin[j];
        const k = (j * M + i) * 3, b = I * lineProf[j];
        pos[k] = sx + wvx * o; pos[k + 1] = sy + wvy * o; pos[k + 2] = 0;
        col[k] = cr * b; col[k + 1] = cg * b; col[k + 2] = cb * b;
      }
    }
    st.mesh.geometry.attributes.position.needsUpdate = true;
    st.mesh.geometry.attributes.color.needsUpdate = true;

    // half-rungs: backbone -> toward partner, two hairlines each
    const rp = rg.pos, rc = rg.col, seq = SEQ[s];
    for (let i = 0; i < NB; i++) {
      const y = bpY(i);
      strandAt(s, y);
      project(P.x, y, P.z);
      let bx = Q.x, by = Q.y;
      const db = 0.42 + 0.58 * clamp((P.z + 1.2) / 2.4);
      const tz = P.z + P.hz;
      project(P.x + P.hx, y, tz);
      let tx = Q.x, ty = Q.y;
      let dt = 0.42 + 0.58 * clamp((tz + 1.2) / 2.4);
      let bright = clamp((HALF_LEN - Math.abs(y)) / 2) * textMask(bx, by) * (s === 1 ? lift : 1);
      let tipK = 0.3;
      if (docking) {
        const v = (y - yA) / (yB - yA), vc = clamp(v);
        const ki = reduceMotion ? kd : ease(clamp((kd - vc * 0.3) / 0.7));
        const yy = rr.y + vc * rr.h;
        bx = lerp(bx, dockX, ki); by = lerp(by, yy, ki); tx = lerp(tx, dockTip, ki); ty = lerp(ty, yy, ki);
        tipK = lerp(0.3, 0.75, ki);
        if (v < 0 || v > 1) bright *= 1 - ki;
      }
      if (s === 1) { LET[i * 2] = lerp(bx, tx, 0.55); LET[i * 2 + 1] = lerp(by, ty, 0.55); }
      let nx = -(ty - by), ny = tx - bx; const nl = Math.hypot(nx, ny) || 1; nx *= 0.5 / nl; ny *= 0.5 / nl;
      const rgb = RGB[seq[i]], bb = 0.62 * db * bright / 255, bt = 0.62 * dt * bright * tipK / 255;
      const k = i * 12;
      for (let m = 0; m < 2; m++) {
        const sgn = m ? 1 : -1, o = k + m * 6;
        rp[o] = bx + nx * sgn; rp[o + 1] = by + ny * sgn; rp[o + 2] = 0;
        rp[o + 3] = tx + nx * sgn; rp[o + 4] = ty + ny * sgn; rp[o + 5] = 0;
        rc[o] = rgb[0] * bb; rc[o + 1] = rgb[1] * bb; rc[o + 2] = rgb[2] * bb;
        rc[o + 3] = rgb[0] * bt; rc[o + 4] = rgb[1] * bt; rc[o + 5] = rgb[2] * bt;
      }
    }
    rg.mesh.geometry.attributes.position.needsUpdate = true;
    rg.mesh.geometry.attributes.color.needsUpdate = true;
  }

  // helicase at the fork
  const ha = seg(p, 0.25, 0.29) * (1 - seg(p, 0.58, 0.62));
  helicase.visible = ha > 0.001;
  if (helicase.visible) {
    project(undX(yFork), yFork, undZ(yFork));
    const size = 3.6 * cam.sc * Q.p;
    helicase.position.set(Q.x, Q.y, 0);
    helicase.scale.set(size, size, 1);
    helicase.rotation.z = cam.a;
    heliMat.uniforms.uAlpha.value = ha;
  }
}

// strand 2 as letters, client px, for letters.js
function fallPoints() {
  const W = innerWidth, H = innerHeight, pts = [];
  for (let i = 0; i < NB; i++) {
    const x = LET[i * 2], y = LET[i * 2 + 1];
    if (y < -0.08 * H || y > 1.08 * H || x < -20 || x > W + 20) continue;
    const ch = SEQ[1][i];
    pts.push({ x, y, ch, color: BASE[ch] });
  }
  if (pts.length <= 80) return pts;
  const step = pts.length / 80;
  return Array.from({ length: 80 }, (_, k) => pts[Math.floor(k * step)]);
}

// ---------------------------------------------------------------- DOM side: text fade, canvas fade
let lastText = -1, lastHint = -1, lastCanvas = '';
function setText(p) {
  const e = reduceMotion ? (p >= 0.15 ? 1 : 0) : ease(seg(p, 0.12, 0.22));
  const h = reduceMotion ? e : seg(p, 0.10, 0.17);
  maskK = 1 - e;
  if (introBox && e !== lastText) {
    introBox.style.opacity = String(1 - e);
    introBox.style.transform = reduceMotion ? '' : `translate3d(0, ${(-28 * e).toFixed(2)}px, 0)`;
    introBox.style.visibility = e >= 1 ? 'hidden' : '';
    lastText = e;
  }
  if (hint && h !== lastHint) {
    hint.style.opacity = String(1 - h);
    hint.style.transform = reduceMotion ? '' : `translate3d(0, ${(12 * h).toFixed(2)}px, 0)`;
    lastHint = h;
  }
}
function setCanvas(p) {
  const o = 1 - seg(p, 0.9, 1);
  const key = p >= 1 ? 'off' : o.toFixed(3);
  if (key === lastCanvas) return;
  lastCanvas = key;
  canvas.style.visibility = p >= 1 ? 'hidden' : '';
  canvas.style.opacity = p >= 1 ? '0' : key;
}

// ---------------------------------------------------------------- resize + loop
function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  camera.right = w; camera.bottom = h;
  camera.updateProjectionMatrix();
  if (isPhone() !== phone || !strands.length) build();
}

let fallen = false, idle = 0, clock = 0;

if (canvas && S.intro()) {
  resize();
  addEventListener('resize', resize);
  onFrame(({ dt }) => {
    if (document.hidden) return;
    const p = progress(S.intro());
    setText(p);
    setCanvas(p);

    if (fallen && p < P_FALL) { fallen = false; emit('strand:restore'); }
    if (p >= 1 && fallen) return;                      // past the intro: nothing to draw

    clock += dt;
    if (!reduceMotion && p < 0.62) idle += dt;         // idle spin only until the split
    T = reduceMotion ? 0 : clock;
    spin = idle * 0.22 + p * Math.PI * 2;
    heliMat.uniforms.uTime.value = T;
    update(p);

    if (!fallen && p >= P_FALL) {
      emit('strand:fall', { points: fallPoints() });
      fallen = true;
      strands[1].mesh.visible = rungs[1].mesh.visible = false;
    }
    if (p < 1) renderer.render(scene, camera);
  });
}

export {};
