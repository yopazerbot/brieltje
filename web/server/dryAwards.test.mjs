// Dry awards when a game ends (server/dryAwards.mjs, a tick of the evening's part for sixteen and older): what they are
// counted from, which ones are shown, where they show, and that nothing of it exists without the tick.
// Run: node --test server/dryAwards.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Game } from './game.mjs';
import { Rooms } from './rooms.mjs';
import { RESULTS_MS } from './awards.mjs';
import { DRY, DRY_MOST, DryCounts, dryAwards } from './dryAwards.mjs';

const TEAM = Object.keys(DRY).filter((id) => DRY[id].usual.teams);
const HORDE = Object.keys(DRY).filter((id) => DRY[id].usual.zombies);
/** Counts of one player with `c` on them. */
const row = (c) => Object.assign(new DryCounts().row('x'), c);
const ids = (list) => list.map((a) => `${a.id}:${a.name}`);

test('which ones: what stands out most over what is usual, one a player, none under its least number', () => {
  const rows = [
    ['ann', row({ stay: 200_000, far: 100, got: 3 })],
    ['bob', row({ stay: 90_000, far: 900, got: 50 })],
    ['cid', row({ got: 30, shots: 100 })],
    ['dee', row({})],
  ];
  const list = dryAwards('teams', rows);
  assert.deepEqual(list.slice(0, 2), [{ id: 'camper', name: 'ann', n: 200 }, { id: 'magnet', name: 'bob', n: 50 }], 'over twice the usual, then not half as much over it');
  assert.equal(new Set(list.map((a) => a.name)).size, list.length, 'one a player');
  assert.equal(new Set(list.map((a) => a.id)).size, list.length, 'each once');
  assert.ok(!list.some((a) => a.name === 'dee'), 'nothing that stands out: no award, and no word about it');
  assert.ok(!list.some((a) => a.id === 'ammo'), 'a hundred shots is nothing special');
  assert.deepEqual(dryAwards('teams', [['dee', row({})]]), []);
  assert.deepEqual(dryAwards('teams', []), []);
});

test('at most so many, only for people still here, not for who has one already; the evening goes through them all', () => {
  const rows = Array.from({ length: 12 }, (_, i) => [`p${i}`, row({ stay: (100 + i) * 1000, far: 2000 + i * 50, got: 60 + i, shots: 900 + i, downs: 30 + i, by: new Map([['q', 9 + i]]) })]);
  const all = dryAwards('teams', rows);
  assert.equal(all.length, DRY_MOST);
  assert.equal(dryAwards('teams', rows, { most: 3 }).length, 3);
  const here = new Set(['p1', 'p2']);
  assert.ok(dryAwards('teams', rows, { here }).every((a) => here.has(a.name)));
  assert.ok(!dryAwards('teams', rows, { taken: ['p11'] }).some((a) => a.name === 'p11'));
  const before = new Map();
  const evening = [1, 2, 3].map(() => dryAwards('teams', rows, { before }).map((a) => a.id));
  assert.ok(evening[1].filter((id) => evening[0].includes(id)).length < DRY_MOST, 'other ones than a game ago');
  assert.equal(new Set(evening.flat()).size, 6, 'three games: every one that somebody can have here');
  assert.equal([...before.values()].reduce((a, b) => a + b, 0), 3 * DRY_MOST);
});

test('a personal project names who did it; the shortest visit is for the smallest number', () => {
  const [a] = dryAwards('teams', [['ann', row({ by: new Map([['bob', 2], ['cid', 9]]) })]]);
  assert.deepEqual(a, { id: 'project', name: 'ann', n: 9, by: 'cid' });
  const [b] = dryAwards('teams', [['ann', row({ brief: 3000 })], ['bob', row({ brief: 1200 })], ['cid', row({ brief: 60_000 })]]);
  assert.deepEqual(b, { id: 'brief', name: 'bob', n: 1 });
});

test('where people stood: long on one spot, metres on foot, never a seat or a jump; down ends it', () => {
  const c = new DryCounts();
  const p = { key: 'k', alive: true, state: { x: 0, z: 0 } };
  const players = new Map([['ann', p]]);
  let now = 1_000_000;
  const go = (s, f) => {
    for (let i = 0; i < s * 20; i++) {
      now += 50;
      f?.(i / 20);
      c.tick(players, now);
    }
  };
  go(40, (t) => (p.state.x = Math.sin(t))); // round about one spot
  assert.ok(c.row('ann').stay >= 38_000 && c.row('ann').stay <= 40_000);
  const near = c.row('ann').far;
  const x0 = p.state.x;
  go(20, (t) => (p.state.x = x0 + t * 4)); // a walk of 80 m
  assert.ok(Math.abs(c.row('ann').far - near - 80) < 6, `${c.row('ann').far - near} m`);
  assert.ok(c.row('ann').stay <= 41_500, 'a walk ends the stay');
  const walked = c.row('ann').far;
  p.state.x += 400; // put somewhere else, or in a car
  go(1);
  go(5, () => (p.state.x += 1)); // 20 m/s
  assert.ok(c.row('ann').far - walked < 5, 'not on foot');
  p.alive = false;
  go(3);
  assert.equal(c.row('ann').downs, 1);
  p.alive = true;
  p.drop = { from: now };
  go(8); // under the parachute
  p.drop = null;
  go(4);
  p.alive = false;
  go(2);
  assert.equal(c.row('ann').downs, 2);
  assert.ok(Math.abs(c.row('ann').brief - 4000) <= 100, `up for ${c.row('ann').brief} ms, the parachute not counted`);
  // Another session under the name starts at nought.
  players.set('ann', { key: 'other', alive: true, state: { x: 0, z: 0 } });
  go(1);
  assert.equal(c.row('ann').downs, 0);
});

function setup({ rooms = false } = {}) {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null, addCar: async () => 1, deleteCar: async () => {}, saveZombieRun: async () => true };
  const auth = { session: () => null, store, log: () => {}, addressOf: () => '192.0.2.1' };
  const quiet = (g) => {
    for (const x of g.timers) clearInterval(x);
    g.zombieRun = () => {};
    return g;
  };
  const game = quiet(new Game(auth, [], null));
  const hub = rooms ? new Rooms(game, (room) => quiet(new Game(auth, undefined, room))) : null;
  if (hub) clearInterval(hub.duel.timer);
  const pages = new Map();
  const join = (g, name) => {
    const on = {};
    const ws = { name, got: [], readyState: 1, OPEN: 1, send: (d) => ws.got.push(JSON.parse(d)), on: (e, f) => (on[e] = f), close: () => (ws.readyState = 3) };
    g.join(ws, { username: name, role: 'player', key: `k-${name}` }, { headers: {}, socket: {} });
    pages.set(name, { ws, say: (m) => on.message?.(Buffer.from(JSON.stringify(m))), leave: () => on.close?.() });
    const p = g.players.get(name);
    p.state.armed = true;
    p.protectedUntil = 0;
    return p;
  };
  return { game, hub, join, pages, now: () => clock, at: (ms) => (clock += ms), p: (n) => game.players.get(n) };
}

test('a team game: the game\'s own first award stays, the dry ones behind it; every page and tonight\'s board have them', () => {
  const s = setup();
  for (const n of ['ann', 'bob', 'cid', 'dee', 'eve', 'fay']) s.join(s.game, n);
  s.game.modes.start('teams', 'admin', undefined, { part2: Object.freeze({ awards: true }), goal: 30 });
  const teams = s.game.modes.state.teams;
  const us = Object.keys(teams).filter((n) => teams[n] === teams.ann);
  const them = Object.keys(teams).filter((n) => teams[n] !== teams.ann);
  const ready = (n) => Object.assign(s.p(n), { protectedUntil: 0, drop: null }) && Object.assign(s.p(n).state, { armed: true, chute: false, open: false });
  // Somebody is their opponent's personal project: seven times.
  for (let i = 0; i < 7; i++) {
    ready(us[0]);
    ready(them[0]);
    for (let k = 0; k < 40; k++) s.game.modes.tick(s.at(500), 500);
    s.game.damage(us[0], s.p(us[0]), them[0], s.p(them[0]), 200, false, 'rifle', s.now()); // 100 no longer downs them from the fourth on: the help for beginners (server/beginnerHelp.mjs)
    s.game.modes.tick(s.at(50), 50);
    assert.equal(s.p(them[0]).alive, false);
    s.game.respawn(them[0], s.p(them[0]), s.now());
  }
  assert.equal(s.game.modes.view().results, undefined, 'nothing before the end');
  assert.equal('awards' in s.game.modes.view(), false, 'no page is told that they are counted');
  s.at(20 * 60_000);
  s.game.modes.tick(s.now(), 50);
  const v = s.game.modes.view();
  assert.equal(v.phase, 'done');
  assert.equal(v.results.awards[0].id, 'tagger', 'the game\'s own first');
  assert.equal(v.results.awards[0].name, us[0]);
  const project = v.results.awards.find((a) => a.id === 'project');
  assert.equal(project?.name, them[0]);
  assert.equal(project.by, us[0]);
  assert.equal(project.n, 7);
  assert.match(project.color, /^#[0-9a-f]{6}$/i);
  assert.ok(v.results.awards.length <= 4);
  assert.ok(v.results.awards.slice(1).every((a) => TEAM.includes(a.id)));
  assert.ok(v.results.lines.length >= 6, 'everybody\'s own line as always');
  const [kept] = s.game.host.board().awards;
  assert.equal(kept.game, 'teams');
  assert.deepEqual(kept.list.find((a) => a.id === 'project').by, us[0]);
  s.game.host.act('admin', { op: 'reset' });
  assert.deepEqual(s.game.host.board().awards, [], 'gone with the evening');
});

test('without the tick: nothing counted, the awards as they always were', () => {
  for (const part2 of [null, {}, { awards: 1 }, Object.freeze({ blood: true })]) {
    const s = setup();
    for (const n of ['ann', 'bob']) s.join(s.game, n);
    s.game.modes.start('teams', 'admin', undefined, { part2 });
    if (part2?.awards !== 1) assert.equal(s.game.modes.dry, null);
    for (let i = 0; i < 200; i++) s.game.modes.tick(s.at(500), 500);
    s.at(20 * 60_000);
    s.game.modes.tick(s.now(), 50);
    if (part2?.awards !== 1) assert.deepEqual(s.game.modes.view().results.awards.filter((a) => a.id in DRY), []);
  }
});

test('shots count only as the server takes them: held to the gun\'s rate, and nothing a page says makes an award', () => {
  const s = setup();
  for (const n of ['ann', 'bob']) s.join(s.game, n);
  s.game.modes.start('teams', 'admin', undefined, { part2: Object.freeze({ awards: true }) });
  Object.assign(s.p('ann'), { protectedUntil: 0, drop: null });
  Object.assign(s.p('ann').state, { armed: true, chute: false, open: false });
  const { x, y, z } = s.p('ann').state;
  for (let i = 0; i < 20; i++) s.pages.get('ann').say({ t: 'shot', w: 'pistol', x, y: y + 1.5, z }); // twenty at once
  assert.equal(s.game.modes.state.dry.rows.get('ann')?.shots, 1);
  s.pages.get('ann').say({ t: 'award', id: 'camper', n: 999 });
  s.pages.get('ann').say({ t: 'mode', awards: true, results: { awards: [{ id: 'camper', name: 'bob', n: 999 }] } });
  assert.equal(s.game.modes.view().results, undefined);
});

test('after Zombies: only the dry ones, 20 s to read them; without the tick or with nothing to tell the end as it was', () => {
  const s = setup();
  for (const n of ['ann', 'bob']) s.join(s.game, n);
  const end = (part2, f) => {
    s.game.modes.start('zombies', 'admin', 'house', { part2 });
    f?.(s.game.modes.state.z);
    s.game.modes.finish('over', 'zOver', { n: 3 });
    const v = s.game.modes.view();
    const ms = s.game.modes.state.until - s.now();
    s.at(60_000);
    s.game.modes.tick(s.now(), 50);
    assert.equal(s.game.modes.state.kind, 'free');
    return { v, ms };
  };
  const hungry = (z) => {
    z.downs.ann = 6;
    z.helps.bob = 5;
  };
  const a = end(Object.freeze({ awards: true }), hungry);
  assert.deepEqual(ids(a.v.results.awards), ['snack:ann', 'helpdesk:bob']);
  assert.equal(a.ms, RESULTS_MS);
  const b = end(Object.freeze({ awards: true }));
  assert.equal(b.v.results, undefined, 'nothing to tell');
  assert.equal(b.ms, 15_000);
  const c = end(null, hungry);
  assert.equal(c.v.results, undefined);
  assert.equal(c.ms, 15_000);
  assert.deepEqual(s.game.host.board().awards.map((g) => g.game), ['zombies']);
});

test('Zombies in rooms: all rooms together, over every time a room began again; on the hall screen and tonight\'s board', () => {
  const s = setup({ rooms: true });
  const names = ['ann', 'bob', 'cid', 'dee', 'eve', 'fay', 'gus', 'hal'];
  for (const n of names) s.join(s.game, n);
  assert.deepEqual(s.hub.duel.start({ kind: 'rooms', minutes: 10, rooms: 2, look: 'real' }, 'admin', s.now(), Object.freeze({ awards: true })), { ok: true });
  for (const n of names) {
    s.pages.get(n).leave();
    s.join(s.hub.duel.route({ username: n, role: 'player', key: `k-${n}` }), n);
  }
  const { sides, order } = s.hub.duel.state;
  const [one, two] = order.map((t) => sides[t]);
  const [a] = one.game.players.keys();
  const [b] = two.game.players.keys();
  one.z.downs[a] = 4;
  s.hub.duel.run(one, s.now()); // caught: it begins again
  one.z.downs[a] = 3;
  two.z.helps[b] = 6;
  assert.equal(s.hub.duel.view().awards, undefined);
  s.hub.duel.end('draw', s.now());
  const v = s.hub.duel.view();
  assert.deepEqual(v.awards.map((x) => [x.id, x.name, x.n]), [['snack', a, 7], ['helpdesk', b, 6]]);
  assert.equal(v.awards[0].team, one.team);
  assert.equal(v.ms, RESULTS_MS);
  assert.equal(s.game.host.board().awards.at(-1).game, 'rooms');
  s.hub.duel.close();
  // The next one without the tick: none, and the result as long as it was.
  for (const n of names) s.pages.get(n).leave(), s.join(s.game, n);
  assert.deepEqual(s.hub.duel.start({ kind: 'rooms', minutes: 10, rooms: 2, look: 'real' }, 'admin', s.now(), null), { ok: true });
  s.hub.duel.end('draw', s.now());
  assert.equal(s.hub.duel.view().awards, undefined);
  assert.equal(s.hub.duel.view().ms, 10_000);
});

test('every award has its words in Dutch and in English, on the hall screen and on the players\' pages', () => {
  const hall = readFileSync(new URL('../public/admin/hall.js', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../src/i18n.ts', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../src/ui/results.ts', import.meta.url), 'utf8');
  const times = (text, what) => text.split(what).length - 1;
  for (const id of Object.keys(DRY)) assert.equal(times(hall, `\n      ${id}: ['`), 2, `${id} on the hall screen`);
  for (const id of TEAM) {
    assert.ok(panel.includes(`'${id}'`), `${id} on the page`);
    for (const k of [`'award.${id}': '`, `'award.n.${id}.one': '`, `'award.n.${id}.other': '`]) assert.equal(times(page, k), 2, k);
  }
  assert.ok(HORDE.length >= 4);
  // A title has one line on its card of the hall screen (public/admin/hall.css): short.
  for (const [, title] of hall.matchAll(/^ {6}\w+: \['([^']+)', '/gm)) assert.ok(title.length <= 22, title);
});
