/**
 * The instruments on the Sparrenhof's stage, made in code: each strike and each note worked out as plain numbers (-1 to 1),
 * away from the page (toys/bandWorker.ts). What rings rings as the real thing does: a drum's skin in its few tones, the
 * pitch dropping as the blow wears off; a cymbal in some hundred that don't belong together, the high ones gone first; a
 * string with its overtones a little sharp. No recordings.
 */

/** The parts of the kit, by number: as the messages and the page name them. */
export const KIT = ['bass', 'snare', 'hat', 'open', 'tom', 'tom2', 'floor', 'crash', 'ride', 'pedal'] as const;
export type Part = (typeof KIT)[number];
/** What the keyboard can sound like (the first four); the bass is the party band's own, the pipes and the strings the church's (toys/churchTune.ts) */
export const VOICES = ['piano', 'organ', 'accordion', 'bells', 'bassline', 'pipes', 'strings'] as const;
export type Voice = (typeof VOICES)[number];

/** Numbers that look like chance and are the same every time. */
export function dice(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const TAU = 2 * Math.PI;

/** Adds a tone that dies away: `f` Hz, `loud`, 1/e after `fall` s, from sample `from` on, `at` rad into its swing. */
function tone(out: Float32Array, rate: number, f: number, loud: number, fall: number, from = 0, at = 0): void {
  if (f >= rate * 0.47) return;
  const w = (TAU * f) / rate, r = Math.exp(-1 / (fall * rate));
  // Each sample from the two before it: no sine to work out.
  const c = 2 * r * Math.cos(w), d = r * r;
  let y1 = loud * Math.sin(at - w) / r, y2 = (loud * Math.sin(at - 2 * w)) / d;
  const end = Math.min(out.length, from + Math.ceil(fall * rate * 7));
  for (let i = from; i < end; i++) {
    const y = c * y1 - d * y2;
    y2 = y1;
    y1 = y;
    out[i] += y;
  }
}

/** A tone whose pitch drops from `f * (1 + drop)` to `f` with `settle` s, as a slackening skin's does. */
function skin(out: Float32Array, rate: number, f: number, drop: number, settle: number, loud: number, fall: number, at = 0): void {
  let a = at;
  const end = Math.min(out.length, Math.ceil(fall * rate * 7));
  const k = Math.exp(-1 / (settle * rate)), r = Math.exp(-1 / (fall * rate));
  let d = drop, l = loud;
  for (let i = 0; i < end; i++) {
    out[i] += l * Math.sin(a);
    a += (TAU * f * (1 + d)) / rate;
    d *= k;
    l *= r;
  }
}

/** A second-order filter over `x`: 'low', 'high' or 'band' at `f` Hz. */
export function sieve(x: Float32Array, rate: number, kind: 'low' | 'high' | 'band', f: number, q = 0.707): Float32Array {
  const w = (TAU * Math.min(f, rate * 0.46)) / rate, c = Math.cos(w), a = Math.sin(w) / (2 * q);
  const [b0, b1, b2] = kind === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : kind === 'high' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [a, 0, -a];
  const n = 1 + a, a1 = (-2 * c) / n, a2 = (1 - a) / n;
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = (b0 * v + b1 * x1 + b2 * x2) / n - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
  return x;
}

/** Noise that swells in `up` s and dies away in `fall` s. */
function hiss(rate: number, long: number, roll: () => number, up: number, fall: number): Float32Array {
  const x = new Float32Array(Math.ceil(long * rate));
  const r = Math.exp(-1 / (fall * rate)), n = Math.max(1, up * rate);
  let l = 1;
  for (let i = 0; i < x.length; i++) {
    x[i] = (roll() * 2 - 1) * l * Math.min(1, i / n);
    l *= r;
  }
  return x;
}
const add = (out: Float32Array, x: Float32Array, loud: number, from = 0): void => {
  for (let i = 0; i < x.length && i + from < out.length; i++) out[i + from] += x[i] * loud;
};

/** At its loudest `top`, and faded out over its last 30 ms, so that nothing clicks. */
export function level(x: Float32Array, top: number, rate: number): Float32Array {
  let most = 1e-9;
  for (const v of x) most = Math.max(most, Math.abs(v));
  const k = top / most, n = Math.min(x.length, Math.round(0.03 * rate));
  for (let i = 0; i < x.length; i++) x[i] *= k * Math.min(1, (x.length - 1 - i) / n);
  return x;
}

/** The stick's own knock on whatever it strikes. */
const tick = (out: Float32Array, rate: number, roll: () => number, f: number, loud: number, fall = 0.0022): void => add(out, sieve(hiss(rate, 0.03, roll, 0.0002, fall), rate, 'band', f, 0.8), loud);

/** A drum with two skins: its lowest tone, how long it rings, how hard the stick sounds on it. */
function tom(rate: number, roll: () => number, f: number, ring: number, stick: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * ring * 5.5));
  // What a skin over a drum's air sings, by its lowest tone.
  [[1, 1, 1], [1.52, 0.52, 0.62], [2.03, 0.3, 0.45], [2.31, 0.2, 0.36], [2.66, 0.13, 0.28], [3.1, 0.1, 0.2], [3.62, 0.06, 0.16]].forEach(([n, loud, long]) => {
    skin(out, rate, f * n * (1 + (roll() - 0.5) * 0.012), 0.11, 0.045, loud * (0.85 + 0.3 * roll()), ring * long, roll() * 0.5);
  });
  add(out, sieve(hiss(rate, 0.12, roll, 0.0008, 0.02), rate, 'low', f * 9), 0.9);
  tick(out, rate, roll, 2600, stick);
  return out;
}

/** A sheet of bronze: `many` tones that don't belong together between `lo` and `hi` Hz, the low ones ringing on (`ring` s at 1 kHz), the high ones blooming a moment after the blow. */
function bronze(rate: number, roll: () => number, long: number, lo: number, hi: number, many: number, ring: number, slope: number, bloom: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * long));
  const late = new Float32Array(out.length);
  for (let i = 0; i < many; i++) {
    const u = (i + roll()) / many;
    const f = lo * (hi / lo) ** (u ** 0.72);
    const fall = ring * (f / 1000) ** -0.62 * (0.7 + 0.6 * roll());
    tone(f > 3200 ? late : out, rate, f, (f / 1000) ** slope * (0.4 + 1.2 * roll()), fall, 0, roll() * TAU);
  }
  const n = Math.max(1, bloom * rate);
  for (let i = 0; i < out.length; i++) out[i] += late[i] * (1 - Math.exp(-i / n));
  return out;
}

/** The two hats together or apart: `ring` s they sound on. */
function hats(rate: number, roll: () => number, ring: number, stick: number): Float32Array {
  const out = new Float32Array(Math.ceil(rate * Math.max(0.09, ring * 6)));
  for (let i = 0; i < 46; i++) {
    const f = 3300 + 9500 * ((i + roll()) / 46) ** 0.9;
    tone(out, rate, f, 0.5 + roll(), ring * (0.6 + 0.8 * roll()) * (6000 / f) ** 0.4, 0, roll() * TAU);
  }
  // Two sheets that rattle on each other.
  add(out, sieve(sieve(hiss(rate, out.length / rate, roll, 0.0004, ring * 0.8), rate, 'high', 5200), rate, 'high', 3800), 6.5);
  for (const f of [418, 562, 873]) tone(out, rate, f * (1 + roll() * 0.02), 0.3, Math.min(0.05, ring));
  tick(out, rate, roll, 4300, stick);
  return out;
}

/** A blow on `part`, one of its ways to sound (`way`: no two strikes are the same). */
export function strike(part: Part, rate: number, way = 0): Float32Array {
  const roll = dice(101 + KIT.indexOf(part) * 17 + way * 7);
  for (let i = 0; i < 4; i++) roll();
  const out = (): Float32Array => {
    switch (part) {
      case 'bass': {
        const x = new Float32Array(Math.ceil(rate * 0.75));
        skin(x, rate, 57 + roll(), 1.05, 0.021, 1, 0.13);
        skin(x, rate, 91 + 2 * roll(), 0.5, 0.018, 0.34, 0.07, 0.4);
        skin(x, rate, 148 + 3 * roll(), 0.3, 0.015, 0.16, 0.035, 0.8);
        tick(x, rate, roll, 1700, 1.5, 0.0035); // the beater's felt
        add(x, sieve(hiss(rate, 0.05, roll, 0.0006, 0.008), rate, 'low', 420), 2.4);
        return x;
      }
      case 'snare': {
        const x = new Float32Array(Math.ceil(rate * 0.55));
        for (const [f, l, d] of [[186, 1, 0.075], [279, 0.55, 0.052], [331, 0.45, 0.046], [455, 0.25, 0.03], [612, 0.16, 0.022]]) skin(x, rate, f * (1 + (roll() - 0.5) * 0.02), 0.09, 0.02, l, d, roll());
        // The wires under it: they rattle along, and a little longer.
        const wires = sieve(sieve(hiss(rate, 0.55, roll, 0.0009, 0.062), rate, 'high', 1500), rate, 'low', 9500);
        const after = sieve(hiss(rate, 0.55, roll, 0.012, 0.115), rate, 'band', 4300, 0.6);
        add(x, wires, 2.3);
        add(x, after, 0.75);
        tick(x, rate, roll, 3100, 2.2);
        return x;
      }
      case 'tom': return tom(rate, roll, 171, 0.24, 1.5);
      case 'tom2': return tom(rate, roll, 133, 0.3, 1.4);
      case 'floor': return tom(rate, roll, 87, 0.42, 1.2);
      case 'hat': return hats(rate, roll, 0.034, 5);
      case 'open': return hats(rate, roll, 0.27, 5);
      case 'pedal': return hats(rate, roll, 0.018, 0.4); // shut by the foot: no stick
      case 'crash': {
        const x = bronze(rate, roll, 2.6, 330, 14500, 150, 0.56, -0.12, 0.011);
        add(x, sieve(hiss(rate, 2.4, roll, 0.004, 0.42), rate, 'high', 4200), 5.5);
        tick(x, rate, roll, 2400, 7, 0.003);
        return x;
      }
      case 'ride': {
        const x = bronze(rate, roll, 2.4, 390, 12500, 95, 0.85, -0.3, 0.02);
        for (let i = 0; i < x.length; i++) x[i] *= 0.4;
        // The stick's ping, over the wash.
        for (const f of [2740, 3460, 4180, 5230, 6120]) tone(x, rate, f * (1 + (roll() - 0.5) * 0.01), 3.4, 0.16 * (0.8 + 0.4 * roll()), 0, roll() * TAU);
        tick(x, rate, roll, 5200, 9, 0.0016);
        return x;
      }
    }
  };
  return level(out(), LOUD[part], rate);
}
/** How loud each is at its loudest beside the others */
const LOUD: Record<Part, number> = { bass: 0.95, snare: 0.8, hat: 0.5, open: 0.5, tom: 0.8, tom2: 0.82, floor: 0.88, crash: 0.72, ride: 0.42, pedal: 0.32 };

/** Ways to clap: as many as there are people who do */
export const CLAPS = 9;
/** Somebody's two hands, `who`: the palms, the fingers a moment later, and what the hollow between them says. */
export function clap(rate: number, who = 0): Float32Array {
  const roll = dice(4001 + who * 31);
  for (let i = 0; i < 4; i++) roll();
  const x = new Float32Array(Math.ceil(rate * 0.17));
  const f = 760 + 880 * roll();
  for (const [from, loud] of [[0, 0.65], [0.004 + 0.004 * roll(), 1]]) {
    const at = Math.round(from * rate);
    add(x, sieve(hiss(rate, 0.05, roll, 0.0003, 0.0042), rate, 'band', f, 1.5), 2.4 * loud, at);
    add(x, sieve(hiss(rate, 0.03, roll, 0.0002, 0.0016), rate, 'high', 2300), 0.5 * loud, at);
  }
  add(x, sieve(hiss(rate, 0.16, roll, 0.004, 0.024), rate, 'band', f * 1.15, 0.8), 0.14); // the room's answer
  return level(x, 0.7, rate);
}

/** Hz of a key: 60 is the middle C. */
export const pitch = (n: number): number => 440 * 2 ** ((n - 69) / 12);

/** A key's sound. `loop`: s from where to where it goes round while the key is held; null: it dies away by itself. */
export interface Note {
  x: Float32Array;
  loop: readonly [number, number] | null;
}

/** Key `n` on `voice`. */
export function note(voice: Voice, n: number, rate: number): Note {
  const f = pitch(n);
  const roll = dice(7 + n * 3 + VOICES.indexOf(voice) * 977);
  for (let i = 0; i < 4; i++) roll();
  if (voice === 'piano') {
    // Three strings a key, a hair apart; struck near an eighth of their length, so the eighth overtone is missing.
    const long = Math.max(0.9, Math.min(2.6, 3.4 - (n - 36) * 0.04));
    const x = new Float32Array(Math.ceil(long * rate));
    const stiff = 0.00016 * 2 ** ((n - 48) / 14), ring = 1.5 * 2 ** (-(n - 48) / 26);
    for (let k = 1; k <= 26; k++) {
      const fk = f * k * Math.sqrt(1 + stiff * k * k);
      if (fk > 9000) break;
      const loud = (Math.abs(Math.sin((Math.PI * k) / 8.2)) + 0.04) * k ** -1.05 * Math.exp(-fk / 3600);
      const fall = ring / (1 + 0.22 * k);
      for (const off of [-0.00042, 0.00004, 0.00051]) {
        tone(x, rate, fk * (1 + off), loud * 0.24, fall * 0.42, 0, 0.2);
        tone(x, rate, fk * (1 + off * 0.8), loud * 0.1, fall * 1.7, 0, 0.2);
      }
    }
    // The hammer.
    add(x, sieve(hiss(rate, 0.06, roll, 0.0008, 0.009), rate, 'band', Math.min(2200, 500 + f), 0.7), 0.3);
    const up = 0.0015 * rate;
    for (let i = 0; i < up; i++) x[i] *= i / up;
    return { x: level(x, 0.8, rate), loop: null };
  }
  if (voice === 'bells') {
    const x = new Float32Array(Math.ceil(1.7 * rate));
    for (const [k, l, d] of [[1, 1, 0.55], [2.0, 0.22, 0.4], [3.98, 0.5, 0.2], [9.1, 0.14, 0.06], [10.4, 0.1, 0.045]]) tone(x, rate, f * k, l, d * 2 ** (-(n - 60) / 40));
    tick(x, rate, roll, Math.min(6000, f * 5), 0.5);
    return { x: level(x, 0.7, rate), loop: null };
  }
  if (voice === 'bassline') {
    // A plucked string bass.
    const x = new Float32Array(Math.ceil(0.9 * rate));
    for (let k = 1; k <= 9; k++) tone(x, rate, f * k * (1 + 0.0004 * k * k), (Math.abs(Math.sin((Math.PI * k) / 5.3)) + 0.05) * k ** -1.25, 0.42 / (1 + 0.4 * k), 0, 0.3);
    add(x, sieve(hiss(rate, 0.03, roll, 0.0006, 0.005), rate, 'low', 1400), 0.5);
    return { x: level(x, 0.85, rate), loop: null };
  }
  // Those that go on: a piece that goes round without a seam, whole swings of every tone in it.
  const round = 1.0;
  const lead = 0.06;
  const x = new Float32Array(Math.ceil((lead + round + 0.05) * rate));
  /** Hz as near `v` as fits into the round a whole number of times */
  const fit = (v: number) => Math.round(v * round) / round;
  if (voice === 'organ') {
    // Drawbars: the pipes' lengths over each other; the horn turning slowly before the microphone.
    for (const [k, l] of [[0.5, 0.35], [1, 1], [2, 0.62], [3, 0.4], [4, 0.26], [6, 0.12], [8, 0.1]]) {
      const w = fit(f * k);
      if (w > 9000) continue;
      const at = roll() * TAU;
      for (let i = 0; i < x.length; i++) {
        const t = i / rate - lead;
        x[i] += l * (1 + 0.1 * Math.sin(TAU * 1 * t + k)) * Math.sin(TAU * w * t + at + 0.25 * Math.sin(TAU * 6 * t + k));
      }
    }
  } else if (voice === 'pipes') {
    // A church organ with its stops drawn: pipes of 16 feet, 8, 4, 2 2/3, 2 and the small ones that make it glitter, each
    // with overtones of its own and none quite in tune with the next; the wind before the tone.
    for (const [k, l, off] of [[0.5, 0.42, 0], [1, 1, 0], [1, 0.5, 1], [2, 0.66, -1], [3, 0.34, 1], [4, 0.42, 0], [6, 0.2, 2], [8, 0.2, -2], [12, 0.08, 3]]) {
      for (let h = 1; h <= 5; h++) {
        const w = fit(f * k * h + off * h);
        if (w > 9500 || w < 24) continue;
        const loud = l * h ** -1.7 * (h % 2 ? 1 : 0.75), at = roll() * TAU, step = (TAU * w) / rate;
        for (let i = 0, a = at - TAU * w * lead; i < x.length; i++, a += step) x[i] += loud * Math.sin(a);
      }
    }
    add(x, sieve(hiss(rate, 0.05, roll, 0.004, 0.014), rate, 'band', Math.min(4200, f * 3), 0.9), 0.5);
  } else if (voice === 'strings') {
    // A dozen fiddles: bowed strings, each a little off the others and trembling at a pace of its own.
    for (const [off, l, slow] of [[0, 1, 5], [2, 0.8, 6], [-2, 0.8, 5], [5, 0.55, 7], [-5, 0.55, 6]]) {
      for (let k = 1; k <= 18; k++) {
        const w = fit(f * k + off * (0.5 + 0.25 * k));
        if (w > 7800) break;
        const body = 0.5 + 0.7 * Math.exp(-(((w - 480) / 300) ** 2)) + 0.6 * Math.exp(-(((w - 2700) / 1100) ** 2));
        const at = roll() * TAU, loud = (l * body) / k ** 1.12, step = (TAU * w) / rate, deep = 0.09 * Math.min(4, k), sway = (TAU * slow) / rate;
        for (let i = 0, a = at - TAU * w * lead, b = off - TAU * slow * lead; i < x.length; i++, a += step, b += sway) x[i] += loud * Math.sin(a + deep * Math.sin(b));
      }
    }
  } else {
    // Reeds, three a note, two of them out of tune on purpose: the musette's tremble.
    for (const [off, l] of [[0, 1], [3, 0.7], [-3, 0.7]]) {
      for (let k = 1; k <= 22; k++) {
        const w = fit(f * k + off * (0.6 + 0.4 * k * 0.5));
        if (w > 8200) break;
        const body = 0.35 + Math.exp(-(((w - 900) / 700) ** 2)) + 0.6 * Math.exp(-(((w - 2600) / 900) ** 2));
        const at = roll() * TAU, loud = (l * body * (k % 2 ? 1 : 0.72)) / k;
        const step = (TAU * w) / rate;
        for (let i = 0, a = at - TAU * w * lead; i < x.length; i++, a += step) x[i] += loud * Math.sin(a);
      }
    }
  }
  let most = 0;
  for (const v of x) most = Math.max(most, Math.abs(v));
  const up = lead * 0.5 * rate;
  for (let i = 0; i < x.length; i++) x[i] *= (0.6 / most) * Math.min(1, i / up);
  return { x, loop: [lead, lead + round] };
}
