// The café on the corner by the church (Yoshi, 24 Dec 2026: "Also make cafe near the church we just made interior"): a
// house of the town model everyone walks into, without a code, as the other two cafés (shared/keet.mjs at the church tower,
// shared/sparrenhof.mjs). Its data is public (tools/corner_cafe.py writes corner_cafe.json) and read the same on the page
// and on the server. It is no home: it is in no list of shared/homes.mjs, its door ids start with `hoek-` and belong to no
// home, its panes have numbers of their own that no other house's range holds.
import { makeCafe } from './sparrenhof.mjs';

/** Its pane numbers: its windows from `glass` (corner_cafe.json's `panes`, in order), its doors' glass from `doorGlass` */
export const CORNER_PANES = { glass: 14000, doorGlass: 14500, size: 500 };
/** One of its doors' id: `hoek-` and a short name */
export const CORNER_DOOR = /^hoek-[a-z0-9]{1,12}$/;
/** What marks its blocks (`lm`), the name of its files too */
export const CORNER = 'corner_cafe';
/** m: a seat's top in the zombies' grid, just over their step (as in the other cafés): they walk round it, never over it */
const SEAT = 0.55;

/** The café in the world, as shared/sparrenhof.mjs makeCafe gives one; `ground`: the game's height of the ground at its origin. */
export function makeCornerCafe(data, ground) {
  return makeCafe(data, ground, null, { name: 'the corner café', lm: CORNER, panes: CORNER_PANES, door: CORNER_DOOR });
}

/** Whether every corner of a block lies in the outline `ring` or within `slack` m of it. */
function within(p, ring, slack) {
  return p.p[0].every(([x, z]) => {
    let hit = false;
    let close = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
      const dx = xj - xi;
      const dz = zj - zi;
      const t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(xi + dx * t - x, zi + dz * t - z) <= slack) close = true;
    }
    return hit || close;
  });
}

/** Whether the café's own blocks stand in for this one: the open data's block of the house (no paving, no fence, not draped). */
export function cornerReplaces(p, cafe) {
  return p.lm !== CORNER && p.d === undefined && cafe.outlines.some((ring) => within(p, ring, 0.1));
}

/** The village's blocks with the café's own in place of the open data's one block of its house. */
export function cornerPrisms(prisms, cafe) {
  return [...prisms.filter((p) => p.lm !== CORNER && !cornerReplaces(p, cafe)), ...cafe.prisms];
}

/** The blocks as the zombies' grid takes them: a seat of the café a little higher than their step (SEAT). */
export function cornerGround(prisms, cafe) {
  const seat = (p) => p.lm === CORNER && p.m === 'oak' && Math.abs(p.y0 - cafe.floor) < 0.01 && p.y1 - cafe.floor > 0.31 && p.y1 - cafe.floor <= 0.5;
  return prisms.map((p) => (seat(p) ? { ...p, y1: cafe.floor + SEAT } : p));
}
