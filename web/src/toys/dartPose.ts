import * as THREE from 'three';
import { ahead, right, type BoardPlace } from '../../shared/toyPlaces.mjs';
import type { AtPlay, PlayHand } from './held';

/**
 * How someone throws darts (toys/darts.ts): side-on at the line with the right foot before, the dart up beside the eye,
 * drawn back by the forearm alone, thrown, the hand going on after it; the next one out of the left hand. And at the
 * board, the darts pulled out one by one. Given as where the hands are in the world, for the figure (net/swat.ts PLAY).
 */

/** Of a hand: m ahead of the feet to the board, to the right and over the floor; the way it points, its palm (the same three), the fingers. */
interface Key {
  at: readonly [number, number, number];
  along: readonly [number, number, number];
  palm: readonly [number, number, number];
  elbow: readonly [number, number, number];
  curl: readonly [number, number, number, number, number];
}
const PINCH = [0.72, 0.62, 0.62, 0.5, 0.45] as const;
const ELBOW = [0.5, 0.2, 1.05] as const;
/** Up beside the eye; drawn back to it; the dart leaving the hand; the hand gone on after it; at the left hand for the next dart. */
const READY: Key = { at: [0.34, 0.11, 1.57], along: [0.28, -0.05, 0.95], palm: [0.3, -0.95, 0], elbow: ELBOW, curl: PINCH };
const BACK: Key = { at: [0.21, 0.16, 1.585], along: [-0.22, -0.02, 0.97], palm: [0.3, -0.95, 0], elbow: ELBOW, curl: PINCH };
const RELEASE: Key = { at: [0.5, 0.05, 1.64], along: [0.75, -0.08, 0.66], palm: [0.25, -0.9, -0.3], elbow: ELBOW, curl: [0.45, 0.4, 0.42, 0.45, 0.45] };
const THROUGH: Key = { at: [0.77, 0.01, 1.5], along: [0.96, -0.12, -0.24], palm: [-0.2, -0.75, -0.6], elbow: ELBOW, curl: [0.15, 0.12, 0.14, 0.2, 0.26] };
const TAKE: Key = { at: [0.19, 0.02, 1.13], along: [0.55, -0.8, 0.1], palm: [-0.3, -0.3, -0.9], elbow: [-0.05, 0.6, 1.0], curl: PINCH };
/** The left hand before the belly, the other darts in it. */
const HOLD: Key = { at: [0.14, -0.13, 1.1], along: [0.5, 0.75, 0.3], palm: [-0.55, 0.3, 0.75], elbow: [-0.2, -0.7, 0.9], curl: [0.75, 0.7, 0.72, 0.75, 0.75] };

/** s: the arm forward until the dart leaves it, on after it, the next dart taken, up again */
export const OUT = 0.1;
const ON = 0.25;
const STAY = 0.46;
const NEXT = 0.72;
export const AGAIN = 1.02;
/** Side-on: how far the figure faces to the left of the board (rad); the chest turned back to it; leaning to it */
export const SIDE = 0.8;
const TWIST = -0.16;
const LEAN = 0.09;
/** Where the feet stand (m ahead, to the right): the left, the right */
const FEET = [[-0.3, -0.16], [0.07, 0.05]] as const;

const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

const newHand = (): PlayHand & { prop: THREE.Object3D } => ({
  w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: PINCH, prop: new THREE.Object3D(),
});

/** One player at the board, as their figure stands there. */
export class Thrower {
  readonly left = newHand();
  readonly right = newHand();
  readonly pose: AtPlay = { yaw: 0, hands: [this.left, this.right], lean: [0, 0], twist: 0, feet: null };
  /** How far the dart is drawn back (0 to 1) */
  draw = 0;
  /** s since the arm went forward (below 0: about to); far past AGAIN: at rest */
  since = 99;
  /** Darts they still hold, the one in the right hand too */
  darts = 0;
  /** Pulling a dart out: where it is (world), and how far the hand has gone to it (0 to 1); null: not at the board */
  grab: { at: THREE.Vector3; k: number } | null = null;
  /** Up at the line (1) or walking and waiting (0), eased */
  private up = 0;
  private reach = 0;
  private holding = 0;
  private moving = 0;
  private was: [number, number] | null = null;
  private readonly A: [number, number];
  private readonly R: [number, number];
  private readonly key: { at: number[]; along: number[]; palm: number[]; elbow: number[]; curl: [number, number, number, number, number] } = { at: [0, 0, 0], along: [0, 0, 0], palm: [0, 0, 0], elbow: [0, 0, 0], curl: [0, 0, 0, 0, 0] };
  private readonly feet: [[number, number], [number, number]] = [[0, 0], [0, 0]];

  constructor(b: BoardPlace) {
    this.A = ahead(b.yaw);
    this.R = right(b.yaw);
  }

  /** The dart in the right hand shows. */
  get armed(): boolean {
    return this.right.w > 0.3 && this.darts > 0 && !this.grab && (this.since < OUT || this.since > NEXT - 0.06);
  }

  /** Ready to draw back. */
  get ready(): boolean {
    return this.since > AGAIN && this.up > 0.9 && this.darts > 0;
  }

  private put(out: THREE.Vector3, v: readonly number[], x = 0, y = 0, z = 0): THREE.Vector3 {
    return out.set(x + this.A[0] * v[0] + this.R[0] * v[1], y + v[2], z + this.A[1] * v[0] + this.R[1] * v[1]);
  }

  private mix(a: Key, b: Key, k: number): void {
    const o = this.key;
    for (const f of ['at', 'along', 'palm', 'elbow'] as const) for (let i = 0; i < 3; i++) o[f][i] = lerp(a[f][i], b[f][i], k);
    for (let i = 0; i < 5; i++) o.curl[i] = lerp(a.curl[i], b.curl[i], k);
  }

  /** One frame, standing at (x, z) on `floor`; `line`: at the line and it is their throw. `towards`: where the dart points. */
  step(dt: number, x: number, z: number, floor: number, line: boolean, towards: THREE.Vector3): AtPlay {
    const soft = (rate: number) => 1 - Math.exp(-dt * rate);
    const v = this.was && dt > 0 ? Math.hypot(x - this.was[0], z - this.was[1]) / dt : 0;
    this.was = [x, z];
    this.moving += (Math.min(1, v / 0.7) - this.moving) * soft(10);
    this.since += dt;
    const last = this.darts <= 0 && this.since > STAY;
    this.up += ((line && !last ? 1 : 0) * (1 - this.moving) - this.up) * soft(line ? 6 : 8);
    this.reach += ((this.grab ? 1 : 0) - this.reach) * soft(12);
    this.holding += ((this.darts > 1 || (this.darts > 0 && this.since < NEXT) || this.reach > 0.5 ? 1 : 0) - this.holding) * soft(6);

    // The right hand.
    const s = this.since;
    if (s < 0) this.mix(READY, BACK, Math.max(this.draw, ease(1 + s / 0.2)));
    else if (s < OUT) this.mix(BACK, RELEASE, (s / OUT) ** 1.6);
    else if (s < ON) this.mix(RELEASE, THROUGH, ease((s - OUT) / (ON - OUT)));
    else if (s < STAY || this.darts <= 0) this.mix(THROUGH, THROUGH, 0);
    else if (s < NEXT) this.mix(THROUGH, TAKE, ease((s - STAY) / (NEXT - STAY)));
    else if (s < AGAIN) this.mix(TAKE, READY, ease((s - NEXT) / (AGAIN - NEXT)));
    else this.mix(READY, BACK, ease(this.draw));
    const r = this.right;
    this.put(r.at, this.key.at, x, floor, z);
    this.put(r.along, this.key.along);
    this.put(r.palm, this.key.palm);
    this.put(r.elbow, this.key.elbow, x, floor, z);
    r.curl = this.key.curl;
    r.w = Math.max(this.up, this.reach);
    if (this.grab) {
      // At the board: to the dart, round it, and back with it to the other hand.
      const k = ease(this.grab.k);
      const to = _v.copy(this.grab.at);
      this.put(_w, [-0.085, 0.02, -0.03]);
      r.at.lerp(to.add(_w), k);
      if (k < 1) r.at.lerp(this.put(_w, TAKE.at, x, floor, z), 1 - k);
      r.along.lerp(this.put(_w, [0.9, -0.2, 0.25]), k);
      r.palm.lerp(this.put(_w, [0.1, -0.8, -0.5]), k);
      this.put(r.elbow, [0.1, 0.5, 0.9], x, floor, z);
    }
    // The dart in it, its point to where it goes: the flight behind.
    _v.copy(r.prop.position).sub(towards).normalize();
    r.prop.quaternion.setFromUnitVectors(_z, _v);

    // The left hand with the other darts, their points up out of it.
    const l = this.left;
    this.put(l.at, HOLD.at, x, floor, z);
    this.put(l.along, HOLD.along);
    this.put(l.palm, HOLD.palm);
    this.put(l.elbow, HOLD.elbow, x, floor, z);
    l.curl = HOLD.curl;
    l.w = this.holding * Math.max(this.up, 0.75 * this.reach, 0.8 * (1 - this.moving)) * (1 - 0.6 * this.moving);
    this.put(_v, [-0.5, -0.1, -0.85]).normalize();
    l.prop.quaternion.setFromUnitVectors(_z, _v);

    const p = this.pose;
    const lean = LEAN * this.up + (s > 0 && s < STAY ? 0.035 * this.up : 0) + 0.1 * this.reach;
    p.lean = [this.A[0] * lean, this.A[1] * lean];
    p.twist = TWIST * this.up;
    const stand = line && this.moving < 0.25;
    if (stand) for (const i of [0, 1] as const) this.feet[i] = [x + this.A[0] * FEET[i][0] + this.R[0] * FEET[i][1], z + this.A[1] * FEET[i][0] + this.R[1] * FEET[i][1]];
    p.feet = stand ? this.feet : null;
    return p;
  }
}
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
