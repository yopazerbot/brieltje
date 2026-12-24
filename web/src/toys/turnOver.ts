import type { Object3D } from 'three';

/** A somersault above a trampoline (toys/toys.ts): the whole figure, once posed, turned about its own middle. */

/** m over the feet: what a body turns over about in the air (toys/toys.ts). */
export const FLIP_MID = 0.95;

/** A figure standing at its place, facing `yaw`, turned over `flip` rad forward about its middle: after it is posed upright. */
export function turnOver(root: Object3D, yaw: number, flip: number): void {
  const s = Math.sin(flip) * FLIP_MID;
  root.rotation.set(-flip, yaw, 0, 'YXZ');
  root.position.x += Math.sin(yaw) * s;
  root.position.y += FLIP_MID - Math.cos(flip) * FLIP_MID;
  root.position.z += Math.cos(yaw) * s;
}
