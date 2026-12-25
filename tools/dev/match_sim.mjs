// How a team game or Zombies plays with a hall full of people, in numbers: scripted players of three kinds (beginner,
// average, good: tools/dev/match_bots.mjs) play whole matches on the server's own Game with a clock of its own
// (tools/dev/match_world.mjs), about forty times faster than real time. For the game night: is it fair, is there enough to
// do, what does a beginner get.
//
//   cd web && node ../tools/dev/match_sim.mjs --mode compact --players 30 [--seeds 8] [--seed 1] [--jobs 4] [--minutes 12]
//        [--mix 0.4,0.4,0.2] [--split 15,14] [--better blue:1] [--quit 3] [--late 2] [--starts house,bungalow] [--goal 25]
//        [--look paint|real] [--aim 1] [--without sniper] [--defend blue] [--json <file>] [--heat <file>] [--ticks] [--quiet]
//
// --mode: compact, village (Steal the flag), assault (Attack and defend), teams (the team deathmatch).
// --mix: the share of beginners, average and good players, dealt evenly over the two teams. --split: a team's size each
//   (else as the game deals them). --better: one player of that team is a good one more (its opposite number average).
// --quit: so many leave for good in the match, --late: so many join later (the game puts them in).
// --aim: everyone's aim and eyes so many times worse (2) or better (0.5): is a number the game's or the bots'? --without:
//   guns nobody uses.
// --ticks: the server writes and sends every tick too (slower): the bytes a page gets. --heat: where people stand, shoot
//   and are beaten, in 4 m squares, summed over the matches (for a drawing).
// What it reports: see `summary` below, each number with what it means.
// Nothing leaves this computer: no port, no file but --json and --heat.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && i + 1 < args.length && !args[i + 1].startsWith('--') ? args[i + 1] : d;
};
const flag = (k) => args.includes(`--${k}`);

if (process.send && flag('child')) await child();
else await main();

// ------------------------------------------------------------------------------------------------ many matches

async function main() {
  const cfg = {
    mode: opt('mode', 'compact'), players: Number(opt('players', 30)), minutes: opt('minutes', null) ? Number(opt('minutes')) : null,
    mix: opt('mix', '0.4,0.4,0.2').split(',').map(Number), split: opt('split', null)?.split(',').map(Number) ?? null, better: opt('better', null),
    quit: Number(opt('quit', 0)), late: Number(opt('late', 0)), starts: opt('starts', null)?.split(',') ?? null, goal: opt('goal', null) ? Number(opt('goal')) : null,
    look: opt('look', 'paint'), ticks: flag('ticks'), heat: !!opt('heat', null), aim: Number(opt('aim', 1)), without: opt('without', null)?.split(',') ?? null, defend: opt('defend', null),
  };
  const seeds = Number(opt('seeds', 8)), seed0 = Number(opt('seed', 1)), jobs = Math.min(seeds, Number(opt('jobs', 4)));
  const list = Array.from({ length: seeds }, (_, i) => seed0 + i);
  const results = [];
  const t0 = performance.now();
  await Promise.all(Array.from({ length: jobs }, (_, j) => new Promise((done, fail) => {
    const mine = list.filter((_, i) => i % jobs === j);
    const c = fork(fileURLToPath(import.meta.url), ['--child'], { serialization: 'advanced', stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    c.on('message', (m) => {
      if (m.ready) c.send({ cfg, seeds: mine });
      if (m.match) results.push(m.match);
      if (m.end) c.disconnect();
    });
    c.on('exit', (code) => (code ? fail(new Error(`a match process ended with ${code}`)) : done()));
  })));
  results.sort((a, b) => a.seed - b.seed);
  const s = summary(results, cfg);
  s.took = Math.round((performance.now() - t0) / 1000);
  if (!flag('quiet')) print(s, cfg);
  if (opt('json', null)) writeFileSync(opt('json'), JSON.stringify({ cfg, summary: s, matches: results.map(({ heat, ...r }) => r) }, null, 1));
  if (opt('heat', null)) writeFileSync(opt('heat'), JSON.stringify(heatOf(results)));
}

async function child() {
  const { installClock, readWorld } = await import('./match_world.mjs');
  const clock = installClock(1);
  const world = await readWorld();
  const { Match } = await import('./match_game.mjs');
  process.on('message', async ({ cfg, seeds }) => {
    for (const seed of seeds) {
      const m = new Match({ clock, world, cfg, seed });
      process.send({ match: await m.play() });
    }
    process.send({ end: true });
  });
  process.send({ ready: true });
}

// ------------------------------------------------------------------------------------------------ the numbers

function median(a) {
  if (!a.length) return NaN;
  const s = [...a].sort((p, q) => p - q);
  return s[Math.floor(s.length / 2)];
}
function part(a, q) {
  if (!a.length) return NaN;
  const s = [...a].sort((p, r) => p - r);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}
function mean(a) {
  return a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
}

/** The matches together. */
function summary(ms, cfg) {
  const all = ms.flatMap((m) => m.players);
  const kinds = ['beginner', 'average', 'good'];
  const lives = all.flatMap((p) => p.lives);
  const kills = ms.flatMap((m) => m.kills);
  const share = (n, d) => (d ? n / d : NaN);
  const time = (list, k) => share(list.reduce((s, p) => s + p[k], 0), list.reduce((s, p) => s + p.alive + p.down, 0));
  const one = (list) => ({
    players: list.length, tags: mean(list.map((p) => p.tags)), tagged: mean(list.map((p) => p.tagged)), assists: mean(list.map((p) => p.assists)),
    none: share(list.filter((p) => !p.tags).length, list.length), noneAtAll: share(list.filter((p) => !p.tags && !p.assists && !p.points).length, list.length),
    life: median(list.flatMap((p) => p.lives.filter((l) => l.beaten).map((l) => l.s))), aliveShare: share(list.reduce((s, p) => s + p.alive, 0), list.reduce((s, p) => s + p.alive + p.down, 0)),
    accuracy: share(list.reduce((s, p) => s + p.hits, 0), list.reduce((s, p) => s + p.shots, 0)),
    fight: time(list, 'fight'), flag: time(list, 'flag'), walk: time(list, 'walk'), wait: time(list, 'wait'), down: time(list, 'down'),
    first: median(list.flatMap((p) => p.lives.filter((l) => l.first !== null).map((l) => l.first))), gap: median(list.flatMap((p) => p.contacts)), gap90: part(list.flatMap((p) => p.contacts), 0.9),
  });
  const won = { blue: ms.filter((m) => m.winner === 'blue').length, red: ms.filter((m) => m.winner === 'red').length, draw: ms.filter((m) => !m.winner).length };
  const perMin = (n) => n / ms.reduce((s, m) => s + m.seconds / 60, 0);
  const byGun = {};
  for (const k of kills) byGun[k.w] = (byGun[k.w] ?? 0) + 1;
  const spread = ms.map((m) => {
    const t = m.players.map((p) => p.tags).sort((a, b) => a - b);
    return [t[0], t[Math.floor(t.length / 2)], t[t.length - 1]];
  });
  const refused = {};
  for (const m of ms) for (const [k, v] of Object.entries(m.claims)) refused[k] = (refused[k] ?? 0) + v;
  const out = {
    matches: ms.length, seconds: mean(ms.map((m) => m.seconds)), won, codes: count(ms.map((m) => m.code)),
    score: ms.map((m) => `${m.score[0]}-${m.score[1]}`).join(' '), margins: ms.map((m) => `${m.tags[0]}-${m.tags[1]}`).join(' '),
    leadChanges: mean(ms.map((m) => m.leadChanges)), early: share(ms.filter((m) => m.decided !== null && m.decided < 1 / 3).length, ms.length),
    captures: mean(ms.map((m) => m.captures ?? 0)), takes: mean(ms.map((m) => m.takes ?? 0)), takeWays: count(ms.flatMap((m) => m.takeWays ?? [])), capWays: count(ms.flatMap((m) => m.capWays ?? [])),
    ends: count(ms.flatMap((m) => m.flagEnds ?? [])), tagsPerMin: perMin(kills.length), everyone: one(all), kinds: Object.fromEntries(kinds.map((k) => [k, one(all.filter((p) => p.kind === k))])),
    first: { median: median(lives.filter((l) => l.first !== null).map((l) => l.first)), p90: part(lives.filter((l) => l.first !== null).map((l) => l.first), 0.9), start: median(all.flatMap((p) => p.lives.slice(0, 1).filter((l) => l.first !== null).map((l) => l.first))), never: share(lives.filter((l) => l.first === null).length, lives.length) },
    soon: share(kills.filter((k) => k.since < 5).length, kills.length), soon8: share(kills.filter((k) => k.since < 8).length, kills.length),
    nearBase: share(kills.filter((k) => k.base < 30).length, kills.length), range: { median: median(kills.map((k) => k.d)), p90: part(kills.map((k) => k.d), 0.9) },
    shared: ms.reduce((s, m) => s + m.shared, 0), closest: Math.min(...ms.map((m) => m.closest)), guns: byGun, spread, claims: refused,
    goodKills: share(kills.filter((k) => k.kk === 'good').length, kills.length), seat: count(kills.map((k) => k.seat ?? 'foot')),
    messages: messages(ms), extra: mergeExtra(ms), rounds: rounds(ms), roles: roles(ms),
  };
  return out;
}

/** Attack and defend: each place's rounds over the matches (how often taken, how soon, how far else). */
function rounds(ms) {
  if (!ms[0]?.rounds) return undefined;
  return ['church', 'Sparrenhof'].map((place, i) => {
    const list = ms.map((m) => m.rounds[i]).filter(Boolean);
    const taken = list.filter((r) => r.ms !== null);
    return { place, rounds: list.length, taken: taken.length, s: median(taken.map((r) => r.ms / 1000)), far: median(list.filter((r) => r.ms === null).map((r) => r.best)), first: median(list.filter((r) => r.first !== null).map((r) => r.first)), all: list.map((r) => (r.ms === null ? `${Math.round(r.best * 100)}%` : `${Math.round(r.ms / 1000)}s`)) };
  });
}
function roles(ms) {
  if (!ms[0]?.roles) return undefined;
  return Object.fromEntries(['att', 'def'].map((k) => [k, Object.fromEntries(Object.keys(ms[0].roles[k]).map((q) => [q, mean(ms.map((m) => m.roles[k][q]).filter((v) => v !== null))]))]));
}
function count(list) {
  const c = {};
  for (const v of list) c[v] = (c[v] ?? 0) + 1;
  return c;
}
function messages(ms) {
  const secs = ms.reduce((s, m) => s + m.seconds * m.pages, 0);
  const t = {};
  for (const m of ms) for (const [k, [n, b]] of Object.entries(m.messages)) {
    t[k] ??= [0, 0];
    t[k][0] += n;
    t[k][1] += b;
  }
  return Object.fromEntries(Object.entries(t).map(([k, [n, b]]) => [k, [+(n / secs).toFixed(3), Math.round(b / secs)]]).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14));
}
function mergeExtra(ms) {
  const keys = new Set(ms.flatMap((m) => Object.keys(m.extra ?? {})));
  return Object.fromEntries([...keys].map((k) => {
    const v = ms.map((m) => m.extra[k]).filter((x) => x !== undefined && x !== null);
    return [k, typeof v[0] === 'number' ? +mean(v).toFixed(2) : v[0] && typeof v[0] === 'object' && !Array.isArray(v[0]) ? sum(v) : v.flat()];
  }));
}
function sum(list) {
  const o = {};
  for (const x of list) for (const [k, v] of Object.entries(x)) o[k] = (o[k] ?? 0) + v;
  return o;
}

function heatOf(ms) {
  const out = {};
  for (const m of ms) for (const [layer, cells] of Object.entries(m.heat ?? {})) {
    const o = (out[layer] ??= {});
    for (const [k, v] of Object.entries(cells)) o[k] = (o[k] ?? 0) + v;
  }
  return { cell: 4, layers: out, places: ms[0]?.places ?? null };
}

function print(s, cfg) {
  const p = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '-');
  const n = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  console.log(`\n${cfg.mode}, ${cfg.split ? cfg.split.join(' v ') : `${cfg.players} players`}${cfg.quit ? `, ${cfg.quit} quit` : ''}${cfg.late ? `, ${cfg.late} late` : ''}${cfg.better ? `, one good one more: ${cfg.better}` : ''}: ${s.matches} matches of ${n(s.seconds / 60)} min (${s.took} s here)`);
  console.log(`  won: blue ${s.won.blue}, red ${s.won.red}, draw ${s.won.draw}  ${JSON.stringify(s.codes)}`);
  console.log(`  score ${s.score}   tags ${s.margins}`);
  console.log(`  captures ${n(s.captures)} a match, flags taken ${n(s.takes)} ${JSON.stringify(s.takeWays)}, brought in ${JSON.stringify(s.capWays)}, how a run ended ${JSON.stringify(s.ends)}`);
  console.log(`  lead changes ${n(s.leadChanges)}, decided in the first third ${p(s.early)}, tags a minute ${n(s.tagsPerMin)}`);
  console.log(`  first contact: ${n(s.first.start, 0)} s after the start, ${n(s.first.median, 0)} s after coming back (one in ten over ${n(s.first.p90, 0)}), never in ${p(s.first.never)} of the lives; between two fights ${n(s.everyone.gap, 0)} s (one in ten over ${n(s.everyone.gap90, 0)})`);
  console.log(`  beaten within 5 s of coming back ${p(s.soon)}, within 8 s ${p(s.soon8)}; within 30 m of the own base ${p(s.nearBase)}; tag range ${n(s.range.median, 0)} m (one in ten over ${n(s.range.p90, 0)}); guns ${JSON.stringify(s.guns)}`);
  console.log(`  start places: ${s.shared} times two on one spot, the closest two ${n(s.closest, 2)} m`);
  for (const r of s.rounds ?? []) console.log(`  round at the ${r.place}: flag brought in ${r.taken} of ${r.rounds} times, after ${n(r.s, 0)} s; else it got ${p(r.far)} of the way; an attacker within 30 m of it after ${n(r.first, 0)} s: ${r.all.join(' ')}`);
  for (const [k, r] of Object.entries(s.roles ?? {})) console.log(`  ${k === 'att' ? 'attackers' : 'defenders'}: fighting ${p(r.fight)}, at the flag ${p(r.flag)}, on the way ${p(r.walk)}, waiting ${p(r.wait)} of the time alive; first contact ${n(r.first, 0)} s after a start (one in ten over ${n(r.first90, 0)}); ${n(r.lives, 0)} lives a match`);
  const cols = [['players', 0], ['tags', 1], ['tagged', 1], ['assists', 1], ['none', '%'], ['noneAtAll', '%'], ['life', 0], ['accuracy', '%'], ['fight', '%'], ['flag', '%'], ['walk', '%'], ['wait', '%'], ['down', '%'], ['first', 0], ['gap', 0], ['gap90', 0]];
  console.log(`  ${''.padEnd(10)}${cols.map(([c]) => c.padStart(10)).join('')}`);
  for (const [k, r] of [['everyone', s.everyone], ...Object.entries(s.kinds)]) console.log(`  ${k.padEnd(10)}${cols.map(([c, d]) => (d === '%' ? p(r[c]) : n(r[c], d)).padStart(10)).join('')}`);
  console.log(`  tags a player, fewest, middle, most: ${s.spread.map((q) => q.join('/')).join('  ')}`);
  console.log(`  claims ${JSON.stringify(s.claims)}`);
  console.log(`  a page hears (messages a second, bytes a second): ${Object.entries(s.messages).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', ')}`);
  if (Object.keys(s.extra).length) console.log(`  ${JSON.stringify(s.extra)}`);
}
