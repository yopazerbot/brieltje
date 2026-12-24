import * as THREE from 'three';

/**
 * How a lawn stands up: a small seamless tile (256 px over CLUMP_TILE metres), made once in code (nothing to download),
 * for the ground's grass (world/groundShade.ts) and the blades round the eye (world/grassTufts.ts), on Medium and up.
 * No lawn is a carpet. Its grass stands in clumps a hand or two across with dark creases between them, thicker here,
 * worn there, and a low sun lights one side of each. Without it the meadows from some ten metres on were one flat green,
 * with single bright blades strewn over it.
 *
 * Red: how high the grass stands, 0 (a crease, a worn spot) to 1 (the middle of a clump). Green: how dry it is, 0 green
 * to 1 straw, in patches of half a metre to two. Blue and alpha: the way the clumps' tops slope along x and along z,
 * 0.5 level (SLOPE a full 1). Ground and blades read the same tile at the same place, so a clump of tall blades stands
 * on the ground's light patch, not beside it.
 */
export const CLUMP_TILE = 5.12;
const SIZE = 256;
/** The slope (per metre, of a height of 1) that fills a byte's half range. */
const SLOPE = 9;

/** Gradient noise on a grid of `cells` that wraps, `shift` cells along (its zeros then lie on no line of the tile), its places bent by (bx, bz). */
function noise(rand: () => number, cells: number, bend = 0, bx?: Float32Array, bz?: Float32Array): Float32Array {
  const gx = new Float32Array(cells * cells);
  const gz = new Float32Array(cells * cells);
  for (let i = 0; i < gx.length; i++) {
    const a = rand() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gz[i] = Math.sin(a);
  }
  const [ox, oz] = [rand(), rand()];
  const out = new Float32Array(SIZE * SIZE);
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const k = z * SIZE + x;
      const px = (x / SIZE + (bx ? bx[k] * bend : 0) + 1) * cells + ox;
      const pz = (z / SIZE + (bz ? bz[k] * bend : 0) + 1) * cells + oz;
      const i = Math.floor(px);
      const j = Math.floor(pz);
      const u = px - i;
      const v = pz - j;
      const i0 = i % cells;
      const i1 = (i + 1) % cells;
      const j0 = (j % cells) * cells;
      const j1 = ((j + 1) % cells) * cells;
      const s = fade(u);
      const a = gx[j0 + i0] * u + gz[j0 + i0] * v;
      const b = gx[j0 + i1] * (u - 1) + gz[j0 + i1] * v;
      const c = gx[j1 + i0] * u + gz[j1 + i0] * (v - 1);
      const d = gx[j1 + i1] * (u - 1) + gz[j1 + i1] * (v - 1);
      const top = a + (b - a) * s;
      out[k] = top + (c + (d - c) * s - top) * fade(v);
    }
  }
  return out;
}

/** Stretched so that all but its lowest and highest hundredth fill 0 to 1. */
function spread(f: Float32Array): Float32Array {
  const sorted = Float32Array.from(f).sort();
  const lo = sorted[Math.floor(f.length * 0.01)];
  const hi = sorted[Math.floor(f.length * 0.99)];
  return f.map((v) => Math.min(1, Math.max(0, (v - lo) / (hi - lo))));
}

/** The tile's bytes (its test reads them: world/lawnClumps.test.mjs). */
export function clumpBytes(): Uint8Array<ArrayBuffer> {
  let seed = 4021;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bx = noise(rand, 11);
  const bz = noise(rand, 11);
  // Domes with creases between them (noise folded at its zero), three sizes: some 40, 20 and 12 cm; on a slow swell.
  const slow = noise(rand, 8, 0.018, bx, bz);
  const [big, mid, small] = [13, 24, 43].map((cells) => noise(rand, cells, 0.018, bx, bz));
  const high = spread(slow.map((v, k) => 0.55 * v + Math.abs(big[k]) + 0.75 * Math.abs(mid[k]) + 0.35 * Math.abs(small[k])));
  const [wide, near, fine] = [noise(rand, 3, 0.05, bx, bz), noise(rand, 7, 0.03, bz, bx), noise(rand, 15)];
  const dry = spread(wide.map((v, k) => 0.6 * v + 0.4 * near[k] + 0.25 * fine[k]));
  const out = new Uint8Array(SIZE * SIZE * 4);
  const step = (2 * CLUMP_TILE) / SIZE;
  const wrap = (i: number) => (i + SIZE) % SIZE;
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let z = 0; z < SIZE; z++) {
    for (let x = 0; x < SIZE; x++) {
      const k = z * SIZE + x;
      const sx = (high[z * SIZE + wrap(x + 1)] - high[z * SIZE + wrap(x - 1)]) / step;
      const sz = (high[wrap(z + 1) * SIZE + x] - high[wrap(z - 1) * SIZE + x]) / step;
      out.set([byte(high[k]), byte(dry[k]), byte(0.5 + sx / SLOPE / 2), byte(0.5 + sz / SLOPE / 2)], k * 4);
    }
  }
  return out;
}

let tile: THREE.DataTexture | null = null;

export function lawnClumps(): THREE.DataTexture {
  if (tile) return tile;
  tile = new THREE.DataTexture(clumpBytes(), SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.anisotropy = 4;
  tile.needsUpdate = true;
  return tile;
}
