/**
 * What your hands and your body do, heard: a gun's parts in your hands, worked out sample by sample (25 Dec 2026). A reload was two to four short
 * beeps, the pump and the bolt two more, and changing guns or bringing one up made no sound at all. Now every part that is
 * let go, slid or pushed home is struck: a burst of a millisecond or two into the tones of what it is made of, a little
 * bounce after it, and the weight of it under it. The hands and the clothes are heard as well.
 *
 * A door is made of the same things (world/doorSound.ts).
 *
 * Pure numbers in here (handling.test.mjs); how they are kept and played: handlingSound.ts.
 */
export const RATE = 32000;

/** What it is made of: its tones (Hz, how long each rings (s), how loud). None of them in tune with another, as in a real part. */
const STUFF = {
  /** Small steel: a slide, a catch, a firing pin */
  steel: [[1870, 0.016, 0.55], [2960, 0.02, 0.85], [4390, 0.017, 0.75], [6320, 0.012, 0.5], [8870, 0.008, 0.3]],
  /** Heavy steel: a bolt, a pump */
  heavy: [[930, 0.02, 0.8], [1690, 0.024, 0.85], [2810, 0.021, 0.7], [4270, 0.015, 0.45], [6890, 0.009, 0.25]],
  /** A magazine, a stock: hard plastic, dull */
  hard: [[410, 0.009, 1], [870, 0.008, 0.85], [1580, 0.006, 0.55], [2840, 0.004, 0.35]],
  /** A tube: hollow */
  tube: [[205, 0.05, 1], [436, 0.04, 0.8], [905, 0.026, 0.5], [1790, 0.014, 0.3]],
  /** A body coming down: dull and short */
  soft: [[94, 0.03, 1], [167, 0.022, 0.6], [318, 0.012, 0.3]],
  /** A door's leaf, wood or panel; a pane of glass in its frame; a garage door's steel */
  leaf: [[92, 0.05, 1], [171, 0.042, 0.8], [286, 0.03, 0.5], [520, 0.018, 0.32], [1040, 0.009, 0.16]],
  pane: [[118, 0.045, 1], [237, 0.035, 0.6], [690, 0.02, 0.3], [1720, 0.014, 0.2], [3350, 0.009, 0.1]],
  sheet: [[146, 0.05, 1], [322, 0.042, 0.8], [611, 0.034, 0.55], [1230, 0.022, 0.34], [2460, 0.013, 0.2]],
  /** A shell's brass and plastic */
  shell: [[1240, 0.008, 0.8], [2390, 0.011, 0.7], [3870, 0.009, 0.5], [5940, 0.006, 0.3]],
} as const satisfies Record<string, readonly (readonly [number, number, number])[]>;
type Stuff = keyof typeof STUFF;

/** Struck: `at` s in, what, how hard; `low`: the weight under it (Hz). */
interface Hit { at: number; hit: Stuff; loud: number; low?: number }
/** Sliding for `len` s: the noise of it goes from `from` to `to` Hz, `rough` 0 smooth .. 1 in teeth. */
interface Slide { at: number; slide: number; from: number; to: number; loud: number; rough?: number }
/** Clothes and a strap, for `len` s. */
interface Cloth { at: number; cloth: number; loud: number }
/** A hinge or wood that sticks and slips for `len` s, `from` to `to` times a second, ringing at `hz` */
interface Creak { at: number; creak: number; from: number; to: number; hz: number; loud: number }
/** Air let out through the mouth for `breath` s: no voice in it */
interface Breath { at: number; breath: number; loud: number }
type Made = Hit | Slide | Cloth | Creak | Breath;

/** Each thing the hands do to a gun: what sounds, from when it begins. `home`: s in at which it is where it goes. */
export const PARTS = {
  /** The magazine's catch pressed */
  catch: { home: 0.004, made: [{ at: 0, hit: 'steel', loud: 0.28 }, { at: 0.005, hit: 'hard', loud: 0.24 }] },
  /** The magazine slides out and falls free */
  magOut: { home: 0.09, made: [{ at: 0, slide: 0.085, from: 1900, to: 950, loud: 0.3, rough: 0.5 }, { at: 0.088, hit: 'hard', loud: 0.42, low: 230 }] },
  /** The new one goes up into it and catches */
  magIn: { home: 0.115, made: [{ at: 0, cloth: 0.11, loud: 0.16 }, { at: 0.03, slide: 0.08, from: 900, to: 2100, loud: 0.34, rough: 0.6 }, { at: 0.112, hit: 'hard', loud: 1, low: 165 }, { at: 0.121, hit: 'steel', loud: 0.42 }] },
  /** The pistol's slide let go: forward and shut */
  slideHome: { home: 0.026, made: [{ at: 0, slide: 0.024, from: 2600, to: 4200, loud: 0.3 }, { at: 0.024, hit: 'steel', loud: 0.95, low: 240 }, { at: 0.036, hit: 'steel', loud: 0.3 }] },
  /** The rifle's bolt let go */
  boltGo: { home: 0.034, made: [{ at: 0, hit: 'hard', loud: 0.35 }, { at: 0.006, slide: 0.026, from: 1700, to: 3000, loud: 0.34 }, { at: 0.032, hit: 'heavy', loud: 1, low: 190 }, { at: 0.045, hit: 'steel', loud: 0.36 }] },
  /** The sniper rifle's bolt: up and back */
  boltBack: { home: 0.19, made: [{ at: 0, hit: 'steel', loud: 0.36 }, { at: 0.05, slide: 0.13, from: 1500, to: 2700, loud: 0.34, rough: 0.35 }, { at: 0.186, hit: 'heavy', loud: 0.6, low: 210 }] },
  /** and forward and down */
  boltHome: { home: 0.21, made: [{ at: 0, slide: 0.12, from: 2500, to: 1500, loud: 0.34, rough: 0.35 }, { at: 0.12, hit: 'heavy', loud: 0.66, low: 190 }, { at: 0.208, hit: 'steel', loud: 0.55, low: 260 }] },
  /** The shotgun's pump back, and home */
  pumpBack: { home: 0.09, made: [{ at: 0, slide: 0.086, from: 800, to: 1900, loud: 0.46, rough: 0.7 }, { at: 0.087, hit: 'heavy', loud: 0.85, low: 150 }, { at: 0.102, hit: 'shell', loud: 0.24 }] },
  pumpHome: { home: 0.08, made: [{ at: 0, slide: 0.076, from: 1800, to: 900, loud: 0.42, rough: 0.7 }, { at: 0.077, hit: 'heavy', loud: 1, low: 140 }, { at: 0.09, hit: 'hard', loud: 0.4 }] },
  /** A shell pushed into the tube under the barrel */
  shell: { home: 0.08, made: [{ at: 0, cloth: 0.07, loud: 0.1 }, { at: 0.012, slide: 0.062, from: 1100, to: 2300, loud: 0.3, rough: 0.8 }, { at: 0.074, hit: 'shell', loud: 0.6 }, { at: 0.082, hit: 'hard', loud: 0.55, low: 210 }] },
  /** A rocket slid into the tube on your shoulder, and home */
  rocket: { home: 0.5, made: [{ at: 0, hit: 'tube', loud: 0.3 }, { at: 0.02, slide: 0.46, from: 420, to: 900, loud: 0.42, rough: 0.4 }, { at: 0.49, hit: 'tube', loud: 1, low: 92 }, { at: 0.52, hit: 'steel', loud: 0.34 }] },
  /** The grenade launcher: its latch, the barrel fallen open, a grenade in, and shut */
  latch: { home: 0.006, made: [{ at: 0, hit: 'steel', loud: 0.5 }, { at: 0.008, hit: 'hard', loud: 0.3 }] },
  open: { home: 0.02, made: [{ at: 0, hit: 'tube', loud: 0.55, low: 130 }, { at: 0.012, hit: 'heavy', loud: 0.3 }] },
  grenade: { home: 0.13, made: [{ at: 0, slide: 0.12, from: 700, to: 420, loud: 0.34, rough: 0.2 }, { at: 0.122, hit: 'tube', loud: 0.75, low: 150 }] },
  shut: { home: 0.006, made: [{ at: 0, hit: 'tube', loud: 0.8, low: 112 }, { at: 0.004, hit: 'heavy', loud: 0.8 }, { at: 0.02, hit: 'steel', loud: 0.36 }] },
  /** The laser rifle's cell out, and the new one seated */
  cellOut: { home: 0.06, made: [{ at: 0, hit: 'hard', loud: 0.3 }, { at: 0.004, slide: 0.05, from: 2300, to: 1300, loud: 0.2 }, { at: 0.056, hit: 'hard', loud: 0.4, low: 260 }] },
  cellIn: { home: 0.07, made: [{ at: 0, slide: 0.06, from: 1300, to: 2500, loud: 0.22 }, { at: 0.064, hit: 'hard', loud: 0.85, low: 200 }, { at: 0.078, hit: 'steel', loud: 0.3 }] },
  /** The trigger on an empty chamber */
  empty: { home: 0.002, made: [{ at: 0, hit: 'steel', loud: 0.5 }, { at: 0.001, hit: 'heavy', loud: 0.22 }] },
  /** A palm against a full magazine: nothing to load */
  pat: { home: 0.02, made: [{ at: 0, cloth: 0.05, loud: 0.16 }, { at: 0.02, hit: 'hard', loud: 0.6, low: 205 }, { at: 0.034, hit: 'steel', loud: 0.12 }] },
  /** A gun put away; another one taken up: a light one, one with a stock, a tube */
  away: { home: 0.12, made: [{ at: 0, cloth: 0.24, loud: 0.42 }, { at: 0.03, hit: 'hard', loud: 0.16 }] },
  light: { home: 0.1, made: [{ at: 0, cloth: 0.16, loud: 0.3 }, { at: 0.085, hit: 'hard', loud: 0.42, low: 260 }, { at: 0.15, hit: 'steel', loud: 0.24 }, { at: 0.158, hit: 'steel', loud: 0.12 }] },
  stock: { home: 0.12, made: [{ at: 0, cloth: 0.22, loud: 0.4 }, { at: 0.09, hit: 'hard', loud: 0.6, low: 185 }, { at: 0.14, hit: 'steel', loud: 0.14 }, { at: 0.171, hit: 'heavy', loud: 0.2 }, { at: 0.2, hit: 'steel', loud: 0.1 }] },
  tube: { home: 0.16, made: [{ at: 0, cloth: 0.3, loud: 0.5 }, { at: 0.13, hit: 'tube', loud: 0.5, low: 110 }, { at: 0.19, hit: 'hard', loud: 0.3 }] },
  /** Up to the eye, and down again */
  up: { home: 0.09, made: [{ at: 0, cloth: 0.15, loud: 0.26 }, { at: 0.085, hit: 'hard', loud: 0.12 }] },
  down: { home: 0.08, made: [{ at: 0, cloth: 0.14, loud: 0.17 }] },
  // Your body (bodySound.ts): down on a knee and up, off the ground and down on it.
  crouch: { home: 0.1, made: [{ at: 0, cloth: 0.24, loud: 0.5 }, { at: 0.12, cloth: 0.2, loud: 0.3 }] },
  rise: { home: 0.1, made: [{ at: 0, cloth: 0.26, loud: 0.42 }] },
  leap: { home: 0.06, made: [{ at: 0, cloth: 0.2, loud: 0.6 }] },
  landing: { home: 0, made: [{ at: 0, hit: 'soft', loud: 1, low: 64 }, { at: 0.015, cloth: 0.2, loud: 0.5 }] },
  /** Down from a height, a hand after your feet: on earth or stone, on boards, on a metal sheet; and the air it knocks out of you */
  thud: { home: 0, made: [{ at: 0, hit: 'soft', loud: 0.95, low: 44 }, { at: 0.014, hit: 'soft', loud: 0.42, low: 71 }, { at: 0.02, cloth: 0.3, loud: 0.9 }, { at: 0.09, hit: 'soft', loud: 0.4, low: 92 }] },
  boards: { home: 0, made: [{ at: 0, hit: 'leaf', loud: 0.9, low: 58 }, { at: 0.02, cloth: 0.28, loud: 0.8 }, { at: 0.03, creak: 0.12, from: 40, to: 70, hz: 540, loud: 0.2 }, { at: 0.09, hit: 'leaf', loud: 0.36 }] },
  plate: { home: 0, made: [{ at: 0, hit: 'sheet', loud: 0.85, low: 52 }, { at: 0.02, cloth: 0.28, loud: 0.8 }, { at: 0.09, hit: 'sheet', loud: 0.34 }] },
  huff: { home: 0, made: [{ at: 0, breath: 0.36, loud: 1 }] },
  /** A landing roll: a hand, the shoulder, the back and the hips over the ground, and the feet again */
  tumble: { home: 0, made: [{ at: 0, cloth: 0.5, loud: 1.1 }, { at: 0.07, hit: 'soft', loud: 0.45, low: 88 }, { at: 0.17, hit: 'soft', loud: 0.7, low: 58 }, { at: 0.3, hit: 'soft', loud: 0.55, low: 66 }, { at: 0.5, hit: 'soft', loud: 0.6, low: 74 }, { at: 0.55, cloth: 0.16, loud: 0.5 }] },
  /** Into a horse's saddle: the leather takes your weight; and off it */
  saddleUp: { home: 0.34, made: [{ at: 0, cloth: 0.3, loud: 0.5 }, { at: 0.1, slide: 0.22, from: 420, to: 640, loud: 0.5, rough: 1 }, { at: 0.34, hit: 'soft', loud: 0.5, low: 90 }, { at: 0.37, slide: 0.16, from: 700, to: 480, loud: 0.36, rough: 1 }, { at: 0.47, hit: 'steel', loud: 0.1 }] },
  saddleOff: { home: 0.1, made: [{ at: 0, slide: 0.2, from: 600, to: 430, loud: 0.45, rough: 1 }, { at: 0.08, cloth: 0.3, loud: 0.5 }, { at: 0.3, hit: 'steel', loud: 0.08 }] },
  /** A bike's stand kicked up, and the saddle's springs; and down again */
  stand: { home: 0.11, made: [{ at: 0, cloth: 0.2, loud: 0.4 }, { at: 0.05, hit: 'steel', loud: 0.4 }, { at: 0.11, hit: 'heavy', loud: 0.5, low: 300 }, { at: 0.2, slide: 0.1, from: 900, to: 700, loud: 0.24, rough: 1 }] },
  standDown: { home: 0.07, made: [{ at: 0, hit: 'steel', loud: 0.34 }, { at: 0.07, hit: 'heavy', loud: 0.6, low: 240 }, { at: 0.09, cloth: 0.2, loud: 0.3 }] },
  /** A car door's handle, its latch, and the rubber letting go; the belt pulled over and clicked in */
  handle: { home: 0.045, made: [{ at: 0, hit: 'hard', loud: 0.5, low: 210 }, { at: 0.045, hit: 'heavy', loud: 0.34 }, { at: 0.07, slide: 0.12, from: 380, to: 700, loud: 0.26 }] },
  belt: { home: 0.35, made: [{ at: 0, slide: 0.3, from: 2200, to: 3000, loud: 0.14, rough: 0.2 }, { at: 0.34, hit: 'hard', loud: 0.5 }, { at: 0.352, hit: 'steel', loud: 0.36 }] },
  /** The map taken out: paper opened, twice over; and folded away */
  mapOut: { home: 0.02, made: [{ at: 0, cloth: 0.16, loud: 0.14 }, { at: 0.005, slide: 0.07, from: 1700, to: 3000, loud: 0.26, rough: 0.9 }, { at: 0.09, slide: 0.045, from: 2700, to: 3500, loud: 0.16, rough: 1 }, { at: 0.15, slide: 0.08, from: 3000, to: 2100, loud: 0.2, rough: 0.8 }] },
  mapAway: { home: 0.02, made: [{ at: 0, slide: 0.06, from: 2700, to: 1800, loud: 0.22, rough: 0.9 }, { at: 0.07, slide: 0.03, from: 2200, to: 1700, loud: 0.12, rough: 1 }, { at: 0.08, cloth: 0.1, loud: 0.16 }] },
  /** A car come to a stop on its brakes: the pads creak, the body comes back on its springs */
  halt: { home: 0.06, made: [{ at: 0, slide: 0.08, from: 560, to: 460, loud: 0.2, rough: 0.9 }, { at: 0.06, hit: 'soft', loud: 0.6, low: 58 }, { at: 0.3, slide: 0.07, from: 420, to: 500, loud: 0.07, rough: 0.9 }] },
  // Doors (world/doorSound.ts). One inside: its lever and the latch let go, a dry hinge, and shut again.
  lever: { home: 0.052, made: [{ at: 0, hit: 'hard', loud: 0.34 }, { at: 0.012, slide: 0.04, from: 1500, to: 2100, loud: 0.12, rough: 0.4 }, { at: 0.052, hit: 'steel', loud: 0.34, low: 300 }, { at: 0.075, slide: 0.1, from: 260, to: 420, loud: 0.24 }] },
  hinge: { home: 0.2, made: [{ at: 0, creak: 0.46, from: 30, to: 64, hz: 610, loud: 0.4 }] },
  hingeBack: { home: 0.2, made: [{ at: 0, creak: 0.4, from: 60, to: 34, hz: 570, loud: 0.34 }] },
  leafShut: { home: 0, made: [{ at: 0, hit: 'leaf', loud: 0.95, low: 82 }, { at: 0.011, hit: 'steel', loud: 0.42 }, { at: 0.03, hit: 'hard', loud: 0.2 }, { at: 0.055, hit: 'steel', loud: 0.14 }] },
  /** One to the street: heavier, its bolts drawn, the rubber round it letting go; and falling into it again */
  bolts: { home: 0.075, made: [{ at: 0, hit: 'heavy', loud: 0.4, low: 230 }, { at: 0.05, hit: 'steel', loud: 0.4 }, { at: 0.075, hit: 'heavy', loud: 0.34 }, { at: 0.11, slide: 0.17, from: 300, to: 620, loud: 0.36 }] },
  frontShut: { home: 0.035, made: [{ at: 0, slide: 0.05, from: 520, to: 300, loud: 0.26 }, { at: 0.035, hit: 'leaf', loud: 1.05, low: 64 }, { at: 0.05, hit: 'heavy', loud: 0.5, low: 120 }, { at: 0.085, hit: 'steel', loud: 0.3 }] },
  /** A glass door on its rollers, for as long as it goes; against its stop */
  glide: { home: 0.03, made: [{ at: 0, hit: 'heavy', loud: 0.34, low: 180 }, { at: 0.03, slide: 0.68, from: 210, to: 330, loud: 0.6, rough: 0.45 }, { at: 0.05, slide: 0.62, from: 1250, to: 1700, loud: 0.12, rough: 0.8 }] },
  glideEnd: { home: 0, made: [{ at: 0, hit: 'pane', loud: 0.72, low: 88 }, { at: 0.02, hit: 'hard', loud: 0.25 }, { at: 0.055, hit: 'pane', loud: 0.18 }] },
  /** A garage door: its sheets over the rollers one by one */
  sheets: { home: 0.04, made: [{ at: 0, hit: 'heavy', loud: 0.4, low: 150 }, { at: 0.02, slide: 0.74, from: 380, to: 640, loud: 0.42, rough: 0.9 }, ...[0.1, 0.2, 0.3, 0.4, 0.49, 0.58, 0.67].map((at, i) => ({ at, hit: 'sheet' as const, loud: 0.3 + 0.05 * (i % 3) }))] },
  sheetsEnd: { home: 0, made: [{ at: 0, hit: 'sheet', loud: 0.85, low: 70 }, { at: 0.03, hit: 'heavy', loud: 0.35 }, { at: 0.075, hit: 'sheet', loud: 0.28 }] },
  /** A low gate that swings both ways: a push, and it flaps still */
  flap: { home: 0, made: [{ at: 0, hit: 'leaf', loud: 0.4 }, { at: 0.03, creak: 0.24, from: 48, to: 80, hz: 820, loud: 0.26 }] },
  flapEnd: { home: 0, made: [{ at: 0, hit: 'leaf', loud: 0.42 }, { at: 0.15, hit: 'leaf', loud: 0.22 }, { at: 0.29, hit: 'leaf', loud: 0.11 }] },
  /** Thrown open by a zombie: its weight against the leaf, the latch torn out, the leaf against the wall */
  shoved: { home: 0, made: [{ at: 0, hit: 'soft', loud: 0.7, low: 58 }, { at: 0.004, hit: 'leaf', loud: 1, low: 74 }, { at: 0.012, hit: 'heavy', loud: 0.7 }, { at: 0.03, hit: 'steel', loud: 0.5 }, { at: 0.3, hit: 'leaf', loud: 0.85, low: 96 }, { at: 0.33, hit: 'steel', loud: 0.25 }, { at: 0.39, hit: 'hard', loud: 0.3 }, { at: 0.46, hit: 'steel', loud: 0.16 }] },
} as const satisfies Record<string, { home: number; made: readonly Made[] }>;
export type Part = keyof typeof PARTS;

/** The same row of numbers (0..1) for the same seed. */
function row(seed: number): () => number {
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

/** A two-pole band of `f` Hz, `q` narrow, over noise that changes its place as it goes. */
function band(out: Float32Array, from: number, to: number, each: (k: number) => { f: number; q: number; loud: number }, rand: () => number): void {
  let y1 = 0, y2 = 0, x1 = 0, x2 = 0, b0 = 0, a1 = 0, a2 = 0, loud = 0;
  for (let i = from; i < to && i < out.length; i++) {
    if ((i - from) % 16 === 0) {
      const s = each((i - from) / (to - from));
      const w = (2 * Math.PI * Math.min(s.f, RATE * 0.45)) / RATE;
      const al = Math.sin(w) / (2 * s.q);
      b0 = al / (1 + al);
      a1 = (-2 * Math.cos(w)) / (1 + al);
      a2 = (1 - al) / (1 + al);
      loud = s.loud;
    }
    const x = rand() * 2 - 1;
    const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] += y * loud;
  }
}

function strike(out: Float32Array, h: Hit, tune: number, rand: () => number): void {
  // The part itself, and once more a hundredth of a second later: it bounces.
  for (const [late, share] of [[0, 1], [0.007 + rand() * 0.008, 0.26]]) {
    const from = Math.round((h.at + late) * RATE);
    const loud = h.loud * share;
    for (const [hz, rings, level] of STUFF[h.hit]) {
      const f = hz * tune * (0.985 + rand() * 0.03);
      const w = (2 * Math.PI * f) / RATE;
      const fade = Math.exp(-1 / (rings * RATE));
      const n = Math.min(out.length - from, Math.ceil(rings * RATE * 6));
      const turn = rand() * 6.283;
      let e = level * loud * 0.24;
      for (let i = 0; i < n; i++) {
        out[from + i] += Math.sin(w * i + turn) * e * Math.min(1, i / 10);
        e *= fade;
      }
    }
    // The touch itself: a millisecond and a half of noise.
    const tap = Math.round(RATE * 0.0016);
    for (let i = 0; i < tap && from + i < out.length; i++) out[from + i] += (rand() * 2 - 1) * Math.sin((Math.PI * i) / tap) * 0.4 * loud;
  }
  if (!h.low) return;
  const from = Math.round(h.at * RATE);
  const n = Math.min(out.length - from, Math.round(RATE * 0.07));
  let turn = 0;
  for (let i = 0; i < n; i++) {
    turn += (2 * Math.PI * h.low * (1 - 0.4 * (i / n))) / RATE;
    out[from + i] += Math.sin(turn) * 0.42 * h.loud * Math.min(1, i / 40) * Math.exp(-i / (RATE * 0.017));
  }
}

/** It sticks and slips: a row of small ticks into three tones of the wood, never quite evenly. */
function creaking(out: Float32Array, c: Creak, tune: number, rand: () => number): void {
  for (let t = 0; t < c.creak;) {
    const k = t / c.creak;
    const e = c.loud * Math.sin(Math.PI * Math.min(1, k + 0.04)) ** 0.7 * (0.55 + 0.45 * rand());
    const from = Math.round((c.at + t) * RATE);
    for (const [x, rings, level] of [[1, 0.0075, 1], [1.63, 0.006, 0.7], [2.74, 0.0035, 0.45]]) {
      const w = (2 * Math.PI * c.hz * x * tune * (1 + 0.12 * k)) / RATE, n = Math.min(out.length - from, Math.round(rings * 5 * RATE));
      for (let i = 0; i < n; i++) out[from + i] += Math.sin(w * i) * e * level * 0.3 * Math.min(1, i / 6) * Math.exp(-i / (rings * RATE));
    }
    t += (0.75 + 0.5 * rand()) / (c.from + (c.to - c.from) * k);
  }
}

/** One part, `RATE` samples a second, -1..1; `seed`: another take of it, a shade higher or lower. */
export function noise(part: Part, seed: number): Float32Array<ArrayBuffer> {
  const made: readonly Made[] = PARTS[part].made;
  const rand = row(seed + 1);
  for (let i = 0; i < 4; i++) rand();
  const tune = 0.95 + rand() * 0.1;
  const len = Math.max(...made.map((m) => m.at + ('slide' in m ? m.slide + 0.01 : 'cloth' in m ? m.cloth + 0.01 : 'creak' in m ? m.creak + 0.05 : 'breath' in m ? m.breath + 0.01 : m.hit === 'tube' || m.hit === 'leaf' || m.hit === 'pane' || m.hit === 'sheet' ? 0.24 : 0.14)));
  const out = new Float32Array(Math.ceil(len * RATE));
  for (const m of made) {
    const from = Math.round(m.at * RATE);
    if ('hit' in m) strike(out, m, tune, rand);
    else if ('creak' in m) creaking(out, m, tune, rand);
    else if ('breath' in m) {
      // The throat's noise and the mouth's over it, both lower as the air goes: out at once, then ebbing away.
      const air = (k: number) => Math.min(1, k * 11) * (1 - k) ** 1.6;
      const to = from + Math.round(m.breath * RATE);
      band(out, from, to, (k) => ({ f: 620 - 190 * k, q: 1.2, loud: m.loud * 0.7 * air(k) }), rand);
      band(out, from, to, (k) => ({ f: 1800 - 560 * k, q: 0.9, loud: m.loud * 0.4 * air(k) }), rand);
    }
    else if ('slide' in m) {
      // Faster towards its end; in teeth, it goes by jerks.
      let jerk = 1;
      band(out, from, from + Math.round(m.slide * RATE), (k) => {
        if (rand() < 0.3) jerk = 1 - (m.rough ?? 0) * rand();
        return { f: m.from + (m.to - m.from) * k, q: 1.6, loud: m.loud * jerk * Math.sin(Math.PI * Math.min(1, k * 1.15 + 0.02)) ** 0.7 };
      }, rand);
    } else {
      const folds = 9 + rand() * 6;
      const start = rand() * 6;
      band(out, from, from + Math.round(m.cloth * RATE), (k) => ({ f: 1500 + 900 * Math.sin(k * 5 + start), q: 0.6, loud: m.loud * 0.5 * Math.sin(Math.PI * k) * (0.55 + 0.45 * Math.sin(k * folds + start)) }), rand);
    }
  }
  const last = Math.round(RATE * 0.006);
  for (let i = 0; i < last; i++) out[out.length - 1 - i] *= i / last;
  return out;
}

/** What is heard when: the part, and `at` s from now (where it begins). */
export interface Work { at: number; part: Part }
const home = (part: Part, at: number): Work => ({ part, at: Math.max(0, at - PARTS[part].home) });

/**
 * A reload of `time` s of gun `w`, in step with the hands (weapon.ts animateParts): `empty`: nothing was left in it, so the
 * pistol's slide and the rifle's bolt are let go at the end. Others' figures reload in the same steps (net/swat.ts RELOAD).
 */
export function reloading(w: string, time: number, empty: boolean): Work[] {
  const at = (p: number, part: Part) => home(part, p * time);
  const mag = [at(0.12, 'catch'), at(0.2, 'magOut'), at(0.64, 'magIn')];
  if (w === 'pistol') return empty ? [...mag, at(0.8, 'slideHome')] : mag;
  if (w === 'rifle') return empty ? [...mag, at(0.78, 'boltGo')] : mag;
  if (w === 'sniper') return [...mag, at(0.815, 'boltBack'), at(0.9, 'boltHome')];
  if (w === 'shotgun') return [0, 1, 2, 3].map((k) => at(0.1 + 0.18 * k + 0.099, 'shell'));
  if (w === 'bazooka') return [at(0.62, 'rocket')];
  if (w === 'launcher') return [at(0.06, 'latch'), at(0.2, 'open'), at(0.72, 'grenade'), at(0.9, 'shut')];
  if (w === 'laser') return [at(0.12, 'catch'), at(0.2, 'cellOut'), at(0.64, 'cellIn')];
  return [];
}

/** After a shot the pump or the bolt is worked by hand, `delay` s between two shots (weapon.ts animateParts). */
export function worked(w: string, delay: number): Work[] {
  if (w === 'shotgun') return [home('pumpBack', delay * 0.35), home('pumpHome', delay * 0.68)];
  if (w === 'sniper') return [home('boltBack', delay * 0.75 * 0.46), home('boltHome', delay * 0.75 * 0.8)];
  return [];
}

/** Taking up gun `w`: the other one goes away first. */
export const taken = (w: string): Work[] => [{ at: 0, part: 'away' }, { at: 0.1, part: w === 'pistol' ? 'light' : w === 'bazooka' || w === 'launcher' ? 'tube' : 'stock' }];
