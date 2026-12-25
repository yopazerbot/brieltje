/**
 * What gunfire may do to the whole picture. A shot on its own lights the street (world/torch.ts), the gun in your hands
 * and the air round its muzzle. Of shots in quick succession only the first one does. The rest keep their small flame at
 * the muzzle, and the light round you turns warm and stays so until you let go.
 *
 * With the rifle it was ten flashes a second over half of what you see. More than three a second over a quarter of what
 * the eye has in focus can set off a seizure (WCAG 2.3.1), and children play this. It also hid whoever you aimed at.
 */

/** Shots closer together than this (s) belong together: so there are at most two flashes a second. */
export const TOGETHER = 0.5;

export class ShotLight {
  /** 0..1: what is left of the flame of a shot on its own */
  flame = 0;
  /** 0..1: how warm quick shots have made it. It rises and falls slowly, so nothing blinks. */
  warmth = 0;
  private since = Infinity;
  private alone = true;

  /** A shot with a flame goes off. Whether it is one on its own. */
  shot(): boolean {
    this.alone = this.since > TOGETHER;
    this.since = 0;
    return this.alone;
  }

  /** Every frame. `flame` 0..1: what is left of the last shot's. */
  update(dt: number, flame: number): void {
    this.since += dt;
    this.flame = this.alone ? flame : 0;
    this.warmth += ((!this.alone && this.since < TOGETHER ? 1 : 0) - this.warmth) * (1 - Math.exp(-dt * 8));
  }
}
