// Hardcore rules in the games between two teams, for sixteen and older (server/part2.mjs, set by the host page alone). The
// server decides all of it; the page shows it: everyone has less health, hits on one's own side count, no names above
// heads, no opponents on the maps.

/**
 * `health`: a player's full health (100 without these rules). `ownMost`: after how many of their own side somebody brought
 * down in one game their hits on their own side turn on themselves, the usual cure for doing it on purpose. Three, not
 * two: in the simulator with thirty people of ordinary care (tools/dev/match_mates.mjs) six of them do it twice by
 * accident in one game, one or two do it three times.
 */
export const HARDCORE = Object.freeze({ health: 60, ownMost: 3 });
