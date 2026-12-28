/* Writes a Python program that repeats the calculation of the current setup. */
import type { PointReply, Setup, Surface } from '../types.js';

/** P: source power in watts. */
export interface CodeInput {
  c: Setup;
  m: PointReply;
  P: number;
}
/** full: the whole program. bl and ss: its two functions, step by step. */
export interface Program {
  full: string;
  bl: string[];
  ss: string[];
}
const D = 180 / Math.PI;
export const n = (v: number): string => String(+v.toPrecision(10));

export function program(o: CodeInput): Program & { coll: boolean } {
  const { c, m, P } = o,
    s = c.source,
    d = c.det,
    coll = s.emission === 'collimated',
    lamb = s.emission === 'lambert',
    ph = m.phase;
  const shape = (q: Surface, name: string, who: string) =>
    q.shape === 'rect'
      ? `def ${name}(n):                 # uniform on the ${who} rectangle\n    return ${n(q.w)} * (rng.random(n) - 0.5), ${n(q.h)} * (rng.random(n) - 0.5)`
      : q.shape === 'point'
        ? `def ${name}(n):                 # point source\n    return np.zeros(n), np.zeros(n)`
        : `def ${name}(n):                 # ${q.shape === 'gauss' ? 'Gaussian spot, radius at 1/e2' : 'uniform on the ' + who + ' ' + q.shape}\n    r = ${q.shape === 'gauss' ? n(q.r) + ' * np.sqrt(-np.log(1 - rng.random(n)) / 2)' : q.shape === 'ring' ? `np.sqrt(${n(q.rin)}**2 + (${n(q.r)}**2 - ${n(q.rin)}**2) * rng.random(n))` : n(q.r) + ' * np.sqrt(rng.random(n))'}\n    a = 2 * np.pi * rng.random(n)\n    return r * np.cos(a), r * np.sin(a)`;
  const areaTxt = (q: Surface) =>
    q.shape === 'rect' ? `${n(q.w)} * ${n(q.h)}` : q.shape === 'ring' ? `np.pi * (${n(q.r)}**2 - ${n(q.rin)}**2)` : `np.pi * ${n(q.r)}**2`;
  const rho =
    s.shape === 'gauss'
      ? `2 / (np.pi * ${n(s.r)}**2) * np.exp(-2 * (x**2 + y**2) / ${n(s.r)}**2)`
      : s.shape === 'rect'
        ? `((abs(x) <= ${n(s.w / 2)}) & (abs(y) <= ${n(s.h / 2)})) / (${areaTxt(s)})`
        : s.shape === 'ring'
          ? `((x**2 + y**2 <= ${n(s.r)}**2) & (x**2 + y**2 >= ${n(s.rin)}**2)) / (${areaTxt(s)})`
          : `(x**2 + y**2 <= ${n(s.r)}**2) / (${areaTxt(s)})`;
  const size = (q: Surface) => (q.shape === 'rect' ? Math.sqrt(q.w * q.h) : q.r);
  const hg = (g: number) =>
    `(1 - ${n(g)}**2) / (1 + ${n(g)}**2 - 2 * ${n(g)} * mu)**1.5`
      .replace(/--/g, '+')
      .replace(/(\W)-([\d.]+)\*\*2/g, '$1(-$2)**2')
      .replace(/\* -([\d.]+) \*/g, '* (-$1) *');
  let phase: string;
  if (ph.type === 'table') {
    const L = ph.log,
      k = (L.length - 1) / 500,
      T = Array.from({ length: 501 }, (_, i) => {
        const a = i * k,
          b = Math.min(L.length - 2, a | 0);
        return (L[b] + (a - b) * (L[b + 1] - L[b])).toFixed(3);
      });
    phase = `# ln(Phi) from Mie theory, averaged over sizes, at angles pi * (i / 500)**2\nLOG_PHI = np.array([${T.join(',').replace(/((?:[^,]*,){18})/g, '$1\n    ')}])\ndef phase(mu):\n    t = np.sqrt(np.arccos(np.clip(mu, -1, 1)) / np.pi) * 500\n    return np.exp(np.interp(t, np.arange(501), LOG_PHI))`;
  } else
    phase =
      `def phase(mu):                      # mean over the sphere = 1\n    return ` +
      (ph.type === 'iso'
        ? 'np.ones_like(mu)'
        : ph.type === 'rayleigh'
          ? '0.75 * (1 + mu**2)'
          : ph.type === 'hg'
            ? hg(ph.g)
            : `(${n(ph.a)} * ${hg(ph.g1)}\n            + ${n(+(1 - ph.a).toPrecision(10))} * ${hg(ph.g2)})`);

  const setup = `P = ${n(P)}                  # source power, W
L, z1, z2 = ${n(c.L)}, ${n(c.z1)}, ${n(c.z2)}       # detector plane, start and end of the medium, m
beta = ${n(m.md.beta)}               # extinction coefficient, 1/m
omega = ${n(m.md.omega)}              # single-scattering albedo
area_d = ${areaTxt(d)}   # detector area, m2
cos_fov = ${d.fov >= Math.PI / 2 ? '0.0' : `np.cos(np.radians(${n(d.fov * D)}))`}`;
  const det = shape({ ...d }, 'detector_points', 'detector')
    .replace(/return (.*), (.*)$/, (_, a, b) => `return ${a}${d.x ? ` + ${n(d.x)}` : ''}, ${b}${d.y ? ` + ${n(d.y)}` : ''}`)
    .replace(/\+ -/g, '- ');
  const dirs = coll
    ? `def source_directions(n):           # parallel rays: cosine and slopes\n    return np.ones(n), np.zeros(n), np.zeros(n)\n\ndef rho(x, y):                      # emitted power per m2, for P = 1\n    return ${rho}`
    : `def source_directions(n):           # cosine and slopes of emitted rays\n    c = ${lamb ? 'np.sqrt(1 - rng.random(n))' : `1 - rng.random(n) * ONE_MINUS`}\n    t, a = np.sqrt(1 - c**2) / c, 2 * np.pi * rng.random(n)\n    return c, t * np.cos(a), t * np.sin(a)\n\ndef emission(cos):                  # emitted power per steradian, for P = 1\n    return ${lamb ? 'cos / np.pi' : '(cos >= 1 - ONE_MINUS) / (2 * np.pi * ONE_MINUS)'}`;
  const one = !coll && !lamb ? `ONE_MINUS = 2 * np.sin(np.radians(${n(s.theta0 * D)}) / 2)**2   # 1 - cos(divergence)\n\n` : '';
  const depth = `def depths(n):                      # depth of the event and its probability density
    a = ${n(0.1 * size(d))}
    lo, hi = L - z2 + a, L - z1 + a
    near = L + a - lo * (hi / lo)**rng.random(n)
    z = np.where(rng.random(n) < 0.3, z1 + (z2 - z1) * rng.random(n), near)
    return z, 0.3 / (z2 - z1) + 0.7 / ((L - z + a) * np.log(hi / lo))`;
  const bl = coll
    ? [
        `# 1. A point on the detector\nxd, yd = detector_points(n)`,
        `# 2. Parallel rays: power per m2 arriving there without a medium\ng = rho(xd, yd)`,
        `# 3. Extinction over the thickness of the medium\ng = g * np.exp(-beta * (z2 - z1))`,
        `# 4. Average over the detector\nreturn P * area_d * g.mean()`,
      ]
    : [
        `# 1. A point on the source and a point on the detector\nxs, ys = source_points(n)\nxd, yd = detector_points(n)`,
        `# 2. The straight line between them\nd = np.sqrt((xd - xs)**2 + (yd - ys)**2 + L**2)\ncos = L / d`,
        `# 3. Power per m2 arriving there without a medium\ng = emission(cos) * cos / d**2`,
        `# 4. Extinction along the path inside the medium\ng = g * np.exp(-beta * (z2 - z1) / cos)`,
        `# 5. Only rays inside the field of view count\ng = g * (cos >= cos_fov)`,
        `# 6. Average over the detector\nreturn P * area_d * g.mean()`,
      ];
  const ss = [
    `# 1. A ray leaves the source\nxs, ys = source_points(n)\nc, tx, ty = source_directions(n)`,
    `# 2. Choose the depth where it is scattered\nz, p = depths(n)\nx, y = xs + tx * z, ys + ty * z`,
    `# 3. It survives to that point, then is scattered there\nw = np.exp(-beta * (z - z1) / c)\nw = w * omega * beta / c / p`,
    `# 4. Aim at a point on the detector\nxd, yd = detector_points(n)\ndx, dy, dz = xd - x, yd - y, L - z\nd = np.sqrt(dx**2 + dy**2 + dz**2)\ncd = dz / d`,
    `# 5. Share of the scattered light that goes there\nmu = (dx * tx + dy * ty + dz) * c / d\nw = w * phase(mu) / (4 * np.pi)\nw = w * area_d * cd / d**2`,
    `# 6. It survives to the detector, inside the field of view\nw = w * np.exp(-beta * (z2 - z) / cd)\nw = w * (cd >= cos_fov)`,
    `# 7. Average over all rays\nreturn P * w.mean()`,
  ];
  const fn = (name: string, a: string[]) => `def ${name}(n, beta):\n    ` + a.join('\n').replace(/\n/g, '\n    ');
  const full = `"""Flux on a detector: Beer-Lambert and single scattering.
Setup from the RTE Workbench. SI units throughout."""
import numpy as np

rng = np.random.default_rng(1)

${setup}

${one}${shape(s, 'source_points', 'source')}

${dirs}

${det}

${phase}

${depth}

${fn('beer_lambert', bl)}

${fn('single_scattering', ss)}

def repeat(f, beta, batches=40, n=200_000):
    r = np.array([f(n, beta) for _ in range(batches)])
    return r.mean(), 1.96 * r.std(ddof=1) / np.sqrt(batches)

clear, _ = repeat(beer_lambert, 0.0)
F0, e0 = repeat(beer_lambert, beta)
F1, e1 = repeat(single_scattering, beta)
print(f"Without medium     {clear:.4e} W")
print(f"Beer-Lambert       {F0:.4e} W  +/- {e0:.1e} (95%)")
print(f"Scattered once     {F1:.4e} W  +/- {e1:.1e} (95%)")
print(f"Total              {F0 + F1:.4e} W")
if clear > 0:
    print(f"Transmittance      {F0 / clear:.4f} direct, {(F0 + F1) / clear:.4f} in total")
`;
  return { full: full.replace(/(\S) {3,}#/g, '$1  #'), bl, ss, coll };
}
