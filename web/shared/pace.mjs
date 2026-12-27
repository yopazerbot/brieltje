/**
 * How fast people go on foot, for the page (src/player.ts) and the server (game.mjs's limit, floors.mjs's shortest times)
 * alike. Changed on one side only, the server would pull back everyone who runs, or let a changed page go faster.
 */
/** m/s walking, the real pace everyone in multiplayer has (src/main.ts REAL_WALK). */
export const WALK = 1.4;
/** Running is this many times walking. */
export const RUN_FACTOR = 2.5;
/** m/s running. */
export const RUN = WALK * RUN_FACTOR;
