import { dice, type Part, type Voice } from './bandSynth';
import { BEATS, EIGHTH, type Player, type Sound } from './partyTune';
import { TUNES, type TuneId } from './tunes';

/**
 * What is played at the hidden party in the church (toys/churchParty.ts): a church organ that turns into disco. It begins
 * alone, in the dark, with the old call everybody knows, holds its last chord while the mirror ball comes down, and then the
 * beat has it: four on the floor, the hats behind them, a bass that leaps an octave, strings, and the organ on top.
 *
 * The melodies are old and nobody's, their makers more than seventy years dead: J. S. Bach (died 1750), the Toccata and Fugue in D
 * minor and the fugue's own running theme; J. Pachelbel (died 1706), the Canon in D, here in C; G. F. Handel (died 1759), the
 * hallelujahs of his Messiah; L. van Beethoven (died 1827), the Ode to Joy; and "When the saints", a spiritual handed down since the
 * nineteenth century. Only their notes, written out here by hand; who plays what, the drums, the bass and the strings are
 * worked out below. No recording. The same for everyone, to the hundredth of a second, from when the lever went over.
 */

/** s from the lever to the organ's first note, and to the first beat (shared/churchParty.mjs DROP_MS) */
export const ORGAN = 2.2;
export const DROP = 6;
const BAR = 8;

/** A chord: the key it is named after (as low as a bass goes) and what lies over that. */
type Chord = readonly [root: number, ...over: number[]];
const CH: Record<string, Chord> = {
  Dm: [38, 0, 3, 7], A: [45, 0, 4, 7], Gm: [43, 0, 3, 7], Bb: [46, 0, 4, 7], C: [36, 0, 4, 7], F: [41, 0, 4, 7], G: [43, 0, 4, 7], Am: [45, 0, 3, 7], Em: [40, 0, 3, 7], D: [38, 0, 4, 7],
};
type Beat = 'thump' | 'disco' | 'full';
/** One line of it: what comes when (eighths), how long, how high. */
interface Note {
  n: number;
  at: number;
  long: number;
}
interface Stretch {
  bars: number;
  beat: Beat;
  /** A chord every so many eighths, over and over */
  chords: readonly string[];
  each: number;
  lead: readonly (readonly [voice: Voice, notes: readonly Note[], up: number, loud: number])[];
  up?: number;
  claps?: boolean;
  /** The strings hold the chords, or only strike them */
  pads?: boolean;
  /** Nothing but the drums */
  alone?: boolean;
  /** The first bars: bass and strings come in one after the other */
  opens?: boolean;
}

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** A line as text: a note with its octave (A5, C#4, Bb3), then how many eighths it lasts after a colon (1 when it says nothing); `-` rests. */
export function line(text: string): Note[] {
  const out: Note[] = [];
  let at = 0;
  for (const w of text.trim().split(/\s+/)) {
    if (w === '|') continue;
    const [name, long = '1'] = w.split(':'), m = /^([A-G])([#b]?)(\d)$/.exec(name), l = Number(long);
    if (m) out.push({ n: 12 * (Number(m[3]) + 1) + LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] ? -1 : 0), at, long: l });
    else if (name !== '-') throw new Error(`no note: ${w}`);
    at += l;
  }
  return out;
}
const twice = (notes: readonly Note[], every: number, times: number): Note[] => Array.from({ length: times }, (_, i) => notes.map((q) => ({ ...q, at: q.at + i * every }))).flat();
const later = (notes: readonly Note[], by: number): Note[] => notes.map((q) => ({ ...q, at: q.at + by }));

/** The call, in time now: down an octave at each go. */
const CALL = 'A5:0.5 G5:0.5 A5:3 G5:0.5 F5:0.5 E5:0.5 D5:0.5 C#5:1 D5:1 | D5:4 -:4';
const TOCCATA = [...line(CALL), ...later(line(CALL), 16).map((q) => ({ ...q, n: q.n - 12 })), ...later(line(CALL), 32), ...later(line('A4:0.5 G4:0.5 A4:1 A5:0.5 G5:0.5 A5:1 G5:0.5 F5:0.5 E5:0.5 D5:0.5 C#5:0.5 E5:0.5 G5:0.5 Bb5:0.5 | A5:4 A4:4'), 48)];
/** The fugue's theme: it always comes back to the same key. */
const RUN = (tops: string, back: string): string => tops.split(' ').map((n) => `${back}:0.5 ${n}:0.5`).join(' ');
const FUGUE = line(`${RUN('G4 F4 E4 D4 C#4 D4 E4 F4', 'A4')} ${RUN('G4 F4 E4 D4 E4 F4 G4 F4', 'A4')} ${RUN('C5 Bb4 A4 G4 F#4 G4 A4 Bb4', 'D5')} ${RUN('C5 Bb4 A4 G4 A4 Bb4 C#5 Bb4', 'D5')}`);
const CANON = [
  line('E5:4 D5:4 C5:4 B4:4 A4:4 G4:4 A4:4 B4:4'),
  line('G5:4 G5:4 E5:4 E5:4 C5:4 C5:4 C5:4 D5:4'),
  line('C5:2 E5:2 G5:2 F5:2 E5:2 C5:2 E5:2 D5:2 C5:2 A4:2 C5:2 G5:2 F5:2 A5:2 G5:2 F5:2'),
  line('G5:1 E5:0.5 F5:0.5 G5:1 E5:0.5 F5:0.5 G5:0.5 G4:0.5 A4:0.5 B4:0.5 C5:0.5 D5:0.5 E5:0.5 F5:0.5 E5:1 C5:0.5 D5:0.5 E5:1 E4:0.5 F4:0.5 G4:0.5 A4:0.5 G4:0.5 F4:0.5 G4:0.5 C5:0.5 B4:0.5 C5:0.5 A4:1 C5:0.5 B4:0.5 A4:1 G4:0.5 F4:0.5 G4:0.5 F4:0.5 E4:0.5 F4:0.5 G4:0.5 A4:0.5 B4:0.5 C5:0.5 A4:1 C5:0.5 B4:0.5 C5:1 B4:0.5 C5:0.5 D5:0.5 C5:0.5 B4:0.5 C5:0.5 D5:0.5 E5:0.5 F5:0.5 G5:0.5'),
];
const GROUND = ['C', 'G', 'Am', 'Em', 'F', 'C', 'F', 'G'] as const;
/** Two slow ones and three quick ones; the strings answer. */
const HALLE = line('C5:3 G4:1 A4:1 G4:1 -:2 | C5:3 G4:1 A4:1 G4:1 -:2 | C5:0.5 C5:0.5 B4:1 C5:1 -:1 C5:0.5 C5:0.5 B4:1 C5:1 -:1 | C5:0.5 C5:0.5 D5:1 E5:1 D5:1 C5:2 B4:1 C5:1');
const LUJAH = ['C', 'F', 'C', 'F', 'C', 'G', 'F', 'C'] as const;

const old = (id: TuneId): { notes: Note[]; chords: string[] } => {
  const t = TUNES.find((q) => q.id === id)!;
  const chords: string[] = [];
  let c: string = t.steps[0].chord ?? 'C';
  for (let at = 0; at < 16 * BAR; at += 2) {
    for (const s of t.steps) if (s.chord && s.at <= at + 1) c = s.chord;
    chords.push(c);
  }
  return { notes: t.steps.map(({ n, at, long }) => ({ n, at, long })), chords };
};

/** All of it from the first beat on, in bars: 138. */
function evening(): Stretch[] {
  const ode = old('ode'), saints = old('saints');
  const d = ['Dm', 'Dm', 'A', 'Dm'] as const, down = ['Dm', 'C', 'Bb', 'A'] as const;
  return [
    { bars: 4, beat: 'thump', chords: ['Dm'], each: 8, lead: [], opens: true },
    { bars: 8, beat: 'disco', chords: d, each: 4, lead: [['pipes', TOCCATA, 0, 0.95]], pads: true },
    { bars: 8, beat: 'full', chords: ['Dm', 'A', 'Gm', 'A'], each: 8, lead: [['pipes', twice(FUGUE, 32, 2), 0, 0.8], ['strings', twice(line('D5:8 E5:8 D5:8 C#5:8'), 32, 2), 12, 0.42]], claps: true },
    { bars: 8, beat: 'disco', chords: GROUND, each: 4, lead: [['strings', CANON[0], 12, 0.6], ['strings', later(CANON[0], 32), 12, 0.6], ['pipes', later(CANON[1], 32), 0, 0.5]] },
    { bars: 16, beat: 'full', chords: GROUND, each: 4, lead: [['pipes', [...CANON[2], ...later(CANON[3], 32), ...later(CANON[2], 64), ...later(CANON[3], 96)], 0, 0.8], ['strings', twice(CANON[0], 32, 4), 12, 0.42], ['bells', later(CANON[3], 96), 0, 0.35]], claps: true },
    { bars: 16, beat: 'full', chords: LUJAH, each: 4, lead: [['pipes', twice(HALLE, 32, 4), 0, 0.95], ['strings', later(twice(HALLE, 32, 3), 32), 12, 0.5]], claps: true, up: 2 },
    { bars: 2, beat: 'full', chords: ['D'], each: 8, lead: [], alone: true },
    { bars: 16, beat: 'disco', chords: ode.chords, each: 2, lead: [['pipes', ode.notes, 0, 0.8], ['strings', ode.notes, 12, 0.45]], pads: true, claps: true },
    { bars: 16, beat: 'disco', chords: saints.chords, each: 2, lead: [['pipes', saints.notes, 0, 0.9]], up: 5, pads: true },
    { bars: 16, beat: 'full', chords: saints.chords, each: 2, lead: [['pipes', saints.notes, 0, 0.85], ['strings', saints.notes, 12, 0.5], ['bells', saints.notes, 12, 0.35]], up: 5, claps: true },
    { bars: 2, beat: 'full', chords: ['Dm'], each: 8, lead: [], alone: true },
    { bars: 8, beat: 'full', chords: down, each: 8, lead: [['pipes', twice(FUGUE, 32, 2), 0, 0.85]], claps: true, pads: true },
    { bars: 16, beat: 'full', chords: LUJAH, each: 4, lead: [['pipes', twice(HALLE, 32, 4), 0, 1], ['strings', twice(HALLE, 32, 4), 12, 0.55], ['bells', later(twice(HALLE, 32, 2), 64), 12, 0.35]], claps: true, up: 2 },
    { bars: 2, beat: 'full', chords: ['D'], each: 8, lead: [], claps: true },
  ];
}

/** The drums: a bar in eighths. */
const FIGURES: Record<Beat, readonly (readonly [Part, readonly number[], number])[]> = {
  thump: [['bass', [0, 2, 4, 6], 0.95]],
  disco: [['bass', [0, 2, 4, 6], 0.95], ['snare', [2, 6], 0.56], ['open', [1, 3, 5, 7], 0.46], ['hat', [0, 2, 4, 6], 0.3]],
  full: [['bass', [0, 2, 4, 6], 0.98], ['snare', [2, 6], 0.7], ['open', [1, 3, 5, 7], 0.5], ['hat', [0, 0.5, 2, 2.5, 4, 4.5, 6, 6.5], 0.34]],
};
const FILL: readonly (readonly [Part, number, number])[] = [['snare', 4, 0.5], ['snare', 4.5, 0.4], ['snare', 5, 0.6], ['tom', 5.5, 0.6], ['tom', 6, 0.7], ['tom2', 6.5, 0.7], ['floor', 7, 0.8], ['floor', 7.5, 0.8]];
/** The bass: down on the beat, an octave up behind it. */
const LEAP: readonly (readonly [number, number, number])[] = [[0, 0, 1], [1, 12, 0.7], [2, 0, 0.92], [3, 12, 0.7], [4, 0, 1], [5, 12, 0.7], [6, 0, 0.92], [7, 12, 0.7]];
/** The piano's chop: never on the beat */
const CHOP = [1, 2.5, 5, 6.5] as const;

const within = (n: number, lo: number, hi: number): number => {
  while (n > hi) n -= 12;
  while (n < lo) n += 12;
  return n;
};

/** All that sounds, in turn, in s from the lever. */
export function service(): Sound[] {
  const out: Sound[] = [];
  const roll = dice(1685); // the year Bach and Handel were born
  const put = (at: number, who: Player, hard: number, more: Partial<Sound> = {}) => out.push({ at, who, n: 0, long: 0, hard: Math.min(1, hard), ...more });
  const pipes = (at: number, n: number, long: number, hard: number) => put(at, 'lead', hard, { voice: 'pipes', n, long });

  // ---- Alone, in the dark: the call, and the chord that is built up over the pedal while the ball comes down.
  let at = ORGAN;
  for (const [n, long] of [[81, 0.1], [79, 0.1], [81, 0.72], [79, 0.1], [77, 0.1], [76, 0.1], [74, 0.1], [73, 0.24], [74, 0.62]]) {
    for (const o of [0, -12]) pipes(at, n + o, long * 0.97, 0.8);
    at += long;
  }
  const chord = at + 0.02;
  pipes(chord, 38, DROP - chord - 0.04, 0.95);
  pipes(chord, 50, DROP - chord - 0.04, 0.6);
  [61, 64, 67, 70, 73].forEach((n, i) => pipes(chord + 0.1 + i * 0.11, n, 1.0 - i * 0.11, 0.62));
  for (const n of [62, 66, 69, 74]) pipes(chord + 1.12, n, DROP - chord - 1.16, 0.7);

  // ---- And then the beat.
  const add = (e: number, who: Player, hard: number, more: Partial<Sound> = {}) => put(DROP + Math.max(0, e * EIGHTH + (roll() - 0.5) * 0.008), who, hard * (0.94 + 0.12 * roll()), more);
  const drum = (e: number, part: Part, hard: number) => add(e, 'drums', hard, { part });
  const all = evening();
  let from = 0;
  all.forEach((s, i) => {
    const up = s.up ?? 0, last = i === all.length - 1;
    const chordAt = (e: number): Chord => CH[s.chords[Math.floor(e / s.each) % s.chords.length]];
    for (let bar = 0; bar < s.bars; bar++) {
      const e = from + bar * BAR, end = bar === s.bars - 1;
      if (last && end) {
        // The last one: everybody together.
        for (const p of ['bass', 'crash', 'snare'] as const) drum(e, p, 1);
        for (const n of [62, 66, 69, 74]) add(e, 'lead', 0.7, { voice: 'pipes', n, long: 0.9 }), add(e, 'chords', 0.5, { voice: 'strings', n: n + 12, long: 0.5 });
        add(e, 'bass', 1, { voice: 'bassline', n: 38, long: 1 });
        continue;
      }
      const fills = end && !last && !s.opens;
      for (const [p, ats, hard] of FIGURES[s.beat]) for (const a of ats) if (!fills || a < 4 || p === 'bass') drum(e + a, p, hard * (a % 4 ? 0.92 : 1));
      if (s.opens && bar > 1) for (const a of [1, 3, 5, 7]) drum(e + a, 'open', bar > 2 ? 0.46 : 0.3);
      if (bar === 0) drum(e, 'crash', i ? 0.7 : 0.9);
      if (fills || (s.opens && end)) for (const [p, a, hard] of FILL) drum(e + a, p, hard);
      if (s.claps || s.alone) for (const a of [2, 6]) add(e + a, 'claps', 0.9);
      if (s.alone) continue;
      for (const [a, o, hard] of LEAP) {
        if (s.opens && bar < 1) break;
        const c = chordAt(bar * BAR + a);
        add(e + a, 'bass', hard * 0.88, { voice: 'bassline', n: within(c[0] + up, 36, 47) + o, long: 0.72 * EIGHTH });
      }
      if (s.opens && bar < 2) continue;
      for (const a of CHOP) {
        const c = chordAt(bar * BAR + a);
        for (const k of c.slice(1)) add(e + a, 'chords', 0.34, { voice: 'piano', n: within(c[0] + k + up, 60, 72), long: 0.4 * EIGHTH });
      }
      if (s.pads || s.opens) {
        const step = Math.max(4, s.each);
        for (let a = 0; a < BAR; a += step) {
          const c = chordAt(bar * BAR + a);
          for (const k of c.slice(1)) add(e + a, 'chords', 0.3, { voice: 'strings', n: within(c[0] + k + up, 64, 76), long: Math.min(step, BAR) * EIGHTH * 0.92 });
        }
      }
    }
    for (const [voice, notes, over, loud] of s.lead) {
      for (const q of notes) {
        if (q.at >= s.bars * BAR) continue;
        const hard = Math.min(1, loud * (q.at % 4 === 0 ? 1.08 : q.at % 2 === 0 ? 1 : 0.92)), long = Math.min(q.long, s.bars * BAR - q.at) * EIGHTH * 0.94;
        add(from + q.at, 'lead', hard, { voice, n: q.n + up + over, long: voice === 'bells' ? Math.min(0.5, long) : long });
        // The organ with a second hand an octave down.
        if (voice === 'pipes') add(from + q.at, 'lead', hard * 0.62, { voice, n: q.n + up + over - 12, long });
      }
    }
    from += s.bars * BAR;
  });

  // ---- Its own end, when nobody pulled the lever: the organ alone again, as at the end of any hymn.
  const amen = DROP + (from - 3.5) * EIGHTH;
  for (const n of [43, 55, 62, 67, 71, 74]) pipes(amen, n, 1.36, n < 50 ? 0.85 : 0.55);
  for (const n of [38, 50, 62, 66, 69, 74]) pipes(amen + 1.4, n, 2.2, n < 50 ? 0.85 : 0.55);
  return out.sort((a, b) => a.at - b.at);
}

/** Bars of it from the first beat on; s at which its last chord has rung out. */
export const serviceBars = (): number => evening().reduce((n, s) => n + s.bars, 0);
/** s from one stretch to the next: where they begin. */
export function stretches(): number[] {
  let e = 0;
  return evening().map((s) => {
    const at = DROP + e * EIGHTH;
    e += s.bars * BAR;
    return at;
  });
}
export { BEATS };
