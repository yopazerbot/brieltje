/**
 * What hangs loose on a body and has a weight of its own: a pack, the pouches on a belt, a tail of hair, a coat's hem. Each is
 * a weight on a spring at its place on the body, worked out in the world: the body goes, the weight follows a moment later,
 * goes a little past and comes to rest. So no list of what the body may be doing: a stride, a stop, a turn on the spot, a
 * jump and a landing all come out of how the place itself moves (net/looseGear.ts puts it on the figures).
 *
 * The numbers are a real thing's. A tail of hair is a pendulum: a third of a metre swings a little over once a second, which
 * is why it goes from side to side on every runner (J. B. Keller, "Ponytail motion", 2010). A pack on tight straps gives
 * a few centimetres and is back within half a second. Nothing here is soft: no body part has one, only cloth, hair and gear.
 */
export interface Hangs {
  /** How fast it swings by itself (rad/s), and how soon that dies out (1: it never goes past). */
  w: number;
  damp: number;
  /** Up and down it is held so many times as stiffly: straps carry it, a tail of hair doesn't get longer. */
  up: number;
  /** How much the air holds it back (1/s): a tail trails behind a runner, a pack doesn't. */
  air: number;
  /** As far as it ever goes (m). */
  most: number;
}
export const PACK: Hangs = { w: 17, damp: 0.33, up: 1.5, air: 0, most: 0.032 };
export const POUCH: Hangs = { w: 21, damp: 0.3, up: 1.2, air: 0, most: 0.018 };
export const HOLSTER: Hangs = { w: 24, damp: 0.34, up: 1.3, air: 0, most: 0.018 };
export const AERIAL: Hangs = { w: 27, damp: 0.12, up: 1, air: 0.4, most: 0.045 };
/**
 * A tail of hair `long` m long, a rod on a string and a little stiffer: the longer, the slower and the further it swings. With
 * its lower half it goes 26 degrees at most, so with a runner's lean it never stands out level, and half a second later it hangs.
 */
export const tailOf = (long: number): Hangs => ({ w: 1.25 * Math.sqrt((1.5 * 9.81) / long), damp: 0.5, up: 1.6, air: 0.7, most: 0.3 * long });
/** Its lower half, on the end of the upper one. */
export const tipOf = (long: number): Hangs => ({ w: 2 * Math.sqrt((1.5 * 9.81) / long), damp: 0.4, up: 1.6, air: 0.7, most: 0.14 * long });
export const HEM: Hangs = { w: 11.5, damp: 0.34, up: 1.5, air: 0.35, most: 0.034 };
/** A trouser leg's end. */
export const LEG: Hangs = { w: 24, damp: 0.42, up: 2.5, air: 0.6, most: 0.016 };

/** A step of the spring (s), and the longest time without one after which it hangs still again. */
const STEP = 1 / 120, LOST = 0.25;
/** Faster than this (m/s) nothing moves by itself: it was put somewhere else. */
const PUT = 90;
/** The spring itself is let go this many times as far as shows: past it, it is stopped dead. */
const ROOM = 2;

export class Sway {
  /** How far it is from its place (m, in the world: x, y up, z). */
  x = 0;
  y = 0;
  z = 0;
  /** Its own speed in the world. */
  private readonly v = [0, 0, 0];
  private readonly at = [NaN, NaN, NaN];
  readonly how: Hangs;
  constructor(how: Hangs) {
    this.how = how;
  }

  /** It hangs still, and goes with the body from here. */
  afresh(): void {
    this.x = this.y = this.z = 0;
    this.at[0] = NaN;
  }

  /** `dt` s later its place on the body is at x, y, z. */
  step(dt: number, x: number, y: number, z: number): void {
    if (!(dt > 0)) return;
    const { at, v, how } = this;
    const gx = (x - at[0]) / dt, gy = (y - at[1]) / dt, gz = (z - at[2]) / dt; // how fast its place goes
    at[0] = x;
    at[1] = y;
    at[2] = z;
    if (!(dt <= LOST && gx * gx + gy * gy + gz * gz < PUT * PUT)) {
      this.x = this.y = this.z = 0;
      v[0] = NaN; // it has the body's speed from the next step on
      return;
    }
    if (Number.isNaN(v[0])) (v[0] = gx), (v[1] = gy), (v[2] = gz);
    const n = Math.ceil(dt / STEP - 1e-6), h = dt / n, k = how.w * how.w, c = 2 * how.damp * how.w;
    for (let i = 0; i < n; i++) {
      v[0] -= (k * this.x + c * (v[0] - gx) + how.air * v[0]) * h;
      v[1] -= (k * how.up * this.y + c * (v[1] - gy) + how.air * v[1]) * h;
      v[2] -= (k * this.z + c * (v[2] - gz) + how.air * v[2]) * h;
      this.x += (v[0] - gx) * h;
      this.y += (v[1] - gy) * h;
      this.z += (v[2] - gz) * h;
    }
    const far = Math.hypot(this.x, this.y, this.z), end = how.most * ROOM;
    if (far > end) {
      // At the end of what it is held by: it stays there, and goes at the body's speed.
      const s = end / far;
      this.x *= s;
      this.y *= s;
      this.z *= s;
      v[0] = gx;
      v[1] = gy;
      v[2] = gz;
    }
  }

  /** What of it shows: ever less of ever more, never past `most`. */
  get shows(): number {
    const far = Math.hypot(this.x, this.y, this.z);
    return far > 1e-6 ? (this.how.most * Math.tanh(far / this.how.most)) / far : 1;
  }
}
