/**
 * The ways over the roofs round the church square (Yoshi, 25 Dec 2026): a ladder against a gutter, a scaffold, stagings on
 * the ridges and the ropes between them. Everything about them that the page and the server must agree on comes out of
 * tools/roofways.py as shared/roofways.json: what is solid, and where the ladders and the ropes go. Heights are the game's
 * own there, so nothing has to be added up here.
 *
 * What the server does with it: a car, a bike and a bullet meet the same scaffold as on the page (server/game.mjs), and the
 * Zombies' grid goes round its uprights (shared/arenas.mjs villageGround). It has no say in who is on a ladder or a rope: that
 * needs no room in its checks, as nobody goes faster there than on foot (roofs/ladder.ts, roofs/rope.ts PACE; server/roofways.test.mjs).
 */

/** The blocks to walk on and against, as the village's are written (world/collision.ts addPrisms, shared/solids.mjs). */
export function roofwayPrisms(data) {
  return data.blocks;
}
