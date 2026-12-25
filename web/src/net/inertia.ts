import * as THREE from 'three';

/**
 * Arms have weight (Yoshi, 25 Dec 2026: "arm movement of characters should be better"). When the movement changes, a jump, a
 * walk that becomes a run, the clips are mixed otherwise from one frame to the next, and an arm went with it at once:
 * measured, the hand moved 23 cm in one frame at a jump on the spot. The legs have their own cures; this is the arms'.
 *
 * What a bone's turning speed changes by in a frame beyond what an arm can do (`most` rad/s per s) isn't drawn at once: it is
 * kept as an offset that dies away (`back` 1/s, critically damped), as "inertialization" does in other games. A steady
 * swing stays exactly as it is, without the lag a filter would give it. That is what a sprint asks (a walk a quarter of it):
 * the caller says how much of it counts now, or the change from a walk to a run still goes by unnoticed.
 */
export const ARM = { most: 210, back: 17, far: 1.2 } as const;

const _q = new THREE.Quaternion();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();

/** Into `out`: `q` as a turn about its axis (rad), the short way. */
export function asTurn(q: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
  const s = q.w < 0 ? -1 : 1, n = Math.hypot(q.x, q.y, q.z);
  return n < 1e-9 ? out.set(0, 0, 0) : out.set(q.x, q.y, q.z).multiplyScalar((s * 2 * Math.atan2(n, s * q.w)) / n);
}
/** Into `out`: a turn about `v` by its length (rad). */
export function fromTurn(v: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const a = v.length();
  return a < 1e-9 ? out.identity() : out.setFromAxisAngle(_d.copy(v).divideScalar(a), a);
}

export class Inertia {
  private readonly bone: THREE.Object3D;
  private readonly was: THREE.Quaternion; // the bone as the clips had it last frame
  private readonly speed = new THREE.Vector3(); // and how fast it turned (rad/s)
  private readonly off = new THREE.Vector3(); // what is drawn beside it (rad), and how fast that changes
  private readonly offSpeed = new THREE.Vector3();
  private n = 0; // frames seen since it began anew

  constructor(bone: THREE.Object3D) {
    this.bone = bone;
    this.was = bone.quaternion.clone();
  }

  /** From here on anew (put elsewhere, drawn again): nothing to carry over. */
  afresh(): void {
    this.n = 0;
    this.off.set(0, 0, 0);
    this.offSpeed.set(0, 0, 0);
  }

  /** The bone as the clips have it now, drawn with its weight (`share`: how much of `most` an arm does at this pace). */
  step(dt: number, share = 1): void {
    const { bone, was, speed, off, offSpeed } = this;
    if (dt <= 0) return;
    if (dt > 0.1) this.afresh();
    asTurn(_q.copy(was).invert().premultiply(bone.quaternion), _w).divideScalar(dt);
    was.copy(bone.quaternion);
    if (this.n > 1) {
      const by = _d.copy(_w).sub(speed), size = by.length(), most = ARM.most * share * dt;
      if (size > most) offSpeed.addScaledVector(by, -(1 - most / size));
    }
    speed.copy(_w);
    this.n++;
    // Back to the clips: a critically damped spring, in one exact step (steady at any frame rate).
    const e = Math.exp(-ARM.back * dt);
    _w.copy(offSpeed).addScaledVector(off, ARM.back);
    off.addScaledVector(_w, dt).multiplyScalar(e);
    offSpeed.addScaledVector(_w, -ARM.back * dt).multiplyScalar(e);
    if (off.length() > ARM.far) off.setLength(ARM.far);
    if (off.lengthSq() > 1e-8) bone.quaternion.premultiply(fromTurn(off, _q));
  }
}
