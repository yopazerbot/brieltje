import { puff, ring, type At } from './tones';

/** The pool table's sounds (toys/pool.ts), made in code: the cue's tip, ball on ball, a cushion, a pocket, the balls rolling over the cloth, the rack. `v`: how hard, m/s. */

const hard = (v: number, full: number): number => Math.min(1, Math.max(0, v / full)) ** 0.7;

/** The tip strikes the white: leather and wood, a dry tock. */
export function strike(at: At, v: number): void {
  const k = 0.25 + 0.75 * hard(v, 9);
  puff(at, 1500, 1.1, 0.3 * k, 0.001, 0.02);
  ring(at, 820, 640, 0.22 * k, 0.045, 0, 'triangle');
  ring(at, 260, 190, 0.16 * k, 0.07);
}

/** Ball on ball: a click, high and very short, brighter the harder. */
export function click(at: At, v: number): void {
  const k = hard(v, 6);
  if (k < 0.03) return;
  const f = 0.96 + Math.random() * 0.08;
  puff(at, 5200 * f, 1.6, 0.34 * k, 0.0006, 0.007 + 0.006 * k);
  ring(at, 3350 * f, 3280 * f, 0.2 * k, 0.018);
  ring(at, 2050 * f, 1990 * f, 0.13 * k, 0.022);
  ring(at, 430 * f, 330 * f, 0.07 * k, 0.035, 0, 'triangle');
}

/** Off a cushion: the rubber takes it, the rail answers low. */
export function cushion(at: At, v: number): void {
  const k = hard(v, 5);
  if (k < 0.05) return;
  ring(at, 165, 92, 0.34 * k, 0.09);
  puff(at, 420, 0.8, 0.14 * k, 0.003, 0.05, 0, 240);
}

/** Into a pocket: against its leather, down, and away along the runner inside the table. */
export function pocket(at: At, v: number): void {
  const k = 0.45 + 0.55 * hard(v, 4);
  puff(at, 700, 0.9, 0.2 * k, 0.002, 0.05, 0, 420);
  ring(at, 210, 120, 0.3 * k, 0.1, 0.02, 'triangle');
  ring(at, 105, 74, 0.34 * k, 0.16, 0.07);
  for (let i = 0; i < 7; i++) {
    const when = 0.2 + i * 0.075 + Math.random() * 0.02;
    ring(at, 190 - i * 9, 150 - i * 8, 0.07 * (1 - i / 8), 0.06, when, 'triangle');
    puff(at, 520 - i * 30, 1.2, 0.05 * (1 - i / 8), 0.006, 0.05, when);
  }
}

/** The balls gathered in the rack: a rattle that settles. */
export function racked(at: At): void {
  for (let i = 0; i < 13; i++) {
    const when = 0.04 + (i / 13) ** 1.4 * 0.62 + Math.random() * 0.03;
    const f = 0.9 + Math.random() * 0.2;
    puff(at, 4700 * f, 1.5, 0.09 * (1 - i / 20), 0.0006, 0.01, when);
    ring(at, 2300 * f, 2240 * f, 0.05 * (1 - i / 20), 0.02, when);
  }
  ring(at, 240, 170, 0.12, 0.09, 0.66, 'triangle');
}

/** The white put back on the cloth. */
export function put(at: At): void {
  ring(at, 300, 210, 0.12, 0.05, 0, 'triangle');
  puff(at, 900, 1, 0.07, 0.001, 0.03);
}
