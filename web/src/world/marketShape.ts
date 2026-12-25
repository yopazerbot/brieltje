import { CHALET } from '../../shared/christmasMarket.mjs';

/**
 * A chalet of the Christmas market in numbers (m), in its own frame: its front along +z, the middle of the front wall on
 * the ground at the origin. For the light one (world/christmasMarket.ts, everywhere) and the one from close by
 * (world/marketGrow.ts, in a worker): the same outline, the same counters, the same lights. No three.js in here.
 */

export type V = [number, number, number];

export const W = CHALET.w;
export const D = CHALET.d;
/** Heights: the walls at the eaves, the ridge (halfway back), the counter's top, the opening's top, the floor. */
export const EAVE = 2.38;
export const RIDGE = 3.08;
export const COUNTER = 1.0;
export const OPEN_TOP = 2.04;
export const FLOOR = 0.12;
/** How far the roof reaches past the front, the back and the sides. */
export const OVER_FRONT = 0.42;
export const OVER_BACK = 0.15;
export const OVER_SIDE = 0.15;
export const PITCH = Math.atan2(RIDGE - EAVE, D / 2);
/** Where the music box stands on the last one's counter: along it and out of it (m). */
export const MUSIC_BOX = [0.13, -0.09] as const;
/** Where the sign stands on the roof, front to back (its face), and how high the front roof's shingles lie under it: its foot. */
export const SIGN_Z = 0.12;
export const signFoot = () => RIDGE + 0.03 + 0.065 / Math.cos(PITCH) - (SIGN_Z + D / 2) * Math.tan(PITCH);

/** The fir garland's lines: along the front eave, and up the front of each gable; from, to, and how far it hangs between. */
const LOW = EAVE - OVER_FRONT * Math.tan(PITCH) - 0.05, OUT = OVER_FRONT + 0.03, HALF = W / 2 + OVER_SIDE;
export const FRONT: { a: V; b: V; sag: number } = { a: [-HALF + 0.02, LOW, OUT], b: [HALF - 0.02, LOW, OUT], sag: 0.06 };
export const gable = (s: number): { a: V; b: V; sag: number } => ({ a: [s * (HALF + 0.03), LOW + 0.04, OUT - 0.03], b: [s * (HALF + 0.03), RIDGE - 0.02, -D / 2 + 0.05], sag: 0 });

/** Bulbs along a line from a to b, every 20 cm, sagging by `sag` between hooks a metre apart. */
function stringOf(a: V, b: V, sag: number): V[] {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(1, Math.round(length / 0.2)), hooks = Math.max(1, Math.round(length / 1.1));
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = i / n, u = (f * hooks) % 1;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * f];
  });
}
const by = ([x, y, z]: V, dx: number, dy: number, dz: number): V => [x + dx, y + dy, z + dz];
/** The strings of lights under the garland: up the left gable, up the right one, along the front. */
export function strings(): V[][] {
  const up = [-1, 1].map((s) => {
    const { a, b } = gable(s);
    return stringOf(by(a, s * 0.04, -0.06, 0), by(b, s * 0.04, -0.07, 0), 0.02);
  });
  return [...up, stringOf(by(FRONT.a, 0, -0.08, 0.04), by(FRONT.b, 0, -0.08, 0.04), 0.07)];
}
