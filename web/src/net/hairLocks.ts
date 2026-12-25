/**
 * Hair as the tools write it down (tools/hair_cards.py `Head.packed`): of each lock only its middle line, from root to
 * tip. Here each becomes the strip that is drawn, two points for every place on that line. So a villager's thousand
 * locks take a quarter of the room in the file. No three in here: world/crowd.ts adds the strips to the figure.
 *
 * The bytes, for `n` locks with `r` places together: widths (n, 16 bits, a fortieth of a millimetre); how far each place
 * lies from the one before it in its lock, x, y and z (3 r, 16 bits, 1/8192 m; the first from the figure's own zero);
 * then bytes, one kind after the other: of each lock how many places it has, its cell in the strands' picture (and 32
 * if that is mirrored), its tone, how round it is, how wide its tip is; of each place the step from the one before in
 * the head's outward side (two), the way across the strip (two) and its length, the light, how far down the picture it
 * is, which of the `binds` it moves with, and its group (world/crowd.ts: what a hat does with it).
 */
export interface Locks {
  n: number;
  r: number;
  /** Four bones and how much of each */
  binds: number[][];
}

export interface Strips {
  position: Float32Array;
  /** x, y, z and nothing, of 127 */
  normal: Int8Array;
  at: Float32Array;
  what: Int16Array;
  lock: Uint8Array;
  joints: Uint8Array;
  weights: Uint8Array;
  index: Uint32Array;
}

/** tools/crowd_layout.py: the hair's colour and the layer with the strands' picture, its cells and the room round each */
const HAIR = 1, STRANDS = 20, ACROSS = 8, DOWN = 4, PAD = 0.004;

type V3 = [number, number, number];
const unit = (v: V3): V3 => {
  const l = Math.max(1e-9, Math.hypot(v[0], v[1], v[2]));
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A way in two bytes: an octahedron folded open (tools/hair_cards.py `octa`). */
export function wayOf(a: number, b: number): V3 {
  let x = (a / 255) * 2 - 1, y = (b / 255) * 2 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
  return unit([x, y, z]);
}
export function bytesOf(v: V3): [number, number] {
  const s = Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) || 1;
  let x = v[0] / s, y = v[1] / s;
  if (v[2] < 0) [x, y] = [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)];
  return [Math.round((x * 0.5 + 0.5) * 255), Math.round((y * 0.5 + 0.5) * 255)];
}

export function stripsOf(raw: ArrayBuffer, { n, r, binds }: Locks): Strips {
  const wide = new Uint16Array(raw, 0, n), step = new Int16Array(raw, n * 2, r * 3), own = new Uint8Array(raw, n * 2 + r * 6, n * 5), each = new Uint8Array(raw, n * 7 + r * 6, r * 9);
  const out: Strips = {
    position: new Float32Array(r * 6), normal: new Int8Array(r * 8), at: new Float32Array(r * 4), what: new Int16Array(r * 4), lock: new Uint8Array(r * 8),
    joints: new Uint8Array(r * 8), weights: new Uint8Array(r * 8), index: new Uint32Array((r - n) * 6),
  };
  const now = new Uint8Array(9);
  let first = 0, tri = 0;
  for (let l = 0; l < n; l++) {
    const rows = own[l], cell = own[n + l] & 31, mirrored = own[n + l] > 31, tone = own[n * 2 + l], full = own[n * 3 + l] / 255, end = own[n * 4 + l] / 255;
    const u = (cell % ACROSS) / ACROSS, v = Math.floor(cell / ACROSS) / DOWN;
    const sides = [u + PAD, u + 1 / ACROSS - PAD];
    if (mirrored) sides.reverse();
    const line: V3[] = [];
    let x = 0, y = 0, z = 0;
    for (let q = first; q < first + rows; q++) line.push([(x += step[q]) / 8192, (y += step[r + q]) / 8192, (z += step[r * 2 + q]) / 8192]);
    now.fill(0);
    for (let q = 0; q < rows; q++) {
      for (let c = 0; c < 9; c++) now[c] += each[c * r + first + q];
      const p = line[q], a = line[Math.max(0, q - 1)], b = line[Math.min(rows - 1, q + 1)];
      const n3 = wayOf(now[0], now[1]), w = wayOf(now[2], now[3]), long = now[4] / 160;
      const f = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const half = (wide[l] / 80000) * long * (q / (rows - 1) < 0.8 ? 1 : end);
      let face = unit(cross(f, w));
      if (dot(face, n3) <= 0) face = [-face[0], -face[1], -face[2]];
      const way = bytesOf(f), bind = binds[now[7]], lean = Math.min(0.32, 0.6 * full) * long;
      for (let s = 0; s < 2; s++) {
        const sd = s ? 1 : -1, i = (first + q) * 2 + s;
        const m = unit([0, 1, 2].map((c) => n3[c] * (1 - 0.3 * full) + face[c] * 0.3 * full + w[c] * sd * lean) as V3);
        for (let c = 0; c < 3; c++) {
          out.position[i * 3 + c] = p[c] + w[c] * half * sd;
          out.normal[i * 4 + c] = Math.round(m[c] * 127);
        }
        out.at[i * 2] = sides[s];
        out.at[i * 2 + 1] = v + PAD + (1 / DOWN - 2 * PAD) * (now[6] / 255);
        out.what[i * 2] = HAIR + 16 * now[8];
        out.what[i * 2 + 1] = STRANDS;
        out.lock.set([now[5], way[0], way[1], tone], i * 4);
        out.joints.set(bind.slice(0, 4), i * 4);
        out.weights.set(bind.slice(4), i * 4);
      }
      if (q) {
        const i = (first + q) * 2;
        out.index.set([i - 2, i - 1, i, i - 1, i + 1, i], tri);
        tri += 6;
      }
    }
    first += rows;
  }
  return out;
}
