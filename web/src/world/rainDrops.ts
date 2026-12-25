/**
 * The sound of rain, worked out in code (world/rainSound.ts plays it): loops of the single drops that land near you, and
 * the wash of the thousands further off. No imports, so its test runs in Node (rainDrops.test.mjs).
 *
 * What it rests on: a drop sounds twice, by its blow on what it hits and then by the ring of the bubble of air it takes
 * down into water; and big games lay single drops near the ear over a bed of noise, and change both by the surface you
 * stand on (docs: Liu, Cheng and Tong 2019, a statistical model of rain; Audiokinetic on rain from pure synthesis). So:
 *
 * - `hard`, wet paving: a sharp tick, a little spray after it, and now and then a bubble's plink;
 * - `soft`, grass and soil: a dull tap, no spray;
 * - `roof`, tiles or sheet overhead: a knock that rings low for a few hundredths of a second.
 *
 * Every drop has a place: near ones are loud and rare, far ones soft and many (as many on every square metre), each on
 * its own side. A loop's drops run on over its end into its beginning, so it has no seam.
 *
 * Each maker is a generator that stops every few hundred microseconds of work, so the page can make a loop a little each frame.
 */

export type Surface = 'hard' | 'soft' | 'roof';
/** A loop's two channels (one and the same on a phone). */
export type Loop = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

/** How loud every loop is made: its root mean square. */
export const LEVEL = 0.1;
/** Metres round you within which a drop is heard singly; from there on it is part of the wash. */
const REACH = 7;
const NEAREST = 0.7;
/** Drops heard singly, a second. */
const RATE: Record<Surface, number> = { hard: 230, soft: 190, roof: 260 };

/** Both channels brought to LEVEL together, their rare tallest peaks rounded off below 1. */
function level(loop: Loop): Loop {
  let sum = 0;
  for (const d of loop) for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
  const k = LEVEL / Math.sqrt(sum / (loop.length * loop[0].length) || 1);
  for (const d of new Set(loop)) for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k * 1.05) / 1.05;
  return loop;
}

/** A one-pole low-pass's share a sample for `hz`. */
const pole = (hz: number, rate: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);

/** The rain further off: a soft rush, fuller low down than plain noise, never quite even. */
export function* wash(rate: number, seconds: number, stereo: boolean, rnd: () => number = Math.random): Generator<void, Loop> {
  const n = Math.round(rate * seconds), fade = Math.round(rate * 0.4);
  const top = pole(3800, rate), floor = pole(320, rate), pace = Math.round(rate / 11);
  const made: Float32Array<ArrayBuffer>[] = [];
  for (let c = 0; c < (stereo ? 2 : 1); c++) {
    const raw = new Float32Array(n + fade);
    let a = 0, b = 0, swell = 1, want = 1;
    for (let i = 0; i < raw.length; i++) {
      if (i % 4096 === 0) yield;
      if (i % pace === 0) want = 0.82 + rnd() * 0.36;
      swell += (want - swell) * 0.0005;
      a += (rnd() * 2 - 1 - a) * top;
      b += (a - b) * floor;
      raw[i] = (a - b) * swell;
    }
    // The end runs over into the beginning, as loud in between as before and after.
    const d = raw.slice(0, n);
    for (let i = 0; i < fade; i++) {
      const k = ((i / fade) * Math.PI) / 2;
      d[i] = raw[i] * Math.sin(k) + raw[n + i] * Math.cos(k);
    }
    made.push(d);
  }
  return level([made[0], made[1] ?? made[0]]);
}

/** One drop's sound into `out`, from its first sample; returns how many samples it took. */
function drop(kind: Surface, rate: number, out: Float32Array, rnd: () => number): number {
  const ms = rate / 1000;
  let n = 0;
  if (kind === 'roof') {
    // The knock: the tile or the sheet rings in three tones that die away, the higher the sooner; and the blow itself.
    const f = 210 * 2.9 ** rnd(), tau = (9 + rnd() * 11) * ms;
    n = Math.min(out.length, Math.round(tau * 5));
    let before = 0, blow = 0.3;
    const over = Math.exp(-1 / (0.6 * ms));
    for (let i = 0; i < n; i++) {
      const w = rnd() * 2 - 1;
      out[i] = (w - before) * blow;
      before = w;
      blow *= over;
    }
    for (const [k, loud, sooner] of [[1, 0.6, 1], [1.52, 0.32, 1.7], [2.31, 0.18, 2.6]]) {
      // A tone dying away, each sample worked out of the two before it.
      const turn = (2 * Math.PI * f * k) / rate, r = Math.exp(-sooner / tau), p = 2 * r * Math.cos(turn), q = r * r;
      let y1 = 0, y2 = (-loud * Math.sin(turn)) / r;
      for (let i = 0; i < n; i++) {
        const y = i ? p * y1 - q * y2 : 0;
        out[i] += y;
        y2 = i ? y1 : (-loud * Math.sin(turn)) / r;
        y1 = y;
      }
    }
    return n;
  }
  if (kind === 'soft') {
    // A dull tap, and a breath of the blades it goes through.
    const tau = (1.8 + rnd() * 1.8) * ms, low = pole(700 + rnd() * 900, rate);
    n = Math.min(out.length, Math.round(tau * 6));
    let a = 0, before = 0;
    for (let i = 0; i < n; i++) {
      const w = rnd() * 2 - 1;
      a += (w - a) * low;
      out[i] = a * 3.2 * Math.exp(-i / tau) + (w - before) * 0.07 * Math.exp(-i / (1.1 * ms));
      before = w;
    }
    return n;
  }
  // The tick, the spray it throws up, and for one drop in seven the bubble.
  const tau = (3.5 + rnd() * 5) * ms, high = pole(6500, rate), low = pole(1700, rate);
  const rings = rnd() < 0.14, f = 1500 * 3.1 ** rnd(), ring = (4 + rnd() * 7) * ms, from = Math.round((2.5 + rnd() * 5) * ms);
  n = Math.min(out.length, Math.round(Math.max(tau * 5, rings ? from + ring * 5 : 0)));
  let a = 0, b = 0, before = 0, turn = 0;
  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1;
    a += (w - a) * high;
    b += (a - b) * low;
    out[i] = (w - before) * 0.6 * Math.exp(-i / (0.7 * ms)) + (a - b) * 0.42 * (1 - Math.exp(-i / ms)) * Math.exp(-i / tau);
    if (rings && i >= from) {
      // It rises a little as the bubble closes in on itself.
      const t = i - from;
      turn += ((2 * Math.PI * f) / rate) * (1 + (0.1 * t) / ring);
      out[i] += 0.42 * Math.sin(turn) * Math.exp(-t / ring);
    }
    before = w;
  }
  return n;
}

/** The single drops near you on this surface. */
export function* drops(kind: Surface, rate: number, seconds: number, stereo: boolean, rnd: () => number = Math.random): Generator<void, Loop> {
  const n = Math.round(rate * seconds), count = Math.round(RATE[kind] * seconds);
  const left = new Float32Array(n), right = stereo ? new Float32Array(n) : left;
  const one = new Float32Array(Math.round(rate * 0.11));
  for (let j = 0; j < count; j++) {
    if (j % 24 === 0) yield;
    // As many on every square metre; overhead a roof is one to four metres off.
    const r = kind === 'roof' ? 1.1 + rnd() * 3 : Math.sqrt(NEAREST ** 2 + rnd() * (REACH ** 2 - NEAREST ** 2));
    const loud = (0.35 + 0.65 * rnd() ** 2) / r;
    const len = drop(kind, rate, one, rnd);
    // The air and the ear take the sharpest off a drop further away.
    const dull = pole(16000 / (1 + 0.22 * r), rate);
    const side = Math.sin(rnd() * 2 * Math.PI) * (kind === 'roof' ? 0.65 : 0.95);
    const turn = ((side + 1) * Math.PI) / 4, gl = Math.cos(turn) * loud, gr = Math.sin(turn) * loud;
    const late = Math.round(side * 0.0006 * rate); // the far ear hears it a moment later
    const at = Math.floor(rnd() * n);
    let y = 0;
    for (let i = 0; i < len; i++) {
      y += (one[i] - y) * dull;
      if (stereo) {
        left[(at + i + Math.max(0, late)) % n] += y * gl;
        right[(at + i + Math.max(0, -late)) % n] += y * gr;
      } else left[(at + i) % n] += y * loud * 0.7;
    }
  }
  return level([left, right]);
}

/** A far roll of thunder: a deep rumble in a few slow swells, dying away over some seconds. */
export function* thunder(rate: number, stereo: boolean, rnd: () => number = Math.random): Generator<void, Loop> {
  const n = Math.round(rate * 7);
  const made: Float32Array<ArrayBuffer>[] = [];
  let peak = 0;
  for (let c = 0; c < (stereo ? 2 : 1); c++) {
    const d = new Float32Array(n);
    let y = 0, z = 0, env = 0;
    for (let i = 0; i < n; i++) {
      if (i % 4096 === 0) yield;
      const s = i / rate;
      // Noise smoothed twice.
      y = 0.985 * y + 0.015 * (rnd() * 2 - 1);
      z = 0.97 * z + 0.03 * y;
      if (i % 128 === 0) {
        env = 0;
        [0.15, 0.9, 1.7, 2.9].forEach((at, j) => (env += Math.exp(-((s - at - c * 0.05) ** 2) / (0.35 + j * 0.25)) * (1 - j * 0.18)));
        env *= Math.min(1, s / 0.4) * Math.exp(-s / 3.2);
      }
      d[i] = z * env;
      peak = Math.max(peak, Math.abs(d[i]));
    }
    made.push(d);
  }
  for (const d of made) for (let i = 0; i < n; i++) d[i] *= 0.9 / (peak || 1);
  return [made[0], made[1] ?? made[0]];
}

/** What is made, in this order: the rush first, so the rain is heard at once. */
export const PARTS = ['wash', 'hard', 'soft', 'roof', 'thunder'] as const;
export type Part = (typeof PARTS)[number];

export const make = (part: Part, rate: number, seconds: number, stereo: boolean, rnd: () => number = Math.random): Generator<void, Loop> =>
  part === 'wash' ? wash(rate, seconds, stereo, rnd) : part === 'thunder' ? thunder(rate, stereo, rnd) : drops(part, rate, seconds, stereo, rnd);

/** Where you hear it from. */
export interface Ear {
  /** In a house (its walls muffle what is outdoors besides: sound.ts) */
  indoors: boolean;
  /** Outdoors under a roof, a canopy, a shelter */
  covered: boolean;
  /** Behind the wheel, through your own eyes: under the car's sheet roof */
  cab: boolean;
  /** How much of the ground round you is hard, 0 to 1 */
  hard: number;
  /** Metres above the ground: from the air no drop is heard landing */
  high: number;
}

export interface Mix {
  wash: number;
  /** The wash's highest tones, Hz */
  washCut: number;
  hard: number;
  soft: number;
  roof: number;
  roofCut: number;
  /** How fast the roof's loop plays: a car's thin sheet rings higher than tiles */
  roofRate: number;
}

/** How loud each loop is there, in a downpour. */
export function mix(e: Ear): Mix {
  const up = Math.max(0, Math.min(1, (e.high - 3) / 9)), far = Math.max(0, Math.min(1, (e.high - 10) / 50));
  const hard = Math.sqrt(Math.max(0, Math.min(1, e.hard))), soft = Math.sqrt(1 - Math.max(0, Math.min(1, e.hard)));
  if (e.cab) return { wash: 0.08, washCut: 1300, hard: 0, soft: 0, roof: 0.42, roofCut: 5200, roofRate: 1.6 };
  if (e.indoors) return { wash: 0.075, washCut: 2600, hard: 0, soft: 0, roof: 0.11, roofCut: 1500, roofRate: 1 };
  if (e.covered) return { wash: 0.21, washCut: 4600, hard: 0.07 * hard, soft: 0.04 * soft, roof: 0.42, roofCut: 6000, roofRate: 1 };
  return { wash: 0.29 * (1 - 0.6 * far), washCut: 9000 - 5000 * far, hard: 0.26 * hard * (1 - up), soft: 0.2 * soft * (1 - up), roof: 0, roofCut: 6000, roofRate: 1 };
}
