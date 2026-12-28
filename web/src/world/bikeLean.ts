/**
 * How a bike goes into a bend (Yoshi, 28 Dec 2026: "also improve biking dynamics"). Measured before: the turn came first
 * and the lean limped after it by a fifth of a second, the wrong way round; at 40 km/h the bars pulled a full g while the
 * bike lay over for 0.6 of one; and a tap on a key at that speed had it twitch at 20 degrees a second.
 *
 * On a real bike the lean is what turns it: the rider nudges the bars the other way for a moment, the bike tips in, the
 * bars follow into the bend, and the path with them; tan(lean) = speed x turn / g, no more and no less. So here: what the
 * keys ask for is how far into the bend (`Lean.tip`, a critically damped spring, so it never swings past), the path comes
 * a moment after it, and how sharp the sharpest bend is follows from the bars at a crawl and from the lean at speed
 * (`sharpest`). Quick at a walking pace, calm and wide at 40 km/h; let go, it rights itself.
 *
 * Plain numbers and no page: bikeLean.test.mjs.
 */
const G = 9.81;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const BEND = {
  /** m/s: up to the one a bike tips in as soon as at a walking pace, from the other as at a sprint (its kind's `tips`) */
  tipsAt: [3, 11],
  /** s the path comes after the lean */
  after: 0.045,
  /** rad the bars go the other way, for each 1/s it tips */
  counter: 0.011,
  /** rad: the bars at full lock, at a crawl; at speed less and less of it */
  lock: 0.6,
  /** A bank on the outside of a bend: the bars bite this much more for each metre it rises in one; and never over further than this (rad) */
  bank: 1.7,
  most: 1.25,
  /** m/s2 a bend at a sprint costs at full lean, and the speeds (m/s) from which and at which it does */
  scrub: 1.1,
  scrubAt: [7, 11],
} as const;

/** rad the bars turn at most at `v` m/s: sharp round a gate, steady along a road. */
export const lock = (v: number): number => BEND.lock / (1 + (Math.abs(v) / 3.5) ** 1.5);

/**
 * The sharpest bend a bike makes at `v` m/s (rad/s): what its bars give, and no more than it can lean for. `wb` m between
 * its axles, `lean` rad it goes over at most on good ground, `holds` the share of that the ground holds (bikeGround.ts),
 * `help` how the ground banks up on the outside of the bend (rise per metre, 0 or more).
 */
export function sharpest(v: number, wb: number, lean: number, holds = 1, help = 0): number {
  const u = Math.abs(v);
  const bars = (u / wb) * Math.tan(lock(u) * (1 + BEND.bank * help));
  return Math.min(bars, (G * Math.tan(Math.min(BEND.most, Math.atan(Math.tan(lean) * holds) + Math.atan(help)))) / Math.max(u, 1));
}

/** How soon someone else's bike leans as their states have it (1/s): they come twenty a second, and it must not show. */
export const AS_TOLD = [27, 27] as const;

/** The lean (rad) that goes with a turn of `rate` rad/s at `v` m/s; at a crawl the rider balances it. */
export const leanFor = (v: number, rate: number): number => Math.atan((v * rate) / G) * Math.min(1, Math.abs(v) / 1.5);

export class Lean {
  /** How far into the bend, -1 left .. 1 right of the sharpest one there is: the bike itself, and its path a moment later (someone else's: its lean, rad) */
  tip = 0;
  path = 0;
  /** How fast it tips over (1/s) */
  tips = 0;

  rest(): void {
    this.tip = this.path = this.tips = 0;
  }

  /** `dt` s with the keys or the stick at `ask` (-1 left .. 1 right), at `v` m/s. `slow`, `fast`: how soon it tips in at a walking pace and at a sprint (1/s). */
  step(dt: number, ask: number, v: number, [slow, fast]: readonly [number, number]): void {
    const w = slow + (fast - slow) * clamp((Math.abs(v) - BEND.tipsAt[0]) / (BEND.tipsAt[1] - BEND.tipsAt[0]), 0, 1);
    // (The exact step of a critically damped spring: the same at 30 and at 144 pictures a second.)
    const off = this.tip - ask, e = Math.exp(-w * dt), c = this.tips + w * off;
    this.tip = ask + (off + c * dt) * e;
    this.tips = (this.tips - w * c * dt) * e;
    this.path += (this.tip - this.path) * (1 - Math.exp(-dt / BEND.after));
  }

  /** The bars (rad, + to the left) at `v` m/s, turning `rate` rad/s (+ to the left) on `wb` m: into the bend, and first a touch the other way. */
  bars(v: number, rate: number, wb: number): number {
    const u = Math.max(Math.abs(v), 1.2);
    return clamp(Math.atan((rate * wb) / u) * (v < 0 ? -1 : 1) + this.tips * BEND.counter * clamp((u - 2) / 4, 0, 1), -BEND.lock, BEND.lock);
  }
}
