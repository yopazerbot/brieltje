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
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

export class TakeOver {
  private was = new Map<string, { p: THREE.Vector3; q: THREE.Quaternion; top: boolean }>();
  private stood: THREE.Matrix4 | null = null; // where the other one stood and faced, until the first frame of the new one
  private t: number = OVER;

  /** From the stance `other` is in now (its root's children, by the bones' names). */
  from(other: THREE.Object3D): void {
    this.t = 0;
    this.was.clear();
    this.stood = other.matrixWorld.clone();
    other.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.was.set(o.name, { p: o.position.clone(), q: o.quaternion.clone(), top: !(o.parent as THREE.Bone).isBone });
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
    if (this.stood) {
      // The two needn't face alike (a car's seat leans back, on a horse the look turns the whole figure): the same stance in the world.
      figure.updateWorldMatrix(true, false);
      _m.copy(figure.matrixWorld).invert().multiply(this.stood);
      _q.setFromRotationMatrix(_m);
      for (const s of this.was.values()) if (s.top) s.p.applyMatrix4(_m), s.q.premultiply(_q);
      this.stood = null;
    }
    figure.traverse((o) => {
      const s = (o as THREE.Bone).isBone ? this.was.get(o.name) : undefined;
      if (!s) return;
      o.position.lerp(s.p, w);
      o.quaternion.slerp(s.q, w);
    });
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
