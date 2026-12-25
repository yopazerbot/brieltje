import type { Box3, Matrix4 } from 'three';
import type { Horizon } from './behindWalls';
import type { Wedge } from './treeReach';

/**
 * The tiles' copies (trees, hedges' sprigs, posts, lamps) by the square of ground they stand on.
 *
 * A tree is drawn as five to eight shapes, each shape with all its copies in one draw call. Which copies the graphics chip
 * got was chosen one by one, by a wedge on the map as much wider as a tall tree leans; what stood in it behind the houses
 * was sent as well (at the church six trees of seven), and the windows' reflections and the sun's maps got every copy of
 * whole tiles: at the church a million triangles a frame for the glass alone (measured, 25 Dec 2026).
 *
 * Now a copy belongs to a square, and a square has one box round everything on it. For each picture (yours, one side of
 * what the glass mirrors, the sun's maps) each square is asked once whether it lies in its view and not behind the
 * houses, and is marked. A shape's copies lie in the order of their squares, so taking those of the marked squares is
 * quick (world/tiles.ts). A shot asks the squares first too.
 */

/** Squares along a tile's side: of 8 metres, about a tree's crown. */
export const SIDE = 25;
/** Metres round a square's copies that count as theirs: what sways in the wind, a leaf turned to the eye, a twig widened to a pixel. */
const ROOM = 1;

/** The marks a square can have: within reach of the full trees; in your view; in the wedge your view was last picked by (treeReach.ts); in a reflection's; in the sun's map near you, and in the outer one. */
export const NEAR = 1;
export const SEEN = 2;
export const WEDGE = 4;
export const GLASS = 8;
export const SUN = 16;
export const FAR_SUN = 32;

export class Squares {
  count = 0;
  /** x0 y0 z0 x1 y1 z1 of each */
  boxes = new Float32Array(6 * 512);
  marks = new Uint8Array(512).fill(255);
  /** Goes up whenever a mark changes */
  stamp = 0;
  private ids = new Map<number, number>();

  /** The square of tile `tile` at column `x` and row `z`, made if it is new. */
  at(tile: number, x: number, z: number): number {
    const key = (tile * SIDE + z) * SIDE + x;
    let id = this.ids.get(key);
    if (id === undefined) {
      this.ids.set(key, (id = this.count++));
      if (id === this.marks.length) {
        const boxes = new Float32Array(this.boxes.length * 2);
        boxes.set(this.boxes);
        this.boxes = boxes;
        const marks = new Uint8Array(id * 2).fill(255);
        marks.set(this.marks);
        this.marks = marks;
      }
      this.boxes.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], id * 6);
    }
    return id;
  }

  /** Make a square's box hold a copy of `shape` placed by the matrix that starts at `m` in `at`, and the room round it. One scaled to nothing takes none. */
  hold(id: number, shape: Box3, at: ArrayLike<number>, m: number): void {
    const { min, max } = shape;
    const o = id * 6;
    let size = 0;
    for (let k = 0; k < 11; k++) size += Math.abs(at[m + k]);
    if (size === 0) return;
    for (let row = 0; row < 3; row++) {
      let middle = at[m + 12 + row];
      let half = ROOM;
      for (let c = 0; c < 3; c++) {
        const k = at[m + c * 4 + row];
        const [a, b] = c === 0 ? [min.x, max.x] : c === 1 ? [min.y, max.y] : [min.z, max.z];
        middle += (k * (a + b)) / 2;
        half += (Math.abs(k) * (b - a)) / 2;
      }
      if (middle - half < this.boxes[o + row]) this.boxes[o + row] = middle - half;
      if (middle + half > this.boxes[o + 3 + row]) this.boxes[o + 3 + row] = middle + half;
    }
  }

  private put(i: number, mark: number, on: boolean): void {
    const was = this.marks[i];
    const now = on ? was | mark : was & ~mark;
    if (now === was) return;
    this.marks[i] = now;
    this.stamp++;
  }

  /** Mark those whose middle lies within `reach` metres of (x, z) on the map. */
  nearTo(x: number, z: number, reach: number, mark: number): void {
    const { boxes } = this;
    for (let i = 0, o = 0; i < this.count; i++, o += 6) {
      const dx = (boxes[o] + boxes[o + 3]) / 2 - x;
      const dz = (boxes[o + 2] + boxes[o + 5]) / 2 - z;
      this.put(i, mark, dx * dx + dz * dz < reach * reach);
    }
  }

  /** Mark those that reach into the wedge from any eye within `walk` metres of its point. */
  inWedge(w: Wedge, walk: number, mark: number): void {
    const { boxes } = this;
    const all = w.half >= Math.PI / 2;
    // Its two sides: which way is in, and how far along that the wedge's point lies.
    const cos = Math.cos(w.half);
    const sin = Math.sin(w.half);
    const [ax, az] = [w.dx * sin - w.dz * cos, w.dz * sin + w.dx * cos];
    const [bx, bz] = [w.dx * sin + w.dz * cos, w.dz * sin - w.dx * cos];
    const a = ax * w.x + az * w.z - walk;
    const b = bx * w.x + bz * w.z - walk;
    const [ai, aj] = [ax > 0 ? 3 : 0, az > 0 ? 5 : 2];
    const [bi, bj] = [bx > 0 ? 3 : 0, bz > 0 ? 5 : 2];
    for (let i = 0, o = 0; i < this.count; i++, o += 6) {
      this.put(i, mark, all || (ax * boxes[o + ai] + az * boxes[o + aj] >= a && bx * boxes[o + bi] + bz * boxes[o + bj] >= b));
    }
  }

  /** Mark those with `of` that don't stand behind the walls. */
  before(walls: Horizon | null, of: number, mark: number): void {
    const { boxes, marks } = this;
    for (let i = 0, o = 0; i < this.count; i++, o += 6) {
      this.put(i, mark, (marks[i] & of) !== 0 && !(walls !== null && walls.hides(boxes[o], boxes[o + 2], boxes[o + 3], boxes[o + 5], boxes[o + 4])));
    }
  }

  /** Mark those in a view (viewCells.ts planesOf) and not behind `walls`; `sides`: only its four sides count. */
  inView(view: Float64Array, sides: boolean, walls: Horizon | null, mark: number): void {
    const { boxes } = this;
    const many = sides ? 16 : 24;
    for (let i = 0, o = 0; i < this.count; i++, o += 6) {
      let p = 0;
      while (p < many && view[p] * boxes[view[p] > 0 ? o + 3 : o] + view[p + 1] * boxes[view[p + 1] > 0 ? o + 4 : o + 1] + view[p + 2] * boxes[view[p + 2] > 0 ? o + 5 : o + 2] + view[p + 3] >= 0) p += 4;
      this.put(i, mark, p >= many && !(walls !== null && walls.hides(boxes[o], boxes[o + 2], boxes[o + 3], boxes[o + 5], boxes[o + 4])));
    }
  }

  /** Whether a ray from `from` along `way`, between `near` and `far` metres along it, passes through a square's box. */
  crossed(id: number, from: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, near: number, far: number): boolean {
    const { boxes } = this;
    const o = id * 6;
    for (let c = 0; c < 3; c++) {
      const p = c === 0 ? from.x : c === 1 ? from.y : from.z;
      const d = c === 0 ? way.x : c === 1 ? way.y : way.z;
      if (d === 0) {
        if (p < boxes[o + c] || p > boxes[o + 3 + c]) return false;
        continue;
      }
      const a = (boxes[o + c] - p) / d;
      const b = (boxes[o + 3 + c] - p) / d;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
      if (near > far) return false;
    }
    return true;
  }
}

/** A shape's copies, tile by tile and in a tile square by square. */
export interface Copies {
  /** Each copy's matrix */
  source: Float32Array;
  /** The square each group of copies stands on, and where the group starts (one more: the end) */
  square: Uint32Array;
  from: Uint32Array;
  /** Where each tile's groups start (one more) */
  tiles: number[];
}

/** The copies of `shape` (a list for each tile, whose corners are `corners` and sides `side` metres) sorted, their squares made and grown. */
export function sortCopies(per: Matrix4[][], corners: [number, number][], side: number, shape: Box3, squares: Squares): Copies {
  const source = new Float32Array(per.reduce((n, list) => n + list.length, 0) * 16);
  const square: number[] = [];
  const from: number[] = [];
  const tiles = [0];
  let k = 0;
  const cell = (v: number) => Math.max(0, Math.min(SIDE - 1, Math.floor((v * SIDE) / side)));
  per.forEach((list, t) => {
    const [x0, z0] = corners[t];
    const by = new Map<number, Matrix4[]>();
    for (const m of list) {
      const id = squares.at(t, cell(m.elements[12] - x0), cell(m.elements[14] - z0));
      const there = by.get(id);
      if (there) there.push(m);
      else by.set(id, [m]);
    }
    for (const [id, copies] of by) {
      square.push(id);
      from.push(k);
      for (const m of copies) {
        m.toArray(source, k * 16);
        squares.hold(id, shape, source, k * 16);
        k++;
      }
    }
    tiles.push(square.length);
  });
  from.push(k);
  return { source, square: Uint32Array.from(square), from: Uint32Array.from(from), tiles };
}

/** Copy the matrices of those groups of `a` to `b` that `as` has down as `which` into `out` from copy `at` on. Returns how many there are now in `out`. */
export function gather(c: Copies, a: number, b: number, as: Uint8Array, which: number, out: Float32Array, at: number): number {
  const { source, from } = c;
  for (let g = a; g < b; g++) {
    if (as[g] !== which) continue;
    for (let s = from[g] * 16, o = at * 16, e = from[g + 1] * 16; s < e; ) out[o++] = source[s++];
    at += from[g + 1] - from[g];
  }
  return at;
}

/** Copy the matrices of those groups of `a` to `b` whose squares have all marks in `need` and none in `not` into `out`. Returns how many they are. */
export function take(c: Copies, a: number, b: number, marks: Uint8Array, need: number, not: number, out: Float32Array): number {
  const { source, square, from } = c;
  let at = 0;
  for (let g = a; g < b; g++) {
    const m = marks[square[g]];
    if ((m & need) !== need || m & not) continue;
    for (let s = from[g] * 16, o = at * 16, e = from[g + 1] * 16; s < e; ) out[o++] = source[s++];
    at += from[g + 1] - from[g];
  }
  return at;
}
