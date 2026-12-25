/**
 * A room's faces for the sun's shadow map: as they are, and once more a little further out, shut at the corners. Only faces
 * that look away from the sun are in that map, and so close behind a lit spot (along a ceiling) the light slips past a thin sheet.
 * The second layer has two sides: under a floor or a step that looks at the sun, nothing else stood in its way, and the light inside
 * a flight of stairs came out as a pale spot on the wall under it, as wide as a shadow's soft edge.
 */

/** How much further out the second layer lies (m): thicker than the shadow's own margin, thinner than half a wall */
export const THICK = 0.05;

/** Two corners this near each other (m) are one: a ceiling runs on a few millimetres past the walls under it */
const SAME = 0.012;

/** Corners (x, y, z), the way each face looks there and the triangles, in and out: the faces, the second layer, and that one turned over. */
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
  const n = triangles.length;
  const index = new Uint32Array(n * 3);
  index.set(triangles);
  for (let i = 0; i < n; i++) index[n + i] = index[n * 3 - 1 - i] = triangles[i] + count;
  return { at: out, index };
}

/**
 * A door's leaf for that map: from its hinge along x, as thick as it is, and on into its frame and the floor at every edge.
 * A board that ends at the floor lets the sun slip past, in a bright band on the floor behind it. Each face lies there twice,
 * in and out, so the face to the sun counts too: whatever lies close behind the leaf is further from that one.
 */
export function shadowLeaf(x0: number, x1: number, y0: number, y1: number, thick: number): { at: Float32Array; index: Uint32Array } {
  const at = new Float32Array(24);
  for (let i = 0; i < 8; i++) at.set([i & 1 ? x1 + THICK : x0 - THICK, i & 2 ? y1 + THICK : y0 - THICK, i & 4 ? thick / 2 : -thick / 2], i * 3);
  const sides = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3]];
  return { at, index: Uint32Array.from(sides.flatMap(([a, b, c, d]) => [a, b, c, a, c, d, a, c, b, a, d, c])) };
}
