import { puff, ring, type At } from './tones';

/** The dart corner's sounds (toys/darts.ts), made in code: a dart through the air, into the board, against a wire or the wall and onto the floor; chalk on the slate. */

/** A dart leaves the hand. */
export function whoosh(at: At): void {
  puff(at, 1700, 1.2, 0.05, 0.05, 0.16, 0, 3200);
}

/** Its point goes into the board: a short dry thud with the board's wood behind it. `wire`: past a wire, which sings. */
export function thok(at: At, wire: boolean): void {
  const v = 0.94 + Math.random() * 0.12;
  puff(at, 2300 * v, 0.8, 0.32, 0.001, 0.035);
  ring(at, 205 * v, 128 * v, 0.3, 0.075, 0, 'triangle');
  ring(at, 92 * v, 70 * v, 0.24, 0.12);
  if (wire) for (const f of [3150, 4720]) ring(at, f * v, f * v * 0.995, 0.022, 0.22, 0.002);
}

/** Out of the board again: a small tug. */
export function tug(at: At): void {
  puff(at, 1200, 1, 0.09, 0.012, 0.045, 0, 700);
  ring(at, 160, 110, 0.05, 0.05, 0.01, 'triangle');
}

/** Beside it: the point knocks on the wall. */
export function knock(at: At): void {
  ring(at, 320, 190, 0.26, 0.07, 0, 'triangle');
  puff(at, 1500, 0.9, 0.2, 0.001, 0.04);
}

/** And falls on the floor: steel on tiles, twice, then it rolls still. */
export function clatter(at: At): void {
  for (const [when, loud] of [[0, 1], [0.11, 0.5], [0.17, 0.3], [0.21, 0.16]] as const) {
    const v = 0.9 + Math.random() * 0.2;
    ring(at, 3900 * v, 3700 * v, 0.06 * loud, 0.09, when);
    ring(at, 6100 * v, 5900 * v, 0.03 * loud, 0.06, when);
    puff(at, 2600 * v, 0.8, 0.12 * loud, 0.001, 0.025, when);
  }
}

/** Chalk on slate: `strokes` quick ones. */
export function chalk(at: At, strokes = 5): void {
  let when = 0;
  for (let i = 0; i < strokes; i++) {
    const long = 0.05 + Math.random() * 0.07;
    puff(at, 2900 + Math.random() * 900, 2.2, 0.045 + Math.random() * 0.03, 0.008, long, when, 3400 + Math.random() * 900);
    when += long + 0.03 + Math.random() * 0.05;
  }
}
