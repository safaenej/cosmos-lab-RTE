/* The workers: calculations run beside the page, which stays responsive. */
import type { BatchJob, Item, Job, Models, Reply, Summary, Sums } from '../types.js';

type Fail = (message: string) => void;
function open(on: (m: Reply) => void, fail: Fail): Worker {
  const w = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<Reply>) => on(e.data);
  w.onerror = e => {
    e.preventDefault();
    fail('The calculation stopped: ' + (e.message || 'worker error'));
  };
  return w;
}

/* ---------- one worker; a new list of jobs replaces the one in progress ---------- */
export interface Channel {
  send(list: Job[]): void;
}
export function channel(on: (m: Reply) => void, fail: Fail): Channel {
  let busy = 0,
    w = start();
  function start(): Worker {
    busy = 0;
    return open(m => {
      busy--;
      on(m);
    }, fail);
  }
  return {
    send(list) {
      if (busy > 0) {
        w.terminate();
        w = start();
      }
      for (const m of list) {
        busy++;
        w.postMessage(m);
      }
    },
  };
}

/* ---------- validated models: random draws are added until the uncertainty is small ---------- */
type Kind = 'point' | 'ret' | 'plot';
/** A: sums so far. e: relative error. no: batches started. sent: batches in progress. k0: extinction coefficient used to judge the error. */
interface Work extends Item {
  A: Sums | null;
  e: number;
  no: number;
  sent: number;
  k0: number;
}
type Done = (results: Summary[], finished: boolean) => void;
interface Task {
  kind: Kind;
  on: Done;
  tag?: number;
  items: Work[];
  dirty?: boolean;
}
export interface Pool {
  clear(): void;
  drop(tag: number): void;
  add(kind: Kind, items: Item[], on: Done, tag?: number): void;
}
export function createPool(models: Models, fail: Fail): Pool {
  const N = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)),
    ws: { w: Worker; free: boolean }[] = [];
  let run = 0,
    tasks: Task[] = [],
    shownAt = 0,
    turn = 0,
    later = 0;
  const GOAL: Record<Kind, [number, number]> = { point: [0.004, 1.2e9], ret: [0.006, 2e8], plot: [0.012, 2.4e7] };
  const err = (q: Work) => {
    const r = q.A && models.summary(q.A),
      k = q.k0;
    return r ? (r.hits < 400 ? 1 : r.ss[k][0] > 0 ? r.ss[k][1] / r.ss[k][0] : 0) : 9;
  };
  const need = (t: Task, q: Work) => {
    const [g, cap] = GOAL[t.kind],
      n = q.A ? q.A.nSS : 0;
    if (!q.A || !n) return 10;
    if (n + q.sent * 1e6 >= cap || (q.A.hits === 0 && n >= 3e7) || !(q.omega > 0) || !q.betas.some(b => b > 0)) return 0;
    return q.e > g ? q.e / g : 0;
  };
  function next(w: number): void {
    // half of the workers stay on the main result, so that it never waits for the curves
    const lead = N === 1 ? turn++ % 2 === 0 : w % 2 === 0,
      mainFirst = lead && tasks.some(t => t.kind !== 'plot' && t.items.some(q => need(t, q) > 0));
    let best: [Task, Work] | null = null,
      bv = 0;
    for (const t of tasks)
      if (!mainFirst || t.kind !== 'plot')
        for (const q of t.items) {
          const n = q.A ? q.A.nSS : 0,
            v = !n
              ? q.sent
                ? t.kind === 'point'
                  ? 5
                  : 0
                : t.kind === 'plot'
                  ? 1e5
                  : 1e9
              : (need(t, q) * (t.kind === 'plot' ? 1 : n < 3e6 ? 1e6 : n < 3e7 ? 3 : 1)) / (1 + q.sent);
          if (v > bv) {
            bv = v;
            best = [t, q];
          }
        }
    if (!best) {
      ws[w].free = true;
      return;
    }
    const [t, q] = best,
      first = q.no < N && t.kind !== 'plot' ? 1.5e5 : t.kind === 'plot' ? 3e5 : 1e6;
    q.sent++;
    ws[w].free = false;
    const job: BatchJob = {
      id: run,
      job: 'batch',
      w,
      key: tasks.indexOf(t),
      item: t.items.indexOf(q),
      c: q.c,
      phase: q.phase,
      omega: q.omega,
      betas: q.betas,
      o: { nBL: Math.round(first / 3), nSS: first, seed: ++q.no, bins: t.kind === 'point' ? 30 : 0, k0: q.k0 },
    };
    ws[w].w.postMessage(job);
  }
  const got = (m: Reply): void => {
    if (m.error !== undefined) return fail(m.error);
    if (m.job !== 'batch') return;
    if (m.id === run) {
      const t = tasks[m.key],
        q = t.items[m.item];
      if (!q) return next(m.w);
      q.sent--;
      q.A = models.add(q.A, m.R);
      q.e = err(q);
      t.dirty = true;
      paintAll();
    }
    next(m.w);
  };
  function paintAll(force = false): void {
    const now = performance.now();
    if (!force && now - shownAt < 200) {
      clearTimeout(later);
      later = window.setTimeout(() => paintAll(true), 210);
      return;
    }
    shownAt = now;
    for (const t of tasks)
      if (t.dirty && t.items.length && t.items.every(q => q.A)) {
        t.dirty = false;
        t.on(
          t.items.flatMap(q => (q.A ? [models.summary(q.A)] : [])),
          t.items.every(q => need(t, q) === 0),
        );
      }
  }
  return {
    clear() {
      run++;
      tasks = [];
    },
    drop(tag) {
      for (const t of tasks) if (t.tag === tag) t.items = [];
    },
    add(kind, items, on, tag) {
      if (!ws.length)
        for (let i = 0; i < N; i++) {
          ws.push({ w: open(got, fail), free: true });
        }
      tasks.push({
        kind,
        on,
        tag,
        items: items.map(q => ({
          ...q,
          k0:
            q.betas.length > 1
              ? Math.max(
                  1,
                  q.betas.findIndex(b => b * q.c.L >= 1),
                )
              : 0,
          no: 0,
          sent: 0,
          A: null,
          e: 9,
        })),
      });
      ws.forEach((q, i) => {
        if (q.free) next(i);
      });
    },
  };
}
