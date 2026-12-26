import { dice, type Part, type Voice } from './bandSynth';
import { CHORDS, stepsOf, TUNES, type Chord, type Step, type TuneId } from './tunes';

/**
 * What the band plays when the party in the Sparrenhof's hall is on (toys/party.ts): old tunes one after the other, as at any
 * village party, with an accordion, an organ, bells, a string bass and drums. The tunes are those of the keyboard on the
 * stage (toys/tunes.ts) and a polka of the game's own; who plays what, and the drums, are worked out here from their notes
 * and chords. The same for everyone, to the hundredth of a second: each page plays it from when the party began.
 */

/** Beats a minute; s an eighth lasts; eighths in a bar */
export const BEATS = 126;
export const EIGHTH = 30 / BEATS;
const BAR = 8;

/** Who plays it: whoever sits down at the drums or stands at the keyboard takes over theirs. */
export type Player = 'drums' | 'bass' | 'chords' | 'lead' | 'claps';
export interface Sound {
  /** s from the start */
  at: number;
  who: Player;
  /** A part of the kit, or a voice with its key and how long it is held (s); neither: somebody in the hall claps */
  part?: Part;
  voice?: Voice;
  n: number;
  long: number;
  hard: number;
}

/** The game's own polka: twice eight bars. */
const POLKA_A = '"C"e2eee2c2|"G"d2ddd2B2|"G"d2ddf2d2|"C"e2eeg4|"C"e2eee2c2|"F"f2ffa2f2|"G"g2fed2B2|"C"c2e2c4|';
const POLKA_B = '"F"a2a2g2f2|"C"g2efg4|"C"g2g2f2e2|"F"f2efa4|"F"a2agf2a2|"G"g2gfd2g2|"G"d2gfe2d2|"C"c2efg4|';

type Beat = 'polka' | 'march' | 'floor' | 'rock';
/** A stretch of it: a tune (or none: the drums alone), how much higher, on what drums; the voices of the tune, with how many keys higher each plays it. */
interface Stretch {
  steps: readonly Step[];
  bars: number;
  up?: number;
  beat: Beat;
  lead?: readonly (readonly [voice: Voice, up: number, loud: number])[];
  /** A second voice under the first, on the chord */
  under?: Voice;
  /** The voices come in one after the other, so many bars apart */
  round?: number;
  /** The people clap along: on every second beat */
  claps?: boolean;
  /** One chord all the way through */
  over?: Chord;
}

const tune = (id: TuneId): readonly Step[] => TUNES.find((t) => t.id === id)!.steps;
const barsOf = (steps: readonly Step[]): number => Math.ceil(Math.max(...steps.map((s) => s.at + s.long)) / BAR);

/** The whole evening, in bars: 142. */
function evening(winter: boolean): Stretch[] {
  const [a, b] = [stepsOf(POLKA_A).steps, stepsOf(POLKA_B).steps];
  return [
    { steps: [], bars: 4, beat: 'floor', claps: true, over: 'C' },
    { steps: a, bars: 8, beat: 'polka', lead: [['accordion', 0, 1]] },
    { steps: b, bars: 8, beat: 'polka', lead: [['accordion', 0, 1]], under: 'accordion' },
    { steps: a, bars: 8, beat: 'polka', lead: [['accordion', 0, 0.9], ['bells', 12, 0.5]], claps: true },
    { steps: tune('saints'), bars: 16, up: 5, beat: 'march', lead: [['organ', 0, 0.9]] },
    { steps: tune('saints'), bars: 16, up: 5, beat: 'rock', lead: [['accordion', 0, 0.9], ['organ', 12, 0.4]], under: 'organ', claps: true },
    { steps: [], bars: 2, beat: 'rock' },
    { steps: tune('jakob'), bars: 14, beat: 'floor', lead: [['bells', 12, 0.8], ['accordion', 0, 0.85], ['organ', 0, 0.7], ['bells', 0, 0.6]], round: 2, over: 'G' },
    { steps: tune('cancan'), bars: 8, up: 12, beat: 'polka', lead: [['accordion', 0, 0.9]] },
    { steps: tune('cancan'), bars: 8, up: 12, beat: 'polka', lead: [['accordion', 0, 0.9], ['bells', 0, 0.5]], under: 'organ' },
    { steps: tune('cancan'), bars: 8, up: 14, beat: 'polka', lead: [['accordion', 0, 1], ['organ', -12, 0.5]], under: 'accordion', claps: true },
    { steps: tune('ode'), bars: 16, beat: 'floor', lead: [['organ', 0, 0.8], ['bells', 12, 0.5]], under: 'organ', claps: true },
    winter
      ? { steps: tune('bells'), bars: 16, up: 5, beat: 'march', lead: [['bells', 12, 0.8], ['accordion', 0, 0.8]], under: 'accordion', claps: true }
      : { steps: [...tune('kortjakje'), ...tune('kortjakje').filter((s) => s.at < 4 * BAR).map((s) => ({ ...s, at: s.at + 12 * BAR }))], bars: 16, up: 5, beat: 'march', lead: [['accordion', 0, 0.9], ['bells', 12, 0.6]], under: 'accordion', claps: true },
    { steps: a, bars: 8, up: 2, beat: 'polka', lead: [['accordion', 0, 1], ['bells', 12, 0.6]], under: 'accordion', claps: true },
    { steps: [], bars: 2, beat: 'rock', over: 'D' },
  ];
}

/** The drums' figures: a bar in eighths. */
const FIGURES: Record<Beat, readonly (readonly [Part, readonly number[], number])[]> = {
  polka: [['bass', [0, 4], 0.95], ['snare', [2, 6], 0.64], ['hat', [1, 3, 5, 7], 0.52]],
  march: [['bass', [0, 4], 0.95], ['snare', [2, 6, 7], 0.6], ['ride', [0, 2, 3, 4, 6, 7], 0.48]],
  floor: [['bass', [0, 2, 4, 6], 0.95], ['snare', [2, 6], 0.64], ['open', [1, 3, 5, 7], 0.45]],
  rock: [['bass', [0, 3, 4], 0.95], ['snare', [2, 6], 0.76], ['hat', [0, 1, 2, 3, 4, 5, 6, 7], 0.52]],
};
/** Into a new stretch: over the last two beats of the bar before */
const FILL: readonly (readonly [Part, number, number])[] = [['snare', 4, 0.55], ['tom', 5, 0.65], ['tom', 5.5, 0.6], ['tom2', 6, 0.7], ['tom2', 6.5, 0.65], ['floor', 7, 0.8], ['floor', 7.5, 0.75]];
const ALONE: readonly (readonly [Part, number, number])[] = [
  ['tom', 0, 0.8], ['tom', 0.5, 0.55], ['tom', 1, 0.65], ['tom2', 1.5, 0.7], ['tom2', 2, 0.6], ['floor', 2.5, 0.75], ['floor', 3, 0.8], ['snare', 4, 0.75], ['snare', 4.5, 0.5], ['snare', 5, 0.6], ['tom', 5.5, 0.7], ['tom2', 6, 0.75], ['floor', 6.5, 0.8], ['floor', 7, 0.85],
];

/** Between which keys the bass goes, and the chords */
const LOW = [36, 47] as const;
const MIDDLE = [52, 66] as const;
const within = (n: number, [lo, hi]: readonly [number, number]): number => {
  while (n > hi) n -= 12;
  while (n < lo) n += 12;
  return n;
};
/** The key a chord is named after, the third one over it left out of it. */
const rootOf = (c: Chord): number => ({ C: 36, D: 38, Em: 40, F: 41, G: 43, Am: 45 })[c];

/** All that sounds, in turn. */
export function medley(winter: boolean): Sound[] {
  const out: Sound[] = [];
  const roll = dice(126);
  /** Nobody plays to the thousandth of a second, or twice as hard */
  const add = (e: number, who: Player, hard: number, more: Partial<Sound> = {}) => out.push({ at: Math.max(0, e * EIGHTH + (roll() - 0.5) * 0.009), who, n: 0, long: 0, hard: Math.min(1, hard * (0.94 + 0.12 * roll())), ...more });
  const drum = (e: number, part: Part, hard: number) => add(e, 'drums', hard, { part });
  let from = 0;
  const all = evening(winter);
  all.forEach((s, i) => {
    const up = s.up ?? 0;
    const last = i === all.length - 1;
    const chordAt = (e: number): Chord => {
      if (s.over) return s.over;
      let c: Chord = 'C';
      for (const q of s.steps) {
        if (q.at > e) break;
        if (q.chord) c = q.chord;
      }
      return s.steps.length ? c : 'C';
    };
    for (let bar = 0; bar < s.bars; bar++) {
      const e = from + bar * BAR;
      const end = bar === s.bars - 1;
      if (last && end) {
        // The last one: everybody together, and let it ring.
        for (const p of ['bass', 'crash', 'snare'] as const) drum(e, p, 1);
        for (const n of [62, 66, 69, 74]) add(e, 'lead', 0.5, { voice: 'accordion', n, long: 0.7 });
        add(e, 'bass', 1, { voice: 'bassline', n: 38, long: 1 });
        continue;
      }
      if (!s.steps.length && (i > 0 || last)) {
        // The drums on their own.
        for (const [p, at, hard] of ALONE) drum(e + at, p, hard * (bar % 2 ? 1 : 0.9));
        for (const at of [0, 2, 4, 6]) drum(e + at, 'bass', 0.8);
        continue;
      }
      const fills = end && i < all.length - 1;
      for (const [p, ats, hard] of FIGURES[s.beat]) {
        for (const at of ats) {
          // The hall's first bars: one after the other they come in.
          if (i === 0 && ((p === 'snare' && bar < 2) || (p === 'open' && bar < 1))) continue;
          if (!fills || at < 4 || p === 'bass') drum(e + at, p, hard * (at % 4 ? 0.9 : 1));
        }
      }
      if (bar === 0) drum(e, 'crash', i ? 0.75 : 0.5);
      if (fills) for (const [p, at, hard] of FILL) drum(e + at, p, hard);
      if (s.claps && !(i === 0 && bar < 1)) for (const at of [2, 6]) add(e + at, 'claps', 0.9);
      if (i === 0 && bar < 2) continue;
      for (const at of [0, 2, 4, 6]) {
        const c = chordAt(bar * BAR + at);
        // The bass on the beat, the chord behind it.
        const root = rootOf(c) + up;
        add(e + at, 'bass', at % 4 ? 0.82 : 1, { voice: 'bassline', n: within(at % 4 ? root + 7 : root, LOW), long: 1.6 * EIGHTH });
        for (const k of CHORDS[c]) add(e + at + 1, 'chords', 0.42, { voice: 'organ', n: within(k + up, MIDDLE), long: 0.55 * EIGHTH });
      }
    }
    const long = barsOf(s.steps.length ? s.steps : [{ n: 0, at: 0, long: 1 }]) * BAR;
    (s.lead ?? []).forEach(([voice, over, loud], v) => {
      const late = (s.round ?? 0) * v * BAR;
      for (const q of s.steps) {
        const e = q.at + late;
        if (e >= s.bars * BAR || q.at >= long) continue;
        const [n, held] = [q.n + up + over, Math.min(q.long, s.bars * BAR - e) * EIGHTH * 0.9];
        // Softly on the beats that don't count; a bell rings by itself.
        const hard = loud * (q.at % 4 === 0 ? 0.58 : q.at % 2 === 0 ? 0.52 : 0.46);
        if (n <= 96) add(from + e, 'lead', hard, { voice, n, long: voice === 'bells' ? 1.2 : held });
        if (s.under && !v) {
          const below = underneath(q.n, CHORDS[chordAt(q.at)]) + up;
          add(from + e, 'lead', hard * 0.6, { voice: s.under, n: below, long: held });
        }
      }
    });
    from += s.bars * BAR;
  });
  return out.sort((a, b) => a.at - b.at);
}

/** The nearest of the chord's keys at least a small third under `n`. */
function underneath(n: number, chord: readonly number[]): number {
  let best = -Infinity;
  for (const k of chord) for (let q = k - 12; q <= n - 3; q += 12) best = Math.max(best, q);
  return best;
}

/** Bars of it. */
export const barsIn = (winter: boolean): number => evening(winter).reduce((n, s) => n + s.bars, 0);
/** From which beat to which the people clap along: on every second one, the second and the fourth of a bar. */
export function clapped(winter: boolean): [number, number][] {
  let bar = 0;
  return evening(winter).flatMap((s) => {
    bar += s.bars;
    return s.claps ? [[(bar - s.bars) * 4, bar * 4] as [number, number]] : [];
  });
}
/** s from one stretch to the next: where they begin. */
export function starts(winter: boolean): number[] {
  let e = 0;
  return evening(winter).map((s) => {
    const at = e * EIGHTH;
    e += s.bars * BAR;
    return at;
  });
}
