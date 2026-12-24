/**
 * What the home's cats do, worked out from their walk on the shared clock (shared/cats.mjs) and from nothing else, so
 * every page shows the same. Apart from the drawing (world/cats.ts), so it can be tested on its own.
 */
export interface CatSpot {
  x: number;
  z: number;
  heading: number;
  walking: boolean;
  leg: number;
  since: number;
}

const PAUSES = ['Sit', 'Look', 'Wash', 'Sit', 'Stretch', 'Wash', 'Look'] as const;
/** What cat `i` does in the pause before its leg `leg`: a clip of tools/cats.py. */
export const pauseClip = (i: number, leg: number): (typeof PAUSES)[number] => PAUSES[(((leg + i * 3) % PAUSES.length) + PAUSES.length) % PAUSES.length];

/** s: how long before the end of a pause it steps round to its next way */
export const TURN = 0.45;

/** The way it looks: during a pause still the way it came (`before`), and round to its next way as it sets off. */
export function facing(before: number, p: CatSpot, pause: number): number {
  return !p.walking && p.since < pause - TURN ? before : p.heading;
}

/** `from` turned towards `to` by at most `most` rad, the short way round. */
export function turned(from: number, to: number, most: number): number {
  const d = ((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return from + Math.max(-most, Math.min(most, d));
}

export type Loop = readonly (readonly number[])[];
/** Where it is after running `far` metres on along its loop from where it was (on leg `leg`), and the way it runs. */
export function runOn(loop: Loop, leg: number, x: number, z: number, far: number): { x: number; z: number; heading: number } {
  let k = ((leg % loop.length) + loop.length) % loop.length;
  let [ax, az] = [x, z];
  for (let left = far; ; k = (k + 1) % loop.length) {
    const [bx, bz] = loop[(k + 1) % loop.length];
    const d = Math.hypot(bx - ax, bz - az);
    const heading = d > 1e-6 ? Math.atan2(bx - ax, bz - az) : 0;
    if (left <= d) return { x: ax + Math.sin(heading) * left, z: az + Math.cos(heading) * left, heading };
    left -= d;
    [ax, az] = [bx, bz];
  }
}

/** s after it was hit: it leaps up, runs, and is gone from sight between these two */
export const GONE = [1.8, 2.4] as const;
/** s: how long it takes to come back into sight */
export const BACK = 0.8;
export const RUN_V = 4; // m/s, as tools/cats.py's run
/** How far it has run, how high it is in its leap, and how much of it still shows, `t` seconds after it was hit. */
export function flight(t: number): { far: number; up: number; shown: number } {
  const leap = 0.45;
  return {
    far: RUN_V * (t < leap ? t * t / (2 * leap) : t - leap / 2),
    up: t < leap ? 0.34 * Math.sin((Math.PI * t) / leap) : 0,
    shown: Math.max(0, Math.min(1, (GONE[1] - t) / (GONE[1] - GONE[0]))),
  };
}
