import type { Tread } from './roadFeel';

/**
 * Who rides a bike, and how hard (Yoshi, 28 Dec 2026: "also make shift bike faster"). Shift did nothing at all on one:
 * everybody pedalled along on the saddle at 25 km/h. Now it is a sprint, and a sprint is something one sees: the rider
 * comes up out of the saddle and over the bars, and the bike swings from side to side under a body that hardly moves,
 * away from the foot that pushes (as racing cyclists do it: held upright a sprint loses about 5 % of its power).
 *
 * world/bike.ts rides, world/mtb.ts holds a mountain bike's springs and stance; here is the effort they share: how much
 * of the sprint is in the pedals (`push`), how far the rider is up (`up`), and what each push does to the bike and the
 * hips. Yours goes by the key; someone else's is read from how their bike moves (`hard`), so nothing of it is sent.
 * Plain numbers and no page: bikeRide.test.mjs.
 */
const G = 9.81;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** How a sprint looks and how soon it comes. */
export const EFFORT = {
  /** How soon the legs give all they have, and stop (1/s) */
  push: [7, 9],
  /** How soon the rider is up out of the saddle, and down on it again (1/s, a critically damped spring) */
  stand: [10, 7],
  /** rad the bike swings to each side: pulling away in slow heavy strokes, and at a full 115 turns a minute */
  rock: [0.23, 0.14],
  /** rad after the pedal is straight ahead that it leans over furthest */
  late: 0.25,
  /** m the hips go up and down with each push, and to the side of the foot that pushes */
  bob: 0.025,
  side: 0.022,
  /** Leaning into a bend this far (rad) the bike keeps still under its rider */
  bend: 0.4,
} as const;

/** The share of a sprint's top speed the ground leaves: thin tyres sink into grass and mud, and the track in the woods is damp earth. */
const LEAVES: Record<Tread, number> = { asphalt: 1, concrete: 1, pavers: 1, clinker: 0.95, gravel: 0.86, soft: 0.72 };
/** On the track in the woods, its planks as its earth: its jumps are built for this much (shared/trail.mjs). */
export const TRAIL = 0.72;
/** `line`: which of the track's lines it is on, or null */
export const sprintShare = (tread: Tread, line: string | null): number => (line ? TRAIL : LEAVES[tread]);
/** Nobody stamps on the pedals along a plank: this much of a sprint on the track's narrow line. */
export const NARROW = 0.35;

/** Wheel turns per turn of the cranks at `v` m/s: a rider shifts up as it goes faster, `low` pulling away to `high` at a sprint. */
export const gearAt = ([low, high]: readonly [number, number], v: number): number => low + (high - low) * clamp((Math.abs(v) - 2) / 9, 0, 1);

/** How the bike of someone else goes, to tell a sprint from it. */
export interface Going {
  /** m/s */
  v: number;
  /** What the legs give (m/s2), as far as one can tell; and the most they give at this speed pedalling along */
  legs: number;
  pulls: number;
  /** m/s pedalling along keeps up here */
  cap: number;
}

/** Whether that is a sprint: more in the pedals than anyone pedalling along has, or still pushing when it goes faster than that. */
export const hard = (g: Going, already: boolean): boolean =>
  g.v > g.cap + (already ? 0.3 : 0.6) ? g.legs > (already ? 0.12 : 0.25) : g.v > 0.8 && g.legs > g.pulls * (already ? 1.05 : 1.2) + (already ? 0.1 : 0.3);

export class Effort {
  /** 0..1: how much of the sprint is in the pedals */
  push = 0;
  /** 0 on the saddle .. 1 up out of it, over the bars */
  up = 0;
  /** What each push does: the bike's own swing under its rider (rad, + to the right), and the hips' way (m: up, to the right) */
  rock = 0;
  bob = 0;
  side = 0;
  /** Someone else's: whether they sprint, once they have done so (or not) for a moment */
  sprints = false;
  private rises = 0;
  private swing = 0;
  private since = 0;
  private energy = NaN;
  private high = 0;
  private legs = 0;
  private cap = 0;

  /** Someone got on, or it was put somewhere: sitting. */
  rest(): void {
    this.push = this.up = this.rock = this.bob = this.side = this.rises = this.swing = this.since = this.legs = this.cap = 0;
    this.sprints = false;
    this.energy = NaN;
  }

  /** The legs, each frame of your own ride. */
  press(dt: number, sprint: boolean): void {
    this.push += ((sprint ? 1 : 0) - this.push) * (1 - Math.exp(-dt * EFFORT.push[sprint ? 0 : 1]));
    if (!sprint && this.push < 1e-3) this.push = 0;
  }

  /**
   * Someone else's bike, each frame: how it goes says whether they sprint. `y`: how high it is; `drag`: what rolling and
   * the air take (m/s2). What a bike gains in speed and height together its rider's legs gave: over a bump, down a bank
   * and through the air one makes up for the other.
   */
  watch(dt: number, y: number, drag: number, g: Omit<Going, 'legs'>): void {
    const ease = 1 - Math.exp(-dt * 8); // as bike.ts evens out their speed
    this.high = Number.isNaN(this.energy) ? y : this.high + (y - this.high) * ease;
    const now = (g.v * g.v) / 2 + G * this.high;
    if (!Number.isNaN(this.energy)) this.legs += (clamp((now - this.energy) / dt / Math.max(g.v, 1), -12, 12) + drag - this.legs) * (1 - Math.exp(-dt * 5));
    this.energy = now;
    this.cap = Math.max(g.cap, this.cap - 2 * dt); // over a crest it still has what the way down gave
    const is = hard({ ...g, cap: this.cap, legs: this.legs }, this.sprints);
    this.since = is === this.sprints ? 0 : this.since + dt;
    if (this.since > (is ? 0.12 : 0.4)) {
      this.sprints = is;
      this.since = 0;
    }
  }

  /**
   * One frame as drawn: `sprints`, the cranks at `crank` (rad, down as they go forward; the right pedal ahead at 0) turning
   * `turns` rad/s, the bike leaning `bend` rad into a bend, its rider's foot `rests` on the ground (0..1).
   */
  feel(dt: number, sprints: boolean, crank: number, turns: number, bend: number, rests: number): void {
    const to = sprints ? 1 - rests : 0;
    const w = EFFORT.stand[to > this.up ? 0 : 1];
    // (The exact step of a critically damped spring: the same at 30 and at 144 pictures a second.)
    const off = this.up - to, e = Math.exp(-w * dt), c = this.rises + w * off;
    this.up = to + (off + c * dt) * e;
    this.rises = (this.rises - w * c * dt) * e;
    if (to === 0 && this.up < 1e-3 && Math.abs(this.rises) < 1e-2) this.up = this.rises = 0;
    const fast = clamp(turns / 12, 0, 1);
    const much = this.up * clamp(turns / 1.5, 0, 1) * clamp(1 - Math.abs(bend) / EFFORT.bend, 0, 1);
    this.swing += (much - this.swing) * (1 - Math.exp(-dt * 8));
    const p = -crank;
    this.rock = -this.swing * (EFFORT.rock[0] + (EFFORT.rock[1] - EFFORT.rock[0]) * fast) * Math.cos(p - EFFORT.late);
    // Lowest as a leg begins to push, highest as it is out; over the foot that has the weight.
    this.bob = -this.swing * EFFORT.bob * Math.cos(2 * (p + 0.6));
    this.side = this.swing * EFFORT.side * Math.cos(p - EFFORT.late);
  }
}
