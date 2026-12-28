/* From a transmittance back to an optical depth. */

/* Largest tau with (model/vacuum) = T on a decreasing table; null outside it */
export function invert(taus: number[], y: number[], T: number): number | null {
  if (!(T > 0) || T > y[0] * (1 + 1e-9)) return null;
  for (let i = 1; i < y.length; i++)
    if (y[i] <= T) {
      const a = Math.log(y[i - 1]),
        b = Math.log(y[i]);
      return taus[i - 1] + ((a - Math.log(T)) / (a - b)) * (taus[i] - taus[i - 1]);
    }
  return null;
}
export const decreasing = (y: number[]): boolean => y.every((v, i) => !i || v < y[i - 1]);
