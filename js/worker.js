import { models } from './edition.js';
import { transfer } from './engine/transfer.js';
import { medium, setup, vary } from './physics/medium.js';
import { phaseFn } from './physics/phase.js';
const reply = (m) => postMessage(m);
onmessage = (e) => {
    const d = e.data, { id, job } = d;
    try {
        if (d.job === 'batch') {
            if (!models)
                throw new Error('This edition has no validated models.');
            return reply({ id, job: d.job, key: d.key, item: d.item, w: d.w, R: models.batch(d.c, d.phase, d.betas, d.omega, d.o) });
        }
        const c = d.c, H = c.z2 - c.z1, md = medium(c.medium, c.lambda, H);
        if (d.job === 'point') {
            const tau = md.beta * H, r = transfer(setup(c, md), [tau], { n: 16384, reps: 8, bins: 45, k0: 0, paths: 4000 });
            const K = 241, Phi = phaseFn(md.phase), ph = Array.from({ length: K }, (_, i) => {
                const t = 180 * (i / (K - 1)) ** 1.6;
                return [t, Phi(Math.cos((t * Math.PI) / 180))];
            });
            const c5 = (() => {
                let s = 0;
                const M = 3000;
                for (let i = 0; i < M; i++) {
                    const a = ((5 * Math.PI) / 180) * (i / M) ** 2, b = ((5 * Math.PI) / 180) * ((i + 1) / M) ** 2;
                    s += (Phi(Math.cos((a + b) / 2)) * 2 * Math.sin((a + b) / 2) * Math.sin((b - a) / 2)) / 2;
                }
                return s;
            })();
            // pick arriving paths in proportion to their weight, so the drawing is a fair sample
            const { paths: P, ...flux } = r, tot = P.reduce((s, p) => s + p[7], 0), pick = [];
            if (tot > 0) {
                let acc = 0, k = 0;
                for (const p of P) {
                    acc += p[7];
                    while (k < 24 && acc / tot > (k + 0.5) / 24) {
                        pick.push(p.slice(0, 7));
                        k++;
                    }
                }
            }
            const { phase, ...rest } = md;
            reply({ id, job: d.job, r: flux, tau, md: rest, phase, ph, c5, pick });
        }
        else if (d.job === 'sweep') {
            const { key, xs } = d;
            if (c.engine === 'ref') {
                // the fluxes are then calculated by the validated models, in 'batch' jobs
                const rows = [], items = [], it = (d, m, betas) => items.push({ c: setup(d, m), phase: m.phase, omega: m.omega, betas });
                if (key === 'tau') {
                    xs.forEach(x => rows.push({ x, tau: x, beta: x / H, omega: md.omega, g: md.g }));
                    it(c, md, xs.map(x => x / H));
                }
                else
                    for (const x of xs) {
                        const d = vary(c, key, x), h = d.z2 - d.z1, m = key === 'lambda' || key === 'diameter'
                            ? medium(d.medium, d.lambda, h, true)
                            : key === 'g'
                                ? { ...md, phase: { type: 'hg', g: x }, g: x }
                                : md;
                        rows.push({ x, tau: m.beta * h, beta: m.beta, omega: m.omega, g: m.g });
                        it(d, m, [m.beta]);
                    }
                return reply({ id, job: d.job, key, rows, items });
            }
            const rows = [];
            if (key === 'tau') {
                const T = transfer(setup(c, md), xs, { n: 4096, reps: 8 });
                xs.forEach((x, i) => rows.push({ x, tau: x, beta: x / H, omega: md.omega, g: md.g, vac: T.vac[0], bl: T.bl[i], ss: T.ss[i] }));
            }
            else
                for (const x of xs) {
                    const d = vary(c, key, x), h = d.z2 - d.z1, m = key === 'lambda' || key === 'diameter'
                        ? medium(d.medium, d.lambda, h, true)
                        : key === 'g'
                            ? { ...md, phase: { type: 'hg', g: x }, g: x }
                            : md;
                    const t = m.beta * h, T = transfer(setup(d, m), [t], { n: 2048, reps: 8 });
                    rows.push({ x, tau: t, beta: m.beta, omega: m.omega, g: m.g, vac: T.vac[0], bl: T.bl[0], ss: T.ss[0] });
                }
            reply({ id, job: d.job, key, rows });
        }
        else {
            const taus = Array.from({ length: 121 }, (_, i) => 14 * (i / 120) ** 2);
            if (c.engine === 'ref')
                return reply({
                    id,
                    job: d.job,
                    taus,
                    H,
                    omega: md.omega,
                    mec: c.medium.mode === 'mass' ? c.medium.mec : md.mec,
                    items: [{ c: setup(c, md), phase: md.phase, omega: md.omega, betas: taus.map(t => t / H) }],
                });
            const T = transfer(setup(c, md), taus, { n: 8192, reps: 8 }), v = T.vac[0];
            reply({
                id,
                job: d.job,
                taus,
                bl: T.bl.map(q => q[0] / v),
                tot: T.bl.map((q, i) => (q[0] + T.ss[i][0]) / v),
                ss: T.ss.map(q => q[0] / v),
                H,
                vac: v,
                omega: md.omega,
                mec: c.medium.mode === 'mass' ? c.medium.mec : md.mec,
            });
        }
    }
    catch (err) {
        reply({ id, job, error: err instanceof Error ? err.message : String(err) });
    }
};
