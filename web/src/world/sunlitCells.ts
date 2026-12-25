import type { Cells } from './viewCells';

/**
 * What of a room's furniture the sun reaches through its windows. Only that throws a shadow one can see: the rest stands in
 * the shade of the walls. The clear sun has one place in the sky there (world/homeRooms.ts SUN), so it is worked out once.
 */

/** An opening in the outer walls: its ends (x, z), its foot and its head */
export type Opening = readonly [x0: number, z0: number, x1: number, z1: number, y0: number, y1: number];

/** Metres round an opening that count as open: the soft edge of a shadow */
const EDGE = 0.1;

/** Whether the sun (`sun`: the way to it) shines through one of `openings` on some of the box at `o` in `boxes` (its lowest x, y, z, its highest). */
export function sunReaches(boxes: ArrayLike<number>, o: number, sun: { x: number; y: number; z: number }, openings: readonly Opening[]): boolean {
  return openings.some(([ax, az, bx, bz, foot, head]) => {
    const long = Math.hypot(bx - ax, bz - az);
    const [tx, tz] = [(bx - ax) / long, (bz - az) / long];
    const nears = sun.z * tx - sun.x * tz; // how fast a way towards the sun comes nearer to the opening's plane
    if (Math.abs(nears) < 1e-3) return false;
    // The box's corners along that way onto the plane: the stretch along the opening and the heights they cover.
    let [left, right, low, high, before] = [Infinity, -Infinity, Infinity, -Infinity, false];
    for (let c = 0; c < 8; c++) {
      const x = boxes[o + (c & 1 ? 3 : 0)] - ax, y = boxes[o + (c & 2 ? 4 : 1)], z = boxes[o + (c & 4 ? 5 : 2)] - az;
      const far = (x * tz - z * tx) / nears;
      if (far > -EDGE) before = true;
      const along = (x + sun.x * far) * tx + (z + sun.z * far) * tz, up = y + sun.y * far;
      left = Math.min(left, along);
      right = Math.max(right, along);
      low = Math.min(low, up);
      high = Math.max(high, up);
    }
    return before && right > -EDGE && left < long + EDGE && high > foot - EDGE && low < head + EDGE;
  });
}

/** The corners (of `index`, a mesh's) of the cells the sun reaches, one after another; null: it reaches none. */
export function sunlit<T extends Uint16Array | Uint32Array>(index: T, { starts, boxes }: Cells, sun: { x: number; y: number; z: number }, openings: readonly Opening[]): T | null {
  const lit = Array.from(starts, (_, i) => i).slice(0, -1).filter((i) => sunReaches(boxes, i * 6, sun, openings));
  const many = lit.reduce((n, i) => n + starts[i + 1] - starts[i], 0);
  if (!many) return null;
  const out = new (index.constructor as new (n: number) => T)(many);
  let at = 0;
  for (const i of lit) {
    out.set(index.subarray(starts[i], starts[i + 1]), at);
    at += starts[i + 1] - starts[i];
  }
  return out;
}
