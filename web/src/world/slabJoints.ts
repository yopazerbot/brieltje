/**
 * Where the slabs of a concrete lane meet, for a piece of road of which only the outline is known (world/roadDetail.ts,
 * the fills beside the streets): straight across it from edge to edge, every `every` metres along it. A line is drawn only
 * where the outline's two sides run alongside each other, `narrow` to `wide` metres apart: none across a junction's
 * mouth or down the length of a sliver.
 */
export type Pt = [number, number];

export function slabJoints(ring: readonly Pt[], every = 5, narrow = 2.2, wide = 9): [Pt, Pt][] {
  const n = ring.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % n];
    area += ax * bz - bx * az;
  }
  const inward = area > 0 ? 1 : -1; // which side of its edges the inside lies on
  const out: [Pt, Pt][] = [];
  const mids: Pt[] = [];
  const STEP = 0.25;
  let next = STEP; // metres to the next place looked at
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % n];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
    const [ix, iz] = [-tz * inward, tx * inward];
    for (; next < len; next += STEP) {
      const [qx, qz] = [ax + tx * next, az + tz * next];
      // The first edge met straight across.
      let far = Infinity;
      let beside = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const [cx, cz] = ring[j];
        const [dx, dz] = [ring[(j + 1) % n][0] - cx, ring[(j + 1) % n][1] - cz];
        const cross = ix * dz - iz * dx;
        if (Math.abs(cross) < 1e-9) continue;
        const d = ((cx - qx) * dz - (cz - qz) * dx) / cross;
        const u = ((cx - qx) * iz - (cz - qz) * ix) / cross;
        if (d > 1e-3 && d < far && u >= 0 && u <= 1) {
          far = d;
          beside = Math.abs(dx * tx + dz * tz) / (Math.hypot(dx, dz) || 1);
        }
      }
      if (far < narrow || far > wide || beside < 0.93) continue;
      const mid: Pt = [qx + (ix * far) / 2, qz + (iz * far) / 2];
      if (mids.some(([x, z]) => Math.hypot(x - mid[0], z - mid[1]) < every - 1e-6)) continue;
      mids.push(mid);
      out.push([[qx, qz], [qx + ix * far, qz + iz * far]]);
    }
    next -= len;
  }
  return out;
}
