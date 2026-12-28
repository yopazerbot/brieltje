import { Damped } from './bikeLean';
import type { Tread } from './roadFeel';

/**
 * What the ground does to a bike (Yoshi, 28 Dec 2026: "also improve biking dynamics"). Before, a bike rode, leaned and
 * stopped on grass, on gravel and in the snow exactly as on dry asphalt: from 25 km/h always 5.1 m.
 *
 * Now each surface has its own rolling, its own pace, its own hold in a bend and under the brakes (`soilOf`; a mountain
 * bike's fat tyres mind soft ground less). Paving rolls at under a tenth of what a lawn takes, as the published tables of
 * rolling resistance have it. And the back wheel can step out (`Tail`): in a hard bend on loose ground, or locked by a
 * hard stop, the nose turns further into the bend than the way it goes. It is a slide to see and to hear, with a mark and
 * dust, never a fall and never ice: the way it goes always stays with the bars, and it stops by itself. A little less grip
 * in the rain and in the snow, no more than that (Yoshi, on the car, 11 Nov 2026: "too slippery").
 *
 * Plain numbers and no page: bikeGround.test.mjs.
 */
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Soil {
  /** m/s2 its rolling takes */
  roll: number;
  /** The share of the pedalling pace it leaves */
  pace: number;
  /** The share of its lean it holds in a bend, and of its brakes */
  hold: number;
  bite: number;
  /** rad the back wheel steps out at most, in the sharpest bend at speed */
  loose: number;
}

/** Dry asphalt; and in the air, and on the big ramp's planks whatever the weather. */
export const FIRM: Readonly<Soil> = { roll: 0.05, pace: 1, hold: 1, bite: 1, loose: 0 };

type Row = readonly [roll: number, pace: number, hold: number, bite: number, loose: number];
/** Per surface: a city bike's thin hard tyres, and a mountain bike's. */
const SOILS: Record<Tread | 'trail', readonly [Row, Row]> = {
  asphalt: [[0.05, 1, 1, 1, 0], [0.05, 1, 1, 1, 0]],
  concrete: [[0.055, 1, 1, 1, 0], [0.055, 1, 1, 1, 0]],
  pavers: [[0.07, 1, 1, 1, 0], [0.06, 1, 1, 1, 0]],
  clinker: [[0.1, 0.98, 0.96, 0.95, 0.03], [0.07, 1, 1, 1, 0.02]],
  gravel: [[0.2, 0.94, 0.8, 0.78, 0.17], [0.13, 1, 0.92, 0.88, 0.17]],
  soft: [[0.42, 0.88, 0.8, 0.78, 0.13], [0.26, 0.95, 0.92, 0.88, 0.14]],
  // The track in the woods: ridden in and firm, its jumps built for this.
  trail: [[0.05, 1, 0.9, 0.9, 0.12], [0.05, 1, 1, 0.95, 0.12]],
};
/** What the rain and the snow leave of the hold and the brakes, and add to the slide. */
const WET = { hold: 0.92, bite: 0.88, loose: 0.04 };
const SNOW = { hold: 0.84, bite: 0.72, loose: 0.07, roll: 0.2, pace: 0.94 };

/** What the ground does to a bike now. `line`: which line of the track in the woods it is on, or null; `fat`: a mountain bike; `wet`, `snow` 0..1; into `out`. */
export function soilOf(tread: Tread, line: string | null, wet: number, snow: number, fat: boolean, out: Soil): Soil {
  if (line === 'ramp') return Object.assign(out, FIRM);
  const [roll, pace, hold, bite, loose] = SOILS[line ? 'trail' : tread][fat ? 1 : 0];
  const s = clamp(snow, 0, 1), w = clamp(wet, 0, 1) * (1 - s);
  out.roll = roll + SNOW.roll * s;
  out.pace = pace * (1 - (1 - SNOW.pace) * s);
  out.hold = hold * (1 - (1 - WET.hold) * w - (1 - SNOW.hold) * s);
  out.bite = bite * (1 - (1 - WET.bite) * w - (1 - SNOW.bite) * s);
  out.loose = loose + WET.loose * w + SNOW.loose * s;
  return out;
}

export const TAIL = {
  /** m/s: slower than this the back wheel follows; from the second on it steps out all the way */
  from: 4,
  full: 9,
  /** The share of the sharpest bend from which it lets go */
  edge: 0.5,
  /** How soon it goes out and comes back (1/s) */
  quick: [9, 11],
  /** Locked: the brake held this hard for this long (s) at over this speed (m/s), until it has slowed to `ends` or lets go */
  hard: 0.8,
  held: 0.22,
  over: 4.2,
  ends: 0.9,
  /** rad a locked wheel swings out with the bars, and by itself, to one side and to the other */
  swing: 0.15,
  wag: 0.035,
  /** m/s2 a slide costs for each rad; and what is left of the brakes with the wheel locked */
  cost: 3,
  left: 0.94,
} as const;

/** The back wheel, stepping out. */
export class Tail {
  /** rad the nose points past the way it goes (+ to the left, as a heading) */
  out = 0;
  /** 0..1: how hard its tyre scrubs over the ground */
  slips = 0;
  /** The brake holds it still */
  locked = false;
  private spring = new Damped();
  private held = 0;
  private side = 1;

  rest(): void {
    this.spring.rest(0);
    this.out = this.slips = this.held = 0;
    this.locked = false;
  }

  /**
   * `dt` s at `v` m/s, `into` a bend (-1 left .. 1 right of the sharpest there is), braking `brake` (0..1), on `soil`.
   * Returns how much of what it gave up turned the way it goes: slow, a wheel that grips again goes where the nose points.
   */
  step(dt: number, v: number, into: number, brake: number, soil: Readonly<Soil>): number {
    this.held = brake > TAIL.hard && v > TAIL.ends ? this.held + dt : 0;
    if (!this.locked && this.held > TAIL.held && v > TAIL.over) this.side = -this.side;
    this.locked = this.held > 0 && (this.locked || (this.held > TAIL.held && v > TAIL.over));
    const fast = clamp((v - TAIL.from) / (TAIL.full - TAIL.from), 0, 1);
    let to = -Math.sign(into) * soil.loose * fast * clamp((Math.abs(into) - TAIL.edge) / (1 - TAIL.edge), 0, 1);
    if (this.locked) to -= (TAIL.swing * into + TAIL.wag * this.side) * clamp((v - TAIL.ends) / 3, 0, 1);
    const was = this.spring.at;
    this.spring.to(to, TAIL.quick[Math.abs(to) > Math.abs(was) ? 0 : 1], dt);
    if (to === 0 && Math.abs(this.spring.at) < 1e-4 && Math.abs(this.spring.by) < 1e-3) this.spring.rest(0);
    this.out = this.spring.at;
    this.slips = Math.max(clamp((Math.abs(this.out) - 0.02) / 0.12, 0, 1) * clamp(v / 4, 0, 1), this.locked ? clamp(v / 2.5, 0, 1) : 0);
    const back = Math.abs(this.out) < Math.abs(was) ? was - this.out : 0;
    return back * (1 - clamp((v - 2) / 4, 0, 1));
  }

  /** Someone else's, each frame as drawn: how far its nose points past the way it goes (rad, + to the left), how hard it slows (m/s2), at `v` m/s. */
  watch(dt: number, off: number, slows: number, v: number): void {
    this.out += ((v > TAIL.from ? clamp(off, -0.4, 0.4) : 0) - this.out) * (1 - Math.exp(-dt * 10));
    this.held = slows > 3.6 && v > TAIL.ends ? this.held + dt : 0;
    this.locked = this.held > 0 && (this.locked || (this.held > 0.12 && v > 3));
    this.slips = Math.max(clamp((Math.abs(this.out) - 0.05) / 0.09, 0, 1), this.locked ? clamp(v / 2.5, 0, 1) : 0);
  }
}
