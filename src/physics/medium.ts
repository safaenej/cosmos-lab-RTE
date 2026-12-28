/* The medium: from what the page describes to the extinction coefficient, the albedo and the phase function. */
import type { Bulk, Medium, MediumInput, Moments, Phase, Problem, Setup, SizedMedium, Surface, SweepKey } from '../types.js';
import { bulk, type Particles } from './mie.js';
import { moments } from './particles.js';
import { phaseG } from './phase.js';

/* Mie results are kept, because most changes on the page do not touch the particles */
const cache = new Map<string, Bulk>();
function cachedBulk(p: Particles): Bulk {
  const k = JSON.stringify(p);
  let b = cache.get(k);
  if (!b) {
    if (cache.size > 60) cache.clear();
    cache.set(k, (b = bulk(p)));
  }
  return b;
}

/* Turns a description of the medium into beta, omega, phase function */
/* what the grain sizes give: the averaged Mie phase function, or a simpler function with the same moments */
const momCache = new WeakMap<Bulk, Moments>();
function fromSizes(m: SizedMedium, lambda: number, quick: boolean): { b: Bulk; mom: Moments; phase: Phase } {
  const p: Particles = { lambda, nHost: m.nHost, n: m.n, k: m.k, sizes: m.sizes };
  if (quick) {
    p.nSize = 160;
    p.nAngle = 500;
  }
  const b = cachedBulk(p);
  let mom = momCache.get(b);
  if (!mom) momCache.set(b, (mom = moments(b.phase)));
  const { dhg } = mom;
  if (m.want === 'dhg' && !dhg)
    throw new Error('No double Henyey–Greenstein function has the same moments as these particles. Choose Mie or Henyey–Greenstein.');
  return { b, mom, phase: m.want === 'hg' ? { type: 'hg', g: b.g } : m.want === 'dhg' && dhg ? dhg : b.phase };
}
export function medium(m: MediumInput, lambda: number, H: number, quick = false): Medium {
  const z = m.sized ? fromSizes(m, lambda, quick) : null;
  if (m.mode !== 'particles') {
    const phase = z ? z.phase : m.phase;
    if (phase.type === 'mie') throw new Error('Unknown phase function: mie');
    return {
      beta: m.mode === 'tau' ? m.tau / H : m.mode === 'coef' ? m.kappa + m.sigma : m.mass * m.mec,
      omega: m.mode === 'coef' ? (m.kappa + m.sigma > 0 ? m.sigma / (m.kappa + m.sigma) : 0) : m.omega,
      phase,
      g: z ? z.b.g : phaseG(phase),
      bulk: z && z.b,
      mom: z && z.mom,
    };
  }
  if (!z || !m.sized || !m.conc || !m.rho) throw new Error('The particles are not described.');
  const b = z.b,
    N = m.conc.type === 'number' ? m.conc.v : m.conc.type === 'mass' ? m.conc.v / (m.rho * b.volume) : m.conc.v / b.volume;
  return {
    beta: N * b.cext,
    omega: b.omega,
    phase: z.phase,
    g: b.g,
    bulk: b,
    mom: z.mom,
    N,
    fv: N * b.volume,
    mec: b.cext / (m.rho * b.volume),
  };
}
export const setup = (c: Setup, md: Medium): Problem => ({
  source: c.source,
  det: c.det,
  L: c.L,
  z1: c.z1,
  z2: c.z2,
  omega: md.omega,
  phase: md.phase,
});

/* new radius, or width for a rectangle; the proportions are kept */
function scale(q: Surface, v: number): void {
  const k = v / (q.shape === 'rect' ? q.w : q.r);
  for (const s of ['r', 'rin', 'w', 'h'] as const) if (q[s]) q[s] *= k;
}
export function vary(c: Setup, key: SweepKey, v: number): Setup {
  // one parameter changed; beta stays fixed unless the parameter defines it
  const d = structuredClone(c),
    S = d.source;
  if (key === 'L') {
    const full = c.z1 === 0 && c.z2 === c.L;
    d.L = v;
    if (full) d.z2 = v;
  } else if (key === 'fov') d.det.fov = v;
  else if (key === 'theta0') S.theta0 = v;
  else if (key === 'offset') d.det.x = v;
  else if (key === 'detSize') {
    scale(d.det, v);
  } else if (key === 'srcSize') {
    scale(S, v);
  } else if (key === 'lambda') d.lambda = v;
  else if (key === 'diameter') {
    if (d.medium.sized && d.medium.sizes.type !== 'table') d.medium.sizes.d = v;
  } else if (key === 'g') d.medium.phase = { type: 'hg', g: v };
  return d;
}
