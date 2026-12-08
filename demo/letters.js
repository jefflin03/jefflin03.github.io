// The falling strand: letters of the DNA strand break loose, fall, pile up at the bottom of the
// viewport, then scatter and fade. Drawn on the fixed #fx canvas. Listens for:
//   'strand:fall'    { points: [{x,y,ch,color}] }  (client px)
//   'strand:restore'                                (clear immediately)
import { on, onFrame, MONO, reduceMotion, isPhone } from './core.js';

const cv = document.getElementById('fx');
const ctx = cv && cv.getContext('2d');

const G = 1900;            // gravity px/s^2
const SUB = 3;             // physics substeps per frame
const ITER = 2;            // collision relaxation passes per substep
const REST_FLOOR = .32, REST_PAIR = .18, FRICTION = .5;
const PILE_HOLD = 2.0;     // seconds the heap rests before scattering
const FADE = .9;           // seconds to fade out after the scatter burst

let L = [];                // letters
let unsub = null;          // onFrame unsubscribe while active
let clock = 0;             // seconds since the fall started
let lastRelease = 0, scatterAt = Infinity, scattered = false, fadeEnd = Infinity;
let W = 0, H = 0, dpr = 1, R = 8, FONT = '';
let painted = false;

// spatial hash (reused; realloc only when size changes)
let CS = 20, hc = 0, hr = 0, head = new Int32Array(0), next = new Int32Array(0);

function resize() {
  if (!cv) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  const fs = isPhone() ? 16 : 19;
  R = fs * .46;
  FONT = `700 ${fs}px ${MONO}`;
  CS = Math.ceil(R * 2.2);
  hc = Math.ceil(W / CS) + 1; hr = Math.ceil((H + 200) / CS) + 1;
  if (head.length < hc * hr) head = new Int32Array(hc * hr);
  if (L.length) paint();
}
addEventListener('resize', resize);
resize();

function clear() {
  if (ctx && painted) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); }
  painted = false;
}

function stop() {
  L = [];
  if (unsub) { unsub(); unsub = null; }
  clear();
}

function start(points) {
  stop();
  if (!ctx || !points || !points.length) return;
  resize();
  const pts = points.filter(p => p && p.ch && String(p.ch).trim());
  const n = pts.length;
  if (!n) return;
  // release order: one by one along the strand with a small stagger
  const stagger = Math.min(.03, 1.1 / n);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    L.push({
      x: p.x, y: p.y, vx: 0, vy: 0, a: 0, va: 0, ch: String(p.ch)[0], color: p.color || '#F3F0E8',
      rel: i * stagger + Math.random() * stagger * .6, live: false, alpha: 1, fadeAt: 0,
    });
  }
  lastRelease = (n - 1) * stagger + stagger * .6;
  clock = 0; scattered = false; fadeEnd = Infinity;
  scatterAt = reduceMotion ? Infinity : lastRelease + 1.0 + PILE_HOLD; // ~1s to fall and settle, then rest
  if (reduceMotion) { for (const l of L) l.fadeAt = .2 + Math.random() * .2; fadeEnd = .4 + .8; }
  unsub = onFrame(tick);
  paint();
}

function release(l) {
  l.live = true;
  l.vx = (Math.random() - .5) * 90;
  l.vy = -40 - Math.random() * 120;
  l.va = (Math.random() - .5) * 7;
}

function scatter() {
  scattered = true;
  let cx = 0, m = 0;
  for (const l of L) if (l.live) { cx += l.x; m++; }
  cx = m ? cx / m : W / 2;
  for (const l of L) {
    if (!l.live) release(l);
    const dir = (l.x < cx ? -1 : 1) * (Math.random() < .85 ? 1 : -1);
    l.vx = dir * (140 + Math.random() * 380);
    l.vy = -(180 + Math.random() * 420);
    l.va = (Math.random() - .5) * 14;
    l.fadeAt = clock + .12 + Math.random() * .35;
  }
  fadeEnd = clock + .5 + FADE;
}

function step(dt) {
  const n = L.length, r = R, d2 = 4 * r * r, floor = H - r - 2;
  for (let i = 0; i < n; i++) {
    const l = L[i]; if (!l.live) continue;
    l.vy += G * dt;
    l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.va * dt;
  }
  for (let it = 0; it < ITER; it++) {
    // hash
    head.fill(-1, 0, hc * hr);
    if (next.length < n) next = new Int32Array(n + 64);
    for (let i = 0; i < n; i++) {
      const l = L[i]; if (!l.live) continue;
      const gx = Math.min(hc - 1, Math.max(0, (l.x / CS) | 0)), gy = Math.min(hr - 1, Math.max(0, ((l.y + 200) / CS) | 0));
      const k = gy * hc + gx; next[i] = head[k]; head[k] = i;
    }
    for (let i = 0; i < n; i++) {
      const a = L[i]; if (!a.live) continue;
      const gx = Math.min(hc - 1, Math.max(0, (a.x / CS) | 0)), gy = Math.min(hr - 1, Math.max(0, ((a.y + 200) / CS) | 0));
      for (let oy = -1; oy <= 1; oy++) {
        const yy = gy + oy; if (yy < 0 || yy >= hr) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const xx = gx + ox; if (xx < 0 || xx >= hc) continue;
          for (let j = head[yy * hc + xx]; j !== -1; j = next[j]) {
            if (j <= i) continue;
            const b = L[j];
            let dx = b.x - a.x, dy = b.y - a.y, dd = dx * dx + dy * dy;
            if (dd >= d2) continue;
            if (dd < 1e-6) { dx = Math.random() - .5; dy = -.5; dd = dx * dx + dy * dy; }
            const dist = Math.sqrt(dd), nx = dx / dist, ny = dy / dist, push = (2 * r - dist) * .5;
            a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
            const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rv < 0) {
              const jn = -(1 + REST_PAIR) * rv * .5;
              a.vx -= jn * nx; a.vy -= jn * ny; b.vx += jn * nx; b.vy += jn * ny;
              // tangential scuff -> spin
              const tv = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
              a.va += tv * .012; b.va -= tv * .012;
              // contact friction so letters stack into a heap instead of sliding flat
              if (!scattered) { const jt = tv * FRICTION * .5; a.vx -= jt * ny; a.vy += jt * nx; b.vx += jt * ny; b.vy -= jt * nx; }
            }
          }
        }
      }
    }
    // floor and walls
    for (let i = 0; i < n; i++) {
      const l = L[i]; if (!l.live) continue;
      if (l.y > floor) {
        l.y = floor;
        if (l.vy > 0) l.vy = l.vy > 60 ? -l.vy * REST_FLOOR : 0;
        l.vx *= .9;
        l.va = l.va * .8 + (l.vx / r) * .2; // roll
      }
      if (!scattered) {
        if (l.x < r) { l.x = r; if (l.vx < 0) l.vx = -l.vx * .4; }
        else if (l.x > W - r) { l.x = W - r; if (l.vx > 0) l.vx = -l.vx * .4; }
      }
    }
  }
  // damping and settle the tilt once resting in the heap
  const damp = Math.exp(-dt * 1.2);
  for (let i = 0; i < n; i++) {
    const l = L[i]; if (!l.live) continue;
    l.va *= damp;
    if (!scattered && Math.abs(l.vx) + Math.abs(l.vy) < 25) l.va *= .9;
  }
}

function tick(s) {
  if (!L.length) return;
  const dt = s.dt || 1 / 60;
  clock += dt;
  if (reduceMotion) {
    for (const l of L) l.alpha = 1 - Math.min(1, Math.max(0, (clock - l.fadeAt) / .8));
    paint();
    if (clock > fadeEnd + .4) stop();
    return;
  }
  for (const l of L) if (!l.live && clock >= l.rel) release(l);
  if (!scattered && clock >= scatterAt) scatter();
  const h = dt / SUB;
  for (let k = 0; k < SUB; k++) step(h);
  if (scattered) {
    for (const l of L) l.alpha = 1 - Math.min(1, Math.max(0, (clock - l.fadeAt) / FADE));
    if (clock > fadeEnd + .1) { stop(); return; }
  }
  paint();
}

function paint() {
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (l.alpha <= .01) continue;
    const c = Math.cos(l.a) * dpr, sn = Math.sin(l.a) * dpr;
    ctx.setTransform(c, sn, -sn, c, l.x * dpr, l.y * dpr);
    ctx.globalAlpha = l.alpha;
    ctx.fillStyle = l.color;
    ctx.fillText(l.ch, 0, 1);
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  painted = true;
}

on('strand:fall', d => start(d && d.points));
on('strand:restore', stop);
