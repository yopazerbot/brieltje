import assert from 'node:assert/strict';
import test from 'node:test';
import { resetFaults } from './guard.mjs';
import { Game } from './game.mjs';

// A join that fails half-way (game.mjs join: the player was in the list before their close was wired, and an error in
// between left them there for good: a figure on every page, a place taken, their name "playing" until a restart). Their
// close is wired as soon as they are in; a failure is logged, the player taken out again, the connection ended.

function setup() {
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null };
  const sessions = new Map();
  const auth = { session: (req) => sessions.get(req.headers.cookie) ?? null, store, log: () => {}, addressOf: () => '127.0.0.1', sessions };
  const game = new Game(auth, [], null);
  for (const t of game.timers) clearInterval(t);
  const told = new Map();
  const ends = new Map();
  const socket = (name) => {
    const got = [];
    told.set(name, got);
    const on = new Map();
    return {
      readyState: 1, OPEN: 1, bufferedAmount: 0, send: (d) => got.push(JSON.parse(d)), close() {},
      terminate() {
        ends.set(name, true);
        for (const fn of on.get('close') ?? []) fn(1006);
      },
      on: (ev, fn) => on.set(ev, [...(on.get(ev) ?? []), fn]), // every listener (linkQuality's too)
    };
  };
  game.wss.handleUpgrade = (req, sock, head, done) => done(socket(req.headers.cookie));
  const join = (name) => {
    sessions.set(name, { username: name, role: 'guest', key: `k-${name}` });
    game.upgrade({ url: '/ws?v=2', headers: { origin: 'http://local.test', host: 'local.test', cookie: name }, socket: {} }, { write() {}, destroy() {} }, Buffer.alloc(0));
  };
  return { game, join, told, ends };
}

test('a join that throws after the player is in: taken out again, the others told, the connection ended, the server on', () => {
  resetFaults();
  const s = setup();
  s.join('ann');
  const real = s.game.modes.join.bind(s.game.modes);
  s.game.modes.join = (name) => {
    if (name === 'bob') throw new Error('a game could not take them');
    return real(name);
  };
  const was = console.error;
  const lines = [];
  console.error = (l) => lines.push(l);
  try {
    assert.doesNotThrow(() => s.join('bob'));
  } finally {
    console.error = was;
  }
  assert.ok(!s.game.players.has('bob'), 'no ghost left in the list');
  assert.ok(s.ends.get('bob'), 'their connection ended (the page connects again)');
  assert.ok(s.told.get('ann').some((m) => m.t === 'leave' && m.name === 'bob'), 'the others take the figure away');
  const line = lines.map((l) => JSON.parse(l)).find((l) => l.event === 'fault');
  assert.equal(line?.what, 'join');
  assert.equal(line?.username, 'bob');
  // They can come again at once, and this time they stay.
  s.game.modes.join = real;
  s.join('bob');
  assert.ok(s.game.players.has('bob'));
  assert.ok(s.game.players.has('ann'), 'the first player was never touched');
});

test('a close before the rest of the join ran still takes the player out (their leave is wired as soon as they are in)', () => {
  const s = setup();
  s.join('ann');
  const p = s.game.players.get('ann');
  p.ws.terminate();
  assert.ok(!s.game.players.has('ann'));
});
