/**
 * A room's faces for the sun's shadow map: as they are, and once more a little further out, shut at the corners. Only faces
 * that look away from the sun are in that map, and so close behind a lit spot (along a ceiling) the light slips past a thin sheet.
 */

/** How much further out the second layer lies (m): thicker than the shadow's own margin, thinner than half a wall */
export const THICK = 0.05;

/** Two corners this near each other (m) are one: a ceiling runs on a few millimetres past the walls under it */
const SAME = 0.012;

/** Corners (x, y, z), the way each face looks there and the triangles, in and out. */
export function shadowWalls(at: ArrayLike<number>, ways: ArrayLike<number>, triangles: ArrayLike<number>): { at: Float32Array; index: Uint32Array } {
  const count = at.length / 3;
  const out = new Float32Array(at.length * 2);
  out.set(at);
  const met: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2], o = at.length + i * 3;
    out[o] = x;
    out[o + 1] = y;
    out[o + 2] = z;
    // It goes out along every way the faces look that meet in this corner; each way once.
    met.length = 0;
    for (let j = 0; j < count; j++) {
      if (Math.abs(at[j * 3] - x) > SAME || Math.abs(at[j * 3 + 1] - y) > SAME || Math.abs(at[j * 3 + 2] - z) > SAME) continue;
      const a = ways[j * 3], b = ways[j * 3 + 1], c = ways[j * 3 + 2];
      let known = false;
      for (const k of met) known ||= ways[k * 3] * a + ways[k * 3 + 1] * b + ways[k * 3 + 2] * c > 0.9;
      if (known) continue;
      met.push(j);
      out[o] -= a * THICK;
      out[o + 1] -= b * THICK;
      out[o + 2] -= c * THICK;
    }
  }
  const index = new Uint32Array(triangles.length * 2);
  index.set(triangles);
  for (let i = 0; i < triangles.length; i++) index[triangles.length + i] = triangles[i] + count;
  return { at: out, index };
}
