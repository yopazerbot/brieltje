import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { EVENING_KEY, EveningKeeper, KEEP_MS } from './hostKeep.mjs';

// The host's evening over a restart (server/hostKeep.mjs): the scoreboard, the teams, the programme and where it stands,
// the awards, the mutes and the door lock come back after a restart within 8 hours; an older copy is not taken back (a
// new evening starts clean) and is emptied; the host's reset writes the cleared scoreboard at once.

function server(meta, clock) {
  const store = { addStats: async () => {}, setMeta: async (k, v) => void meta.set(k, v), getMeta: async (k) => meta.get(k) ?? null };
  const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  const keeper = new EveningKeeper(game.host, store, clock);
  game.host.keeper = keeper;
  return { game, h: game.host, keeper };
}

test('an evening comes back after a restart: scores, teams, programme, awards, mutes, the door lock', async () => {
  const meta = new Map();
  let t = 1_800_000_000_000;
  const clock = () => t;
  const a = server(meta, clock);
  await a.keeper.load();
  a.h.locked = true;
  a.h.muted.add('kim');
  a.h.evening.add('ann');
  a.h.teamCount = 2;
  a.h.teams.ann = 0;
  a.h.teams.bob = 1;
  a.h.award(['ann', 'bob'], ['ann']);
  a.h.history.push({ kind: 'teams', at: t, winners: ['ann'] });
  a.h.awards.push({ game: 'teams', n: 1, list: [{ id: 'mvp', name: 'ann', team: 'blue', color: '#4fa3e0', n: 3 }] });
  a.h.programme = [a.h.entry({ kind: 'teams', place: 'house', minutes: 5 }), a.h.entry({ kind: 'hide', place: 'house' })];
  a.h.nextIndex = 1;
  a.h.hosted = true;
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.ok(meta.get(EVENING_KEY), 'written');
  a.keeper.stop();
  // The restart, two hours on.
  t += 2 * 3600_000;
  const b = server(meta, clock);
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(b.h.locked, true);
  assert.deepEqual([...b.h.muted], ['kim']);
  assert.ok(b.h.evening.has('ann'), 'who played tonight comes back in through locked doors');
  assert.equal(b.h.teamCount, 2);
  assert.deepEqual({ ...b.h.teams }, { ann: 0, bob: 1 });
  assert.deepEqual({ ...b.h.scores.ann }, { points: 4, wins: 1, played: 1 });
  assert.deepEqual(b.h.teamPoints, [4, 1, 0, 0]);
  assert.equal(b.h.history.length, 1);
  assert.equal(b.h.awards[0].list[0].name, 'ann');
  assert.deepEqual(b.h.programme.map((e) => e.kind), ['teams', 'hide']);
  assert.equal(b.h.nextIndex, 1);
  assert.equal(b.h.hosted, true);
  assert.equal(b.h.frozen, null, 'nobody stands frozen after a restart');
  assert.equal(b.h.board().players[0].name, 'ann', 'the big screen shows it');
});

test('a copy older than 8 hours is not taken back, and is emptied', async () => {
  const meta = new Map();
  let t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.h.award(['ann'], ['ann']);
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  a.keeper.stop();
  t += KEEP_MS + 1;
  const b = server(meta, () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.deepEqual(Object.keys(b.h.scores), []);
  assert.equal(meta.get(EVENING_KEY), '', 'the names in it gone from the store');
});

test("the host's reset writes the cleared scoreboard at once; nothing changed, nothing written", async () => {
  const meta = new Map();
  const t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.equal(meta.has(EVENING_KEY), false, 'a fresh evening with nothing in it writes nothing');
  a.h.award(['ann'], ['ann']);
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.ok(JSON.parse(meta.get(EVENING_KEY)).evening.scores.ann);
  assert.deepEqual(a.h.act('admin', { op: 'reset' }), { ok: true });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(JSON.parse(meta.get(EVENING_KEY)).evening.scores, {}, 'at once, without waiting for the next look');
});

test('a damaged copy: a clean evening, and the server starts', async () => {
  const meta = new Map([[EVENING_KEY, '{not json']]);
  const a = server(meta, () => Date.now());
  await a.keeper.load();
  a.keeper.stop();
  assert.deepEqual(Object.keys(a.h.scores), []);
  const b = server(new Map([[EVENING_KEY, JSON.stringify({ at: Date.now(), evening: { teams: { x: 99 }, scores: { y: 'z' }, teamCount: 7, programme: [{ kind: 'nope' }] } })]]), () => Date.now());
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(b.h.teamCount, 0);
  assert.deepEqual(Object.keys(b.h.teams), []);
  assert.deepEqual(b.h.programme, []);
});
