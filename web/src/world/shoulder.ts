/**
 * Which shoulder the camera films over while you aim from behind (24 Dec 2026). It was the right one whatever stood there:
 * with a wall at that shoulder there was no room for it, and the view dived into your own eyes the moment you aimed, though
 * the other side was free. Now it takes the free one, decided as you raise the gun and not on the way there, and goes back
 * once your own has had room for a while (a doorpost you walk past doesn't swing it to and fro). The one you pick yourself
 * with the view key stays. Not aiming it is straight behind you, as ever.
 *
 * Plain numbers and no page, so it has a test of its own; world/footCam.ts measures the room.
 */
export const SHOULDER = {
  /** Your own shoulder has too little room below this share of it, and the other is worth it from this much more */
  poor: 0.72, gain: 0.2,
  /** Back over your own once it has had this share for `hold` s */
  good: 0.95, hold: 0.5,
  /** The one you picked yourself is left alone this long (s) */
  own: 3,
};

export class Shoulder {
  /** Over the other shoulder now */
  other = false;
  private free = 0;
  private wait = 0;

  /**
   * Each frame. `aiming` from behind; `wide`: the camera isn't back in the middle yet, so it keeps its side on the way.
   * `room(other)`: the share (0..1) of the room it wants that is there over your own shoulder, or over the other.
   */
  pick(dt: number, aiming: boolean, wide: boolean, room: (other: boolean) => number): boolean {
    this.wait = Math.max(0, this.wait - dt);
    if (!aiming) {
      this.free = 0;
      return (this.other &&= wide);
    }
    const own = room(false);
    if (!this.other) {
      this.other = own < SHOULDER.poor && this.wait === 0 && room(true) > own + SHOULDER.gain;
      this.free = 0;
      return this.other;
    }
    this.free = own > SHOULDER.good ? this.free + dt : 0;
    if (this.free >= SHOULDER.hold || own > room(true) + SHOULDER.gain) this.other = false;
    return this.other;
  }

  /** You picked a shoulder with the view key: it films over that one for a while, wall or not. */
  picked(): void {
    this.other = false;
    this.wait = SHOULDER.own;
  }
}
