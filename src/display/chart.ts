/* Curves, polar plot and table, drawn as SVG. */
import { $ } from './dom.js';
import { D2R, esc, sig } from './format.js';

/** x, y and the half-width of the 95% interval. */
export type Dot = [number, number, number?];
/** n: name, c: colour, p: points. */
export interface Line {
  n: string;
  c: string;
  p: Dot[];
}
type Scale = boolean | number | undefined;
/** One plot. mark: value of the current setup. zero: the vertical axis starts at 0. held: curves kept to compare. */
export interface View {
  x: string;
  y: string;
  lines: Line[];
  cap?: string;
  logx?: Scale;
  logy?: Scale;
  zero?: Scale;
  /** the vertical axis is fitted to the first line and its interval */
  tight?: Scale;
  mark?: number;
  polar?: boolean;
  held?: Line[];
}

export const keyOf = (el: HTMLElement, v: View): void => {
  el.innerHTML =
    (v.lines.length > 1 ? v.lines.map(l => `<span><i style="background:${l.c}"></i>${esc(l.n)}</span>`).join('') : '') +
    (v.held ? '<span><i class="dash"></i>Held curves</span>' : '');
};
export const tableHTML = (v: View): string => {
  const unit = v.y.includes('(mW)') ? ' (mW)' : '',
    head = v.lines.map(l => `<th>${esc(l.n + unit)}</th>`),
    rows = v.lines[0].p.map((q, j) => `<tr><td>${sig(q[0], 4)}</td>${v.lines.map(l => `<td>${sig(l.p[j][1], 4)}</td>`).join('')}</tr>`);
  return `<div class="scroll"><table><tr><th>${esc(v.x)}</th>${head.join('')}</tr>${rows.join('')}</table></div>`;
};

function ticks(a: number, b: number, log: Scale, n: number): number[] {
  if (log) {
    const lo = Math.ceil(Math.log10(a) - 1e-9),
      hi = Math.floor(Math.log10(b) + 1e-9),
      t: number[] = [];
    if (hi - lo < 1) {
      for (let e = lo - 1; e <= hi + 1; e++)
        for (const m of [1, 2, 5]) {
          const v = m * 10 ** e;
          if (v >= a * 0.999 && v <= b * 1.001) t.push(v);
        }
      return t;
    }
    const st = Math.ceil((hi - lo + 1) / n);
    for (let e = lo; e <= hi; e += st) t.push(10 ** e);
    return t;
  }
  const r = (b - a) / n,
    p = 10 ** Math.floor(Math.log10(r)),
    s = p * ([1, 2, 5, 10].find(m => m * p >= r) ?? 10),
    t: number[] = [];
  for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) t.push(Math.abs(v) < s * 1e-6 ? 0 : v);
  return t;
}
const tickText = (v: number): string => {
  const a = Math.abs(v);
  return v === 0 ? '0' : a >= 1e4 || a < 1e-3 ? sig(v, 2).replace(/^1\.0 × /, '') : String(+v.toPrecision(4));
};
export function chart(box: HTMLElement, v: View): void {
  box.innerHTML = '<svg></svg>';
  const sv = box.firstChild as SVGSVGElement,
    w = sv.clientWidth || 520,
    h = sv.clientHeight || 330;
  sv.setAttribute('viewBox', `0 0 ${w} ${h}`);
  sv.setAttribute('role', 'img');
  sv.setAttribute('aria-label', `${v.y} against ${v.x}`);
  if (v.polar) return polar(sv, v, w, h);
  const l = 86,
    r = 16,
    t = 38,
    b = 52,
    all = [...v.lines, ...(v.held || [])],
    pos = (q: Line[]) => q.flatMap(s => s.p.map(a => a[1])).filter(y => isFinite(y) && (!v.logy || y > 0));
  const ys = pos(all),
    xs = all.flatMap(s => s.p.map(a => a[0])).filter(x => isFinite(x) && (!v.logx || x > 0));
  if (!ys.length) {
    sv.innerHTML = `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" fill="#bac5cb" font-size="17">Nothing to plot for this setup</text>`;
    return;
  }
  let y0 = Math.min(...ys),
    y1 = Math.max(...ys),
    x0 = Math.min(...xs),
    x1 = Math.max(...xs);
  if (v.logy) {
    y0 = Math.max(y0, y1 * 1e-10) * 0.8;
    y1 *= 1.4;
    if (y1 / y0 < 12) y0 = y1 / 12;
  } else {
    if (y0 >= 0 || v.zero) y0 = Math.min(0, y0);
    y1 += (y1 - y0) * 0.06 || 1;
  }
  if (v.tight) {
    const p = v.lines[0].p;
    y0 = Math.max(0, Math.min(...p.map(q => q[1] - (q[2] ?? 0))));
    y1 = Math.max(...p.map(q => q[1] + (q[2] ?? 0)));
  }
  if (x1 === x0) x1 = x0 + 1;
  const sx = v.logx
      ? (x: number) => l + ((w - l - r) * Math.log(x / x0)) / Math.log(x1 / x0)
      : (x: number) => l + ((w - l - r) * (x - x0)) / (x1 - x0),
    sy = v.logy
      ? (y: number) => h - b - ((h - t - b) * Math.log(Math.max(y, 1e-300) / y0)) / Math.log(y1 / y0)
      : (y: number) => h - b - ((h - t - b) * (y - y0)) / (y1 - y0),
    cy = (y: number) => Math.min(h - b + 1, Math.max(t - 4, sy(y)));
  const path = (p: Dot[]) => {
    let s = '',
      on = false;
    for (const q of p) {
      const ok = isFinite(q[1]) && (!v.logy || q[1] > 0) && (!v.logx || q[0] > 0) && sy(q[1]) <= h - b + 1;
      if (ok) {
        s += (on ? 'L' : 'M') + sx(q[0]).toFixed(1) + ' ' + cy(q[1]).toFixed(1);
      }
      on = ok;
    }
    return s;
  };
  let o = `<g font-family="Barlow,Arial,sans-serif" font-size="15.5" fill="#bac5cb">`;
  for (const y of ticks(y0, y1, v.logy, 6))
    o += `<line x1="${l}" x2="${w - r}" y1="${sy(y)}" y2="${sy(y)}" stroke="#3a434a"/><text x="${l - 8}" y="${sy(y) + 4.5}" text-anchor="end">${tickText(y)}</text>`;
  for (const x of ticks(x0, x1, v.logx, w < 420 ? 4 : 7))
    o += `<line x1="${sx(x)}" x2="${sx(x)}" y1="${h - b}" y2="${h - b + 5}" stroke="#7a8992"/><text x="${sx(x)}" y="${h - b + 21}" text-anchor="middle">${tickText(x)}</text>`;
  o += `<line x1="${l}" x2="${w - r}" y1="${h - b}" y2="${h - b}" stroke="#7a8992"/><text x="${(l + w - r) / 2}" y="${h - 8}" text-anchor="middle">${esc(v.x)}</text><text x="12" y="20">${esc(v.y)}</text></g>`;
  if (v.mark !== undefined && isFinite(v.mark) && v.mark >= x0 && v.mark <= x1 && (!v.logx || v.mark > 0)) {
    const m = sx(v.mark);
    o += `<line x1="${m}" x2="${m}" y1="${t}" y2="${h - b}" stroke="#d9e2e7" stroke-dasharray="3 4" opacity=".6"/><text x="${m > w - 125 ? m - 6 : m + 6}" y="${t + 11}" text-anchor="${m > w - 125 ? 'end' : 'start'}" font-family="Barlow,Arial,sans-serif" font-size="15" fill="#d9e2e7">current setup</text>`;
  }
  for (const s of v.held || []) o += `<path d="${path(s.p)}" fill="none" stroke="#9aa6ad" stroke-width="1.6" stroke-dasharray="5 4"/>`;
  for (const s of v.lines) {
    const e = s.p.filter((q): q is [number, number, number] => q[2] !== undefined && q[2] > 0 && (!v.logy || q[1] > q[2]));
    if (e.length > 2)
      o += `<path d="M${e.map(q => sx(q[0]).toFixed(1) + ' ' + cy(q[1] + q[2]).toFixed(1)).join('L')}L${e
        .slice()
        .reverse()
        .map(q => sx(q[0]).toFixed(1) + ' ' + cy(q[1] - q[2]).toFixed(1))
        .join('L')}Z" fill="${s.c}" opacity=".22"/>`;
    o += `<path d="${path(s.p)}" fill="none" stroke="${s.c}" stroke-width="2" stroke-linejoin="round"/>`;
  }
  sv.innerHTML = o + `<g class="h"></g>`;
  const hv = sv.lastChild as SVGGElement,
    tip = $('tip'),
    pts = v.lines[0].p;
  const move = (e: PointerEvent) => {
    const q = sv.getBoundingClientRect(),
      mx = ((e.clientX - q.left) * w) / q.width;
    let j = 0,
      d = 1e9;
    pts.forEach((a, k) => {
      const u = Math.abs(sx(a[0]) - mx);
      if (u < d) {
        d = u;
        j = k;
      }
    });
    const X = sx(pts[j][0]);
    hv.innerHTML =
      `<line x1="${X}" x2="${X}" y1="${t}" y2="${h - b}" stroke="#fff" opacity=".5"/>` +
      v.lines
        .filter(s => s.p[j] && isFinite(s.p[j][1]) && (!v.logy || s.p[j][1] > 0))
        .map(s => `<circle cx="${X}" cy="${cy(s.p[j][1])}" r="4.5" fill="${s.c}" stroke="#22272b" stroke-width="2"/>`)
        .join('');
    tip.innerHTML =
      `<b>${esc(v.x.replace(/ \(.*/, ''))} ${sig(pts[j][0], 4)}</b>` +
      v.lines.map(s => `<br>${esc(s.n)}: ${s.p[j] ? sig(s.p[j][1], 4) : '–'}`).join('');
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = Math.min(innerWidth - tw - 8, Math.max(8, e.clientX + (e.clientX > innerWidth / 2 ? -tw - 16 : 16))) + 'px';
    tip.style.top = Math.max(8, e.clientY - 20 - tip.offsetHeight / 2) + 'px';
  };
  sv.addEventListener('pointermove', move);
  sv.addEventListener('pointerdown', move);
  sv.addEventListener('pointerleave', () => {
    hv.innerHTML = '';
    tip.hidden = true;
  });
}
function polar(sv: SVGSVGElement, v: View, w: number, h: number): void {
  const p = v.lines[0].p,
    cx = w * 0.42,
    cy = h / 2,
    R = Math.min(h / 2 - 22, w * 0.4),
    mx = Math.max(...p.map(q => q[1])),
    mn = Math.max(Math.min(...p.map(q => q[1])), mx * 1e-7),
    a = Math.floor(Math.log10(mn) - 0.2),
    b = Math.ceil(Math.log10(mx)),
    rr = (y: number) => R * Math.max(0, (Math.log10(Math.max(y, 1e-300)) - a) / (b - a));
  let o = '<g font-family="Barlow,Arial,sans-serif" font-size="15" fill="#bac5cb">';
  for (let e = a + 1; e <= b; e++)
    o +=
      `<circle cx="${cx}" cy="${cy}" r="${rr(10 ** e)}" fill="none" stroke="#434d54"/>` +
      ((e - b) % Math.ceil((b - a) / 5) === 0 ? `<text x="${cx + 4}" y="${cy - rr(10 ** e) - 3}">${tickText(10 ** e)}</text>` : '');
  for (let d = 0; d < 360; d += 30) {
    const t = d * D2R;
    o += `<line x1="${cx}" y1="${cy}" x2="${cx + R * Math.cos(t)}" y2="${cy - R * Math.sin(t)}" stroke="#363f45"/>`;
    if (d <= 180 && d % 60 === 0)
      o += `<text x="${cx + (R + 16) * Math.cos(t)}" y="${cy - (R + 12) * Math.sin(t) + 4}" text-anchor="middle">${d}°</text>`;
  }
  const c = (s: 1 | -1) =>
    p.map(q => {
      const t = q[0] * D2R,
        k = rr(q[1]);
      return (cx + k * Math.cos(t)).toFixed(1) + ' ' + (cy - s * k * Math.sin(t)).toFixed(1);
    });
  o += `</g><path d="M${c(1).join('L')}L${c(-1).reverse().join('L')}Z" fill="var(--gen)" fill-opacity=".16" stroke="var(--gen)" stroke-width="2" stroke-linejoin="round"/><path d="M8 ${cy}H${Math.max(24, cx - R - 34)}" stroke="var(--beam)" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="4" fill="#fff"/>`;
  sv.innerHTML = o;
}
