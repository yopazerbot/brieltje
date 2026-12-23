/**
 * The stars over Smetlede on a night (world/nightSky.ts draws them): the brightest where they really stand, so Orion
 * climbs in the south-east on a winter evening and the Plough turns round the Pole Star in the north, and a thousand
 * faint ones made up between them, thicker along the Milky Way. Numbers only, nothing drawn here (nightStars.test.mjs).
 *
 * Every star is a direction at one moment of the evening (ten o'clock) on the day the game starts, in the model's
 * axes. Their places are plain facts (right ascension in hours, declination in degrees, magnitude, colour index B-V).
 */

/** Smetlede: its latitude and longitude (degrees). */
const LAT = 51;
const LON = 4;
/** East and south in the model's plane (x, z), the same turn as the big map's (ui/bigmap.ts). */
const EAST = [-0.746292959, -0.665617623];
const SOUTH = [0.665617623, -0.746292959];

const BRIGHT = [
  // Orion
  5.919, 7.41, 0.5, 1.85, 5.242, -8.2, 0.13, -0.03, 5.419, 6.35, 1.64, -0.2, 5.533, -0.3, 2.23, -0.2, 5.604, -1.2, 1.69, -0.18, 5.679, -1.94, 1.77, -0.2, 5.796, -9.67, 2.07, -0.17, 5.585, 9.93, 3.33, -0.1, 5.59, -5.91, 2.77, -0.2,
  // Taurus, with the Pleiades and the Hyades
  4.599, 16.51, 0.86, 1.54, 5.438, 28.61, 1.65, -0.13, 5.627, 21.14, 3, -0.15, 4.478, 15.87, 3.4, 0.18, 4.33, 15.63, 3.65, 0.99, 4.477, 19.18, 3.53, 1.01, 4.382, 17.54, 3.76, 0.98,
  3.791, 24.11, 2.87, -0.09, 3.819, 24.05, 3.63, -0.08, 3.748, 24.11, 3.7, -0.1, 3.764, 24.37, 3.87, -0.07, 3.772, 23.95, 4.18, -0.06, 3.753, 24.47, 4.3, -0.1,
  // Gemini
  7.577, 31.89, 1.58, 0.03, 7.755, 28.03, 1.14, 1, 6.629, 16.4, 1.92, 0, 6.732, 25.13, 2.98, 1.4, 6.383, 22.51, 2.88, 1.62, 6.248, 22.51, 3.28, 1.6, 7.335, 21.98, 3.53, 0.34,
  // The dogs, the hare, the river
  6.752, -16.72, -1.46, 0, 6.977, -28.97, 1.5, -0.21, 7.14, -26.39, 1.83, 0.67, 6.378, -17.96, 1.98, -0.24, 7.402, -29.3, 2.45, -0.07, 7.655, 5.23, 0.34, 0.42, 7.453, 8.29, 2.89, -0.1, 5.546, -17.82, 2.58, 0.21, 5.471, -20.76, 2.84, 0.82, 5.131, -5.09, 2.79, 0.13,
  // Auriga, Perseus
  5.278, 46, 0.08, 0.8, 5.992, 44.95, 1.9, 0.08, 5.995, 37.21, 2.62, -0.08, 4.95, 33.17, 2.69, 1.53, 5.033, 43.82, 2.99, 0.54,
  3.405, 49.86, 1.8, 0.48, 3.136, 40.96, 2.12, -0.05, 3.902, 31.88, 2.85, 0.12, 3.964, 40.01, 2.88, -0.18, 3.08, 53.51, 2.93, 0.7, 3.715, 47.79, 3, -0.13,
  // Cassiopeia, Cepheus
  0.675, 56.54, 2.23, 1.17, 0.153, 59.15, 2.27, 0.34, 0.945, 60.72, 2.4, -0.15, 1.43, 60.24, 2.68, 0.13, 1.907, 63.67, 3.37, -0.15, 21.31, 62.59, 2.51, 0.22,
  // The Plough, the Little Bear, the Dragon
  11.062, 61.75, 1.79, 1.07, 11.031, 56.38, 2.37, -0.02, 11.897, 53.7, 2.44, 0, 12.257, 57.03, 3.31, 0.08, 12.9, 55.96, 1.77, -0.02, 13.399, 54.93, 2.23, 0.02, 13.792, 49.31, 1.86, -0.19,
  2.53, 89.26, 1.98, 0.6, 14.845, 74.16, 2.08, 1.47, 15.345, 71.83, 3.05, 0.05, 17.943, 51.49, 2.23, 1.52, 17.507, 52.3, 2.79, 0.98,
  // Andromeda, Pegasus, Aries, the Whale, the Southern Fish
  0.14, 29.09, 2.06, -0.11, 1.162, 35.62, 2.05, 1.58, 2.065, 42.33, 2.1, 1.37, 23.079, 15.21, 2.49, -0.04, 23.063, 28.08, 2.42, 1.67, 0.22, 15.18, 2.83, -0.23, 21.736, 9.88, 2.39, 1.53, 2.12, 23.46, 2, 1.15, 1.911, 20.81, 2.64, 0.13, 0.726, -17.99, 2.02, 1.02, 3.038, 4.09, 2.53, 1.64, 22.961, -29.62, 1.16, 0.09,
  // The Swan, the Lyre, the Eagle
  20.69, 45.28, 1.25, 0.09, 20.37, 40.26, 2.2, 0.68, 20.77, 33.97, 2.46, 1.03, 19.75, 45.13, 2.87, -0.03, 19.512, 27.96, 3.08, 1.13, 18.616, 38.78, 0.03, 0, 19.846, 8.87, 0.77, 0.22,
  // The Lion, the Water Snake, the Herdsman, the Maiden, the Crown
  10.139, 11.97, 1.35, -0.11, 11.818, 14.57, 2.14, 0.09, 10.333, 19.84, 2.28, 1.15, 11.235, 20.52, 2.56, 0.12, 9.764, 23.77, 2.98, 0.8, 9.46, -8.66, 1.98, 1.44, 14.261, 19.18, -0.05, 1.23, 13.42, -11.16, 0.97, -0.23, 15.578, 26.72, 2.23, -0.02,
];

/** The faint ones: how many over the whole sky, and their magnitudes (a village's lamps hide the fainter). */
const FAINT = 2300;
const FAINT_FROM = 3.1;
const FAINT_TO = 5.1;

/** Local sidereal time (hours) at ten in the evening (21:00 UT) on a day. */
export function siderealAt(y: number, m: number, d: number): number {
  const days = Date.UTC(y, m - 1, d, 21) / 86400000 - 10957.5; // since noon on 1 January 2000
  return (((18.697374558 + 24.06570982441908 * days + LON / 15) % 24) + 24) % 24;
}

/** The direction in the model's axes (y up) of a star at right ascension `ra` (hours) and declination `dec` (degrees). */
export function skyward(ra: number, dec: number, sidereal: number): [number, number, number] {
  const h = ((sidereal - ra) * Math.PI) / 12;
  const [dr, lr] = [(dec * Math.PI) / 180, (LAT * Math.PI) / 180];
  const south = Math.cos(dr) * Math.cos(h) * Math.sin(lr) - Math.sin(dr) * Math.cos(lr);
  const west = Math.cos(dr) * Math.sin(h);
  const up = Math.sin(dr) * Math.sin(lr) + Math.cos(dr) * Math.cos(h) * Math.cos(lr);
  return [south * SOUTH[0] - west * EAST[0], up, south * SOUTH[1] - west * EAST[1]];
}

/** A star's colour (linear, its brightest channel 1) by its colour index: blue-white to orange. */
function tint(bv: number): [number, number, number] {
  const t = Math.max(-0.3, Math.min(1.8, bv));
  return t < 0.4 ? [0.72 + 0.4 * (t + 0.3), 0.83 + 0.23 * (t + 0.3), 1] : [1, 0.98 - 0.26 * (t - 0.4), 0.95 - 0.5 * (t - 0.4)];
}

export interface Stars {
  /** Directions, three a star */
  at: Float32Array;
  colour: Float32Array;
  /** Magnitude, and a number of its own (0 to 1) for its twinkling */
  look: Float32Array;
}

/** The stars above the horizon that evening, as faint as magnitude `to`. */
export function starsOn(y: number, m: number, d: number, to = FAINT_TO): Stars {
  const at: number[] = [];
  const colour: number[] = [];
  const look: number[] = [];
  const lst = siderealAt(y, m, d);
  let seed = 20261223;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const add = (ra: number, dec: number, mag: number, bv: number, own: number) => {
    const v = skyward(ra, dec, lst);
    if (v[1] < 0.02 || mag > to) return;
    at.push(...v);
    colour.push(...tint(bv));
    look.push(mag, own);
  };
  for (let i = 0; i < BRIGHT.length; i += 4) add(BRIGHT[i], BRIGHT[i + 1], BRIGHT[i + 2], BRIGHT[i + 3], rnd());
  // The Milky Way's pole: 12.86 h, 27.13 degrees.
  const [pr, pd] = [(12.86 * Math.PI) / 12, (27.13 * Math.PI) / 180];
  for (let k = 0; k < FAINT; ) {
    const [ra, sd, keep, m3, bv, own] = [rnd() * 24, rnd() * 2 - 1, rnd(), rnd(), rnd(), rnd()];
    const dec = Math.asin(sd);
    const off = Math.sin(dec) * Math.sin(pd) + Math.cos(dec) * Math.cos(pd) * Math.cos((ra * Math.PI) / 12 - pr); // sine of its height over the band
    if (keep > 0.4 + 0.6 * Math.exp(-off * off * 14)) continue;
    k++;
    // Each magnitude has some three times the stars of the one before.
    const mag = FAINT_FROM + (Math.log(1 + m3 * (Math.pow(3, FAINT_TO - FAINT_FROM) - 1)) / Math.log(3));
    add(ra, (dec * 180) / Math.PI, mag, -0.15 + 1.5 * bv * bv, own);
  }
  return { at: new Float32Array(at), colour: new Float32Array(colour), look: new Float32Array(look) };
}
