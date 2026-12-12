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
  a.h.hosted = true;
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

test("the host's reset clears the evening and empties the saved copy at once; nothing changed, nothing written", async () => {
  const meta = new Map();
  const t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.equal(meta.has(EVENING_KEY), false, 'a fresh evening with nothing in it writes nothing');
  a.h.hosted = true;
  a.h.award(['ann'], ['ann']);
  a.h.evening.add('ann');
  a.h.admitted.add('kim');
  a.h.muted.add('bob');
  a.h.locked = true;
  a.h.teamCount = 2;
  a.h.teams.ann = 0;
  a.h.teams.gone = 1; // played earlier, not here now
  a.h.programme = [a.h.entry({ kind: 'hide', place: 'house' })];
  a.h.chatOff = true;
  a.h.history.push({ kind: 'teams', at: t, winners: ['ann'] });
  a.h.awards.push({ game: 'teams', n: 1, list: [] });
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.ok(JSON.parse(meta.get(EVENING_KEY)).evening.scores.ann);
  assert.deepEqual(a.h.act('admin', { op: 'reset' }), { ok: true });
  await new Promise((r) => setImmediate(r));
  assert.equal(meta.get(EVENING_KEY), '', 'the copy emptied at once, without waiting for the next look');
  const h = a.h;
  assert.deepEqual([Object.keys(h.scores), h.history, h.awards, h.hosted, [...h.evening], [...h.admitted], [...h.muted], h.locked],
    [[], [], [], false, [], [], [], false], 'everything of the evening cleared');
  assert.deepEqual(Object.keys(h.teams), [], 'the teams too: of everyone not here now');
  assert.equal(h.teamCount, 2, "the host's own settings stay: the number of teams");
  assert.equal(h.programme.length, 1, 'the programme');
  assert.equal(h.chatOff, true, 'and the chat switch');
  // A restart now starts clean.
  const b = server(meta, () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.deepEqual(Object.keys(b.h.scores), []);
  assert.equal(b.h.locked, false);
});

test('outside a hosted evening nothing is kept: a name joining writes nothing, and a restart starts clean', async () => {
  const meta = new Map();
  let t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  a.h.evening.add('newcomer');
  a.h.muted.add('kim');
  a.h.locked = true;
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.equal(meta.has(EVENING_KEY), false, 'nothing written on an ordinary day');
  // An old copy without `hosted` (or from before this rule) is not taken back, and is emptied.
  meta.set(EVENING_KEY, JSON.stringify({ at: t, evening: { locked: true, evening: ['ann'], scores: { ann: { points: 3, wins: 0, played: 1 } } } }));
  t += 1000;
  const b = server(meta, () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(b.h.locked, false);
  assert.deepEqual(Object.keys(b.h.scores), []);
  assert.equal(meta.get(EVENING_KEY), '');
});

test('taken back, each list keeps its newest 500 names', async () => {
  const many = Array.from({ length: 600 }, (_, i) => `p${i}`);
  const scores = Object.fromEntries(many.map((n) => [n, { points: 1, wins: 0, played: 1 }]));
  const meta = new Map([[EVENING_KEY, JSON.stringify({ at: Date.now(), evening: { hosted: true, evening: many, muted: many, scores } })]]);
  const a = server(meta, () => Date.now());
  await a.keeper.load();
  a.keeper.stop();
  assert.equal(a.h.evening.size, 500);
  assert.ok(a.h.evening.has('p599') && !a.h.evening.has('p99'), 'the newest, not the oldest');
  assert.ok(a.h.muted.has('p599'));
  assert.ok('p599' in a.h.scores && !('p0' in a.h.scores));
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

test("the stop waits for the evening's last write, and never longer than its limit", async () => {
  const meta = new Map();
  let t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  // A store that takes a round trip (the database): the stop's flush settles only once the row is written.
  let release;
  a.keeper.store.setMeta = (k, v) => new Promise((done) => (release = () => (meta.set(k, v), done())));
  a.h.hosted = true;
  a.h.scores.ann = { points: 7, wins: 1, played: 1 };
  const flushing = a.keeper.flush(2000);
  let settled = false;
  flushing.then(() => (settled = true));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(settled, false, 'still waiting for the store');
  release();
  assert.equal(await flushing, 'written');
  assert.equal(JSON.parse(meta.get(EVENING_KEY)).evening.scores.ann.points, 7, 'the last change is in the store');
  // A store that never answers: the stop goes on after the limit.
  a.keeper.store.setMeta = () => new Promise(() => {});
  a.h.scores.bob = { points: 1, wins: 0, played: 1 };
  const t0 = Date.now();
  assert.equal(await a.keeper.flush(50), 'late');
  assert.ok(Date.now() - t0 < 1000);
  // Nothing changed: settled at once.
  a.keeper.store.setMeta = async (k, v) => void meta.set(k, v);
  assert.equal(await a.keeper.flush(2000), 'written');
});

test("8 hours after the host's last game the hosted evening ends: the copy emptied, and later visitors' names never written", async () => {
  const meta = new Map();
  let t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  a.h.hosted = true;
  a.h.hostedAt = t; // the host started a game
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.ok(meta.get(EVENING_KEY), 'the hosted evening is kept');
  // Visitors keep coming all the while: each is a change, but none keeps the evening going.
  for (let i = 0; i < 16; i++) {
    t += 1800_000;
    a.h.evening.add(`visitor${i}`);
    a.keeper.check();
    await new Promise((r) => setImmediate(r));
  }
  assert.equal(a.h.hosted, false, 'over, in memory too');
  assert.equal(meta.get(EVENING_KEY), '', 'the copy emptied');
  a.h.evening.add('later');
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.equal(meta.get(EVENING_KEY), '', 'nothing written again until the host starts a game');
  // A copy whose last game is over 8 hours old is not taken back, even when written later.
  meta.set(EVENING_KEY, JSON.stringify({ at: t, evening: { hosted: true, hostedAt: t - KEEP_MS - 1, evening: ['ann'] } }));
  const b = server(meta, () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(b.h.hosted, false);
  assert.equal(meta.get(EVENING_KEY), '');
});
