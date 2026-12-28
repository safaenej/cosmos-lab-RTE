/* Overview animations. A small 2D sketch: photons travel in straight lines until they touch one of the drawn particles,
   then they are absorbed or change direction. Colours are those of the 3D view. No number of the site comes from here. */
import { $ } from './dom.js';

type Point = [number, number];
type Fate = 'direct' | 'once' | 'away' | 'absorbed';
interface Grain {
  x: number;
  y: number;
  r: number;
}
interface Track {
  pts: Point[];
  hits: Grain[];
  fate: Fate;
}
/** at: distance at each corner. len: total length. */
interface Measured {
  pts: Point[];
  at: number[];
  len: number;
}
interface Photon extends Track, Measured {
  g: SVGGElement;
  line: SVGPolylineElement;
  tail: SVGPolylineElement[];
  marks: [SVGCircleElement, SVGCircleElement][];
  halo: SVGCircleElement;
  dot: SVGCircleElement;
  stop: SVGElement | null;
  s: number;
  end: number;
}

const NS = 'http://www.w3.org/2000/svg';
const hero = $<SVGGElement>('hero-ph');
const COL: Record<Fate, string> = { direct: '#1ff25c', once: '#ff5148', away: '#4a92ff', absorbed: '#bd4dff' };
const el = <K extends keyof SVGElementTagNameMap>(n: K, a: Record<string, string | number>, p?: Element): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, String(a[k]));
  if (p) p.appendChild(e);
  return e;
};

// Particles: fixed random positions, optical depth of the sketch close to 1.
let seed = 11;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const W0 = 1200,
  H0 = 380,
  MID = 190,
  OUT = 206,
  FACE = 996,
  D0 = 98,
  D1 = 282,
  parts: Grain[] = [];
const busy = (x: number, y: number) => (x < 222 && y > 130 && y < 292) || (x > 980 && y > 70 && y < 352); // source, detector and their names
while (parts.length < 92) {
  const p = { x: 10 + rnd() * (W0 - 20), y: 10 + rnd() * (H0 - 20), r: 2.2 + rnd() * 2.2 };
  if (!busy(p.x, p.y) && parts.every(q => Math.hypot(p.x - q.x, p.y - q.y) > 26)) parts.push(p);
}
const gp = $('hero-pt');
for (const p of parts) el('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: p.r.toFixed(1) }, gp);

function firstHit(x: number, y: number, dx: number, dy: number, skip: Grain | null): Grain | null {
  let best: Grain | null = null,
    bd = 1e9;
  for (const p of parts) {
    if (p === skip) continue;
    const a = (p.x - x) * dx + (p.y - y) * dy;
    if (a <= 0 || a >= bd) continue;
    if (Math.abs((p.x - x) * dy - (p.y - y) * dx) < p.r) {
      best = p;
      bd = a;
    }
  }
  return best;
}
const HG = 0.8;
function deflection(): number {
  const s = (1 - HG * HG) / (1 - HG + 2 * HG * Math.random()),
    c = (1 + HG * HG - s * s) / (2 * HG);
  return Math.acos(Math.max(-1, Math.min(1, c))) * (Math.random() < 0.5 ? -1 : 1);
}
// Full path of one photon, decided at launch. Light scattered twice or more is left out, as in the app.
function path(): Track {
  for (;;) {
    let x = OUT,
      y = MID + (Math.random() - 0.5) * 46,
      a = ((y - MID) / 23) * 0.025,
      n = 0,
      last: Grain | null = null;
    const pts: Point[] = [[x, y]],
      hits: Grain[] = [];
    for (;;) {
      const dx = Math.cos(a),
        dy = Math.sin(a),
        h = firstHit(x, y, dx, dy, last);
      const yf = dx > 0 ? y + (dy / dx) * (FACE - x) : -1,
        seen = yf > D0 && yf < D1;
      if (h && !(seen && h.x > FACE)) {
        pts.push([h.x, h.y]);
        hits.push(h);
        x = h.x;
        y = h.y;
        last = h;
        if (Math.random() < 0.25) return { pts, hits, fate: 'absorbed' };
        if (++n > 1) break;
        a += deflection();
        continue;
      }
      if (seen) {
        pts.push([FACE, yf]);
        return { pts, hits, fate: n ? 'once' : 'direct' };
      }
      let t = 1e9;
      if (dx > 0) t = (W0 + 14 - x) / dx;
      if (dx < 0) t = (-14 - x) / dx;
      if (dy > 0) t = Math.min(t, (H0 + 14 - y) / dy);
      if (dy < 0) t = Math.min(t, (-14 - y) / dy);
      const ex = x + dx * t,
        ey = y + dy * t;
      if (inBody(x, y, ex, ey)) break;
      pts.push([ex, ey]);
      return { pts, hits, fate: 'away' };
    }
  }
}
// True when a straight line would cross the drawing of the source or of the detector.
function inBody(x: number, y: number, ex: number, ey: number): boolean {
  for (let i = 0; i <= 80; i++) {
    const u = x + ((ex - x) * i) / 80,
      v = y + ((ey - y) * i) / 80;
    if ((u > 40 && u < 204 && v > 142 && v < 238) || (u > 1000 && u < 1130 && v > 80 && v < 300)) return true;
  }
  return false;
}
function measure<T extends { pts: Point[] }>(p: T): T & Measured {
  const at = [0];
  for (let i = 1; i < p.pts.length; i++) at.push(at[i - 1] + Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]));
  return { ...p, at, len: at[at.length - 1] };
}
// Position after a distance s, and the line travelled so far.
function travel(p: Measured, s: number): { x: number; y: number; i: number; line: string } {
  s = Math.min(s, p.len);
  let i = 1;
  while (i < p.at.length - 1 && p.at[i] < s) i++;
  const f = (s - p.at[i - 1]) / (p.at[i] - p.at[i - 1] || 1),
    A = p.pts[i - 1],
    B = p.pts[i],
    x = A[0] + (B[0] - A[0]) * f,
    y = A[1] + (B[1] - A[1]) * f;
  return {
    x,
    y,
    i,
    line: p.pts
      .slice(0, i)
      .concat([[x, y]])
      .map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1))
      .join(' '),
  };
}

function part(p: Measured, a: number, b: number): string {
  const A = travel(p, a),
    B = travel(p, b),
    m = p.pts.slice(A.i, B.i);
  return [[A.x, A.y], ...m, [B.x, B.y]].map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
}

const SPEED = 300,
  FADE = 0.9,
  live: Photon[] = [];
let wait = 0;
const TAIL = 120;
function launch(): void {
  const p = measure(path()),
    c = COL[p.fate],
    g = el('g', {}, hero);
  const line = el('polyline', { fill: 'none', stroke: c, 'stroke-width': 1.6, 'stroke-linejoin': 'round', opacity: 0.42 }, g);
  const tail = [
    [11, 0.13],
    [5, 0.4],
    [2.6, 0.9],
  ].map(w =>
    el(
      'polyline',
      { fill: 'none', stroke: c, 'stroke-width': w[0], 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: w[1] },
      g,
    ),
  );
  const marks = p.hits.map((h): [SVGCircleElement, SVGCircleElement] => [
    el('circle', { cx: h.x, cy: h.y, r: h.r + 7, fill: c, opacity: 0 }, g),
    el('circle', { cx: h.x, cy: h.y, r: h.r + 1.5, fill: '#eef2f4', opacity: 0 }, g),
  ]);
  const halo = el('circle', { r: 11, fill: c, opacity: 0.28 }, g);
  const dot = el('circle', { r: 4.6, fill: '#fff', stroke: c, 'stroke-width': 2.4 }, g);
  const z = p.pts[p.pts.length - 1];
  let stop: SVGElement | null = null;
  if (p.fate === 'absorbed') stop = el('circle', { cx: z[0], cy: z[1], r: 8, fill: 'none', stroke: c, 'stroke-width': 3, opacity: 0 }, g);
  if (p.fate === 'direct' || p.fate === 'once') stop = el('ellipse', { cx: FACE + 2, cy: z[1], rx: 5, ry: 15, fill: c, opacity: 0 }, g);
  live.push({ ...p, g, line, tail, marks, halo, dot, stop, s: 0, end: 0 });
}
function stepHero(dt: number): void {
  wait -= dt;
  if (wait <= 0 && live.length < 26) {
    launch();
    wait = 0.2 + Math.random() * 0.25;
  }
  for (let k = live.length - 1; k >= 0; k--) {
    const p = live[k];
    p.s += SPEED * dt;
    if (p.s >= p.len) p.end += dt;
    if (p.end > FADE) {
      p.g.remove();
      live.splice(k, 1);
    }
  }
}
function drawHero(): void {
  for (const p of live) {
    const q = travel(p, p.s),
      out = p.end > 0;
    p.line.setAttribute('points', q.line);
    p.tail.forEach((e, j) => {
      const from = Math.min(p.s, p.len) - TAIL * (1 - j * 0.25) * (out ? Math.max(0, 1 - p.end * 3) : 1);
      e.setAttribute('points', part(p, Math.max(0, from), Math.min(p.s, p.len)));
    });
    for (const c of [p.dot, p.halo]) {
      c.setAttribute('cx', String(q.x));
      c.setAttribute('cy', String(q.y));
      c.style.display = out ? 'none' : '';
    }
    p.marks.forEach((m, j) => {
      const on = p.s >= p.at[j + 1];
      m[0].setAttribute('opacity', on ? '.35' : '0');
      m[1].setAttribute('opacity', on ? '1' : '0');
    });
    if (p.stop) {
      p.stop.setAttribute('opacity', out ? '.95' : '0');
      if (p.fate === 'absorbed') p.stop.setAttribute('r', (6 + 16 * Math.min(1, p.end / FADE)).toFixed(1));
    }
    p.g.setAttribute('opacity', String(out ? Math.max(0, 1 - p.end / FADE) : 1));
  }
}

// One small scene above each term of the equation. The dashed line is the direction u, the grey disk is a particle.
const L = 40,
  P: Point = [110, L],
  W = 220;
const scenes: Record<string, { c: string; paths: Point[][]; stop?: boolean }> = {
  absorbed: { c: '#c566ff', paths: [[[4, L], P]], stop: true },
  out: {
    c: '#5b9dff',
    paths: [
      [[4, L], P, [190, 4]],
      [[4, L], P, [178, 76]],
      [[4, L], P, [128, 2]],
    ],
  },
  into: {
    c: '#ff5f57',
    paths: [
      [[40, 2], P, [W - 26, L]],
      [[28, 78], P, [W - 26, L]],
      [[132, 2], P, [W - 26, L]],
    ],
  },
};
// Left side of the equation: the curve is I along u, the short line is its slope, u·∇I = dI/ds.
const cv = document.querySelector('[data-term=change]'),
  CX = 26,
  CW = 158,
  CY = 68;
const inten = (t: number) => 0.95 * Math.exp(-2.2 * t),
  cy = (t: number) => CY - 58 * inten(t);
let ch: { drop: SVGPathElement; tan: SVGPathElement; dot: SVGCircleElement } | null = null;
if (cv) {
  const txt = (x: number, y: number, t: string, w: number) => {
    el(
      'text',
      {
        x,
        y,
        fill: '#eef2f4',
        'font-size': 20,
        'font-weight': w,
        'font-style': w === 700 ? 'normal' : 'italic',
        'font-family': 'Barlow,Arial,sans-serif',
      },
      cv,
    ).textContent = t;
  };
  el('path', { d: `M${CX} 8V${CY}H198`, stroke: '#7a8992', 'stroke-width': 1.5, fill: 'none' }, cv);
  el('path', { d: `M193 ${CY - 6}l8 6l-8 6`, stroke: '#bac5cb', 'stroke-width': 2, fill: 'none' }, cv);
  txt(6, 22, 'I', 500);
  txt(206, CY + 7, 'u', 700);
  let p = '';
  for (let k = 0; k <= 80; k++) p += (k ? 'L' : 'M') + (CX + (CW * k) / 80).toFixed(1) + ' ' + cy(k / 80).toFixed(1);
  el('path', { d: p + `V${CY}H${CX}Z`, fill: '#eef2f4', opacity: 0.1 }, cv);
  el('path', { d: p, stroke: '#9aa6ad', 'stroke-width': 2.4, fill: 'none' }, cv);
  ch = {
    drop: el('path', { stroke: '#7a8992', 'stroke-width': 1.3, 'stroke-dasharray': '3 4' }, cv),
    tan: el('path', { stroke: '#eef2f4', 'stroke-width': 3, 'stroke-linecap': 'round' }, cv),
    dot: el('circle', { r: 5, fill: '#eef2f4' }, cv),
  };
}
function drawChange(): void {
  if (!ch) return;
  const T = 6,
    q = (clock % T) / T,
    t = 0.07 + 0.86 * q,
    x = CX + CW * t,
    y = cy(t),
    g = (cy(t + 0.004) - cy(t - 0.004)) / (0.008 * CW),
    n = 24 / Math.hypot(1, g),
    a = Math.min(1, q / 0.06, (1 - q) / 0.06);
  ch.dot.setAttribute('cx', String(x));
  ch.dot.setAttribute('cy', String(y));
  ch.tan.setAttribute('d', `M${x - n} ${y - n * g}L${x + n} ${y + n * g}`);
  ch.drop.setAttribute('d', `M${x} ${y}V${CY}`);
  for (const e of [ch.drop, ch.tan, ch.dot]) e.setAttribute('opacity', Math.max(0, a).toFixed(2));
}
const list: { stop: SVGPathElement | null; run: Measured[]; line: SVGPolylineElement; dot: SVGCircleElement }[] = [];
for (const svg of document.querySelectorAll<SVGSVGElement>('[data-term]')) {
  const s = scenes[svg.dataset.term ?? ''];
  if (!s) continue;
  el('path', { d: `M4 ${L}H${W - 22}`, stroke: '#7a8992', 'stroke-width': 1.5, 'stroke-dasharray': '4 5', fill: 'none' }, svg);
  el('path', { d: `M${W - 26} ${L - 6}l8 6l-8 6`, stroke: '#bac5cb', 'stroke-width': 2, fill: 'none' }, svg);
  el(
    'text',
    { x: W - 12, y: L + 7, fill: '#eef2f4', 'font-size': 21, 'font-weight': 700, 'font-family': 'Barlow,Arial,sans-serif' },
    svg,
  ).textContent = 'u';
  el('circle', { cx: P[0], cy: P[1], r: 8, fill: '#8d9aa2' }, svg);
  const run = s.paths.map(p => measure({ pts: p }));
  const line = el('polyline', { fill: 'none', stroke: s.c, 'stroke-width': 2.5, 'stroke-linejoin': 'round', opacity: 0.55 }, svg),
    dot = el('circle', { r: 5, fill: s.c }, svg);
  const stop = s.stop
    ? el('path', { d: `M${P[0] - 9} ${P[1] - 9}l18 18m0 -18l-18 18`, stroke: s.c, 'stroke-width': 3.5, opacity: 0 }, svg)
    : null;
  list.push({ stop, run, line, dot });
}
const V = 95,
  REST = 0.8;
let clock = 1.75;
function drawTerms(): void {
  drawChange();
  for (const s of list) {
    const T = 3,
      n = Math.floor(clock / T),
      p = s.run[n % s.run.length],
      d = (clock - n * T) * V,
      q = travel(p, d),
      over = (d - p.len) / V,
      a = over > 0 ? Math.max(0, 1 - over / REST) : 1;
    s.line.setAttribute('points', q.line);
    s.line.setAttribute('opacity', String(0.55 * a));
    s.dot.setAttribute('cx', String(q.x));
    s.dot.setAttribute('cy', String(q.y));
    s.dot.setAttribute('opacity', String(over > 0 ? 0 : a));
    if (s.stop) s.stop.setAttribute('opacity', String(over > 0 ? a : 0));
  }
}

// Runs only while a picture is on screen. Starts paused when the system asks for less motion.
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches,
  raf = 0,
  before = 0;
const seen = new Set<string | undefined>(),
  btn = $('hero-play');
function frame(t: number): void {
  raf = 0;
  const dt = Math.min(0.05, before ? (t - before) / 1000 : 0);
  before = t;
  if (seen.has('hero')) {
    stepHero(dt);
    drawHero();
  }
  if (seen.has('terms')) {
    clock += dt;
    drawTerms();
  }
  go();
}
function go(): void {
  if (!raf && !paused && seen.size && !document.hidden) raf = requestAnimationFrame(frame);
  else if (!raf) before = 0;
}
function label(): void {
  btn.textContent = paused ? 'Play' : 'Pause';
  btn.setAttribute('aria-label', (paused ? 'Play' : 'Pause') + ' the animations');
}
btn.addEventListener('click', () => {
  paused = !paused;
  label();
  before = 0;
  if (paused) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  go();
});
document.addEventListener('visibilitychange', () => {
  before = 0;
  go();
});
const io = new IntersectionObserver(es => {
  for (const e of es) seen[e.isIntersecting ? 'add' : 'delete']((e.target as HTMLElement).dataset.anim);
  before = 0;
  go();
});
document.querySelectorAll('[data-anim]').forEach(e => io.observe(e));
for (let i = 0; i < 160; i++) stepHero(0.03);
drawHero();
drawTerms();
label();
