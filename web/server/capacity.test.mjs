import assert from 'node:assert/strict';
import test from 'node:test';
import { Capacity, CAPACITY, capacity } from './capacity.mjs';
import { Game } from './game.mjs';

// The capacity guard (server/capacity.mjs; Yoshi, 12 Dec 2026: "allow as many as the server can handle"): no fixed 32;
// a newcomer waits only when the server is near its limit (the event loop busy, or the ticks slow, over the last
// seconds), past the ceiling without the admin's number, or past the admin's number. Under the floor the load never
// refuses; those already in are never put out; the admin always gets in.

/** A Capacity with a made-up event loop: `busy` is its busy share each second. */
function made(opts = {}) {
  let busy = 0;
  const elu = (prev) => (prev ? { utilization: busy } : { idle: 0, active: 0, utilization: 0 });
  const c = new Capacity({ opts: { ...CAPACITY, ...opts }, elu, timer: false });
  return { c, set: (v) => (busy = v) };
}

test('idle: nobody waits until the ceiling; the ceiling holds without a number; the number holds instead when set', () => {
  const { c } = made();
  for (let i = 0; i < 5; i++) c.sample();
  assert.equal(c.refuses(0, 0), null);
  assert.equal(c.refuses(CAPACITY.ceiling - 1, 0), null);
  assert.equal(c.refuses(CAPACITY.ceiling, 0), 'number', 'the ceiling without a number');
  assert.equal(c.refuses(40, 40), 'number', "the admin's lower number");
  assert.equal(c.refuses(CAPACITY.ceiling + 50, 1000), null, "the admin's higher number, past the ceiling");
});

test('a busy loop over the window: newcomers wait past the floor; the load gone, they come in again', () => {
  const { c, set } = made();
  set(0.9);
  for (let i = 0; i < 5; i++) c.sample();
  assert.equal(c.busy(), true);
  assert.equal(c.refuses(CAPACITY.floor - 1, 0), null, 'under the floor the load never refuses');
  assert.equal(c.refuses(CAPACITY.floor, 0), 'busy');
  assert.equal(c.refuses(CAPACITY.floor, 1000), 'busy', "the load holds under the admin's number too");
  // One busy second among quiet ones is not enough (a start, a bake): the window's average.
  set(0.1);
  for (let i = 0; i < 4; i++) c.sample();
  set(0.95);
  c.sample();
  assert.equal(c.busy(), false, 'one busy second in five');
  set(0.1);
  for (let i = 0; i < 5; i++) c.sample();
  assert.equal(c.refuses(100, 0), null);
});

test('slow ticks over the window: newcomers wait', () => {
  const { c } = made();
  for (let s = 0; s < 5; s++) {
    for (let i = 0; i < 20; i++) c.tick(CAPACITY.tickBusyMs + 5);
    c.sample();
  }
  assert.deepEqual(c.load(), { loop: 0, tickMs: CAPACITY.tickBusyMs + 5 });
  assert.equal(c.refuses(50, 0), 'busy');
  for (let s = 0; s < 5; s++) {
    for (let i = 0; i < 20; i++) c.tick(3);
    c.sample();
  }
  assert.equal(c.refuses(50, 0), null);
});

test('the game: a busy server keeps newcomers out with "full", never those in, never the admin, never one coming back', () => {
  Date.now = (() => {
    let clock = 1_800_000_000_000;
    return () => (clock += 1);
  })();
  const meta = new Map();
  const store = { addStats: async () => {}, setMeta: async (k, v) => void meta.set(k, v), getMeta: async (k) => meta.get(k) ?? null };
  const sessions = new Map();
  const auth = { session: (req) => sessions.get(req.headers.cookie) ?? null, store, log: () => {}, addressOf: () => '127.0.0.1' };
  const game = new Game(auth, [], null);
  for (const t of game.timers) clearInterval(t);
  game.auth = { ...game.auth, ...auth };
  game.stampState = () => {};
  const closed = new Map();
  const told = new Map();
  const socket = (name) => {
    const got = [];
    told.set(name, got);
    return { name, readyState: 1, OPEN: 1, send: (d) => got.push(JSON.parse(d)), on() {}, close: (code) => closed.set(name, code), terminate() {} };
  };
  game.wss.handleUpgrade = (req, sock, head, done) => done(socket(req.headers.cookie));
  const knock = (name, role = 'guest') => {
    sessions.set(name, { username: name, role, key: `k-${name}` });
    game.upgrade({ url: '/ws?v=2', headers: { origin: 'http://local.test', host: 'local.test', cookie: name }, socket: {} }, { write() {}, destroy() {} }, Buffer.alloc(0));
    return { inside: game.players.has(name), full: (told.get(name) ?? []).find((m) => m.t === 'full'), code: closed.get(name) };
  };
  const busy = capacity.busy;
  try {
    capacity.busy = () => false;
    assert.equal(game.rules.maxPlayers, 0);
    for (let i = 0; i < 50; i++) assert.ok(knock(`p${i}`).inside, `p${i} comes in: no fixed 32`);
    capacity.busy = () => true; // the server near its limit
    const late = knock('late');
    assert.equal(late.inside, false);
    assert.equal(late.code, 4003);
    assert.equal(late.full?.max, 50, 'told how many are in');
    assert.equal(late.full?.busy, true, 'told it is the load, not a number (the page says the server is busy)');
    assert.equal(game.fullWhy(), 'busy', 'the join (server/auth.mjs, through fullWhy) says so too, before a session is made');
    assert.equal(game.full(), true);
    assert.equal(game.players.size, 50, 'nobody already in is put out');
    assert.ok(knock('p7').inside, 'one already in, connecting again, takes their own place');
    assert.ok(knock('boss', 'admin').inside, 'the admin always gets in');
    // A reload, a phone that slept, back from a room: the old connection closed first. Back within two minutes: in.
    game.left('p3', game.players.get('p3'));
    assert.equal(game.players.has('p3'), false);
    assert.ok(knock('p3').inside, 'one who left a moment ago is no newcomer: past the load');
    // The admin's number still holds for them.
    game.rules.maxPlayers = game.players.size - 1; // as the host page sets it (setRules); the admin counts here
    game.left('p4', game.players.get('p4'));
    assert.equal(knock('p4').inside, false, "the admin's number holds for one coming back too");
    game.rules.maxPlayers = 0;
    capacity.busy = () => false;
    assert.ok(knock('late').inside, 'the load gone: in');
  } finally {
    capacity.busy = busy;
  }
});

test('one who left comes back past the load for two minutes, never past the ceiling or the admin\'s number; memory bounded', () => {
  const { c, set } = made();
  set(0.9);
  for (let i = 0; i < 5; i++) c.sample();
  const t = 1_800_000_000_000;
  c.left('ann', t);
  assert.equal(c.refuses(100, 0, 'ann', t + 60_000), null, 'past the load');
  assert.equal(c.refuses(CAPACITY.ceiling, 0, 'ann', t + 60_000), 'number', 'never past the ceiling: a batch leaving and coming back adds no places');
  assert.equal(c.refuses(100, 100, 'ann', t + 60_000), 'number', "not past the admin's number");
  assert.equal(c.refuses(100, 0, 'bob', t + 60_000), 'busy', 'someone else is a newcomer');
  assert.equal(c.refuses(100, 0, 'ann', t + CAPACITY.backMs + 1), 'busy', 'after two minutes a newcomer again');
  // Never more than backMost names, the oldest forgotten first; the expired go as new ones come.
  const small = new Capacity({ opts: { ...CAPACITY, backMost: 3 }, elu: () => ({ utilization: 0 }), timer: false });
  for (const n of ['a', 'b', 'c', 'd']) small.left(n, t);
  assert.equal(small.back.size, 3);
  assert.equal(small.returning('a', t), false);
  assert.equal(small.returning('d', t), true);
  small.left('e', t + CAPACITY.backMs + 10);
  assert.deepEqual([...small.back.keys()], ['e'], 'the expired forgotten');
});

test('the join over HTTP: the load says the server is busy (serverBusy), a number reached says full', async () => {
  const previous = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_PASSWORD = (await import('node:crypto')).randomBytes(32).toString('base64url'); // a throwaway, as the auth tests do
  const { Auth } = await import('./auth.mjs?capacity');
  if (previous === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = previous;
  const store = {
    meta: new Map(), sessions: [], accounts: new Map(),
    async getMeta(k) { return this.meta.get(k); }, async setMeta(k, v) { this.meta.set(k, v); },
    async pruneLog() {}, async log() {}, async loadSessions() { return []; },
    async saveSession() {}, async deleteSession() {}, async deleteSessionsOf() {},
    async getAccount(n) { return this.accounts.get(n) ?? null; },
  };
  const auth = new Auth(store, false);
  auth.log = () => {};
  await auth.loadSessions();
  const req = { headers: {}, socket: { remoteAddress: '192.0.2.10' } };
  const busy = await auth.join(req, 'guest-busy', () => false, true, () => 'busy');
  assert.equal(busy.code, 'serverBusy');
  assert.equal(busy.status, 503);
  assert.equal((await auth.join(req, 'guest-full', () => false, true, () => 'number')).code, 'full');
  assert.equal((await auth.join(req, 'guest-in', () => false, true, () => null)).role, 'guest');
});
