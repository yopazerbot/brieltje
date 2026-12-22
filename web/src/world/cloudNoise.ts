// The fair-weather clouds' block of noise (world/clouds.ts). No graphics in here, so tests run it as is.

/** The block's side, in points. */
export const BLOCK = 48;

/**
 * The noise block, a little at a time (yields after each slice): red billows (soft noise with round cells in it), green
 * finer cells. It repeats without a seam in x, y and z.
 */
export function* cloudBlock(n = BLOCK): Generator<void, Uint8Array<ArrayBuffer>> {
  let a = 0x51c7a3e5;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const values = (c: number) => ({ c, v: Float32Array.from({ length: c * c * c }, rnd) });
  const points = (c: number) => ({ c, v: Float32Array.from({ length: c * c * c * 3 }, rnd) });
  const soft = [values(4), values(8), values(16)];
  const cells = [points(4), points(8), points(16)];
  const wrap = (i: number, c: number) => ((i % c) + c) % c;
  const smooth = (o: { c: number; v: Float32Array }, x: number, y: number, z: number) => {
    const { c, v } = o;
    const fx = x * c, fy = y * c, fz = z * c;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const e = (t: number) => t * t * (3 - 2 * t);
    const tx = e(fx - ix), ty = e(fy - iy), tz = e(fz - iz);
    const g = (i: number, j: number, k: number) => v[(wrap(iz + k, c) * c + wrap(iy + j, c)) * c + wrap(ix + i, c)];
    const row = (j: number, k: number) => g(0, j, k) * (1 - tx) + g(1, j, k) * tx;
    const face = (k: number) => row(0, k) * (1 - ty) + row(1, k) * ty;
    return face(0) * (1 - tz) + face(1) * tz;
  };
  /** 1 at a cell's point, down to 0 a cell's width from the nearest one. */
  const round = (o: { c: number; v: Float32Array }, x: number, y: number, z: number) => {
    const { c, v } = o;
    const fx = x * c, fy = y * c, fz = z * c;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    let best = 1;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const q = ((wrap(iz + k, c) * c + wrap(iy + j, c)) * c + wrap(ix + i, c)) * 3;
      const dx = ix + i + v[q] - fx, dy = iy + j + v[q + 1] - fy, dz = iz + k + v[q + 2] - fz;
      best = Math.min(best, dx * dx + dy * dy + dz * dz);
    }
    return 1 - Math.sqrt(best);
  };
  const red = new Float32Array(n * n * n), green = new Float32Array(n * n * n);
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i / n, y = j / n, z = k / n, at = (k * n + j) * n + i;
      const c0 = round(cells[0], x, y, z), c1 = round(cells[1], x, y, z), c2 = round(cells[2], x, y, z);
      const s = smooth(soft[0], x, y, z) * 0.55 + smooth(soft[1], x, y, z) * 0.3 + smooth(soft[2], x, y, z) * 0.15;
      red[at] = s * 0.45 + (c0 * 0.55 + c1 * 0.3 + c2 * 0.15) * 0.55;
      green[at] = c1 * 0.6 + c2 * 0.4;
    }
    yield;
  }
  const out = new Uint8Array(n * n * n * 2);
  // Each spread over the whole of 0 to 1, but for the odd one in fifty at either end.
  [red, green].forEach((v, c) => {
    const order = Float32Array.from(v).sort();
    const lo = order[Math.floor(order.length * 0.02)], hi = order[Math.floor(order.length * 0.98)];
    for (let i = 0; i < v.length; i++) out[i * 2 + c] = Math.round(Math.min(1, Math.max(0, (v[i] - lo) / (hi - lo))) * 255);
  });
  return out;
}
