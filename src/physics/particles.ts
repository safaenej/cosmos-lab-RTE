/* Particle-size distributions f(x): ready-made shapes, a free formula, or a table. */
import type { Moments, TablePhase } from '../types.js';

type Fn = (x: number) => number;
/** Sizes in µm. x is a diameter or a radius; f counts particles per size class or per µm. */
export interface Distribution {
  dist: string;
  x: string;
  per: string;
  expr: string;
  coef: string;
  rows: number[][] | null;
  md: number;
  A1: number;
  m1: number;
  s1: number;
  A2: number;
  m2: number;
  s2: number;
  lo: number;
  hi: number;
  gsd: number;
  ga: number;
  gb: number;
  gc: number;
  pw: number;
}
/** x, y: the curve f(x). d: diameters in µm. w: particles per unit of ln(size). */
export interface SizeTable {
  x: number[];
  y: number[];
  d: number[];
  w: number[];
}

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k),
  FN: Record<string, Fn> = {
    exp: Math.exp,
    ln: Math.log,
    log: Math.log,
    log10: Math.log10,
    sqrt: Math.sqrt,
    abs: Math.abs,
    sin: Math.sin,
    cos: Math.cos,
    tanh: Math.tanh,
  };
/* "a = 15.2, m = 4.1" on one or several lines */
export function coefficients(text: string): Record<string, number> {
  const c: Record<string, number> = {};
  for (const p of String(text).split(/[\n;]+|,(?=\s*[A-Za-z_])/)) {
    if (!p.trim()) continue;
    const m = /^\s*([A-Za-z_]\w*)\s*=\s*([-+]?[\d.,]+(?:[eE][-+]?\d+)?)\s*$/.exec(p);
    if (!m) throw new Error('Write each coefficient as name = value. Not understood: ' + p.trim());
    const v = Number(m[2].replace(',', '.'));
    if (!isFinite(v)) throw new Error('Not a number: ' + p.trim());
    if (m[1] === 'x' || has(FN, m[1])) throw new Error('“' + m[1] + '” is reserved. Use another name.');
    c[m[1]] = v;
  }
  return c;
}
/* turns a formula in x into a function. No eval: the formula is read symbol by symbol. */
export function compile(text: string, coef: Record<string, number>): Fn {
  const s = String(text)
      .replace(/^\s*f\s*\(\s*x\s*\)\s*=/, '')
      .replace(/\b(np|math)\./g, '')
      .replace(/\*\*/g, '^')
      .replace(/[−–]/g, '-')
      .replace(/[·×]/g, '*'),
    T: string[] = s.match(/\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|[A-Za-z_]\w*|[-+*/^()]|\S/g) || [];
  let k = 0;
  if (!T.length) throw new Error('Write a formula in x');
  const fail = (): never => {
    throw new Error(k < T.length ? 'Not understood near “' + T.slice(k, k + 3).join('') + '”' : 'The formula is not complete');
  };
  const sum = (): Fn => {
    let a = prod();
    while (T[k] === '+' || T[k] === '-') {
      const o = T[k++],
        l = a,
        r = prod();
      a = o === '+' ? x => l(x) + r(x) : x => l(x) - r(x);
    }
    return a;
  };
  const prod = (): Fn => {
    let a = unary();
    for (;;) {
      const t = T[k];
      if (t === '*' || t === '/') {
        k++;
        const l = a,
          r = unary();
        a = t === '*' ? x => l(x) * r(x) : x => l(x) / r(x);
      } else if (t !== undefined && /^[A-Za-z_(]/.test(t)) {
        const l = a,
          r = power();
        a = x => l(x) * r(x);
      } else return a;
    }
  };
  const unary = (): Fn => {
    if (T[k] === '-') {
      k++;
      const r = unary();
      return x => -r(x);
    }
    if (T[k] === '+') {
      k++;
      return unary();
    }
    return power();
  };
  const power = (): Fn => {
    const b = atom();
    if (T[k] !== '^') return b;
    k++;
    const e = unary();
    return x => Math.pow(b(x), e(x));
  };
  const atom = (): Fn => {
    const t: string | undefined = T[k];
    if (t === undefined) return fail();
    if (/^[\d.]/.test(t)) {
      k++;
      const v = Number(t);
      return () => v;
    }
    if (t === '(') {
      k++;
      const a = sum();
      if (T[k] !== ')') {
        if (k >= T.length) throw new Error('A bracket is not closed');
        fail();
      }
      k++;
      return a;
    }
    if (/^[A-Za-z_]/.test(t)) {
      k++;
      if (has(FN, t)) {
        if (T[k] !== '(') throw new Error('Write ' + t + '( … )');
        k++;
        const a = sum();
        if (T[k] !== ')') throw new Error('A bracket is not closed after ' + t);
        k++;
        return x => FN[t](a(x));
      }
      if (t === 'x') return x => x;
      if (has(coef, t)) {
        const v = coef[t];
        return () => v;
      }
      if (t === 'pi') return () => Math.PI;
      throw new Error('Give a value to “' + t + '” in the coefficients');
    }
    return fail();
  };
  const f = sum();
  if (k < T.length) fail();
  return f;
}
/* g: {dist, x:'d'|'r', per:'class'|'um', lo, hi, ...}. Sizes in um. Returns {f, d[], w[]}: diameters in um and grains per unit of ln(size), which is what the averages need. */
export function table(g: Distribution): SizeTable {
  const two = g.x === 'r' ? 2 : 1;
  let f: Fn,
    X: number[],
    per = g.per;
  if (g.dist === 'table') {
    const r = g.rows ?? [];
    X = r.map(q => q[0]);
    const N = X.length,
      L = X.map(Math.log),
      w = r.map((q, i) =>
        per === 'um' ? q[1] * q[0] : q[1] / (i === 0 ? L[1] - L[0] : i === N - 1 ? L[i] - L[i - 1] : (L[i + 1] - L[i - 1]) / 2),
      );
    return done(
      X,
      w,
      r.map(q => q[1]),
    );
  }
  if (g.dist === 'gauss2')
    f = x => g.A1 * Math.exp(-((x - g.m1) ** 2) / (2 * g.s1 ** 2)) + g.A2 * Math.exp(-((x - g.m2) ** 2) / (2 * g.s2 ** 2));
  else if (g.dist === 'gamma') {
    f = x => Math.exp(g.ga * Math.log(x) - g.gb * x ** g.gc);
    per = 'um';
  } else if (g.dist === 'power') {
    f = x => (x / g.lo) ** -g.pw;
    per = 'um';
  } else if (g.dist === 'lognormal') {
    f = x => Math.exp(-(Math.log(x / g.md) ** 2) / (2 * Math.log(g.gsd) ** 2));
    per = 'class';
  } else f = compile(g.expr, coefficients(g.coef));
  const s = Math.log(g.gsd || 2),
    lo = g.dist === 'lognormal' ? g.md * Math.exp(-4.5 * s) : g.lo,
    hi = g.dist === 'lognormal' ? g.md * Math.exp(3 * s * s + 4.5 * s) : g.hi,
    K = 401;
  if (!(hi > lo)) throw new Error('The largest size must exceed the smallest');
  X = Array.from({ length: K }, (_, i) => lo * (hi / lo) ** (i / (K - 1)));
  const y = X.map(f);
  return done(
    X,
    y.map((v, i) => (per === 'um' ? v * X[i] : v)),
    y,
  );
  function done(X: number[], w: number[], y: number[]): SizeTable {
    const mx = Math.max(...y.filter(isFinite));
    y.forEach((v, i) => {
      if (!isFinite(v)) throw new Error('f(x) has no value at x = ' + +X[i].toPrecision(3));
      if (v < -1e-9 * Math.abs(mx)) throw new Error('f(x) is negative at x = ' + +X[i].toPrecision(3));
    });
    if (!(mx > 0)) throw new Error('f(x) is zero everywhere in this range');
    return { x: X, y: y.map(v => Math.max(0, v)), d: X.map(v => v * two), w: w.map(v => Math.max(0, v)) };
  }
}
/* moments g, h, l of a tabulated phase function (ln Phi at angles pi (k/K)^2, mean 1) and the double Henyey-Greenstein function with the same moments */
export function moments(phase: TablePhase): Moments {
  const L = phase.log,
    K = L.length - 1,
    N = 8 * K;
  let a = 0,
    g = 0,
    h = 0,
    l = 0;
  for (let i = 0; i < N; i++) {
    const q = (i + 0.5) / N,
      t = Math.PI * q * q,
      m = Math.cos(t),
      u = q * K,
      j = Math.min(K - 1, u | 0),
      w = Math.exp(L[j] + (u - j) * (L[j + 1] - L[j])) * Math.sin(t) * q;
    a += w;
    g += w * m;
    h += (w * (3 * m * m - 1)) / 2;
    l += (w * (5 * m ** 3 - 3 * m)) / 2;
  }
  g /= a;
  h /= a;
  l /= a;
  const D = h - g * g,
    q = (g * h - l) ** 2 - 4 * D * (g * l - h * h),
    g2 = (l - g * h - Math.sqrt(q)) / (2 * D),
    g1 = (g * g2 - h) / (g2 - g),
    al = (g - g2) / (g1 - g2);
  const ok = Math.abs(D) > 1e-9 && q >= 0 && Math.abs(g1) < 1 && Math.abs(g2) < 1 && al >= 0 && al <= 1;
  return { g, h, l, dhg: ok ? { type: 'dhg', g1, g2, a: al } : null };
}
