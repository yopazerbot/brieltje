/**
 * The haze's colour by the way you look (world/airHaze.ts has the shader's side): the sky's colour low over the horizon,
 * all round, as five numbers a channel: a mean, once round and twice round. That is smooth however uneven the photo's clouds
 * are, costs a pixel a few multiplies and no texture, and two skies' numbers simply blend (world/weather.ts).
 */

/** Now: added to the fog's colour, by the way you look: a mean, then once round along x and z, twice round (five colours). */
export const hazeWay = new Float32Array(15);
/** The sky low over the horizon is measured in this many directions. */
export const ROUND = 24;
/** The haze towards the sun is this much brighter than the mean at most: past it, it dazzled. */
const BRIGHTEST = 1.35;

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * The five colours (see `hazeWay`) for a sky whose colour low over the horizon is `low` (ROUND directions, evenly from +x
 * towards +z), with `mean` the fog's own colour, which they are added to.
 */
export function hazeRound(low: ArrayLike<number>, mean: { r: number; g: number; b: number }): Float32Array {
  const out = new Float32Array(15);
  const most = lum(mean.r, mean.g, mean.b);
  for (let k = 0; k < ROUND; k++) {
    const c = [low[3 * k], low[3 * k + 1], low[3 * k + 2]];
    const bright = lum(c[0], c[1], c[2]) / Math.max(most, 1e-6);
    const held = bright <= 1 ? 1 : (1 + (BRIGHTEST - 1) * (1 - Math.exp(-(bright - 1) / (BRIGHTEST - 1)))) / bright;
    const a = (k / ROUND) * Math.PI * 2;
    // Once and twice round, eased off (so a bright sun leaves no dark ring on the other side).
    const by = [1, 2 * 0.9 * Math.cos(a), 2 * 0.9 * Math.sin(a), 2 * 0.6 * Math.cos(2 * a), 2 * 0.6 * Math.sin(2 * a)];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) out[3 * i + j] += (c[j] * held * by[i]) / ROUND;
  }
  out[0] -= mean.r;
  out[1] -= mean.g;
  out[2] -= mean.b;
  return out;
}
