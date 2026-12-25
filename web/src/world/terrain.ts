import * as THREE from 'three';
import data from '../../shared/terrain.json';
import { makeTerrain } from '../../shared/terrain.mjs';
import { solidNormals } from './normals';

/**
 * The relief of the surroundings (tools/terrain.py, from the laser scan): heights relative to
 * the model's flat ground, flat round the plot and the bungalow. `terrain.height(x, z)` is the
 * ground as drawn here: two flat triangles per 4 m square.
 */
export const terrain = makeTerrain(data);

export interface GroundCuts {
  /** Squares of the grid (j * (nx - 1) + i) that a dip cuts */
  cells: number[];
  /** What is left of them: triangles, x and z of each corner */
  tris: number[];
}

/** Round a grid point, the corners of the six triangles that meet there (the squares are split from low to high x and z). */
const ROUND = [[1, 0], [1, 1], [0, 1], [-1, 0], [-1, -1], [0, -1]] as const;

/** The ground's normal at grid point (i, j), not made one long: the six triangles round it, as three.js adds them up. */
function gridNormal(i: number, j: number): [number, number, number] {
  const { nx, nz, step } = terrain;
  const at = (a: number, b: number) => terrain.at(Math.min(nx - 1, Math.max(0, a)), Math.min(nz - 1, Math.max(0, b)));
  const h = at(i, j);
  let x = 0, y = 0, z = 0;
  for (let k = 0; k < 6; k++) {
    const [ax, az] = ROUND[k], [bx, bz] = ROUND[(k + 1) % 6];
    const ah = at(i + ax, j + az) - h, bh = at(i + bx, j + bz) - h;
    // b cross a: up for corners going round from x to z.
    x += bh * az * step - bz * step * ah;
    y += bz * step * ax * step - bx * step * az * step;
    z += bx * step * ah - bh * ax * step;
  }
  return [x, y, z];
}

/**
 * The ground's smooth normal at (x, z): the grid points' over the triangle it lies in, as the shader blends them over a
 * whole square. For corners that lie inside a square (a dip's rim, the remains of a cut square).
 */
export function groundNormal(x: number, z: number): [number, number, number] {
  const { x0, z0, step, nx, nz } = terrain;
  const u = Math.min(nx - 1.001, Math.max(0, (x - x0) / step)), v = Math.min(nz - 1.001, Math.max(0, (z - z0) / step));
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const a = gridNormal(i, j), c = gridNormal(i + 1, j + 1);
  const m = fu >= fv ? gridNormal(i + 1, j) : gridNormal(i, j + 1);
  const ka = 1 - Math.max(fu, fv), kc = Math.min(fu, fv), km = Math.abs(fu - fv);
  const n = [0, 1, 2].map((q) => a[q] * ka + m[q] * km + c[q] * kc);
  const l = Math.hypot(n[0], n[1], n[2]);
  return [n[0] / l, n[1] / l, n[2] / l];
}

/**
 * groundNormal as the ground's slope along x and along z, put in `out`: without an array made (every corner of every
 * ground cover asks for it: world/groundSheet.ts). The normal is (-out[0], 1, -out[1]), not made one long.
 */
export function smoothSlope(x: number, z: number, out: [number, number]): void {
  const { x0, z0, step, nx, nz, at } = terrain;
  const u = Math.min(nx - 2.001, Math.max(1, (x - x0) / step)), v = Math.min(nz - 2.001, Math.max(1, (z - z0) / step));
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  out[0] = out[1] = 0;
  addSlope(at, i, j, 1 - Math.max(fu, fv), out);
  if (fu >= fv) addSlope(at, i + 1, j, fu - fv, out);
  else addSlope(at, i, j + 1, fv - fu, out);
  addSlope(at, i + 1, j + 1, Math.min(fu, fv), out);
  out[0] /= 6 * step;
  out[1] /= 6 * step;
}

/** Six steps of the slope at grid point (i, j) (what gridNormal's six triangles add up to), `k` times, onto `out`. */
function addSlope(at: (i: number, j: number) => number, i: number, j: number, k: number, out: [number, number]): void {
  if (k <= 0) return;
  const e = at(i + 1, j), n = at(i, j + 1), w = at(i - 1, j), s = at(i, j - 1), up = at(i + 1, j + 1), down = at(i - 1, j - 1);
  out[0] += k * (2 * (e - w) + up - n + s - down);
  out[1] += k * (2 * (n - s) + up - e + w - down);
}

/** Squares of the grid along each side of a piece of the ground (400 m). */
export const PIECE = 100;

/** How many pieces the ground has along x and along z. */
export function groundPieces(): [number, number] {
  return [Math.ceil((terrain.nx - 1) / PIECE), Math.ceil((terrain.nz - 1) / PIECE)];
}

/** The piece of the ground (pi, pj) that a cut square lies in. */
export function pieceOf(cell: number): [number, number] {
  const m = terrain.nx - 1;
  return [Math.floor((cell % m) / PIECE), Math.floor(Math.floor(cell / m) / PIECE)];
}

/**
 * A piece of the ground far off: every `stride`th grid point (16 m squares), without the dips' cuts (a pond that far off
 * is lost in the haze), and a skirt hanging 2 m down round its edge, so no gap shows where it meets a piece drawn in full.
 * About a sixteenth of the triangles. Placed round (cx, cz), as the full piece is when it has a coarse one.
 */
export function groundPieceCoarse(ground: number, pi: number, pj: number, cx: number, cz: number, stride = 4): THREE.BufferGeometry {
  const { x0, z0, step } = terrain;
  const i0 = pi * PIECE;
  const j0 = pj * PIECE;
  const i1 = Math.min(i0 + PIECE, terrain.nx - 1);
  const j1 = Math.min(j0 + PIECE, terrain.nz - 1);
  const along = (a: number, b: number) => {
    const out: number[] = [];
    for (let k = a; k < b; k += stride) out.push(k);
    out.push(b);
    return out;
  };
  const is = along(i0, i1);
  const js = along(j0, j1);
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const vertex = (x: number, z: number, y: number) => {
    pos.push(x - cx, ground + y, z - cz);
    uv.push(x, -z);
    return pos.length / 3 - 1;
  };
  for (const j of js) for (const i of is) vertex(x0 + i * step, z0 + j * step, terrain.at(i, j));
  const w = is.length;
  for (let b = 0; b + 1 < js.length; b++) {
    for (let a = 0; a + 1 < w; a++) {
      const p = b * w + a;
      index.push(p, p + w + 1, p + 1, p, p + w, p + w + 1); // facing up, split along the diagonal as the full piece
    }
  }
  // The skirt: round the edge, each stretch between two edge points down 2 m, seen from either side.
  const ring: number[] = [];
  for (let a = 0; a < w; a++) ring.push(a);
  for (let b = 1; b < js.length; b++) ring.push(b * w + w - 1);
  for (let a = w - 2; a >= 0; a--) ring.push((js.length - 1) * w + a);
  for (let b = js.length - 2; b > 0; b--) ring.push(b * w);
  const drop = (k: number) => {
    pos.push(pos[k * 3], pos[k * 3 + 1] - 2, pos[k * 3 + 2]);
    uv.push(uv[k * 2], uv[k * 2 + 1]);
    return pos.length / 3 - 1;
  };
  const low = ring.map(drop);
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k];
    const b = ring[(k + 1) % ring.length];
    const c = low[(k + 1) % ring.length];
    const d = low[k];
    index.push(a, b, c, a, c, d, a, c, b, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // The skirt's two faces share its corners and point opposite ways, so the hanging corners' normals came out zero:
  // NaN in the lighting, a black row along the far ground on an Apple chip (world/normals.ts). Lit as the edge above.
  const n = g.attributes.normal as THREE.BufferAttribute;
  ring.forEach((top, k) => n.setXYZ(low[k], n.getX(top), n.getY(top), n.getZ(top)));
  return g;
}

/**
 * One piece of the ground (PIECE by PIECE squares of the grid, as `terrain.height`), the squares
 * the dips cut taken out and their remains put in. The ground comes in pieces so the camera's
 * view leaves out what is behind it, and a piece can be made again when dips are added (the
 * village's ponds). Texture coordinates in metres, as the lawn's.
 */
export function groundPiece(ground: number, cuts: GroundCuts, pi: number, pj: number): THREE.BufferGeometry {
  const { x0, z0, step, nx } = terrain;
  const i0 = pi * PIECE;
  const j0 = pj * PIECE;
  const i1 = Math.min(i0 + PIECE, terrain.nx - 1);
  const j1 = Math.min(j0 + PIECE, terrain.nz - 1);
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const vertex = (x: number, z: number, y = terrain.height(x, z)) => {
    pos.push(x, ground + y, z);
    uv.push(x, -z);
    return pos.length / 3 - 1;
  };
  /** A triangle facing up (a, b, c are vertex numbers). */
  const tri = (a: number, b: number, c: number) => {
    const ux = pos[b * 3] - pos[a * 3];
    const uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3];
    const vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    if (uz * vx - ux * vz >= 0) index.push(a, b, c);
    else index.push(a, c, b);
  };
  const w = i1 - i0 + 1;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) vertex(x0 + i * step, z0 + j * step, terrain.at(i, j));
  const cut = new Set(cuts.cells);
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      if (cut.has(j * (nx - 1) + i)) continue;
      const a = (j - j0) * w + (i - i0); // the square's corners: a (lowest x and z), b (+x), c (+x +z), d (+z)
      const b = a + 1;
      const c = a + w + 1;
      const d = a + w;
      tri(a, c, b); // split along a-c, as terrain.height
      tri(a, d, c);
    }
  }
  // The remains of the cut squares in this piece.
  const xa = x0 + i0 * step;
  const xb = x0 + i1 * step;
  const za = z0 + j0 * step;
  const zb = z0 + j1 * step;
  const t = cuts.tris;
  for (let k = 0; k < t.length; k += 6) {
    const mx = (t[k] + t[k + 2] + t[k + 4]) / 3;
    const mz = (t[k + 1] + t[k + 3] + t[k + 5]) / 3;
    if (mx < xa || mx >= xb || mz < za || mz >= zb) continue;
    tri(vertex(t[k], t[k + 1]), vertex(t[k + 2], t[k + 3]), vertex(t[k + 4], t[k + 5]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // Each triangle left of a cut square has corners of its own, so it was lit as one flat facet: under a low sun hard-edged
  // dark triangles lay in the grass round every ditch (seen 22 Dec 2026). They, the corners of the cut squares and the
  // piece's edge (each short of the triangles missing there) take the whole relief's normal.
  const n = g.attributes.normal as THREE.BufferAttribute;
  const smooth = (v: number) => n.setXYZ(v, ...groundNormal(pos[v * 3], pos[v * 3 + 2]));
  for (let v = w * (j1 - j0 + 1); v < n.count; v++) smooth(v);
  for (const k of cuts.cells) {
    const i = (k % (nx - 1)) - i0, j = Math.floor(k / (nx - 1)) - j0;
    for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) if (a >= 0 && b >= 0 && a < w && b <= j1 - j0) smooth(b * w + a);
  }
  for (let a = 0; a < w; a++) smooth(a), smooth((j1 - j0) * w + a);
  for (let b = 0; b <= j1 - j0; b++) smooth(b * w), smooth(b * w + w - 1);
  return solidNormals(g); // a cut's remains can hold a sliver with no area
}

/**
 * Beyond the grid: a skirt from each point on its edge out along its direction from the grid's
 * middle to `outer` metres, at the edge's height. The horizon (900 m from the eye) stands on it.
 */
export function groundSkirt(ground: number, outer = 3000): THREE.BufferGeometry {
  const { x0, z0, step, nx, nz } = terrain;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const vertex = (x: number, z: number, y: number) => {
    pos.push(x, ground + y, z);
    uv.push(x, -z);
    return pos.length / 3 - 1;
  };
  const cx = x0 + ((nx - 1) * step) / 2;
  const cz = z0 + ((nz - 1) * step) / 2;
  const edge: [number, number][] = [];
  for (let i = 0; i < nx - 1; i++) edge.push([i, 0]);
  for (let j = 0; j < nz - 1; j++) edge.push([nx - 1, j]);
  for (let i = nx - 1; i > 0; i--) edge.push([i, nz - 1]);
  for (let j = nz - 1; j > 0; j--) edge.push([0, j]);
  const ring = edge.map(([i, j]) => {
    const x = x0 + i * step;
    const z = z0 + j * step;
    const h = terrain.at(i, j);
    const d = Math.hypot(x - cx, z - cz);
    return [vertex(x, z, h), vertex(cx + ((x - cx) / d) * outer, cz + ((z - cz) / d) * outer, h)];
  });
  const tri = (a: number, b: number, c: number) => {
    const ux = pos[b * 3] - pos[a * 3];
    const uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3];
    const vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    if (uz * vx - ux * vz >= 0) index.push(a, b, c);
    else index.push(a, c, b);
  };
  for (let k = 0; k < ring.length; k++) {
    const [a, oa] = ring[k];
    const [b, ob] = ring[(k + 1) % ring.length];
    tri(a, b, ob);
    tri(a, ob, oa);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The heights as a texture (half floats, metres), for the ground's light worked out on the graphics chip. */
export function terrainTexture(): THREE.DataTexture {
  const { nx, nz } = terrain;
  const half = new Uint16Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) half[j * nx + i] = THREE.DataUtils.toHalfFloat(terrain.at(i, j));
  const t = new THREE.DataTexture(half, nx, nz, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
