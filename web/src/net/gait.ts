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
export type Way = 'walk' | 'run' | 'back' | 'side' | 'crouch' | 'crouchAside';

/** A step's length: [m, at this pace (m/s), growing as the pace to this power]. */
export const STEP: Record<Way, readonly [number, number, number]> = {
  walk: [0.74, 1.4, 0.46], run: [0.79, 2, 0.79],
  back: [0.6, 1.2, 0.45], side: [0.63, 1.2, 0.4],
  crouch: [0.47, 0.63, 0.5], crouchAside: [0.36, 0.47, 0.5],
};
/**
 * From walking to running past `up` m/s, back under `down`, each for at least `hold` s. Between the paces they go: aiming
 * is a brisk walk (1,84 m/s at most), a jog a run with every gun (1,96 at least). Sideways `aside` m/s later: quick side
 * steps, not a gallop.
 */
export const CHANGE = { up: 1.9, down: 1.86, hold: 0.25, aside: 0.3 } as const;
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

/** Walking or running, one or the other: `step` it each frame with the pace (`aside`: in side steps). */
export class Gait {
  run = false;
  private since = Infinity;

  step(dt: number, pace: number, aside = false): boolean {
    this.since += dt;
    const as = aside ? pace - CHANGE.aside : pace;
    if (this.since >= CHANGE.hold && (this.run ? as < CHANGE.down : as > CHANGE.up)) {
      this.run = !this.run;
      this.since = 0;
    }
    return this.run;
  }
}
