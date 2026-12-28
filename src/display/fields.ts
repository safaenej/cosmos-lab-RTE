/* The form: every field, its label, unit and limits. */
import type { Emission, EngineName, Shape } from '../types.js';
import { models } from '../edition.js';
import { num } from './format.js';

export type NumberKey =
  | 'lambda'
  | 'power'
  | 'sR'
  | 'sRin'
  | 'sW'
  | 'sH'
  | 'theta'
  | 'L'
  | 'z1'
  | 'thick'
  | 'tau'
  | 'omega'
  | 'kappa'
  | 'sigma'
  | 'mass'
  | 'mec'
  | 'g'
  | 'g1'
  | 'g2'
  | 'a'
  | 'nHost'
  | 'n'
  | 'k'
  | 'rho'
  | 'A1'
  | 'm1'
  | 's1'
  | 'A2'
  | 'm2'
  | 's2'
  | 'lo'
  | 'hi'
  | 'd'
  | 'gsd'
  | 'ga'
  | 'gb'
  | 'gc'
  | 'pw'
  | 'cMass'
  | 'cNum'
  | 'cVol'
  | 'dR'
  | 'dRin'
  | 'dW'
  | 'dH'
  | 'fov'
  | 'dx'
  | 'dy'
  | 'resp'
  | 'T'
  | 'uT'
  | 'uL'
  | 'V0'
  | 'Vd';
/** The form as the user sees it. Numbers stay as typed, in the units shown. */
export interface State extends Record<NumberKey, number | string> {
  ver: number;
  engine: EngineName;
  emission: Emission;
  sShape: Shape;
  full: boolean;
  mode: 'tau' | 'coef' | 'mass' | 'particles';
  phase: 'mie' | 'hg' | 'dhg';
  from: 'own' | 'size';
  dist: 'gauss2' | 'lognormal' | 'gamma' | 'power' | 'formula' | 'table' | 'mono';
  xis: 'd' | 'r';
  per: 'class' | 'um';
  expr: string;
  coef: string;
  table: string;
  conc: 'mass' | 'number' | 'volume';
  dShape: Shape;
}
export type FormKey = Exclude<keyof State, 'ver'>;
type Test = (s: State) => boolean;
/** k: key, l: label, u: unit, a and b: limits, s: shown when, v: extra check, r: slider [from, to, log], o: choices, no: choices not allowed, c: check box, ta: text area with that many lines. */
export interface Field {
  k: FormKey;
  l: string | ((s: State) => string);
  u?: string;
  a?: number;
  b?: number;
  s?: Test;
  v?: (s: State) => true | string;
  r?: [number, number, 0 | 1];
  o?: [string, string][];
  no?: (s: State) => string[];
  c?: 1;
  ta?: number;
}

/* ---------- fields: values are kept in the units shown ---------- */
export const base: State = {
  ver: 3,
  engine: models ? 'ref' : 'gen',
  lambda: 520,
  power: 1,
  emission: 'cone',
  sShape: 'disk',
  sR: 1.47,
  sRin: 0.8,
  sW: 10,
  sH: 4,
  theta: 0.3,
  L: 1,
  full: true,
  z1: 0.2,
  thick: 0.5,
  mode: 'tau',
  tau: 1,
  omega: 0.93,
  kappa: 0.07,
  sigma: 0.93,
  mass: 500,
  mec: 2,
  phase: 'hg',
  g: 0.853,
  g1: 0.88,
  g2: -0.749,
  a: 0.983,
  nHost: 1,
  n: 1.5,
  k: 0.002,
  rho: 2.5,
  from: 'own',
  dist: 'gauss2',
  xis: 'd',
  per: 'class',
  A1: 15.2,
  m1: 4.1,
  s1: 1.2,
  A2: 18,
  m2: 7.5,
  s2: 7.8,
  lo: 0.583,
  hi: 40.7,
  d: 2,
  gsd: 1.8,
  ga: 2,
  gb: 1,
  gc: 1,
  pw: 4,
  expr: 'a*exp(-(x-m)^2/(2*s^2))',
  coef: 'a = 10, m = 5, s = 2',
  table: '0.5, 0.2\n1, 0.7\n2, 1\n4, 0.6\n8, 0.2\n16, 0.03',
  conc: 'mass',
  cMass: 500,
  cNum: 100,
  cVol: 0.0001,
  dShape: 'disk',
  dR: 12.32,
  dRin: 5,
  dW: 20,
  dH: 20,
  fov: 5,
  dx: 0,
  dy: 0,
  resp: 0.3,
  T: 0.45,
  uT: 1,
  uL: 5,
  V0: 5,
  Vd: 0,
};
/* what the models describe: a conical emission, and a medium over the whole path */
export const REF: Partial<State> = { engine: models ? 'ref' : 'gen', emission: 'cone', full: true };
const is =
    (k: FormKey, ...v: string[]): Test =>
    s =>
      v.includes(String(s[k])),
  all =
    (...f: Test[]): Test =>
    s =>
      f.every(q => q(s));
/* P: particles given by concentration. sized: phase function from particle sizes. own: phase function typed by the user. */
export const P: Test = s => s.mode === 'particles',
  sized: Test = s => P(s) || s.from === 'size',
  own: Test = s => !sized(s);
export type Block = 'src' | 'med' | 'gr' | 'det' | 'ret';
export const F: Record<Block, Field[]> = {
  src: [
    {
      k: 'sShape',
      l: 'Shape',
      o: [
        ['disk', 'Disk'],
        ['gauss', 'Gaussian spot'],
        ['ring', 'Ring'],
        ['rect', 'Rectangle'],
        ['point', 'Point'],
      ],
    },
    { k: 'lambda', l: 'Wavelength', u: 'nm', a: 150, b: 20000 },
    { k: 'power', l: 'Emitted power', u: 'mW', a: 1e-9, b: 1e9 },
    {
      k: 'sR',
      l: s => (s.sShape === 'gauss' ? 'Radius at 1/e²' : s.sShape === 'ring' ? 'Outer radius' : 'Radius'),
      u: 'mm',
      a: 1e-3,
      b: 1e4,
      s: is('sShape', 'disk', 'gauss', 'ring'),
    },
    {
      k: 'sRin',
      l: 'Inner radius',
      u: 'mm',
      a: 0,
      b: 1e4,
      s: is('sShape', 'ring'),
      v: s => num(s.sRin) < num(s.sR) || 'Must be smaller than the outer radius',
    },
    { k: 'sW', l: 'Width', u: 'mm', a: 1e-3, b: 1e4, s: is('sShape', 'rect') },
    { k: 'sH', l: 'Height', u: 'mm', a: 1e-3, b: 1e4, s: is('sShape', 'rect') },
    { k: 'theta', l: 'Divergence, half-angle', u: '°', a: 0.001, b: 90, r: [0.01, 90, 1] },
  ],
  med: [
    { k: 'L', l: 'Source to detector', u: 'm', a: 1e-3, b: 1e5 },
    {
      k: 'mode',
      l: 'Describe it by',
      o: [
        ['tau', 'Optical depth'],
        ['coef', 'Coefficients κ and σs'],
        ['mass', 'Mass concentration'],
        ['particles', 'Particles (Mie theory)'],
      ],
    },
    { k: 'tau', l: 'Optical depth τ', u: '', a: 0, b: 30, s: is('mode', 'tau'), r: [0, 8, 0] },
    { k: 'kappa', l: 'Absorption κ', u: 'm⁻¹', a: 0, b: 1e6, s: is('mode', 'coef') },
    { k: 'sigma', l: 'Scattering σs', u: 'm⁻¹', a: 0, b: 1e6, s: is('mode', 'coef') },
    { k: 'mass', l: 'Mass concentration', u: 'mg/m³', a: 0, b: 1e9, s: is('mode', 'mass') },
    { k: 'mec', l: 'Mass extinction', u: 'm²/g', a: 0, b: 1e4, s: is('mode', 'mass') },
    { k: 'omega', l: 'Single-scattering albedo ω', u: '', a: 0, b: 1, s: is('mode', 'tau', 'mass'), r: [0, 1, 0] },
    { k: 'rho', l: 'Particle density', u: 'g/cm³', a: 0.01, b: 25, s: P },
    {
      k: 'conc',
      l: 'Concentration as',
      o: [
        ['mass', 'Mass'],
        ['number', 'Number'],
        ['volume', 'Volume fraction'],
      ],
      s: P,
    },
    { k: 'cMass', l: 'Mass concentration', u: 'mg/m³', a: 0, b: 1e9, s: all(P, is('conc', 'mass')) },
    { k: 'cNum', l: 'Number concentration', u: 'cm⁻³', a: 0, b: 1e14, s: all(P, is('conc', 'number')) },
    { k: 'cVol', l: 'Volume fraction', u: '%', a: 0, b: 74, s: all(P, is('conc', 'volume')) },
  ],
  gr: [
    {
      k: 'from',
      l: 'Phase function from',
      o: [
        ['own', 'Values I enter'],
        ['size', 'Particle sizes f(x)'],
      ],
      s: s => !P(s),
    },
    {
      k: 'phase',
      l: 'Phase function',
      o: [
        ['mie', 'Mie'],
        ['hg', 'Henyey–Greenstein'],
        ['dhg', 'Double Henyey–Greenstein'],
      ],
      no: s => (sized(s) ? [] : ['mie']),
    },
    { k: 'g', l: 'Asymmetry g', u: '', a: -0.99, b: 0.99, s: all(own, is('phase', 'hg')), r: [-0.95, 0.98, 0] },
    { k: 'g1', l: 'Forward lobe g₁', u: '', a: -0.99, b: 0.99, s: all(own, is('phase', 'dhg')) },
    { k: 'g2', l: 'Backward lobe g₂', u: '', a: -0.99, b: 0.99, s: all(own, is('phase', 'dhg')) },
    { k: 'a', l: 'Weight α of g₁', u: '', a: 0, b: 1, s: all(own, is('phase', 'dhg')) },
    {
      k: 'dist',
      l: 'Shape of f(x)',
      o: [
        ['gauss2', 'Sum of two Gaussians'],
        ['lognormal', 'Log-normal'],
        ['gamma', 'Modified gamma'],
        ['power', 'Power law'],
        ['formula', 'My own formula'],
        ['table', 'Table of values'],
        ['mono', 'One size'],
      ],
      s: sized,
    },
    {
      k: 'xis',
      l: 'x is the',
      o: [
        ['d', 'Diameter'],
        ['r', 'Radius'],
      ],
      s: sized,
    },
    {
      k: 'per',
      l: 'f(x) counts particles',
      o: [
        ['class', 'Per size class'],
        ['um', 'Per µm'],
      ],
      s: all(sized, is('dist', 'gauss2', 'formula', 'table')),
    },
    ...(
      [
        ['A1', 'First peak: height'],
        ['m1', 'First peak: position', 'µm'],
        ['s1', 'First peak: width', 'µm'],
        ['A2', 'Second peak: height'],
        ['m2', 'Second peak: position', 'µm'],
        ['s2', 'Second peak: width', 'µm'],
      ] as [NumberKey, string, string?][]
    ).map(([k, l, u]): Field => ({
      k,
      l,
      u: u || '',
      a: k[0] === 's' ? 1e-3 : k[0] === 'A' ? 0 : -300,
      b: k[0] === 'A' ? 1e12 : 300,
      s: all(sized, is('dist', 'gauss2')),
    })),
    {
      k: 'd',
      l: s => (s.dist === 'mono' ? '' : 'Median ') + (s.xis === 'r' ? 'radius' : 'diameter'),
      u: 'µm',
      a: 1e-3,
      b: 300,
      s: all(sized, is('dist', 'mono', 'lognormal')),
    },
    { k: 'gsd', l: 'Geometric std. deviation', u: '', a: 1.02, b: 4, s: all(sized, is('dist', 'lognormal')) },
    { k: 'ga', l: 'Exponent a', u: '', a: -5, b: 50, s: all(sized, is('dist', 'gamma')) },
    { k: 'gb', l: 'Coefficient b', u: '', a: 1e-6, b: 1e6, s: all(sized, is('dist', 'gamma')) },
    { k: 'gc', l: 'Exponent c', u: '', a: 0.05, b: 10, s: all(sized, is('dist', 'gamma')) },
    { k: 'pw', l: 'Exponent p', u: '', a: -5, b: 12, s: all(sized, is('dist', 'power')) },
    { k: 'expr', l: 'f(x) =', ta: 2, s: all(sized, is('dist', 'formula')) },
    { k: 'coef', l: 'Coefficients, as name = value', ta: 2, s: all(sized, is('dist', 'formula')) },
    {
      k: 'table',
      l: 'Two columns: x in µm, f(x)',
      ta: 5,
      s: all(sized, is('dist', 'table')),
      v: s => rowsOK(s.table) || 'Give at least two lines, with x increasing',
    },
    { k: 'lo', l: 'Smallest x', u: 'µm', a: 1e-3, b: 300, s: all(sized, is('dist', 'gauss2', 'gamma', 'power', 'formula')) },
    {
      k: 'hi',
      l: 'Largest x',
      u: 'µm',
      a: 1e-3,
      b: 300,
      s: all(sized, is('dist', 'gauss2', 'gamma', 'power', 'formula')),
      v: s => num(s.hi) > num(s.lo) || 'Must exceed the smallest x',
    },
    { k: 'n', l: 'Index of particles, n', u: '', a: 0.1, b: 8, s: sized },
    { k: 'k', l: 'Absorption index, k', u: '', a: 0, b: 10, s: sized },
    {
      k: 'nHost',
      l: 'Index of host medium',
      u: '',
      a: 1,
      b: 3,
      s: sized,
      v: s => Math.abs(num(s.n) - num(s.nHost)) + num(s.k) > 1e-6 || 'Particles and host have the same index',
    },
  ],
  det: [
    {
      k: 'dShape',
      l: 'Shape',
      o: [
        ['disk', 'Disk'],
        ['rect', 'Rectangle'],
        ['ring', 'Ring'],
      ],
    },
    { k: 'dR', l: s => (s.dShape === 'ring' ? 'Outer radius' : 'Radius'), u: 'mm', a: 1e-3, b: 1e4, s: is('dShape', 'disk', 'ring') },
    {
      k: 'dRin',
      l: 'Inner radius',
      u: 'mm',
      a: 0,
      b: 1e4,
      s: is('dShape', 'ring'),
      v: s => num(s.dRin) < num(s.dR) || 'Must be smaller than the outer radius',
    },
    { k: 'dW', l: 'Width', u: 'mm', a: 1e-3, b: 1e4, s: is('dShape', 'rect') },
    { k: 'dH', l: 'Height', u: 'mm', a: 1e-3, b: 1e4, s: is('dShape', 'rect') },
    { k: 'fov', l: 'Field of view, half-angle', u: '°', a: 0.01, b: 90, r: [0.1, 90, 1] },
    { k: 'dx', l: 'Shift, horizontal', u: 'mm', a: -1e5, b: 1e5 },
    { k: 'dy', l: 'Shift, vertical', u: 'mm', a: -1e5, b: 1e5 },
    { k: 'resp', l: 'Responsivity', u: 'A/W', a: 0, b: 1e6 },
  ],
  ret: [
    { k: 'T', l: 'Measured transmittance', u: '', a: 1e-6, b: 1 },
    { k: 'uT', l: 'Uncertainty of T', u: '%', a: 0, b: 50 },
    { k: 'uL', l: 'Uncertainty of thickness', u: 'mm', a: 0, b: 1e5 },
    { k: 'V0', l: 'Clear signal (series)', u: '', a: 1e-12, b: 1e12, v: s => num(s.V0) > num(s.Vd) || 'Must exceed the dark signal' },
    { k: 'Vd', l: 'Dark signal (series)', u: '', a: -1e12, b: 1e12 },
  ],
};
/* two columns of numbers, separated by commas, semicolons, tabs or spaces */
export const rowsOf = (t: string): number[][] =>
  String(t)
    .split(/\r?\n/)
    .map(r => {
      const p = r
        .trim()
        .split(/[;\t]|,\s+|\s+|,(?=[^,]*$)/)
        .filter(q => q !== '');
      return p.slice(0, 2).map(num);
    })
    .filter(p => p.length === 2 && p.every(isFinite));
const rowsOK = (t: string): boolean => {
  const r = rowsOf(t);
  return r.length > 1 && r.every((q, i) => q[0] > 0 && (!i || q[0] > r[i - 1][0]));
};
