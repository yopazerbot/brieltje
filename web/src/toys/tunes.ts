/**
 * The tunes on the keyboard in the Sparrenhof (toys/keys.ts), all of them old and nobody's: each lies on the ten white keys
 * that the number row plays, C to the E over the next one. Written as folk tunes are passed on (ABC notation: a letter is a
 * note, C D E F G A B from the middle C and c d e over it, the number after it how many eighths it lasts, z a rest, | a new
 * bar), with the chord of the left hand in quotation marks.
 */

export type TuneId = 'jakob' | 'kortjakje' | 'ode' | 'saints' | 'cancan' | 'bells';

/** What the left hand plays: near the middle C, the hand hardly moving. */
export const CHORDS = {
  C: [48, 52, 55], F: [48, 53, 57], G: [47, 50, 55], Am: [48, 52, 57], D: [50, 54, 57], Em: [47, 52, 55],
} as const;
export type Chord = keyof typeof CHORDS;

export interface Step {
  /** The key, 60 the middle C; when it comes and how long it lasts, in eighths from the start */
  n: number;
  at: number;
  long: number;
  /** The left hand comes in here */
  chord?: Chord;
}
export interface Tune {
  id: TuneId;
  steps: readonly Step[];
  /** Eighths in a bar, and in all of it */
  bar: number;
  long: number;
  /** Only round Christmas */
  winter?: boolean;
}

const LETTERS: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 };

/** The notes of a tune as it is written, and how long it lasts (in eighths). */
export function stepsOf(text: string): { steps: Step[]; long: number } {
  const steps: Step[] = [];
  let at = 0;
  let chord: Chord | undefined;
  for (const m of text.matchAll(/"([^"]+)"|([A-Ga-gz])(\d*)/g)) {
    if (m[1]) {
      chord = m[1] as Chord;
      continue;
    }
    const long = m[3] ? Number(m[3]) : 1;
    if (m[2] !== 'z') {
      const low = m[2].toUpperCase();
      steps.push({ n: LETTERS[low] + (m[2] === low ? 0 : 12), at, long, ...(chord ? { chord } : {}) });
      chord = undefined;
    }
    at += long;
  }
  return { steps, long: at };
}

export const read = (id: TuneId, bar: number, text: string, winter = false): Tune => ({ id, bar, ...stepsOf(text), ...(winter ? { winter } : {}) });

const ODE = '"G"B2B2c2d2|"D"d2c2B2A2|"G"G2G2A2B2|';

export const TUNES: readonly Tune[] = [
  read('jakob', 8, '"G"G2A2B2G2|"G"G2A2B2G2|"G"B2c2d4|"G"B2c2d4|"G"dedc"Em"B2G2|"G"dedc"Em"B2G2|"G"G2"D"D2"G"G4|"G"G2"D"D2"G"G4|'),
  read('kortjakje', 8, '"C"C2C2G2G2|"F"A2A2"C"G4|"F"F2F2"C"E2E2|"G"D2D2"C"C4|"C"G2G2"F"F2F2|"C"E2E2"G"D4|"C"G2G2"F"F2F2|"C"E2E2"G"D4|"C"C2C2G2G2|"F"A2A2"C"G4|"F"F2F2"C"E2E2|"G"D2D2"C"C4|'),
  read('ode', 8, `${ODE}"G"B3"D"AA4|${ODE}"D"A3"G"GG4|"D"A2A2"G"B2G2|"D"A2Bc"G"B2G2|"D"A2Bc"G"B2A2|"Em"G2"D"A2D4|${ODE}"D"A3"G"GG4|`),
  read('saints', 8, 'z2"C"C2E2F2|"C"G8|z2"C"C2E2F2|"C"G8|z2"C"C2E2F2|"C"G4E4|"C"C4E4|"G"D8|z2"G"E2E2D2|"C"C6C2|"C"E4G4|"F"G2G2F4|z4"F"E2F2|"C"G4E4|"G"C4D4|"C"C8|'),
  read('cancan', 4, '"C"C4|"G"DFED|"C"G2G2|"F"GAEF|"G"D2D2|"G"DFED|"C"CcBA|"G"GFED|"C"C4|"G"DFED|"C"G2G2|"F"GAEF|"G"D2D2|"G"DFED|"C"CG"G"DE|"C"C4|'),
  read('bells', 8, '"C"E2E2E4|"C"E2E2E4|"C"E2G2C3D|"C"E8|"F"F2F2F3F|"C"F2E2E2EE|"G"E2D2D2E2|"G"D4G4|"C"E2E2E4|"C"E2E2E4|"C"E2G2C3D|"C"E8|"F"F2F2F3F|"C"F2E2E2EE|"G"G2G2F2D2|"C"C8|', true),
];

/** The ten keys of the number row: 1 to 9, then 0. */
export const ROW = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76] as const;

/** Other keys in a row before the light goes away: whoever plays them has something else in mind; s of quiet before it is back */
const OWN = 7;
const BACK = 5;

/** Playing a tune at your own pace: it waits for you at each note. */
export class Follow {
  tune: Tune;
  /** How many of its notes have been played */
  at = 0;
  /** Those of this time of year; round Christmas that one first */
  readonly list: readonly Tune[];
  private others = 0;
  private quiet = 0;

  constructor(winter: boolean, first?: TuneId) {
    this.list = winter ? [...TUNES].sort((a, b) => Number(!!b.winter) - Number(!!a.winter)) : TUNES.filter((t) => !t.winter);
    this.tune = this.list.find((t) => t.id === first) ?? this.list[0];
  }

  /** The key that comes next; null: whoever plays has gone their own way. */
  get next(): number | null {
    return this.others >= OWN ? null : this.tune.steps[this.at]?.n ?? null;
  }

  get left(): number {
    return this.tune.steps.length - this.at;
  }

  /** Whoever plays is with the tune: the last key was the right one, or nothing was played yet. */
  get along(): boolean {
    return !this.others;
  }

  /** Key `n` was played. The step it was; null: another key than the tune's. */
  played(n: number): Step | null {
    this.quiet = 0;
    const s = this.tune.steps[this.at];
    if (!s || this.next === null || s.n !== n) {
      this.others++;
      return null;
    }
    this.others = 0;
    this.at++;
    return s;
  }

  /** `dt` s went by. */
  step(dt: number): void {
    this.quiet += dt;
    if (this.quiet < BACK || !this.others) return;
    // Its light is back where it was, or, after a long while on one's own, from the start.
    if (this.others >= OWN) this.at = 0;
    this.others = 0;
  }

  /** Another tune, or the same from the start. */
  begin(next: boolean): void {
    const { list } = this;
    if (next) this.tune = list[(list.indexOf(this.tune) + 1) % list.length];
    this.at = this.others = this.quiet = 0;
  }
}
