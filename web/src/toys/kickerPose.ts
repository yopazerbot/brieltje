import * as THREE from 'three';
import { OWN, RODS, type KickerTable } from '../../shared/kicker.mjs';
import type { AtPlay, PlayHand } from './held';
import { GRIP, gripFrom, RODS_AT } from './kickerLook';

/**
 * How someone stands at the table football (toys/kicker.ts): a foot ahead, leaning over the edge, each hand round the
 * handle of a rod. The hands go with the rods as these slide, the wrists turn with them, and when the ball gets past they
 * let go of one pair and take the other. Given as where the hands are in the world, for the figure (net/swat.ts PLAY).
 */

/** Where the table stands (world) and how it is turned. */
export interface Spot {
  x: number;
  z: number;
  yaw: number;
  floor: number;
}
/** On the table's own plan: where red stands, between its rods, and how far from the table's middle; blue is its mirror image */
export const STAND = [-0.17, 0.96] as const;
/** s to take the other pair; m the hands come up between them */
const CHANGE = 0.17;
const LIFT = 0.05;
/** The body bends over the table: this far (rad) with its hands this far from the table's middle (m), so much more for each m they go in, no less and no more than; and towards the pair it holds, for each m that is aside */
const BEND = { rad: 0.44, at: 0.6, more: 1.25, least: 0.24, most: 0.72 };
const ASIDE = 0.6;
/** Of the rod's turn that the wrist makes, and the most it does (rad) */
const WRIST = 0.7;
const TURN = 1.05;
/** m the hand is back from the handle's middle, and how far its fingers are closed (held.ts curl) */
const BACK = 0.02;
const FIST = 1.6;

/** From the table's plan, as the one on `side` sees it (their own rods from left to right, they at +z), to the world. */
export function toWorld(s: Spot, side: number, x: number, z: number): [number, number] {
  const d = side ? -1 : 1;
  const c = Math.cos(s.yaw) * d, n = Math.sin(s.yaw) * d;
  return [s.x + x * c + z * n, s.z - x * n + z * c];
}
/** Where a player of that side stands (world). */
export const placeOf = (s: Spot, side: number): [number, number] => toWorld(s, side, STAND[0], STAND[1]);
/** The way they look (a camera's yaw). */
export const faceOf = (s: Spot, side: number): number => (side ? s.yaw + Math.PI : s.yaw);

const newHand = (): PlayHand => ({ w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] });

/** One player at the rods. */
export class KickerPlayer {
  readonly left = newHand();
  readonly right = newHand();
  readonly pose: AtPlay = { yaw: 0, hands: [this.left, this.right], lean: [0, 0], twist: 0, feet: null, drop: 0, level: 0.35 };
  /** At the table with both hands (0 to 1), eased */
  at = 0;
  /** The pair they hold and held before, and how far they are from the one to the other */
  private pair = -1;
  private was = 1;
  private gone = 1;
  private bend = BEND.rad;
  private aside = 0;
  private turned: [number, number] = [0, 0];
  private readonly feet: [[number, number], [number, number]] = [[0, 0], [0, 0]];

  /** One frame, standing at (x, z) on `floor`; `there`: at their place, so the hands may take the rods. */
  step(dt: number, x: number, z: number, spot: Spot, w: KickerTable, side: number, there: boolean): AtPlay {
    const k = (rate: number) => 1 - Math.exp(-dt * rate);
    const now = w.h[side];
    if (this.pair < 0) this.pair = this.was = now;
    if (now !== this.pair) {
      // Turned back on the way: from where they are.
      this.gone = 1 - this.gone;
      this.was = this.pair;
      this.pair = now;
    }
    this.gone = Math.min(1, this.gone + dt / CHANGE);
    this.at += ((there ? 1 : 0) - this.at) * k(there ? 8 : 12);
    const p = this.pose;
    const face = faceOf(spot, side);
    const g = this.gone * this.gone * (3 - 2 * this.gone);
    const over = Math.sin(Math.PI * g) * (this.was === this.pair ? 0 : 1);
    const dir = side ? -1 : 1;
    let [mx, mz] = [0, 0];
    [this.left, this.right].forEach((h, j) => {
      const at = (pair: number): [number, number, number] => {
        const i = OWN[side][2 * pair + j];
        return [dir * RODS[i].x, gripFrom(i) + GRIP.long * 0.52 + dir * w.s[i], dir * w.a[i]];
      };
      const [a, b] = [at(this.was), at(this.pair)];
      const [hx, hz] = [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g];
      mx += b[0] / 2;
      mz += b[1] / 2;
      // The wrist goes with the rod, as far as it can; the rest slips through the hand.
      const to = Math.max(-TURN, Math.min(TURN, (a[2] + (b[2] - a[2]) * g) * WRIST)) * (1 - over);
      this.turned[j] += (to - this.turned[j]) * k(38);
      this.hold(h, j, spot, side, hx, spot.floor + RODS_AT + LIFT * over, hz, this.turned[j], over);
      h.w = this.at;
    });
    // Over the edge as far as the hands go in, and towards the pair they hold.
    const c = Math.cos(face), s = Math.sin(face);
    this.bend += (Math.max(BEND.least, Math.min(BEND.most, BEND.rad + (BEND.at - mz) * BEND.more)) - this.bend) * k(7);
    this.aside += ((mx - STAND[0]) * ASIDE - this.aside) * k(7);
    const [lx, lz] = [this.aside * this.at, -this.bend * this.at];
    p.lean = [lx * c + lz * s, -lx * s + lz * c];
    p.twist = -0.5 * this.aside * this.at;
    p.drop = (0.02 + 0.05 * this.bend) * this.at;
    p.yaw = face;
    const foot = (ax: number, az: number): [number, number] => [x + ax * c + az * s, z - ax * s + az * c];
    this.feet[0] = foot(-0.13, -0.16);
    this.feet[1] = foot(0.15, 0.15);
    p.feet = this.at > 0.2 ? this.feet : null;
    return p;
  }

  /** A hand round a handle: from above and a little from outside, the knuckles over it, turned with it by `a`. */
  private hold(h: PlayHand, j: number, spot: Spot, side: number, x: number, y: number, z: number, a: number, open: number): void {
    const out = j ? 1 : -1; // the right hand's outside is to the right
    const face = faceOf(spot, side);
    const c = Math.cos(face), s = Math.sin(face);
    const world = (v: THREE.Vector3, vx: number, vy: number, vz: number) => v.set(vx * c + vz * s, vy, -vx * s + vz * c);
    const [wx, wz] = toWorld(spot, side, x, z);
    h.at.set(wx, y, wz);
    // Turned about the rod: feet towards +x is a turn the way x goes to y.
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const about = (v: THREE.Vector3, vx: number, vy: number, vz: number) => world(v, vx * ca - vy * sa, vx * sa + vy * ca, vz).normalize();
    about(h.along, -out * 0.83, -0.31, -0.46);
    about(h.palm, -out * 0.35, -0.93, 0.05);
    h.at.addScaledVector(h.along, -BACK); // the handle in the hollow of the fingers
    const [ex, ez] = toWorld(spot, side, x + out * 0.22, z + 0.42);
    h.elbow.set(ex, spot.floor + 0.98, ez);
    const fist = FIST * (1 - 0.6 * open);
    h.curl = [Math.min(0.95, fist), fist, fist, fist, fist];
  }
}
