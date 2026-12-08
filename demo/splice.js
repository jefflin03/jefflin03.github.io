// splice module: alternative splicing. A pre-mRNA (4 exons, 3 introns) is spliced into
// three isoforms, fully scroll-scrubbed. Every frame is a pure function of p = progress(#s-splice).
//
// Timeline (p):
//   0.00-0.12  strand draws on left->right, caption fades in
//   0.12-0.40  splice A: introns lift into lariats, detach, drift away; exons snap E1-E2-E3-E4 (Isoform 1)
//   0.40-0.47  hold
//   0.47-0.55  mature strand pulls apart into spread exons
//   0.55-0.85  splice B: E2 lifts out (exon skipping); E1-E3-E4 join (Isoform 2)
//   0.85-0.935 variant C: E3 lifts out, E2 drops back in; E1-E2-E4 (Isoform 3)
//   0.935-1    strand slims to a thin line, then slides down off-screen (handover to replication)
import { BASE, RGB, MONO, reduceMotion, isPhone, S, progress, seg, ease, lerp, clamp, onFrame } from './core.js';

const stage = document.getElementById('spliceStage');
const section = S.splice();
if (stage && section) init();

function init() {
  const KEYS = ['A', 'C', 'G', 'U'];             // E1..E4 colours: green, blue, yellow, purple
  const EL = [1.0, 0.75, 1.15, 0.9];             // relative exon lengths
  const INTRON_SEQ = ['GUAAGUCUAACUUCAG', 'GUGAGUUCCUAUCUAG', 'GUAUGUAACUUUCCAG'];

  const style = document.createElement('style');
  style.textContent = `
#spliceStage .sp-cv{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
#spliceStage .sp-cap{position:absolute;left:clamp(20px,6vw,96px);top:clamp(84px,15vh,150px);max-width:min(440px,calc(100vw - 150px));opacity:0;pointer-events:none;will-change:opacity,transform}
#spliceStage .sp-k{font-family:${MONO};font-size:.74rem;letter-spacing:.1em;text-transform:uppercase;color:#F3F0E8;margin:0 0 10px;display:flex;align-items:center;gap:10px}
#spliceStage .sp-k::before{content:"";width:18px;height:1px;background:${BASE.G};box-shadow:0 0 8px ${BASE.G}}
#spliceStage .sp-d{font-size:clamp(.92rem,1.15vw,1.05rem);line-height:1.5;color:#A39E93;margin:0}
#spliceStage .sp-iso{position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:6px;font-family:${MONO};white-space:nowrap;opacity:0;pointer-events:none;will-change:opacity,transform}
#spliceStage .sp-n{font-size:.8rem;letter-spacing:.08em;text-transform:uppercase;color:#F3F0E8}
#spliceStage .sp-s{font-size:.68rem;letter-spacing:.04em;color:#A39E93}
@media (max-width:700px){
  #spliceStage .sp-cap{top:72px;max-width:calc(100vw - 72px)}
  #spliceStage .sp-d{font-size:.88rem}
  #spliceStage .sp-n{font-size:.7rem}
  #spliceStage .sp-s{font-size:.6rem}
}`;
  document.head.appendChild(style);

  stage.insertAdjacentHTML('beforeend', `
<canvas class="sp-cv" aria-hidden="true"></canvas>
<div class="sp-cap"><p class="sp-k">Alternative splicing</p><p class="sp-d">One gene, many products: the same exons can be joined in different combinations.</p></div>
<div class="sp-iso"><span class="sp-n">Isoform 1</span><span class="sp-s">E1 · E2 · E3 · E4</span></div>
<div class="sp-iso"><span class="sp-n">Isoform 2</span><span class="sp-s">E1 · E3 · E4 · exon 2 skipped</span></div>
<div class="sp-iso"><span class="sp-n">Isoform 3</span><span class="sp-s">E1 · E2 · E4 · exon 3 skipped</span></div>`);

  const cv = stage.querySelector('.sp-cv');
  const ctx = cv.getContext('2d');
  const cap = stage.querySelector('.sp-cap');
  const isoEls = [...stage.querySelectorAll('.sp-iso')];

  let W = 0, H = 0, dpr = 1, L = null, K = null, dirty = true, visible = false, lastP = -1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = stage.clientWidth || innerWidth; H = stage.clientHeight || innerHeight;
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
    L = layout(); K = keyframes(L); dirty = false; lastP = -1;
  }
  new ResizeObserver(() => { dirty = true; }).observe(stage);
  addEventListener('resize', () => { dirty = true; });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) lastP = -1; },
    { rootMargin: '30% 0px 30% 0px' }).observe(section);

  // ---------- layout ----------
  function layout() {
    const phone = isPhone();
    const left = phone ? 20 : clamp(W * 0.06, 24, 96);
    const right = W - (phone ? 44 : 112);                   // keep clear of the fixed rail
    const IL = phone ? 0.42 : 0.85;                          // intron length (units)
    const U = EL.reduce((s, v) => s + v, 0) + 3 * IL;
    const u = Math.min((right - left) * (phone ? 0.96 : 0.9) / U, phone ? 80 : 150);
    const T = phone ? 16 : 22;
    const mid = (left + right) / 2;
    const cy = phone ? Math.min(H * 0.5, H - 90 - 120) : H * 0.53;   // phone: bottom 90px clear for nav pill
    const w = EL.map(v => v * u);
    const pre = []; let x = mid - U * u / 2;
    EL.forEach((v, i) => { pre.push(x); x += v * u + (i < 3 ? IL * u : 0); });
    return { phone, left, right, u, T, mid, cy, w, pre, lift: phone ? 52 : 78 };
  }
  function chain(L, ids) {
    let x = L.mid - ids.reduce((s, i) => s + L.w[i], 0) / 2; const pos = {};
    ids.forEach(i => { pos[i] = x; x += L.w[i]; });
    return pos;
  }
  function keyframes(L) {
    const pre = L.pre.map(x => ({ x, dy: 0, a: 1 }));
    const c1 = chain(L, [0, 1, 2, 3]), c2 = chain(L, [0, 2, 3]), c3 = chain(L, [0, 1, 3]);
    return {
      pre, spread: pre,
      iso1: [0, 1, 2, 3].map(i => ({ x: c1[i], dy: 0, a: 1 })),
      iso2: [0, 1, 2, 3].map(i => i === 1 ? { x: L.pre[1], dy: -L.lift, a: 0 } : { x: c2[i], dy: 0, a: 1 }),
      iso3: [0, 1, 2, 3].map(i => i === 2 ? { x: c2[2], dy: -L.lift, a: 0 } : { x: c3[i], dy: 0, a: 1 }),
    };
  }
  // Per-block interpolation: leaving blocks go early, entering blocks arrive late, staying blocks slide in `stay`.
  function mix(A, B, t, stay = [0, 1]) {
    return A.map((ka, i) => {
      const kb = B[i];
      let w;
      if (ka.a > .5 && kb.a < .5) w = seg(t, 0, .4);
      else if (ka.a < .5 && kb.a > .5) w = seg(t, .45, .95);
      else w = seg(t, stay[0], stay[1]);
      w = ease(w);
      return { x: lerp(ka.x, kb.x, w), dy: lerp(ka.dy, kb.dy, w), a: lerp(ka.a, kb.a, w) };
    });
  }

  // ---------- drawing helpers ----------
  const rgba = (k, a) => `rgba(${RGB[k][0]},${RGB[k][1]},${RGB[k][2]},${a})`;
  const tint = (k, m, a) => { const c = RGB[k]; return `rgba(${c.map(v => Math.round(v + (255 - v) * m)).join(',')},${a})`; };
  const bump = (x, a, b) => { const k = seg(x, a, b); return k > 0 && k < 1 ? Math.sin(Math.PI * k) : 0; };
  function pill(x, y, w, h, rl, rr) {
    rl = Math.min(rl, h / 2, w / 2); rr = Math.min(rr, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + rl, y); ctx.lineTo(x + w - rr, y);
    rr ? ctx.arcTo(x + w, y, x + w, y + rr, rr) : ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - rr);
    rr ? ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr) : ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + rl, y + h);
    rl ? ctx.arcTo(x, y + h, x, y + h - rl, rl) : ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + rl);
    rl ? ctx.arcTo(x, y, x + rl, y, rl) : ctx.lineTo(x, y);
    ctx.closePath();
  }
  const bez = (p0, p1, p2, p3, s) => { const m = 1 - s; return m * m * m * p0 + 3 * m * m * s * p1 + 3 * m * s * s * p2 + s * s * s * p3; };
  const dbez = (p0, p1, p2, p3, s) => { const m = 1 - s; return 3 * m * m * (p1 - p0) + 6 * m * s * (p2 - p1) + 3 * s * s * (p3 - p2); };

  function drawIntron(i, xa, xb, y, l, d, time) {
    const alpha = 1 - d;
    if (alpha <= 0.01) return;
    const mx = (xa + xb) / 2;
    const ax = lerp(xa, mx, d), bx = lerp(xb, mx, d);           // detach: ends pinch together
    const ox = d * (i - 1) * 22 + (reduceMotion ? 0 : Math.sin(time * .8 + i) * 4 * d);
    const oy = -d * L.lift * 1.15;
    const hh = l * L.lift * 1.25, cross = l * (L.phone ? 22 : 34);
    const span = bx - ax;
    const X = [ax + ox, lerp(ax + span / 3, mx + cross, l) + ox, lerp(bx - span / 3, mx - cross, l) + ox, bx + ox];
    const Y = [y + oy, y - hh + oy, y - hh + oy, y + oy];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(163,158,147,.62)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([2, 4]);
    ctx.lineDashOffset = reduceMotion ? 0 : -time * 6;
    ctx.beginPath(); ctx.moveTo(X[0], Y[0]); ctx.bezierCurveTo(X[1], Y[1], X[2], Y[2], X[3], Y[3]); ctx.stroke();
    ctx.setLineDash([]);
    // branch-point dot appears as the lariat closes
    if (l > .5 && !reduceMotion) {
      ctx.fillStyle = `rgba(243,240,232,${.5 * seg(l, .5, 1)})`;
      ctx.beginPath(); ctx.arc(bez(X[0], X[1], X[2], X[3], .92), bez(Y[0], Y[1], Y[2], Y[3], .92), 1.6, 0, 7); ctx.fill();
    }
    // a few faint bases riding the intron (GU ... AG)
    const n = L.phone ? 5 : 8, seq = INTRON_SEQ[i];
    const letters = seq.slice(0, n - 2) + 'AG';
    ctx.font = `${L.phone ? 8 : 9}px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(163,158,147,${.42 * (1 - .4 * l)})`;
    for (let k = 0; k < n; k++) {
      const s = (k + .5) / n;
      const px = bez(X[0], X[1], X[2], X[3], s), py = bez(Y[0], Y[1], Y[2], Y[3], s);
      const dx = dbez(X[0], X[1], X[2], X[3], s), dyy = dbez(Y[0], Y[1], Y[2], Y[3], s);
      const len = Math.hypot(dx, dyy) || 1, off = L.phone ? 7 : 9;
      ctx.fillText(letters[k], px + (dyy / len) * off, py - (dx / len) * off);
    }
    ctx.restore();
  }

  function render(p, time) {
    const { T, cy, w, phone } = L;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (p <= 0 || p >= 1) return;

    // --- exon states ---
    const a = seg(p, .12, .40);
    let E;
    if (p < .40) E = mix(K.pre, K.iso1, a, [.3, .8]);
    else if (p < .55) E = mix(K.iso1, K.spread, seg(p, .47, .55));
    else if (p < .85) E = mix(K.spread, K.iso2, seg(p, .55, .85), [.25, .7]);
    else E = mix(K.iso2, K.iso3, seg(p, .85, .90), [.25, .9]);

    const reveal = ease(seg(p, 0, .12));
    const thin = ease(seg(p, .935, .965));
    const drop = ease(seg(p, .95, 1)) * (H - cy + 40);
    const th = T * (1 - .86 * thin);
    const y0 = cy + drop;
    const pulse = reduceMotion ? 0 : Math.max(bump(p, .325, .37), bump(p, .748, .79), bump(p, .895, .918));
    const x0 = L.pre[0], x1 = L.pre[3] + w[3];

    ctx.save();
    if (reveal < 1) {
      const cx = lerp(x0 - 28, x1 + 28, reveal);
      ctx.beginPath(); ctx.rect(0, 0, cx, H); ctx.clip();
    }

    // --- fine ruler under the strand ---
    const rulerA = .08 * (1 - thin);
    if (rulerA > .005) {
      ctx.strokeStyle = `rgba(243,240,232,${rulerA})`; ctx.lineWidth = 1;
      const ry = Math.round(y0 + T / 2 + (phone ? 9 : 12)) + .5;
      ctx.beginPath(); ctx.moveTo(x0, ry); ctx.lineTo(x1, ry);
      const step = phone ? 12 : 16;
      for (let x = x0, k = 0; x <= x1 + .1; x += step, k++) { ctx.moveTo(Math.round(x) + .5, ry); ctx.lineTo(Math.round(x) + .5, ry + (k % 5 ? 2.5 : 5)); }
      ctx.stroke();
    }

    // --- tags: pre-mRNA / intron, 5' / 3' ends ---
    ctx.font = `${phone ? 9 : 10}px ${MONO}`; ctx.textBaseline = 'middle';
    const tagA = 1 - seg(p, .13, .19);
    if (tagA > .01) {
      ctx.fillStyle = `rgba(163,158,147,${.85 * tagA})`; ctx.textAlign = 'left';
      ctx.fillText('PRE-mRNA', x0, y0 - T / 2 - (phone ? 30 : 40));
      if (!phone) { ctx.textAlign = 'center'; ctx.fillText('intron', (L.pre[0] + w[0] + L.pre[1]) / 2, y0 - T / 2 - 40); }
    }
    const endA = (1 - thin) * .9;
    if (endA > .01) {
      ctx.fillStyle = `rgba(163,158,147,${endA})`;
      ctx.textAlign = 'right'; ctx.fillText('5′', E[0].x - 10, y0 + E[0].dy);
      ctx.textAlign = 'left'; ctx.fillText('3′', E[3].x + w[3] + 10, y0 + E[3].dy);
    }

    // --- introns (only during the pre-mRNA / splice A stretch) ---
    if (p < .40) {
      const l = ease(seg(a, 0, .4)), d = ease(seg(a, .62, .95));
      for (let i = 0; i < 3; i++) {
        const bob = reduceMotion ? 0 : Math.sin(time * 1.3 + i * 2.1) * 1.5 * (1 - l);
        drawIntron(i, E[i].x + w[i], E[i + 1].x, y0 + bob, l, d, time);
      }
    }

    // --- exon geometry & neighbours (for rounded ends / seams) ---
    const order = [0, 1, 2, 3].filter(i => E[i].a > .5).sort((m, n) => E[m].x - E[n].x);
    const rl = [th / 2, th / 2, th / 2, th / 2], rr = [th / 2, th / 2, th / 2, th / 2], seams = [];
    for (let k = 1; k < order.length; k++) {
      const pi = order[k - 1], ci = order[k];
      const gap = Math.max(E[ci].x - (E[pi].x + w[pi]), Math.abs(E[ci].dy - E[pi].dy));
      const r = (th / 2) * clamp(gap / 10);
      rr[pi] = Math.min(rr[pi], r); rl[ci] = Math.min(rl[ci], r);
      if (gap < 1.5) seams.push({ x: E[ci].x, y: y0 + E[ci].dy });
    }

    // --- exons ---
    const sheenX = reduceMotion ? null : lerp(L.left - 80, L.right + 80, ((time * .16) % 1.6) / 1.6 * 1.6 - .3);
    for (let i = 0; i < 4; i++) {
      const e = E[i]; if (e.a <= .01) continue;
      const k = KEYS[i], x = e.x, ww = w[i], y = y0 + e.dy - th / 2;
      ctx.save();
      ctx.globalAlpha = e.a;
      // glow + body
      pill(x, y, ww, th, rl[i], rr[i]);
      const g = ctx.createLinearGradient(0, y, 0, y + th);
      g.addColorStop(0, tint(k, .28, 1)); g.addColorStop(.55, rgba(k, 1)); g.addColorStop(1, tint(k, -.0, .82));
      ctx.fillStyle = g;
      ctx.shadowColor = rgba(k, reduceMotion ? .35 : .55);
      ctx.shadowBlur = (reduceMotion ? 8 : 16 + 10 * pulse) * dpr;
      ctx.fill();
      ctx.shadowBlur = 0;
      // hairline outline + top highlight
      ctx.lineWidth = 1; ctx.strokeStyle = tint(k, .55, .9); ctx.stroke();
      if (th > 6) {
        ctx.strokeStyle = 'rgba(255,255,255,.32)';
        ctx.beginPath(); ctx.moveTo(x + Math.max(rl[i], 3), y + 1.6); ctx.lineTo(x + ww - Math.max(rr[i], 3), y + 1.6); ctx.stroke();
      }
      // idle shimmer sweep
      if (sheenX !== null && thin < 1) {
        ctx.save(); pill(x, y, ww, th, rl[i], rr[i]); ctx.clip();
        const sg = ctx.createLinearGradient(sheenX - 50, 0, sheenX + 50, 0);
        sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(.5, 'rgba(255,255,255,.22)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg; ctx.fillRect(sheenX - 50, y, 100, th);
        ctx.restore();
      }
      // label
      const la = 1 - seg(thin, 0, .5);
      if (la > .01 && ww > 26) {
        ctx.globalAlpha = e.a * la;
        ctx.fillStyle = 'rgba(11,10,9,.84)';
        ctx.font = `700 ${phone ? 9 : 10.5}px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('E' + (i + 1), x + ww / 2, y + th / 2 + .5);
      }
      ctx.restore();
    }

    // --- splice junctions: fine seam + glow pulse on each join ---
    for (const s of seams) {
      ctx.strokeStyle = `rgba(11,10,9,${.55 * (1 - thin)})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(s.x) + .5, s.y - th / 2 + 1); ctx.lineTo(Math.round(s.x) + .5, s.y + th / 2 - 1); ctx.stroke();
      if (pulse > .01) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const R = T * 2.4;
        const rg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, R);
        rg.addColorStop(0, `rgba(255,250,235,${.75 * pulse})`); rg.addColorStop(.35, `rgba(255,230,180,${.22 * pulse})`); rg.addColorStop(1, 'rgba(255,230,180,0)');
        ctx.fillStyle = rg; ctx.fillRect(s.x - R, s.y - R, 2 * R, 2 * R);
        ctx.strokeStyle = `rgba(255,250,235,${.5 * pulse})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(s.x, s.y, th * (.7 + 1.2 * (1 - pulse)), 0, 7); ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();

    // --- draw-on leading spark ---
    if (reveal > 0 && reveal < 1 && !reduceMotion) {
      const sx = lerp(x0 - 28, x1 + 28, reveal), sa = Math.sin(Math.PI * reveal);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(sx, cy, 0, sx, cy, 26);
      rg.addColorStop(0, `rgba(243,240,232,${.8 * sa})`); rg.addColorStop(1, 'rgba(243,240,232,0)');
      ctx.fillStyle = rg; ctx.fillRect(sx - 26, cy - 26, 52, 52);
      ctx.restore();
    }
  }

  function updateDom(p) {
    const ca = seg(p, .01, .08) * (1 - seg(p, .94, .98));
    cap.style.opacity = ca.toFixed(3);
    cap.style.transform = `translate3d(0,${((1 - seg(p, .01, .08)) * 10).toFixed(1)}px,0)`;
    const isoA = [
      seg(p, .335, .37) * (1 - seg(p, .47, .50)),
      seg(p, .752, .785) * (1 - seg(p, .85, .87)),
      seg(p, .90, .915) * (1 - seg(p, .935, .95)),
    ];
    const ly = L.cy + L.T / 2 + (L.phone ? 22 : 30);
    isoEls.forEach((el, i) => {
      const o = isoA[i];
      el.style.opacity = o.toFixed(3);
      el.style.visibility = o > 0 ? 'visible' : 'hidden';
      if (o > 0) el.style.transform = `translate3d(${L.mid.toFixed(1)}px,${(ly + (1 - o) * 6).toFixed(1)}px,0) translateX(-50%)`;
    });
  }

  resize();
  onFrame(s => {
    if (!visible) return;
    if (dirty) resize();
    const p = progress(section);
    // reduced motion has no time-based flourishes, so skip redundant frames
    if (reduceMotion && p === lastP) return;
    lastP = p;
    render(p, reduceMotion ? 0 : s.t);
    updateDom(p);
  });
}
