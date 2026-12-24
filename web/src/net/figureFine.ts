import * as THREE from 'three';

/**
 * The finest relief of the figures: pores and the lines between them, and the softness under the skin (Medium and up,
 * net/figureLook.ts fetches it). The people's pictures have about a pixel per millimetre, far too few for what breaks up
 * the shine on a face, so this is a small stack of pictures that repeat over the skin, made here in a few milliseconds:
 * no file.
 *
 * Each pixel holds which way the surface leans (r, g), how much it leans squared (b) and how high it lies (a). Seen from
 * further off the graphics chip averages them: the leaning fades out, the square doesn't, and what is lost between the two is
 * how rough the skin looks from there (Toksvig's way). So a face shines as broadly from ten metres as from one, and never
 * sparkles.
 */
export const FINE_SIZE = 256;
/** The steepest it leans: what r and g reach at 0 and 1. */
export const FINE_LEAN = 0.6;
/** The layers: the skin's own (24 mm wide) and what lies under it (about 100 mm). */
export const FINE_LAYERS = 2;

type Heights = Float32Array;

/** The same numbers every time, so everybody's skin is the same on every page. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Adds, per pixel, `f(nearest, second)` of the distances to points strewn one per cell, `n` cells each way (in cells). It repeats. */
function cells(h: Heights, n: number, seed: number, f: (near: number, next: number, which: number) => number): void {
  const r = dice(seed);
  const px = Float32Array.from({ length: n * n }, () => 0.15 + 0.7 * r());
  const py = Float32Array.from({ length: n * n }, () => 0.15 + 0.7 * r());
  const own = Float32Array.from({ length: n * n }, () => r());
  for (let y = 0, i = 0; y < FINE_SIZE; y++) {
    const v = ((y + 0.5) / FINE_SIZE) * n, cy = Math.floor(v);
    for (let x = 0; x < FINE_SIZE; x++, i++) {
      const u = ((x + 0.5) / FINE_SIZE) * n, cx = Math.floor(u);
      let near = 9, next = 9, which = 0;
      for (let b = cy - 1; b <= cy + 1; b++) {
        for (let a = cx - 1; a <= cx + 1; a++) {
          const k = ((b + n) % n) * n + ((a + n) % n);
          const dx = a + px[k] - u, dy = b + py[k] - v, d = dx * dx + dy * dy;
          if (d < near) (next = near), (near = d), (which = own[k]);
          else if (d < next) next = d;
        }
      }
      h[i] += f(Math.sqrt(near), Math.sqrt(next), which);
    }
  }
}

/** Adds soft hills, `n` each way and `high` at most. They repeat. */
function hills(h: Heights, n: number, seed: number, high: number): void {
  const r = dice(seed);
  const turn = Float32Array.from({ length: n * n }, () => r() * Math.PI * 2); // which way it climbs at each corner of the net
  const rise = (a: number, b: number, dx: number, dy: number) => (Math.cos(turn[b * n + a]) * dx + Math.sin(turn[b * n + a]) * dy) * 1.4;
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let y = 0, i = 0; y < FINE_SIZE; y++) {
    const v = (y / FINE_SIZE) * n, y0 = Math.floor(v), dy = v - y0, fy = ease(dy), y1 = (y0 + 1) % n;
    for (let x = 0; x < FINE_SIZE; x++, i++) {
      const u = (x / FINE_SIZE) * n, x0 = Math.floor(u), dx = u - x0, fx = ease(dx), x1 = (x0 + 1) % n;
      const a = rise(x0, y0, dx, dy), b = rise(x0, y1, dx, dy - 1);
      const top = a + (rise(x1, y0, dx - 1, dy) - a) * fx;
      const low = b + (rise(x1, y1, dx - 1, dy - 1) - b) * fx;
      h[i] += high * (top + (low - top) * fy);
    }
  }
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Heights in millimetres over `wide` of them, as one layer of the picture. */
function layer(out: Uint8Array, at: number, h: Heights, wide: number): void {
  const step = (2 * wide) / FINE_SIZE, N = FINE_SIZE;
  let low = Infinity, high = -Infinity;
  for (const v of h) (low = Math.min(low, v)), (high = Math.max(high, v));
  for (let y = 0, i = 0; y < N; y++) {
    for (let x = 0; x < N; x++, i++) {
      // The picture runs down, the surface's own frame up (world/crowd.ts CROWD_NORMAL).
      const sx = -(h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) / step;
      const sy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) / step;
      const k = Math.min(1, FINE_LEAN / Math.max(1e-6, Math.hypot(sx, sy)));
      const a = (sx * k) / FINE_LEAN, b = (sy * k) / FINE_LEAN;
      const o = at + i * 4;
      out[o] = Math.round(127.5 + 127.5 * a);
      out[o + 1] = Math.round(127.5 + 127.5 * b);
      out[o + 2] = Math.round(255 * Math.min(1, a * a + b * b));
      out[o + 3] = Math.round((255 * (h[i] - low)) / Math.max(1e-6, high - low));
    }
  }
}

/** The layers' numbers: four a pixel. */
export function finePixels(): Uint8Array<ArrayBuffer> {
  const n = FINE_SIZE * FINE_SIZE;
  const out = new Uint8Array(n * 4 * FINE_LAYERS);
  // The skin: small fields with grooves round them, a pore in some, all a little uneven.
  const skin = new Float32Array(n);
  cells(skin, 37, 11, (near, next) => 0.034 * smooth(0, 0.34, next - near));
  cells(skin, 23, 23, (near, _next, which) => (which > 0.3 ? -0.075 * which * (1 - smooth(0.07, 0.3, near)) : 0));
  hills(skin, 13, 31, 0.03);
  hills(skin, 6, 41, 0.07);
  layer(out, 0, skin, 24);
  // Under it: flesh, never quite even.
  const flesh = new Float32Array(n);
  hills(flesh, 5, 53, 0.42);
  hills(flesh, 11, 61, 0.26);
  hills(flesh, 23, 71, 0.13);
  layer(out, n * 4, flesh, 100);
  return out;
}

let made: THREE.DataArrayTexture | null = null;
/** The stack, made the first time it is asked for. */
export function fineRelief(): THREE.DataArrayTexture {
  if (made) return made;
  made = new THREE.DataArrayTexture(finePixels(), FINE_SIZE, FINE_SIZE, FINE_LAYERS);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.magFilter = THREE.LinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}
