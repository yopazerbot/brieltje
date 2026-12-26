import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { EVENING_KEY, EveningKeeper } from './hostKeep.mjs';

// The host's evening over a restart (server/hostKeep.mjs): the scoreboard, the teams, the programme and where it stands,
// the awards, the mutes and the door lock come back after a restart, however long after (no time-based forgetting: kept
// until the organiser deletes it); the host's reset ("New evening") writes the cleared evening at once.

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
  a.h.admitted.add('ann'); // the lock's own list
  a.h.muted.add('kim');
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
  assert.equal(b.h.shut({ username: 'ann', role: 'player' }), false, "on the lock's own list: back in through the locked doors");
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

test('no time-based forgetting: weeks later the copy is still there and taken back', async () => {
  const meta = new Map();
  let t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.h.award(['ann'], ['ann']);
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  for (let i = 0; i < 10; i++) {
    t += 24 * 3600_000; // days pass, with the keeper looking
    a.keeper.check();
  }
  await new Promise((r) => setImmediate(r));
  a.keeper.stop();
  assert.ok(JSON.parse(meta.get(EVENING_KEY)).evening.scores.ann, 'still in the store');
  t += 30 * 24 * 3600_000;
  const b = server(meta, () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.deepEqual(Object.keys(b.h.scores), ['ann'], 'taken back after a restart, however long after');
});

test("the host's reset clears the evening and writes the cleared one at once; nothing changed, nothing written", async () => {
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
  a.h.admitted.add('kim');
  a.h.muted.add('bob');
  a.h.locked = true;
  a.h.teamCount = 2;
  a.h.teams.ann = 0;
  a.h.teams.gone = 1; // played earlier, not here now
  a.h.programme = [a.h.entry({ kind: 'hide', place: 'house' })];
  a.h.chatOff = true;
  a.h.churchShut = true;
  a.h.history.push({ kind: 'teams', at: t, winners: ['ann'] });
  a.h.awards.push({ game: 'teams', n: 1, list: [] });
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.ok(JSON.parse(meta.get(EVENING_KEY)).evening.scores.ann);
  assert.deepEqual(a.h.act('admin', { op: 'reset' }), { ok: true });
  await new Promise((r) => setImmediate(r));
  const saved = JSON.parse(meta.get(EVENING_KEY)).evening;
  assert.deepEqual([Object.keys(saved.scores), saved.muted, saved.locked], [[], [], false], 'the cleared evening written at once, without waiting for the next look');
  const h = a.h;
  assert.deepEqual([Object.keys(h.scores), h.history, h.awards, h.hosted, [...h.admitted], [...h.muted], h.locked],
    [[], [], [], false, [], [], false], 'everything of the evening cleared');
  assert.deepEqual(Object.keys(h.teams), [], 'the teams too');
  assert.equal(h.teamCount, 0, 'and their number: no teams until the host or a team game sets them again');
  assert.equal(h.programme.length, 1, 'the programme');
  assert.equal(h.chatOff, true, 'and the chat switch');
  assert.equal(h.churchShut, true, 'and the hidden party in the church is still shut');
  // A restart now starts clean.
  const b = server(meta, () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.deepEqual(Object.keys(b.h.scores), []);
  assert.equal(b.h.locked, false);
});

test('joining alone stores no name; a game finished on an ordinary day puts its players on the scoreboard, kept and taken back', async () => {
  const meta = new Map();
  const t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  a.h.joined('newcomer', { role: 'guest' });
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.ok(!(meta.get(EVENING_KEY) ?? '').includes('newcomer'), 'a name that only joined is not in the store');
  a.h.award(['player'], ['player']);
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  assert.ok(JSON.parse(meta.get(EVENING_KEY)).evening.scores.player, 'the scoreboard is');
  const b = server(meta, () => t + 1000);
  await b.keeper.load();
  b.keeper.stop();
  assert.ok('player' in b.h.scores);
});

test('taken back, each list keeps at most its newest 5000 names (a bound against abuse only)', async () => {
  const many = Array.from({ length: 6000 }, (_, i) => `p${i}`);
  const scores = Object.fromEntries(many.map((n) => [n, { points: 1, wins: 0, played: 1 }]));
  const meta = new Map([[EVENING_KEY, JSON.stringify({ at: Date.now(), evening: { hosted: true, muted: many, scores } })]]);
  const a = server(meta, () => Date.now());
  await a.keeper.load();
  a.keeper.stop();
  assert.equal(a.h.muted.size, 5000);
  assert.ok(a.h.muted.has('p5999') && !a.h.muted.has('p999'), 'the newest, not the oldest');
  assert.ok('p5999' in a.h.scores && !('p0' in a.h.scores));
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
  a.keeper.writeMs = 200;
  a.keeper.store.setMeta = () => new Promise(() => {});
  a.h.scores.bob = { points: 1, wins: 0, played: 1 };
  const t0 = Date.now();
  assert.equal(await a.keeper.flush(50), 'late');
  assert.ok(Date.now() - t0 < 1000);
  // The write without an answer given up (writeMs): the next look writes it again.
  await new Promise((r) => setTimeout(r, 300));
  a.keeper.store.setMeta = async (k, v) => void meta.set(k, v);
  assert.equal(await a.keeper.flush(2000), 'written');
  assert.equal(JSON.parse(meta.get(EVENING_KEY)).evening.scores.bob.points, 1, 'written again');
  // Nothing changed: settled at once.
  assert.equal(await a.keeper.flush(2000), 'written');
});

test("the lock's own list comes back only with a locked door: an open door's old list is no key later", async () => {
  const meta = new Map([[EVENING_KEY, JSON.stringify({ at: Date.now(), evening: { locked: false, admitted: ['old'], evening: ['old'] } })]]);
  const a = server(meta, () => Date.now());
  await a.keeper.load();
  a.keeper.stop();
  assert.equal(a.h.admitted.size, 0);
  a.h.act('admin', { op: 'lock', on: true });
  assert.equal(a.h.shut({ username: 'old', role: 'guest', since: 1 }), true);
});

test("taken back more than 24 hours on, the guests come off the lock's list; accounts stay, the doors stay locked", async () => {
  const t = 1_800_000_000_000;
  const row = (at, extra = {}) => new Map([[EVENING_KEY, JSON.stringify({ at, evening: { locked: true, admitted: ['gia', 'acc'], lockGuests: ['gia'], ...extra } })]]);
  const fresh = server(row(t - 3600_000), () => t);
  await fresh.keeper.load();
  fresh.keeper.stop();
  assert.deepEqual([...fresh.h.admitted].sort(), ['acc', 'gia'], 'an hour old: as it was');
  assert.deepEqual([...fresh.h.lockGuests], ['gia']);
  const old = server(row(t - 25 * 3600_000), () => t);
  await old.keeper.load();
  old.keeper.stop();
  assert.equal(old.h.locked, true);
  assert.deepEqual([...old.h.admitted], ['acc'], 'the guest gone, the account kept');
  assert.equal(old.h.shut({ username: 'gia', role: 'guest', since: 1 }), true);
  // A row from before guests were marked: every name taken for a guest.
  const before = server(new Map([[EVENING_KEY, JSON.stringify({ at: t - 25 * 3600_000, evening: { locked: true, admitted: ['gia', 'acc'] } })]]), () => t);
  await before.keeper.load();
  before.keeper.stop();
  assert.equal(before.h.admitted.size, 0);
});

test("the host's last game's time comes back with the evening, so calm still ends 8 hours after it", async () => {
  const t = 1_800_000_000_000;
  const meta = new Map([[EVENING_KEY, JSON.stringify({ at: t, evening: { hosted: true, hostedAt: t - 1000 } })]]);
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  assert.equal(a.h.hostedAt, t - 1000);
  // A row from before it was kept: from when the row was written.
  const b = server(new Map([[EVENING_KEY, JSON.stringify({ at: t - 5000, evening: { hosted: true } })]]), () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(b.h.hostedAt, t - 5000);
});

test("the lock's times come back with it: a guest session from after the lock knocks after a restart too", async () => {
  const t = 1_800_000_000_000;
  const meta = new Map([[EVENING_KEY, JSON.stringify({ at: t, evening: { locked: true, admitted: ['gia'], lockGuests: ['gia'], lockAt: { gia: t - 1000 } } })]]);
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  assert.equal(a.h.shut({ username: 'gia', role: 'guest', since: t - 2000 }), false);
  assert.equal(a.h.shut({ username: 'gia', role: 'guest', since: t - 500 }), true);
  // A row from before the times were kept: when it was written.
  const b = server(new Map([[EVENING_KEY, JSON.stringify({ at: t, evening: { locked: true, admitted: ['gia'], lockGuests: ['gia'] } })]]), () => t);
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(b.h.lockAt.get('gia'), t);
});

test('an old row that still holds every visitor (`evening`) is written back once without it', async () => {
  const t = 1_800_000_000_000;
  const meta = new Map([[EVENING_KEY, JSON.stringify({ at: t - 1000, evening: { evening: ['visitor1', 'visitor2'], scores: { ann: { points: 2, wins: 0, played: 1 } } } })]]);
  let writes = 0;
  const a = server(meta, () => t);
  const set = a.keeper.store.setMeta;
  a.keeper.store.setMeta = (k, v) => (writes++, set(k, v));
  await a.keeper.load();
  a.keeper.stop();
  const row = meta.get(EVENING_KEY);
  assert.ok(!row.includes('visitor1'), 'the visitors are gone from the store');
  assert.ok(JSON.parse(row).evening.scores.ann, 'the scoreboard is kept');
  assert.equal(writes, 1, 'written once');
  // A clean row is not written again at start.
  const b = server(meta, () => t);
  let again = 0;
  const set2 = b.keeper.store.setMeta;
  b.keeper.store.setMeta = (k, v) => (again++, set2(k, v));
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(again, 0);
});

test('outside a hosted evening, team entries taken back after a restart go 30 s on for those who never come back', async () => {
  const meta = new Map();
  const t = 1_800_000_000_000;
  const a = server(meta, () => t);
  await a.keeper.load();
  a.keeper.stop();
  a.h.teamCount = 2;
  a.h.joined('gone', { role: 'guest' });
  assert.ok('gone' in a.h.teams, 'dealt to a team while teams are set');
  a.keeper.check();
  await new Promise((r) => setImmediate(r));
  const b = server(meta, () => t + 3_600_000);
  await b.keeper.load();
  b.keeper.stop();
  assert.equal(b.h.hosted, false);
  assert.ok('gone' in b.h.teams, 'taken back');
  b.h.forgetTeams(Date.now() + 60_000);
  assert.ok(!('gone' in b.h.teams), 'forgotten: they never came back');
});

test('a failed write is tried again at the next look; never two writes at once, the newest goes last', async () => {
  const meta = new Map();
  const a = server(meta, () => 1_800_000_000_000);
  await a.keeper.load();
  a.keeper.stop();
  // The store fails once: the next look writes the same evening again (before, it counted as written and was lost).
  let fail = true;
  a.keeper.store.setMeta = async (k, v) => {
    if (fail) throw new Error('the database is away');
    meta.set(k, v);
  };
  a.h.scores.ann = { points: 3, wins: 0, played: 1 };
  await a.keeper.check();
  assert.equal(meta.get(EVENING_KEY), undefined, 'not written');
  fail = false;
  await a.keeper.check();
  assert.equal(JSON.parse(meta.get(EVENING_KEY)).evening.scores.ann.points, 3, 'written at the next look');
  // A slow store: changes while a write is on its way wait for it, and only the newest follows.
  let open = 0;
  let most = 0;
  const releases = [];
  const values = [];
  a.keeper.store.setMeta = (k, v) => new Promise((done) => {
    most = Math.max(most, ++open);
    releases.push(() => (open--, values.push(v), meta.set(k, v), done()));
  });
  a.h.scores.ann.points = 4;
  const first = a.keeper.check();
  a.h.scores.ann.points = 5;
  a.keeper.check();
  a.h.scores.ann.points = 6;
  const last = a.keeper.check();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(releases.length, 1, 'one write on its way');
  releases[0]();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(releases.length, 2, 'then the next');
  releases[1]();
  await Promise.all([first, last]);
  assert.equal(most, 1, 'never two at once');
  assert.deepEqual(values.map((v) => JSON.parse(v).evening.scores.ann.points), [4, 6], 'the newest only, after the one on its way');
});
