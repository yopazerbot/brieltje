// The one swap that evens the teams (server/evenTeams.mjs), tried on the players of tools/dev/match_sim.mjs: an evening's
// people are dealt over two teams by the dice, as in a hall where nobody knows who plays well. They play a team game; the
// server says what the host page would (its own counts, its own advice). Then the next team game twice from the same dice:
// with the teams as they were, and with the two it named changed over.
//
//   cd web && node ../tools/dev/match_sim.mjs --mode swap --players 30 --seeds 24 [--mix 0.4,0.4,0.2] [--starts church,school]
//
// What it says: how often a swap is named and who changes places, how far apart the two teams are before and after (by what
// a player of each kind does a minute over the whole set, so not by the counts the advice came from), and of the next game
// without and with the swap: how often the team that was stronger wins it, and by how much.
import { dice } from './match_world.mjs';

const side = (name) => (name[0] === 'B' ? 0 : 1); // the scripted players' names: B1b, R3g (side, number, kind)
const slim = (r) => ({ score: r.score, winner: r.winner, seconds: r.seconds, players: r.players.map((p) => ({ name: p.name, kind: p.kind, tags: p.tags, assists: p.assists })) });

/** One evening: the game before, what the server says of the teams, and the next game without and with its swap. */
export async function evening(Match, { clock, world, cfg, seed }) {
  const [b, a] = cfg.mix;
  const n = cfg.players;
  const rng = dice(seed * 31 + 7);
  const people = Array.from({ length: n }, (_, i) => ({ kind: i < Math.round(n * b) ? 'beginner' : i < Math.round(n * (b + a)) ? 'average' : 'good', steady: 0.8 + 0.4 * rng() }));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [people[i], people[j]] = [people[j], people[i]];
  }
  const teams = [people.slice(0, Math.ceil(n / 2)), people.slice(Math.ceil(n / 2))];
  const play = async (sides, nth) => {
    const m = new Match({ clock, world, cfg: { ...cfg, mode: 'teams', sides: sides.map((l) => l.map((p) => p.kind)), steady: sides.map((l) => l.map((p) => p.steady)) }, seed: seed * 10 + nth });
    const r = slim(await m.play());
    return { r, said: m.game.host.even() };
  };
  const first = await play(teams, 1);
  const { said } = first;
  const swapped = teams.map((l) => [...l]);
  if (said?.swap) {
    const [p, q] = said.swap.map((name) => [side(name), Number(name.match(/\d+/)[0]) - 1]);
    [swapped[p[0]][p[1]], swapped[q[0]][q[1]]] = [swapped[q[0]][q[1]], swapped[p[0]][p[1]]];
  }
  const without = (await play(teams, 2)).r;
  return { seed, said, first: first.r, without, with: said?.swap ? (await play(swapped, 2)).r : without, teams: [teams, swapped].map((t) => t.map((l) => l.map((p) => p.kind))) };
}

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);

/** The evenings together. */
export function swapSummary(list) {
  // What a player of each kind does a minute, tags and half the assists, over every first game.
  const worth = Object.fromEntries(['beginner', 'average', 'good'].map((kind) => {
    const all = list.flatMap((e) => e.first.players.filter((p) => p.kind === kind).map((p) => (p.tags + 0.5 * p.assists) / (e.first.seconds / 60)));
    return [kind, mean(all)];
  }));
  const sum = (kinds) => kinds.reduce((s, k) => s + worth[k], 0);
  const gap = ([x, y]) => (sum(x) - sum(y)) / (sum(x) + sum(y));
  const named = list.filter((e) => e.said?.swap);
  const game = (l, key) => {
    const of = l.map((e) => {
      const strong = e.said.sums[0] >= e.said.sums[1] ? 0 : 1;
      const s = e[key].score;
      return { won: s[strong] > s[1 - strong] ? 1 : s[0] === s[1] ? 0.5 : 0, by: (s[strong] - s[1 - strong]) / Math.max(...s), margin: Math.abs(s[0] - s[1]) / Math.max(...s) };
    });
    return { games: of.length, won: of.reduce((s, g) => s + g.won, 0), by: mean(of.map((g) => g.by)), margin: mean(of.map((g) => g.margin)), close: of.filter((g) => g.margin <= 0.15).length, far: of.filter((g) => g.margin > 0.3).length };
  };
  const who = {};
  for (const e of named) {
    const ks = e.said.swap.map((n) => ({ b: 'beginner', a: 'average', g: 'good' })[n.at(-1)]);
    const strong = e.said.sums[0] >= e.said.sums[1] ? ks : [...ks].reverse();
    const k = `${strong[0]} for ${strong[1]}`;
    who[k] = (who[k] ?? 0) + 1;
  }
  return {
    evenings: list.length, named: named.length, even: list.filter((e) => e.said && !e.said.swap && Math.abs(e.said.sums[0] - e.said.sums[1]) <= 0.061 * (e.said.sums[0] + e.said.sums[1])).length,
    worth, who, apart: { before: mean(named.map((e) => Math.abs(gap(e.teams[0])))), after: mean(named.map((e) => Math.abs(gap(e.teams[1])))), closer: named.filter((e) => Math.abs(gap(e.teams[1])) < Math.abs(gap(e.teams[0])) - 1e-9).length, further: named.filter((e) => Math.abs(gap(e.teams[1])) > Math.abs(gap(e.teams[0])) + 1e-9).length },
    // The team the server calls stronger: how often it won the game before, the next one as it was, and with the swap.
    first: game(named, 'first'), without: game(named, 'without'), with: game(named, 'with'),
    all: { without: mean(list.map((e) => Math.abs(e.without.score[0] - e.without.score[1]) / Math.max(...e.without.score))), with: mean(list.map((e) => Math.abs(e.with.score[0] - e.with.score[1]) / Math.max(...e.with.score))) },
  };
}

export function printSwap(s) {
  const pc = (v) => `${Math.round(v * 100)} %`;
  const line = (name, g) => console.log(`  ${name.padEnd(28)} the stronger team wins ${g.won} of ${g.games}, by ${pc(g.by)} of the winner's score on average; ${g.close} close (within 15 %), ${g.far} far apart (over 30 %)`);
  console.log(`${s.evenings} evenings: a swap named in ${s.named}, the teams even in ${s.even}, no swap that helps enough in ${s.evenings - s.named - s.even}`);
  console.log(`  a minute: beginner ${s.worth.beginner.toFixed(2)}, average ${s.worth.average.toFixed(2)}, good ${s.worth.good.toFixed(2)} (tags and half the assists)`);
  console.log(`  who changes places: ${Object.entries(s.who).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  console.log(`  the teams are ${pc(s.apart.before)} apart before and ${pc(s.apart.after)} after (of both together); closer in ${s.apart.closer}, further in ${s.apart.further}`);
  line('the game before', s.first);
  line('the next, teams as they were', s.without);
  line('the next, with the swap', s.with);
  console.log(`  every evening's next game: ${pc(s.all.without)} between the scores as they were, ${pc(s.all.with)} with what the page says`);
}
