/**
 * The shape of the snow that lies on something, worked out from what it lies on (world/snowBlanket.ts puts it on the cars):
 * the thing's top seen from above on a grid of a few centimetres, the narrow gaps in it bridged, and over it a soft layer
 * where it isn't too steep, thin and rounded off towards its edges. Plain numbers, no three.js, so a test can read them.
 */

/** Something it lies on: corners in metres (x, y, z), y up, three to a triangle (by `index`, or in order), and whether it is a window. */
export interface Top {
  at: ArrayLike<number>;
  index: ArrayLike<number> | null;
  glass?: boolean;
}

export interface Blanket {
  /** Where it lies when there is next to nothing of it: just inside what is under it (x, y, z) */
  at: Float32Array<ArrayBuffer>;
  normal: Float32Array<ArrayBuffer>;
  /** How much higher it gets when all of it is there (m), and how much of it lies on a window you look out of (0 to 1) */
  lie: Float32Array<ArrayBuffer>;
  index: Uint16Array<ArrayBuffer>;
}

/** Metres: how thick it lies, how far its edge reaches into what is under it. */
export const THICK = 0.065;
const SINK = 0.012;
/** How steep it still lies (metres up a metre along): whole to the first, none from the second on. */
const HOLDS = [0.72, 1.2];
/** Metres: a dip up to two cells wide and this deep is bridged; a neighbour lower or higher than this is another surface. */
const BRIDGE = 0.07;
const STEP = 0.12;
/** It ends where less than this part of what is round a spot would hold it. */
const ENDS = 0.42;
/** Square metres: a piece on its own smaller than this has none: a lump beside a rear wiper, that seemed to hang in the air. */
const LEAST = 0.12;

const soft = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [soft(0, 1, x - i), soft(0, 1, y - j)];
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

/** The blanket over all of `tops` together, on a grid of `CELL` metres, or null where none would lie. */
export function blanketOver(tops: Top[], CELL = 0.045): Blanket | null {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { at } of tops) {
    for (let i = 0; i + 2 < at.length; i += 3) {
      if (at[i] < x0) x0 = at[i];
      if (at[i] > x1) x1 = at[i];
      if (at[i + 2] < z0) z0 = at[i + 2];
      if (at[i + 2] > z1) z1 = at[i + 2];
    }
  }
  if (!(x1 > x0) || !(z1 > z0)) return null;
  // One cell of nothing all round it.
  x0 -= CELL;
  z0 -= CELL;
  const [w, h] = [Math.ceil((x1 - x0) / CELL) + 1, Math.ceil((z1 - z0) / CELL) + 1];
  const n = w * h;
  if (n > 90000) return null;
  let top: Float32Array = new Float32Array(n).fill(-Infinity);
  const glass = new Uint8Array(n);
  /** Every spot of a grid `parts` times as fine that something is over: where (in cells, whole numbers on the middle of one), how high, of which. */
  const each = (parts: number, f: (i: number, j: number, y: number, pane: boolean) => void) => {
    const [cell, half] = [CELL / parts, 0.5 * parts];
    for (const { at, index, glass: pane } of tops) {
      const count = index ? index.length : at.length / 3;
      for (let t = 0; t + 2 < count; t += 3) {
        const [a, b, c] = index ? [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3] : [t * 3, t * 3 + 3, t * 3 + 6];
        const ax = (at[a] - x0) / cell - half, az = (at[a + 2] - z0) / cell - half;
        const bx = (at[b] - x0) / cell - half, bz = (at[b + 2] - z0) / cell - half;
        const cx = (at[c] - x0) / cell - half, cz = (at[c + 2] - z0) / cell - half;
        const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        if (Math.abs(area) < 1e-7) continue; // upright: nothing lies on it
        const i1 = Math.min((w - 1) * parts, Math.floor(Math.max(ax, bx, cx) + 0.02)), j1 = Math.min((h - 1) * parts, Math.floor(Math.max(az, bz, cz) + 0.02));
        for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.02)); j <= j1; j++) {
          for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.02)); i <= i1; i++) {
            const u = ((bx - i) * (cz - j) - (cx - i) * (bz - j)) / area;
            const v = ((cx - i) * (az - j) - (ax - i) * (cz - j)) / area;
            const s = 1 - u - v;
            if (u >= -0.02 && v >= -0.02 && s >= -0.02) f(i / parts, j / parts, u * at[a + 1] + v * at[b + 1] + s * at[c + 1], !!pane);
          }
        }
      }
    }
  };
  each(1, (i, j, y, pane) => {
    const k = j * w + i;
    if (y > top[k]) {
      top[k] = y;
      glass[k] = pane ? 1 : 0;
    }
  });

  const around = (k: number, f: (q: number) => void) => {
    const [i, j] = [k % w, (k / w) | 0];
    for (let b = Math.max(0, j - 1); b <= Math.min(h - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) f(b * w + a);
  };
  // The narrow gaps bridged: as high as the lowest of what is highest round it, if that is about as high on both its sides.
  const most = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let m = -Infinity;
    around(k, (q) => (m = Math.max(m, top[q])));
    most[k] = m;
  }
  const flat = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let m = Infinity;
    around(k, (q) => (m = Math.min(m, most[q])));
    let both = 0;
    if (m > -Infinity && m - top[k] >= BRIDGE) around(k, (q) => (both += Math.abs(top[q] - m) < STEP ? 1 : 0));
    flat[k] = m - top[k] < BRIDGE || both > 4 ? m : top[k];
  }
  // A soft surface over it: each cell the mean of those about as high (a roof's edge stays an edge).
  const smooth = (of: Float32Array): Float32Array => {
    const out = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let [sum, count] = [0, 0];
      if (of[k] > -Infinity) around(k, (q) => {
        if (Math.abs(of[q] - of[k]) < STEP) {
          sum += of[q];
          count++;
        }
      });
      out[k] = count ? sum / count : -Infinity;
    }
    return out;
  };
  top = smooth(smooth(flat));
  // What still sticks out of it, in each square of the grid, over all its corners: a roof rail falls between the spots of a coarse one.
  const peak = new Float32Array(n).fill(-Infinity);
  each(CELL > 0.06 ? 6 : 3, (x, z, y) => {
    const k = Math.min(h - 2, Math.floor(z)) * w + Math.min(w - 2, Math.floor(x));
    const up = y - Math.max(top[k], top[k + 1], top[k + w], top[k + w + 1]);
    if (y > peak[k] && up > 0.01 && up < STEP) peak[k] = y;
  });

  // Where it holds: by the slope, a drop on either side as steep as can be.
  const holds = new Float32Array(n);
  for (let j = 1; j < h - 1; j++) {
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i;
      if (top[k] === -Infinity) continue;
      const along = (p: number, q: number) => {
        const [a, b] = [top[k] - top[p], top[q] - top[k]];
        return Math.max(Math.abs(a), Math.abs(b)) > STEP * 1.5 ? Infinity : (a + b) / (2 * CELL);
      };
      const slope = Math.hypot(along(k - 1, k + 1), along(k - w, k + w));
      holds[k] = 1 - soft(HOLDS[0], HOLDS[1], slope);
    }
  }
  // How much of it holds round each spot, over where it ends: more than nothing is under the snow. A ledge one cell wide has none.
  const over = new Float32Array(n);
  const thick = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let [sum, count] = [0, 0];
    around(k, (q) => {
      sum += holds[q];
      count++;
    });
    over[k] = (top[k] === -Infinity ? 0 : sum / count) - ENDS;
  }
  const seen = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    if (seen[k] || over[k] <= 0) continue;
    const piece = [k];
    seen[k] = 1;
    for (const p of piece) for (const q of [p - 1, p + 1, p - w, p + w]) if (over[q] > 0 && !seen[q]) (seen[q] = 1), piece.push(q);
    if (piece.length * CELL * CELL < LEAST) for (const p of piece) over[p] = -ENDS;
  }
  for (let k = 0; k < n; k++) {
    if (over[k] <= 0) continue;
    const [i, j] = [k % w, (k / w) | 0];
    thick[k] = THICK * soft(0, 0.5, over[k]) * (0.8 + 0.4 * noise(i * CELL * 2.7 + 5, j * CELL * 2.7));
    for (const q of [k, k - 1, k - w, k - w - 1]) {
      const up = peak[q] - top[k];
      if (up > 0 && up < STEP) thick[k] = Math.max(thick[k], (up + 0.014) * soft(0, 0.12, over[k])); // a low ridge over it, or its top shows as a dark line
    }
  }

  // Its corners: every spot of the grid that is under it, and along its edge one on each line of the grid it crosses.
  const spots = new Map<number, number>();
  const at: number[] = [];
  const lie: number[] = [];
  /** Only what you look out of counts as a window: a glass roof keeps its snow when somebody wipes them. */
  const pane = (k: number): number => {
    if (!glass[k]) return 0;
    let slope = 0;
    around(k, (q) => {
      if (Math.abs(top[q] - top[k]) < STEP * 1.5) slope = Math.max(slope, Math.abs(top[q] - top[k]) / CELL);
    });
    return soft(0.2, 0.32, slope);
  };
  const put = (id: number, x: number, y: number, z: number, high: number, of: number): number => {
    spots.set(id, at.length / 3);
    at.push(x0 + (x + 0.5) * CELL, y - SINK, z0 + (z + 0.5) * CELL);
    lie.push(high, pane(of));
    return at.length / 3 - 1;
  };
  const corner = (k: number): number => spots.get(k * 3) ?? put(k * 3, k % w, top[k], (k / w) | 0, thick[k] + SINK, k);
  /** Between k, under it, and q, beside it. */
  const edge = (k: number, q: number): number => {
    const id = Math.min(k, q) * 3 + (Math.abs(k - q) === 1 ? 1 : 2);
    const t = over[k] / (over[k] - over[q]);
    const [i, j] = [k % w, (k / w) | 0];
    const drop = top[q] - top[k];
    return spots.get(id) ?? put(id, i + ((q % w) - i) * t, top[k] + (Math.abs(drop) < STEP ? drop * t : -0.02), j + (((q / w) | 0) - j) * t, 0, k);
  };
  const index: number[] = [];
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const k = j * w + i;
      // Round the square so that its upper side is the outer one.
      const ring = [k, k + w, k + w + 1, k + 1];
      if (!ring.some((q) => over[q] > 0)) continue;
      const poly: number[] = [];
      ring.forEach((q, c) => {
        const next = ring[(c + 1) % 4];
        if (over[q] > 0) poly.push(corner(q));
        if (over[q] > 0 !== over[next] > 0) poly.push(over[q] > 0 ? edge(q, next) : edge(next, q));
      });
      for (let c = 1; c + 1 < poly.length; c++) index.push(poly[0], poly[c], poly[c + 1]);
    }
  }
  if (!index.length || at.length / 3 > 65535) return null;

  // Its normals when all of it is there.
  const m = at.length / 3;
  const normal = new Float32Array(m * 3);
  const y = (v: number) => at[v * 3 + 1] + lie[v * 2];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const [ux, uy, uz] = [at[b * 3] - at[a * 3], y(b) - y(a), at[b * 3 + 2] - at[a * 3 + 2]];
    const [vx, vy, vz] = [at[c * 3] - at[a * 3], y(c) - y(a), at[c * 3 + 2] - at[a * 3 + 2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) {
      normal[v * 3] += nx;
      normal[v * 3 + 1] += ny;
      normal[v * 3 + 2] += nz;
    }
  }
  for (let v = 0; v < m; v++) {
    const l = Math.hypot(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]) || 1;
    for (let c = 0; c < 3; c++) normal[v * 3 + c] /= l;
  }
  return { at: new Float32Array(at), normal, lie: new Float32Array(lie), index: new Uint16Array(index) };
}
