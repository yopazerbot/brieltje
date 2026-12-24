import * as THREE from 'three';

/**
 * Upright wood slats on a wall: real ones, two fingers apart in front of a dark backing, on the main house's shed and beside
 * its front door. They were a picture on a flat wall, and from the side the wall was as flat as the picture. A block of the
 * house data carries how its run is laid (`slats`), and so does the leaf of the door that is hidden in the middle of a run:
 * both fill the same run, so the door's slats stand in line with the wall's. Every slat takes its own piece of the wood's
 * photo and its own shade; the sides darken towards the backing, where little light comes. Six triangles a slat.
 */
export interface SlatRun {
  /** The way the slats face (x, z), straight along an axis */
  n: [number, number];
  /** Where the run's first slat begins, along the wall (on x for a wall along x, else on z) */
  o: number;
  /** From one slat to the next, a slat's width and its depth, in metres */
  p: number;
  w: number;
  d: number;
}

type At = [s: number, y: number, t: number];

/** The backing behind the slats and the light that is left on a slat's side beside it. */
const BACKING = 0.05;
const SIDE_IN = 0.22;
/** The wood photo's own size (public/textures/sizes.json): a slat's piece begins anywhere in it. */
const PHOTO = 1.83;

/** A number of its own from 0 to 1 for slat `k`, the same on every computer. */
function hash(k: number, salt: number): number {
  const h = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

/** A slat's shade: most alike, one in six darker, a little redder or yellower. */
function shade(k: number): [number, number, number] {
  const tone = 0.93 + 0.13 * hash(k, 1) - (hash(k, 2) < 0.17 ? 0.13 : 0);
  const warm = 0.03 * (hash(k, 3) - 0.5);
  return [tone * (1 + warm), tone, tone * (1 - 2 * warm)];
}

/**
 * The slats of `run` from `lo` to `hi` along the wall and from y0 to y1, `thick` deep with their backing. `place` puts a
 * spot of the wall (along it, up, in from the slats' faces) where it belongs. `closed`: the backing's far side too (a door).
 */
function build(run: SlatRun, lo: number, hi: number, y0: number, y1: number, thick: number, place: (at: At) => [number, number, number], closed = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const zero = new THREE.Vector3(...place([0, 0, 0]));
  const [p, q, r, a, b] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  const face = (corners: At[], out: At, uvs: [number, number][], shades: [number, number, number][]) => {
    const n = new THREE.Vector3(...place(out)).sub(zero).normalize();
    p.set(...place(corners[0]));
    q.set(...place(corners[1]));
    r.set(...place(corners[2]));
    const order = a.subVectors(q, p).cross(b.subVectors(r, p)).dot(n) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) {
      pos.push(...place(corners[i]));
      nor.push(n.x, n.y, n.z);
      uv.push(...uvs[i]);
      col.push(...shades[i]);
    }
  };
  const grey = (v: number): [number, number, number] => [v, v, v];
  const dark = [0, 1, 2, 3].map(() => grey(BACKING));
  const flat = (corners: At[], out: At, shades = dark) => face(corners, out, corners.map(([s, y, t]) => [s + t, y] as [number, number]), shades);
  const { d } = run;
  flat([[lo, y0, d], [hi, y0, d], [hi, y1, d], [lo, y1, d]], [0, 0, -1]);
  flat([[lo, y0, d], [lo, y0, thick], [lo, y1, thick], [lo, y1, d]], [-1, 0, 0]);
  flat([[hi, y0, d], [hi, y0, thick], [hi, y1, thick], [hi, y1, d]], [1, 0, 0]);
  if (closed) {
    const board = [0, 1, 2, 3].map(() => grey(0.72));
    flat([[lo, y0, thick], [hi, y0, thick], [hi, y1, thick], [lo, y1, thick]], [0, 0, 1], board);
  }
  for (let k = Math.max(0, Math.floor((lo - run.o) / run.p)); run.o + k * run.p < hi; k++) {
    const s0 = Math.max(lo, run.o + k * run.p);
    const s1 = Math.min(hi, run.o + k * run.p + run.w);
    if (s1 - s0 < 0.004) continue;
    const u = hash(k, 4) * PHOTO;
    const v = hash(k, 5) * PHOTO;
    const c = shade(k);
    const inside = c.map((x) => x * SIDE_IN) as [number, number, number];
    face([[s0, y0, 0], [s1, y0, 0], [s1, y1, 0], [s0, y1, 0]], [0, 0, -1], [[u, v + y0], [u + s1 - s0, v + y0], [u + s1 - s0, v + y1], [u, v + y1]], [c, c, c, c]);
    for (const [s, side] of [[s0, -1], [s1, 1]] as const) {
      const at = side < 0 ? u : u + s1 - s0;
      face([[s, y0, 0], [s, y0, d], [s, y1, d], [s, y1, 0]], [side, 0, 0], [[at, v + y0], [at + side * d, v + y0], [at + side * d, v + y1], [at, v + y1]], [c, inside, inside, c]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

/** The slats of a straight block (its outline a rectangle along the axes): its whole length, on the side the run faces. */
export function slatBlock(run: SlatRun, outline: [number, number][], y0: number, y1: number): THREE.BufferGeometry {
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  const box = [[Math.min(...xs), Math.max(...xs)], [Math.min(...zs), Math.max(...zs)]];
  const along = run.n[0] ? 1 : 0; // the axis the wall runs along
  const [near, far] = box[1 - along];
  const out = run.n[1 - along]; // 1 or -1 on the other axis
  const front = out > 0 ? far : near;
  const place = ([s, y, t]: At): [number, number, number] => (along === 0 ? [s, y, front - out * t] : [front - out * t, y, s]);
  return build(run, box[along][0], box[along][1], y0, y1, far - near, place);
}

/**
 * The slats of a door leaf from `a` to `b` (world, x and z), in the leaf's own space: along +x from its hinge, up from 0,
 * centred on z = 0, its outer face on the side `outside` (world/doors.ts).
 */
export function slatLeaf(run: SlatRun, a: [number, number], b: [number, number], height: number, thickness: number, outside: 1 | -1): THREE.BufferGeometry {
  const along = run.n[0] ? 1 : 0;
  const from = a[along];
  const way = Math.sign(b[along] - from) || 1;
  const place = ([s, y, t]: At): [number, number, number] => [way * (s - from), y, outside * (thickness / 2 - t)];
  return build(run, Math.min(from, b[along]), Math.max(from, b[along]), 0, height, thickness, place, true);
}
