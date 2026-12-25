/**
 * A zombie's voice, worked out sample by sample (25 Dec 2026). It was one buzz through one filter, the same for all of them,
 * and it sounded like what it was. Now there is a throat: pulses that wander, creak and rasp, with breath through them; and
 * a mouth: four resonances in a row that go from one vowel to the next, as wide or as narrow as the one who moans.
 *
 * Low moans, grunts and a sigh; never a scream: it is a family game. Pure numbers in here (throat.test.mjs); how they are
 * kept, placed and how loud: world/zombieVoice.ts.
 */
export const RATE = 22050;

/** Whose: `f0` Hz, `mouth` the size of it (1: a man's; smaller is deeper), and 0..1 how much it creaks, breathes, rasps and how uneven it is. */
export interface Throat { f0: number; mouth: number; creak: number; breath: number; rasp: number; uneven: number }
type Line = readonly (readonly [number, number])[];
/** What it says: its length (s), the vowels it goes through, and over its length (0..1) its pitch, its loudness, the air in it and its creak. */
export interface Take { len: number; vowels: readonly Vowel[]; pitch: Line; loud: Line; air?: Line; creak?: Line }

/** The first four resonances of each vowel (Hz). */
const VOWELS = {
  aa: [700, 1120, 2450, 3300], uh: [560, 1050, 2380, 3250], oo: [340, 820, 2250, 3150], er: [480, 1300, 1700, 3200], oh: [460, 900, 2350, 3200],
} as const;
type Vowel = keyof typeof VOWELS;

/** By kind, in the order of shared/zombies.mjs VARIANTS, the big one last. */
export const THROATS: readonly Throat[] = [
  { f0: 92, mouth: 1, creak: 0.55, breath: 0.35, rasp: 0.45, uneven: 0.035 },
  { f0: 122, mouth: 1.06, creak: 0.35, breath: 0.6, rasp: 0.6, uneven: 0.04 },
  { f0: 74, mouth: 0.93, creak: 0.7, breath: 0.25, rasp: 0.35, uneven: 0.03 },
  { f0: 84, mouth: 0.97, creak: 0.8, breath: 0.45, rasp: 0.55, uneven: 0.05 },
  { f0: 52, mouth: 0.8, creak: 0.5, breath: 0.3, rasp: 0.7, uneven: 0.03 },
];

export const TAKES = {
  /** Wandering about */
  moan: { len: 1.5, vowels: ['oo', 'uh', 'aa', 'oh', 'oo'], pitch: [[0, 0.86], [0.3, 1.12], [0.65, 1.02], [1, 0.72]], loud: [[0, 0], [0.14, 0.8], [0.4, 1], [0.7, 0.7], [1, 0]] },
  /** Further off, and as one comes into the game */
  long: { len: 2.1, vowels: ['uh', 'oh', 'oo', 'uh', 'oo'], pitch: [[0, 0.95], [0.2, 1.04], [0.5, 0.96], [0.8, 0.88], [1, 0.66]], loud: [[0, 0], [0.1, 0.6], [0.3, 0.9], [0.6, 0.75], [1, 0]], creak: [[0, 0.3], [0.6, 0.8], [1, 1.3]] },
  /** Close to you, and as it lashes out */
  near: { len: 0.85, vowels: ['er', 'aa', 'uh'], pitch: [[0, 0.9], [0.25, 1.22], [0.6, 1.1], [1, 0.8]], loud: [[0, 0], [0.1, 1], [0.5, 0.9], [1, 0]], creak: [[0, 1.2], [1, 1]] },
  /** Hit */
  hit: { len: 0.32, vowels: ['uh', 'oh'], pitch: [[0, 1.25], [0.3, 1.05], [1, 0.7]], loud: [[0, 0], [0.08, 1], [0.35, 0.6], [1, 0]] },
  /** Beaten */
  sigh: { len: 1.1, vowels: ['aa', 'uh', 'oo'], pitch: [[0, 1], [0.3, 0.85], [1, 0.5]], loud: [[0, 0], [0.08, 0.8], [0.4, 0.5], [1, 0]], air: [[0, 0.8], [0.5, 1.8], [1, 2.4]] },
} satisfies Record<string, Take>;
export type Said = keyof typeof TAKES;

/** Of `n` voices at once each is this loud (1 alone): a crowd stays under your shots and your friends, and one behind you stands out. */
export const among = (n: number): number => 1 / (1 + 0.22 * Math.max(0, n - 1));

const WIDE = [80, 95, 130, 200]; // Hz: how wide each resonance is
const OPEN = 0.6, SHUT = 0.16; // shares of a pulse: the throat opens slowly and shuts fast
const EVEN = 0.14; // the loudness every take is brought to (its square's mean)
const FLAT: Line = [[0, 1], [1, 1]];

const ease = (k: number) => k * k * (3 - 2 * k);
function along(line: Line, t: number): number {
  for (let i = 1; i < line.length; i++) {
    const [t1, v1] = line[i], [t0, v0] = line[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0));
  }
  return line[line.length - 1][1];
}

/** The same row of numbers (0..1) for the same seed. */
function row(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `take` said by `who`, `slice` samples at a go (so the game never stops for it); the last go returns it all. */
export function* saying(who: Throat, take: Take, seed: number, slice = 2500): Generator<void, Float32Array<ArrayBuffer>> {
  const n = Math.ceil(take.len * RATE);
  const out = new Float32Array(n);
  const rnd = row(seed);
  const a1 = new Float64Array(4), a2 = new Float64Array(4), c1 = new Float64Array(4), c2 = new Float64Array(4);
  const wob = rnd() * 6;
  let phase = 0, pulses = 0, high = 1, long = 1, drift = 0, driftTo = 0, flowWas = 0, source = 0, was = 0;
  let pitch = 1, creak = 1, air = 1, loud = 0;
  for (let i = 0; i < n; i++) {
    const s = i / RATE;
    if (i % 600 === 0) driftTo = rnd() * 2 - 1; // the pitch wanders
    if (i % 32 === 0) {
      const t = i / n;
      pitch = along(take.pitch, t);
      creak = who.creak * along(take.creak ?? FLAT, t);
      air = who.breath * along(take.air ?? FLAT, t);
      loud = along(take.loud, t);
      const at = t * (take.vowels.length - 1), v = Math.min(take.vowels.length - 2, Math.floor(at)), k = ease(at - v);
      const from = VOWELS[take.vowels[v]], to = VOWELS[take.vowels[v + 1]];
      for (let r = 0; r < 4; r++) {
        const f = (from[r] + (to[r] - from[r]) * k) * who.mouth;
        const w = Math.exp((-Math.PI * WIDE[r] * (1 + 0.8 * who.breath)) / RATE);
        c1[r] = 2 * w * Math.cos((2 * Math.PI * f) / RATE);
        c2[r] = -w * w;
      }
    }
    drift += (driftTo - drift) * 0.0009;
    phase += (who.f0 * pitch * long * (1 + 0.018 * Math.sin(2 * Math.PI * 4.6 * s + wob) + 0.03 * drift)) / RATE;
    if (phase >= 1) {
      // The next pulse: a little longer or shorter than the last, and in a creak every other one weak.
      phase -= 1;
      pulses++;
      long = 1 + who.uneven * (rnd() * 2 - 1);
      high = (pulses % 2 ? Math.max(0.05, 1 - 0.75 * creak) : 1) * (1 - 0.25 * rnd());
    }
    const flow = high * (phase < OPEN ? 0.5 * (1 - Math.cos((Math.PI * phase) / OPEN)) : phase < OPEN + SHUT ? Math.cos(((Math.PI / 2) * (phase - OPEN)) / SHUT) : 0);
    let x = ((flow - flowWas) * RATE * 0.06) / who.f0;
    flowWas = flow;
    x += (rnd() * 2 - 1) * air * (0.09 + 0.42 * flow);
    x *= 1 + 0.7 * who.rasp * Math.sin(2 * Math.PI * (26 + 5 * drift) * s);
    source += (x - source) * 0.85;
    x = source;
    for (let r = 0; r < 4; r++) {
      const y = (1 - c1[r] - c2[r]) * x + c1[r] * a1[r] + c2[r] * a2[r];
      a2[r] = a1[r];
      a1[r] = y;
      x = y;
    }
    out[i] = (x - 0.94 * was) * loud * Math.min(1, s / 0.02) * Math.min(1, (take.len - s) / 0.05); // off the lips, and no click at either end
    was = x;
    if (i % slice === slice - 1) yield;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += out[i] * out[i];
  const k = EVEN / Math.sqrt(sum / n || 1);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * k);
  return out;
}

/** The whole of it at once. */
export function said(who: Throat, take: Take, seed: number): Float32Array<ArrayBuffer> {
  const g = saying(who, take, seed);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
