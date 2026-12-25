import type * as THREE from 'three';

/**
 * How far a model reaches along one of its axes, at a set of points: the last thing a ray through each point meets
 * between `from` and `to` along axis `w` (0 x, 1 y, 2 z), or null where it meets nothing. `points`: each its other two
 * coordinates, in the order u, v (the axes left over, in their own order).
 *
 * The same answer as a THREE.Raycaster a point, in one go through the triangles instead of one a point: a stall's 81
 * points against its 30,000 triangles stopped the game for 0.2 s, one of the first things a Zombies game did
 * (world/stall.ts). Now a triangle that isn't over any of the points is left at once.
 */
export function reachAlong(geometry: THREE.BufferGeometry, points: [number, number][], w: 0 | 1 | 2, from: number, to: number): (number | null)[] {
  const [u, v] = [0, 1, 2].filter((a) => a !== w);
  const way = Math.sign(to - from) || 1;
  const pos = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const n = index ? index.count : pos.count;
  const out: (number | null)[] = points.map(() => null);
  const us = points.map((p) => p[0]), vs = points.map((p) => p[1]);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const [w0, w1] = [Math.min(from, to), Math.max(from, to)];
  const at = [0, 0, 0].map(() => [0, 0, 0]);
  for (let i = 0; i + 2 < n; i += 3) {
    for (let c = 0; c < 3; c++) {
      const k = index ? index.getX(i + c) : i + c;
      at[c][0] = pos.getX(k);
      at[c][1] = pos.getY(k);
      at[c][2] = pos.getZ(k);
    }
    const [a, b, c] = at;
    const lowU = Math.min(a[u], b[u], c[u]), highU = Math.max(a[u], b[u], c[u]);
    const lowV = Math.min(a[v], b[v], c[v]), highV = Math.max(a[v], b[v], c[v]);
    if (lowU > u1 || highU < u0 || lowV > v1 || highV < v0) continue;
    if (Math.min(a[w], b[w], c[w]) > w1 || Math.max(a[w], b[w], c[w]) < w0) continue;
    const area = (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v]);
    if (area === 0) continue; // seen on its edge
    for (let p = 0; p < points.length; p++) {
      const [x, y] = points[p];
      if (x < lowU || x > highU || y < lowV || y > highV) continue;
      const kb = ((x - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (y - a[v])) / area;
      const kc = ((b[u] - a[u]) * (y - a[v]) - (x - a[u]) * (b[v] - a[v])) / area;
      if (kb < 0 || kc < 0 || kb + kc > 1) continue;
      const d = a[w] + kb * (b[w] - a[w]) + kc * (c[w] - a[w]);
      if (d < w0 || d > w1) continue;
      const was = out[p];
      if (was === null || (d - was) * way > 0) out[p] = d;
    }
  }
  return out;
}
