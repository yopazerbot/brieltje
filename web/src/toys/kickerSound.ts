import { puff, ring, type At } from './tones';

/** The table football's sounds (toys/kicker.ts), made in code: a foot on the ball, the boards, a post, the ball that drops into the box behind the goal, a rod that runs into its stop, a bead slid over. `v`: how hard, m/s. */

const hard = (v: number, full: number): number => Math.min(1, Math.max(0, v / full)) ** 0.7;

/** A man's foot on the ball: hard plastic on hard plastic, over a hollow box. */
export function foot(at: At, v: number): void {
  const k = hard(v, 6);
  if (k < 0.05) return;
  const f = 0.95 + Math.random() * 0.1;
  puff(at, 2900 * f, 1.3, 0.3 * k, 0.0006, 0.008 + 0.006 * k);
  ring(at, 1480 * f, 1360 * f, 0.17 * k, 0.022, 0, 'triangle');
  ring(at, 365 * f, 250 * f, 0.15 * k, 0.05);
}

/** Against the boards: wood, with the box under it that answers. */
export function board(at: At, v: number): void {
  const k = hard(v, 6);
  if (k < 0.06) return;
  const f = 0.95 + Math.random() * 0.1;
  puff(at, 1150 * f, 1, 0.2 * k, 0.0008, 0.02);
  ring(at, 520 * f, 420 * f, 0.18 * k, 0.045, 0, 'triangle');
  ring(at, 172, 128, 0.17 * k, 0.09);
}

/** The edge of a goal. */
export function post(at: At, v: number): void {
  const k = hard(v, 5);
  if (k < 0.05) return;
  puff(at, 3400, 1.5, 0.22 * k, 0.0006, 0.01);
  ring(at, 960, 915, 0.16 * k, 0.1);
  ring(at, 2380, 2300, 0.05 * k, 0.07);
}

/** In: against the back of the box, down, and along the runner inside the table to where the next ball is taken from. */
export function goal(at: At, v: number): void {
  const k = 0.5 + 0.5 * hard(v, 6);
  puff(at, 620, 0.9, 0.34 * k, 0.001, 0.05, 0, 380);
  ring(at, 190, 96, 0.46 * k, 0.15);
  ring(at, 430, 330, 0.16 * k, 0.06, 0, 'triangle');
  ring(at, 120, 78, 0.34 * k, 0.16, 0.13);
  for (let i = 0; i < 11; i++) {
    const when = 0.24 + i * 0.062 + Math.random() * 0.018;
    ring(at, 215 - i * 6, 170 - i * 5, 0.075 * (1 - i / 13), 0.05, when, 'triangle');
    puff(at, 640 - i * 24, 1.2, 0.055 * (1 - i / 13), 0.005, 0.045, when);
  }
  ring(at, 300, 210, 0.14, 0.06, 1, 'triangle'); // it lies in the tray
}

/** A rod against its rubber stop, and the chrome that sings a little. */
export function stop(at: At, v: number): void {
  const k = hard(v, 2.4);
  if (k < 0.25) return;
  ring(at, 138, 88, 0.24 * k, 0.07);
  puff(at, 480, 0.8, 0.1 * k, 0.002, 0.035, 0, 300);
  ring(at, 2750, 2700, 0.018 * k, 0.16);
}

/** One rod to another: a hand off one handle and on the next. */
export function take(at: At): void {
  puff(at, 900, 0.9, 0.045, 0.004, 0.03);
  puff(at, 1500, 1, 0.05, 0.002, 0.02, 0.15);
}

/** A bead slid over to the others. */
export function bead(at: At): void {
  for (let i = 0; i < 3; i++) puff(at, 3100 + i * 260, 2, 0.02, 0.01, 0.03, i * 0.05);
  ring(at, 1980, 1930, 0.09, 0.025, 0.19, 'triangle');
  puff(at, 3900, 1.6, 0.1, 0.0008, 0.01, 0.19);
}

/** The ball through the hole in the board and onto the field. */
export function comesIn(at: At): void {
  ring(at, 340, 260, 0.14, 0.05, 0, 'triangle');
  puff(at, 1000, 1, 0.1, 0.002, 0.03);
  ring(at, 520, 430, 0.1, 0.035, 0.09, 'triangle');
}

/** Nobody gets at the ball: a knock against the table. */
export function nudge(at: At): void {
  ring(at, 104, 62, 0.4, 0.14);
  puff(at, 300, 0.7, 0.16, 0.003, 0.07, 0, 180);
  for (let i = 0; i < 4; i++) ring(at, 2500 + i * 170, 2450 + i * 170, 0.02, 0.09, 0.02 + i * 0.018);
}
