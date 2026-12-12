import assert from 'node:assert/strict';
import test from 'node:test';
import { fault, guard, resetFaults } from './guard.mjs';
import { monitor } from './monitor.mjs';
import { Game } from './game.mjs';

// The safety net (server/guard.mjs): an error in a timer or a socket's close is logged as one JSON line, at most once
// every ten seconds per place, counted on the host's server panel, and the server goes on. Before, one throw in the
// tick or in a player's leave ended the process for everyone.

/** console.error caught for `fn`: the lines it wrote. */
function quiet(fn) {
  const lines = [];
  const was = console.error;
  console.error = (l) => lines.push(l);
  try {
    fn();
  } finally {
    console.error = was;
  }
  return lines;
}

test('a fault is one JSON line with its place, message and stack; the same place again within ten seconds is only counted', () => {
  resetFaults();
  const before = monitor.totals.faults;
  const lines = quiet(() => {
    fault('here', new Error('boom'), {}, 1000);
    fault('here', new Error('boom'), {}, 2000);
    fault('here', new Error('boom'), {}, 3000);
    fault('there', new Error('other'), {}, 3000);
    fault('here', new Error('boom'), {}, 12_000);
  });
  assert.equal(lines.length, 3, 'the first, the other place, and the first again after ten seconds');
  const first = JSON.parse(lines[0]);
  assert.equal(first.event, 'fault');
  assert.equal(first.what, 'here');
  assert.equal(first.error, 'boom');
  assert.ok(Array.isArray(first.stack) && first.stack.length > 0, 'where it happened');
  assert.equal(JSON.parse(lines[2]).skipped, 2, 'how many were left out of the log meanwhile');
  assert.equal(monitor.totals.faults - before, 5, 'every one counted');
});

test('a guarded callback that throws returns nothing and throws nothing', () => {
  resetFaults();
  const f = guard('cb', () => {
    throw new Error('x');
  });
  const lines = quiet(() => assert.equal(f(), undefined));
  assert.equal(lines.length, 1);
  assert.equal(guard('ok', (a, b) => a + b)(2, 3), 5, 'one that works answers as before');
});

function setup() {
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null };
  const sessions = new Map();
  const auth = { session: (req) => sessions.get(req.headers.cookie) ?? null, store, log: () => {}, addressOf: () => '127.0.0.1', sessions };
  const game = new Game(auth, [], null);
  for (const t of game.timers) clearInterval(t);
  const told = new Map();
  const closers = new Map();
  const socket = (name) => {
    const got = [];
    told.set(name, got);
    return {
      readyState: 1, OPEN: 1, bufferedAmount: 0, send: (d) => got.push(JSON.parse(d)), close() {}, terminate() {},
      on: (ev, fn) => ev === 'close' && closers.set(name, [...(closers.get(name) ?? []), fn]), // every listener (linkQuality's too)
    };
  };
  game.wss.handleUpgrade = (req, sock, head, done) => done(socket(req.headers.cookie));
  const join = (name) => {
    sessions.set(name, { username: name, role: 'guest', key: `k-${name}` });
    game.upgrade({ url: '/ws?v=2', headers: { origin: 'http://local.test', host: 'local.test', cookie: name }, socket: {} }, { write() {}, destroy() {} }, Buffer.alloc(0));
  };
  return { game, join, told, close: (name) => closers.get(name).forEach((fn) => fn()) };
}

test("a game's tick that throws: logged, and the snapshot still goes out to everyone", () => {
  resetFaults();
  const s = setup();
  s.join('ann');
  s.join('bob');
  s.game.modes.tick = () => {
    throw new Error('a game broke');
  };
  s.told.get('ann').length = 0;
  const lines = quiet(() => {
    s.game.tick();
    s.game.tick();
  });
  assert.equal(lines.length, 1, 'once in the log');
  assert.equal(JSON.parse(lines[0]).what, 'tick.modes');
  assert.ok(s.told.get('ann').some((m) => m.t === 's'), 'the tick still reached the page');
});

test("a player's leave that throws: they are still out and everyone is told", () => {
  resetFaults();
  const s = setup();
  s.join('ann');
  s.join('bob');
  s.game.modes.leave = () => {
    throw new Error('leave broke');
  };
  const lines = quiet(() => s.close('ann'));
  assert.equal(lines.length, 1);
  assert.ok(!s.game.players.has('ann'), 'gone from the game');
  assert.ok(s.told.get('bob').some((m) => m.t === 'leave' && m.name === 'ann'), 'the others were told');
});
