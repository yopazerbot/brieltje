// How a team game or Zombies plays with a hall full of people, in numbers: scripted players of three kinds (beginner,
// average, good: tools/dev/match_bots.mjs) play whole matches on the server's own Game with a clock of its own
// (tools/dev/match_world.mjs), about forty times faster than real time. For the game night: is it fair, is there enough to
// do, what does a beginner get.
//
//   cd web && node ../tools/dev/match_sim.mjs --mode compact --players 30 [--seeds 8] [--seed 1] [--jobs 4] [--minutes 12]
//        [--mix 0.4,0.4,0.2] [--split 15,14] [--better blue:1] [--quit 3] [--late 2] [--starts house,bungalow] [--goal 25]
//        [--hardcore careful|middle|careless] [--rooms 4] [--deal even|random] [--look paint|real] [--aim 1] [--without sniper] [--defend blue] [--place house] [--final] [--wave 1] [--set spawnBest=12,...] [--json <file>] [--heat <file>] [--ticks] [--quiet]
//
// --mode: compact, meadow, village (Steal the flag's fields), assault (Attack and defend), teams (the team deathmatch), zombies (one
//   group at --place, from --wave; --final: nobody comes back, as in the duel's final), rooms (Zombies in rooms: the
//   players dealt over --rooms rooms, a seed is an evening: match_rooms.mjs), swap (two team games, and the one swap the
//   host page names between them, done and not done: match_swap.mjs).
// --set: a what-if: rules changed in this process only (the list is in match_whatif.mjs).
// --mix: the share of beginners, average and good players, dealt evenly over the two teams. --split: a team's size each
//   (else as the game deals them). --better: one player of that team is a good one more (its opposite number average).
// --quit: so many leave for good in the match, --late: so many join later (the game puts them in).
// --hardcore: the team games under hardcore rules (shared/hardcore.mjs), and how careful everyone is with their own team
//   (match_mates.mjs): the share of the hits and tags on one's own team.
// --beginners off: the team deathmatch without the host's help for beginners (server/beginnerHelp.mjs; on, as on the host page).
// --awards: which dry awards (server/dryAwards.mjs) each game would give, and the most of each thing in it (match_awards.mjs)
// --aim: everyone's aim and eyes so many times worse (2) or better (0.5): is a number the game's or the bots'? --without:
//   guns nobody uses.
// --ticks: the server writes and sends every tick too (slower): the bytes a page gets. --heat: where people stand, shoot
//   and are beaten, in 4 m squares, summed over the matches (for a drawing).
// What it reports: see `summary` below, each number with what it means.
// Nothing leaves this computer: no port, no file but --json and --heat.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { matesSummary } from './match_mates.mjs';
import { awardsSummary, printAwards } from './match_awards.mjs';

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
    place: opt('place', opt('mode', '') === 'rooms' ? 'sparrenhof' : 'house'), rooms: Number(opt('rooms', 0)), deal: opt('deal', 'even'), final: flag('final'), wave: Number(opt('wave', 1)), set: opt('set', null),
    hardcore: flag('hardcore') ? opt('hardcore', 'middle') : null, awards: flag('awards'), beginners: opt('beginners', 'on') !== 'off',
  };
  const seeds = Number(opt('seeds', 8)), seed0 = Number(opt('seed', 1)), jobs = Math.min(seeds, Number(opt('jobs', 4)));
  const list = Array.from({ length: seeds }, (_, i) => seed0 + i);
  const results = [];
  const t0 = performance.now();
  await Promise.all(Array.from({ length: jobs }, (_, j) => new Promise((done, fail) => {
    const mine = list.filter((_, i) => i % jobs === j);
    const c = fork(fileURLToPath(import.meta.url), ['--child', ...(cfg.set ? ['--set', cfg.set] : [])], { serialization: 'advanced', stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    c.on('message', (m) => {
      if (m.ready) c.send({ cfg, seeds: mine });
      if (m.match) results.push(m.match);
      if (m.end) c.disconnect();
    });
    c.on('exit', (code) => (code ? fail(new Error(`a match process ended with ${code}`)) : done()));
  })));
  results.sort((a, b) => a.seed - b.seed);
  if (cfg.mode === 'zombies' || cfg.mode === 'rooms') {
    const z = zombieSummary(results);
    z.awards = awardsSummary(results);
    const { printRooms, roomsSummary } = cfg.mode === 'rooms' ? await import('./match_rooms.mjs') : {};
    if (roomsSummary) z.rooms = roomsSummary(results);
    z.took = Math.round((performance.now() - t0) / 1000);
    if (flag('brief')) briefZombies(z, cfg);
    else if (!flag('quiet')) printZombies(z, cfg);
    if (z.awards && !flag('quiet')) printAwards(z.awards);
    if (printRooms && !flag('quiet')) printRooms(z.rooms);
    if (opt('json', null)) writeFileSync(opt('json'), JSON.stringify({ cfg, summary: z }, null, 1));
    if (opt('heat', null)) writeFileSync(opt('heat'), JSON.stringify(heatOf(results)));
    return;
  }
  if (cfg.mode === 'swap') {
    const { printSwap, swapSummary } = await import('./match_swap.mjs');
    const w = { ...swapSummary(results), took: Math.round((performance.now() - t0) / 1000) };
    printSwap(w);
    if (opt('json', null)) writeFileSync(opt('json'), JSON.stringify({ cfg, summary: w, evenings: results }, null, 1));
    return;
  }
  const s = summary(results, cfg);
  s.took = Math.round((performance.now() - t0) / 1000);
  if (flag('brief')) brief(s, cfg);
  else if (!flag('quiet')) print(s, cfg);
  if (opt('json', null)) writeFileSync(opt('json'), JSON.stringify({ cfg, summary: s, matches: results.map(({ heat, ...r }) => r) }, null, 1));
  if (opt('heat', null)) writeFileSync(opt('heat'), JSON.stringify(heatOf(results)));
}

async function child() {
  const { installClock, readWorld } = await import('./match_world.mjs');
  const clock = installClock(1);
  if (opt('set', null)) await (await import('./match_whatif.mjs')).before(opt('set'));
  const world = await readWorld();
  const { Match } = await import('./match_game.mjs');
  process.on('message', async ({ cfg, seeds }) => {
    for (const seed of seeds) {
      if (cfg.mode === 'rooms') {
        const { dealt } = await import('./match_rooms.mjs');
        for (const [i, kinds] of (await dealt(world, cfg, seed)).entries()) {
          const m = new Match({ clock, world, cfg: { ...cfg, kinds, players: kinds.length, evening: seed }, seed: seed * 10 + i });
          process.send({ match: { ...(await m.play()), evening: seed, room: i + 1 } });
        }
        continue;
      }
      if (cfg.mode === 'swap') {
        process.send({ match: await (await import('./match_swap.mjs')).evening(Match, { clock, world, cfg, seed }) });
        continue;
      }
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
  const time = (list, k) => share(list.reduce((s, p) => s + p[k], 0), list.reduce((s, p) => s + p.alive + p.down + p.air, 0));
  const one = (list) => ({
    players: list.length, tags: mean(list.map((p) => p.tags)), tagged: mean(list.map((p) => p.tagged)), assists: mean(list.map((p) => p.assists)), helped: mean(list.map((p) => p.helped)), noHelp: share(list.filter((p) => !p.tags && !p.helped).length, list.length),
    none: share(list.filter((p) => !p.tags).length, list.length), noneAtAll: share(list.filter((p) => !p.tags && !p.assists && !p.points).length, list.length),
    life: median(list.flatMap((p) => p.lives.filter((l) => l.beaten).map((l) => l.s))), aliveShare: share(list.reduce((s, p) => s + p.alive, 0), list.reduce((s, p) => s + p.alive + p.down + p.air, 0)),
    accuracy: share(list.reduce((s, p) => s + p.hits, 0), list.reduce((s, p) => s + p.shots, 0)),
    fight: time(list, 'fight'), flag: time(list, 'flag'), walk: time(list, 'walk'), wait: time(list, 'wait'), down: time(list, 'down'), air: time(list, 'air'),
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
    captures: mean(ms.map((m) => m.captures ?? 0)), furthest: mean(ms.map((m) => m.furthest).filter((v) => v !== undefined)), takes: mean(ms.map((m) => m.takes ?? 0)), takeWays: count(ms.flatMap((m) => m.takeWays ?? [])), capWays: count(ms.flatMap((m) => m.capWays ?? [])),
    ends: count(ms.flatMap((m) => m.flagEnds ?? [])), tagsPerMin: perMin(kills.length), everyone: one(all), kinds: Object.fromEntries(kinds.map((k) => [k, one(all.filter((p) => p.kind === k))])),
    first: { median: median(lives.filter((l) => l.first !== null).map((l) => l.first)), p90: part(lives.filter((l) => l.first !== null).map((l) => l.first), 0.9), start: median(all.flatMap((p) => p.lives.slice(0, 1).filter((l) => l.first !== null).map((l) => l.first))), never: share(lives.filter((l) => l.first === null).length, lives.length) },
    soon: share(kills.filter((k) => k.since < 5).length, kills.length), soon8: share(kills.filter((k) => k.since < 8).length, kills.length),
    nearBase: share(kills.filter((k) => k.base < 30).length, kills.length), range: { median: median(kills.map((k) => k.d)), p90: part(kills.map((k) => k.d), 0.9) },
    shared: ms.reduce((s, m) => s + m.shared, 0), closest: Math.min(...ms.map((m) => m.closest)), guns: byGun, spread, claims: refused,
    goodKills: share(kills.filter((k) => k.kk === 'good').length, kills.length), seat: count(kills.map((k) => k.seat ?? 'foot')),
    lead: ms[0]?.lead ? Array.from({ length: Math.max(...ms.map((m) => m.lead.length)) }, (_, i) => mean(ms.map((m) => m.lead[i]).filter((v) => v !== undefined))) : undefined,
    messages: messages(ms), extra: mergeExtra(ms), rounds: rounds(ms), roles: roles(ms), mates: matesSummary(ms), awards: awardsSummary(ms),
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

/** The Zombies games together. */
function zombieSummary(ms) {
  const zs = ms.map((m) => m.zombies);
  const people = zs.flatMap((z) => z.players);
  const waves = zs.flatMap((z) => z.waves);
  const share = (list, a, b) => list.reduce((s, q) => s + a(q), 0) / Math.max(1e-9, list.reduce((s, q) => s + b(q), 0));
  const at = (z, min) => z.waves.filter((w) => w.at <= min * 60).length;
  const per = {};
  for (const n of [...new Set(waves.map((w) => w.wave))].sort((a, b) => a - b)) {
    const w = waves.filter((q) => q.wave === n && q.s !== null);
    if (w.length) per[n] = { n: w.length, sort: w[0].sort, count: Math.round(mean(w.map((q) => q.count))), s: mean(w.map((q) => q.s)), tail: mean(w.map((q) => q.tailS ?? 0)), idle: share(w, (q) => q.idle, (q) => q.person), up: mean(w.map((q) => q.up)), downs: mean(w.map((q) => q.downs)), helped: mean(w.map((q) => q.helped)), hurt: mean(w.map((q) => q.hurt)), stones: sum(w.map((q) => q.stones)), saw: median(w.flatMap((q) => q.saw)), saw90: part(w.flatMap((q) => q.saw), 0.9) };
  }
  const kind = (k) => {
    const p = people.filter((q) => !k || q.kind === k);
    const b = p.map((q) => q.beaten);
    return {
      n: p.length, acc: share(p, (q) => q.hits, (q) => q.shots), idle: share(p, (q) => q.idle, (q) => q.up), beaten: mean(b), least: Math.min(...b), mid: median(b), most: Math.max(...b), none: b.filter((v) => !v).length / b.length, downs: mean(p.map((q) => q.downs)), downS: share(p, (q) => q.downS, (q) => q.downs),
      wait: [0.5, 0.9, 1].map((q) => part(p.map((o) => o.wait), q)), helps: mean(p.map((q) => q.helps)), coins: mean(p.map((q) => q.coins)), spent: mean(p.map((q) => q.spent)), gun: p.filter((q) => q.guns.some((g) => ['rifle', 'shotgun', 'sniper', 'laser'].includes(g))).length / p.length, items: mean(p.map((q) => q.items)), laid: mean(p.map((q) => q.laid)),
    };
  };
  const refused = {};
  for (const m of ms) for (const [k, v] of Object.entries(m.claims)) refused[k] = (refused[k] ?? 0) + v;
  return {
    games: zs.length, minutes: mean(zs.map((z) => z.s)) / 60, caught: zs.filter((z) => z.caught).length, caughtAt: zs.filter((z) => z.caught).map((z) => [z.wave, Math.round(z.s)]), waves: { 10: mean(zs.map((z) => at(z, 10))), 15: mean(zs.map((z) => at(z, 15))), 20: mean(zs.map((z) => at(z, 20))) },
    idle: share(waves, (w) => w.idle, (w) => w.person), breakShare: share(people, (p) => p.break, (p) => p.break + p.up + p.downS), tailShare: share(waves, (w) => w.tailS ?? 0, (w) => w.s ?? 0), tailIdle: share(people, (p) => p.tailIdle, (p) => p.tail),
    outAt: [0.1, 0.5, 0.9].map((q) => part(people.map((p) => p.firstDown).filter((v) => v !== null), q)), watch: [0.1, 0.5, 0.9].map((q) => part(people.filter((p) => p.firstDown !== null).map((p) => p.downS), q)),
    per, everyone: kind(null), kinds: Object.fromEntries(['beginner', 'average', 'good'].map((k) => [k, kind(k)])), buys: sum(people.map((p) => p.buys)), helped: mean(zs.map((z) => z.helped)), stones: { ...sum(waves.map((w) => w.stones)), all: waves.reduce((q, w) => q + w.downs, 0), waves: waves.filter((w) => w.stones.thrown).length }, claims: refused, messages: messages(ms),
  };
}
/** A match of the team games in one line, to put what-ifs under each other. */
function brief(s, cfg) {
  const p = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '-');
  const n = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  const k = s.kinds;
  const what = `${cfg.mode}${cfg.starts ? ` ${cfg.starts.join('-')}` : ''} ${cfg.split ? cfg.split.join('v') : cfg.players}${cfg.better ? ` ${cfg.better}` : ''}${cfg.quit ? ` ${cfg.quit} quit` : ''}${cfg.late ? ` ${cfg.late} late` : ''}${cfg.goal ? ` goal ${cfg.goal}` : ''}${cfg.aim !== 1 ? ` aim ${cfg.aim}` : ''}${cfg.hardcore ? ` hardcore ${cfg.hardcore}` : ''} ${cfg.set ?? ''}`;
  const rounds = s.rounds ? ` brought in ${s.rounds.map((r) => `${r.place} ${r.taken}/${r.rounds}${r.taken ? ` after ${n(r.s, 0)} s` : ''} (else ${p(r.far)})`).join(', ')};` : ` captures ${n(s.captures)}, taken ${n(s.takes)}, furthest ${p(s.furthest)};`;
  console.log(`${what.padEnd(50)} ${n(s.seconds / 60)} min, blue ${s.won.blue} red ${s.won.red} draw ${s.won.draw};${cfg.mode === 'teams' ? ` ${s.lead ? `leader after 2,4..: ${s.lead.filter((_, i) => i % 2 === 1).map((v) => n(v, 0)).join(' ')};` : ''}` : rounds} ${n(s.tagsPerMin)} tags a min; contact ${n(s.first.start, 0)} s, back ${n(s.first.median, 0)} (${n(s.first.p90, 0)}); on the way ${p(s.everyone.walk)}, fighting ${p(s.everyone.fight)}, waiting ${p(s.everyone.wait)}, down ${p(s.everyone.down)}, in the air ${p(s.everyone.air)}; none b ${p(k.beginner.none)} a ${p(k.average.none)}, nor helped b ${p(k.beginner.noHelp)}; tags b ${n(k.beginner.tags)} a ${n(k.average.tags)} g ${n(k.good.tags)}; soon ${p(s.soon)}; lead changes ${n(s.leadChanges)}, early ${p(s.early)}`);
  if (s.mates) printMates(s.mates);
  if (s.awards) printAwards(s.awards);
}
/** Hardcore rules: what fell on one's own team. */
function printMates(m) {
  const p = (v) => `${(v * 100).toFixed(1)}%`;
  console.log(`  own team: ${p(m.hits)} of the hits, ${p(m.downs)} of the tags, ${m.perGame.toFixed(1)} a game (beginner ${m.by.beginner.toFixed(1)}, average ${m.by.average.toFixed(1)}, good ${m.by.good.toFixed(1)}); taken for an opponent ${p(m.taken)} of those hits; players a game with 1, 2, 3, 4 or more ${Object.values(m.from).map((v) => v.toFixed(1)).join(', ')}, the most by one ${m.most}`);
}
/** One line, to put what-ifs under each other. */
function briefZombies(s, cfg) {
  const p = (v) => `${Math.round(v * 100)}`.padStart(3);
  const w = Object.values(s.per);
  const all = w.reduce((q, r) => q + r.n, 0);
  const m = (k) => w.reduce((q, r) => q + (Number.isFinite(r[k]) ? r[k] : 0) * r.n, 0) / all;
  const from = (n) => Object.entries(s.per).filter(([k]) => Number(k) >= n).map(([, r]) => r);
  const downs = (rows) => rows.reduce((q, r) => q + r.downs * r.n, 0) / Math.max(1, rows.reduce((q, r) => q + r.n, 0));
  console.log(`${`${cfg.place} ${cfg.players} ${cfg.set ?? 'as it is'}`.padEnd(58)} no sight ${p(s.idle)}% (w${Object.keys(s.per)[0] ?? 1} ${p(Object.values(s.per)[0]?.idle ?? 0)}, b ${p(s.kinds.beginner.idle)}, a ${p(s.kinds.average.idle)}, g ${p(s.kinds.good.idle)}) first ${m('saw').toFixed(0).padStart(2)}/${m('saw90').toFixed(0).padStart(2)} s, wave ${m('s').toFixed(0).padStart(3)} s, last 3 ${p(s.tailShare)}%, up ${m('up').toFixed(0)}, at 10 min ${s.waves[10].toFixed(1)}, 20 ${s.waves[20].toFixed(1)}; downs ${downs(from(1)).toFixed(2)} a wave, from 5 ${downs(from(5)).toFixed(2)}; caught ${s.caught}/${s.games}; downs by a stone ${p(s.stones.downs / Math.max(1, s.stones.all))}%; beaten b ${s.kinds.beginner.beaten.toFixed(1)} (none ${p(s.kinds.beginner.none)}%) a ${s.kinds.average.beaten.toFixed(0)} g ${s.kinds.good.beaten.toFixed(0)}`);
}
function printZombies(s, cfg) {
  const p = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '-');
  const n = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  console.log(`\nzombies at ${cfg.place}, ${cfg.players} players${cfg.final ? ', nobody comes back' : ''}${cfg.set ? `, ${cfg.set}` : ''}: ${s.games} games of ${n(s.minutes)} min (${s.took} s here)`);
  console.log(`  caught ${s.caught} of ${s.games} ${JSON.stringify(s.caughtAt)}; wave after 10, 15, 20 minutes: ${n(s.waves[10])}, ${n(s.waves[15])}, ${n(s.waves[20])}`);
  console.log(`  nothing in sight ${p(s.idle)} of a wave's time (beginner ${p(s.kinds.beginner.idle)}, average ${p(s.kinds.average.idle)}, good ${p(s.kinds.good.idle)}); the break is ${p(s.breakShare)} of the game; the last three zombies take ${p(s.tailShare)} of a wave's time, nothing in sight ${p(s.tailIdle)} of that`);
  console.log(`  ${'wave'.padEnd(10)}${['zombies', 'seconds', 'last 3', 'no sight', 'first s', '1 in 10', 'up', 'hurt', 'downs', 'helped'].map((c) => c.padStart(9)).join('')}`);
  for (const [k, w] of Object.entries(s.per)) console.log(`  ${`${k} ${w.sort === 'plain' ? '' : w.sort ?? ''}`.padEnd(10)}${[w.count, n(w.s, 0), n(w.tail, 0), p(w.idle), n(w.saw, 0), n(w.saw90, 0), n(w.up, 0), n(w.hurt, 0), n(w.downs), n(w.helped)].map((c) => String(c).padStart(9)).join('')}`);
  const cols = [['n', 0], ['idle', '%'], ['acc', '%'], ['beaten', 1], ['least', 0], ['mid', 0], ['most', 0], ['none', '%'], ['downs', 1], ['downS', 0], ['helps', 1], ['coins', 0], ['spent', 0], ['gun', '%'], ['items', 1], ['laid', 1]];
  console.log(`  ${''.padEnd(10)}${cols.map(([c]) => c.padStart(8)).join('')}`);
  for (const [k, r] of [['everyone', s.everyone], ...Object.entries(s.kinds)]) console.log(`  ${k.padEnd(10)}${cols.map(([c, d]) => (d === '%' ? p(r[c]) : n(r[c], d)).padStart(8)).join('')}`);
  if (cfg.final) console.log(`  out for good after ${s.outAt.map((v) => Math.round(v / 60)).join(', ')} min (1 in 10, the middle one, 9 in 10); they watch ${s.watch.map((v) => n(v / 60)).join(', ')} min`);
  const o = s.stones;
  console.log(`  cobblestones ${o.thrown} in ${o.waves} waves: ${p(o.hit / o.thrown)} hit, ${p(o.shot / o.thrown)} shot in the air; ${o.downs} of ${o.all} downs by one (${p(o.downs / o.all)})`);
  console.log(`  bought ${JSON.stringify(s.buys)}; claims ${JSON.stringify(s.claims)}`);
  console.log(`  a page hears (messages a second, bytes a second): ${Object.entries(s.messages).slice(0, 8).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', ')}`);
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
  if (s.mates) printMates(s.mates);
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
