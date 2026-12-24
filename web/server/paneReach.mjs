// Whether a pane a page says it broke (`glass`, server/game.mjs) was within reach of the shooter: where the server has
// the player, within the guns' reach (VILLAGER_RANGE, as for the villagers and the cats), or within the radius of a blast
// the server set off for this player itself a moment ago. Before, any pane of the map broke from anywhere (a page could
// smash every window in the village from one spot).
//
// Where each pane is comes from the same data the pages draw: the house data's windows and door glass (the main house,
// the bungalow), the two cafés' (shared/keet.mjs, shared/sparrenhof.mjs). A walked-into house's panes are counted by number only on the server
// (server/game.mjs WALK_IN_PANES): for them, and for any other pane without a place, the distance to its home's inside
// (shared/homes.mjs distanceToHome) stands in for it. A pane with neither is never within reach.

import { distanceToHome } from '../shared/homes.mjs';

/** m: on top of the reach, for the server's place of a player lagging a little behind the page's (shared/cats.mjs CAT_SLACK). */
export const PANE_SLACK = 10;

/** The middle of a ring of [x, z] points. */
const middle = (ring) => [ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length];

/**
 * Pane number -> its middle { x, y, z }, from blocks (`m: 'glass'` with a whole `glass` number) and doors (a panel's
 * `glassNo`, between its ends `a` and `b`), all in the game's coordinates.
 */
export function paneSpots(prisms, doors) {
  const spots = new Map();
  for (const p of prisms) {
    if (p.m !== 'glass' || !Number.isInteger(p.glass) || !p.p?.[0]?.length) continue;
    const [x, z] = middle(p.p[0]);
    spots.set(p.glass, { x, y: (p.y0 + p.y1) / 2, z });
  }
  for (const d of doors) {
    for (const panel of d.panels ?? []) {
      if (!panel.glass || !Number.isInteger(panel.glassNo)) continue;
      spots.set(panel.glassNo, { x: (panel.a[0] + panel.b[0]) / 2, y: (d.y0 + d.y1) / 2, z: (panel.a[1] + panel.b[1]) / 2 });
    }
  }
  return spots;
}

/**
 * Whether pane `i` is within `reach` (and PANE_SLACK) of (x, y, z): its middle in three dimensions when its place is
 * known (`spots`), else the distance over the ground to the inside of its home (`homeOf(i)`). Neither: false.
 */
export function paneWithin(spots, homeOf, i, x, y, z, reach) {
  const s = spots.get(i);
  if (s) return Math.hypot(s.x - x, s.y - y, s.z - z) <= reach + PANE_SLACK;
  const home = homeOf(i);
  return !!home && distanceToHome(home, x, z) <= reach + PANE_SLACK;
}
