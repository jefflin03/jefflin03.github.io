// Shared scroll contract for the DNA demo. Every module imports from here.
export const BASE = { A: '#3DDC84', C: '#3B8BFF', G: '#FFCF33', T: '#F0452B', U: '#C07BFF' };
export const RGB = { A: [61,220,132], C: [59,139,255], G: [255,207,51], T: [240,69,43], U: [192,123,255] };
export const RIBBON = ['#FF7A3D', '#FF4FA3', '#8A5CFF', '#3B8BFF']; // Stripe-like gradient for the helix
export const BG = '#0b0a09';
export const MONO = '"Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isPhone = () => innerWidth < 700;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
// map x from [a,b] to 0..1, clamped
export const seg = (x, a, b) => clamp((x - a) / (b - a));
export const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

// Progress of a tall section through its sticky stage: 0 when its top hits the viewport top,
// 1 when its bottom reaches the viewport bottom.
export function progress(el) {
  const r = el.getBoundingClientRect();
  const span = r.height - innerHeight;
  return span <= 0 ? (r.top <= 0 ? 1 : 0) : clamp(-r.top / span);
}

// The fixed right-edge rail where the docked template strand lives (client coords).
// The hero docks its strand into exactly this box; the rail module draws it from then on.
export function railRect() {
  const phone = isPhone();
  const w = phone ? 18 : 26, right = phone ? 10 : 22, top = phone ? 70 : 96, bottom = phone ? 96 : 48;
  return { x: innerWidth - right - w, y: top, w, h: innerHeight - top - bottom };
}

// One rAF loop for everyone. cb(state) where state = { t (seconds), dt, scrollY, vh, vw }.
const subs = new Set();
let last = 0;
function frame(now) {
  const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
  const s = { t: now / 1000, dt, scrollY, vh: innerHeight, vw: innerWidth };
  subs.forEach(cb => { try { cb(s); } catch (e) { console.error(e); } });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
export const onFrame = cb => (subs.add(cb), () => subs.delete(cb));

// Event bus between modules.
//  'strand:fall'  detail: { points: [{x,y,ch,color}] }  hero -> letters (the falling strand, client coords)
//  'strand:restore'                                     hero -> letters (user scrolled back up; clear letters)
export const bus = new EventTarget();
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
export const on = (name, fn) => bus.addEventListener(name, e => fn(e.detail));

// Section elements
export const S = {
  intro: () => document.getElementById('s-intro'),
  cases: () => document.getElementById('s-cases'),
  splice: () => document.getElementById('s-splice'),
  seq: () => document.getElementById('s-seq'),
};
