import * as THREE from 'three';

/**
 * What is held goes over from where it was to a new place without a leap (net/swat.ts: another gun in the hands, SWAP; up
 * from low to fire, SHOT_UP; Yoshi, 25 Dec 2026: "arm movement should be better, also when they are holding things";
 * measured, the hands leapt 9 to 44 m/s in one frame). Each frame `turn` and `move` get the new place and give back where it
 * is drawn: at first where it was, `secs` later just its new place. Kept in the figure's own frame, so it goes along with it.
 */
export class CarryOver {
  /** s since it began */
  t = 1;
  /** How long it takes (s) */
  secs = 0;
  private fresh = false;
  private wasQ = new THREE.Quaternion();
  private wasP = new THREE.Vector3();
  private offQ = new THREE.Quaternion();
  private offP = new THREE.Vector3();

  start(secs: number): void {
    this.fresh = true;
    this.t = 0;
    this.secs = secs;
  }
  step(dt: number): void {
    this.t += dt;
  }
  /** How much of where it was is left: 1 as it begins, 0 when it is done. */
  get left(): number {
    if (this.t >= this.secs) return 0;
    const u = this.t / this.secs;
    return 1 - u * u * (3 - 2 * u);
  }
  /** `q`: the way it points in its new place (world); `root`: the figure's turn. */
  turn(q: THREE.Quaternion, root: THREE.Quaternion): void {
    const w = this.left;
    if (w <= 0) return;
    _a.copy(root).invert().multiply(q);
    if (this.fresh) this.offQ.copy(this.wasQ).multiply(_b.copy(_a).invert());
    q.copy(root).multiply(_b.identity().slerp(this.offQ, w)).multiply(_a);
  }
  /** `p`: its new place (world); `at`: the figure's place. */
  move(p: THREE.Vector3, root: THREE.Quaternion, at: THREE.Vector3): void {
    const w = this.left;
    if (w > 0) {
      if (this.fresh) this.offP.copy(this.wasP).sub(_v.copy(p).sub(at).applyQuaternion(_a.copy(root).invert()));
      p.add(_v.copy(this.offP).multiplyScalar(w).applyQuaternion(root));
    }
    this.fresh = false;
  }
  /** Where it is drawn this frame. */
  keep(q: THREE.Quaternion, p: THREE.Vector3, root: THREE.Quaternion, at: THREE.Vector3): void {
    this.wasQ.copy(root).invert();
    this.wasP.copy(p).sub(at).applyQuaternion(this.wasQ);
    this.wasQ.multiply(q);
  }
}
const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
const _v = new THREE.Vector3();
