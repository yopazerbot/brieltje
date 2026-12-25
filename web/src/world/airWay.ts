/**
 * The way something small takes through the air from one spot to another (world/birds.ts, toys/robin.ts): never through a
 * house. Not through its walls and its roof, and not through its rooms either where a door or a window stands open: a room
 * has nothing solid in it, so what counts is what stands highest at a place, and what flies there flies over that.
 *
 * The straight way with a little rise in it is taken when it is clear. Else it goes round by one side or the other, or up and
 * over, whichever is the least effort (small birds skirt a house, and cross its roof when that is nearer). None clear: null,
 * and it stays where it is.
 *
 * No three.js and nothing of the page in here, so the tests run it as it is (airWay.test.mjs).
 */

export interface Spot {
  x: number;
  y: number;
  z: number;
}
/** A curve: where it starts, its two handles, where it ends */
export type Way = readonly [Spot, Spot, Spot, Spot];
/** The top of the highest thing that stands at (x, z), the ground where nothing does (World.groundAt from far above) */
export type TopAt = (x: number, z: number) => number;
/** Whether nothing stands in a box: its middle on the plan, its heading, half its length and width, its bottom and top (World.boxFree) */
export type FreeAt = (x: number, z: number, yaw: number, halfL: number, halfW: number, y0: number, y1: number) => boolean;

/** m between the places looked at */
const STEP = 0.35;
/** m kept free under it, and beside it for its wings; less near the spots it leaves and lands on, which it sits on */
const FREE = 0.32;
/** How much more effort a metre up is than a metre along */
const CLIMB = 1.3;
/** m at either end over which it gathers its speed and loses it again, and how much slower it is there */
const SLOW = 1.4;
const SLOWER = 1.1;

const spot = (x: number, y: number, z: number): Spot => ({ x, y, z });
const far = (a: Spot, b: Spot): number => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);

/** Where it is at `t` (0 to 1) of the curve. */
export function along([a, b, c, d]: Way, t: number, out: Spot = spot(0, 0, 0)): Spot {
  const u = 1 - t;
  const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  out.x = k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x;
  out.y = k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y;
  out.z = k0 * a.z + k1 * b.z + k2 * c.z + k3 * d.z;
  return out;
}

/** Which way it goes there (not of length one). */
export function heading([a, b, c, d]: Way, t: number, out: Spot = spot(0, 0, 0)): Spot {
  const u = 1 - t;
  const [k0, k1, k2] = [u * u, 2 * u * t, t * t];
  out.x = k0 * (b.x - a.x) + k1 * (c.x - b.x) + k2 * (d.x - c.x);
  out.y = k0 * (b.y - a.y) + k1 * (c.y - b.y) + k2 * (d.y - c.y);
  out.z = k0 * (b.z - a.z) + k1 * (c.z - b.z) + k2 * (d.z - c.z);
  return out;
}

/** The curve that goes by `mid` as a bow of three points does. */
export const bow = (a: Spot, mid: Spot, d: Spot): Way => {
  const to = (p: Spot): Spot => spot(p.x + ((mid.x - p.x) * 2) / 3, p.y + ((mid.y - p.y) * 2) / 3, p.z + ((mid.z - p.z) * 2) / 3);
  return [a, to(a), to(d), d];
};

const PARTS = 24;
/** How much of its effort is behind it at each of PARTS places of the curve, evenly spread over `t`: metres, a climb more, slower at its ends. */
function efforts(way: Way): Float32Array {
  const out = new Float32Array(PARTS + 1);
  const p = along(way, 0);
  const q = spot(0, 0, 0);
  const steps = new Float32Array(PARTS + 1);
  let long = 0;
  for (let i = 1; i <= PARTS; i++) {
    along(way, i / PARTS, q);
    long += steps[i] = far(p, q);
    out[i] = steps[i] + Math.max(0, q.y - p.y) * CLIMB;
    Object.assign(p, q);
  }
  let at = 0;
  for (let i = 1; i <= PARTS; i++) {
    const end = Math.max(0, 1 - Math.min(at + steps[i] / 2, long - at - steps[i] / 2) / Math.min(SLOW, long / 2 || 1));
    at += steps[i];
    out[i] = out[i - 1] + out[i] * (1 + SLOWER * end);
  }
  return out;
}

/** A way as it is flown: evenly by effort, so as fast in its middle as along a straight one, slower up a climb and at its ends. */
export class Flight {
  readonly way: Way;
  private readonly behind: Float32Array;

  constructor(way: Way) {
    this.way = way;
    this.behind = efforts(way);
  }

  /** Its effort, in metres straight along */
  get long(): number {
    return this.behind[PARTS];
  }

  /** How far along the curve (0 to 1) it is when `share` of its time is over. */
  at(share: number): number {
    const b = this.behind;
    const want = Math.min(1, Math.max(0, share)) * b[PARTS];
    let i = 1;
    while (i < PARTS && b[i] < want) i++;
    const part = b[i] - b[i - 1];
    return (i - 1 + (part > 1e-6 ? Math.min(1, (want - b[i - 1]) / part) : 1)) / PARTS;
  }
}

/**
 * Whether nothing stands in it: at every place along it all that stands there is lower, by more the further from its ends.
 * `free`: and no fence, pane or trunk in between, too thin for a look every STEP.
 */
export function clear(top: TopAt, way: Way, free?: FreeAt): boolean {
  let long = 0;
  const p = along(way, 0);
  const q = spot(0, 0, 0);
  for (let i = 1; i <= 16; i++) {
    long += far(p, along(way, i / 16, q));
    Object.assign(p, q);
  }
  const n = Math.max(6, Math.ceil(long / STEP));
  const d = spot(0, 0, 0);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    along(way, t, p);
    // Metres to the nearer end, about: the curve is walked evenly enough for that.
    const end = Math.min(far(p, way[0]), far(p, way[3]));
    const under = Math.min(FREE, 0.3 * end - 0.2);
    if (top(p.x, p.z) > p.y - under) return false;
    const wide = Math.min(FREE, 0.3 * end);
    heading(way, t, d);
    const flat = Math.hypot(d.x, d.z);
    if (flat < 1e-6) continue;
    const [sx, sz] = [(-d.z / flat) * wide, (d.x / flat) * wide];
    if (top(p.x + sx, p.z + sz) > p.y - under || top(p.x - sx, p.z - sz) > p.y - under) return false;
    if (free && !free(p.x, p.z, Math.atan2(d.x, d.z), (long / n) * 0.6, Math.max(0.04, wide / 2), p.y - under, p.y + 0.25)) return false;
  }
  return true;
}

/** How far to the side the ways round go (as a part of the way's length, SIDE at least), and how high the ways over (m) */
const ROUND = [0.35, 0.7, 1.1, 1.6];
const SIDE = 9;
const OVER = [3, 5, 8, 11, 14.5, 19, 25];

/** The way from `from` to `to` with nothing in it, or null. `rise`: how far its middle lifts on a clear one (m). */
export function findWay(top: TopAt, from: Spot, to: Spot, free?: FreeAt, rise = 0.6 + far(from, to) * 0.15): Way | null {
  const mid = spot((from.x + to.x) / 2, Math.max(from.y, to.y) + rise, (from.z + to.z) / 2);
  const straight = bow(from, mid, to);
  if (clear(top, straight, free)) return straight;
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const plan = Math.hypot(dx, dz);
  const [nx, nz] = plan > 1e-6 ? [-dz / plan, dx / plan] : [1, 0];
  const least = { way: null as Way | null, effort: Infinity };
  const offer = (way: Way): void => {
    const effort = efforts(way)[PARTS];
    if (effort < least.effort && clear(top, way, free)) Object.assign(least, { way, effort });
  };
  const handle = (p: Spot, on: number, side: number, up: number): Spot => spot(p.x + dx * on + nx * side, p.y + up, p.z + dz * on + nz * side);
  for (const k of ROUND) for (const s of [k, -k]) offer([from, handle(from, 0.1, s * Math.max(plan, SIDE), rise), handle(to, -0.1, s * Math.max(plan, SIDE), rise), to]);
  for (const up of OVER) {
    if (up * 1.5 > least.effort) break; // no higher one is less effort
    offer([from, handle(from, 0, 0, up), handle(to, 0, 0, up), to]);
  }
  return least.way;
}
