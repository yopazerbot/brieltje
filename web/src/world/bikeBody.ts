import { Damped } from './bikeLean';

/**
 * How a rider's body goes with the bike (Yoshi, 28 Dec 2026: "also improve biking dynamics"). Before, the figure was as
 * stiff on it as its saddle: in a bend it lay over with the bike to the degree, still pedalling at full lean, looking
 * straight at the front wheel; it sat bolt upright down a hill and under the brakes.
 *
 * What riders do: the bike leans more than they do; the legs stop, the outer pedal goes down with the weight on it and the
 * inner knee comes out; the head stays level and looks round the bend; rolling straight on the pedals are level; down a
 * fast hill they get low, up a steep one they get off the saddle; braking throws them forward onto braced arms, pulling
 * away pulls them back.
 *
 * Yours and everybody else's: all of it from how the bike moves. Plain numbers and no page: bikeBody.test.mjs.
 */
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const BODY = {
  /** The share of the bike's lean the body takes: a city bike's rider, a mountain bike's */
  leans: [0.86, 0.72],
  /** Rolling through a bend from this lean (rad) the outer pedal goes down, all the way at the second */
  drops: [0.1, 0.34],
  /** How far the inner knee comes out then (0..1 of swat.ts's `out`), a city bike's rider, a mountain bike's */
  knee: [0.26, 0.34],
  /** rad the body goes forward for each m/s2 it slows, back for each it gains; at most, forward and back */
  throws: 0.03,
  most: [0.2, 0.1],
  /** Low over the bars down a hill: from this speed on (m/s), all of it at the second; rad further forward, and on a mountain bike */
  tuck: [8, 10.5],
  low: [0.3, 0.12],
  /** rad the head turns into the bend for each rad/s it turns; at most; and the share of the body's lean it takes back */
  gaze: 0.36,
  gazeMost: 0.6,
  level: 0.62,
  /** A hill this steep (rise per metre) gets them off the saddle, back on it under the second; not faster than this (m/s) */
  steep: [0.075, 0.05],
  steepAt: 5.5,
} as const;

/** What the bike does this frame. */
export interface BikeMoves {
  /** m/s; and what it gains (m/s2) */
  v: number;
  gains: number;
  /** rad it leans into a bend (+ to the right); rad/s it turns, or is about to (+ to the left) */
  bend: number;
  turns: number;
  /** The ground's rise along it (per metre) */
  slope: number;
  pedals: boolean;
  /** 0..1 out of the saddle for a sprint */
  up: number;
  /** A mountain bike */
  fat: boolean;
}

export class RiderBody {
  /** -1..1: which knee is out, the left or the right one, and that pedal up */
  private knee = new Damped();
  /** rad forward over the bars, on top of how they sit */
  private bow = new Damped();
  private low = new Damped();
  private turn = new Damped();
  /** The pedals' place before they went level (half turns) */
  private halves = 0;
  /** Up a steep hill: off the saddle */
  climbs = false;
  /** How far each knee goes out (0..1) */
  readonly out: [number, number] = [0, 0];
  /** The head: rad to the left, and rad it comes upright from the body's lean (+ to the right) */
  readonly head: [number, number] = [0, 0];

  rest(): void {
    for (const s of [this.knee, this.bow, this.low, this.turn]) s.rest(0);
    this.out[0] = this.out[1] = this.head[0] = this.head[1] = 0;
    this.climbs = false;
  }

  /** Stopped dead at `v` m/s: onto the bars, and back. */
  thrown(v: number): void {
    this.bow.by += clamp(v * 0.45, 0, 3.6);
  }

  /** rad further over the bars than they sit. */
  get over(): number {
    return this.bow.at + this.low.at;
  }

  feel(dt: number, m: BikeMoves): void {
    const fast = clamp((m.v - 1.5) / 2, 0, 1), i = m.fat ? 1 : 0;
    const drops = m.pedals ? 0 : Math.sign(m.bend) * fast * clamp((Math.abs(m.bend) - BODY.drops[0]) / (BODY.drops[1] - BODY.drops[0]), 0, 1);
    this.knee.to(drops, 9, dt);
    this.out[0] = Math.max(0, -this.knee.at) * BODY.knee[i];
    this.out[1] = Math.max(0, this.knee.at) * BODY.knee[i];
    this.bow.to(clamp(-m.gains * BODY.throws, -BODY.most[1], BODY.most[0]), 9, dt);
    const quick = clamp((m.v - BODY.tuck[0]) / (BODY.tuck[1] - BODY.tuck[0]), 0, 1);
    this.low.to(BODY.low[i] * quick * (1 - m.up) * (m.slope < -0.02 || !m.pedals ? 1 : 0.3), 4, dt);
    this.turn.to(clamp(m.turns * BODY.gaze, -BODY.gazeMost, BODY.gazeMost) * fast, 8, dt);
    this.head[0] = this.turn.at;
    this.head[1] = -m.bend * BODY.leans[i] * BODY.level;
    this.climbs = m.pedals && m.v > 0.6 && m.v < BODY.steepAt && m.slope > BODY.steep[this.climbs ? 1 : 0];
  }

  /**
   * Where the cranks go while the legs are still (rad, as bike.ts counts them: down as they go forward, the right pedal
   * ahead at 0): level, and leaning into a bend the outer pedal down. `turning`: they go round now.
   */
  cranks(crank: number, turning: boolean, bend: number, dt: number): number {
    const share = Math.sign(bend) * clamp((Math.abs(bend) - BODY.drops[0]) / (BODY.drops[1] - BODY.drops[0]), 0, 1);
    if (turning || Math.abs(share) < 0.05) this.halves = Math.round(crank / Math.PI);
    if (turning) return crank;
    // Leaning right, the left foot down: a quarter turn from level, back or on as the right pedal is ahead or behind.
    const to = this.halves * Math.PI + (this.halves % 2 ? -1 : 1) * share * (Math.PI / 2);
    return crank + (to - crank) * (1 - Math.exp(-dt * 8));
  }
}
