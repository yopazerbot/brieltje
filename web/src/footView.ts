/**
 * The sums of the third-person view on foot (world/footCam.ts), apart from the drawing so they can be tested: where the
 * camera goes for what you are doing, how far it may back off, and which way your figure faces.
 */

/** How the camera frames you: m behind, m to the side of you, m over your eyes. */
export interface Frame {
  dist: number;
  side: number;
  lift: number;
}

/**
 * You are in the middle, as open-world games film you on foot: straight behind you and looking over your head, so the
 * crosshair is clear of you with a gun too (Yoshi, 16 Dec 2026: off to one side all the time "feels wrong"). Only aiming
 * moves it over the shoulder, close by. Running and flying back off.
 */
export const FRAMES = {
  free: { dist: 3.2, side: 0, lift: 0.32 },
  armed: { dist: 3, side: 0, lift: 0.34 },
  aim: { dist: 1.3, side: 0.5, lift: 0 },
  down: { dist: 3.6, side: 0, lift: 0.5 },
} as const satisfies Record<string, Frame>;

export interface Doing {
  alive: boolean;
  armed: boolean;
  aiming: boolean;
  flying: boolean;
  /** m/s over the ground */
  speed: number;
  /** A phone's small screen: a little closer */
  touch: boolean;
}

export function frameFor(d: Doing): Frame {
  const f = !d.alive ? FRAMES.down : d.aiming ? FRAMES.aim : d.armed ? FRAMES.armed : FRAMES.free;
  const fast = d.aiming || !d.alive ? 0 : Math.min(1, Math.max(0, (d.speed - 2) / 3));
  const back = (f.dist + fast * 0.4 + (d.flying && !d.aiming ? 0.9 : 0)) * (d.touch ? 0.92 : 1);
  return { dist: back, side: f.side, lift: f.lift };
}

/** The angle the short way round (-PI..PI). */
export const turnOf = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** A figure's turn under way (`facing`): its rate (rad/s), the way it turns to (NaN: none yet), and how long ago the keys asked for it (s). */
export interface Spin {
  v: number;
  to: number;
  since?: number;
}
/**
 * Turning to the way it walks, with `spin` (Yoshi, 19 Dec 2026; measured, turning round on the run the figure swung 30°
 * in the first frame, its fastest, and the body jumped against the legs): the turn speeds up and slows down into the new
 * way like a body with weight (critically damped, `SPIN` 1/s: most of a turn in about a quarter of a second, at most
 * about 18 rad/s turning round). Stopping, it finishes the turn it was in.
 *
 * With `wish` (the way the keys or the stick ask for, a yaw) it turns there at once, a little softer (`WISH`): people turn
 * first and then go. By where it went alone the body came a tenth of a second behind its own path, up to 35 degrees
 * crabwise, and turning round it braked to a stop first and then whipped about (Yoshi, 23 Dec 2026: "feels a bit weird").
 * The keys let go, it keeps that way while it glides to a stop (`GLIDE` s): along a wall or round a trampoline you push
 * against you glide aside, and the figure turned with it. It then stood with its shoulder to what you had walked up to,
 * and the jump key, which takes you up where it faces, only made it hop beside the trampoline.
 */
const SPIN = 16;
const WISH = 13;
const GLIDE = 0.5;
/** Turning right round it takes this much less, while the run is braked. */
const ROUND = 4.5;
/**
 * The way your figure faces (a camera's yaw): with a gun up or in the air, where you look; empty-handed the way you walk,
 * and standing still it stays as it was, so you can look at it from all sides.
 */
export function facing(was: number, look: number, vx: number, vz: number, withView: boolean, dt: number, spin?: Spin, wish: number | null = null): number {
  const moving = Math.hypot(vx, vz) > 0.35;
  if (spin && !withView) {
    spin.since = wish === null ? (spin.since ?? Infinity) + dt : 0;
    if (wish !== null) spin.to = wish;
    else if (moving && spin.since > GLIDE) spin.to = Math.atan2(-vx, -vz);
    else if (Number.isNaN(spin.to)) spin.to = was;
    let yaw = was;
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const w = wish === null ? SPIN : WISH - ROUND * Math.min(1, Math.max(0, (Math.abs(turnOf(spin.to - yaw)) - 1.6) / 1.2));
      const h = Math.min(left, 1 / 120);
      spin.v += (w * w * turnOf(spin.to - yaw) - 2 * w * spin.v) * h;
      yaw += spin.v * h;
    }
    return turnOf(yaw);
  }
  const want = withView ? look : moving ? Math.atan2(-vx, -vz) : was;
  const yaw = turnOf(was + turnOf(want - was) * (1 - Math.exp(-dt * (withView ? 18 : 11))));
  if (spin) Object.assign(spin, { v: dt > 0 ? turnOf(yaw - was) / dt : 0, to: yaw });
  return yaw;
}

/**
 * Onto a swing, a bench, a slide, a ladder or a game's place, which has a way of its own to face, and off it again: the
 * figure turns there within a third of a second (`ONTO` 1/s, critically damped). It flipped round in one picture, its
 * elbows at 13 m/s (measured 25 Dec 2026).
 */
const ONTO = 13;
export class Onto {
  private there = false;
  private off = 0;
  private t = 0;

  /** The way it faces now: `yaw` where it should, `there`: at such a place; `was`: a frame ago (NaN: it wasn't seen). */
  turn(yaw: number, there: boolean, was: number, dt: number): number {
    if (there !== this.there) {
      this.there = there;
      this.off = Number.isNaN(was) ? 0 : turnOf(was - yaw);
      this.t = 0;
    }
    this.t += dt;
    return turnOf(yaw + this.off * (1 + ONTO * this.t) * Math.exp(-ONTO * this.t));
  }
}

/**
 * Another player who turns round as a person does (net/moves.ts) faces as that body does, their gun with it: what their states
 * say comes in steps, and up to half a radian ahead of the body or behind it. Smoothly over to that, and back to the states.
 */
export class AsBody {
  private on = false;
  private t = 0; // since they went over to that, or back
  private gap = 0; // how far the body is off what the states say (past half way round it goes on, not the other way about)
  private rest = 0; // what is left of how they were before that, and how fast it changes
  private goes = 0;
  /** How far they are drawn off what their states say now (rad). */
  off = 0;
  private by = 0;

  /** The way they face now: `yaw` by their states, `body` as the body turns (null: it doesn't by itself). */
  turn(yaw: number, body: number | null, dt: number): number {
    if (dt <= 0) return turnOf(yaw + this.off);
    if ((body !== null) !== this.on) (this.on = !this.on), (this.t = this.gap = 0), (this.rest = this.off = turnOf(this.off)), (this.goes = this.by);
    this.t += dt;
    const e = Math.exp(-ONTO * dt), v = this.goes + ONTO * this.rest;
    this.rest = (this.rest + v * dt) * e;
    this.goes = (this.goes - ONTO * v * dt) * e;
    if (body !== null) this.gap += turnOf(body - yaw - this.gap);
    const off = this.rest + this.gap * (1 - (1 + ONTO * this.t) * Math.exp(-ONTO * this.t));
    this.by = (off - this.off) / dt;
    this.off = off;
    return turnOf(yaw + off);
  }
}

/**
 * How much of the way back (0..1) the camera can go: `free(k)` says whether the point at k is clear and in sight of you.
 * Looks from the far end first (nearly always clear), then halves in on where it stops being so.
 */
export function backOff(free: (k: number) => boolean, steps = 6): number {
  if (free(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < steps; i++) {
    const m = (lo + hi) / 2;
    if (free(m)) lo = m;
    else hi = m;
  }
  return lo;
}

/** What one press of the view key does: aiming from behind, the other shoulder; else the other view. */
export function viewKey(third: boolean, aiming: boolean, side: 1 | -1): { third: boolean; side: 1 | -1 } {
  return third && aiming ? { third, side: side === 1 ? -1 : 1 } : { third: !third, side };
}
