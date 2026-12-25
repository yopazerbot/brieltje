// The kills that win the teams game when the host names no number (server/host.mjs): by how many play, how far apart the
// two teams start and the game's minutes, so that the leading team gets there a little before the clock does. The host
// page shows the number in its "Kills to win" field; a number typed there still wins.
//
// Before, no number meant 25 for everyone. Whole matches played on the server's own code by scripted players of three
// kinds (tools/dev/match_sim.mjs --mode teams --goal 999, ten minutes, from four pairs of starts) say how that goes: 25
// was over after 6 minutes with 8 players, 4.5 with 12, and under 2 with 30, when most of the new players had not made
// one yet. The leading team makes a kill for every player in the game about every 29 s, and 0.45 s more for each metre
// between the two starts: 3 s down, 14 s under the parachute (shared/parachute.mjs dropSize), and the walk back to the others.

/** `base` s and `perM` s a metre between the starts: how long the leading team takes for as many kills as there are players. */
export const PACE = Object.freeze({ base: 29, perM: 0.45 });
/** The share of the minutes a match should take: 9 of 10. */
export const SHARE = 0.9;
/** The kills to win a host may ask for, the least and the most (also what this suggests). */
export const GOAL_MIN = 5;
export const GOAL_MAX = 300;
/** The teams game's own minutes, when the host names none (server/modes.mjs TEAMS_MS). */
export const MINUTES = 10;

const within = (v, lo, hi, otherwise) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : otherwise);

/** Kills to win for `players` in all (both teams), starts `apart` m from one another and `minutes`: in fives, 10 at least. */
export function teamGoal(players, apart, minutes = MINUTES) {
  const n = within(players, 0, 1000, 0);
  const m = within(apart, 0, 1000, 190); // the house and the bungalow
  const s = within(minutes, 1, 60, MINUTES) * 60;
  return Math.min(GOAL_MAX, Math.max(10, 5 * Math.round((n * s * SHARE) / (PACE.base + PACE.perM * m) / 5)));
}
