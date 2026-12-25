/**
 * KICK: a football kicked (world/football.ts), as numbers for the figure's pose (net/swat.ts), so node can test them.
 *
 * The ball leaves as the key is pressed, so the leg has no time to wind up: it is at the ball within 70 ms, goes on
 * through it and comes down under the body again. The body leans back a little against it and its shoulders turn the other
 * way; the standing knee gives. Nothing of it is sent: who kicked comes with the ball (server/football.mjs).
 */
export interface Kick {
  /** How much of the leg's place is the kick's (0 to 1; the rest is the walk's or the stand's) */
  w: number;
  /** The ankle from under the hip: ahead, and up from where it stands (m) */
  ahead: number;
  up: number;
  /** The toes down (rad), the body back (rad), the shoulders turned against the leg (rad), the hips down (m) */
  toes: number;
  lean: number;
  turn: number;
  sink: number;
}

/** s in all, standing; on the run it goes with the stride */
const TIME = 0.56;
const RUN_TIME = 0.4;
/** Each: when (a share of the time), then w, ahead, up, toes, lean, turn, sink; first a soft kick, then what a hard one adds. */
const SOFT = [
  [0, 0, -0.1, 0.08, 0.3, 0, 0, 0],
  [0.12, 1, 0.24, 0.05, 0.55, 0.03, 0.06, 0.02],
  [0.32, 1, 0.45, 0.17, 0.4, 0.07, 0.12, 0.02],
  [0.6, 0.85, 0.27, 0.1, 0.12, 0.03, 0.05, 0.01],
  [1, 0, 0.05, 0, 0, 0, 0, 0],
];
const HARD = [
  [0, 0, -0.1, 0.06, 0, 0, 0, 0],
  [0.12, 0, 0.04, 0.02, 0, 0.03, 0.04, 0.01],
  [0.32, 0, 0.13, 0.3, 0.1, 0.09, 0.1, 0.01],
  [0.6, 0, 0.08, 0.1, 0.05, 0.04, 0.04, 0],
  [1, 0, 0, 0, 0, 0, 0, 0],
];

/** How long a kick takes (s). */
export const kickTime = (running: boolean): number => (running ? RUN_TIME : TIME);

/** The kick `t` s after the key, `hard` 0 (standing) to 1 (at a run); null once it is over. */
export function kickAt(t: number, hard: number, running: boolean, out: Kick): Kick | null {
  const s = t / kickTime(running);
  if (!(s >= 0 && s < 1)) return null;
  let i = 1;
  while (s > SOFT[i][0]) i++;
  const [a, b] = [SOFT[i - 1][0], SOFT[i][0]];
  const u = (s - a) / (b - a);
  const e = u * u * (3 - 2 * u);
  const at = (k: number) => {
    const from = SOFT[i - 1][k] + hard * HARD[i - 1][k];
    return from + (SOFT[i][k] + hard * HARD[i][k] - from) * e;
  };
  return Object.assign(out, { w: at(1), ahead: at(2), up: at(3), toes: at(4), lean: at(5), turn: at(6), sink: at(7) });
}
