// The dry awards (server/dryAwards.mjs) in the match simulator (tools/dev/match_sim.mjs --awards): what the most of each
// thing is in a game of so many players, how often each award is given and to whom. For the numbers in its table (`from`,
// `usual`): an award has to mean that something stood out, and no single one may come up every game.
import { DRY, dryAwards } from '../../web/server/dryAwards.mjs';

/** One game's: each award's number for every player (the most first) and what was given, from the game's own counts. */
export function gameAwards(match) {
  const s = match.game.modes.state;
  if (!s.dry) return null;
  if (s.phase !== 'done') { // cut off by the simulator's clock: counted here as the game itself does at its end
    s.dry.own(s.own);
    if (s.kind === 'zombies') s.dry.zombies(s.z);
  }
  const rows = [...s.dry.rows];
  const top = {};
  for (const [id, a] of Object.entries(DRY)) {
    if (!a.usual[s.kind]) continue;
    top[id] = rows.map(([, r]) => a.n(r)).filter((n) => n > 0).sort((p, q) => (a.least ? p - q : q - p)).slice(0, 3);
  }
  const given = dryAwards(s.kind, rows, { most: s.kind === 'zombies' ? 4 : 3 }).map((g) => ({ id: g.id, n: g.n, kind: match.byName.get(g.name)?.kind ?? null }));
  return { top, given };
}

/** All games': the middle, least and most of each award's best number, and how often it was given. */
export function awardsSummary(matches) {
  const games = matches.map((m) => m.awards).filter(Boolean);
  if (!games.length) return undefined;
  const out = {};
  for (const id of Object.keys(DRY)) {
    const best = games.map((g) => g.top[id]?.[0]).filter((n) => n !== undefined).sort((a, b) => a - b);
    if (!best.length) continue;
    const given = games.flatMap((g) => g.given.filter((x) => x.id === id));
    out[id] = { least: best[0], middle: best[Math.floor(best.length / 2)], most: best[best.length - 1], given: given.length, first: games.filter((g) => g.given[0]?.id === id).length, games: games.length, to: given.map((x) => x.kind?.[0] ?? '?').join('') };
  }
  return out;
}

export function printAwards(a) {
  for (const [id, r] of Object.entries(a)) console.log(`  award ${id.padEnd(10)} the most in a game ${r.least} / ${r.middle} / ${r.most}; given in ${r.given} of ${r.games} (first in ${r.first}) ${r.to}`);
}
