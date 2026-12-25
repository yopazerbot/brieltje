import * as THREE from 'three';

/**
 * Your figure on foot takes over from another one of you: the one under your parachute, in a car or on a bike, each posed
 * by its own code. It came into the picture in its own stance in one frame: legs, arms and gun jumped. Now it starts in the
 * stance in which the other one was drawn last and goes over into its own within a moment. Both have the same bones.
 * Drawing only, and only for that moment.
 */
export const OVER = 0.24; // s

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

/** The topmost bone, over the hips and the feet. No animation ever writes it: turned once, it would stay so. */
const TOP = 'Root';
const isBone = (o: THREE.Object3D | null) => !!(o as THREE.Bone | null)?.isBone;
const moves = (o: THREE.Object3D) => isBone(o) && o.name !== TOP;

export class TakeOver {
  /** Each bone as it was in the other one; `hung`: where the hips and the feet hung in the world, until the first frame of the new one. */
  private was = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion; hung: THREE.Matrix4 | null }>();
  private fresh = false;
  private t: number = OVER;

  /** From the stance `other` is in now (its root's children, by the bones' names). */
  from(other: THREE.Object3D): void {
    this.t = 0;
    this.fresh = true;
    this.was.clear();
    other.traverse((o) => {
      if (moves(o)) this.was.set(o.name, { p: o.position.clone(), q: o.quaternion.clone(), hung: moves(o.parent!) ? null : o.parent!.matrixWorld.clone() });
    });
  }

  /** Under way still. */
  get on(): boolean {
    return this.t < OVER;
  }

  /** A frame of `figure`, already in its own stance: as much of the other one's in it as is left. */
  blend(dt: number, figure: THREE.Object3D): void {
    if (!this.on) return;
    this.t += dt;
    const w = 1 - ease(this.t / OVER);
    if (w <= 0) return;
    figure.traverse((o) => {
      const s = moves(o) ? this.was.get(o.name) : undefined;
      if (!s) return;
      if (this.fresh && s.hung) {
        // The two needn't face alike (a car's seat leans back, on a horse the look turns the whole figure, and in its root a
        // figure turns with its legs: net/swat.ts `twist`): the same stance in the world.
        o.parent!.updateWorldMatrix(true, false);
        _m.copy(o.parent!.matrixWorld).invert().multiply(s.hung).decompose(_v, _q, _s);
        s.p.applyMatrix4(_m);
        s.q.premultiply(_q);
      }
      o.position.lerp(s.p, w);
      o.quaternion.slerp(s.q, w);
    });
    this.fresh = false;
    figure.updateMatrixWorld(true);
    // The feet hang from the root, not from the shins: each on the end of its own.
    for (const side of ['L', 'R']) {
      const foot = figure.getObjectByName(`Foot${side}`);
      const end = figure.getObjectByName(`LowerLeg${side}_end`);
      if (!foot?.parent || !end) continue;
      foot.position.copy(foot.parent.worldToLocal(_v.setFromMatrixPosition(end.matrixWorld)));
      foot.updateMatrixWorld(true);
    }
  }
}
