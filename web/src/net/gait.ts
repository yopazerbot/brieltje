/**
 * How people step at each pace (Yoshi, 25 Dec 2026: "proper leg movement at all speeds and all movements"). The strides
 * are recordings, each of one pace; played slower or quicker they keep their length, so at the paces players go at most
 * (1,6 to 2,45 m/s: every gun slows the jog, aiming more) the figure took 100 to 105 cm steps at 108 to 141 a minute, a
 * third of the time on the ground: a run in slow motion. People take shorter steps and more of them: walking 101, 118
 * and 141 a minute at 1,0, 1,32 and 1,87 m/s (59, 67 and 79 cm), jogging about 150 to 170 from 2 to 3,5 m/s.
 *
 * So a stride is as long as people's is at that pace: net/swat.ts brings the feet nearer to the hips or further from them
 * along the way they go (stride warping, as Paragon and Lyra do it) and lets the stride go round that much sooner. And
 * a pace is a walk or a run, never a mix of the two: people change over at about 2 m/s, within a step.
 *
 * Plain numbers, tested without a page (gait.test.mjs).
 */
export type Way = 'walk' | 'run' | 'back' | 'crouch' | 'crouchBack';

/** A step's length: [m, at this pace (m/s), growing as the pace to this power]. */
export const STEP: Record<Way, readonly [number, number, number]> = {
  walk: [0.74, 1.4, 0.46], run: [0.79, 2, 0.79],
  back: [0.6, 1.2, 0.45], crouch: [0.47, 0.63, 0.5], crouchBack: [0.36, 0.47, 0.5],
};
/**
 * From walking to running past `up` m/s, back under `down`, each for at least `hold` s. Between the paces they go: aiming
 * is a brisk walk (1,84 m/s at most), a jog a run with every gun (1,96 at least).
 */
export const CHANGE = { up: 1.9, down: 1.86, hold: 0.25 } as const;
/** How much shorter and longer a recorded stride may be made. */
export const WARP_BY = [0.5, 1.25] as const;
/**
 * The least and the most of the recorded rise and fall of the body; how high (m) a swinging foot has to be to go lower with
 * a shorter stride; and, times the recorded stride squared and what is off it, how much higher the hips are over legs that
 * reach less far out (the mean of the reach over the time a foot is down: 0,6 of a stride walking, 0,34 running).
 */
export const BOB = { least: 0.25, most: 1.1, low: 0.05, walk: 0.0174, run: 0.0057 } as const;
const LEAST = 0.1; // m/s: slower counts as this

/** A stride's length (two steps, m) going `way` at `pace` m/s. */
export function strideAt(way: Way, pace: number): number {
  const [m, at, by] = STEP[way];
  return 2 * m * Math.pow(Math.max(LEAST, pace) / at, by);
}

/**
 * How much of its recorded rise and fall the body keeps with a stride `by` times as long that takes `time` times as long:
 * walking it goes over the standing leg (as the square of the step), running it falls (as the square of the time).
 */
export const bobOf = (run: boolean, by: number, time: number): number => Math.min(BOB.most, Math.max(BOB.least, run ? time * time : by * by));

/** Walking or running, one or the other: `step` it each frame with the pace. */
export class Gait {
  run = false;
  private since = Infinity;

  step(dt: number, pace: number): boolean {
    this.since += dt;
    if (this.since >= CHANGE.hold && (this.run ? pace < CHANGE.down : pace > CHANGE.up)) {
      this.run = !this.run;
      this.since = 0;
    }
    return this.run;
  }
}

/**
 * Where the legs face when they go another way than they look (aiming, shooting). People keep the gun where it points and
 * turn their hips towards the way they go, and walk; they don't cross one leg over the other. So the legs turn to the
 * way as far as the waist allows (up to `free` rad all of it, `most` straight aside), and the feet go the rest (up to
 * `path`; they point `foot` of it). They walk ahead, or backwards once the way is `hold` past straight aside. Another key,
 * the way more than `jump` off: the stride that turns the legs least, the one ahead `ahead` rad sooner (left, right, left:
 * a step back, not the hips swung round each time), and after `settle` s sideways the one ahead after all. The legs turn
 * at `ease` 1/s, never faster than `rate` rad/s. Under `from` m/s they stay as they are. Across the hips a step is
 * `short` (part) shorter.
 */
export const FACE = { free: 0.6, most: 0.96, path: 0.9, foot: 0.6, hold: 0.2, jump: 1, ahead: 0.35, settle: 0.6, ease: 12, rate: 7, from: 0.3, short: 0.2 } as const;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const within = (a: number, most: number): number => Math.max(-most, Math.min(most, a));

/** How far the legs turn for a way `a` rad off straight ahead (or straight back). */
export function legsTo(a: number): number {
  const x = Math.abs(a);
  const more = FACE.most - FACE.free;
  return Math.sign(a) * (x <= FACE.free ? x : FACE.free + more * Math.tanh((x - FACE.free) / more));
}

/** Matching (phaseFor): a foot `up` m over the ground swings; the wrong foot swinging counts as `wrong` m, one that stands swinging as `stands`; it goes on `later` (part of the stride) after the moment found. */
export const MATCH = { up: 0.03, wrong: 0.08, stands: 0.6, later: 0.04 } as const;

/**
 * The moment of a stride (0..1) when its feet are nearest to where a figure's feet are now, so that it goes on from there:
 * the foot left behind goes first, at once (pose matching, as motion matching does it, for the feet alone). `feet`: for
 * each moment the left and the right foot, how far ahead of the hips the way it goes and how high over their rest (m);
 * `by`: times as long; `left`, `right`: how far ahead of the hips the feet are now; `first`: the foot that swings, or is
 * to go first where it makes no difference (-1 left, 1 right, 0 either); `stands`: the foot that stands on the ground.
 */
export function phaseFor(feet: Float32Array, by: number, left: number, right: number, first: number, stands = 0): number {
  const n = feet.length / 4;
  let most = 0;
  for (let i = 0; i < n; i++) most = Math.max(most, Math.abs(feet[4 * i]) * by, Math.abs(feet[4 * i + 1]) * by);
  const l = within(left, most);
  const r = within(right, most);
  let best = 0;
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    const swings = first === 0 || feet[4 * i + (first < 0 ? 2 : 3)] > MATCH.up;
    const down = stands === 0 || feet[4 * i + (stands < 0 ? 2 : 3)] <= MATCH.up;
    const cost = (feet[4 * i] * by - l) ** 2 + (feet[4 * i + 1] * by - r) ** 2 + (swings ? 0 : MATCH.wrong ** 2) + (down ? 0 : MATCH.stands ** 2);
    if (cost < least) (least = cost), (best = i);
  }
  return (best / n + MATCH.later) % 1;
}

/** The legs' turn, all angles in rad to the right: `step` it each frame they go somewhere, `rest` it each frame they don't. */
export class Facing {
  /** They walk backwards. */
  back = false;
  /** Just now they go back the way they came (another key: left, right). */
  anew = false;
  /** How far the legs are turned from where they look, and how much further round the feet go. */
  turn = 0;
  path = 0;
  private was = 0;
  private aside = 0;

  /** Going `way` from where they look; `free`: they may change between ahead and backwards (not while they swing round). */
  step(dt: number, way: number, free: boolean): void {
    const off = (back: boolean): number => wrap(way - (back ? Math.PI : 0));
    const past = Math.PI / 2 + FACE.hold;
    const back = this.back;
    const jump = Math.abs(wrap(way - this.was)) > FACE.jump;
    let to = 0;
    if (free) {
      const both = Math.abs(off(!this.back)) <= past;
      if (Math.abs(off(this.back)) > past) this.back = !this.back;
      else if (both && jump) {
        const cost = (back: boolean): number => Math.abs(legsTo(off(back)) - this.turn) + (back ? FACE.ahead : 0);
        this.back = cost(true) < cost(false);
      }
      this.was = way;
      this.anew = jump && this.back !== back;
      this.aside = this.back && both ? this.aside + dt : 0;
      if (this.aside > FACE.settle) (this.back = false), (this.aside = 0);
      to = legsTo(off(this.back));
    } else {
      this.anew = false;
      if (Math.abs(off(this.back)) <= past) to = legsTo(off(this.back));
    }
    this.turn += within((to - this.turn) * (1 - Math.exp(-FACE.ease * dt)), FACE.rate * dt);
    this.path += (within(wrap(off(this.back) - this.turn), FACE.path) - this.path) * (1 - Math.exp(-2 * FACE.ease * dt));
  }

  /** Standing or in the air: the legs where they are, `turn` from where they look. */
  rest(dt: number, turn: number): void {
    this.anew = false;
    this.turn = turn;
    this.path *= Math.exp(-FACE.ease * dt);
  }
}
