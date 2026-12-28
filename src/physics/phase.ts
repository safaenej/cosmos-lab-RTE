/* Phase functions: how light is shared between the directions after one scattering event. */
import type { Phase, PhaseFunction } from '../types.js';
const PI = Math.PI;

/* ---------- phase functions, spherical mean = 1 ---------- */
export const hg = (g: number, mu: number): number => {
  const q = 1 + g * g - 2 * g * mu;
  return (1 - g * g) / (q * Math.sqrt(q));
};
export function phaseFn(p: Phase): PhaseFunction {
  if (p.type === 'iso') return () => 1;
  if (p.type === 'rayleigh') return mu => 0.75 * (1 + mu * mu);
  if (p.type === 'hg') return mu => hg(p.g, mu);
  if (p.type === 'dhg') return mu => p.a * hg(p.g1, mu) + (1 - p.a) * hg(p.g2, mu);
  if (p.type === 'table') {
    // nodes at theta = pi t^2, uniform in t; log interpolation
    const L = p.log,
      n = L.length - 1;
    return mu => {
      const th = mu > 0.999 ? 2 * Math.asin(Math.sqrt(Math.max(0, (1 - mu) / 2))) : Math.acos(Math.max(-1, mu));
      const u = Math.sqrt(th / PI) * n,
        i = Math.min(n - 1, u | 0);
      return Math.exp(L[i] + (u - i) * (L[i + 1] - L[i]));
    };
  }
  throw new Error('Unknown phase function: ' + (p as { type: string }).type);
}
export interface Sampler {
  pdf(mu: number): number;
  omega(u: number): number;
}
/* Piecewise-constant sampler close to Phi; its own exact pdf is used, so it adds no bias */
export function sampler(Phi: PhaseFunction, n = 2048): Sampler {
  const om = Float64Array.from({ length: n + 1 }, (_, i) => 2 * Math.sin((PI * (i / n) ** 2) / 2) ** 2),
    cdf = new Float64Array(n + 1); // om = 1 - mu
  for (let i = 0; i < n; i++) cdf[i + 1] = cdf[i] + ((Phi(1 - om[i]) + Phi(1 - om[i + 1])) / 2) * (om[i + 1] - om[i]);
  const tot = cdf[n];
  return {
    pdf: mu => {
      const o = Math.max(0, 1 - mu),
        i = Math.min(n - 1, (Math.sqrt((2 * Math.asin(Math.min(1, Math.sqrt(o / 2)))) / PI) * n) | 0);
      return (cdf[i + 1] - cdf[i]) / tot / (2 * PI * (om[i + 1] - om[i]));
    },
    omega: u => {
      let a = 0,
        b = n;
      const t = u * tot;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (cdf[m] <= t) a = m;
        else b = m;
      }
      return om[a] + ((t - cdf[a]) / (cdf[a + 1] - cdf[a])) * (om[a + 1] - om[a]);
    },
  };
}
export const phaseG = (p: Phase): number =>
  p.type === 'hg' ? p.g : p.type === 'dhg' ? p.a * p.g1 + (1 - p.a) * p.g2 : p.type === 'table' ? p.g : 0;
