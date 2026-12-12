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
    assert.equal(game.full(), true, 'the join (server/auth.mjs) says full too, before a session is made');
    assert.equal(game.players.size, 50, 'nobody already in is put out');
    assert.ok(knock('p7').inside, 'one already in, connecting again, takes their own place');
    assert.ok(knock('boss', 'admin').inside, 'the admin always gets in');
    capacity.busy = () => false;
    assert.ok(knock('late').inside, 'the load gone: in');
  } finally {
    capacity.busy = busy;
  }
});
