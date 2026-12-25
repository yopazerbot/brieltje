/**
 * One lump of an explosion's fire and smoke, worked out in code (no download): folded noise makes it swell like a
 * cauliflower, with light crowns and dark creases, and tears its edge. A round soft spot reads as a ball of wool; this reads
 * as smoke that rolls. Its light share also says where it comes apart as it dies (world/particles.ts `torn`): the creases
 * open first, the crowns stay longest.
 *
 * RGBA, `size` x `size`, clear along its whole edge; 128 takes some 4 ms. No page and no three.js needed, so it can be tested
 * as it is.
 */
export function billow(size: number, seed: number): Uint8ClampedArray {
  const N = 64;
  let s = seed;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const dir = Float32Array.from({ length: N * N * 2 }, () => rand() * 2 - 1);
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  /** Smooth noise, -1 to 1 */
  const noise = (x: number, y: number): number => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, p = ease(u), q = ease(v);
    const at = (a: number, b: number) => {
      const k = ((((j + b) % N) + N) % N) * N + ((((i + a) % N) + N) % N);
      return dir[k * 2] * (u - a) + dir[k * 2 + 1] * (v - b);
    };
    const top = at(0, 0) + (at(1, 0) - at(0, 0)) * p, low = at(0, 1) + (at(1, 1) - at(0, 1)) * p;
    return (top + (low - top) * q) * 1.5;
  };
  const height = new Float32Array(size * size);
  const out = new Uint8ClampedArray(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size - 0.5, y = (j + 0.5) / size - 0.5;
      // Pushed about a little first, so no crease runs straight.
      const wx = x + 0.05 * noise(x * 5 + 9, y * 5), wy = y + 0.05 * noise(x * 5, y * 5 + 31);
      let h = 0;
      for (let o = 0, f = 4.2, a = 0.5; o < 4; o++, f *= 2.1, a *= 0.52) h += a * Math.abs(noise(wx * f + 13 * o + 5, wy * f + 7 * o + 3)); // lumps with sharp creases
      height[j * size + i] = h;
      const r = Math.hypot(x, y) * 2, body = 1.02 - r * 1.25 + (h - 0.22) * 1.5;
      const a = Math.max(0, Math.min(1, body * 2.1)) * Math.max(0, Math.min(1, (0.98 - r) * 6));
      out[(j * size + i) * 4 + 3] = 255 * a * a * (3 - 2 * a);
    }
  }
  const step = Math.max(1, Math.round(size / 64));
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const h = height[j * size + i], tilt = height[Math.min(size - 1, j + step) * size + i] - height[Math.max(0, j - step) * size + i];
      const light = 0.3 + 1.5 * h + 2.2 * tilt - 0.22 * ((j + 0.5) / size - 0.5); // crowns and what faces up
      out[(j * size + i) * 4] = out[(j * size + i) * 4 + 1] = out[(j * size + i) * 4 + 2] = 255 * Math.max(0.16, Math.min(1, light));
    }
  }
  return out;
}
