import { twoDisks } from '../physics/surfaces.js';
import { phaseFn } from '../physics/phase.js';
import { $, button, input } from './dom.js';
import { sig } from './format.js';
const D = 180 / Math.PI, i = (s) => `<mi>${s}</mi>`, n = (s) => `<mn>${s}</mn>`, o = (s) => `<mo>${s}</mo>`, row = (s) => `<mrow>${s}</mrow>`, sub = (a, b) => `<msub>${row(a)}${row(b)}</msub>`, sup = (a, b) => `<msup>${row(a)}${row(b)}</msup>`, fr = (a, b) => `<mfrac>${row(a)}${row(b)}</mfrac>`, fn = (s) => `<mi>${s}</mi><mo>&#8289;</mo>`, par = (s) => `<mo stretchy="false">(</mo>${s}<mo stretchy="false">)</mo>`, M = (s) => `<math display="block">${s}</math>`, sp = '<mspace width=".25em"/>';
const intg = (a, b) => b
    ? `<msubsup><mo>∫</mo>${row(a)}${row(b)}</msubsup><mspace width=".22em"/>`
    : `<msub><mo>∫</mo>${row(a)}</msub><mspace width=".22em"/>`, mu0 = sub(i('μ'), n(0)), sigS = sub(i('σ'), i('s')), bo = (s) => `<mi>${{ r: '𝐫', u: '𝐮' }[s]}</mi>`, pr = (a, b) => `<msubsup>${i(a)}${i(b)}<mo>′</mo></msubsup>`;
const vt = i('ϑ'), vmin = sub(vt, i('min')), rh = `<mover accent="true">${bo('r')}<mo>^</mo></mover>`, ru = rh + o('·') + bo('u'), root_ = `<msqrt>${n(1)}${o('−')}${sup(par(ru), n(2))}</msqrt>`, rL = sub(i('r'), i('L')), rS = sub(i('r'), i('S')), rz = sub(i('r'), i('z')), Px = sub(i('P'), i('x')), Py = sub(i('P'), i('y')), sq = (x) => `<msubsup>${x}</msubsup>`, rL2 = sq(i('r') + i('L') + n(2)), Px2 = sq(i('P') + i('x') + n(2)), Py2 = sq(i('P') + i('y') + n(2)), dd = (x) => i('d') + x, FOV = i('FOV'), pi2 = n(2) + i('π'), ex = (s) => sup(i('e'), row(o('−') + i('β') + s));
const Adisk = fr(n(1), i('π') + rL2), CONE = fr(n(1), n(2) + i('π') + par(n(1) + o('−') + mu0)), I1 = `<msubsup>${i('I')}${n(1)}${i('cone')}</msubsup>`, FBL = sub(i('F'), i('BL')), FSS = sub(i('F'), i('SS'));
/* references: only those that the article gives at the same equation */
const ORDERS = ['bl', 'ss'];
const REF = {
    nej: 'Nejjari et al., 2026',
    mod: 'Modest and Mazumder, 2021',
    hg: 'Henyey and Greenstein, 1941',
    bd: 'Ben-Daoued et al., 2023',
    ram: 'Ramirez-Cabrera et al., 2021',
    gei: 'Geiger et al., 2022',
};
const cite = (...q) => '<p class="src">' +
    q.map(([k, e]) => `<a class="cite" href="#ref-${k}" data-ref="${k}">${REF[k]}</a>${e ? ', ' + e : ''}`).join('; ') +
    '</p>';
const ORD = {
    bl: {
        name: 'Beer–Lambert',
        intro: 'Order 0: light that is not scattered. Flux for a source of 1 W.',
        eq: [
            [
                FBL,
                [
                    [1, Adisk + CONE],
                    [3, intg(i('θ') + o('=') + n(0), FOV) + intg(i('φ') + o('=') + n(0), pi2)],
                    [2, intg(n(0), rS) + intg(n(0), pi2)],
                    [6, ex(rz + o('/') + fn('cos') + i('θ'))],
                    [4, i('H') + par(rL2 + o('−') + Px2 + o('−') + Py2)],
                    [5, i('H') + par(fn('cos') + i('θ') + o('−') + mu0)],
                    [2, pr('r', 'S')],
                    [3, sp + fn('sin') + i('θ')],
                    [2, sp + dd(pr('r', 'S')) + sp + dd(pr('θ', 'S'))],
                    [3, sp + dd(i('θ')) + sp + dd(i('φ'))],
                ],
                cite(['nej', 'Eq. 27'], ['bd', 'Beer–Lambert law']),
            ],
        ],
        steps: [
            [
                'The source',
                'One watt is spread evenly over the source disk, of area πr<sub>L</sub>², and over the directions of its cone, 2π(1 − μ₀) steradians.',
                mu0 + o('=') + fn('cos') + sub(i('θ'), n(0)),
            ],
            [
                'A point of the detector',
                'S is a point of the detector disk. Its distance from the centre is r′<sub>S</sub> and its angle on the disk is θ′<sub>S</sub>. The two integrals cover the whole disk.',
                n(0) + o('≤') + pr('r', 'S') + o('≤') + rS,
            ],
            [
                'A direction',
                'Light reaches S with an angle θ from the axis and an angle φ around it. The integrals cover the whole field of view. The tilt of the source and the tilt of the detector cancel, so no cos θ remains.',
                dd(i('Ω')) + o('=') + fn('sin') + i('θ') + sp + dd(i('θ')) + sp + dd(i('φ')),
            ],
            [
                'Back to the source',
                'Follow the ray back to the source plane. It arrives at the point P. The first H equals 1 if P is on the source disk, and 0 otherwise.',
                `<mtable columnalign="left"><mtr><mtd>${Px + o('=') + i('ρ') + fn('cos') + sub(i('Φ'), i('l')) + o('+') + pr('r', 'S') + fn('cos') + pr('θ', 'S') + o('−') + rz + fn('tan') + i('θ') + fn('cos') + i('φ')}</mtd></mtr><mtr><mtd>${Py + o('=') + i('ρ') + fn('sin') + sub(i('Φ'), i('l')) + o('+') + pr('r', 'S') + fn('sin') + pr('θ', 'S') + o('−') + rz + fn('tan') + i('θ') + fn('sin') + i('φ')}</mtd></mtr></mtable>`,
                cite(['nej', 'Eq. 28']),
            ],
            [
                'The emission cone',
                'The source sends light only inside its cone. The second H equals 1 if θ is smaller than θ₀, and 0 otherwise.',
                fn('cos') + i('θ') + o('≥') + mu0,
            ],
            [
                'Extinction',
                'The ray crosses the medium over the length r<sub>z</sub> / cos θ. Particles absorb or deflect part of the light on the way. What remains follows Beer–Lambert.',
                i('β') + o('=') + i('κ') + o('+') + sigS,
                cite(['nej', 'section 2.1']),
            ],
            [
                'Add everything',
                'The four integrals add the light of every direction, at every point of the detector. The result is the flux, in watts.',
                '',
            ],
        ],
    },
    ss: {
        name: 'Single scattering',
        intro: 'Order 1: light deflected once, at a point M. Flux for a source of 1 W.',
        eq: [
            [
                FSS,
                [
                    [1, Adisk],
                    [2, intg(i('θ') + o('=') + n(0), FOV) + intg(i('φ') + o('=') + n(0), pi2)],
                    [3, intg(n(0), rL) + intg(n(0), pi2) + intg(n(0), rS) + intg(n(0), pi2)],
                    [[4, 5, 6, 7], I1 + par(bo('r') + o(',') + bo('u'))],
                    [3, sp + pr('r', 'L') + pr('r', 'S')],
                    [2, sp + fn('sin') + i('θ') + fn('cos') + i('θ')],
                    [3, sp + dd(pr('r', 'S')) + dd(pr('r', 'L')) + dd(pr('θ', 'L')) + dd(pr('θ', 'S'))],
                    [2, sp + dd(i('θ')) + dd(i('φ'))],
                ],
                cite(['nej', 'Eq. 29']),
            ],
            [
                I1 + par(bo('r') + o(',') + bo('u')),
                [
                    [1, CONE],
                    [6, sigS],
                    [4, fr(n(1), i('r') + root_)],
                    [7, ex(bo('r') + o('·') + bo('u'))],
                    [4, intg(vmin, i('π'))],
                    [6, i('ϕ') + par(fn('cos') + vt)],
                    [7, sp + ex(i('r') + root_ + fn('tan') + fr(vt, n(2)))],
                    [5, sp + i('H') + par(sub(i('μ'), i('c')) + o('−') + mu0)],
                    [4, sp + dd(vt)],
                ],
                cite(['gei'], ['nej', 'Eq. 25']),
            ],
        ],
        steps: [
            [
                'The source',
                'One watt is spread evenly over the source disk, of area πr<sub>L</sub>², and over the directions of its cone, 2π(1 − μ₀) steradians.',
                mu0 + o('=') + fn('cos') + sub(i('θ'), n(0)),
            ],
            [
                'Where the detector looks',
                'Take a direction <b>u</b> inside the field of view. Its angle from the axis is θ, and φ is its angle around the axis. Light arriving this way was deflected somewhere along this line.',
                n(0) + o('≤') + i('θ') + o('≤') + FOV,
            ],
            [
                'Two points',
                'Take a point L of the source disk and a point S of the detector disk. The vector <b>r</b> goes from L to S. Its angle with <b>u</b> is the smallest deflection possible, ϑ<sub>min</sub>.',
                i('r') +
                    o('=') +
                    o('‖') +
                    bo('r') +
                    o('‖') +
                    o(',') +
                    sp +
                    sp +
                    rh +
                    o('=') +
                    fr(bo('r'), i('r')) +
                    o(',') +
                    sp +
                    sp +
                    fn('cos') +
                    vmin +
                    o('=') +
                    ru,
            ],
            [
                'The deflection angle',
                'The angle ϑ fixes the point M. Using ϑ instead of the distance s from M to S removes the factor 1 / d², where d is the distance from L to M. Move the slider to see M travel.',
                fr(i('d') + i('s'), sup(i('d'), n(2))) + o('=') + fr(dd(vt), i('r') + root_),
            ],
            [
                'The emission cone',
                'M receives light only if it lies inside the emission cone. μ<sub>c</sub> is the cosine of the angle between the axis and the line from L to M. H equals 1 if M is inside, and 0 otherwise.',
                sub(i('μ'), i('c')) +
                    o('=') +
                    fr(par(fr(rz, i('r')) + o('−') + par(ru) + fn('cos') + i('θ')) +
                        fn('sin') +
                        vt +
                        o('+') +
                        fn('cos') +
                        i('θ') +
                        root_ +
                        fn('cos') +
                        vt, root_),
                cite(['nej', 'Eq. 26']),
            ],
            [
                'Scattering',
                'σ<sub>s</sub> gives how much light is scattered per metre. The phase function ϕ gives the share that leaves at the angle ϑ, per steradian.',
                sigS + o('=') + i('ω') + i('β'),
                cite(['nej', 'section 2.3.1']),
            ],
            [
                'Extinction on both segments',
                'The light travels from L to M, then from M to S. The total length is ℓ, split here into two exponentials.',
                i('ℓ') + o('=') + bo('r') + o('·') + bo('u') + o('+') + i('r') + root_ + fn('tan') + fr(vt, n(2)),
            ],
            [
                'Add everything',
                'The integrals add every direction, every pair of points and every deflection angle. The result is the flux, in watts.',
                '',
            ],
        ],
    },
};
const formula = (q, k) => q.eq
    .map(([lhs, parts, src]) => `<div>${M(row(lhs) +
    o('=') +
    parts
        .map(p => {
        const a = [p[0]].flat();
        return `<mrow class="${a.includes(k) ? 'hi' : Math.min(...a) < k ? 'seen' : 'wait'}">${p[1]}</mrow>`;
    })
        .join(''))}${src}</div>`)
    .join('');
/* every symbol of both equations, with its value in the current setup */
function symbols(x) {
    const { c, m } = x, f = sig, D_ = 180 / Math.PI, mm = (v) => f(v * 1000, 4) + ' mm', size = (q) => q.shape === 'rect'
        ? `rectangle, ${f(q.w * 1000, 4)} × ${mm(q.h)}`
        : q.shape === 'ring'
            ? `ring, ${f(q.rin * 1000, 4)} to ${mm(q.r)}`
            : q.shape === 'gauss'
                ? `Gaussian spot, ${mm(q.r)} at 1/e²`
                : q.shape === 'point'
                    ? 'point'
                    : mm(q.r), R = [
        ['F<sub>BL</sub>, F<sub>SS</sub>', 'Flux on the detector: direct light, and light scattered once', ''],
        ['r<sub>L</sub>', 'Radius of the source disk', size(c.source)],
        ['r<sub>S</sub>', 'Radius of the detector disk', size(c.det)],
        ['r<sub>z</sub>', 'Distance between the two disks', f(c.L, 4) + ' m'],
        ['ρ, Φ<sub>l</sub>', 'Sideways shift of the detector: distance and angle', mm(Math.hypot(c.det.x, c.det.y))],
        [
            'θ₀, μ₀',
            'Half-angle of the emission cone, and its cosine',
            f(c.source.theta0 * D_, 4) + '°, ' + Math.cos(c.source.theta0).toFixed(6),
        ],
        ['FOV', 'Half-angle of the field of view', f(c.det.fov * D_, 4) + '°'],
        ['β', 'Extinction coefficient: absorption plus scattering', f(m.md.beta, 4) + ' m⁻¹'],
        ['κ', 'Absorption coefficient', f(m.md.beta * (1 - m.md.omega), 4) + ' m⁻¹'],
        ['σ<sub>s</sub>', 'Scattering coefficient', f(m.md.beta * m.md.omega, 4) + ' m⁻¹'],
        ['ϕ', 'Phase function, per steradian. Its integral over the sphere is 1', 'g = ' + f(m.md.g, 3)],
        ['r′<sub>L</sub>, θ′<sub>L</sub>', 'Position of a point on the source disk', 'integrated'],
        ['r′<sub>S</sub>, θ′<sub>S</sub>', 'Position of a point on the detector disk', 'integrated'],
        ['θ, φ', 'Direction of the light at the detector, from the axis and around it', 'integrated'],
        ['ϑ', 'Deflection angle at the point M', 'integrated'],
        ['P<sub>x</sub>, P<sub>y</sub>', 'Point where the ray leaves the source plane', ''],
        ['<b>r</b>, r, <b>r̂</b>', 'Vector from the source point to the detector point, its length and its direction', ''],
        ['<b>u</b>', 'Direction of the light at the detector', ''],
        ['μ<sub>c</sub>', 'Cosine of the angle at which light leaves the source toward M', ''],
        ['H(x)', 'Test: 1 if x is positive, 0 otherwise', ''],
    ];
    return ('<div class="scroll"><table class="sym"><tr><th>Symbol</th><th>Meaning</th><th>Your setup</th></tr>' +
        R.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('') +
        '</table></div>');
}
const PHASES = {
    hg: [
        i('ϕ') +
            par(fn('cos') + vt) +
            o('=') +
            fr(n(1) + o('−') + sup(i('g'), n(2)), n(4) + i('π') + sup(par(n(1) + o('+') + sup(i('g'), n(2)) + o('−') + n(2) + i('g') + fn('cos') + vt), n('3/2'))),
        'Henyey–Greenstein: one parameter g.',
        cite(['hg'], ['nej', 'Eq. 10']),
    ],
    dhg: [
        i('ϕ') +
            o('=') +
            i('α') +
            sub(i('ϕ'), i('HG')) +
            par(sub(i('g'), n(1))) +
            o('+') +
            par(n(1) + o('−') + i('α')) +
            sub(i('ϕ'), i('HG')) +
            par(sub(i('g'), n(2))),
        'Double Henyey–Greenstein: a forward lobe and a backward lobe.',
        cite(['nej', 'Eq. 11']),
    ],
    table: [
        i('ϕ') +
            par(fn('cos') + vt) +
            o('=') +
            fr('<mo>∑</mo>' + i('Q') + sup(i('r'), n(2)) + i('f') + sp + sub(i('ϕ'), i('Mie')), '<mo>∑</mo>' + i('Q') + sup(i('r'), n(2)) + i('f')),
        'Mie theory, averaged over the particle sizes.',
        cite(['nej', 'Eq. 8, written for size classes']),
    ],
};
let ord = 'ss', st = 0, nu = 42, O = null, timer = 0;
const f = (x) => 15.2 * Math.exp(-((x - 4.1) ** 2) / (2 * 1.2 ** 2)) + 18 * Math.exp(-((x - 7.5) ** 2) / (2 * 7.8 ** 2));
const gau = (A, m, s) => A + sup(i('e'), row(o('−') + fr(sup(par(i('x') + o('−') + m), n(2)), n(2) + o('·') + sup(s, n(2)))));
/* the shape of f(x) in use, as an equation */
const SHAPE = {
    gauss2: S => gau(n(S.A1), n(S.m1), n(S.s1)) + (+String(S.A2).replace(',', '.') ? o('+') + gau(n(S.A2), n(S.m2), n(S.s2)) : ''),
    lognormal: S => sup(i('e'), row(o('−') + fr(sup(fn('ln') + par(i('x') + o('/') + n(S.d)), n(2)), n(2) + sup(fn('ln') + n(S.gsd), n(2))))),
    gamma: S => sup(i('x'), n(S.ga)) + sup(i('e'), row(o('−') + n(S.gb) + sup(i('x'), n(S.gc)))),
    power: S => sup(i('x'), o('−') + n(S.pw)),
};
/* drawing plane: x along the axis, y upward; angles are enlarged */
const G = (() => {
    const S = [120, 178], Dt = [800, 232], th = 24 / D, r = Math.hypot(Dt[0] - S[0], Dt[1] - S[1]), u = [Math.cos(th), -Math.sin(th)], c = ((Dt[0] - S[0]) * u[0] + (Dt[1] - S[1]) * u[1]) / r;
    return { S, D: Dt, th, r, u, vm: Math.acos(c), t0: 27 / D, tf: 31 / D };
})();
const at = (v) => {
    const s = (G.r * Math.sin(v - G.vm)) / Math.sin(v), p = [G.D[0] - s * G.u[0], G.D[1] - s * G.u[1]], d = (G.r * Math.sin(G.vm)) / Math.sin(v);
    return { s, d, p, ang: Math.atan2(p[1] - G.S[1], p[0] - G.S[0]) };
};
function draw() {
    if (!O)
        return;
    const A = (p) => p[0].toFixed(1) + ' ' + (400 - p[1]).toFixed(1), S = G.S, E = G.D, ss = ord === 'ss', k = st + 1, a = at(nu / D), inside = Math.abs(a.ang) < G.t0, on = (q) => (q.includes(k) ? 1 : 0.32), B = 'var(--beam)', ink = '#eef2f4';
    const wedge = (p, ang, half, R) => {
        const q = (t) => [p[0] + R * Math.cos(t), p[1] + R * Math.sin(t)];
        return `M${A(p)}L${A(q(ang - half))}A${R} ${R} 0 0 0 ${A(q(ang + half))}Z`;
    };
    const arc = (p, a1, a2, R) => {
        const q = (t) => [p[0] + R * Math.cos(t), p[1] + R * Math.sin(t)];
        return `M${A(q(a1))}A${R} ${R} 0 0 ${a2 > a1 ? 0 : 1} ${A(q(a2))}`;
    };
    const T = (x, y, t, e = '') => `<text x="${x}" y="${400 - y}" ${e}>${t}</text>`, lab = `fill="${ink}"`;
    let h = `<rect x="120" y="20" width="680" height="350" fill="#30383d"/>`;
    h += `<path d="${wedge(S, 0, G.t0, 330)}" fill="${B}" opacity="${(ss ? [1, 5] : [1, 5]).includes(k) ? 0.22 : 0.06}"/><path d="${wedge(E, Math.PI, G.tf, 300)}" fill="#338ced" opacity="${(ss ? [2] : [3]).includes(k) ? 0.26 : 0.06}"/>`;
    h += `<path d="M60 200H870" stroke="#54636c" stroke-dasharray="3 6"/>` + T(840, 180, 'axis', 'fill="#bac5cb"');
    h +=
        `<rect x="106" y="150" width="14" height="100" rx="3" fill="${k === 1 || k === ORD[ord].steps.length ? B : '#6a7982'}"/><rect x="800" y="110" width="14" height="180" rx="3" fill="${k === ORD[ord].steps.length || (!ss && k === 2) ? B : '#6a7982'}"/>` +
            T(58, 128, 'Source') +
            T(822, 84, 'Detector', 'text-anchor="middle"');
    if (k === ORD[ord].steps.length)
        for (const [a0, xm, ym, b0] of [
            [232, 330, 262, 262],
            [214, 520, 300, 232],
            [205, 640, 180, 208],
            [196, 420, 130, 176],
            [180, 560, 118, 140],
            [172, 300, 214, 284],
            [224, 700, 250, 196],
        ])
            h +=
                `<path d="M${A([120, a0])}L${ss ? A([xm, ym]) + 'L' : ''}${A([800, b0])}" fill="none" stroke="${ss ? 'var(--sca)' : 'var(--bl)'}" stroke-width="2" opacity=".75"/>` +
                    (ss ? `<circle cx="${xm}" cy="${400 - ym}" r="4" fill="var(--sca)"/>` : '');
    const lineOn = ss ? on([3]) : on([3, 4, 5, 6]);
    h +=
        `<path d="M${A(S)}L${A(E)}" stroke="${ss ? '#bac5cb' : 'var(--bl)'}" stroke-width="${ss ? 2 : 3.5}" ${ss ? 'stroke-dasharray="7 5"' : ''} opacity="${Math.max(0.5, lineOn)}"/>` +
            T((S[0] + E[0]) / 2 - (ss ? 20 : 60), (S[1] + E[1]) / 2 - 26, ss
                ? '<tspan font-weight="700" font-style="normal">r</tspan>'
                : k === 6
                    ? 'r<tspan dy="4" font-size="14">z</tspan><tspan dy="-4"> / cos θ</tspan>'
                    : '', lab + ' font-size="21" font-style="italic"');
    if (!ss && [3, 5].includes(k)) {
        const t = Math.atan2(E[1] - S[1], E[0] - S[0]), d = k === 3;
        h += d
            ? `<path d="M${A(E)}h-260" stroke="${ink}" stroke-dasharray="3 5"/><path d="${arc(E, Math.PI, Math.PI + t, 230)}" fill="none" stroke="${ink}" stroke-width="2"/>` +
                T(E[0] - 252, E[1] - 14, 'θ', lab + ' font-size="19"')
            : `<path d="M${A(S)}h260" stroke="${ink}" stroke-dasharray="3 5"/><path d="${arc(S, 0, t, 230)}" fill="none" stroke="${ink}" stroke-width="2"/>` +
                T(S[0] + 240, S[1] + 6, 'θ', lab + ' font-size="19"');
    }
    if (ss && k > 1) {
        const far = [E[0] - 720 * G.u[0], E[1] - 720 * G.u[1]], rA = Math.atan2(S[1] - E[1], S[0] - E[0]) + 2 * Math.PI, vA = Math.PI - G.th, clip = 'clip-path="url(#mclip)"';
        h += `<defs><clipPath id="mclip"><rect x="60" y="-46" width="800" height="430"/></clipPath></defs><path d="M${A(far)}L${A(E)}" stroke="#bac5cb" stroke-dasharray="4 6" opacity="${on([2, 4])}" ${clip}/>`;
        h += k === 2 ? T(E[0] - 118, E[1] + 72, 'u', lab + ' font-size="19" font-weight="700"') : '';
        if (k === 2)
            h +=
                `<path d="M${A(E)}h-190" stroke="${ink}" stroke-dasharray="3 5"/><path d="${arc(E, vA, Math.PI, 160)}" fill="none" stroke="${ink}" stroke-width="2"/>` +
                    T(E[0] - 184, E[1] + 24, 'θ', lab + ' font-size="19"');
        if (k === 3 || k === 7)
            h +=
                `<path d="${arc(E, vA, rA, 120)}" fill="none" stroke="${ink}" stroke-width="2"/>` +
                    T(E[0] - 176, E[1] + 10, 'ϑ<tspan dy="5" font-size="13">min</tspan>', lab + ' font-size="19"');
        if (k > 3 && k < 8) {
            const col = inside ? 'var(--sca)' : '#9aa6ad', w = [(a.p[0] - S[0]) / a.d, (a.p[1] - S[1]) / a.d], ext = [a.p[0] + 105 * w[0], a.p[1] + 105 * w[1]], a1 = Math.atan2(G.u[1], G.u[0]), a2 = Math.atan2(w[1], w[0]);
            h +=
                `<g ${clip}><path d="M${A(S)}L${A(a.p)}L${A(E)}" fill="none" stroke="${col}" stroke-width="3.5" stroke-linejoin="round"/><path d="M${A(a.p)}L${A(ext)}" stroke="${col}" stroke-dasharray="5 5"/><path d="${arc(a.p, a1, a2, 62)}" fill="none" stroke="${ink}" stroke-width="2"/>` +
                    T(a.p[0] + 74 * Math.cos((a1 + a2) / 2) - 2, a.p[1] + 74 * Math.sin((a1 + a2) / 2) - 5, 'ϑ', lab + ' font-size="19"') +
                    `<circle cx="${a.p[0]}" cy="${400 - a.p[1]}" r="8" fill="${col}" stroke="#272c30" stroke-width="2"/>` +
                    T(a.p[0] - 6, a.p[1] + 18, 'M', lab + ' font-weight="600"') +
                    '</g>';
            if (k === 4 || k === 7)
                h +=
                    T((S[0] + a.p[0]) / 2 - 14, (S[1] + a.p[1]) / 2 + 14, 'd', lab + ' font-size="19" font-style="italic"') +
                        T((E[0] + a.p[0]) / 2 + 8, (E[1] + a.p[1]) / 2 + 12, 's', lab + ' font-size="19" font-style="italic"');
        }
    }
    h +=
        `<circle cx="${S[0]}" cy="${400 - S[1]}" r="6" fill="${ink}"/><circle cx="${E[0]}" cy="${400 - E[1]}" r="6" fill="${ink}"/>` +
            T(S[0] - 40, S[1] - 2, ss ? 'L' : 'P', lab + ' font-weight="600"') +
            T(E[0] + 22, E[1] - 4, 'S', lab + ' font-weight="600"');
    $('mo-svg').innerHTML = h;
    const live = $('mo-live');
    $('mo-nu').hidden = !(ss && k > 3 && k < 8);
    if (ss && k > 3 && k < 8) {
        const l = Math.cos(G.vm) + Math.sin(G.vm) * Math.tan(nu / D / 2), tau = O.m.tau, ph = phaseFn(O.m.phase)(Math.cos(nu / D)) / (4 * Math.PI);
        live.innerHTML =
            [
                ['Deflection ϑ', nu + '°'],
                ['Path ℓ', sig(l, 3) + ' r'],
                ['Light left after ℓ', sig(100 * Math.exp(-tau * l), 3) + '%'],
                ['ϕ(cos ϑ)', sig(ph, 3) + ' sr⁻¹'],
                ['Emission cone', inside ? 'M is inside, H = 1' : 'M is outside, H = 0'],
            ]
                .map(q => `<span>${q[0]} <b>${q[1]}</b></span>`)
                .join('') + `<span>for τ = ${sig(tau, 3)} along r</span>`;
    }
    else
        live.textContent = '';
}
function paint() {
    const q = ORD[ord], k = st + 1, s = q.steps[st];
    if (O) {
        const two = twoDisks(O.c);
        $('mo-shape').hidden = two;
        $('mo-shape').textContent = two
            ? ''
            : 'The equations are written for two disks, as in the article. For your shapes, the integrals over the source and the detector cover your surfaces, and πr² becomes the area of your source.';
    }
    for (const b of ORDERS)
        $('mo-' + b).setAttribute('aria-pressed', String(b === ord));
    $('mo-intro').textContent = q.intro;
    $('mo-eq').innerHTML = formula(q, k);
    $('mo-dots').innerHTML = q.steps
        .map((t, j) => `<button type="button" data-j="${j}" aria-current="${j === st}">${j + 1}. ${t[0]}</button>`)
        .join('');
    $('mo-title').textContent = s[0];
    $('mo-text').innerHTML = s[1];
    $('mo-rel').innerHTML = (s[2] ? M(s[2]) : '') + (s[3] || '');
    button('mo-prev').disabled = !st;
    button('mo-next').disabled = st === q.steps.length - 1;
    draw();
}
function chain(O) {
    const { m, S } = O, X = (x) => 8 + (204 * Math.log(x / 0.6)) / Math.log(40 / 0.6), p1 = Array.from({ length: 90 }, (_, j) => {
        const x = 0.6 * (40 / 0.6) ** (j / 89);
        return X(x).toFixed(1) + ' ' + (108 - (92 * f(x)) / 32).toFixed(1);
    }).join('L');
    const G_ = O.grains && !('error' in O.grains) ? O.grains : null, B = m.md.bulk, mono = B && S.dist === 'mono', mx = G_ ? Math.max(...G_.y) : 1, own = G_
        ? G_.x
            .map((v, k, xs) => (8 + (204 * Math.log(v / xs[0])) / Math.log(xs[xs.length - 1] / xs[0])).toFixed(1) +
            ' ' +
            (108 - (92 * G_.y[k]) / mx).toFixed(1))
            .join('L')
        : p1;
    $('ch-size').innerHTML =
        `<path d="M8 108H212" stroke="#54636c"/>` +
            (mono
                ? '<path d="M110 108V16" stroke="var(--beam)" stroke-width="3"/>'
                : `<path d="M${own}" fill="none" stroke="var(--beam)" stroke-width="2.5"/>`);
    if (B) {
        const what = S.xis === 'r' ? 'radius' : 'diameter';
        const shape = SHAPE[S.dist];
        $('ch-feq').innerHTML = shape
            ? M(i('f') + par(i('x')) + o('=') + shape(S)) +
                (S.dist === 'gauss2' && [S.A1, S.m1, S.s1, S.A2, S.m2, S.s2].map(Number).join() === '15.2,4.1,1.2,18,7.5,7.8'
                    ? cite(['nej', 'Eq. 5'])
                    : '')
            : '';
        $('ch-ft').textContent =
            (mono
                ? 'All particles have the same size.'
                : S.dist === 'formula'
                    ? 'Your own formula.'
                    : S.dist === 'table'
                        ? 'Your table of values.'
                        : 'The shape you chose.') + ` x is the ${what} in µm.`;
        $('ch-avt').textContent = `Each class counts by its number of particles and by the light it scatters.`;
    }
    else {
        $('ch-feq').innerHTML =
            M(i('f') + par(i('x')) + o('=') + gau(n(15.2), n(4.1), n(1.2)) + o('+') + gau(n(18), n(7.5), n(7.8))) + cite(['nej', 'Eq. 5']);
        $('ch-ft').textContent = 'Example: number of dust particles per size class, measured in a field. x is the diameter in µm.';
        $('ch-avt').textContent = 'Each class counts by its number of particles and by the light it scatters.';
    }
    const L = m.ph.map(q => [q[0] / D, Math.log10(q[1])]), hi = Math.max(...L.map(q => q[1])), lo = Math.min(...L.map(q => q[1])), R = (y) => 6 + (116 * (y - lo)) / (hi - lo || 1), one = hi - lo < 0.01, pt = (s) => L.map(q => {
        const r = one ? 50 : R(q[1]);
        return (84 + r * Math.cos(q[0])).toFixed(1) + ' ' + (60 - s * r * Math.sin(q[0]) * 0.8).toFixed(1);
    });
    $('ch-ph').innerHTML =
        `<path d="M8 60H76" stroke="var(--beam)" stroke-width="3"/><path d="M${pt(1).join('L')}L${pt(-1).reverse().join('L')}Z" fill="var(--gen)" fill-opacity=".25" stroke="var(--gen)" stroke-width="2"/><circle cx="84" cy="60" r="5" fill="#fff"/>`;
    const ph = PHASES[m.phase.type];
    $('ch-pheq').innerHTML = ph ? M(ph[0]) + ph[2] : '';
    $('ch-pht').textContent = (ph ? ph[1] : 'Phase function chosen in “Predict the signal”.') + ` Here g = ${sig(m.md.g, 3)}.`;
}
let wired = false;
export function showModel(x) {
    const fresh = !O || O.m !== x.m;
    O = x;
    if (!wired) {
        wired = true;
        const go = (j) => {
            st = Math.min(ORD[ord].steps.length - 1, Math.max(0, j));
            paint();
        }, stop = () => {
            clearInterval(timer);
            timer = 0;
            $('mo-play').textContent = 'Play all steps';
        };
        for (const b of ORDERS)
            $('mo-' + b).addEventListener('click', () => {
                stop();
                ord = b;
                go(0);
            });
        $('mo-dots').addEventListener('click', e => {
            const b = e.target.closest('button');
            if (b) {
                const j = +(b.dataset.j ?? 0);
                stop();
                go(j);
                $('mo-dots').children[j].focus();
            }
        });
        $('mo-prev').addEventListener('click', () => {
            stop();
            go(st - 1);
        });
        $('mo-next').addEventListener('click', () => {
            stop();
            go(st + 1);
        });
        $('mo-play').addEventListener('click', () => {
            if (timer)
                return stop();
            go(0);
            $('mo-play').textContent = 'Stop';
            timer = window.setInterval(() => {
                if (st === ORD[ord].steps.length - 1 || $('v-model').hidden)
                    return stop();
                go(st + 1);
            }, 4500);
        });
        input('mo-r').addEventListener('input', () => {
            nu = +input('mo-r').value;
            draw();
        });
    }
    $('mo-sym').innerHTML = symbols(O);
    if (fresh || !$('mo-eq').innerHTML) {
        chain(O);
        paint();
    }
}
