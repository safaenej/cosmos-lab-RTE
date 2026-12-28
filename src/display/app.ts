/* The page: form, live results, plots, retrieval and buttons. The calculations run in the workers. */
import type {
  Summary,
  Curves,
  EngineName,
  Estimate,
  MediumInput,
  PointReply,
  RetrieveBase,
  Row,
  Setup,
  Shape,
  SizedMedium,
  Sizes,
  Surface,
  SweepJob,
  SweepKey,
} from '../types.js';
import { models, sources } from '../edition.js';
import { decreasing, invert } from '../engine/checks.js';
import { table, type Distribution, type SizeTable } from '../physics/particles.js';
import { area, twoDisks } from '../physics/surfaces.js';
import { createBench, type Bench } from './bench.js';
import { chart, keyOf, tableHTML, type Dot, type Line, type View } from './chart.js';
import { $, all as everything, button, input, select } from './dom.js';
import { F, P, REF, base, own, rowsOf, sized, type Block, type Field, type FormKey, type NumberKey, type State } from './fields.js';
import { D2R, esc, num, pct, sig, watts } from './format.js';
import { showCalc } from './page-calc.js';
import { showModel } from './page-model.js';
import { channel, createPool } from './pool.js';

/** The result on screen. done: the uncertainty goal is reached. */
export interface Live extends PointReply {
  done?: boolean;
}
export type Grains = SizeTable | { error: string } | null;
interface Sweep {
  rows: Row[];
  done?: boolean;
}
const MODES = ['home', 'predict', 'retrieve', 'model', 'calc', 'method'] as const;
type Mode = (typeof MODES)[number];
interface Downloads {
  save(o: { filename: string; data: string }): Promise<unknown>;
}
declare global {
  interface Window {
    claude?: {
      use?(name: 'downloads'): Promise<Downloads>;
      hot?: { snapshot?(f: () => unknown): void; ready?(f: (d?: Saved) => void): void; data?: Saved };
    };
  }
}
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/* ---------- state ---------- */
const I5 = [0, 1, 2, 3, 4];
interface Plot {
  v: PlotKind;
  x: SweepKey;
  y: Quantity;
  log: boolean;
  tab: boolean;
}
interface Ui {
  mode: Mode;
  preset?: number;
  plots: Plot[];
  series: string;
  demo?: boolean;
}
let S: State = { ...base },
  ui: Ui = {
    mode: 'home',
    plots: [
      { v: 'sweep', x: 'tau', y: 'power', log: true, tab: false },
      { v: 'sweep', x: 'tau', y: 'trans', log: false, tab: false },
      { v: 'phase', x: 'fov', y: 'short', log: true, tab: false },
      { v: 'sweep', x: 'fov', y: 'short', log: false, tab: false },
      { v: 'depth', x: 'L', y: 'power', log: false, tab: false },
    ],
    series: '',
  };
const hist: string[] = [];
/* last: result shown. held: curves kept to compare. res: calculated curves of each plot. ret: curves used to find the extinction. */
let last: Live | null = null,
  held: (Line[] | null)[] = I5.map(() => null),
  ret: (RetrieveBase & Curves) | null = null,
  bench: Bench | null = null;
const res: (Sweep | null)[] = I5.map(() => null);
interface Saved {
  S: State;
  ui: Partial<Ui>;
}
const restore = (q: Saved): void => {
  // visits saved before the transmittance plot had four plots
  if (q.ui?.plots?.length === 4) q.ui.plots.splice(1, 0, ui.plots[1]);
  S = { ...base, ...q.S };
  ui = { ...ui, ...q.ui, plots: ui.plots.map((p, i) => ({ ...p, ...((q.ui && q.ui.plots) || [])[i] })) };
  // an old visit may hold one of the examples that were removed: start again from the reference setup
  if (ui.preset) S = { ...base };
  delete ui.preset;
  Object.assign(S, REF);
  if (!['mie', 'hg', 'dhg'].includes(S.phase)) S.phase = 'hg';
};
try {
  const q = JSON.parse(localStorage.getItem('cosmos-wb3') ?? 'null');
  if (q && q.S) restore(q);
} catch (e) {}
const save = () => {
  try {
    localStorage.setItem('cosmos-wb3', JSON.stringify({ S, ui }));
  } catch (e) {}
};

/* the grain sizes in use: diameters in µm and grains per unit of ln(size), or an error to show */
let gKey = '',
  gVal: Grains = null;
function grains(): Grains {
  const s = S,
    key = JSON.stringify([
      s.dist,
      s.xis,
      s.per,
      s.A1,
      s.m1,
      s.s1,
      s.A2,
      s.m2,
      s.s2,
      s.lo,
      s.hi,
      s.d,
      s.gsd,
      s.ga,
      s.gb,
      s.gc,
      s.pw,
      s.expr,
      s.coef,
      s.table,
    ]);
  if (key === gKey) return gVal;
  gKey = key;
  if (s.dist === 'mono') return (gVal = null);
  const N = (k: NumberKey) => num(s[k]),
    v: Distribution = {
      dist: s.dist,
      x: s.xis,
      per: s.per,
      expr: s.expr,
      coef: s.coef,
      rows: s.dist === 'table' ? rowsOf(s.table) : null,
      md: N('d'),
      A1: N('A1'),
      m1: N('m1'),
      s1: N('s1'),
      A2: N('A2'),
      m2: N('m2'),
      s2: N('s2'),
      lo: N('lo'),
      hi: N('hi'),
      gsd: N('gsd'),
      ga: N('ga'),
      gb: N('gb'),
      gc: N('gc'),
      pw: N('pw'),
    };
  try {
    const q = table(v);
    gVal = q;
    if (q.d[q.d.length - 1] > 1500) gVal = { error: 'Particles above 1.5 mm in diameter are too large for this Mie calculation' };
  } catch (e) {
    gVal = { error: message(e) };
  }
  return gVal;
}

/* ---------- form ---------- */
const val = (f: Field, s: State): string => (typeof f.l === 'function' ? f.l(s) : f.l),
  fid = (f: Field): string => 'f-' + f.k;
function fieldHTML(f: Field): string {
  const id = fid(f);
  if (f.o)
    return `<div class="f sel" data-k="${f.k}"><label for="${id}"></label><select id="${id}">${f.o.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select></div>`;
  if (f.c) return `<div class="f chk" data-k="${f.k}"><input type="checkbox" id="${id}"><label for="${id}"></label></div>`;
  if (f.ta)
    return `<div class="f wide" data-k="${f.k}"><label for="${id}"></label><textarea id="${id}" rows="${f.ta}" spellcheck="false"></textarea><div class="err" hidden></div></div>`;
  return `<div class="f" data-k="${f.k}"><label for="${id}"></label><input type="text" inputmode="decimal" id="${id}"><span class="u">${f.u}</span>${f.r ? `<input type="range" id="${id}-r" min="0" max="1000" aria-label="slider">` : ''}<div class="err" hidden></div></div>`;
}
const BLOCKS = Object.keys(F) as Block[];
const box: Record<Block, HTMLElement> = {
  src: $('fs-src'),
  med: $('fs-med'),
  gr: $('fs-gr'),
  det: $('fs-det'),
  ret: $('ret-form'),
};
for (const b of BLOCKS)
  box[b].insertAdjacentHTML('beforeend', F[b].map(fieldHTML).join('') + (b === 'ret' ? '' : `<p class="derived" id="dv-${b}"></p>`));
$('fs-gr').insertBefore($('fx'), $('f-n').closest('.f'));
type Slider = NonNullable<Field['r']>;
const toR = (r: Slider, v: number): number => {
    const [a, b, l] = r;
    return 1000 * (l ? Math.log(Math.max(a, v) / a) / Math.log(b / a) : (v - a) / (b - a));
  },
  fromR = (r: Slider, t: number): number => {
    const [a, b, l] = r,
      v = l ? a * (b / a) ** (t / 1000) : a + ((b - a) * t) / 1000;
    return +v.toPrecision(3);
  };
const LIST = Object.values(F).flat(),
  shown = (f: Field): boolean => !f.s || f.s(S);
function check(f: Field): string {
  if (f.o || f.c) return '';
  if (!f.ta) {
    const v = num(S[f.k]);
    if (!isFinite(v)) return 'Enter a number';
    if (f.a !== undefined && v < f.a) return 'Minimum ' + f.a;
    if (f.b !== undefined && v > f.b) return 'Maximum ' + f.b;
  }
  const r = f.v ? f.v(S) : true;
  return r === true ? '' : r;
}
/* writes the form from S, shows the errors and returns their number; skip: the field being typed in */
function paint(skip?: Element): number {
  let bad = 0;
  for (const b of BLOCKS)
    for (const f of F[b]) {
      const el = input(fid(f)),
        row = el.closest<HTMLElement>('.f')!,
        on = shown(f);
      row.hidden = !on;
      if (!on) continue;
      row.querySelector('label')!.textContent = val(f, S);
      if (f.c) {
        el.checked = !!S[f.k];
        continue;
      }
      if (el !== skip) el.value = String(S[f.k]);
      if (f.r && $(fid(f) + '-r') !== skip) {
        const r = input(fid(f) + '-r');
        r.value = String(toR(f.r, num(S[f.k]) || 0));
        r.setAttribute('aria-label', val(f, S));
      }
      if (f.o) {
        if (f.no) for (const o of select(fid(f)).options) o.hidden = o.disabled = f.no(S).includes(o.value);
        continue;
      }
      const e = check(f),
        box = row.querySelector<HTMLElement>('.err')!;
      el.setAttribute('aria-invalid', String(!!e));
      box.hidden = !e;
      box.textContent = e;
      if (e && b !== 'ret') bad++;
    }
  const on = sized(S),
    box2 = $('fx'),
    gt = on && !bad ? grains() : null;
  box2.hidden = !on || S.dist === 'mono';
  $('fx-err').textContent = gt && 'error' in gt ? gt.error : '';
  if (gt && 'error' in gt) bad++;
  else if (gt) preview(gt);
  return bad;
}
const fit = () => {
  if (!sized(S) && S.phase === 'mie') S.phase = 'hg';
};
function preview(t: SizeTable): void {
  const W = 330,
    X = (v: number) => 6 + ((W - 12) * Math.log(v / t.x[0])) / Math.log(t.x[t.x.length - 1] / t.x[0]),
    m = Math.max(...t.y),
    tk: number[] = [];
  for (let e = -3; e < 4; e++)
    for (const q of [1, 3]) {
      const v = q * 10 ** e;
      if (v >= t.x[0] && v <= t.x[t.x.length - 1]) tk.push(v);
    }
  $('fx-svg').innerHTML =
    tk
      .map(
        v =>
          `<path d="M${X(v).toFixed(1)} 84v4" stroke="#7a8992"/><text x="${X(v).toFixed(1)}" y="101" text-anchor="middle">${+v.toPrecision(1)}</text>`,
      )
      .join('') +
    `<path d="M6 84H${W - 6}" stroke="#7a8992"/><path d="M${t.x.map((v, i) => X(v).toFixed(1) + ' ' + (84 - (78 * t.y[i]) / m).toFixed(1)).join('L')}" fill="none" stroke="var(--beam)" stroke-width="2"/>`;
  $('fx-cap').textContent =
    `f(x) against x, the ${S.xis === 'r' ? 'radius' : 'diameter'} in µm.` +
    (S.per === 'class' && ['gauss2', 'formula'].includes(S.dist)
      ? ' Classes are taken as evenly spaced on a log scale, as in most particle counters.'
      : ['gamma', 'power'].includes(S.dist)
        ? ' It counts particles per µm.'
        : '');
}
let hTimer = 0;
function set(k: FormKey, v: string | number | boolean, el: Element): void {
  if (!hTimer) {
    hist.push(JSON.stringify(S));
    if (hist.length > 60) hist.shift();
  }
  clearTimeout(hTimer);
  hTimer = window.setTimeout(() => {
    hTimer = 0;
  }, 700);
  Object.assign(S, { [k]: v });
  if (k === 'from' && v === 'size') S.phase = 'mie';
  if (k === 'mode' && v === 'particles' && S.from !== 'size') S.phase = 'mie';
  fit();
  button('undo').disabled = false;
  go(el);
}
for (const f of LIST) {
  const el = input(fid(f)),
    { r } = f;
  el.addEventListener(f.o || f.c ? 'change' : 'input', () => set(f.k, f.c ? el.checked : el.value, el));
  if (r) {
    const slider = input(fid(f) + '-r');
    slider.addEventListener('input', () => set(f.k, fromR(r, +slider.value), slider));
  }
  if (!f.o && !f.c && !f.ta)
    el.addEventListener('keydown', e => {
      const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0,
        v = num(el.value);
      if (!d || !isFinite(v)) return;
      e.preventDefault();
      const st = 10 ** Math.floor(Math.log10(Math.abs(v) || 1) - 1);
      el.value = String(+Math.min(f.b ?? Infinity, Math.max(f.a ?? -Infinity, v + d * st)).toPrecision(6));
      set(f.k, el.value, el);
    });
}
$('form').addEventListener('submit', e => e.preventDefault());

/* the same setup in SI units, for the core */
function SI(): Setup {
  const n = (k: NumberKey) => num(S[k]),
    mm = (k: NumberKey) => n(k) * 1e-3,
    L = n('L'),
    z1 = S.full ? 0 : n('z1'),
    z2 = S.full ? L : Math.min(L, z1 + n('thick'));
  const phase: MediumInput['phase'] =
    S.phase === 'hg'
      ? { type: 'hg', g: n('g') }
      : S.phase === 'dhg'
        ? { type: 'dhg', g1: n('g1'), g2: n('g2'), a: n('a') }
        : { type: S.phase };
  const values = {
    mode: S.mode,
    tau: n('tau'),
    kappa: n('kappa'),
    sigma: n('sigma'),
    omega: n('omega'),
    mass: n('mass') * 1e-6,
    mec: n('mec') * 1e3,
    phase,
  };
  let m: MediumInput = values;
  if (sized(S)) {
    const k = S.xis === 'r' ? 2e-6 : 1e-6;
    let sizes: Sizes;
    if (S.dist === 'mono') sizes = { type: 'mono', d: n('d') * k };
    else if (S.dist === 'lognormal') sizes = { type: 'lognormal', d: n('d') * k, gsd: n('gsd') };
    else {
      const t = grains();
      if (!t || 'error' in t) throw new Error('No particle sizes.');
      sizes = { type: 'table', d: t.d.map(v => v * 1e-6), w: t.w };
    }
    m = {
      ...values,
      sized: true,
      want: S.phase === 'hg' || S.phase === 'dhg' ? S.phase : 'mie',
      nHost: n('nHost'),
      n: n('n'),
      k: n('k'),
      sizes,
    };
    if (P(S))
      Object.assign(m, {
        rho: n('rho') * 1000,
        conc:
          S.conc === 'mass'
            ? { type: 'mass', v: n('cMass') * 1e-6 }
            : S.conc === 'number'
              ? { type: 'number', v: n('cNum') * 1e6 }
              : { type: 'volume', v: n('cVol') / 100 },
      } satisfies Pick<SizedMedium, 'rho' | 'conc'>);
  }
  return {
    engine: S.engine,
    lambda: n('lambda') * 1e-9,
    L,
    z1,
    z2,
    medium: m,
    source: { shape: S.sShape, r: mm('sR'), rin: mm('sRin'), w: mm('sW'), h: mm('sH'), emission: S.emission, theta0: n('theta') * D2R },
    det: { shape: S.dShape, r: mm('dR'), rin: mm('dRin'), w: mm('dW'), h: mm('dH'), x: mm('dx'), y: mm('dy'), fov: n('fov') * D2R },
  };
}

/* ---------- workers: one for the live point, one for plots ---------- */
let id = 0;
const fail = (t: string): void => {
  $('verdict').textContent = t;
  if (ui.mode === 'retrieve') {
    $('ret-out').innerHTML = '';
    $('ret-note').textContent = t;
  }
  document.body.classList.remove('busy');
};
const Pool = models && createPool(models, fail);
const main = channel(m => {
  if (m.id !== id) return;
  if (m.error !== undefined) return fail(m.error);
  if (m.job === 'point' && Pool && cur && cur.engine === 'ref') {
    const c = cur,
      z = { source: c.source, det: c.det, L: c.L, z1: c.z1, z2: c.z2 };
    Pool.add('point', [{ c: z, phase: m.phase, omega: m.md.omega, betas: [m.md.beta] }], ([r], done) => {
      last = { ...m, r, done };
      track(r);
      show();
    });
  } else if (m.job === 'point') {
    last = m;
    show();
  } else if (m.job !== 'retrieve') return;
  else if (m.items)
    Pool?.add('ret', m.items, ([r]) => {
      const v = r.vac[0];
      ret = { ...m, vac: v, bl: r.bl.map(q => q[0] / v), ss: r.ss.map(q => q[0] / v), tot: r.bl.map((q, i) => (q[0] + r.ss[i][0]) / v) };
      retrieve();
    });
  else {
    ret = m;
    retrieve();
  }
}, fail);
const side = channel(m => {
  if (Math.floor(m.id) !== id) return;
  const i = Math.round((m.id % 1) * 8);
  if (m.error !== undefined || m.job !== 'sweep') return;
  if (m.items)
    return Pool?.add(
      'plot',
      m.items,
      (rs, done) => {
        if (Math.floor(m.id) !== id || ui.plots[i].v !== 'sweep' || ui.plots[i].x !== m.key) return;
        const R = rs[0];
        res[i] = {
          ...m,
          done,
          rows: m.rows.map((q, j) => ({
            ...q,
            vac: (rs[j] || R).vac[0],
            bl: rs.length > 1 ? rs[j].bl[0] : R.bl[j],
            ss: rs.length > 1 ? rs[j].ss[0] : R.ss[j],
          })),
        };
        plot(i);
      },
      i,
    );
  res[i] = m;
  plot(i);
}, fail);

let tm = 0,
  cur: Setup | null = null;
function go(el?: Element): void {
  save();
  const bad = paint(el);
  clearTimeout(tm);
  id++;
  Pool?.clear();
  if (bad) {
    document.body.classList.add('busy');
    fail('Correct the ' + (bad > 1 ? bad + ' fields' : 'field') + ' marked in red to see the result.');
    document.body.classList.add('busy');
    return;
  }
  document.body.classList.add('busy');
  tm = window.setTimeout(
    () => {
      const c = (cur = SI());
      main.send(
        ui.mode === 'retrieve'
          ? [
              { id, job: 'point', c },
              { id, job: 'retrieve', c },
            ]
          : [{ id, job: 'point', c }],
      );
      sweeps();
    },
    el ? 90 : 0,
  );
}

/* ---------- convergence: the estimate and its error as photons are added ---------- */
interface Step {
  n: number;
  hits: number;
  s: Estimate;
}
let conv: { id: number; p: Step[] } = { id: 0, p: [] };
function track(r: Summary): void {
  if (conv.id !== id) conv = { id, p: [] };
  const P = conv.p,
    q: Step = { n: (r.draws * 4) / 3, hits: r.hits, s: r.ss[0] }; // one direct draw for three scattered draws
  if (P.length > 1 && q.n < P[P.length - 2].n * 1.1) P[P.length - 1] = q;
  else P.push(q);
}
function drawConv(done: boolean): void {
  const W = num(S.power),
    P = conv.id === id ? conv.p.filter(q => q.hits >= 50 && q.s[0] > 0) : [],
    on = !!models && P.length > 0;
  $('conv').hidden = !on;
  if (!on) return;
  const error = (q: Estimate) => (196 * q[1]) / q[0],
    z = P[P.length - 1],
    N = z.n / 1e6,
    x = 'Simulated photons (millions)';
  $('conv').classList.toggle('run', !done);
  $('conv-n').textContent =
    `${done ? 'Finished' : 'Calculating'}: ${N < 10 ? N.toFixed(1) : Math.round(N)} million photons, error on the light scattered once ±${pct(error(z.s) / 100)}.`;
  chart($('conv-v'), {
    x,
    y: 'Scattered once (mW), with its error',
    logx: 1,
    tight: 1,
    lines: [{ n: SC[0], c: SC[1], p: P.map((q): Dot => [q.n / 1e6, q.s[0] * W, 1.96 * q.s[1] * W]) }],
  });
  chart($('conv-e'), {
    x,
    y: 'Error (%)',
    logx: 1,
    logy: 1,
    lines: [{ n: SC[0], c: SC[1], p: P.map((q): Dot => [q.n / 1e6, error(q.s)]) }],
  });
}

const mW = (v: number): string => sig(v * 1e3) + ' mW';

/* ---------- live results ---------- */
const colour = (nm: number): number[] => {
  // approximate sRGB colour of a wavelength; outside the visible range a marker colour
  if (nm < 380) return [0.5, 0.3, 1];
  if (nm > 760) return [1, 0.12, 0.16];
  const k = (a: number, b: number) => (nm - a) / (b - a);
  const c =
    nm < 440
      ? [k(440, 380), 0, 1]
      : nm < 490
        ? [0, k(440, 490), 1]
        : nm < 510
          ? [0, 1, k(510, 490)]
          : nm < 580
            ? [k(510, 580), 1, 0]
            : nm < 645
              ? [1, k(645, 580), 0]
              : [1, 0, 0];
  const f = nm < 420 ? 0.45 + 0.55 * k(380, 420) : nm > 700 ? 0.5 + 0.5 * k(760, 700) : 1;
  return c.map(v => Math.max(0.04, v * f));
};
/* share of the scattered light in the signal, as a formula */
const F_ = (q: string): string => `<msub><mi>F</mi><mi mathvariant="normal">${q}</mi></msub>`;
const SHARE = `<math displaystyle="true"><mfrac><mrow>${F_('SS')}</mrow><mrow>${F_('BL')}<mo>+</mo>${F_('SS')}</mrow></mfrac></math>`;
let drawn: Live | null = null; // result already on the 3D view
function show(): void {
  document.body.classList.remove('busy');
  const m = last;
  if (!m || !cur) return;
  const W = num(S.power) * 1e-3,
    F0 = m.r.bl[0][0] * W,
    F1 = m.r.ss[0][0] * W,
    sum = F0 + F1,
    vac = m.r.vac[0] * W,
    short = sum > 0 ? F1 / sum : 0,
    resp = num(S.resp);
  $('r-bl').textContent = mW(F0);
  $('r-blT').textContent = vac > 0 ? 'Transmittance ' + sig(F0 / vac, 4) : 'No direct light arrives';
  $('r-ss').textContent = mW(F1);
  $('r-ssE').textContent = F1 > 0 ? '± ' + pct((1.96 * m.r.ss[0][1]) / m.r.ss[0][0]) + ' calculation error' : '';
  $('r-tot').textContent = mW(sum);
  $('r-totT').textContent =
    resp > 0 ? 'Current ' + watts(sum * resp).replace('W', 'A') : vac > 0 ? 'Transmittance ' + sig(sum / vac, 4) : '';
  $('r-tau').textContent = sig(m.tau, 4);
  $('r-beta').textContent = 'β = ' + sig(m.md.beta, 4) + ' m⁻¹';
  $('r-in').textContent = 'for ' + mW(W) + ' emitted by the source';
  const share = F1 === 0 ? ' = 0' : (short < 0.001 ? ' ' : ' = ') + esc(pct(short)),
    result = sum > 0 ? SHARE + share + '<small>part of the signal missed by Beer–Lambert</small>' : 'No light reaches the detector';
  // models of the article: m.done tells when enough paths were drawn
  const text =
      cur.engine !== 'ref'
        ? ''
        : !m.done
          ? 'Calculating…'
          : 'Models validated in <a class="cite" href="#ref-nej" data-ref="nej">Nejjari et al., 2026</a>' +
            (twoDisks(cur) ? '' : ', extended to this shape'),
    status = text && `<li><small>${text}</small></li>`;
  $('verdict').innerHTML = `<ul><li>${result}</li>${status}</ul>`;
  /* derived quantities */
  const c = cur;
  $('dv-det').textContent = '';
  $('dv-src').textContent = spotText(c);
  const b = m.md.bulk;
  $('dv-med').textContent =
    (S.mode === 'coef'
      ? `ω = ${sig(m.md.omega)}.`
      : `κ = ${sig(m.md.beta * (1 - m.md.omega))} m⁻¹, σs = ${sig(m.md.beta * m.md.omega)} m⁻¹` +
        (P(S) ? `, ω = ${sig(m.md.omega)}.` : '.')) +
    (P(S) ? ` Mass extinction ${sig(m.md.mec! / 1000)} m²/g, ${sig(m.md.N! * 1e-6)} particles per cm³.` : '');
  const mo = m.md.mom;
  $('dv-gr').textContent =
    (b
      ? `From f(x): g = ${sig(b.g)}, effective radius ${sig(b.reff * 1e6)} µm` +
        (P(S) ? '. ' : `, ω = ${sig(b.omega)} for this index (your albedo ω is used). `) +
        (mo && mo.dhg ? `Double Henyey–Greenstein: g₁ = ${sig(mo.dhg.g1)}, g₂ = ${sig(mo.dhg.g2)}, α = ${sig(mo.dhg.a)}. ` : '')
      : S.phase === 'hg'
        ? ''
        : `g = ${sig(m.md.g)}. `) + `${pct(m.c5)} of scattered light leaves within 5° of the beam.`;
  /* physical warnings */
  const N: string[] = [],
    lam = c.lambda;
  if (lam > 3e-6) N.push('Above about 3 µm, thermal emission from the medium and the walls can matter. It is not included.');
  if (b && m.md.fv !== undefined && m.md.fv > 0.01)
    N.push(
      `The volume fraction is ${pct(m.md.fv)}. Above about 1%, particles no longer scatter independently and these results are unreliable.`,
    );
  if (P(S) && num(S.nHost) > 1) N.push('Angles are those inside the host medium. Refraction and reflection at windows are not included.');
  if (P(S) && b && num(S.k) > 0 && b.omega < 0.5) N.push(`Absorption dominates: ω = ${sig(b.omega)}. Check the absorption index k.`);
  if (m.tau * m.md.omega < 1e-3)
    N.push('With almost no scattering, a real beam is invisible from the side. It is drawn on the bench only as a guide.');
  if (lam < 380e-9 || lam > 760e-9) N.push('This wavelength is invisible. The beam colour on the bench is only a marker.');
  $('notes').hidden = !N.length;
  $('notes').innerHTML = N.map(n => '<li>' + esc(n) + '</li>').join('');
  const rgb = colour(num(S.lambda));
  document.documentElement.style.setProperty('--beam', `rgb(${rgb.map(v => Math.round(255 * (0.35 + 0.65 * v))).join(',')})`);
  /* bench */
  if (bench && !['calc', 'model', 'retrieve'].includes(ui.mode) && drawn !== m) {
    drawn = m;
    const q = c.source,
      dd = c.det,
      inr = dd.shape === 'rect' ? Math.min(dd.w, dd.h) / 2 : dd.r,
      out = q.shape === 'rect' ? Math.hypot(q.w, q.h) / 2 : q.shape === 'point' ? 0 : q.r,
      ang = q.emission === 'cone' ? q.theta0 : q.emission === 'collimated' ? 0 : Math.PI / 2;
    $('leg-par').hidden = !(m.tau > 0);
    $('leg-in').hidden = $('leg-out').hidden = !(m.tau > 0 && m.md.omega > 0);
    $('leg-abs').hidden = !(m.tau > 0 && m.md.omega < 1);
    // all direct light is received when the spot fits in the detector and the angles fit in the field of view
    $('leg-miss').hidden =
      dd.shape !== 'ring' &&
      q.shape !== 'gauss' &&
      ang <= dd.fov &&
      ang < 1.57 &&
      Math.hypot(dd.x, dd.y) + out + c.L * Math.tan(ang) <= inr;
    const ky = bench.update({
      c: { ...c, omega: m.md.omega },
      tau: m.tau,
      rgb,
      phase: m.phase,
      pick: m.pick,
      vac: m.r.vac[0],
      rel: vac > 0 ? sum / vac : 0.05,
    });
    $('scale').textContent =
      'Drawing not to scale: widths are enlarged ' +
      (ky >= 10 ? Math.round(ky).toLocaleString('en') : sig(ky, 2)) +
      ' times, and more photons reach the detector than in reality.';
    $('leg-lost').hidden = $('leg-out').hidden && $('leg-abs').hidden && $('leg-miss').hidden;
    labels(m);
  }
  if (ui.mode === 'predict') drawConv(!!m.done);
  if (ui.mode === 'predict') for (const i of I5) if (ui.plots[i].v !== 'sweep') plot(i);
  if (ui.mode === 'model') showModel({ grains: sized(S) ? grains() : null, S, c, m });
  if (ui.mode === 'calc') (codeText(), showCalc({ S, c, m, P: num(S.power) * 1e-3 }));
}
const spotText = (c: Setup): string => {
  const r =
    (area({ ...c.source, shape: c.source.shape === 'gauss' ? 'disk' : c.source.shape })
      ? c.source.shape === 'rect'
        ? Math.max(c.source.w, c.source.h) / 2
        : c.source.r
      : 0) +
    c.L * Math.tan(c.source.theta0);
  return `Beam radius at the detector ${sig(r * 1000)} mm.`;
};
function labels(m: Live): void {
  const nm: Record<Shape, string> = { disk: 'disk', ring: 'ring', rect: 'rectangle', gauss: 'Gaussian spot', point: 'point' },
    sz = (s: Shape, r: number, w: string | number, h: string | number): string =>
      s === 'rect' ? `${w} × ${h} mm` : s === 'point' ? '' : `${sig(2 * r)} mm`;
  $('t-source').innerHTML = `<b>Source</b><span>${esc(sz(S.sShape, num(S.sR), S.sW, S.sH))} ${nm[S.sShape]}, ${esc(S.lambda)} nm</span>`;
  $('t-medium').innerHTML = `<b>τ = ${sig(m.tau)}</b><span>ω = ${sig(m.md.omega)}, g = ${sig(m.md.g)}</span>`;
  $('t-detector').innerHTML = `<b>Detector</b><span>${esc(sz(S.dShape, num(S.dR), S.dW, S.dH))} ${nm[S.dShape]}, ±${esc(S.fov)}°</span>`;
  for (const k of ['source', 'medium', 'detector']) $('t-' + k).hidden = false;
}

/* ---------- plots ---------- */
const XS: Record<SweepKey, [string, number]> = {
  tau: ['Optical depth τ', 1],
  L: ['Source to detector (m)', 1],
  fov: ['Field of view, half-angle (°)', 1 / D2R],
  theta0: ['Divergence, half-angle (°)', 1 / D2R],
  detSize: ['Detector radius or width (mm)', 1e3],
  srcSize: ['Source radius or width (mm)', 1e3],
  offset: ['Detector shift, horizontal (mm)', 1e3],
  g: ['Asymmetry g', 1],
  lambda: ['Wavelength (nm)', 1e9],
  diameter: ['Particle diameter (µm)', 1e6],
};
const xOK = (k: SweepKey): boolean =>
  k === 'theta0'
    ? S.emission === 'cone'
    : k === 'srcSize'
      ? S.sShape !== 'point'
      : k === 'g'
        ? own(S) && S.phase === 'hg'
        : k === 'lambda'
          ? P(S)
          : k === 'diameter'
            ? P(S) && ['mono', 'lognormal'].includes(S.dist)
            : true;
type Quantity = 'power' | 'trans' | 'short' | 'beta' | 'omega' | 'g';
const YS: Record<Quantity, string> = {
    power: 'Detected power',
    trans: 'Transmittance',
    short: 'Beer–Lambert shortfall',
    beta: 'Extinction coefficient',
    omega: 'Albedo ω',
    g: 'Asymmetry g',
  },
  yOK = (k: Quantity, x: SweepKey): boolean => !['beta', 'omega', 'g'].includes(k) || ['lambda', 'diameter'].includes(x);
type PlotKind = 'sweep' | 'phase' | 'polar' | 'angle' | 'depth' | 'sizes';
const VS: Record<PlotKind, string> = {
    sweep: 'Vary one parameter',
    phase: 'Phase function',
    polar: 'Phase function, polar',
    angle: 'Arrival angle at the detector',
    depth: 'Where scattered light comes from',
    sizes: 'Particle sizes',
  },
  vOK = (k: PlotKind): boolean => k !== 'sizes' || (sized(S) && S.dist !== 'mono');
function xsOf(k: SweepKey, c: Setup): number[] {
  const geo = (a: number, b: number, n = 25) => Array.from({ length: n }, (_, i) => a * (b / a) ** (i / (n - 1))),
    lin = (a: number, b: number, n = 25) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1)),
    s = c.source,
    d = c.det,
    w = (q: Surface) => (q.shape === 'rect' ? q.w : q.r);
  if (k === 'tau') {
    const t = last && last.id === id ? last.tau : c.medium.mode === 'tau' ? c.medium.tau : 1;
    return lin(0, Math.min(30, Math.max(3, Math.ceil(2 * t))), 49);
  }
  if (k === 'L') return geo(Math.max(c.L / 5, S.full ? 0 : c.z2), c.L * 5);
  if (k === 'fov') return geo(0.1 * D2R, 90 * D2R, 31);
  if (k === 'theta0') return geo(0.02 * D2R, 80 * D2R, 31);
  if (k === 'detSize') return geo(w(d) / 10, w(d) * 10);
  if (k === 'srcSize') return geo(w(s) / 10, w(s) * 10);
  if (k === 'offset') {
    const m = Math.max(4 * w(d), 4 * w(s), 3 * Math.abs(d.x));
    return lin(0, m, 31);
  }
  if (k === 'g') return lin(-0.9, 0.96, 32);
  if (k === 'lambda') return lin(350e-9, 1650e-9, 27);
  const D = c.medium.sized && c.medium.sizes.type !== 'table' ? c.medium.sizes.d : 1e-6;
  return geo(Math.max(5e-8, D / 12), Math.min(4e-5, Math.max(D * 10, 1e-7)), 27);
}
function sweeps(): void {
  const c = cur,
    jobs: SweepJob[] = [];
  if (!c) return;
  for (const i of I5) {
    const p = ui.plots[i];
    res[i] = null;
    if (ui.mode !== 'predict' || p.v !== 'sweep') continue;
    if (!xOK(p.x)) p.x = 'tau';
    if (!yOK(p.y, p.x)) p.y = 'power';
    jobs.push({ id: id + i / 8, job: 'sweep', key: p.x, xs: xsOf(p.x, c), c });
  }
  bars();
  if (jobs.length) side.send(jobs);
}

$('plots').innerHTML = I5.map(
  i =>
    `<section class="plot" aria-label="Plot ${i + 1}"><div class="bar"><select id="p${i}-v" aria-label="What to plot"></select><button type="button" id="p${i}-log">Log</button><button type="button" id="p${i}-hold" title="Keep these curves to compare with the next setup">Hold</button><button type="button" id="p${i}-tab">Table</button></div><div class="bar xy" id="p${i}-xy"><select id="p${i}-y" aria-label="Quantity"></select><span>against</span><select id="p${i}-x" aria-label="Parameter to vary"></select></div><div id="p${i}-c"></div><div class="key" id="p${i}-k"></div><p class="cap" id="p${i}-n"></p></section>`,
).join('');
// two plots beside the setup, the others below, over the full width
$('plots2').append(...[...$('plots').children].slice(2));
const opts = <K extends string>(el: HTMLSelectElement, o: Record<K, string | [string, number]>, ok: (k: K) => boolean, v: K): void => {
  el.innerHTML = (Object.entries(o) as [K, string | [string, number]][])
    .filter(([k]) => ok(k))
    .map(([k, l]) => `<option value="${k}">${Array.isArray(l) ? l[0] : l}</option>`)
    .join('');
  el.value = v;
};
function bars(): void {
  for (const i of I5) {
    const p = ui.plots[i];
    if (!vOK(p.v)) p.v = 'phase';
    opts(select(`p${i}-v`), VS, vOK, p.v);
    opts(select(`p${i}-y`), YS, k => yOK(k, p.x), p.y);
    opts(select(`p${i}-x`), XS, xOK, p.x);
    const sw = p.v === 'sweep';
    $(`p${i}-xy`).classList.toggle('off', !sw);
    $(`p${i}-log`).hidden = p.v === 'polar' || p.v === 'sizes' || (sw && ['omega', 'g', 'short'].includes(p.y));
    for (const b of ['log', 'tab'] as const) $(`p${i}-${b}`).setAttribute('aria-pressed', String(!!p[b]));
    $(`p${i}-hold`).setAttribute('aria-pressed', String(!!held[i]));
    $(`p${i}-hold`).textContent = held[i] ? 'Release' : 'Hold';
  }
}
for (const i of I5) {
  for (const k of ['v', 'x', 'y'] as const)
    $(`p${i}-${k}`).addEventListener('change', () => {
      Object.assign(ui.plots[i], { [k]: select(`p${i}-${k}`).value });
      held[i] = null;
      save();
      if (k !== 'y') Pool?.drop(i);
      const c = k !== 'y' && ui.plots[i].v === 'sweep' ? cur : null;
      bars();
      if (c) {
        if (!xOK(ui.plots[i].x)) ui.plots[i].x = 'tau';
        res[i] = null;
        side.send(
          I5.filter(j => ui.plots[j].v === 'sweep' && !res[j]).map((j): SweepJob => ({
            id: id + j / 8,
            job: 'sweep',
            key: ui.plots[j].x,
            xs: xsOf(ui.plots[j].x, c),
            c,
          })),
        );
      } else plot(i);
    });
  $(`p${i}-log`).addEventListener('click', () => {
    ui.plots[i].log = !ui.plots[i].log;
    save();
    bars();
    plot(i);
  });
  $(`p${i}-tab`).addEventListener('click', () => {
    ui.plots[i].tab = !ui.plots[i].tab;
    save();
    bars();
    plot(i);
  });
  $(`p${i}-hold`).addEventListener('click', () => {
    held[i] = held[i] ? null : view(i)?.lines || null;
    bars();
    plot(i);
  });
}
const BL = ['Beer–Lambert', 'var(--bl)'],
  SC = ['Scattered once', 'var(--sca)'],
  TO = ['Sum of both', 'var(--tot)'];
/* one plot description: {lines:[{n,c,p:[[x,y,ci]]}], x, y, logx, logy, mark, cap} */
function view(i: number): View | null {
  const p = ui.plots[i],
    m = last;
  if (!m) return null;
  const W = num(S.power);
  if (p.v === 'sweep') {
    const r = res[i];
    if (!r) return null;
    const q = XS[p.x][1],
      R = r.rows,
      X = (a: Row) => a.x * q,
      line = (n: string[], f: (a: Row) => number, e?: (a: Row) => number): Line => ({
        n: n[0],
        c: n[1],
        p: R.map(a => [X(a), f(a), e ? e(a) : 0]),
      });
    const now = {
      tau: m.tau,
      L: num(S.L),
      fov: num(S.fov),
      theta0: num(S.theta),
      detSize: num(S.dShape === 'rect' ? S.dW : S.dR),
      srcSize: num(S.sShape === 'rect' ? S.sW : S.sR),
      offset: num(S.dx),
      g: num(S.g),
      lambda: num(S.lambda),
      diameter: num(S.d) * (S.xis === 'r' ? 2 : 1),
    }[p.x];
    const o = { x: XS[p.x][0], mark: now, logx: ['L', 'fov', 'theta0', 'detSize', 'srcSize', 'diameter'].includes(p.x) },
      fixed =
        p.x === 'tau'
          ? 'Geometry, albedo and phase function stay fixed.'
          : p.x === 'lambda'
            ? 'Concentration and refractive index stay fixed. Real materials change index with wavelength.'
            : p.x === 'diameter'
              ? 'Concentration and refractive index stay fixed.'
              : 'The extinction coefficient stays fixed.';
    if (p.y === 'power')
      return {
        ...o,
        y: 'Detected power (mW)',
        logy: p.log,
        lines: [
          line(
            BL,
            a => a.bl[0] * W,
            a => 1.96 * a.bl[1] * W,
          ),
          line(
            SC,
            a => a.ss[0] * W,
            a => 1.96 * a.ss[1] * W,
          ),
          line(TO, a => (a.bl[0] + a.ss[0]) * W),
        ],
        cap: fixed,
      };
    if (p.y === 'trans')
      return {
        ...o,
        y: 'Transmittance',
        logy: p.log,
        lines: [
          line(BL, a => (a.vac > 0 ? a.bl[0] / a.vac : NaN)),
          line(SC, a => (a.vac > 0 ? a.ss[0] / a.vac : NaN)),
          line(TO, a => (a.vac > 0 ? (a.bl[0] + a.ss[0]) / a.vac : NaN)),
        ],
        cap: 'T = detected power / detected power without particles. ' + fixed,
      };
    if (p.y === 'short')
      return {
        ...o,
        y: 'Share of signal missed by Beer–Lambert (%)',
        zero: 1,
        lines: [
          {
            n: 'Share',
            c: 'var(--tot)',
            p: R.map(a => [X(a), (100 * a.ss[0]) / (a.bl[0] + a.ss[0]) || 0, (196 * a.ss[1] * a.bl[0]) / (a.bl[0] + a.ss[0]) ** 2 || 0]),
          },
        ],
        cap: 'Share = F_SS / (F_BL + F_SS). ' + fixed,
      };
    const k = p.y;
    return {
      ...o,
      y: k === 'beta' ? 'Extinction coefficient (m⁻¹)' : k === 'omega' ? 'Single-scattering albedo ω' : 'Asymmetry g',
      logy: k === 'beta' && p.log,
      zero: k === 'omega',
      lines: [{ n: YS[k], c: 'var(--bl)', p: R.map(a => [X(a), a[k]]) }],
      cap: fixed,
    };
  }
  if (p.v === 'phase' || p.v === 'polar')
    return {
      polar: p.v === 'polar',
      x: 'Scattering angle (°)',
      y: 'Phase function Φ',
      logy: p.log,
      lines: [{ n: m.phase.type === 'table' ? 'Mie, averaged over sizes' : 'Phase function', c: 'var(--gen)', p: m.ph }],
      cap: 'Its mean over the sphere is 1.' + (p.v === 'polar' ? ' Logarithmic radius. Light comes from the left.' : ''),
    };
  if (p.v === 'angle') {
    const n = m.r.ang.length,
      f = num(S.fov),
      k = W / (f / n),
      line = (n_: string[], a: number[]): Line => ({ n: n_[0], c: n_[1], p: a.map((v, j) => [((j + 0.5) * f) / n, v * k]) });
    return {
      x: 'Angle from the axis (°)',
      y: 'Detected power per degree (mW/°)',
      logy: p.log,
      lines: [line(BL, m.r.angDirect), line(SC, m.r.ang)],
      cap: 'A narrower field of view removes everything to the right of its limit.',
    };
  }
  if (p.v === 'depth') {
    const n = m.r.depth.length,
      c = cur;
    if (!c) return null;
    const k = W / ((c.z2 - c.z1) / n);
    return {
      x: 'Distance from the source (m)',
      y: 'Contribution per metre (mW/m)',
      logy: p.log,
      lines: [{ n: SC[0], c: SC[1], p: m.r.depth.map((v, j) => [c.z1 + ((j + 0.5) * (c.z2 - c.z1)) / n, v * k]) }],
      cap: '',
    };
  }
  if (p.v === 'sizes') {
    const t = grains();
    if (!t || 'error' in t) return null;
    const X = t.d,
      N = t.w,
      nm = (q: number): Dot[] => {
        const a = X.map((x, j) => N[j] * x ** q),
          b = Math.max(...a);
        return X.map((x, j) => [x, a[j] / b]);
      };
    return {
      x: 'Diameter (µm)',
      y: 'Relative to the peak',
      logx: 1,
      zero: 1,
      lines: [
        { n: 'Number', c: 'var(--gen)', p: nm(0) },
        { n: 'Surface', c: '#c58af9', p: nm(2) },
        { n: 'Volume', c: 'var(--tot)', p: nm(3) },
      ],
      cap: 'Per unit of ln D. Extinction follows surface, mass follows volume.',
    };
  }
  return null;
}
function plot(i: number): void {
  const v = view(i),
    C = $(`p${i}-c`),
    p = ui.plots[i];
  if (!v) {
    C.innerHTML = '<svg role="img" aria-label="Calculating"></svg>';
    return;
  }
  if (held[i]) v.held = held[i];
  if (p.tab) {
    C.innerHTML = tableHTML(v);
  } else chart(C, v);
  keyOf($(`p${i}-k`), v);
  $(`p${i}-n`).textContent = v.cap ?? '';
}
/* ---------- retrieval ---------- */
let sOut: View | null = null; // the time series shown, for the CSV file
interface Found {
  t: number;
  b: number;
  u: number;
}
function retrieve(): void {
  const m = ret;
  if (!m || ui.mode !== 'retrieve') return;
  const T = num(S.T),
    H = m.H,
    uT = num(S.uT) / 100,
    uL = (num(S.uL) * 1e-3) / H,
    bad = F.ret.some(f => check(f)),
    out = $('ret-out'),
    note = $('ret-note');
  sOut = null;
  $('ret-plot').innerHTML = '';
  if (bad) {
    out.innerHTML = '';
    note.textContent = 'Correct the fields marked in red.';
    return;
  }
  if (!(m.vac > 0)) {
    out.innerHTML = '';
    note.textContent =
      'No direct light reaches the detector in this geometry, so a transmittance cannot be defined. Align the detector with the source.';
    return;
  }
  const okS = decreasing(m.tot),
    f = (y: number[], t: number) => invert(m.taus, y, t),
    one = (y: number[]): Found | null => {
      const t = f(y, T);
      if (t === null) return null;
      const a = f(y, Math.min(1, T * (1 + uT))),
        b = f(y, T * (1 - uT)),
        dt = a === null || b === null ? NaN : Math.abs(b - a) / 2;
      return { t, b: t / H, u: Math.hypot(dt / H, (t / H) * uL) };
    },
    B = one(m.bl),
    Q = okS ? one(m.tot) : null;
  const cell = (n: string, q: Found | null) =>
    `<div><span>${n}</span><b>${q ? sig(q.b, 4) + ' m⁻¹' : 'Not available'}</b><span>${q ? '± ' + sig(q.u, 2) + ' (standard uncertainty)' + (m.mec ? `. ${sig((q.b / m.mec) * 1e6)} mg/m³` : '') : ''}</span></div>`;
  out.innerHTML =
    cell('Beer–Lambert', B) +
    cell('Corrected for light scattered once', Q) +
    (B && Q && B.b > 0
      ? `<div><span>Beer–Lambert bias</span><b>−${pct(1 - B.b / Q.b)}</b><span>compared with the corrected value</span></div>`
      : '');
  note.textContent = !B
    ? 'The transmittance is outside the calculated range, optical depth 0 to 14.'
    : !okS
      ? 'In this geometry the scattered light can raise the signal, so one transmittance matches several extinctions. The correction is not applied.'
      : '';
  const rows = rowsOf(ui.series);
  if (!rows.length) {
    $('series-note').textContent = ui.series.trim() ? 'No line with two numbers was found.' : '';
    return;
  }
  const V0 = num(S.V0),
    Vd = num(S.Vd);
  let skip = 0;
  const pb: Dot[] = [],
    pq: Dot[] = [];
  for (const [x, v] of rows) {
    const tr = (v - Vd) / (V0 - Vd),
      a = tr > 0 && tr <= 1 ? f(m.bl, tr) : null,
      b = okS && a !== null ? f(m.tot, tr) : null;
    if (a === null) {
      skip++;
      continue;
    }
    pb.push([x, a / H, 0]);
    if (b !== null) pq.push([x, b / H]);
  }
  $('series-note').textContent =
    `${rows.length} points read.` +
    (skip ? ` ${skip} skipped, because the signal is above the clear signal or at the dark level.` : '') +
    (ui.demo ? ' Simulated data, not a measurement.' : '');
  if (!pb.length) return;
  const v: View = {
    x: 'Time',
    y: 'Extinction coefficient (m⁻¹)',
    zero: 1,
    lines: [
      { n: BL[0], c: BL[1], p: pb },
      ...(pq.length === pb.length ? [{ n: 'Corrected for light scattered once', c: 'var(--tot)', p: pq }] : []),
    ],
  };
  sOut = v;
  $('ret-plot').innerHTML = '<div id="rp"></div><div class="key" id="rk"></div>';
  chart($('rp'), v);
  keyOf($('rk'), v);
}
const seriesBox = $<HTMLTextAreaElement>('series');
const setSeries = (t: string, demo = false): void => {
  ui.series = t.slice(0, 2e6);
  ui.demo = demo;
  seriesBox.value = ui.series;
  save();
  retrieve();
};
seriesBox.addEventListener('input', () => {
  ui.series = seriesBox.value;
  ui.demo = false;
  save();
  retrieve();
});
$('clear').addEventListener('click', () => setSeries(''));
const read = (f?: File): void => {
  if (f) f.text().then(t => setSeries(t));
};
input('file').addEventListener('change', () => {
  read(input('file').files?.[0]);
  input('file').value = '';
});
for (const n of ['dragover', 'dragleave', 'drop'] as const)
  $('drop').addEventListener(n, e => {
    e.preventDefault();
    $('drop').classList.toggle('over', n === 'dragover');
    if (n === 'drop') read(e.dataTransfer?.files[0]);
  });
$('demo').addEventListener('click', () => {
  if (!ret) return;
  const V0 = num(S.V0),
    Vd = num(S.Vd),
    m = ret;
  let s = 11;
  const g = () => {
    let a = 0;
    for (let i = 0; i < 12; i++) {
      s = (s * 16807) % 2147483647;
      a += s / 2147483647;
    }
    return a - 6;
  };
  setSeries(
    Array.from({ length: 90 }, (_, i) => {
      const x = i * 10,
        tau = i < 3 ? 0 : 0.25 + 1.6 * Math.exp(-(i - 3) / 22),
        j = Math.max(
          1,
          m.taus.findIndex(v => v >= tau),
        ),
        q = (tau - m.taus[j - 1]) / (m.taus[j] - m.taus[j - 1]),
        T = m.tot[j - 1] + q * (m.tot[j] - m.tot[j - 1]);
      return x + ', ' + (Vd + (V0 - Vd) * Math.min(1, T * (1 + 0.004 * g()))).toFixed(4);
    }).join('\n'),
    true,
  );
});

/* ---------- page actions ---------- */
const doc = document,
  part = (css: string) => doc.querySelector<HTMLElement>(css)!;
function mode(m: Mode): void {
  drawn = null;
  ui.mode = m;
  save();
  for (const k of MODES) $('m-' + k).setAttribute('aria-selected', String(k === m));
  const full = m === 'method' || m === 'calc' || m === 'model' || m === 'home';
  $('v-home').hidden = m !== 'home';
  part('.acts').hidden = m === 'home' || m === 'method';
  $('v-model').hidden = m !== 'model';
  $('v-work').hidden = full;
  $('read').hidden = m !== 'predict';
  part('.bench').hidden = part('.under').hidden = m !== 'predict';
  $('v-calc').hidden = m !== 'calc';
  $('v-method').hidden = m !== 'method';
  $('res').hidden = $('more').hidden = m !== 'predict';
  $('v-retrieve').hidden = m !== 'retrieve';
  $('csv').hidden = full;
  if (m === 'method' || m === 'home') return;
  const have = last && cur && last.id === id && !document.body.classList.contains('busy');
  if (have && (m === 'model' || m === 'calc')) show();
  else if (have && m === 'predict' && I5.every(i => ui.plots[i].v !== 'sweep' || res[i])) {
    bars();
    show();
    for (const i of I5) plot(i);
  } else go();
}
for (const k of MODES) $('m-' + k).addEventListener('click', () => mode(k));
$('pick').addEventListener('click', e => {
  const b = [...$('pick').children],
    i = b.indexOf((e.target as Element).closest('button') as Element);
  if (i < 0) return;
  b.forEach((q, j) => q.setAttribute('aria-pressed', String(i === j)));
  ['src', 'med', 'gr', 'det'].forEach((k, j) => $('fs-' + k).classList.toggle('on', i === j));
});
const undo = button('undo');
$('reset').addEventListener('click', () => {
  hist.push(JSON.stringify(S));
  undo.disabled = false;
  S = { ...base };
  fit();
  held = I5.map(() => null);
  go();
});
undo.disabled = true;
undo.addEventListener('click', () => {
  const h = hist.pop();
  if (h) {
    S = JSON.parse(h);
    go();
  }
  undo.disabled = !hist.length;
});
document.addEventListener('click', e => {
  const c = (e.target as Element).closest<HTMLElement>('a.cite');
  if (!c) return;
  e.preventDefault();
  if (ui.mode !== 'model') mode('model');
  setTimeout(() => {
    const r = $('ref-' + c.dataset.ref);
    document.querySelectorAll('.refs li').forEach(q => q.classList.toggle('on', q === r));
    r.scrollIntoView({ block: 'center' });
  }, 60);
});
const flash = (b: HTMLElement, t: string): void => {
  const o = b.dataset.t || (b.dataset.t = b.textContent);
  b.textContent = t;
  setTimeout(() => {
    b.textContent = o;
  }, 1600);
};
const record = () => ({
  schema: 'rte-workbench.experiment/1',
  engine: models
    ? 'validated models, Nejjari et al., JQSRT 350, 109760 (2026)' + (cur && !twoDisks(cur) ? ', extended to other shapes' : '')
    : 'RTE Workbench, equations of Nejjari et al., JQSRT 350, 109760 (2026)',
  models: ['beer_lambert', 'single_scattering'],
  origin: 'simulated',
  units: 'SI',
  source_power_W: num(S.power) * 1e-3,
  setup: cur,
  results: last && {
    optical_depth: last.tau,
    extinction_per_m: last.md.beta,
    albedo: last.md.omega,
    asymmetry: last.md.g,
    power_beer_lambert_W: last.r.bl[0][0] * num(S.power) * 1e-3,
    power_scattered_once_W: last.r.ss[0][0] * num(S.power) * 1e-3,
    numerical_standard_error_W: last.r.ss[0][1] * num(S.power) * 1e-3,
  },
});
const copyTo = async (b: HTMLElement, text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    flash(b, 'Copied');
  } catch (x) {
    flash(b, 'Copy blocked');
  }
};
$('copy').addEventListener('click', () => copyTo($('copy'), JSON.stringify(record(), null, 2)));
const quoted = (s: unknown): string => '"' + String(s).replace(/"/g, '""') + '"',
  csvOf = (v: View): string =>
    [
      [v.x, ...v.lines.map(l => l.n + ', ' + v.y)].map(quoted).join(','),
      ...v.lines[0].p.map((p, j) => [p[0], ...v.lines.map(l => l.p[j][1])].join(',')),
    ].join('\n');
/* ordinary download, for the site outside Claude */
function saveFile(name: string, text: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/* inside Claude the download goes through Claude; elsewhere it is an ordinary download */
async function deliver(b: HTMLElement, filename: string, data: string): Promise<void> {
  const claude = window.claude;
  let d: Downloads | null = null;
  try {
    d =
      claude && claude.use ? await Promise.race([claude.use('downloads'), new Promise<null>(r => setTimeout(() => r(null), 4000))]) : null;
  } catch (x) {}
  try {
    if (d) {
      await d.save({ filename, data });
      flash(b, 'Saved');
    } else if (!claude) {
      saveFile(filename, data);
      flash(b, 'Saved');
    } else {
      await navigator.clipboard.writeText(data);
      flash(b, 'Copied instead');
    }
  } catch (x) {
    flash(b, 'Not saved');
  }
}
$('csv').addEventListener('click', () => {
  const b = $('csv'),
    vs = ui.mode === 'retrieve' ? [sOut] : I5.map(view),
    ok = vs.filter((v): v is View => !!v);
  if (!ok.length) return flash(b, 'No data yet');
  return deliver(
    b,
    'rte-workbench.csv',
    ['# RTE Workbench. Simulated or derived values.', '# Setup (SI): ' + JSON.stringify(cur), ...ok.map(csvOf)].join('\n\n') + '\n',
  );
});
$('c-copy').addEventListener('click', () => copyTo($('c-copy'), $('c-py').textContent ?? ''));
$('c-save').addEventListener('click', () => deliver($('c-save'), 'detector_flux.py', $('c-py').textContent ?? ''));
/* the code shown at the bottom of "How the flux is calculated" */
const srcText: Record<EngineName, string> = { ref: '', gen: '' };
const load = (f: string, p: string): Promise<string> =>
  fetch(new URL('../' + f, import.meta.url))
    .then(r => r.text())
    .then(t => {
      const i = t.indexOf(p);
      return i > 0 ? t.slice(i).trim() : t;
    });
load('engine/transfer.js', '/* c: {source, det')
  .then(t => {
    srcText.gen = t;
    codeText();
  })
  .catch(() => {});
if (sources.length)
  Promise.all(sources.map(([file, start]) => load(file, start)))
    .then(t => {
      srcText.ref = t.join('\n\n');
      codeText();
    })
    .catch(() => {});
function codeText(): void {
  $('c-js').textContent = srcText[S.engine] || 'The code could not be loaded here.';
}
seriesBox.value = ui.series;
const hint = $('nogl');
try {
  if (!('THREE' in window)) throw 0;
  bench = createBench($<HTMLCanvasElement>('gl'), p => {
    const w = $('gl').clientWidth,
      h = $('gl').clientHeight;
    for (const k of ['source', 'medium', 'detector'] as const) {
      const el = $('t-' + k),
        hw = el.offsetWidth / 2;
      el.style.left = Math.min(w - hw - 6, Math.max(hw + 6, p[k][0] * w)) + 'px';
      el.style.top = Math.max(el.offsetHeight + 6, p[k][1] * h) + 'px';
    }
  });
  hint.hidden = true;
} catch (e) {
  bench = null;
  hint.textContent = 'This browser cannot show the 3D bench. All calculations and plots still work.';
}
$('showP').addEventListener('change', () => bench?.photons(input('showP').checked));
$('showD').addEventListener('change', () => bench?.detected(input('showD').checked));
let rz = 0;
const ro = new ResizeObserver(() => {
  clearTimeout(rz);
  rz = window.setTimeout(() => {
    if (ui.mode === 'predict') for (const i of I5) plot(i);
    else if (ui.mode === 'retrieve') retrieve();
    if (bench) bench.redraw();
  }, 150);
});
ro.observe($('v-work'));
const boot = (d?: Saved): void => {
  if (d && d.S && d.S.ver === 3) {
    restore(d);
    seriesBox.value = ui.series;
  }
  mode(d && d.ui ? ui.mode : 'home');
};
part('[data-proof]').addEventListener('click', () => {
  mode('model');
  $('proof').scrollIntoView();
});
everything('[data-go]').forEach(b =>
  b.addEventListener('click', () => {
    mode(b.dataset.go as Mode);
    window.scrollTo(0, 0);
  }),
);
const hot = window.claude?.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ S, ui }));
if (hot && hot.ready) hot.ready(boot);
else boot(hot && hot.data);
