// What is solid of the houses: what you bump into is what you see. The map's data gives every house a block (`prisms` in
// src/data/village.json and, for the first street, in src/data/house_shell.json), by its outline as surveyed: the page
// draws from it, lays gardens round it and finds it again by it. Where one of our models stands for that block and its
// drawn walls stand elsewhere, the block has a second outline, `solid`: { p, and y0 where its foot goes lower }. What only
// a model draws (a low annex, a garden wall, a clipped hedge) stands in the village's `walls`, each with its model's name
// (`lm`); so do the bus shelters, which are no model's. tools/match_walls.py makes both from the models.
//
// Everything that asks what is solid takes the blocks through here: the server (server/game.mjs), the zombies' grid
// (shared/arenas.mjs) and the cars' tool. The page's own world does it block by block (src/world/collision.ts addPrisms),
// for the houses whose model came.

/** A block as a body meets it. */
export const solidBlock = (p) => (p.solid ? { ...p, ...p.solid, solid: undefined } : p);

/** The blocks as a body meets them, in their order (their places count: shared/smash.mjs), then the `walls`. */
export const solidBlocks = (prisms = [], walls = []) => [...prisms.map(solidBlock), ...walls];

const inRing = (x, z, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
};
const toRing = (x, z, ring) => Math.min(...ring.map(([ax, az], i) => {
  const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}));
/** m: so much a block may stand out of a wall, on the plan and at its top, and be one with it */
const SAME = 0.1;

/**
 * A model's own blocks (its file's `blocks`, known to the page only) without those that stand in one of that model's
 * `walls`: a hedge both have is solid once, by the outline of its leaves, as it is for the server and the zombies.
 */
export const ownBlocks = (blocks, walls) => blocks.filter((p) => !walls.some((w) =>
  w.y1 > p.y1 - SAME && w.y0 < p.y0 + 0.5 && p.p[0].every(([x, z]) => inRing(x, z, w.p[0]) || toRing(x, z, w.p[0]) < SAME)));

/** The village (village.json) with its blocks as a body meets them; done once, a second time changes nothing. */
export const solidVillage = (village) => ({ ...village, prisms: solidBlocks(village.prisms, village.walls), walls: undefined });
