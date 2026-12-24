// What is solid of the houses: what you bump into is what you see. The map's data gives every house a block (`prisms` in
// src/data/village.json and, for the first street, in src/data/house_shell.json), by its outline as surveyed: the page
// draws from it, lays gardens round it and finds it again by it. Where one of our models stands for that block and its
// drawn walls stand elsewhere, the block has a second outline, `solid`: { p, and y0 where its foot goes lower }. What only
// a model draws (a low annex, a garden wall, a clipped hedge) stands in the village's `walls`, each with its model's name
// (`lm`). tools/match_walls.py makes both from the models.
//
// Everything that asks what is solid takes the blocks through here: the server (server/game.mjs), the zombies' grid
// (shared/arenas.mjs) and the cars' tool. The page's own world does it block by block (src/world/collision.ts addPrisms),
// for the houses whose model came.

/** A block as a body meets it. */
export const solidBlock = (p) => (p.solid ? { ...p, ...p.solid, solid: undefined } : p);

/** The blocks as a body meets them, in their order (their places count: shared/smash.mjs), then the `walls`. */
export const solidBlocks = (prisms = [], walls = []) => [...prisms.map(solidBlock), ...walls];

/** The village (village.json) with its blocks as a body meets them; done once, a second time changes nothing. */
export const solidVillage = (village) => ({ ...village, prisms: solidBlocks(village.prisms, village.walls), walls: undefined });
