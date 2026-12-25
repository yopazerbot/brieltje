/**
 * What a shoe, a tyre, a dog's paw, a hoof and a bike's tyre leave in snow (world/snowPrints.ts lays them): each a small
 * relief worked out here, a tile of bytes a kind. Plain numbers, no three.js, so a test can read them.
 *
 * A print is pressed in with a steep, slightly crumbled wall, its floor carries the sole's or the tread's own pattern
 * (between the lugs the snow stands up again), and what was pushed aside lies as a low rim round it.
 */

export type PrintKind = 'shoe' | 'tyre' | 'paw' | 'hoof' | 'bike';

export interface PrintShape {
  /** Its layer in the tiles (printTiles) */
  layer: number;
  /** The tile's size in metres; for a strip `long` is what its pattern repeats after */
  wide: number;
  long: number;
  /** How deep it goes (m) */
  deep: number;
  /** Goes on along the way (a wheel's), in pieces end to end */
  strip?: true;
}

export const PRINTS: Record<PrintKind, PrintShape> = {
  shoe: { layer: 0, wide: 0.17, long: 0.37, deep: 0.03 },
  tyre: { layer: 1, wide: 0.34, long: 0.68, deep: 0.034, strip: true },
  paw: { layer: 2, wide: 0.11, long: 0.12, deep: 0.022 },
  hoof: { layer: 3, wide: 0.2, long: 0.22, deep: 0.04 },
  bike: { layer: 4, wide: 0.12, long: 0.6, deep: 0.02, strip: true },
};
export const PRINT_KINDS = Object.keys(PRINTS) as PrintKind[];

const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
const step = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Soft noise, 0 to 1, its cells one unit; `wrap`: it repeats after so many cells along y (a strip's end meets its start). */
function noise(x: number, y: number, wrap = 0): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [step(0, 1, x - i), step(0, 1, y - j)];
  const at = (a: number, b: number) => hash(a, wrap ? ((b % wrap) + wrap) % wrap : b);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** How far outside an ellipse (m, about; inside negative). */
const oval = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): number => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
/** The nearer of two, run together over `k` metres where they meet. */
const melt = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return b * (1 - h) + a * h - k * h * (1 - h);
};
/** 1 in the middle of a groove `wide` metres wide every `every` metres, 0 beside it, with soft sides. */
const groove = (at: number, every: number, wide: number): number => {
  const d = Math.abs(((at / every) % 1 + 1.5) % 1 - 0.5) * every;
  return 1 - step(wide * 0.3, wide * 0.75, d);
};

/** How far outside its outline (m), and how much of the floor stands up again there (0 to 1). `x` across, `y` along (forward), from its middle. */
const OUTLINE: Record<PrintKind, (x: number, y: number) => [number, number]> = {
  // A right shoe, its toes a little to the inside: heel, waist, ball; bars across under the heel, chevrons under the ball.
  shoe: (x, y) => {
    const heel = oval(x, y, 0.002, -0.098, 0.035, 0.05);
    const ball = oval(x, y, 0.005 - 0.06 * Math.max(0, y - 0.06), 0.058, 0.049, 0.094);
    const waist = Math.max(Math.abs(x - 0.007) - 0.026, Math.abs(y + 0.03) - 0.06);
    const out = melt(melt(heel, waist, 0.02), ball, 0.03);
    const lug = y < -0.045 ? groove(y, 0.0165, 0.007) : y > -0.022 ? Math.max(groove(y - Math.abs(x) * 0.55, 0.0215, 0.008), 1 - step(0.0015, 0.004, Math.abs(x - 0.004))) : 0;
    return [out, 0.62 * lug * step(0, 0.007, -out)];
  },
  // A car's: blocks between three channels round, cut across at a slant, open shoulders.
  tyre: (x, y) => {
    const out = Math.abs(x) - 0.108;
    const round = Math.max(...[-0.052, 0, 0.052].map((c) => 1 - step(0.0025, 0.0055, Math.abs(x - c))));
    const across = groove(y + Math.abs(x) * 0.5 + (x > 0 ? 0.017 : 0), 0.034, 0.0085);
    return [out, 0.6 * Math.max(round, across)];
  },
  paw: (x, y) => {
    let out = oval(x, y, 0, -0.017, 0.02, 0.015);
    for (const [cx, cy] of [[-0.024, 0.006], [-0.0095, 0.023], [0.0095, 0.023], [0.024, 0.006]]) out = Math.min(out, oval(x, y, cx, cy, 0.0085, 0.012));
    return [out, 0];
  },
  // A shod hoof: the iron goes deep, the sole inside it less, open at the heels.
  hoof: (x, y) => {
    const out = oval(x, y, 0, 0.004, 0.064, 0.073);
    const inside = oval(x, y, 0, -0.012, 0.042, 0.062);
    return [out, 0.5 * step(0, 0.006, -inside)];
  },
  bike: (x, y) => [Math.abs(x) - 0.019, 0.5 * Math.max(groove(y + Math.abs(x) * 0.8, 0.0125, 0.0045), 1 - step(0.001, 0.0025, Math.abs(Math.abs(x) - 0.009)))],
};

/** Metres: how steep the wall is, how far out the rim lies, how high it gets (of the depth), and how ragged the edge is. */
const WALL = 0.007;
const RIM = 0.009;
const RIM_UP = 0.24;
const RAGGED = 0.0055;

/** The height of the snow there (m, 0 where nothing went), `x` across and `y` along from the tile's middle. */
export function printHeight(kind: PrintKind, x: number, y: number): number {
  const { long, deep, strip } = PRINTS[kind];
  const [out, up] = OUTLINE[kind](x, y);
  const cells = strip ? Math.round(long * 90) : 0; // a whole number of cells along, so a strip goes on
  const ragged = out + (noise(x * 90 + 40, (y / long) * (cells || long * 90), cells) - 0.5) * RAGGED;
  const down = -deep * (1 - up) * (1 - step(-WALL, 0.0015, ragged));
  const crumbs = 0.55 + 0.9 * noise(x * 160 + 7, (y / long) * (strip ? Math.round(long * 160) : long * 160), strip ? Math.round(long * 160) : 0);
  const rim = RIM_UP * deep * crumbs * Math.exp(-(((ragged - RIM) / (RIM * 0.62)) ** 2)) * step(-0.001, 0.004, ragged);
  return down + rim;
}

/**
 * Every kind's tile, `w` texels across and `h` along, one after the other: the way the surface leans across and along
 * (r, g: its normal's x and y, 128 is flat), how deep (b, 255 its deepest) and where there is anything of it (a).
 */
export function printTiles(w: number, h: number): Uint8Array {
  const bytes = new Uint8Array(w * h * 4 * PRINT_KINDS.length);
  const high = new Float32Array(w * h);
  for (const kind of PRINT_KINDS) {
    const { layer, wide, long, deep, strip } = PRINTS[kind];
    const [dx, dy] = [wide / w, long / h];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) high[j * w + i] = printHeight(kind, (i + 0.5) * dx - wide / 2, (j + 0.5) * dy - long / 2);
    const at = (i: number, j: number) => high[(strip ? (j + h) % h : clamp(j, 0, h - 1)) * w + clamp(i, 0, w - 1)];
    let k = layer * w * h * 4;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++, k += 4) {
        const [nx, ny] = [(at(i - 1, j) - at(i + 1, j)) / (2 * dx), (at(i, j - 1) - at(i, j + 1)) / (2 * dy)];
        const n = Math.hypot(nx, ny, 1);
        const y = high[j * w + i];
        // Nothing at the tile's own border: what lies beside it is another print's.
        const edge = Math.min(i, w - 1 - i, strip ? w : j, strip ? w : h - 1 - j);
        const there = clamp(Math.max(Math.abs(y) / (0.06 * deep), Math.hypot(nx, ny) * 4)) * clamp(edge / 3);
        bytes[k] = Math.round(127.5 + 127.5 * (nx / n) * clamp(edge / 3));
        bytes[k + 1] = Math.round(127.5 + 127.5 * (ny / n) * clamp(edge / 3));
        bytes[k + 2] = Math.round(255 * clamp(-y / deep));
        bytes[k + 3] = Math.round(255 * there);
      }
    }
  }
  return bytes;
}
