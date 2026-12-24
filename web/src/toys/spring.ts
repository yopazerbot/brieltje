/**
 * A trampoline's mat with one jumper on it (the drawing: toys/mats.ts; who is on which: toys/toys.ts). Pure, for the
 * tests (spring.test.mjs).
 *
 * Going down it is a spring: it sinks further the faster you come. At the lowest point it is settled how fast you leave:
 * holding jump you go a little higher each time, up to a ceiling; pressing it just as the mat is at its lowest gives
 * a bit more than holding it does; doing nothing you bounce lower each time and end up standing. On the way up the
 * spring is as stiff as it takes for exactly that speed, so a bounce is the same at any frame rate.
 */

const G = 9.81;

/** The mat: its radius and height (m), its spring (1/s2, for a body's weight), as deep as it can go over the ground (m). */
export const MAT = { r: 1.36, top: 0.9, k: 130, deepest: 0.78 };
/**
 * What you leave with (m/s) of what you came with: holding jump `keep` of it and `push`, `most` at most (2.1 m high);
 * pressed within `window` s of the lowest point `timed` more, up to `best` (2.5 m); without jump `die` of it, and under
 * `stay` you stay on the mat. `dip`: how fast the knees push down for the first jump.
 */
export const BOUNCE = { keep: 0.86, push: 1.9, most: 6.4, window: 0.11, timed: 0.5, best: 7, die: 0.62, stay: 1.5, dip: 1.6 };
/** How deep you stand in it (m). */
export const REST = G / MAT.k;
/** The longest step taken at once (s) */
const STEP = 1 / 480;

export class Spring {
  /** m under the mat's own height, and m/s down */
  y = 0;
  v = 0;
  /** Its lowest point has been: on the way up, this stiff (1/s2) and out at this speed */
  private up: { k: number; out: number } | null = null;
  /** Down with (m/s), for what you leave with */
  private came = 0;
  /** Standing: the spring's own swing dies out */
  private standing = false;
  private clock = 0;
  private pressed = -1;
  /** The last lowest point was met by a press just then */
  timed = false;

  /** Onto it at `speed` m/s down. */
  land(speed: number): void {
    Object.assign(this, { y: 0, v: Math.max(0, speed), came: Math.max(0, speed), up: null, standing: speed < 0.8, pressed: -1, timed: false });
  }

  /** At its lowest, or nearly: the moment to press. */
  get low(): boolean {
    return !this.standing && this.v < 1.2 && this.y > REST * 1.5;
  }

  /** One frame: `held`, `press`: jump. Returns the speed up (m/s) with which it lets go of you, 0 while it has you. */
  step(dt: number, held: boolean, press: boolean): number {
    if (press) this.pressed = this.clock;
    if (this.standing && (press || held) && this.y >= REST * 0.5) {
      // The first jump: the knees push the mat down.
      this.standing = false;
      this.v = this.came = BOUNCE.dip;
      this.up = null;
    }
    for (let left = Math.min(dt, 0.1); left > 1e-9; left -= STEP) {
      const h = Math.min(left, STEP);
      this.clock += h;
      const k = this.up ? this.up.k : MAT.k;
      this.v += (G - k * this.y - (this.standing ? 6 * this.v : 0)) * h;
      this.y += this.v * h;
      if (this.standing) continue;
      if (!this.up && (this.v <= 0 || this.y >= MAT.deepest)) this.turn(held);
      if (this.up && !this.standing && this.y <= 0) {
        const { out } = this.up;
        this.y = 0;
        this.v = -out;
        this.up = null;
        return out;
      }
    }
    return 0;
  }

  /** The lowest point: how fast you go out. */
  private turn(held: boolean): void {
    this.y = Math.min(this.y, MAT.deepest);
    this.v = 0;
    this.timed = this.clock - this.pressed < BOUNCE.window;
    const jump = held || this.timed;
    let out = jump ? Math.min(BOUNCE.most, this.came * BOUNCE.keep + BOUNCE.push) : Math.min(BOUNCE.most, this.came) * BOUNCE.die;
    if (this.timed) out = Math.min(BOUNCE.best, out + BOUNCE.timed);
    if (!jump && out < BOUNCE.stay) {
      this.standing = true;
      return;
    }
    this.up = { k: (out * out + 2 * G * this.y) / (this.y * this.y), out };
  }
}

/** How high a jump at `v` m/s goes (m). */
export const heightOf = (v: number): number => (v * v) / (2 * G);

/**
 * The mat's shape with someone `depth` m deep in it at (px, pz) from its middle: how far (x, z) hangs down (m). Straight
 * lines from the rim to the feet, rounded at the feet. (The same in the shader: toys/mats.ts.)
 */
export function sagAt(x: number, z: number, px: number, pz: number, depth: number, r = MAT.r): number {
  const [dx, dz] = [x - px, z - pz];
  const d = Math.hypot(dx, dz);
  if (x * x + z * z >= r * r) return 0;
  if (d < 1e-4) return depth;
  // From the feet through (x, z) to the rim.
  const [ux, uz] = [dx / d, dz / d];
  const b = px * ux + pz * uz;
  const rim = -b + Math.sqrt(Math.max(0, b * b - (px * px + pz * pz - r * r)));
  const t = Math.min(1, d / Math.max(1e-4, rim));
  return depth * (1 - t) * (1 + 0.35 * t) * (1 - 0.12 * Math.exp(-(t * t) / 0.01));
}
