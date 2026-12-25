import * as THREE from 'three';

/**
 * The finest relief of the figures: pores and the lines between them, the softness under the skin, and the threads and the
 * stitches of their clothes (Medium and up, net/figureLook.ts fetches it). The people's pictures have about a pixel per
 * millimetre, far too few for what breaks up the shine on a face or makes a trouser leg denim, so this is a small stack of
 * pictures that repeat over all of them, made here in a few milliseconds: no file.
 *
 * Each pixel holds which way the surface leans (r, g), how much it leans squared (b) and how high it lies (a). Seen from
 * further off the graphics chip averages them: the leaning fades out, the square doesn't, and what is lost between the two is
 * how rough the skin looks from there (Toksvig's way). So a face shines as broadly from ten metres as from one, and never
 * sparkles.
 */
export const FINE_SIZE = 256;
/** The steepest it leans: what r and g reach at 0 and 1. */
export const FINE_LEAN = 0.6;
/**
 * The layers: the skin's own (24 mm wide) and what lies under it (about 100 mm); then the cloths': a twill's 48 threads by 40
 * (denim, a jacket, a suit), a plain weave's 32 by 32 (a shirt), stocking stitch, 8 columns by 12 rows, and the unevenness of
 * spun yarn, long streaks down and short ones across. How large each is on a garment: world/crowd.ts.
 */
export const FINE = { skin: 0, flesh: 1, twill: 2, plain: 3, knit: 4, yarn: 5 } as const;
export const FINE_LAYERS = 6;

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

/** Adds streaks along the threads: smooth noise, `nx` across and `ny` down the picture. It repeats. */
function streaks(h: Heights, nx: number, ny: number, seed: number, high: number): void {
  const r = dice(seed);
  const own = Float32Array.from({ length: nx * ny }, () => r() * 2 - 1);
  for (let y = 0, i = 0; y < FINE_SIZE; y++) {
    const v = ((y + 0.5) / FINE_SIZE) * ny, y0 = Math.floor(v), fy = smooth(0, 1, v - y0), y1 = (y0 + 1) % ny;
    for (let x = 0; x < FINE_SIZE; x++, i++) {
      const u = ((x + 0.5) / FINE_SIZE) * nx, x0 = Math.floor(u), fx = smooth(0, 1, u - x0), x1 = (x0 + 1) % nx;
      const top = own[y0 * nx + x0] * (1 - fx) + own[y0 * nx + x1] * fx, low = own[y1 * nx + x0] * (1 - fx) + own[y1 * nx + x1] * fx;
      h[i] += high * (top * (1 - fy) + low * fy);
    }
  }
}

/** How high a round thread stands at `t` across it (0 to 1). */
const round = (t: number, wide = 1): number => Math.sqrt(Math.max(0, 1 - ((t - 0.5) / (0.55 * wide)) ** 2));

/** For each pixel, `f(u, v)` with u in `nx` threads across and v in `ny` down, and the numbers of the threads. */
function woven(nx: number, ny: number, f: (i: number, j: number, fu: number, fv: number, v: number) => number): Heights {
  const h = new Float32Array(FINE_SIZE * FINE_SIZE);
  for (let y = 0, n = 0; y < FINE_SIZE; y++) {
    const v = ((y + 0.5) / FINE_SIZE) * ny, j = Math.floor(v);
    for (let x = 0; x < FINE_SIZE; x++, n++) {
      const u = ((x + 0.5) / FINE_SIZE) * nx, i = Math.floor(u);
      h[n] = f(i, j, u - i, v - j, v);
    }
  }
  return h;
}

/** A twill: each thread that runs down goes over three across and under one, the next one a step further: slanting ribs. */
function twill(): Heights {
  const r = dice(83), own = Float32Array.from({ length: 48 }, () => 0.8 + 0.4 * r());
  return woven(48, 40, (i, _j, fu, fv, v) => {
    const p = (((v - i) % 4) + 4) % 4;
    if (p < 1) return 0.05 * round(fv) * round(fu, 1.3); // the thread across, in the gap
    return own[i] * 0.13 * round(fu) * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - ((p - 2.5) / 1.6) ** 2)));
  });
}

/** Over one, under one. */
function plain(): Heights {
  const r = dice(97), own = Float32Array.from({ length: 64 }, () => 0.75 + 0.5 * r());
  return woven(32, 32, (i, j, fu, fv) => {
    const [across, along, k] = (i + j) & 1 ? [fu, fv, own[i]] : [fv, fu, own[32 + j]];
    return 0.09 * k * round(across) * round(along, 1.25);
  });
}

/** Stocking stitch: columns of V's, each stitch a little its own. */
function knit(): Heights {
  const r = dice(101), own = Float32Array.from({ length: 8 * 12 }, () => 0.84 + 0.32 * r());
  return woven(8, 12, (i, _j, fu, _fv, v) => {
    const s = fu < 0.5 ? fu * 2 : 2 - fu * 2; // 0 at a column's side, 1 in its middle
    const w = v + 0.75 * s, row = Math.floor(w), t = w - row; // the strands lean down to the middle
    const strand = round(t, 0.95) * round(s, 1.02);
    return 0.42 * own[(row % 12) * 8 + i] * strand * (1 + 0.07 * Math.sin((t * 3 + s * 2) * 2 * Math.PI));
  });
}

/** Heights in millimetres over `wide` of them, as one layer of the picture. `even`: the fourth number is 0.5 on average. */
function layer(out: Uint8Array, at: number, h: Heights, wide: number, even = false): void {
  const step = (2 * wide) / FINE_SIZE, N = FINE_SIZE;
  let low = Infinity, high = -Infinity;
  for (const v of h) (low = Math.min(low, v)), (high = Math.max(high, v));
  if (even) {
    const mean = h.reduce((a, b) => a + b, 0) / h.length, far = Math.max(high - mean, mean - low);
    (low = mean - far), (high = mean + far);
  }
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
  // The cloths.
  layer(out, n * 4 * FINE.twill, twill(), 24, true);
  layer(out, n * 4 * FINE.plain, plain(), 14, true);
  layer(out, n * 4 * FINE.knit, knit(), 36, true);
  const yarn = new Float32Array(n);
  streaks(yarn, 128, 9, 113, 0.05);
  streaks(yarn, 61, 5, 127, 0.05);
  streaks(yarn, 11, 97, 131, 0.03);
  streaks(yarn, 23, 23, 137, 0.03);
  layer(out, n * 4 * FINE.yarn, yarn, 128, true);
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
