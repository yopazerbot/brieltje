/**
 * Which window each corner of a model's glass belongs to (world/glassLook.ts: the room behind it, its curtains and what
 * stands on its sill are laid out from the window's own middle, foot and size). A window is a part of the mesh that hangs
 * together: the frames, not the glass, cut it in panes. Pure, for the tests.
 *
 * `xyz`: every corner as it stands in the world, but for the model's own place and turn; `index`: the triangles.
 * Per corner: its window's middle along the wall at its foot (x, y, z), its height, and its width; the width is 0 for what
 * is no window (lying flat as a solar panel, or under 25 cm).
 */
export function paneRooms(xyz: ArrayLike<number>, index: ArrayLike<number>): { at: Float32Array; width: Float32Array } {
  const n = xyz.length / 3;
  const spots = new Map<string, number>();
  const root: number[] = [];
  const spot = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const key = `${xyz[i * 3].toFixed(3)},${xyz[i * 3 + 1].toFixed(3)},${xyz[i * 3 + 2].toFixed(3)}`;
    let k = spots.get(key);
    if (k === undefined) spots.set(key, (k = root.push(root.length) - 1));
    spot[i] = k;
  }
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  // How far each part lies flat: the triangles' areas seen from above against their whole areas.
  for (let t = 0; t + 2 < index.length; t += 3) {
    root[find(spot[index[t]])] = find(spot[index[t + 1]]);
    root[find(spot[index[t + 1]])] = find(spot[index[t + 2]]);
  }
  const parts = new Map<number, { lo: number[]; hi: number[]; up: number; area: number }>();
  const part = (i: number) => {
    const k = find(spot[i]);
    let p = parts.get(k);
    if (!p) parts.set(k, (p = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], up: 0, area: 0 }));
    return p;
  };
  for (let t = 0; t + 2 < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const p = part(index[t]);
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) {
      p.lo[k] = Math.min(p.lo[k], xyz[q + k]);
      p.hi[k] = Math.max(p.hi[k], xyz[q + k]);
    }
    const [ux, uy, uz] = [xyz[b] - xyz[a], xyz[b + 1] - xyz[a + 1], xyz[b + 2] - xyz[a + 2]];
    const [vx, vy, vz] = [xyz[c] - xyz[a], xyz[c + 1] - xyz[a + 1], xyz[c + 2] - xyz[a + 2]];
    const ny = uz * vx - ux * vz;
    p.up += Math.abs(ny);
    p.area += Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
  }
  const at = new Float32Array(n * 4);
  const width = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = parts.get(find(spot[i]));
    if (!p) continue;
    const high = p.hi[1] - p.lo[1];
    at.set([(p.lo[0] + p.hi[0]) / 2, p.lo[1], (p.lo[2] + p.hi[2]) / 2, high], i * 4);
    if (p.up < 0.3 * p.area && high > 0.25) width[i] = Math.hypot(p.hi[0] - p.lo[0], p.hi[2] - p.lo[2]);
  }
  return { at, width };
}
