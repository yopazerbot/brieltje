/**
 * The sums of your own drop, apart from the drawing and the sound so the tests can check them (dropFrame.test.mjs).
 *
 * How it is framed (world/dropView.ts): which point the camera turns round and from how far. The figure is in the
 * middle of the picture in the free fall, near enough to see it move, and further off the faster it goes; under the
 * canopy the figure and the canopy together are, so the canopy is whole in view; for the touchdown the camera comes down
 * and closer to the figure again.
 */

/** The point filmed, over your feet, and how far the camera is from it (m). */
export interface Framing {
  height: number;
  dist: number;
}

const FALL: Framing = { height: 1.0, dist: 2.9 };
/** This much further off (m) at full speed across the ground (a track), and down it (a dive) */
const FAST = { across: 0.45, down: 0.75 };
/** As near as holds the whole canopy, in a turn too (measured on the model: dropFrame.test.mjs) */
const CANOPY: Framing = { height: 3.45, dist: 5.15 };
const LANDING: Framing = { height: 1.2, dist: 3.8 };
/** From this high (m over the ground) down to the ground the canopy's framing becomes the landing's. */
const LANDING_FROM = 14;
/** Looking further down than this under the canopy (rad), the camera follows only this share: over the canopy it would hide you. */
const DOWN = -0.3;
const LEVEL = 0.45;

export const ease = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

/**
 * `open`: how far the canopy is open (0 to 1); `air`: m over the ground; `aspect`: the picture's width over its height;
 * `across`, `down`: how fast it goes, of the most in a track (0 to 1) and in a dive (0 to 1, over a flat fall).
 */
export function framing(open: number, air: number, aspect = 1.6, across = 0, down = 0): Framing {
  const high = ease(air / LANDING_FROM);
  // A narrower picture (a phone held upright) needs more distance for the canopy's width.
  const narrow = Math.min(2.3, Math.max(1, 1.32 / Math.max(0.3, aspect)));
  return {
    height: lerp(FALL.height, lerp(LANDING.height, CANOPY.height, high), open),
    dist: lerp(FALL.dist + FAST.across * ease(across) + FAST.down * ease(down), lerp(LANDING.dist, CANOPY.dist * narrow, high), open),
  };
}

/** The angle the camera films from for where you look (`pitch`, rad, down is negative). */
export function filmedFrom(pitch: number, open: number): number {
  return pitch < DOWN ? DOWN + (pitch - DOWN) * lerp(1, LEVEL, open) : pitch;
}

/** The higher of the two, rounded off over `soft` m where they meet, so a camera held off the ground isn't stopped with a jerk. */
export function softMax(a: number, b: number, soft: number): number {
  const h = Math.max(0, soft - Math.abs(a - b)) / soft;
  return Math.max(a, b) + h * h * soft * 0.25;
}

/** What you hear (world/dropSound.ts): the wind's loudness and pitch (Hz) for a speed through the air of `v` m/s, and the cloth's flutter (0 to 1). */
export function windFor(v: number, open: number, steer: number): { low: number; high: number; pitch: number; flutter: number } {
  const s = Math.max(0, Math.min(1.25, v / 12));
  return {
    low: 0.3 * s * s * (1 - 0.45 * open),
    high: 0.1 * s * s * s * (1 - 0.8 * open),
    pitch: 260 + 620 * s,
    flutter: open * (0.05 + 0.06 * Math.min(1, Math.abs(steer))),
  };
}
