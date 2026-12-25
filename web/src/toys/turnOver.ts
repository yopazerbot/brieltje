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

/** 1/s: how fast a body that lets go of a swing's ropes comes upright. */
export const UPRIGHT = 9;

/** m, 1/s: a body off a swing's seat: how far its hips rise over its feet's place, and how fast its legs come down. */
const RISE = 0.77, UNFOLDS = 12;

/**
 * On a swing (toys/toys.ts) the whole figure, posed as at rest, is tipped with the ropes. Letting go it stood upright in
 * the very next frame, its elbows 48 cm further on (measured 25 Dec 2026). Now it swings on as it went and comes upright
 * in the air, in about a third of a second: about its hips, which on the seat are just over its feet's place and as the
 * legs come down (net/swat.ts sitW, player.ts UNFOLD) rise to `RISE` over that.
 */
export class RopeTip {
  /** How far they are tipped (rad), and how fast that changes (rad/s) */
  a = 0;
  private v = 0;
  private held = false;
  private rise = 0;

  /** `ropes`: how far the ropes hang over while they sit on a swing, null off it. After the figure is posed upright. */
  tip(root: Object3D, ropes: number | null, dt: number): void {
    if (ropes !== null) {
      this.v = this.held && dt > 0 ? (ropes - this.a) / dt : 0;
      this.a = ropes;
      this.rise = 0;
    } else if (this.a !== 0) {
      const b = this.v + UPRIGHT * this.a, e = Math.exp(-dt * UPRIGHT);
      this.rise += (RISE - this.rise) * (1 - Math.exp(-dt * UNFOLDS));
      this.a = (this.a + b * dt) * e;
      this.v = (this.v - UPRIGHT * b * dt) * e;
      if (Math.abs(this.a) < 1e-3 && Math.abs(this.v) < 1e-2) this.a = this.v = 0;
    }
    this.held = ropes !== null;
    if (this.a === 0) return;
    const back = Math.sin(this.a) * this.rise;
    root.rotation.x = this.a;
    root.position.x -= Math.sin(root.rotation.y) * back;
    root.position.y += this.rise - Math.cos(this.a) * this.rise;
    root.position.z -= Math.cos(root.rotation.y) * back;
  }
}
