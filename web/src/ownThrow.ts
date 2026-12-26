/**
 * Your own left arm as you throw a grenade, from your own eyes (Yoshi, 25 Dec 2026: "arm movement of charachters should be
 * better, also when they are holding things").
 *
 * Before, the gun dropped out of the view for a tenth of a second and a grenade came out of nowhere before your eyes. Now the
 * left hand lets go of the gun, comes up at the left with the grenade in it, throws it overarm and goes down across, back to
 * where it held; the right hand keeps the gun, a little lower meanwhile. In the time of the others' throw (net/swat.ts THROW).
 *
 * Only drawn. The grenade flies from the moment you press the key, as the server counts it (main.ts throwGrenade); it is seen
 * in the hand until the arm lets go, and then comes over to its own way, as with the others (world/inHand.ts).
 */
import * as THREE from 'three';
import { HAND } from './world/inHand';
import { along, type Key } from './world/strikes';

/** Where the wrist is, the elbow, and which way the palm looks: before your eyes at the size of life (right, up, towards you; m), in the gun's own narrower view (weapon.ts HIP_VIEW). */
type Pose = readonly [number, number, number, number, number, number, number, number, number];

export const OWN_THROW = {
  /** s, all of it: as long as the others' */
  time: 0.66,
  /** Off the gun and out below at the left, up beside your head, over and ahead, down across. It begins and ends where the hand holds the gun. */
  way: [
    [0.085, [-0.32, -0.44, -0.52, -0.42, -0.65, -0.36, 0.15, 0.9, -0.3]],
    [0.17, [-0.39, 0.03, -0.42, -0.49, -0.22, -0.47, 0.75, 0, -0.65]],
    [0.225, [-0.22, 0.08, -0.56, -0.31, -0.17, -0.46, 0.55, -0.25, -0.8]],
    [0.28, [-0.1, -0.1, -0.7, -0.18, -0.32, -0.5, 0.45, -0.6, -0.65]],
    [0.34, [-0.04, -0.27, -0.66, -0.14, -0.47, -0.46, 0.35, -0.8, -0.3]],
    [0.43, [0.02, -0.43, -0.56, -0.11, -0.6, -0.38, 0.2, -0.2, 0.95]],
  ] as Key<Pose>[],
  /** From here on the hand has it (s): by then it is out of the picture below */
  takes: 0.07,
  /** The gun in the one hand: that much lower (m in the view), its muzzle down, away from the arm and rolled out (rad); how it goes there and back (s) */
  gun: { down: 0.012, dips: 0.09, turns: -0.05, rolls: -0.14, off: 0.13, back: 0.24 },
  /** It lies in the hand as big as a real one; the one that flies is drawn larger, to be seen. How thick it is there (m, from its middle) */
  size: 0.72,
  thick: 0.032,
  /** It rolls off the fingers as the arm lets go: this far (m), in this time (s) */
  rolls: 0.05,
  in: 0.045,
  /** The elbow from the wrist (m) */
  fore: 0.27,
} as const;

/** The same hand sets something down or drives it into the ground (main.ts: a turret, a claymore, a row of stakes): off the gun, out before you, pressed down twice, back. */
export const OWN_PLANT = {
  time: 0.98,
  way: [
    [0.15, [-0.18, -0.36, -0.58, -0.28, -0.55, -0.36, 0.1, -0.6, -0.8]],
    [0.28, [-0.07, -0.17, -0.76, -0.2, -0.35, -0.58, 0.1, -0.75, -0.65]],
    [0.37, [-0.06, -0.31, -0.74, -0.19, -0.48, -0.55, 0.1, -0.9, -0.42]],
    [0.49, [-0.06, -0.21, -0.75, -0.19, -0.39, -0.56, 0.1, -0.8, -0.58]],
    [0.59, [-0.06, -0.34, -0.73, -0.18, -0.51, -0.53, 0.1, -0.92, -0.38]],
    [0.76, [-0.1, -0.44, -0.6, -0.22, -0.62, -0.4, 0.2, -0.5, -0.5]],
  ] as Key<Pose>[],
} as const;

const T = OWN_THROW;
const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const [_w, _e, _p, _x, _z, _s] = Array.from({ length: 6 }, () => new THREE.Vector3());
const [_m, _to] = [new THREE.Matrix4(), new THREE.Matrix4()];
const [_q, _r] = [new THREE.Quaternion(), new THREE.Quaternion()];

/** How a hand lies on its own axes: x from the elbow to the wrist, y out of the palm. */
function frame(ahead: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _x.copy(ahead).normalize();
  _p.copy(palm).addScaledVector(_x, -palm.dot(_x)).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(_x, _p, _z.crossVectors(_x, _p)));
}

/** A gun's left hand on its own axes: the way to its elbow (the arm is one piece with it), out of its palm, how it is turned, and how what it throws lies in it. */
interface Arm { elbow: THREE.Vector3; palm: THREE.Vector3; turned: THREE.Quaternion; lies: THREE.Quaternion; at: THREE.Vector3 }
/** `thumb`: along what it holds of the gun, to the side of its thumb. */
function armOf(hand: THREE.Object3D, thumb: THREE.Vector3): Arm {
  if (hand.userData.arm) return hand.userData.arm as Arm;
  hand.updateWorldMatrix(true, true);
  const back = new THREE.Matrix4().copy(hand.matrixWorld).invert(), v = new THREE.Vector3(), sum = new THREE.Vector3();
  const grip = new THREE.Vector3().fromArray(hand.userData.grip as number[]);
  let near: number = T.thick;
  hand.traverseVisible((o) => {
    const at = (o as THREE.Mesh).geometry?.getAttribute('position');
    if (!at) return;
    _to.multiplyMatrices(back, o.matrixWorld);
    for (let i = 0; i < at.count; i += 7) { // every seventh will do (and this once for each gun)
      v.fromBufferAttribute(at, i).applyMatrix4(_to);
      sum.addScaledVector(v, v.length() ** 16); // the furthest from the wrist count: the end of the sleeve
      near = Math.min(near, v.distanceTo(grip)); // how close the hand is round what it holds
    }
  });
  const elbow = sum.normalize(), palm = new THREE.Vector3().crossVectors(thumb, elbow).normalize();
  if (palm.dot(grip) < 0) palm.negate(); // to the side of what it holds
  // The grenade's cap at the thumb, its lever in the palm.
  const lies = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(_x.crossVectors(palm, thumb), thumb, _z.copy(palm).negate()));
  return (hand.userData.arm = { elbow, palm, turned: frame(_e.copy(elbow).negate(), palm, new THREE.Quaternion()).invert(), lies, at: grip.addScaledVector(palm, T.thick - near) });
}

export class OwnThrow {
  /** s since you threw */
  private t: number = T.time;
  /** What the hand does: a throw, or setting something down */
  private act: { time: number; way: Key<Pose>[] } = T;
  /** You were busy with the gun (a reload): then it goes out of the way below, as it always did, and its loading with it */
  busy = false;
  private held: THREE.Object3D | null = null;
  /** Where the hand was last, and where it is when you throw again before it is back at the gun */
  private last: Pose | null = null;
  private from: Pose | null = null;

  /** You throw `what` (the grenade as it flies: a copy of it lies in your hand). */
  begin(what: THREE.Object3D | null, busy: boolean, act: { time: number; way: Key<Pose>[] } = T): void {
    this.from = this.on ? this.last : null;
    this.act = act;
    this.t = 0;
    this.busy = busy;
    this.drop();
    if (!what) return;
    this.held = what.clone();
    this.held.visible = false;
    this.held.scale.setScalar(T.size);
    this.held.traverse((o) => ((o.castShadow = false), (o.frustumCulled = false)));
  }

  step(dt: number): void {
    if (this.t >= this.act.time) return;
    this.t = Math.min(this.act.time, this.t + dt);
    if (this.t >= HAND.goes) this.drop();
  }

  /** The hand is at the gun, whatever it was doing (the guns are put away). */
  stop(): void {
    this.t = this.act.time;
    this.drop();
  }

  private drop(): void {
    this.held?.removeFromParent();
    this.held = null;
  }

  get on(): boolean {
    return this.t < this.act.time;
  }

  /** How far the gun is lowered into the one hand, 0 to 1. */
  get low(): number {
    return this.on ? smooth(0, T.gun.off, this.t) * (1 - smooth(this.act.time - T.gun.back, this.act.time, this.t)) : 0;
  }

  /** The hand on its way, from and to where it holds now; `view`: what the gun hangs in before the camera; `thumb`: along what it holds, to its thumb. */
  pose(hand: THREE.Object3D, view: THREE.Object3D, thumb: THREE.Vector3): void {
    if (!this.on) return;
    const arm = armOf(hand, thumb);
    // From the hand's parent to the view, at the size of life.
    _to.identity();
    for (let o = hand.parent; o && o !== view; o = o.parent) (o.updateMatrix(), _to.premultiply(o.matrix));
    _to.decompose(_w, _q, _s);
    const size = _s.x;
    _r.copy(_q).multiply(hand.quaternion); // the hand's turn in the view
    _w.copy(hand.position).applyMatrix4(_to).divideScalar(size);
    _e.copy(arm.elbow).applyQuaternion(_r).multiplyScalar(T.fore).add(_w);
    _p.copy(arm.palm).applyQuaternion(_r).normalize();
    const here = [..._w.toArray(), ..._e.toArray(), ..._p.toArray()] as unknown as Pose;
    const [x, y, z, ex, ey, ez, px, py, pz] = (this.last = along<Pose>([[0, this.from ?? here], ...this.act.way, [this.act.time, here]], this.t) as unknown as Pose);
    frame(_e.set(x - ex, y - ey, z - ez), _s.set(px, py, pz), _r).multiply(arm.turned);
    hand.quaternion.copy(_q.invert()).multiply(_r);
    hand.position.set(x, y, z).multiplyScalar(size).applyMatrix4(_to.invert());
    const held = this.held;
    if (!held) return;
    if (held.parent !== hand) hand.add(held), held.quaternion.copy(arm.lies);
    held.position.copy(arm.at).addScaledVector(arm.elbow, -T.rolls * smooth(HAND.goes - T.in, HAND.goes, this.t));
    held.visible = this.t >= T.takes;
  }

  /**
   * The one that flies is put where you see it in your hand, as large and turned the same way: the gun and the hands are
   * drawn small and near (`quarter`; `wide`: stretched across a wider view), so four times as far from your eye. False when
   * nothing is in your hand.
   */
  put(one: THREE.Object3D, eye: THREE.Vector3, quarter: number, wide: number): boolean {
    const held = this.held;
    if (!held?.parent) return false;
    held.updateWorldMatrix(true, false);
    held.matrixWorld.decompose(one.position, one.quaternion, _s);
    one.position.sub(eye).divideScalar(quarter).add(eye);
    one.scale.setScalar(T.size * wide);
    return true;
  }
}
