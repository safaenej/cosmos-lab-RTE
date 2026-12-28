/* Mie theory for one sphere, then the average over the particle sizes. */
import type { Bulk, Sizes } from '../types.js';
const PI = Math.PI;

/* ---------- Mie theory for homogeneous spheres in a non-absorbing host ---------- */
export interface Sphere {
  qext: number;
  qsca: number;
  g: number;
  S: Float64Array;
}
export function mie(x: number, mr: number, mi: number, cosines: Float64Array): Sphere {
  // m = mr + i mi, mi >= 0 absorbs
  const nmax = Math.ceil(x + 4.05 * Math.cbrt(x) + 2),
    mxr = mr * x,
    mxi = mi * x;
  const nmx = Math.ceil(Math.max(nmax, Math.hypot(mxr, mxi)) + 16);
  const Dr = new Float64Array(nmx + 1),
    Di = new Float64Array(nmx + 1),
    m2 = mxr * mxr + mxi * mxi;
  for (let n = nmx; n > 0; n--) {
    // D(n-1) = n/mx - 1/(D(n) + n/mx)
    const ar = (n * mxr) / m2,
      ai = (-n * mxi) / m2,
      br = Dr[n] + ar,
      bi = Di[n] + ai,
      q = br * br + bi * bi;
    Dr[n - 1] = ar - br / q;
    Di[n - 1] = ai + bi / q;
  }
  const K = cosines.length,
    S1r = new Float64Array(K),
    S1i = new Float64Array(K),
    S2r = new Float64Array(K),
    S2i = new Float64Array(K);
  const p0 = new Float64Array(K),
    p1 = new Float64Array(K).fill(1);
  let psi0 = Math.cos(x),
    psi1 = Math.sin(x),
    chi0 = -Math.sin(x),
    chi1 = Math.cos(x);
  let qe = 0,
    qs = 0,
    gs = 0,
    par = 0,
    pai = 0,
    pbr = 0,
    pbi = 0;
  const mm = mr * mr + mi * mi;
  for (let n = 1; n <= nmax; n++) {
    const psi = ((2 * n - 1) * psi1) / x - psi0,
      chi = ((2 * n - 1) * chi1) / x - chi0;
    // a: t = D/m + n/x ; b: t = D m + n/x ; coefficient = (t psi - psi1)/(t xi - xi1), xi = psi - i chi
    const coef = (tr: number, ti: number): [number, number] => {
      const nr = tr * psi - psi1,
        ni = ti * psi,
        dr = tr * psi + ti * chi - psi1,
        di = ti * psi - tr * chi + chi1,
        q = dr * dr + di * di;
      return [(nr * dr + ni * di) / q, (ni * dr - nr * di) / q];
    };
    const [ar, ai] = coef((Dr[n] * mr + Di[n] * mi) / mm + n / x, (Di[n] * mr - Dr[n] * mi) / mm);
    const [br, bi] = coef(Dr[n] * mr - Di[n] * mi + n / x, Dr[n] * mi + Di[n] * mr);
    qe += (2 * n + 1) * (ar + br);
    qs += (2 * n + 1) * (ar * ar + ai * ai + br * br + bi * bi);
    gs += ((2 * n + 1) / (n * (n + 1))) * (ar * br + ai * bi);
    if (n > 1) gs += (((n - 1) * (n + 1)) / n) * (par * ar + pai * ai + pbr * br + pbi * bi);
    const f = (2 * n + 1) / (n * (n + 1));
    for (let k = 0; k < K; k++) {
      const c = cosines[k],
        pi1 = p1[k],
        tau = n * c * pi1 - (n + 1) * p0[k];
      S1r[k] += f * (ar * pi1 + br * tau);
      S1i[k] += f * (ai * pi1 + bi * tau);
      S2r[k] += f * (ar * tau + br * pi1);
      S2i[k] += f * (ai * tau + bi * pi1);
      const nx = ((2 * n + 1) * c * pi1 - (n + 1) * p0[k]) / n;
      p0[k] = pi1;
      p1[k] = nx;
    }
    par = ar;
    pai = ai;
    pbr = br;
    pbi = bi;
    psi0 = psi1;
    psi1 = psi;
    chi0 = chi1;
    chi1 = chi;
  }
  const S = new Float64Array(K);
  for (let k = 0; k < K; k++) S[k] = (S1r[k] ** 2 + S1i[k] ** 2 + S2r[k] ** 2 + S2i[k] ** 2) / 2;
  return { qext: (2 * qe) / (x * x), qsca: (2 * qs) / (x * x), g: (2 * gs) / qs, S };
}

/* Size-averaged properties. sizes: {type:'mono',d} | {type:'lognormal',d,gsd} | {type:'table',d[],w[]} with w = dN/dlnD */
export interface Particles {
  lambda: number;
  nHost: number;
  n: number;
  k: number;
  sizes: Sizes;
  nSize?: number;
  nAngle?: number;
}
export function bulk(o: Particles): Bulk {
  const lam = o.lambda / o.nHost,
    N = o.nSize || 400,
    K = o.nAngle || 1000;
  let D: number[] = [],
    w: number[] = [];
  if (o.sizes.type === 'mono') {
    D = [o.sizes.d];
    w = [1];
  } else if (o.sizes.type === 'lognormal') {
    const s = Math.log(o.sizes.gsd),
      c = Math.log(o.sizes.d),
      a = c - 4.5 * s,
      b = c + 3 * s * s + 4.5 * s;
    for (let i = 0; i < N; i++) {
      const u = a + ((b - a) * i) / (N - 1);
      D.push(Math.exp(u));
      w.push(Math.exp(-((u - c) ** 2) / (2 * s * s)) * (i === 0 || i === N - 1 ? 0.5 : 1));
    }
  } else {
    // piecewise linear in ln D
    const ld = o.sizes.d.map(Math.log),
      a = ld[0],
      b = ld[ld.length - 1];
    let j = 0;
    for (let i = 0; i < N; i++) {
      const u = a + ((b - a) * i) / (N - 1);
      while (j < ld.length - 2 && u > ld[j + 1]) j++;
      const t = (u - ld[j]) / (ld[j + 1] - ld[j]);
      D.push(Math.exp(u));
      w.push(Math.max(0, o.sizes.w[j] + t * (o.sizes.w[j + 1] - o.sizes.w[j])) * (i === 0 || i === N - 1 ? 0.5 : 1));
    }
  }
  const cs = Float64Array.from({ length: K + 1 }, (_, k) => Math.cos(PI * (k / K) ** 2));
  let sw = 0,
    ce = 0,
    csca = 0,
    gg = 0,
    v = 0,
    a3 = 0,
    a2 = 0,
    xmax = 0;
  const P = new Float64Array(K + 1);
  for (let i = 0; i < D.length; i++) {
    if (!w[i]) continue;
    const r = D[i] / 2,
      x = (2 * PI * r) / lam,
      m = mie(x, o.n / o.nHost, o.k / o.nHost, cs),
      ar = PI * r * r;
    xmax = Math.max(xmax, x);
    sw += w[i];
    ce += w[i] * ar * m.qext;
    csca += w[i] * ar * m.qsca;
    gg += w[i] * ar * m.qsca * m.g;
    v += ((w[i] * 4) / 3) * PI * r ** 3;
    a3 += w[i] * r ** 3;
    a2 += w[i] * r * r;
    for (let k = 0; k <= K; k++) P[k] += w[i] * m.S[k];
  }
  const kw = lam / (2 * PI),
    log = new Float64Array(K + 1),
    g = gg / csca; // Phi = 4 pi k^-2 <S11> / <Csca>
  for (let k = 0; k <= K; k++) log[k] = Math.log(Math.max(1e-300, (4 * PI * kw * kw * P[k]) / csca));
  return {
    cext: ce / sw,
    csca: csca / sw,
    volume: v / sw,
    g,
    omega: o.k === 0 ? 1 : Math.min(1, csca / ce),
    reff: a3 / a2,
    xmax,
    phase: { type: 'table', log, g },
  };
}
