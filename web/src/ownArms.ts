/**
 * The weight of your own arms and the gun in them, from your own eyes (Yoshi, 25 Dec 2026: "arm movement of charachters should
 * be better, also when they are holding things"): what the figures' arms do by net/armWeight.ts, here for the view.
 *
 * Measured before: a jump left the gun dead still in the view until the landing. At a sprint every jump swung it from its low
 * carry up to the ready and back down, 26 degrees each way. Its sway began and ended within one frame.
 *
 * Now the hands stay behind for a moment as you go up, come up a little in the fall and sink as you land (weapon.ts land). A
 * start leaves them behind, a stop lets them swing on. The stride's sway comes and goes with the steps, with none in the air.
 * It is a centimetre at most, next to nothing aimed, and only drawn: a shot goes where the crosshair is.
 * With Camera movement on Off (viewMotion.ts) there is none of this, nor of the stride's sway.
 */
import { Pulls } from './net/armWeight';

export const OWN = {
  /** The hands' speed (m/s) for each m/s the body's own changes by: going up, ahead, aside */
  up: 0.045,
  ahead: 0.045,
  aside: 0.03,
  /** Falling, they weigh nothing: this much higher (m), all of it from `falls` m/s down */
  floats: 0.008,
  falls: 3.5,
  /** Back to their place on a spring: rad/s, and how much of the critical damping */
  w: 9.5,
  damp: 0.6,
  /** The muzzle goes along (rad per m up) */
  tilt: 1.5,
  /** How much of a sprint's low carry a jump keeps, and how fast the gun goes down to it and comes up (rad/s, no overshoot) */
  carry: 0.8,
  lower: 11,
  raise: 19,
  /** How soon the stride's sway comes and goes (1/s) */
  steps: 8,
} as const;

export class OwnArms {
  /** Metres in the view: up, towards you, to the right */
  readonly at = { up: 0, back: 0, right: 0 };
  /** How much of the stride's sway there is, 0 to 1 */
  sway = 0;
  /** How far the gun is in a sprint's low carry, 0 to 1 */
  low = 0;
  private lowV = 0;
  private readonly v = { up: 0, back: 0, right: 0 };
  private readonly pulls = new Pulls();

  /** `moving`: 0 to 1 of the pace, `air`: in a jump or a fall, `speed` and `vy`: how fast you go (m/s, in the world), `still`: Camera movement is Off. */
  step(dt: number, moving: number, air: boolean, speed: { x: number; z: number } | undefined, vy: number, yaw: number, still: boolean): void {
    if (!(dt > 0)) return;
    this.sway += ((still || air ? 0 : Math.min(1, moving)) - this.sway) * (1 - Math.exp(-dt * OWN.steps));
    this.pulls.step(dt, speed?.x ?? 0, speed?.z ?? 0, vy, yaw);
    const { at, v, pulls } = this;
    if (still) {
      at.up = at.back = at.right = v.up = v.back = v.right = 0;
      return;
    }
    if (pulls.up > 1 && vy > 1) v.up -= pulls.up * OWN.up; // going up; the landing is weapon.ts land
    v.back += pulls.ahead * OWN.ahead;
    v.right -= pulls.aside * OWN.aside;
    const n = Math.ceil(dt / 0.02), h = dt / n, floats = air ? OWN.floats * Math.max(0, Math.min(1, -vy / OWN.falls)) : 0;
    for (const k of ['up', 'back', 'right'] as const)
      for (let i = 0; i < n; i++) {
        v[k] += (OWN.w * OWN.w * ((k === 'up' ? floats : 0) - at[k]) - 2 * OWN.damp * OWN.w * v[k]) * h;
        at[k] += v[k] * h;
      }
  }

  /** The low carry: `sprinting`, and in the `air` no lower than it was. Without a jerk at either end, at any frame rate. */
  carry(dt: number, sprinting: boolean, air: boolean): void {
    const to = !sprinting ? 0 : air ? Math.min(this.low, OWN.carry) : 1, w = sprinting ? OWN.lower : OWN.raise;
    const a = this.low - to, b = this.lowV + w * a, e = Math.exp(-w * dt);
    this.low = Math.max(0, to + (a + b * dt) * e);
    this.lowV = (this.lowV - w * b * dt) * e;
  }
}
