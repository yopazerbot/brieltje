import * as THREE from 'three';
import { behind, type Horizon } from './behindWalls';

/**
 * A big merged mesh drawn in cells: only those in the picture.
 *
 * The tiles merge each material over a whole set into one mesh (world/tiles.ts), so the draw calls stay few. But the
 * graphics chip then worked through every corner of it, also of all that stood behind you: two thirds of what it did in
 * the village, and on a laptop's built-in chip the corners, not the pixels, hold a frame back (measured, 25 Dec 2026).
 *
 * Now the triangles of a merged mesh lie sorted in cells, each with its box: a square is cut in four until a piece
 * holds a few hundred triangles or is some ten metres wide. As the mesh is drawn, through whatever camera (your eye, a mirror's, the
 * sun's for its shadow map), the cells whose box lies in that camera's view, and not behind the houses (world/hidden.ts), are
 * looked up, and only they are drawn: still one draw call (WEBGL_multi_draw), or a few where the browser hasn't got that. What a shot or a step can hit stays
 * the whole mesh. The order within a cell is as it was, and equal corners in it are one: what came as loose triangles
 * (most of the open data's) takes a third to a half less memory, and the chip works out each corner once.
 */

/** Cells of a mesh: where each starts in the index (one more: the end), and its box (x0 y0 z0 x1 y1 z1). */
export interface Cells {
  starts: Uint32Array;
  boxes: Float32Array;
}

/** Triangles in a cell that aren't worth cutting it further for. */
const FEW = 500;
/** How often a piece's square may be cut in four: 16 by 16 of 12.5 m on a tile of 200 m. */
const DEEP = 4;
const SIDE = 1 << DEEP;
/** Fewer triangles in a whole mesh: not worth the looking up. */
export const LEAST = 1500;
/** Metres a cell's box is made larger by: what sways in the wind, a wire widened to a pixel. */
const ROOM = 0.4;

/** x and z (0 to 15 each) as one number whose neighbours are neighbours on the ground (Morton's order). */
function morton(x: number, z: number): number {
  let m = 0;
  for (let b = 0; b < DEEP; b++) m |= (((x >> b) & 1) << (2 * b)) | (((z >> b) & 1) << (2 * b + 1));
  return m;
}
const MORTON = Uint8Array.from({ length: SIDE * SIDE }, (_, i) => morton(i % SIDE, (i / SIDE) | 0));

type Numbers = ArrayLike<number> & { [k: number]: number; length: number };

/** Triangles `t0` to `t1` of `corner` (corner numbers, three a triangle) sorted into cells, in place; adds the cells to `starts` and `boxes`. */
function sortCells(corner: Uint32Array | Uint16Array, t0: number, t1: number, x: (i: number) => number, y: (i: number) => number, z: (i: number) => number, starts: number[], boxes: number[]): void {
  const n = t1 - t0;
  if (n <= 0) return;
  const box = (a: number, b: number) => {
    let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = a * 3; i < b * 3; i++) {
      const k = corner[i];
      const [px, py, pz] = [x(k), y(k), z(k)];
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      if (pz < z0) z0 = pz;
      if (pz > z1) z1 = pz;
    }
    starts.push(a * 3);
    boxes.push(x0, y0, z0, x1, y1, z1);
  };
  if (n <= FEW) return box(t0, t1);
  // Each triangle's middle (times three), and the square round them all.
  const mx = new Float32Array(n);
  const mz = new Float32Array(n);
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let t = 0, i = t0 * 3; t < n; t++, i += 3) {
    const a = (mx[t] = x(corner[i]) + x(corner[i + 1]) + x(corner[i + 2]));
    const b = (mz[t] = z(corner[i]) + z(corner[i + 1]) + z(corner[i + 2]));
    if (a < x0) x0 = a;
    if (a > x1) x1 = a;
    if (b < z0) z0 = b;
    if (b > z1) z1 = b;
  }
  const k = (SIDE - 1e-3) / Math.max(x1 - x0, z1 - z0, 1e-6);
  const code = new Uint8Array(n);
  const count = new Uint32Array(SIDE * SIDE + 1);
  for (let t = 0; t < n; t++) {
    const c = (code[t] = MORTON[((mx[t] - x0) * k | 0) + ((mz[t] - z0) * k | 0) * SIDE]);
    count[c + 1]++;
  }
  for (let c = 0; c < SIDE * SIDE; c++) count[c + 1] += count[c];
  const at = count.slice();
  const was = corner.slice(t0 * 3, t1 * 3);
  for (let t = 0; t < n; t++) {
    const to = (t0 + at[code[t]]++) * 3;
    corner[to] = was[t * 3];
    corner[to + 1] = was[t * 3 + 1];
    corner[to + 2] = was[t * 3 + 2];
  }
  // A square with few triangles is one cell; else the four in it.
  const cut = (c: number, wide: number) => {
    const [a, b] = [count[c], count[c + wide]];
    if (b === a) return;
    if (b - a <= FEW || wide === 1) box(t0 + a, t0 + b);
    else for (let q = 0; q < 4; q++) cut(c + (q * wide) / 4, wide / 4);
  };
  cut(0, SIDE * SIDE);
}

/** The attributes' numbers as whole words, to compare corners by; an attribute whose corner isn't in whole words by its own numbers. */
function wordsOf(g: THREE.BufferGeometry): [Numbers, number][] {
  return Object.values(g.attributes).map((a) => {
    const array = a.array as THREE.TypedArray;
    const bytes = array.BYTES_PER_ELEMENT * a.itemSize;
    return bytes % 4 === 0 && array.byteOffset % 4 === 0 ? [new Int32Array(array.buffer, array.byteOffset, (a.count * bytes) / 4), bytes / 4] : [array, a.itemSize];
  });
}

const SLOTS = 8192;
const slot = new Int32Array(SLOTS);
const slotOf = new Uint32Array(SLOTS);
let round = 0;

/**
 * Loose triangles' corners (`corner`: which corner of `g`, in drawing order, cut in `cells`) numbered again so that equal
 * ones within a cell are one. Returns which old corner each new one is. A cell too full for the table keeps its corners loose from there.
 */
function share(corner: Uint32Array, cells: ArrayLike<number>, g: THREE.BufferGeometry): Uint32Array {
  const words = wordsOf(g);
  const from = new Uint32Array(corner.length);
  let made = 0;
  for (let c = 0; c + 1 < cells.length; c++) {
    round++;
    let held = 0;
    for (let i = cells[c]; i < cells[c + 1]; i++) {
      const v = corner[i];
      let h = 0;
      for (const [w, per] of words) for (let q = v * per; q < (v + 1) * per; q++) h = Math.imul(h ^ w[q], 0x9e3779b1) ^ (h >>> 15);
      let s = (h ^ (h >>> 13)) & (SLOTS - 1);
      let found = -1;
      while (slotOf[s] === round) {
        const o = from[slot[s]];
        let same = true;
        for (const [w, per] of words) {
          for (let q = 0; q < per && same; q++) same = w[v * per + q] === w[o * per + q];
          if (!same) break;
        }
        if (same) {
          found = slot[s];
          break;
        }
        s = (s + 1) & (SLOTS - 1);
      }
      if (found < 0) {
        found = made++;
        from[found] = v;
        if (held < SLOTS * 0.7) {
          held++;
          slot[s] = found;
          slotOf[s] = round;
        }
      }
      corner[i] = found;
    }
  }
  return from.slice(0, made);
}

/** Whether these pieces can be merged in cells: plain attributes, the same ones in each, nothing that needs three's own merge. */
export function plain(pieces: THREE.BufferGeometry[]): boolean {
  const like = pieces[0];
  const names = Object.keys(like?.attributes ?? {});
  return names.includes('position') && pieces.every((g) => Object.keys(g.attributes).length === names.length && !Object.keys(g.morphAttributes).length && !g.groups.length
    && names.every((name) => {
      const [a, b] = [g.attributes[name] as THREE.BufferAttribute, like.attributes[name] as THREE.BufferAttribute];
      return a && a.isBufferAttribute && !(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute && a.itemSize === b.itemSize && a.normalized === b.normalized && a.array?.constructor === b.array.constructor && a.array.length >= a.count * a.itemSize;
    }));
}

/**
 * The pieces of a merged mesh (a list for each tile, one after the other) as one indexed geometry in cells, and where each
 * tile starts in its index. No cell lies over two pieces. The pieces stay as they are.
 */
export function mergeInCells(per: THREE.BufferGeometry[][]): { geometry: THREE.BufferGeometry; cells: Cells; offsets: number[] } {
  const starts: number[] = [];
  const boxes: number[] = [];
  const offsets = [0];
  const parts: { g: THREE.BufferGeometry; corner: Uint32Array; from: Uint32Array | null; count: number }[] = [];
  let [corners, vertices] = [0, 0];
  for (const pieces of per) {
    for (const g of pieces) {
      const p = g.attributes.position as THREE.BufferAttribute;
      const n = Math.floor((g.index ? g.index.count : p.count) / 3) * 3;
      if (!n) continue;
      const corner = g.index ? Uint32Array.from((g.index.array as THREE.TypedArray).subarray(0, n)) : Uint32Array.from({ length: n }, (_, i) => i);
      const own: number[] = [];
      const a = p.array;
      if (a instanceof Float32Array && p.itemSize === 3) sortCells(corner, 0, n / 3, (i) => a[i * 3], (i) => a[i * 3 + 1], (i) => a[i * 3 + 2], own, boxes);
      else sortCells(corner, 0, n / 3, (i) => p.getX(i), (i) => p.getY(i), (i) => p.getZ(i), own, boxes);
      const from = g.index ? null : share(corner, [...own, n], g);
      const count = from ? from.length : p.count;
      for (const s of own) starts.push(corners + s);
      parts.push({ g, corner, from, count });
      corners += n;
      vertices += count;
    }
    offsets.push(corners);
  }
  const geometry = new THREE.BufferGeometry();
  const index = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  let [i, v] = [0, 0];
  for (const { corner, count } of parts) {
    for (let k = 0; k < corner.length; k++) index[i++] = corner[k] + v;
    v += count;
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  for (const [name, like] of Object.entries(per.flat()[0].attributes)) {
    const size = like.itemSize;
    const out = new ((like.array as THREE.TypedArray).constructor as new (n: number) => THREE.TypedArray)(vertices * size);
    let at = 0;
    for (const { g, from, count } of parts) {
      const a = g.attributes[name].array as THREE.TypedArray;
      if (from) for (let k = 0; k < count; k++) for (let c = 0, o = from[k] * size; c < size; c++) out[at++] = a[o + c];
      else {
        out.set(a.subarray(0, count * size) as never, at);
        at += count * size;
      }
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(out, size, like.normalized));
  }
  return { geometry, cells: { starts: Uint32Array.from([...starts, corners]), boxes: Float32Array.from(boxes) }, offsets };
}

// What the last look-up found: runs of the index, their starts in bytes (as the graphics chip wants them) and their counts.
let runs = 0;
let from = new Int32Array(256);
let long = new Int32Array(256);
const planes = new Float64Array(24);
const view = new THREE.Matrix4();

/** The planes of a view (`clip`: a mesh's own metres to the screen's clip space): inside them a x + b y + c z + d >= 0. The first four are the sides. */
export function planesOf(clip: ArrayLike<number>, out: Float64Array = planes): Float64Array {
  for (let p = 0; p < 6; p++) {
    const row = p >> 1;
    const s = p & 1 ? -1 : 1;
    for (let c = 0; c < 4; c++) out[p * 4 + c] = clip[c * 4 + 3] + s * clip[c * 4 + row];
  }
  return out;
}

/**
 * The runs of the index between `start` and `end` whose cells lie in the view (at least partly), next to each other joined.
 * `sides`: only the four sides count, not how near or far (the sun's map takes in what stands before its near plane too).
 * `walls`: those behind them are left out. Read the runs with runAt; returns how many.
 */
export function lookUp(cells: Cells, start: number, end: number, view: Float64Array, sides = false, walls: Horizon | null = null): number {
  const { starts, boxes } = cells;
  runs = 0;
  // The first cell of the range.
  let a = 0;
  let b = starts.length - 1;
  while (a < b) {
    const m = (a + b) >> 1;
    if (starts[m + 1] <= start) a = m + 1;
    else b = m;
  }
  const many = sides ? 4 : 6;
  // For each plane, which corner of a box lies furthest inside it.
  const [x, y, z] = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];
  const d = [0, 0, 0, 0, 0, 0];
  for (let p = 0; p < many; p++) {
    x[p] = view[p * 4] > 0 ? 3 : 0;
    y[p] = view[p * 4 + 1] > 0 ? 4 : 1;
    z[p] = view[p * 4 + 2] > 0 ? 5 : 2;
    d[p] = view[p * 4 + 3] + ROOM * (Math.abs(view[p * 4]) + Math.abs(view[p * 4 + 1]) + Math.abs(view[p * 4 + 2]));
  }
  for (let i = a, last = -1; i < starts.length - 1 && starts[i] < end; i++) {
    const o = i * 6;
    let p = 0;
    while (p < many && view[p * 4] * boxes[o + x[p]] + view[p * 4 + 1] * boxes[o + y[p]] + view[p * 4 + 2] * boxes[o + z[p]] + d[p] >= 0) p++;
    if (p < many) continue;
    if (walls !== null && walls.hides(boxes[o] - ROOM, boxes[o + 2] - ROOM, boxes[o + 3] + ROOM, boxes[o + 5] + ROOM, boxes[o + 4] + ROOM)) continue;
    const s = Math.max(starts[i], start);
    const e = Math.min(starts[i + 1], end);
    if (last === s) long[runs - 1] += e - s;
    else {
      if (runs === from.length) {
        const [f, l] = [new Int32Array(runs * 2), new Int32Array(runs * 2)];
        f.set(from);
        l.set(long);
        [from, long] = [f, l];
      }
      from[runs] = s;
      long[runs++] = e - s;
    }
    last = e;
  }
  return runs;
}

/** Run `i` of the last look-up: where it starts in the index, and how many corners. */
export function runAt(i: number): [number, number] {
  return [from[i], long[i]];
}

/** Whether a mesh's own metres are the world's (the tiles' are), as the walls it may be behind are. */
function unmoved(mesh: THREE.Mesh): boolean {
  const m = mesh.matrixWorld.elements;
  return m[0] === 1 && m[5] === 1 && m[10] === 1 && m[12] === 0 && m[13] === 0 && m[14] === 0;
}

/** What a mesh's own draw range was, while a part of it is drawn. */
const was = { start: 0, count: 0 };

/**
 * Just before `mesh` is drawn through `camera` (its onBeforeRender, or onBeforeShadow with the sun's camera and `sides`):
 * its draw range becomes the first run in view. The others follow in drawRest, right after it.
 */
export function drawInView(mesh: THREE.Mesh, cells: Cells, camera: THREE.Camera, sides = false): void {
  const g = mesh.geometry;
  const { start, count } = g.drawRange;
  was.start = start;
  was.count = count;
  runs = 0;
  if (count < LEAST * 3 && count < g.index!.count) return; // a few triangles only: a shader being warmed up, a small tile
  view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  lookUp(cells, start, Math.min(start + count, g.index!.count), planesOf(view.elements), sides, sides || !unmoved(mesh) ? null : behind.walls);
  g.setDrawRange(runs ? from[0] : start, runs ? long[0] : 0);
}

/** Right after `mesh` was drawn (onAfterRender, onAfterShadow): the other runs in view, with all as three left it (the program, the corners, the material), and its draw range back. */
export function drawRest(renderer: THREE.WebGLRenderer, mesh: THREE.Mesh): void {
  const g = mesh.geometry;
  if (runs > 1) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const wide = g.index!.array.BYTES_PER_ELEMENT;
    const type = wide === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    const multi = renderer.extensions.get('WEBGL_multi_draw') as WEBGL_multi_draw | null;
    let sum = 0;
    for (let i = 1; i < runs; i++) {
      sum += long[i];
      from[i] *= wide;
      if (!multi) gl.drawElements(gl.TRIANGLES, long[i], type, from[i]);
    }
    if (multi) multi.multiDrawElementsWEBGL(gl.TRIANGLES, long, 1, type, from, 1, runs - 1);
    renderer.info.update(sum, gl.TRIANGLES, 1);
  }
  runs = 0;
  g.setDrawRange(was.start, was.count);
}

/** Draw `mesh` in its cells from now on, in every picture; for its shadows call the two above where its own shadow hooks are. */
export function drawInCells(mesh: THREE.Mesh, cells: Cells): void {
  mesh.userData.cells = cells.starts.length - 1; // tools/dev
  mesh.onBeforeRender = (_r, _s, camera) => drawInView(mesh, cells, camera);
  mesh.onAfterRender = (renderer) => drawRest(renderer, mesh);
}
