// The world and the clock of tools/dev/match_sim.mjs: the game server's own Game (web/server/game.mjs) in this process,
// with a clock of its own, so a match of twelve minutes takes seconds. Nothing listens on a port, nothing is stored.
//
// - The clock: Date.now, performance.now, setTimeout, setInterval and setImmediate are ours from `installClock` on, and
//   the dice (Math.random, node:crypto's randomInt) are seeded, so a match with the same seed plays the same again. Call
//   it before the server's modules are read.
// - The players' sockets are plain objects: what the server sends lands in `hear` (its type read from the text, the rest
//   only when a player asks for it), what a player does goes in through the game's own `receive`, so every check of the
//   server's (speeds, seats, aim, walls, reach, pace) holds as for a page. None is loosened here.
// - The ground to walk on: a grid over the match's field, a square free where a person's box fits between the server's
//   own blocks (server/game.mjs SOLIDS), low fences apart (a player steps over those), and ways over it: a field of
//   distances to a place (`flow`), several with their own taste (the road, the shortest way, two roundabout ones), so
//   thirty players don't walk in one line.
// - What a player can see: the server's own sight (server/sightWorld.mjs) with the hedges as walls: a shot goes through a
//   hedge, an eye does not.
import { createRequire, syncBuiltinESMExports } from 'node:module';

/** mulberry32: a dice of its own for each seed. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Our clock and dice in place of the process's own; `real` keeps those. */
export function installClock(seed, start = Date.UTC(2027, 1, 20, 18, 0, 0)) {
  const real = { now: Date.now.bind(Date), perf: performance.now.bind(performance), setTimeout: globalThis.setTimeout };
  let now = start;
  let rand = dice(seed);
  Math.random = () => rand();
  const crypto = createRequire(import.meta.url)('node:crypto');
  crypto.randomInt = (a, b) => (b === undefined ? Math.floor(rand() * a) : a + Math.floor(rand() * (b - a)));
  syncBuiltinESMExports();
  Date.now = () => now;
  Object.defineProperty(performance, 'now', { value: () => now - start + 1000, configurable: true, writable: true });
  const timers = new Map();
  let id = 0;
  class Timer {
    constructor(fn, ms, every, args) {
      Object.assign(this, { id: ++id, fn, at: now + Math.max(0, Number(ms) || 0), every, args });
      timers.set(this.id, this);
    }
    unref() { return this; }
    ref() { return this; }
    hasRef() { return false; }
    [Symbol.toPrimitive]() { return this.id; }
  }
  const drop = (t) => void timers.delete(typeof t === 'object' && t ? t.id : t);
  globalThis.setTimeout = (fn, ms, ...args) => new Timer(fn, ms, 0, args);
  globalThis.setInterval = (fn, ms, ...args) => new Timer(fn, ms, Math.max(1, Number(ms) || 1), args);
  globalThis.setImmediate = (fn, ...args) => new Timer(fn, 0, 0, args);
  globalThis.clearTimeout = globalThis.clearInterval = globalThis.clearImmediate = drop;
  return {
    real,
    now: () => now,
    reseed: (s) => (rand = dice(s)),
    clear: () => timers.clear(),
    /** `ms` later: every timer due on the way runs at its own moment. */
    advance(ms) {
      const to = now + ms;
      for (;;) {
        let next = null;
        for (const t of timers.values()) if (t.at <= to && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
        if (!next) break;
        now = Math.max(now, next.at);
        if (next.every) next.at += next.every;
        else timers.delete(next.id);
        next.fn(...next.args);
      }
      now = to;
    },
  };
}

/** A person's half width for the ground (m), the height a foot steps up to, the top of a fence one steps over, a head. */
const BODY = { half: 0.28, step: 0.45, over: 1.15, head: 1.7 };

/** The ground of a match as squares of `cell` m inside `edge` (a Bounds, or null: `box`). */
export class Ground {
  /**
   * `at(x, z)`: the ground's height; `solids.boxFree`: the server's; `road(x, z)`: m to the nearest road's middle, or null;
   * `shut(x, z, y)`: inside a home one may not enter (the server keeps a step into it where it was).
   */
  constructor({ solids, at, edge = null, box, cell, road = null, shut = () => false }) {
    Object.assign(this, { cell, at, road });
    [this.x0, this.z0, this.x1, this.z1] = box;
    this.nx = Math.ceil((this.x1 - this.x0) / cell);
    this.nz = Math.ceil((this.z1 - this.z0) / cell);
    /** 0 blocked, 1 free, 2 a low fence or hedge in it */
    this.kind = new Uint8Array(this.nx * this.nz);
    for (let i = 0; i < this.nx; i++) {
      for (let j = 0; j < this.nz; j++) {
        const x = this.x0 + (i + 0.5) * cell, z = this.z0 + (j + 0.5) * cell;
        if (edge && !(edge.inside(x, z) && edge.depth(x, z) > 0.4)) continue;
        const y = at(x, z);
        if (shut(x, z, y + 0.1)) continue;
        if (solids.boxFree(x, z, 0, BODY.half, BODY.half, y + BODY.step, y + BODY.head)) this.kind[i * this.nz + j] = 1;
        else if (solids.boxFree(x, z, 0, BODY.half, BODY.half, y + BODY.over, y + BODY.head)) this.kind[i * this.nz + j] = 2;
      }
    }
    this.flows = new Map();
  }

  index(x, z) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : i * this.nz + j;
  }

  /** The middle of square `k`. */
  middle(k) {
    return [this.x0 + (Math.floor(k / this.nz) + 0.5) * this.cell, this.z0 + ((k % this.nz) + 0.5) * this.cell];
  }

  free(x, z) {
    const k = this.index(x, z);
    return k >= 0 && this.kind[k] === 1;
  }

  /** Free, or a low fence. */
  passable(x, z) {
    const k = this.index(x, z);
    return k >= 0 && this.kind[k] > 0;
  }

  /** The free square nearest (x, z) within `r` m, as [x, z], or null. */
  near(x, z, r = 6) {
    if (this.free(x, z)) return [x, z];
    let best = null, bd = Infinity;
    const n = Math.ceil(r / this.cell);
    const i0 = Math.floor((x - this.x0) / this.cell), j0 = Math.floor((z - this.z0) / this.cell);
    for (let i = i0 - n; i <= i0 + n; i++) {
      for (let j = j0 - n; j <= j0 + n; j++) {
        if (i < 0 || j < 0 || i >= this.nx || j >= this.nz || this.kind[i * this.nz + j] !== 1) continue;
        const [mx, mz] = this.middle(i * this.nz + j);
        const d = Math.hypot(mx - x, mz - z);
        if (d < bd) [best, bd] = [[mx, mz], d];
      }
    }
    return best;
  }

  /**
   * The distances (in metres of the taste `way`) from everywhere to (x, z), kept by `key`. `way` 0: the road; 1: the
   * shortest; 2 and more: a taste of its own (patches of ground a player likes less), so the ways spread.
   */
  flow(key, x, z, way = 1) {
    const car = way === 'car';
    const id = `${key}:${way}`;
    const had = this.flows.get(id);
    if (had) return had;
    const n = this.kind.length;
    const dist = new Float64Array(n).fill(Infinity); // doubles: a rounded distance looks shorter than itself, and squares are gone over for ever
    const cost = new Float64Array(n);
    const rng = dice((car ? 77 : way) * 7919 + 17);
    const P = 18; // m of a patch
    const px = Math.ceil((this.x1 - this.x0) / P) + 2;
    const patch = Array.from({ length: px * (Math.ceil((this.z1 - this.z0) / P) + 2) }, () => rng());
    const taste = (cx, cz) => {
      const u = (cx - this.x0) / P, v = (cz - this.z0) / P;
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      const g = (p, q) => patch[q * px + p] ?? 0.5;
      return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
    };
    for (let k = 0; k < n; k++) {
      if (!this.kind[k]) continue;
      let c = this.kind[k] === 2 ? (way === 0 ? 40 : 9) : 1;
      const [cx, cz] = this.middle(k);
      if (car) c = this.kind[k] === 2 ? 60 : 1 + Math.max(0, (this.road?.(cx, cz) ?? 0) - 2.5) * 3; // keeps to the road
      if (way === 0 && this.road) c *= Math.min(2.2, 1 + Math.max(0, this.road(cx, cz) - 5) * 0.12);
      if (way === 5 && this.road) c *= this.road(cx, cz) < 11 ? 2.4 : 1; // behind the houses, where there is a way
      if (way >= 2) c *= 0.6 + 2.6 * taste(cx, cz) ** 1.5;
      cost[k] = c;
    }
    const heap = new Heap();
    const goal = this.near(x, z, 8);
    if (goal) {
      const g = this.index(goal[0], goal[1]);
      dist[g] = 0;
      heap.push(0, g);
    }
    const nz = this.nz;
    while (heap.size) {
      const [d, k] = heap.pop();
      if (d > dist[k] + 1e-6) continue;
      const i = Math.floor(k / nz), j = k % nz;
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue;
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= this.nx || b >= nz) continue;
          const q = a * nz + b;
          if (!this.kind[q]) continue;
          if (di && dj && (!this.kind[a * nz + j] || !this.kind[i * nz + b])) continue; // no corner cut
          const nd = d + (di && dj ? Math.SQRT2 : 1) * this.cell * (cost[q] + cost[k]) * 0.5;
          if (nd < dist[q] - 1e-6) {
            dist[q] = nd;
            heap.push(nd, q);
          }
        }
      }
    }
    this.flows.set(id, dist);
    return dist;
  }

  /** The way down a flow from (x, z): the points of the next `steps` squares, or null out of its reach. */
  down(dist, x, z, steps = 24) {
    let k = this.index(x, z);
    if (k < 0 || !Number.isFinite(dist[k])) {
      const at = this.near(x, z, 6);
      k = at ? this.index(at[0], at[1]) : -1;
      if (k < 0 || !Number.isFinite(dist[k])) return null;
    }
    const nz = this.nz;
    const out = [];
    for (let s = 0; s < steps; s++) {
      const i = Math.floor(k / nz), j = k % nz;
      let best = -1, bd = dist[k];
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const a = i + di, b = j + dj;
          if ((!di && !dj) || a < 0 || b < 0 || a >= this.nx || b >= nz) continue;
          const q = a * nz + b;
          if (!this.kind[q] || (di && dj && (!this.kind[a * nz + j] || !this.kind[i * nz + b]))) continue;
          if (dist[q] < bd) [best, bd] = [q, dist[q]];
        }
      }
      if (best < 0) break;
      k = best;
      out.push(this.middle(k));
    }
    return out;
  }
}

/** A binary heap of [number, square]. */
class Heap {
  constructor() {
    this.f = [];
    this.v = [];
  }
  get size() {
    return this.f.length;
  }
  push(f, v) {
    const F = this.f, V = this.v;
    let k = F.length;
    F.push(f);
    V.push(v);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (F[p] <= f) break;
      F[k] = F[p];
      V[k] = V[p];
      k = p;
    }
    F[k] = f;
    V[k] = v;
  }
  pop() {
    const F = this.f, V = this.v;
    const out = [F[0], V[0]];
    const f = F.pop(), v = V.pop();
    const n = F.length;
    if (n) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && F[c + 1] < F[c]) c++;
        if (F[c] >= f) break;
        F[k] = F[c];
        V[k] = V[c];
        k = c;
      }
      F[k] = f;
      V[k] = v;
    }
    return out;
  }
}

/** The server's modules and its own world, read once (after installClock): what a match and its players stand on. */
export async function readWorld() {
  const web = new URL('../../web/', import.meta.url);
  const say = console.log;
  console.log = () => {}; // the server's start-up lines
  const from = (p) => import(new URL(p, web));
  const { Game, SIGHT_PRISMS } = await from('server/game.mjs');
  const { makeSight } = await from('server/hitCheck.mjs');
  const { readFileSync } = await import('node:fs');
  const json = (p) => JSON.parse(readFileSync(new URL(p, web), 'utf8'));
  console.log = say;
  return { web, Game, SIGHT_PRISMS, makeSight, json, from };
}

/** A sight for eyes: `prisms` with every hedge a wall (a shot goes through one, an eye does not). */
export function eyeSight(makeSight, prisms, height) {
  const HEDGE = new Set(['hedge', 'nb_hedge']);
  return makeSight(prisms.map((p) => (HEDGE.has(p.m) ? { ...p, m: 'brick' } : p)), height);
}
