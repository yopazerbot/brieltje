import { Euler, Quaternion, Vector3 } from 'three';

/**
 * Getting in and out (24 Dec 2026). Your figure climbs into the car in eight tenths of a second (world/carBoard.ts), but the
 * camera had already gone: from behind you at the door to six metres behind the car in one frame; onto a bike, a horse and
 * into the helicopter the same. Now it goes there: off at once, half way in a fifth of a second and settled as you sit
 * (the helicopter's is 18 m off: it gets a little longer).
 *
 * Only between two seats near each other with nothing in between: a portal, a respawn and a wall still cut, and so does the
 * setting Camera movement on Off. Only the camera moves: from the first frame the car is yours to drive.
 */
export const GLIDE = { time: 0.8, perM: 0.035, sharp: 6.5, least: 0.4, most: 24 };

/** The way so far (0..1) at `u` of the time: off at once, long in arriving (a critically damped spring). */
export function eased(u: number): number {
  const at = (x: number) => 1 - (1 + GLIDE.sharp * x) * Math.exp(-GLIDE.sharp * x);
  return u >= 1 ? 1 : at(Math.max(0, u)) / at(1);
}

export class ViewGlide {
  private seat = '';
  private t = 1;
  private time = GLIDE.time;
  private from = new Vector3();
  private fromTurn = new Euler(0, 0, 0, 'YXZ');
  private last = new Vector3();
  private lastTurn = new Quaternion();
  private toTurn = new Euler(0, 0, 0, 'YXZ');

  /**
   * Once a frame, once the camera stands where the game has it for `seat` (on foot, in the car, …; '': no seat, it cuts).
   * `on`: the setting. `open(a, b)`: nothing stands between the two.
   */
  step(camera: { position: Vector3; quaternion: Quaternion }, dt: number, seat: string, on: boolean, open: (a: Vector3, b: Vector3) => boolean): void {
    if (seat !== this.seat) {
      const far = this.last.distanceTo(camera.position);
      const goes = on && !!seat && !!this.seat && far > GLIDE.least && far < GLIDE.most && open(this.last, camera.position);
      this.seat = seat;
      this.t = goes ? 0 : 1;
      this.time = GLIDE.time + GLIDE.perM * Math.max(0, far - 8);
      this.from.copy(this.last);
      this.fromTurn.setFromQuaternion(this.lastTurn, 'YXZ');
    }
    if (this.t < 1 && on) {
      this.t = Math.min(1, this.t + dt / this.time);
      const w = eased(this.t);
      camera.position.lerpVectors(this.from, camera.position, w);
      // Round and up apart: the short way straight from one to the other tips the picture sideways half way.
      const a = this.fromTurn, b = this.toTurn.setFromQuaternion(camera.quaternion, 'YXZ');
      const round = Math.atan2(Math.sin(b.y - a.y), Math.cos(b.y - a.y));
      camera.quaternion.setFromEuler(b.set(a.x + (b.x - a.x) * w, a.y + round * w, a.z + (b.z - a.z) * w));
    }
    this.last.copy(camera.position);
    this.lastTurn.copy(camera.quaternion);
  }
}
