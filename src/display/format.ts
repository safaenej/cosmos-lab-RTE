/* Numbers and text as they are written on the page. */
export const D2R = Math.PI / 180;
/* text → safe HTML */
export const esc = (s: unknown): string =>
  String(s).replace(
    /[&<>"']/g,
    c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c],
  );
/* number typed by the user: 0,5 or 2 × 10^-3 are accepted */
export const num = (v: unknown): number => {
  const s = String(v)
    .trim()
    .replace(',', '.')
    .replace(/\s*[×x]\s*10\^?/, 'e');
  return s === '' ? NaN : Number(s);
};
/* n significant figures */
export const sig = (v: number, n = 3): string => {
  if (!isFinite(v)) return '–';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) {
    const [m, e] = v.toExponential(n - 1).split('e');
    return m + ' × 10' + String(+e).replace(/./g, c => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]));
  }
  return String(+v.toPrecision(n));
};
export const watts = (v: number): string => {
  if (!isFinite(v)) return '–';
  if (v === 0) return '0 W';
  for (const [u, k] of [
    ['W', 1],
    ['mW', 1e-3],
    ['µW', 1e-6],
    ['nW', 1e-9],
    ['pW', 1e-12],
  ] as const)
    if (v >= k * 0.9995) return +(v / k).toPrecision(3) + ' ' + u;
  return sig(v) + ' W';
};
export const pct = (v: number): string =>
  !isFinite(v) ? '–' : v < 0.0005 ? '< 0.1%' : (100 * v).toPrecision(v < 0.1 ? 2 : 3).replace(/\.0$/, '') + '%';
