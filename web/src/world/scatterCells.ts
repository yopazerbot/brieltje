/**
 * Small things scattered round the eye, of which only those in view are drawn: the blades of grass and the fallen leaves
 * (world/grassTufts.ts).
 *
 * They are the same few thousand copies everywhere. Each has a place in a square of some metres and stands at the copy of
 * that square nearest a point ahead of the eye: a sum the vertex shader does. So all of them went to the graphics chip
 * each frame, and it found out corner by corner that most stood beside the view, beyond their reach or on a street
 * where nothing grows: 826,000 triangles on Medium, a quarter of all it drew (measured, 25 Dec 2026).
 *
 * Now the square is cut in 32 by 32 cells and the things lie sorted by cell. Each frame the cells are put where the
 * shader will put them, and the things in those that are within reach, in view and have something to stand on are laid
 * in a row for the chip. What there is to see stays the same.
 */

/** Cells along a side of the square. */
const SIDE = 32;
/** Metres under and over the relief (world/terrain.ts) in which a thing may stand: a ditch's bank, a path's edge, long grass. */
const DOWN = 4;
const UP = 1.5;

export interface ScatterView {
  /** m: the eye */
  x: number;
  y: number;
  z: number;
  /** m: the middle of the square that is drawn (the shader's gtMid) */
  midX: number;
  midZ: number;
  /** m: the square's side, how far things are shown (`inner`: from where on, 0 from the eye), and how far one reaches round its place */
  tile: number;
  reach: number;
  inner: number;
  room: number;
  /** m: how high over the ground the eye is, as far as that counts as distance (the shader's gtUp) */
  up: number;
  /** The planes of the view, world metres to clip space (world/viewCells.ts planesOf) */
  planes: ArrayLike<number>;
  /** The relief's height at (x, z) */
  height: (x: number, z: number) => number;
  /** Whether one of these things can stand anywhere in x0..x1, z0..z1 */
  stands: (x0: number, z0: number, x1: number, z1: number) => boolean;
  /** The walls round the eye: what stands behind them is left out (world/hidden.ts) */
  walls?: { hides(x0: number, z0: number, x1: number, z1: number, top: number, grows?: boolean): boolean } | null;
}

export class ScatterCells {
  /** What the chip draws: the first `count` things. `place`: its place in the square (x and z, shares of the side), its turn and a number of its own, in 65535ths; `make`: four more of its own, in 255ths. */
  readonly place: Uint16Array;
  readonly make: Uint8Array;
  count = 0;

  /** All of them, evenly scattered in any order: the first so many are a thinner lawn. Two words and one a thing. */
  private allPlace: Uint32Array;
  private allMake: Uint32Array;
  /** The first `taken` of them sorted by cell, and where each cell starts. */
  private sortedPlace: Uint32Array;
  private sortedMake: Uint32Array;
  private starts = new Uint32Array(SIDE * SIDE + 1);
  private outPlace: Uint32Array;
  private outMake: Uint32Array;
  /** The cells picked last, and those of now. */
  private picked = new Uint16Array(SIDE * SIDE);
  private last = new Uint16Array(SIDE * SIDE);
  private lastCount = -1;
  /** Where the columns and rows of cells lie in the world: one stretch each, or two where the square's edge runs through it. */
  private xs = new Float64Array(SIDE * 4);
  private zs = new Float64Array(SIDE * 4);
  private xn = new Uint8Array(SIDE);
  private zn = new Uint8Array(SIDE);

  readonly most: number;

  constructor(most: number, seed: number) {
    this.most = most;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const place = new Uint16Array(most * 4);
    const make = new Uint8Array(most * 4);
    for (let i = 0; i < most * 4; i += 4) {
      for (let k = 0; k < 4; k++) place[i + k] = rnd() * 65535.99;
      for (let k = 0; k < 4; k++) make[i + k] = rnd() * 255.99;
    }
    this.allPlace = new Uint32Array(place.buffer);
    this.allMake = new Uint32Array(make.buffer);
    this.sortedPlace = new Uint32Array(most * 2);
    this.sortedMake = new Uint32Array(most);
    this.place = new Uint16Array(most * 4);
    this.make = new Uint8Array(most * 4);
    this.outPlace = new Uint32Array(this.place.buffer);
    this.outMake = new Uint32Array(this.make.buffer);
    this.take(most);
  }

  /** Only the first `n` from now on. */
  take(n: number): void {
    n = Math.min(n, this.most);
    const xy = new Uint16Array(this.allPlace.buffer);
    const cell = (i: number) => ((xy[i * 4] * SIDE) >> 16) + ((xy[i * 4 + 1] * SIDE) >> 16) * SIDE;
    const { starts } = this;
    starts.fill(0);
    for (let i = 0; i < n; i++) starts[cell(i) + 1]++;
    for (let c = 0; c < SIDE * SIDE; c++) starts[c + 1] += starts[c];
    const at = starts.slice();
    for (let i = 0; i < n; i++) {
      const to = at[cell(i)]++;
      this.sortedPlace[to * 2] = this.allPlace[i * 2];
      this.sortedPlace[to * 2 + 1] = this.allPlace[i * 2 + 1];
      this.sortedMake[to] = this.allMake[i];
    }
    this.lastCount = -1;
  }

  /**
   * The things in view laid first in `place` and `make` (`count` of them). False: the same as after the last call, nothing
   * to send to the chip.
   */
  pick(v: ScatterView): boolean {
    spans(v.midX, v.tile, this.xs, this.xn);
    spans(v.midZ, v.tile, this.zs, this.zn);
    const { starts, picked, last, xs, zs, xn, zn } = this;
    let n = 0;
    for (let j = 0; j < SIDE; j++) {
      for (let i = 0; i < SIDE; i++) {
        const c = j * SIDE + i;
        if (starts[c + 1] === starts[c]) continue;
        let seen = false;
        for (let a = 0; a < xn[i] && !seen; a++) {
          for (let b = 0; b < zn[j] && !seen; b++) seen = inView(v, xs[i * 4 + a * 2] - v.room, xs[i * 4 + a * 2 + 1] + v.room, zs[j * 4 + b * 2] - v.room, zs[j * 4 + b * 2 + 1] + v.room);
        }
        if (seen) picked[n++] = c;
      }
    }
    let same = n === this.lastCount;
    for (let k = 0; same && k < n; k++) same = picked[k] === last[k];
    if (same) return false;
    let to = 0;
    for (let k = 0; k < n; k++) {
      last[k] = picked[k];
      for (let i = starts[picked[k]], end = starts[picked[k] + 1]; i < end; i++, to++) {
        this.outPlace[to * 2] = this.sortedPlace[i * 2];
        this.outPlace[to * 2 + 1] = this.sortedPlace[i * 2 + 1];
        this.outMake[to] = this.sortedMake[i];
      }
    }
    this.lastCount = n;
    this.count = to;
    return true;
  }
}

/** Where each cell along one side of the square lies in the world, for a square drawn round `mid`: a place p stands at p + tile * floor((mid - p) / tile + 0.5). */
function spans(mid: number, tile: number, out: Float64Array, many: Uint8Array): void {
  const step = tile / SIDE;
  for (let i = 0; i < SIDE; i++) {
    const a = i * step;
    const b = a + step;
    const ka = Math.floor((mid - a) / tile + 0.5);
    const kb = Math.floor((mid - b) / tile + 0.5);
    out[i * 4] = a + ka * tile;
    many[i] = ka === kb ? 1 : 2;
    out[i * 4 + 1] = ka === kb ? b + kb * tile : mid + tile / 2;
    out[i * 4 + 2] = mid - tile / 2;
    out[i * 4 + 3] = b + kb * tile;
  }
}

function inView(v: ScatterView, x0: number, x1: number, z0: number, z1: number): boolean {
  const dx = v.x < x0 ? x0 - v.x : v.x > x1 ? v.x - x1 : 0;
  const dz = v.z < z0 ? z0 - v.z : v.z > z1 ? v.z - z1 : 0;
  if (dx * dx + dz * dz + v.up * v.up >= v.reach * v.reach) return false;
  if (v.inner > 0) {
    const fx = Math.max(v.x - x0, x1 - v.x);
    const fz = Math.max(v.z - z0, z1 - v.z);
    if (fx * fx + fz * fz + v.up * v.up <= v.inner * v.inner) return false;
  }
  const h = v.height((x0 + x1) / 2, (z0 + z1) / 2);
  const y0 = h - DOWN;
  const y1 = h + UP;
  const p = v.planes;
  // The four sides and the near plane.
  for (let k = 0; k < 20; k += 4) {
    if (p[k] * (p[k] > 0 ? x1 : x0) + p[k + 1] * (p[k + 1] > 0 ? y1 : y0) + p[k + 2] * (p[k + 2] > 0 ? z1 : z0) + p[k + 3] < 0) return false;
  }
  if (v.walls && v.walls.hides(x0, z0, x1, z1, y1, true)) return false;
  return v.stands(x0, z0, x1, z1);
}
