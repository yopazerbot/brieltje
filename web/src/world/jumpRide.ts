import { CANTER, FLAG, fromFence, latest, poleId, QUICK, riseAt, takeOff, timing, type Course, type Fence, type Jump, type Size } from '../../shared/jumping.mjs';

/**
 * Riding in the jumping ring (shared/jumping.mjs has the course and what counts): the horse canters, and near a fence it
 * does the fine part itself. The jump key anywhere in the last two strides is heard and kept; it takes off where that
 * fence at that speed asks for it. A key too early makes the pole rock, a late one is a scramble that touches it or
 * knocks it down. Without a key it hops over a small one late and knocks the pole, and stops before a big one (a key in
 * the moment it begins to stop still sends it over, and down comes the pole); too slow or crooked it stops too. Nobody
 * falls off. Plain numbers, no page: horses.ts moves the horse by it, the tests ride it.
 */

/** Further than this from a fence it is not about it yet (m). */
const AHEAD = 14;
/** As crooked as this it won't jump (rad), and this slow (m/s). */
const CROOKED = 0.61;
const SLOW = 3;
/** Its breast is this near the poles when it stops before them (m, from its middle). */
const HALT = 1.3;
/** On its own it straightens to a fence by this much (rad/s), while you don't steer. */
const STRAIGHTEN = 0.45;

/** The fence a horse is on its way to. */
export interface Ahead {
  f: Fence;
  /** From behind: allowed, it counts for nothing */
  back: boolean;
  /** To the first pole (m), how crooked (rad, positive: the horse points to the right of straight), and how far right of the middle it would cross (m) */
  d: number;
  crooked: number;
  side: number;
  /** The jump that fits, and the seconds until it takes off for it */
  jump: Jump;
  s: number;
}

export interface JumpInput {
  throttle: number;
  brake: number;
  steer: number;
  gallop: boolean;
  jump: boolean;
}

/** What the horse does this frame: the speed it wants and how quickly, a turn of its own (rad/s, as `steer` turns), its height, and what happened. */
export interface JumpStep {
  want: number;
  rate: number;
  turn: number;
  height: number;
  event: null | 'off' | 'land' | 'refuse' | 'early';
}

export type How = 'clean' | 'touch' | 'fall';

/** How high a fence stands for a horse with these poles down. */
function heightOf(f: Fence, size: Size, down: ReadonlySet<string>): { high: number; deep: number } {
  const front = down.has(poleId(f.i, false)), back = f.deep[size] === 0 || down.has(poleId(f.i, true));
  return { high: front && back ? 0.3 : f.high[size], deep: f.deep[size] };
}

/** The nearest fence a horse there, going that way at `v`, would come to between its flags, or null. */
export function ahead(course: Course, size: Size, down: ReadonlySet<string>, x: number, z: number, yaw: number, v: number): Ahead | null {
  let best: Ahead | null = null;
  const gx = Math.sin(yaw), gz = Math.cos(yaw);
  for (const f of course.fences) {
    const p = fromFence(f, x, z), to = gx * f.dx + gz * f.dz, across = gx * f.rx + gz * f.rz, back = to < 0;
    const d = back ? p.along - f.deep[size] : -p.along;
    if (d <= 0 || d > AHEAD || Math.abs(to) < 0.5 || (best && best.d <= d)) continue;
    const side = p.side + (across / Math.abs(to)) * d;
    if (Math.abs(side) > FLAG + 0.3) continue;
    const { high, deep } = heightOf(f, size, down);
    const jump = takeOff(high, deep, Math.max(SLOW, v));
    best = { f, back, d, crooked: Math.atan2(back ? -across : across, Math.abs(to)), side: back ? -side : side, jump, s: (d - jump.off) / Math.max(1, v) };
  }
  return best;
}

/**
 * Where a horse that meets a wing or the rail goes on: the nearest place beside (x, z), facing `yaw`, that is `free`, or
 * null; `along`: a step to its side was enough, so it goes on along what it met. A turn on the spot can put its nose or
 * its quarters into one, and then neither on nor back was free: wedged.
 */
export function beside(free: (x: number, z: number) => boolean, x: number, z: number, yaw: number): { x: number; z: number; along: boolean } | null {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  for (const d of [0.05, 0.12, 0.25]) for (const [r, f] of [[d, 0], [-d, 0], [0, -d], [0, d]]) {
    const px = x - c * r + s * f, pz = z + s * r + c * f;
    if (free(px, pz)) return { x: px, z: pz, along: f === 0 };
  }
  return null;
}

export class JumpRide {
  size: Size = 0;
  /** The poles that are down, as this page has them (world/jumpRing.ts) */
  down: ReadonlySet<string> = new Set();
  /** The jump in progress: over which fence, how it was ridden, how long it is up (s) */
  air: { f: Fence; back: boolean; jump: Jump; how: How; t: number; keep: number } | null = null;
  /** The fence it is on its way to, this frame */
  near: Ahead | null = null;
  /** The key was heard for this fence, and how well it was timed (0..1) */
  heard: { f: Fence; q: number } | null = null;
  /** It is stopping, or has stopped, before this fence */
  halt: Fence | null = null;
  /** The last jump's timing, for the sound and the pole's light (0..1; below 0: late or no key) */
  last = 0;

  readonly course: Course;

  constructor(course: Course) {
    this.course = course;
  }

  /** The horse was put somewhere else, or its rider got off. */
  clear(): void {
    this.air = this.near = this.heard = this.halt = null;
  }

  /** One frame of a horse in the ring at (x, z), facing `yaw`, going `v` m/s. */
  step(dt: number, x: number, z: number, yaw: number, v: number, input: JumpInput): JumpStep {
    const out: JumpStep = { want: 0, rate: 4.5, turn: 0, height: 0, event: null };
    if (this.air) return this.fly(dt, v, input, out);
    const go = input.throttle > 0.05;
    out.want = go ? (input.gallop ? QUICK : CANTER) * Math.min(1, input.throttle * 1.2) : input.brake > 0.05 ? -0.8 : 0;
    out.rate = out.want > v ? 3.4 : input.brake > 0.05 || out.want < CANTER - 0.1 ? 4.5 : 2;
    const near = (this.near = v > 0.2 || go ? ahead(this.course, this.size, this.down, x, z, yaw, v) : null);
    if (this.halt && (!near || near.f !== this.halt)) this.halt = null; // turned away from it: all is well
    if (this.heard && near?.f !== this.heard.f) this.heard = null;
    if (!near) return out;
    const { f, d, jump } = near, crooked = Math.abs(near.crooked) > CROOKED;
    if (this.halt) {
      // The key a moment too late: from its last canter stride it still goes, and takes the pole down.
      if (input.jump && !crooked && v >= SLOW) {
        this.halt = null;
        return this.leave(near, v, 'fall', -1, out);
      }
      // Before the poles: back or round, not on.
      out.want = Math.min(0, out.want);
      out.rate = Math.max(4.5, (v * v) / (2 * Math.max(0.05, d - HALT)));
      return out;
    }
    if (Math.abs(input.steer) < 0.1 && v > SLOW && d < 11) {
      // Straight at it, over its middle: a little by itself.
      const aim = Math.atan2(near.side * 0.8, Math.max(3, d)) + near.crooked * 0.9;
      out.turn = Math.max(-STRAIGHTEN, Math.min(STRAIGHTEN, -aim * 2.2));
    }
    if (input.jump && !this.heard) {
      const q = timing(near.s);
      if (q === null) out.event = 'early';
      else if (q >= 0) this.heard = { f, q };
      else if (!crooked && v >= SLOW && d > 0.8) return this.leave(near, v, q > -0.6 ? 'touch' : 'fall', q, out);
    }
    if (d > jump.off + v * dt * 0.5) return out;
    // Here it takes off, or it doesn't.
    if (!crooked && v >= SLOW) {
      const big = this.size === 1;
      if (this.heard) return this.leave(near, v, this.heard.q < 0.25 || (big && v < 5) ? (big && v < 4.2 ? 'fall' : 'touch') : 'clean', this.heard.q, out);
      if (!big) return d <= latest(v) ? this.leave(near, v, 'fall', -1, out) : out;
    }
    this.halt = f;
    out.event = 'refuse';
    out.want = Math.min(0, out.want);
    out.rate = Math.max(4.5, (v * v) / (2 * Math.max(0.05, d - HALT)));
    return out;
  }

  private leave(near: Ahead, v: number, how: How, q: number, out: JumpStep): JumpStep {
    const { high, deep } = heightOf(near.f, this.size, this.down);
    const jump = how === 'clean' ? { ...near.jump } : takeOff(high, deep, v, how, near.d);
    // A tidy jump keeps its pace; an early key costs a little of it, a knock more.
    const keep = how === 'clean' ? 0.92 + 0.08 * Math.max(0, q) : how === 'touch' ? 0.86 : 0.76;
    this.air = { f: near.f, back: near.back, jump, how, t: 0, keep };
    this.heard = null;
    this.last = q;
    out.want = v;
    out.rate = 0;
    out.event = 'off';
    return out;
  }

  private fly(dt: number, v: number, input: JumpInput, out: JumpStep): JumpStep {
    const a = this.air!;
    this.near = null; // (looked for again once it is down)
    a.t += dt;
    out.want = v;
    out.rate = 0;
    out.turn = -input.steer * 0.6 * 1.2; // in the air it hardly turns
    out.height = riseAt(a.jump, a.t);
    if (a.t >= a.jump.time) {
      this.air = null;
      out.want = v * a.keep;
      out.rate = 1e3;
      out.event = 'land';
    }
    return out;
  }
}
