/**
 * The baubles on the Christmas tree on the church square (world/firTree.ts hangs them, world/christmas.ts places the
 * tree): a bullet or a blast shatters one (world/baubleBreak.ts), and it is back after a few minutes. The server keeps
 * which are broken (server/baubles.mjs) and tells everyone. Both sides number them the same way: 0 to count - 1, in the
 * order the tree's seed chose them.
 */
export const BAUBLES = {
  /** How many baubles hang on the tree (world/firTree.ts buildFir with seed 1225: the page checks this) */
  count: 54,
  /** Where the tree stands (world/christmas.ts TREE_AT), on the map's ground plan */
  tree: { x: 529, z: -765.5 },
  /** How far from the tree (m, flat) a shooter may stand: a gun reaches 200 m (weapon.ts), with room for moving */
  reach: 220,
  /** How long a broken bauble stays gone (ms) */
  respawnMs: 3 * 60_000,
  /**
   * At most `burst` messages from one player within `burstMs` (ms): the rifle fires every 100 ms, and the network
   * bunches messages, so two can arrive together; a refused one would leave the shooter's page alone in seeing it gone.
   */
  burst: 3,
  burstMs: 300,
  /** How long a page waits for the server to say its break back (ms) before it hangs the bauble there again */
  echoMs: 1500,
};
