import * as THREE from 'three';
import { poolCopings, type Block } from './poolShape';
import { terrain, type GroundCuts } from './terrain';

/**
 * Where a garden's swimming pool lies in the ground: the pool is level and the lawn round it is not, so the grass stood through
 * its water at one end (up to 24 cm) and its coping hung over the lawn at the other. The ground is cut open under it, a low stone
 * kerb round the coping takes the difference up, and whoever walks there walks on the coping or in the water, not on the relief.
 */
type Ring = [number, number][];

/** m the kerb is thick, stands over higher ground, and goes on down into lower ground */
const THICK = 0.09;
const OVER = 0.025;
const INTO = 0.12;

/** `ring` (four corners, either way round) made larger by `by` on every side. */
function grown(ring: Ring, by: number): Ring {
  const n = ring.length;
  const turn = Math.sign(ring.reduce((s, [x, z], i) => s + x * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * z, 0));
  const side = (i: number) => {
    const [a, b] = [ring[i % n], ring[(i + 1) % n]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n: [((b[1] - a[1]) / l) * turn, (-(b[0] - a[0]) / l) * turn] };
  };
  return ring.map((v, i) => {
    const p = side(i + n - 1), q = side(i);
    // Where the two moved sides meet.
    const cross = p.u[0] * q.u[1] - p.u[1] * q.u[0];
    const px = p.a[0] + p.n[0] * by, pz = p.a[1] + p.n[1] * by, qx = q.a[0] + q.n[0] * by, qz = q.a[1] + q.n[1] * by;
    if (Math.abs(cross) < 0.1) return [v[0] + p.n[0] * by, v[1] + p.n[1] * by];
    const t = ((qx - px) * q.u[1] - (qz - pz) * q.u[0]) / cross;
    return [px + p.u[0] * t, pz + p.u[1] * t];
  });
}

/** What of the convex `poly` lies on the `side` (1: the left, -1: the right) of the line from a to b. */
function clipped(poly: Ring, a: [number, number], b: [number, number], side: number): Ring {
  const d = (v: [number, number]) => ((b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0])) * side;
  const out: Ring = [];
  poly.forEach((v, i) => {
    const w = poly[(i + 1) % poly.length], dv = d(v), dw = d(w);
    if (dv >= 0) out.push(v);
    if (dv * dw < 0) out.push([v[0] + ((w[0] - v[0]) * dv) / (dv - dw), v[1] + ((w[1] - v[1]) * dv) / (dv - dw)]);
  });
  return out;
}

const area = (p: Ring) => Math.abs(p.reduce((s, [x, z], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * z, 0)) / 2;

/** The squares of the relief the pools lie in, and what is left of them round the pools (world/terrain.ts groundPiece). `taken`: squares something else cuts. */
export function poolCuts(prisms: readonly Block[], taken: readonly number[] = []): GroundCuts {
  const cells: number[] = [], tris: number[] = [];
  const known = new Set(taken);
  const { x0, z0, step, nx, nz } = terrain;
  const holes = poolCopings(prisms).map((c) => grown(c.ring, THICK / 2));
  const at = new Map<number, Ring[]>();
  for (const hole of holes) {
    const xs = hole.map((v) => v[0]), zs = hole.map((v) => v[1]);
    for (let j = Math.floor((Math.min(...zs) - z0) / step); j <= Math.floor((Math.max(...zs) - z0) / step); j++) {
      for (let i = Math.floor((Math.min(...xs) - x0) / step); i <= Math.floor((Math.max(...xs) - x0) / step); i++) {
        const k = j * (nx - 1) + i;
        if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1 || known.has(k)) continue;
        at.set(k, [...(at.get(k) ?? []), hole]);
      }
    }
  }
  for (const [k, inside] of at) {
    const i = k % (nx - 1), j = Math.floor(k / (nx - 1));
    const a: [number, number] = [x0 + i * step, z0 + j * step], c: [number, number] = [a[0] + step, a[1] + step];
    // Its two flat triangles, as the relief has them: what is left of each lies on it.
    let left: Ring[] = [[a, [c[0], a[1]], c], [a, c, [a[0], c[1]]]];
    const whole = left.reduce((s, p) => s + area(p), 0);
    for (const hole of inside) {
      const turn = Math.sign(hole.reduce((s, [x, z], q) => s + x * hole[(q + 1) % 4][1] - hole[(q + 1) % 4][0] * z, 0));
      left = left.flatMap((p) => {
        const out: Ring[] = [];
        let rest = p;
        for (let q = 0; q < hole.length && rest.length >= 3; q++) {
          out.push(clipped(rest, hole[q], hole[(q + 1) % hole.length], -turn));
          rest = clipped(rest, hole[q], hole[(q + 1) % hole.length], turn);
        }
        return out.filter((r) => r.length >= 3 && area(r) > 1e-5);
      });
    }
    if (left.reduce((s, p) => s + area(p), 0) > whole - 1e-4) continue; // only its box touched it
    cells.push(k);
    for (const p of left) for (let q = 1; q < p.length - 1; q++) tris.push(...p[0], ...p[q], ...p[q + 1]);
  }
  return { cells, tris };
}

/** The same places for walking (world/collision.ts addDips): flat, just under the water, whatever the relief does there. */
export function poolDips(prisms: readonly Block[], ground: number): { rim: Ring; bottom: Ring; depth: number; low: number }[] {
  return poolCopings(prisms).map(({ ring, top }) => ({ rim: ring, bottom: ring, depth: 0.14, low: top - ground }));
}

/** The kerb round a coping: as high as the coping, higher where the lawn is, down into the lawn where that is lower. */
export function poolKerb(ring: Ring, top: number, groundAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const out = grown(ring, THICK), pos: number[] = [], index: number[] = [];
  const corner = (x: number, y: number, z: number) => pos.push(x, y, z) / 3 - 1;
  const face = (a: number[], b: number[], c: number[], d: number[]) => {
    const k = [a, b, c, d].map(([x, y, z]) => corner(x, y, z));
    index.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  };
  const turn = Math.sign(ring.reduce((s, [x, z], i) => s + x * ring[(i + 1) % 4][1] - ring[(i + 1) % 4][0] * z, 0));
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], oa = out[i], ob = out[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1));
    const cut = Array.from({ length: n + 1 }, (_, k) => {
      const t = k / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q = [oa[0] + (ob[0] - oa[0]) * t, oa[1] + (ob[1] - oa[1]) * t];
      const g = groundAt(q[0], q[1]);
      return { p, q, y: Math.max(top + 0.002, g + OVER), low: Math.min(top - 0.12, g - INTO) };
    });
    for (let k = 0; k < n; k++) {
      let [s, e] = [cut[k], cut[k + 1]];
      if (turn > 0) [s, e] = [e, s];
      face([s.p[0], s.y, s.p[1]], [e.p[0], e.y, e.p[1]], [e.q[0], e.y, e.q[1]], [s.q[0], s.y, s.q[1]]); // its top
      face([s.q[0], s.y, s.q[1]], [e.q[0], e.y, e.q[1]], [e.q[0], e.low, e.q[1]], [s.q[0], s.low, s.q[1]]); // outside
      face([e.p[0], e.y, e.p[1]], [s.p[0], s.y, s.p[1]], [s.p[0], top - 0.03, s.p[1]], [e.p[0], top - 0.03, e.p[1]]); // over the coping
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 ? [] : [pos[i] + pos[i + 1], pos[i + 2] + pos[i + 1]])), 2));
  return g;
}
