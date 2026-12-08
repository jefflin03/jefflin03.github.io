// Section #s-seq: DNA replication (p 0..0.45), then the two daughter strands feed a sequencing
// grid that lights up like a flow cell being read (p 0.45..1). Contact row fades in from p 0.75.
// Click toy: clicking the stage (not links) drops short codons that light up the grid.
import { progress, seg, ease, clamp, lerp, onFrame, S, BASE, RGB, MONO, BG, reduceMotion, isPhone } from './core.js';

const stage = document.getElementById('seqStage');
const section = S.seq();

if (stage && section) init();

function init() {
  const KEYS = 'ACGT';
  const COMP = [3, 2, 1, 0];                 // A<->T, C<->G by index into KEYS
  const HEX = [BASE.A, BASE.C, BASE.G, BASE.T];
  const COL = [RGB.A, RGB.C, RGB.G, RGB.T];
  const CELL = 16, GAP = 2;
  const IDLE = [30, 26, 23], BGC = [11, 10, 9];
  const LEV = 32;

  /* ---------- cursor + css ---------- */
  let svgPaths = '', a = '', b = '', r = '';
  for (let i = 0; i <= 24; i++) {
    const y = 4 + i, ph = i / 24 * Math.PI * 2.2, x1 = 16 + 6 * Math.sin(ph), x2 = 16 - 6 * Math.sin(ph);
    a += (i ? 'L' : 'M') + x1.toFixed(1) + ' ' + y; b += (i ? 'L' : 'M') + x2.toFixed(1) + ' ' + y;
    if (i % 4 === 2) r += `<path d="M${x1.toFixed(1)} ${y}L${x2.toFixed(1)} ${y}" stroke="${HEX[(i / 4 | 0) % 4]}"/>`;
  }
  svgPaths = `<path d="${a}" stroke="#141210" stroke-width="4.5"/><path d="${b}" stroke="#141210" stroke-width="4.5"/>`
    + `<g stroke-width="2">${r}</g><path d="${a}" stroke="#F3F0E8" stroke-width="2"/><path d="${b}" stroke="#F3F0E8" stroke-width="2"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><g transform="rotate(-28 16 16)" fill="none" stroke-linecap="round">${svgPaths}</g></svg>`;
  const cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 16 16, crosshair`;

  const st = document.createElement('style');
  st.textContent = `
#seqStage{background:${BG};cursor:${cursor}}
#seqStage canvas{position:absolute;left:0;display:block;pointer-events:none}
#seqStage .seq-grid{z-index:1;width:100%}
#seqStage .seq-dna{z-index:2;top:0;width:100%;height:100%}
#seqStage .seq-bar{position:absolute;z-index:3;left:clamp(16px,4vw,56px);right:clamp(16px,4vw,56px);bottom:0;height:clamp(64px,9vw,96px);display:flex;align-items:center;justify-content:space-between;gap:24px;font-family:${MONO};pointer-events:none;opacity:0;visibility:hidden}
#seqStage .seq-bar .links{display:flex;flex-wrap:wrap;gap:8px 28px}
#seqStage .seq-bar a{pointer-events:auto;cursor:pointer;color:#F3F0E8;font-size:.9rem;line-height:1.4;border-bottom:1px solid rgba(243,240,232,.2);text-shadow:0 0 8px ${BG},0 0 3px ${BG},0 0 1px ${BG};transition:color .2s,border-color .2s}
#seqStage .seq-bar a:hover,#seqStage .seq-bar a:focus-visible{color:#FFCF33;border-color:#FFCF33;outline:none}
#seqStage .seq-bar .totop{font-size:1.05rem;border-bottom-color:transparent;padding:6px 2px}
@media (max-width:700px){#seqStage .seq-bar{bottom:90px;height:56px;gap:12px}#seqStage .seq-bar .links{gap:6px 18px}#seqStage .seq-bar a{font-size:.85rem}}
@media (prefers-reduced-motion:reduce){#seqStage .seq-bar a{transition:none}}`;
  document.head.appendChild(st);

  /* ---------- DOM ---------- */
  const gridCv = document.createElement('canvas'); gridCv.className = 'seq-grid'; gridCv.setAttribute('aria-hidden', 'true');
  const dnaCv = document.createElement('canvas'); dnaCv.className = 'seq-dna'; dnaCv.setAttribute('aria-hidden', 'true');
  const bar = document.createElement('div'); bar.className = 'seq-bar';
  bar.innerHTML = '<nav class="links" aria-label="Contact">'
    + '<a href="mailto:jeffylin03@gmail.com">Email</a>'
    + '<a href="https://www.linkedin.com/in/jeff-lin-9983b4251/" target="_blank" rel="noopener">LinkedIn</a>'
    + '<a href="https://www.instagram.com/jeffy.lin.184/" target="_blank" rel="noopener">Instagram</a>'
    + '</nav><a class="totop" href="#top" aria-label="Back to top">↑</a>';
  stage.append(gridCv, dnaCv, bar);
  const gx = gridCv.getContext('2d'), dx = dnaCv.getContext('2d');
  const glowCv = document.createElement('canvas'), glx = glowCv.getContext('2d');
  let glowImg = null;

  /* ---------- color tables (no per-frame string building) ---------- */
  const TAB = new Array(4 * (LEV + 1));
  const GR = new Uint8Array(4 * (LEV + 1)), GG = new Uint8Array(GR.length), GB = new Uint8Array(GR.length);
  for (let h = 0; h < 4; h++) for (let l = 0; l <= LEV; l++) {
    const t = l / LEV, c = COL[h], k = h * (LEV + 1) + l;
    TAB[k] = `rgb(${Math.round(IDLE[0] + (c[0] - IDLE[0]) * t)},${Math.round(IDLE[1] + (c[1] - IDLE[1]) * t)},${Math.round(IDLE[2] + (c[2] - IDLE[2]) * t)})`;
    GR[k] = Math.round(BGC[0] + (c[0] - BGC[0]) * t); GG[k] = Math.round(BGC[1] + (c[1] - BGC[1]) * t); GB[k] = Math.round(BGC[2] + (c[2] - BGC[2]) * t);
  }

  /* ---------- layout + grid model ---------- */
  let W = 0, H = 0, dpr = 1, phone = false, gridTop = 0, bandH = 0, clearB = 0;
  let cx = 0, amp = 20, kw = 0, RS = 15, spread = 120, spreadLen = 300;
  let cols = 0, rows = 0, N = 0, ox = 0, oy = 0;
  let str, hue, blobOf, noise, spk, spkHue, dyn, dynHue, cellKey;
  let nb = 0, bthr, bph, bw, bsh;

  function rnd(seed) { // deterministic hash -> 0..1
    let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }
  const baseAt = n => (Math.imul(n | 0, 2654435761) >>> 13) & 3;

  function layout() {
    const rc = stage.getBoundingClientRect();
    W = rc.width || innerWidth; H = rc.height || innerHeight;
    dpr = Math.min(devicePixelRatio || 1, 2);
    phone = isPhone();
    clearB = phone ? 90 : 0;
    bandH = Math.round(phone ? H * .3 : H * .45);
    gridTop = H - clearB - bandH;
    cx = W / 2;
    amp = phone ? 12 : 19;
    const pitch = phone ? 120 : 150;
    kw = Math.PI * 2 / pitch; RS = pitch / 10;
    spread = phone ? Math.min(W * .17, 64) : Math.min(W * .11, 150);
    spreadLen = Math.max(120, gridTop * .45);

    dnaCv.width = Math.round(W * dpr); dnaCv.height = Math.round(H * dpr);
    gridCv.style.top = gridTop + 'px'; gridCv.style.height = bandH + 'px';
    gridCv.width = Math.round(W * dpr); gridCv.height = Math.round(bandH * dpr);

    cols = Math.ceil(W / CELL); rows = Math.ceil(bandH / CELL); N = cols * rows;
    ox = (W - cols * CELL) / 2; oy = (bandH - rows * CELL) / 2;
    str = new Float32Array(N); hue = new Uint8Array(N); blobOf = new Int32Array(N).fill(-1);
    noise = new Float32Array(N); spk = new Float32Array(N); spkHue = new Uint8Array(N);
    dyn = new Float32Array(N); dynHue = new Uint8Array(N); cellKey = new Uint16Array(N);
    for (let i = 0; i < N; i++) noise[i] = .8 + .2 * rnd(i * 7 + 3);

    // blobs (clusters): dominant-blob per cell keeps hues pure
    nb = Math.max(12, Math.round(N / 10));
    bthr = new Float32Array(nb); bph = new Float32Array(nb); bw = new Float32Array(nb); bsh = new Float32Array(nb).fill(1);
    const xL = (cx - spread - ox) / CELL, xR = (cx + spread - ox) / CELL;
    const dist = (x, y) => Math.min(Math.hypot(x - xL, y * 1.25), Math.hypot(x - xR, y * 1.25));
    const dMax = Math.max(dist(0, rows), dist(cols, rows), dist(0, 0), dist(cols, 0), dist(cols / 2, rows), 1);
    for (let k = 0; k < nb; k++) {
      const bx = rnd(k * 13 + 1) * cols, by = rnd(k * 13 + 2) * rows, br = 1.6 + rnd(k * 13 + 3) * 2.8;
      const h = (rnd(k * 13 + 4) * 4) | 0, peak = .5 + .5 * rnd(k * 13 + 5);
      bthr[k] = clamp(dist(bx, by) / dMax) * .82 + rnd(k * 13 + 6) * .16;
      bph[k] = rnd(k * 13 + 7) * Math.PI * 2; bw[k] = 1.2 + rnd(k * 13 + 8) * 2.2;
      const i0 = Math.max(0, Math.floor(bx - br)), i1 = Math.min(cols - 1, Math.ceil(bx + br));
      const j0 = Math.max(0, Math.floor(by - br)), j1 = Math.min(rows - 1, Math.ceil(by + br));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const ddx = i + .5 - bx, ddy = j + .5 - by, q = (ddx * ddx + ddy * ddy) / (br * br);
        if (q >= 1) continue;
        const f = Math.pow(1 - q, 1.4) * peak, c = j * cols + i;
        if (f > str[c]) { str[c] = f; hue[c] = h; blobOf[c] = k; }
      }
    }
    glowCv.width = cols; glowCv.height = rows;
    glowImg = glx.createImageData(cols, rows);
    bursts.length = 0; pend.length = 0;
    gridIdle = false;
  }

  /* ---------- click toy: falling codons, bursts on the grid ---------- */
  const drops = [], bursts = [], pend = [];
  function land(x, seq, now) { // x in stage px
    const span = Math.min(140, seq.length * 14);
    for (let i = 0; i < seq.length; i++) {
      const h = KEYS.indexOf(seq[i]), px = x - span / 2 + span * (i + .5) / seq.length;
      if (bursts.length < 90) bursts.push({ x: px + (Math.random() - .5) * 10, y: 4 + Math.random() * CELL * 2, r0: CELL, grow: 30 + Math.random() * 60, k0: .95, h, t0: now + i * .045 });
      for (let m = 0; m < 5; m++) {
        const ang = Math.random() * Math.PI, d = Math.random() * 130;
        if (pend.length < 400) pend.push({ i: Math.floor((px + Math.cos(ang) * d - ox) / CELL), j: Math.floor(Math.sin(ang) * d * .8 / CELL), h: (Math.random() * 4) | 0, k: .9, t0: now + .15 + Math.random() * .9 });
      }
    }
  }
  function drop(clientX, clientY) {
    const rc = stage.getBoundingClientRect();
    const x = clientX - rc.left, y = clientY - rc.top, now = performance.now() / 1000;
    const n = 4 + ((Math.random() * 2) | 0);
    for (let i = 0; i < n; i++) {
      const len = 3 * (1 + ((Math.random() * 2) | 0)); let seq = '';
      for (let k = 0; k < len; k++) seq += KEYS[(Math.random() * 4) | 0];
      const d = { x: x + (i - (n - 1) / 2) * 26 + (Math.random() - .5) * 14, y, vx: (Math.random() - .5) * 90, vy: -160 - Math.random() * 160, rot: (Math.random() - .5) * .6, vr: (Math.random() - .5) * 3, seq, t0: now + i * .08 };
      if (reduceMotion || y >= gridTop) land(d.x, seq, now); else drops.push(d);
    }
  }
  stage.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('a,button')) return;
    drop(e.clientX, e.clientY);
  });

  /* ---------- grid draw ---------- */
  let spAcc = 0, gridIdle = false;
  function drawGrid(p, t, dt) {
    const q = seg(p, .45, .98), qq = q * 1.05;
    // per-blob shimmer (once per blob, not per cell)
    if (!reduceMotion) for (let k = 0; k < nb; k++) bsh[k] = .84 + .16 * Math.sin(t * bw[k] + bph[k]);
    // decays
    const sd = Math.exp(-dt / .3), dd = Math.exp(-dt / .22);
    for (let i = 0; i < N; i++) { if (spk[i] > .005) spk[i] *= sd; else spk[i] = 0; if (dyn[i] > .005) dyn[i] *= dd; else dyn[i] = 0; }
    // sparkles inside the read area
    if (!reduceMotion && q > 0) {
      spAcc += q * N * .03 * dt;
      while (spAcc >= 1) {
        spAcc -= 1;
        const i = (Math.random() * N) | 0, bk = blobOf[i];
        const ok = bk >= 0 ? qq - bthr[bk] > -.03 : Math.random() < q * .5;
        if (ok) { spk[i] = .7 + Math.random() * .4; spkHue[i] = (Math.random() * 4) | 0; }
      }
    }
    // pending landing sparkles
    for (let n = pend.length - 1; n >= 0; n--) {
      const s = pend[n]; if (t < s.t0) continue;
      if (s.i >= 0 && s.i < cols && s.j >= 0 && s.j < rows) { const c = s.j * cols + s.i; if (s.k > spk[c]) { spk[c] = s.k; spkHue[c] = s.h; } }
      pend[n] = pend[pend.length - 1]; pend.pop();
    }
    // bursts: stamp max into dyn
    for (let n = bursts.length - 1; n >= 0; n--) {
      const s = bursts[n], tt = t - s.t0; if (tt < 0) continue;
      const k = Math.exp(-tt / 1.9) * s.k0;
      if (k < .02) { bursts[n] = bursts[bursts.length - 1]; bursts.pop(); continue; }
      const rr = s.r0 + s.grow * (1 - Math.exp(-tt * 2.4)), r2 = rr * rr;
      const i0 = Math.max(0, Math.floor((s.x - rr - ox) / CELL)), i1 = Math.min(cols - 1, Math.floor((s.x + rr - ox) / CELL));
      const j0 = Math.max(0, Math.floor((s.y - rr - oy) / CELL)), j1 = Math.min(rows - 1, Math.floor((s.y + rr - oy) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const ex = ox + i * CELL + CELL / 2 - s.x, ey = oy + j * CELL + CELL / 2 - s.y, qd = (ex * ex + ey * ey) / r2;
        if (qd >= 1) continue;
        const f = (1 - qd) * (1 - qd) * k, c = j * cols + i;
        if (f > dyn[c]) { dyn[c] = f; dynHue[c] = s.h; }
      }
    }

    gx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gx.globalAlpha = 1;
    gx.fillStyle = BG; gx.fillRect(0, 0, W, bandH);
    const data = glowImg.data;
    let lit = 0;
    for (let i = 0; i < N; i++) {
      let M = 0, h = 0;
      const bk = blobOf[i];
      if (bk >= 0 && q > 0) {
        const x = qq - bthr[bk];
        if (x > 0) {
          const f = x < .04 ? x / .04 * 1.7 : 1 + .7 * Math.exp(-(x - .04) / .05);
          M = str[i] * f * bsh[bk]; h = hue[i];
        }
      }
      if (spk[i] > M) { M = spk[i]; h = spkHue[i]; }
      if (dyn[i] > M) { M = dyn[i]; h = dynHue[i]; }
      let l = 0;
      if (M > .02) { l = (M * 1.15 * noise[i] * LEV) | 0; if (l > LEV) l = LEV; if (l > 0) lit++; }
      const k = l ? h * (LEV + 1) + l : 0, o = i * 4;
      cellKey[i] = k;
      data[o] = GR[k]; data[o + 1] = GG[k]; data[o + 2] = GB[k]; data[o + 3] = 255;
    }
    // soft glow under the cells (shows through the gaps), then the cells themselves
    if (lit) {
      glx.putImageData(glowImg, 0, 0);
      gx.imageSmoothingEnabled = true;
      gx.globalAlpha = .75;
      gx.drawImage(glowCv, ox, oy, cols * CELL, rows * CELL);
      gx.globalAlpha = 1;
    }
    const cs = CELL - GAP, g2 = GAP / 2;
    let prev = -1;
    for (let j = 0, i = 0; j < rows; j++) {
      const y = oy + j * CELL + g2;
      for (let c = 0; c < cols; c++, i++) {
        const k = cellKey[i];
        if (k !== prev) { gx.fillStyle = TAB[k]; prev = k; }
        gx.fillRect(ox + c * CELL + g2, y, cs, cs);
      }
    }
    return lit;
  }

  /* ---------- DNA replication draw ---------- */
  // geometry state for the current frame
  let yEnd = 0, forkY = 0, lag = 0, twist = 0;
  const armD = y => { // horizontal offset of each daughter axis at screen y
    const s = y - forkY; if (s <= 0) return 0;
    const u = Math.min(1, s / spreadLen); return spread * (1 - (1 - u) * (1 - u));
  };
  const theta = y => (y - yEnd) * kw + twist;
  // which: 0 old strand 1 (left arm), 1 old strand 2 (right arm), 2 new strand on left, 3 new strand on right
  function sx(which, y) {
    const sn = amp * Math.sin(theta(y));
    if (y < forkY) return which === 0 ? cx + sn : cx - sn;
    const D = armD(y);
    if (which === 0) return cx - D + sn;
    if (which === 1) return cx + D - sn;
    if (which === 2) return cx - D - sn;
    return cx + D + sn;
  }
  function strokeStrand(which, y0, y1) {
    if (y1 <= y0) return;
    dx.beginPath();
    dx.moveTo(sx(which, y0), y0);
    for (let y = y0 + 3; y < y1; y += 3) dx.lineTo(sx(which, y), y);
    dx.lineTo(sx(which, y1), y1);
    dx.lineWidth = 5; dx.strokeStyle = 'rgba(243,240,232,.07)'; dx.stroke();
    dx.lineWidth = 1.4; dx.strokeStyle = which < 2 ? 'rgba(243,240,232,.9)' : 'rgba(243,240,232,.72)'; dx.stroke();
  }
  function rung(x1, x2, y, h1, h2, alpha) {
    const m = (x1 + x2) / 2;
    dx.globalAlpha = alpha;
    dx.beginPath(); dx.moveTo(x1, y); dx.lineTo(m, y); dx.strokeStyle = HEX[h1]; dx.stroke();
    dx.beginPath(); dx.moveTo(m, y); dx.lineTo(x2, y); dx.strokeStyle = HEX[h2]; dx.stroke();
  }

  function drawDNA(p, t, dt) {
    dx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dx.globalAlpha = 1;
    dx.clearRect(0, 0, W, H);
    const feed = seg(p, .45, 1) * H * 1.1;
    yEnd = lerp(-12, gridTop + 4, ease(seg(p, 0, .12))) + feed;
    forkY = p < .45 ? lerp(gridTop + 4, -60, ease(seg(p, .1, .45))) : -60;
    lag = RS * 2.5;
    twist = reduceMotion ? 0 : t * .5;

    const yTop = -14, yBot = Math.min(yEnd, gridTop + 2);
    if (yBot > yTop) {
      dx.save();
      dx.beginPath(); dx.rect(0, 0, W, gridTop + 2); dx.clip();
      dx.lineCap = 'round';
      // backbones
      strokeStrand(0, yTop, yBot);
      strokeStrand(1, yTop, yBot);
      const nb0 = Math.max(yTop, forkY + lag);
      strokeStrand(2, nb0, yBot);
      strokeStrand(3, nb0, yBot);
      // rungs + new bases, indexed along the strand so they travel with it
      dx.lineWidth = 2;
      dx.font = `700 ${phone ? 10 : 11}px ${MONO}`; dx.textAlign = 'center'; dx.textBaseline = 'middle';
      const n0 = Math.max(0, Math.ceil((yEnd - yBot) / RS)), n1 = Math.floor((yEnd - yTop) / RS);
      for (let n = n0; n <= n1; n++) {
        const y = yEnd - n * RS, th = theta(y), depth = .55 + .45 * Math.abs(Math.cos(th));
        const bA = baseAt(n), bB = COMP[bA];
        if (y < forkY) { rung(sx(0, y), sx(1, y), y, bA, bB, depth); continue; }
        const s = y - forkY, built = seg(s, lag, lag + RS * 1.5);
        const xo1 = sx(0, y), xo2 = sx(1, y);
        if (built <= 0) {
          // exposed bases: short stubs pointing at where the new strand will pair
          const xn1 = sx(2, y), xn2 = sx(3, y);
          rung(xo1, xo1 + (xn1 - xo1) * .38, y, bA, bA, depth * .9);
          rung(xo2, xo2 + (xn2 - xo2) * .38, y, bB, bB, depth * .9);
          continue;
        }
        const pop = .3 + .7 * built;
        const xn1 = lerp(xo1, sx(2, y), pop), xn2 = lerp(xo2, sx(3, y), pop);
        rung(xo1, xn1, y, bA, bB, depth * built);
        rung(xo2, xn2, y, bB, bA, depth * built);
        // freshly added nucleotides carry their letter for a moment
        const fresh = 1 - seg(s, lag + RS, lag + RS * 6);
        if (fresh > 0 && built > 0) {
          dx.globalAlpha = fresh * built;
          const off = phone ? 9 : 11;
          dx.fillStyle = HEX[bB]; dx.fillText(KEYS[bB], xn1 + (xn1 < xo1 ? -off : off), y);
          dx.fillStyle = HEX[bA]; dx.fillText(KEYS[bA], xn2 + (xn2 < xo2 ? -off : off), y);
        }
      }
      dx.globalAlpha = 1;
      dx.restore();
      // the two daughters meet the flow cell: soft glow where they land
      const glow = seg(p, .4, .55);
      if (glow > 0 && yEnd >= gridTop) {
        const D = armD(gridTop), rad = phone ? 40 : 70;
        for (let side = -1; side <= 1; side += 2) {
          const lx = cx + side * D, g = dx.createRadialGradient(lx, gridTop, 0, lx, gridTop, rad);
          g.addColorStop(0, `rgba(243,240,232,${(.22 * glow).toFixed(3)})`); g.addColorStop(1, 'rgba(243,240,232,0)');
          dx.fillStyle = g; dx.fillRect(lx - rad, gridTop - rad, rad * 2, rad * 2);
        }
      }
    }
    // falling codons from the click toy
    if (drops.length) {
      dx.font = `700 15px ${MONO}`; dx.textAlign = 'center'; dx.textBaseline = 'middle';
      const CW = 9.6;
      for (let n = drops.length - 1; n >= 0; n--) {
        const d = drops[n];
        if (t < d.t0) continue;
        d.vy += 1700 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.vr * dt;
        if (d.y + 8 >= gridTop + 4 || d.y > H + 80) { land(d.x, d.seq, t); drops[n] = drops[drops.length - 1]; drops.pop(); continue; }
        const c = Math.cos(d.rot) * dpr, s = Math.sin(d.rot) * dpr, len = d.seq.length * CW;
        dx.setTransform(c, s, -s, c, d.x * dpr, d.y * dpr);
        for (let i = 0; i < d.seq.length; i++) { dx.fillStyle = HEX[KEYS.indexOf(d.seq[i])]; dx.fillText(d.seq[i], -len / 2 + i * CW + CW / 2, 0); }
      }
      dx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  /* ---------- contact row ---------- */
  let barOp = -1;
  function setBar(p) {
    const o = Math.round(seg(p, .75, .9) * 100) / 100;
    if (o === barOp) return;
    barOp = o;
    bar.style.opacity = o;
    bar.style.visibility = o > .02 ? 'visible' : 'hidden';
  }

  /* ---------- loop, gated by visibility ---------- */
  let active = false, needLayout = true;
  new IntersectionObserver(es => { for (const e of es) active = e.isIntersecting; }, { rootMargin: '200px 0px' }).observe(section);
  new ResizeObserver(() => { needLayout = true; }).observe(stage);
  addEventListener('resize', () => { needLayout = true; });

  onFrame(s => {
    if (!active) return;
    if (needLayout) { needLayout = false; layout(); }
    const p = progress(section), t = s.t, dt = s.dt || 1 / 60;
    setBar(p);
    drawDNA(p, t, dt);
    // skip the grid pass while it is idle and nothing is happening on it
    const q = seg(p, .45, .98);
    if (q > 0 || bursts.length || pend.length || !gridIdle) {
      const lit = drawGrid(p, t, dt);
      gridIdle = q === 0 && !bursts.length && !pend.length && lit === 0;
    }
  });
}
