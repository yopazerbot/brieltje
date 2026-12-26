/**
 * The gutters along the streets' kerbs (world/roadDetail.ts): two to four rows of stones laid along the kerb, leaning to it.
 *
 * The stones are the pavements' own pavers (30 by 20 cm in their picture), drawn 22 by about 11 with their long side along
 * the street. Their second texture coordinate counts the rows, up to AT_KERB at the kerb, and starts START metres on: a whole
 * number of pictures, so nothing shows of it, and world/groundShade.ts knows a gutter by it: the rain stands there, deepest
 * at the kerb. A street lies two centimetres over the lawn, too little to sink a gutter into; so it lies flat, and only its
 * normals lean, more the closer to the kerb. That is what a low sun shows of one.
 */

/** Metres added to a gutter's second texture coordinate; the rows it has at the kerb, whatever its width. */
export const START = 4800;
export const AT_KERB = 3;
/** A stone in the picture's metres: how many of them a metre along the street takes, and a row of them. */
const ALONG = 0.3 / 0.22;
export const ROW = 0.2;
/** Metres a row is wide as laid. */
const WIDE = 0.107;
/** The lean at the kerb (a tenth is 6 degrees). */
const LEAN = 0.09;

export const gutterRows = (width: number): number => Math.max(2, Math.round(width / WIDE));

/** The texture coordinates `s` metres along the street and `to` of the way to the kerb (0 to 1); `plain`: a row of stones that is no gutter. */
export function gutterUv(s: number, to: number, rows: number, plain = false): [number, number] {
  return [s * ALONG, (plain ? to * rows : START / ROW + to * rows + AT_KERB - rows) * ROW];
}

/** Lean the normals of a mesh's gutters: corners `pos`, texture coordinates `uv`, triangles `idx`; `set` puts a corner's normal. */
export function leanGutters(pos: ArrayLike<number>, uv: ArrayLike<number>, idx: ArrayLike<number>, set: (i: number, x: number, y: number, z: number) => void): void {
  const row = (i: number) => (uv[i * 2 + 1] - START) / ROW;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    if (row(a) < -5) continue;
    // The way the rows count up, on the plan.
    const [ux, uz, vx, vz] = [pos[b * 3] - pos[a * 3], pos[b * 3 + 2] - pos[a * 3 + 2], pos[c * 3] - pos[a * 3], pos[c * 3 + 2] - pos[a * 3 + 2]];
    const area = ux * vz - uz * vx;
    if (Math.abs(area) < 1e-7) continue;
    const [du, dv] = [row(b) - row(a), row(c) - row(a)];
    const [gx, gz] = [(du * vz - dv * uz) / area, (dv * ux - du * vx) / area];
    const len = Math.hypot(gx, gz) || 1;
    for (const i of [a, b, c]) {
      const k = LEAN * (0.4 + 0.6 * Math.min(1, Math.max(0, row(i) / AT_KERB)));
      const l = Math.hypot(k, 1);
      set(i, ((gx / len) * k) / l, 1 / l, ((gz / len) * k) / l);
    }
  }
}
