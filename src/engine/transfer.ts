/* RTE Workbench, general engine.
   Models: Beer-Lambert (order 0) and single scattering (order 1) of the steady, scalar RTE.
   SI units everywhere: metres, watts, radians.

   Order 0:  F0 = P Int_S rhoS dS Int_D f(th) cos(th)/d^2 exp(-beta l) dA          [th <= FOV]
   Order 1:  F1 = P Int_S rhoS dS Int_V f(ths)/ds^2 e^(-beta l1) sigma_s Phi/(4 pi)
                  Int_D cos(thd)/dd^2 e^(-beta l2) dA dV                            [thd <= FOV]
   f is the emission pattern per steradian (integral 1). Phi has a spherical mean of 1.
   The integrals use two (order 0) or up to four (order 1) sampling strategies combined with the balance heuristic, so the
   1/d^2 singularities near the source and near the detector are cancelled exactly. */
import type { Estimate, Path, PointResult, Problem } from '../types.js';
import { phaseFn, sampler } from '../physics/phase.js';
import { area, density, samplePoint } from '../physics/surfaces.js';
const PI = Math.PI;

const ALPHA = (() => {
  let p = 1.5;
  for (let i = 0; i < 60; i++) p = Math.pow(1 + p, 1 / 8);
  return Array.from({ length: 7 }, (_, i) => 1 / Math.pow(p, i + 1));
})();
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* c: {source, det:{shape,r,rin,w,h,x,y,fov}, L, z1, z2, omega, phase}; taus: increasing list.
   Returns fluxes for unit source power, with standard errors from independent random shifts. */
export interface TransferOptions {
  n?: number;
  reps?: number;
  seed?: number;
  bins?: number;
  k0?: number;
  paths?: number;
}
export interface TransferResult extends PointResult {
  taus: number[];
  paths: Path[];
}
export function transfer(c: Problem, taus: number[], o: TransferOptions = {}): TransferResult {
  const n = o.n || 8192,
    R = o.reps || 8,
    S = c.source,
    D = c.det,
    H = c.z2 - c.z1,
    L = c.L,
    T = taus.length;
  const coll = S.emission === 'collimated',
    lamb = S.emission === 'lambert',
    Ad = area(D),
    cF = Math.cos(D.fov),
    s2F = Math.sin(D.fov) ** 2;
  if (coll && S.shape === 'point') throw new Error('A point source cannot be collimated. Use a cone.');
  const c0 = Math.cos(S.theta0 || 0),
    oneMinus = 2 * Math.sin((S.theta0 || 0) / 2) ** 2,
    fCone = 1 / (2 * PI * oneMinus);
  const f = (cs: number) => (lamb ? Math.max(0, cs) / PI : cs >= c0 - 1e-15 ? fCone : 0);
  const Phi = phaseFn(c.phase),
    smp = sampler(Phi),
    rand = rng(o.seed || 20260107),
    nb = o.bins || 0,
    k0 = o.k0 || 0;
  const f0: Float64Array[] = [],
    f1: Float64Array[] = [],
    fv: number[] = [],
    ang = new Float64Array(nb),
    dep = new Float64Array(nb),
    angD = new Float64Array(nb);
  const paths: Path[] = [],
    u = new Float64Array(7);
  /* depth sampling: half uniform, a quarter concentrated toward each end plane */
  const size = (a: number) => 0.3 * Math.sqrt(a / PI),
    aD = size(Ad),
    aS = S.shape === 'point' ? 1e-3 * H : size(S.shape === 'gauss' ? PI * S.r * S.r : area(S));
  const lD = Math.log((L - c.z1 + aD) / (L - c.z2 + aD)),
    lS = Math.log((c.z2 + aS) / (c.z1 + aS));
  const depthOf = (v: number) =>
    v < 0.5
      ? c.z1 + H * 2 * v
      : v < 0.75
        ? L + aD - (L - c.z2 + aD) * Math.exp((4 * v - 2) * lD)
        : (c.z1 + aS) * Math.exp((4 * v - 3) * lS) - aS;
  /* strategy E: scattering point near the straight line from source point to detector point */
  const spread = coll ? 0 : 2 * Math.asin(Math.sqrt(Math.min(1, smp.omega(0.5) / 2))) + 1e-6,
    sE = (z: number) => (spread * z * (L - z)) / L + 1e-9 * L;
  const pE_ = (sx: number, sy: number, px: number, py: number, pz: number, dx: number, dy: number) => {
    const t = pz / L,
      a = px - sx - (dx - sx) * t,
      b = py - sy - (dy - sy) * t,
      g = sE(pz),
      q = a * a + b * b + g * g;
    return (g * g) / (PI * q * q);
  };
  const pz_ = (z: number) => 0.5 / H + 0.25 / ((L - z + aD) * lD) + 0.25 / ((z + aS) * lS);
  for (let rep = 0; rep < R; rep++) {
    const sh = Array.from({ length: 7 }, rand),
      a0 = new Float64Array(T),
      a1 = new Float64Array(T);
    let av = 0;
    const add0 = (w: number, cs: number) => {
      av += w;
      for (let t = 0; t < T; t++) a0[t] += w * Math.exp(-taus[t] / cs);
      if (nb) angD[Math.min(nb - 1, ((Math.acos(Math.min(1, cs)) / D.fov) * nb) | 0)] += w * Math.exp(-taus[k0] / cs);
    };
    // order 1 contribution at scattering point (px,py,pz), detector point (dx,dy)
    const add1 = (sx: number, sy: number, px: number, py: number, pz: number, q: number, dx: number, dy: number) => {
      let sX = px - sx,
        sY = py - sy,
        dsI = 1,
        cs = 1,
        src: number,
        pA: number;
      if (coll) {
        src = density(S, px, py);
        if (!src) return;
        sX = sY = 0;
        pA = (src * q) / Ad;
      } else {
        const d2 = sX * sX + sY * sY + pz * pz;
        dsI = 1 / Math.sqrt(d2);
        cs = pz * dsI;
        const e = f(cs);
        if (!e) return;
        src = e / d2;
        pA = (src * cs * q) / Ad;
      }
      const eX = dx - px,
        eY = dy - py,
        eZ = L - pz,
        dd2 = eX * eX + eY * eY + eZ * eZ,
        ddI = 1 / Math.sqrt(dd2),
        cd = eZ * ddI;
      if (cd < cF || cd <= 0) return;
      const pB = (((cd * cd) / (PI * s2F * dd2)) * q) / Ad;
      let mu = coll ? cd : (sX * eX + sY * eY + pz * eZ) * dsI * ddI;
      mu = mu > 1 ? 1 : mu < -1 ? -1 : mu;
      const w =
          (((((src * Phi(mu)) / (4 * PI)) * cd) /
            dd2 /
            (pA + pB + (pA * Ad * smp.pdf(mu) * cd) / dd2 + (coll ? 0 : (q / Ad) * pE_(sx, sy, px, py, pz, dx, dy)))) *
            c.omega) /
          H,
        l = ((pz - c.z1) / cs + (c.z2 - pz) / cd) / H;
      if (!(w > 0)) return;
      for (let t = 0; t < T; t++) a1[t] += w * taus[t] * Math.exp(-taus[t] * l);
      if (nb) {
        const e = w * taus[k0] * Math.exp(-taus[k0] * l);
        ang[Math.min(nb - 1, ((Math.acos(cd) / D.fov) * nb) | 0)] += e;
        dep[Math.min(nb - 1, (((pz - c.z1) / H) * nb) | 0)] += e;
      }
      if (o.paths && paths.length < o.paths)
        paths.push([coll ? px : sx, coll ? py : sy, px, py, pz, dx, dy, w * taus[k0] * Math.exp(-taus[k0] * l)]);
    };
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 7; k++) u[k] = (sh[k] + (i + 1) * ALPHA[k]) % 1;
      const s = samplePoint(S, u[0], u[1]),
        dp = samplePoint(D, u[2], u[3]),
        dx = dp[0] + D.x,
        dy = dp[1] + D.y,
        pz = Math.min(c.z2, Math.max(c.z1, depthOf(u[4]))),
        q = pz_(pz);
      /* order 0 and order 1, strategy A: follow the emitted direction */
      let cs = 1,
        tx = 0,
        ty = 0;
      if (!coll) {
        cs = lamb ? Math.sqrt(1 - u[5]) : 1 - u[5] * oneMinus;
        const tg = Math.sqrt(Math.max(0, 1 - cs * cs)) / cs,
          a = 2 * PI * u[6];
        tx = tg * Math.cos(a);
        ty = tg * Math.sin(a);
      }
      const hx = s[0] + tx * L,
        hy = s[1] + ty * L;
      if (cs > 1e-9 && cs >= cF && density(D, hx - D.x, hy - D.y)) {
        const K = coll ? density(S, hx, hy) : (f(cs) * cs ** 3) / (L * L);
        add0(K / (K + 1 / Ad), cs);
      }
      if (cs > 1e-9) add1(s[0], s[1], s[0] + tx * pz, s[1] + ty * pz, pz, q, dx, dy);
      /* order 1, strategy C: also draw the scattered direction from the phase function */
      if (cs > 1e-9) {
        const om = smp.omega(u[2]),
          mu = 1 - om,
          st = Math.sqrt(Math.max(0, om * (2 - om))),
          a = 2 * PI * u[3],
          ca = st * Math.cos(a),
          sa = st * Math.sin(a);
        const ix = tx * cs,
          iy = ty * cs,
          sn = Math.hypot(ix, iy);
        let ox: number, oy: number, oz: number;
        if (sn < 1e-9) {
          ox = ca;
          oy = sa;
          oz = mu;
        } else {
          ox = (ca * ix * cs) / sn - (sa * iy) / sn + ix * mu;
          oy = (ca * iy * cs) / sn + (sa * ix) / sn + iy * mu;
          oz = -ca * sn + cs * mu;
        }
        if (oz > 1e-9) {
          const px = s[0] + tx * pz,
            py = s[1] + ty * pz,
            k = (L - pz) / oz,
            ex = px + ox * k,
            ey = py + oy * k;
          if (density(D, ex - D.x, ey - D.y)) add1(s[0], s[1], px, py, pz, q, ex, ey);
        }
      }
      if (!coll) {
        const g = sE(pz) * Math.sqrt(u[5] / (1 - u[5] * (1 - 1e-12))),
          a = 2 * PI * u[6],
          t = pz / L;
        add1(s[0], s[1], s[0] + (dx - s[0]) * t + g * Math.cos(a), s[1] + (dy - s[1]) * t + g * Math.sin(a), pz, q, dx, dy);
      }
      /* strategy B: start from the detector */
      if (coll) {
        const K = density(S, dx, dy);
        if (K) add0(K / (K + 1 / Ad), 1);
      } else {
        const ex = dx - s[0],
          ey = dy - s[1],
          cd0 = L / Math.sqrt(ex * ex + ey * ey + L * L),
          K = (f(cd0) * cd0 ** 3) / (L * L);
        if (K && cd0 >= cF) add0(K / (K + 1 / Ad), cd0);
      }
      const sn2 = u[5] * s2F,
        cd = Math.sqrt(1 - sn2),
        a = 2 * PI * u[6],
        g = (Math.sqrt(sn2) / cd) * (L - pz);
      if (cd > 1e-9) add1(s[0], s[1], dx + g * Math.cos(a), dy + g * Math.sin(a), pz, q, dx, dy);
    }
    fv.push(av / n);
    f0.push(a0.map(v => v / n));
    f1.push(a1.map(v => v / n));
  }
  const stat = (A: number[]): Estimate => {
    let m = 0,
      q = 0;
    for (const r of A) m += r;
    m /= R;
    for (const r of A) q += (r - m) ** 2;
    return [m, Math.sqrt(q / (R * (R - 1)))];
  };
  const scale = nb ? 1 / (n * R) : 0;
  return {
    taus: Array.from(taus),
    vac: stat(fv),
    bl: Array.from(taus, (_, t) => stat(f0.map(r => r[t]))),
    ss: Array.from(taus, (_, t) => stat(f1.map(r => r[t]))),
    ang: Array.from(ang, v => v * scale),
    angDirect: Array.from(angD, v => v * scale),
    depth: Array.from(dep, v => v * scale),
    paths,
  };
}
