import { stepsOf, TUNES } from '../toys/tunes';

/**
 * What the music box at the Christmas market plays (world/marketSounds.ts): four old carols that are nobody's any more,
 * written as folk tunes are passed on (toys/tunes.ts reads them) and set for a steel comb: the melody high, and under it
 * broken chords that ring on into each other. A clockwork slows down a little before it stops. No sound in here.
 */

/** A tooth of the comb plucked: when (s from the start), which note (60 the middle C), how hard (0 to 1). */
export interface Pluck { at: number; n: number; hard: number }
export interface Carol { name: string; plucks: readonly Pluck[]; long: number }

/** The teeth under the melody, for each chord. */
const UNDER: Record<string, readonly [number, number, number]> = {
  C: [60, 67, 76], F: [60, 69, 77], G: [59, 67, 74], G7: [59, 65, 74], Am: [57, 64, 72], Dm: [62, 69, 77], D: [62, 66, 72], E: [59, 64, 68],
};
/** The melody lies this much higher than it is written. */
const UP = 12;

/** `beat`: how many of the tune's own steps, `s` how long one lasts; `run`: which of the chord's three on each beat of a bar. */
interface Written { name: string; text: string; bar: number; beat: number; s: number; run: readonly number[]; times: number }

const bells = TUNES.find((t) => t.id === 'bells')!;
const WRITTEN: readonly Written[] = [
  {
    name: 'Stille Nacht', bar: 6, beat: 1, s: 0.345, run: [0, 1, 2, 1, 2, 1], times: 1,
    text: '"C"G3A1G2|"C"E6|"C"G3A1G2|"C"E6|"G7"d4d2|"G7"B6|"C"c4c2|"C"G6|"F"A4A2|"F"c3B1A2|"C"G3A1G2|"C"E6|"F"A4A2|"F"c3B1A2|"C"G3A1G2|"C"E6|"G7"d4d2|"G7"f3d1B2|"C"c6|"Am"e6|"C"c2G2E2|"G7"G3F1D2|"C"C6|"C"C6|',
  },
  {
    name: 'O dennenboom', bar: 12, beat: 4, s: 0.138, run: [0, 1, 2], times: 2,
    text: 'z10G2|"C"c3c1c6d2|"C"e3e1e6e2|"Dm"d2e2"G7"f4B4|"C"d4c4z2g2|"C"g2e2"F"a6g2|"Dm"g2f2f6f2|"G7"f2d2g6f2|"C"f2e2e6G2|"C"c3c1c6d2|"Am"e3e1e6e2|"Dm"d2e2"G7"f4B4|"C"d4c8|',
  },
  { name: 'Jingle Bells', bar: 8, beat: 2, s: 0.215, run: [0, 2, 1, 2], times: 2, text: '' },
  {
    name: 'We wish you a merry Christmas', bar: 6, beat: 2, s: 0.205, run: [0, 1, 2], times: 2,
    text: 'z4G2|"C"c2c1d1c1B1|"F"A2A2A2|"D"d2d1e1d1c1|"G"B2G2G2|"E"e2e1f1e1d1|"Am"c2A2G1G1|"F"A2"G"d2B2|"C"c4G2|"C"c2c2c2|"G"B4B2|"Am"c2"D"B2A2|"G"G4d2|"C"e2d2c2|"G"g2G2G1G1|"F"A2"G"d2B2|"C"c6|',
  },
];

function set({ name, text, bar, beat, s, run, times }: Written): Carol {
  const { steps, long } = text ? stepsOf(text) : bells;
  const plucks: Pluck[] = [];
  for (let k = 0; k < times; k++) {
    for (const t of steps) plucks.push({ at: k * long + t.at, n: t.n + UP, hard: t.at % bar === 0 ? 1 : 0.82 });
    let chord = '', c = 0;
    for (let at = 0; at < long; at += beat) {
      for (; c < steps.length && steps[c].at <= at; c++) if (steps[c].chord) chord = steps[c].chord!;
      const under = UNDER[chord];
      if (!under) continue; // before the first bar
      const n = under[run[(at % bar) / beat]], when = k * long + at;
      // One tooth to a note: not again while the melody has it.
      if (!plucks.some((p) => p.n === n && Math.abs(p.at - when) < beat)) plucks.push({ at: when, n, hard: at % bar === 0 ? 0.5 : 0.34 });
    }
  }
  const end = long * times * s, slow = end * 0.86;
  /** Running down over its last part. */
  const wind = (t: number) => (t < slow ? t : t + (0.32 * (t - slow) ** 2) / (end - slow));
  return { name, plucks: plucks.map((p) => ({ ...p, at: wind(p.at * s) })).sort((a, b) => a.at - b.at), long: wind(end) };
}

export const CAROLS: readonly Carol[] = WRITTEN.map(set);
/** s of quiet between two, the last few of them winding it up. */
export const REST_S = 16;
export const WIND_S = 3.2;
const ROUND = CAROLS.reduce((sum, c) => sum + c.long + REST_S, 0);

/** Which carol is on `now` (s, a clock everybody shares), and how far into it (s; past its end: the quiet after it). */
export function carolAt(now: number): { i: number; t: number } {
  let t = ((now % ROUND) + ROUND) % ROUND;
  for (let i = 0; i < CAROLS.length; i++) {
    const long = CAROLS[i].long + REST_S;
    if (t < long) return { i, t };
    t -= long;
  }
  return { i: 0, t: 0 };
}
