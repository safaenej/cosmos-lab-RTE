/* Shapes of the source and of the detector. */
import type { Surface } from '../types.js';
const PI = Math.PI;

export const area = (s: Surface): number =>
  s.shape === 'disk' ? PI * s.r * s.r : s.shape === 'ring' ? PI * (s.r * s.r - s.rin * s.rin) : s.shape === 'rect' ? s.w * s.h : 0;
/* a point of the surface, from two uniform numbers */
export function samplePoint(s: Surface, u: number, v: number): [number, number] {
  if (s.shape === 'point') return [0, 0];
  if (s.shape === 'rect') return [(u - 0.5) * s.w, (v - 0.5) * s.h];
  const a = 2 * PI * v;
  const r =
    s.shape === 'gauss'
      ? s.r * Math.sqrt(-Math.log(1 - u * (1 - 1e-12)) / 2)
      : Math.sqrt((s.shape === 'ring' ? s.rin * s.rin : 0) * (1 - u) + s.r * s.r * u);
  return [r * Math.cos(a), r * Math.sin(a)];
}
export function density(s: Surface, x: number, y: number): number {
  // probability per m^2 of emission at (x, y)
  const q = x * x + y * y;
  if (s.shape === 'gauss') return (2 / (PI * s.r * s.r)) * Math.exp((-2 * q) / (s.r * s.r)); // r = 1/e^2 radius
  if (s.shape === 'rect') return Math.abs(x) <= s.w / 2 && Math.abs(y) <= s.h / 2 ? 1 / area(s) : 0;
  return q <= s.r * s.r && (s.shape !== 'ring' || q >= s.rin * s.rin) ? 1 / area(s) : 0;
}
/* the article uses two disks */
export const twoDisks = (c: { source: Surface; det: Surface }): boolean => c.source.shape === 'disk' && c.det.shape === 'disk';
