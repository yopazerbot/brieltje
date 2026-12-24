import { MAT } from './spring';
import { SEAT } from './swingArc';

/** Which mat or seat a point is on (toys/toys.ts). Pure, for the tests (where.test.mjs). */

export interface Spot {
  x: number;
  /** The ground's height there */
  y: number;
  z: number;
  /** The frame's turn: its beam along x, its seats swinging along z at 0 */
  yaw: number;
}

/** m from the middle: on the mat, not yet on the pad round it; and the pad's own edge, the block you climb onto. */
export const EDGE = 1.3;
export const PAD = 1.55;

/** The mat (x, z) is over, within `r` m of its middle; -1: none. */
export function matUnder(mats: readonly Spot[], x: number, z: number, r = EDGE): number {
  for (let i = 0; i < mats.length; i++) {
    const [dx, dz] = [x - mats[i].x, z - mats[i].z];
    if (dx * dx + dz * dz < r * r) return i;
  }
  return -1;
}

/** How far the pad's edge is from (x, z), the way `yaw` looks (m); Infinity when that way misses it. */
export function padAhead(m: Spot, x: number, z: number, yaw: number): number {
  const [dx, dz] = [m.x - x, m.z - z];
  const along = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
  const off2 = dx * dx + dz * dz - along * along;
  return along > 0 && off2 < PAD * PAD ? along - Math.sqrt(PAD * PAD - off2) : Infinity;
}

/** Feet at `y` over mat `m`: how far they are over its rim (m; below 0 in it). */
export const overMat = (m: Spot, y: number): number => y - m.y - MAT.top;

/** The angle (rad, + towards the frame's +z) at which seat `s` would be at (x, y, z), or null when that is off its arc. */
export function onSeat(s: Spot, x: number, y: number, z: number, near = 0.12): number | null {
  const [dx, dz] = [x - s.x, z - s.z];
  if (dx * dx + dz * dz > 4) return null;
  const [c, n] = [Math.cos(s.yaw), Math.sin(s.yaw)];
  const f = dx * n + dz * c;
  const h = s.y + SEAT.beam - y;
  if (h < 0.2 || Math.abs(dx * c - dz * n) > near || Math.abs(Math.hypot(f, h) - SEAT.L) > near) return null;
  return Math.atan2(f, h);
}

/** Where seat `s` is at angle `a`: its top's middle. */
export function seatAt(s: Spot, a: number): [number, number, number] {
  const f = Math.sin(a) * SEAT.L;
  return [s.x + Math.sin(s.yaw) * f, s.y + SEAT.beam - Math.cos(a) * SEAT.L, s.z + Math.cos(s.yaw) * f];
}

const G = 9.81;
/**
 * Turning over in the air (crouch over a trampoline): `most` s for one turn, `quick` when there is time for two; none
 * with less than `least` s to go before the mat, and done `spare` s before it.
 */
export const FLIP = { most: 0.8, quick: 0.6, least: 0.55, spare: 0.07 };

/** How long a turn takes, begun `h` m over the mat going up at `vy` m/s; 0: no time for one. */
export function flipTime(h: number, vy: number): number {
  const left = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * G * Math.max(0, h)))) / G - FLIP.spare;
  if (left < FLIP.least) return 0;
  return left >= 2 * FLIP.quick ? FLIP.quick : Math.min(FLIP.most, left);
}

/** How far round (rad) at `t` s of a turn that takes `len` s: tucked in quickly, opened out at the end. */
export function flipAngle(t: number, len: number): number {
  const k = Math.max(0, Math.min(1, t / len));
  return Math.PI * 2 * (k * k * (3 - 2 * k) * 0.55 + k * 0.45);
}
