import type { Opening, Prism } from './houseData';
import { BlockGrid, isBrick, stable } from './houseKeys';
import { area } from './housePlan';

/**
 * Sheds, wash houses and garages that stand by themselves. The open data puts a front door on every building, so nearly
 * a hundred of them, of 9 to 40 m² and one low storey, had a panelled front door with a lamp, a letterbox and clipped
 * box trees in pots, as if someone lived there. Their doors are marked `shed` and drawn as what they are: upright
 * boards on two strap hinges, with a thumb latch (world/surroundings.ts).
 */

/** The largest (m²) and the highest (m) such a building is. A small house has a storey under its roof or more floor. */
export const OUTBUILDING = { area: 40, height: 4.2 };

/** Weathered oak, tarred brown, dark green, a grey blue, faded cream: as the boards of old sheds here. */
const BOARDS = ['#7d6650', '#5b4636', '#3f5141', '#5d6b73', '#a89f8c'];

/** The boards' colour of the shed door at (x, z), the same on every visit. */
export const boardColour = (x: number, z: number): string => BOARDS[Math.floor(stable(Math.round(x * 10) / 10, Math.round(z * 10) / 10, 307) * BOARDS.length)];

/** Mark the outbuildings' doors among `openings`. Returns how many. */
export function markOutbuildings(prisms: Prism[], openings: Opening[]): number {
  const walls = prisms.filter((p) => isBrick(p.m) && !p.d);
  const grid = new BlockGrid();
  for (const p of walls) grid.add(p);
  let count = 0;
  for (const o of openings) {
    if (o.k !== 'd') continue;
    const [x, z] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    const l = Math.hypot(o.n[0], o.n[1]) || 1;
    const own = grid.at(x - (o.n[0] / l) * 0.3, z - (o.n[1] / l) * 0.3);
    if (own.length !== 1) continue; // blocks on top of each other: a house with a storey
    const [p] = own;
    if (p.lm || p.y1 - p.y0 > OUTBUILDING.height || area(p.p[0]) > OUTBUILDING.area) continue;
    // By itself: nothing built against it, whatever its brick.
    const xs = p.p[0].map((q) => q[0]);
    const zs = p.p[0].map((q) => q[1]);
    const [x0, z0, x1, z1] = [Math.min(...xs) - 0.2, Math.min(...zs) - 0.2, Math.max(...xs) + 0.2, Math.max(...zs) + 0.2];
    if (grid.inBox([x0, z0, x1, z1]).some((q) => q !== p && near(p.p[0], q.p[0], 0.2))) continue;
    o.shed = true;
    count++;
  }
  return count;
}

type Pt = [number, number];
const toLine = (x: number, z: number, a: Pt, b: Pt): number => {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
};
/** Whether two outlines come within `d` metres of each other. */
function near(p: Pt[], q: Pt[], d: number): boolean {
  const some = (a: Pt[], b: Pt[]) => a.some(([x, z]) => b.some((e, i) => toLine(x, z, e, b[(i + 1) % b.length]) < d));
  return some(p, q) || some(q, p);
}
