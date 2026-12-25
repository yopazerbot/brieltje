/**
 * A garden swing with someone on it (the drawing: toys/seats.ts; who is on which: toys/toys.ts). Pure, for the tests
 * (swingArc.test.mjs).
 *
 * A pendulum: its seat hangs on ropes `L` m long. Holding forward you swing yourself higher bit by bit; forward on the way
 * forward and back on the way back, in time with it, goes up faster. Back against the way you go slows it. Jump lets
 * go: you fly off with the speed of the swing, and it counts how far you land from the beam.
 */

const G = 9.81;

/** The beam's height and the seat's top at rest over the ground (m), the ropes' length from one to the other. */
export const SEAT = { beam: 2.15, top: 0.455, L: 2.15 - 0.455 };
/**
 * As high as it goes (rad, 60 degrees), what dies out by itself (1/s), and the push along the arc (rad/s2): `held` with
 * forward held down, `timed` with the stick the way you go, `brake` against it. `hop`: how much faster than the swing
 * you leave it (m/s, up and ahead), `idle`: a first push off the ground (rad/s).
 */
export const PUMP = { most: Math.PI / 3, die: 0.1, held: 0.55, timed: 1.05, brake: 1.6, hop: 0.7, idle: 0.75 };
/**
 * How quickly you go down onto the seat (1/s), you (toys/toys.ts) and your figure alike (net/swat.ts sitW): `togo` is what is
 * left of the way after `t` s, 1 to 0. Off slowly and there softly: straight off at full speed it was 9 to 12 m/s in the
 * first picture.
 */
export const SITS = 8;
export const togo = (t: number): number => (1 + SITS * t) * Math.exp(-SITS * t);
const STEP = 1 / 240;

export class SwingArc {
  /** The ropes' angle (rad, + forward) and its speed (rad/s) */
  a = 0;
  w = 0;
  /** How you work it: -1 legs tucked under you (going back) to 1 stretched out ahead (going forward) */
  kick = 0;

  sit(): void {
    Object.assign(this, { a: 0, w: 0, kick: 0 });
  }

  /** Nearly still. */
  get still(): boolean {
    return Math.abs(this.a) < 0.09 && Math.abs(this.w) < 0.25;
  }

  /** How high it swings now (rad): the angle at which all its speed would be height. */
  get reach(): number {
    return Math.acos(Math.max(-1, Math.min(1, Math.cos(this.a) - (this.w * this.w * SEAT.L) / (2 * G))));
  }

  /** One frame with the stick `push` (-1 back to 1 forward); nobody on it: 0. */
  step(dt: number, push: number): void {
    for (let left = Math.min(dt, 0.1); left > 1e-9; left -= STEP) {
      const h = Math.min(left, STEP);
      const way = Math.sign(this.w);
      let pump = 0;
      if (Math.abs(push) > 0.3) {
        if (this.still && push > 0) this.w += PUMP.idle * 4 * h; // off the ground with the feet
        else if (Math.sign(push) === way) pump = PUMP.timed * Math.abs(push);
        else if (push > 0) pump = PUMP.held * push; // forward held on the way back: still a little
        else pump = -PUMP.brake * Math.abs(push);
      }
      // Nearer its ceiling less, over it none.
      if (pump > 0) pump *= Math.max(0, Math.min(1, (PUMP.most - this.reach) / 0.25));
      this.w += (-(G / SEAT.L) * Math.sin(this.a) - PUMP.die * this.w + pump * way * Math.cos(this.a)) * h;
      this.a += this.w * h;
    }
    const want = Math.abs(this.w) < 0.3 ? 0 : Math.sign(this.w) * Math.min(1, Math.abs(this.w) / 1.4);
    this.kick += (want - this.kick) * (1 - Math.exp(-dt * 7));
  }

  /** Where the seat is: ahead of the beam and over the ground (m). */
  get seat(): { f: number; y: number } {
    return { f: Math.sin(this.a) * SEAT.L, y: SEAT.beam - Math.cos(this.a) * SEAT.L };
  }

  /** Letting go: the speed ahead and up (m/s). */
  leap(): { f: number; y: number } {
    const v = this.w * SEAT.L;
    const f = v * Math.cos(this.a);
    return { f: f + Math.sign(f || 1) * PUMP.hop * 0.6, y: Math.max(1.4, v * Math.sin(this.a) + PUMP.hop * 1.6) };
  }
}
