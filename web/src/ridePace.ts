/**
 * How fast what you sit in moves and turns, for the motion blur (src/motionBlurPass.ts): taken from where it is drawn
 * from frame to frame, eased over a few frames, so a car you drive, a car you ride along in (placed by the server's
 * messages) and a helicopter all go the same way. A jump to another place (a trip, back on its pad) is no speed.
 */
export interface Place { x: number; y: number; z: number; yaw: number }

/** m/s and rad/s: above these it was put somewhere else, not driven there. */
const FASTEST = 110;
const SPINNING = 6;
/** s, over which the pace eases to the newest one: a frame drawn late doesn't make the picture flicker. */
const EASE = 0.06;

export class RidePace {
  vx = 0;
  vy = 0;
  vz = 0;
  turn = 0;
  private last: Place | null = null;

  /** m/s, whichever way */
  get speed(): number {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  /** Where it is drawn this frame; null: you sit in nothing. */
  step(dt: number, at: Place | null): void {
    const last = this.last;
    this.last = at && { x: at.x, y: at.y, z: at.z, yaw: at.yaw };
    if (!at || !last) return this.stop();
    if (!(dt > 0)) return;
    const vx = (at.x - last.x) / dt;
    const vy = (at.y - last.y) / dt;
    const vz = (at.z - last.z) / dt;
    const turn = Math.atan2(Math.sin(at.yaw - last.yaw), Math.cos(at.yaw - last.yaw)) / dt;
    if (!(Math.hypot(vx, vy, vz) < FASTEST) || !(Math.abs(turn) < SPINNING)) return this.stop();
    const k = 1 - Math.exp(-dt / EASE);
    this.vx += (vx - this.vx) * k;
    this.vy += (vy - this.vy) * k;
    this.vz += (vz - this.vz) * k;
    this.turn += (turn - this.turn) * k;
  }

  private stop(): void {
    this.vx = this.vy = this.vz = this.turn = 0;
  }
}

/** How much of the blur there is at `speed` m/s: none in a car park or at a crossing, all of it from about 60 km/h. */
export function blurAmount(speed: number): number {
  const k = Math.min(1, Math.max(0, (speed - 5) / 12));
  return k * k * (3 - 2 * k);
}
