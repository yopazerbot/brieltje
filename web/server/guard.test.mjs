import assert from 'node:assert/strict';
import test from 'node:test';
import { EXIT_AFTER_S, fault, GAP_MS, guard, resetFaults, safely, setWedged, STUCK_MS, wedged } from './guard.mjs';
import { SLOW_CLOSE } from './backpressure.mjs';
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
  const socks = new Map();
  const socket = (name) => {
    const got = [];
    told.set(name, got);
    const ws = {
      readyState: 1, OPEN: 1, bufferedAmount: 0, send: (d) => got.push(JSON.parse(d)), close(c) { ws.closed = c; }, terminate() { ws.ended = true; },
      on: (ev, fn) => ev === 'close' && closers.set(name, [...(closers.get(name) ?? []), fn]), // every listener (linkQuality's too)
    };
    socks.set(name, ws);
    return ws;
  };
  game.wss.handleUpgrade = (req, sock, head, done) => done(socket(req.headers.cookie));
  const join = (name) => {
    sessions.set(name, { username: name, role: 'guest', key: `k-${name}` });
    game.upgrade({ url: '/ws?v=2', headers: { origin: 'http://local.test', host: 'local.test', cookie: name }, socket: {} }, { write() {}, destroy() {} }, Buffer.alloc(0));
  };
  return { game, join, told, socks, close: (name) => closers.get(name).forEach((fn) => fn()) };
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

/** `fn` with Date.now() at `t()` (the game's tick reads the clock itself). */
function at(t, fn) {
  const was = Date.now;
  Date.now = t;
  try {
    return fn();
  } finally {
    Date.now = was;
  }
}

test('a place that keeps failing gets its way out once after ten seconds; a success in between starts the clock again', () => {
  resetFaults();
  let outs = 0;
  const boom = () => {
    throw new Error('again');
  };
  quiet(() => {
    for (let t = 0; t < STUCK_MS; t += 50) safely('loop', boom, () => outs++, t);
    assert.equal(outs, 0, 'not before ten seconds');
    safely('loop', boom, () => outs++, STUCK_MS);
    assert.equal(outs, 1, 'out at ten seconds');
    safely('loop', boom, () => outs++, STUCK_MS + 50);
    assert.equal(outs, 1, 'once, then a new run starts');
    // Failing, then one success, then failing again: never ten seconds in a row.
    for (let t = 20_000; t < 35_000; t += 50) safely('loop2', t === 28_000 ? () => 1 : boom, () => outs++, t);
    assert.equal(outs, 1, 'a success in between: the clock started again');
  });
});

test('a new round that keeps failing: after ten seconds the break ends anyway and the dead come back', () => {
  resetFaults();
  const s = setup();
  s.join('ann');
  s.join('bob');
  const t0 = 1_900_000_000_000;
  const ann = s.game.players.get('ann');
  ann.alive = false;
  ann.respawnAt = 0;
  s.game.roundOver = { winner: 'bob', until: t0 };
  s.game.freshRound = () => {
    throw new Error('no new round');
  };
  const lines = quiet(() => {
    for (let t = t0; t < t0 + STUCK_MS; t += 50) at(() => t, () => s.game.tick());
    assert.ok(s.game.roundOver, 'still in the break before ten seconds');
    assert.equal(ann.alive, false);
    at(() => t0 + STUCK_MS, () => s.game.tick());
    at(() => t0 + STUCK_MS + 50, () => s.game.tick());
  });
  assert.equal(s.game.roundOver, null, 'the break is over');
  assert.equal(ann.alive, true, 'ann is back in the game');
  assert.ok(lines.some((l) => JSON.parse(l).event === 'stuck'), 'said in the log');
});

test("one page's tick that throws: the others still get theirs, and after ten seconds that page is closed to start fresh", () => {
  resetFaults();
  const s = setup();
  s.join('ann');
  s.join('bob');
  const t0 = 1_900_000_000_000;
  const ann = s.socks.get('ann');
  ann.send = () => {
    throw new Error('this page broke');
  };
  quiet(() => {
    for (let t = t0; t < t0 + STUCK_MS; t += 50) {
      s.told.get('bob').length = 0;
      at(() => t, () => s.game.tick());
      assert.ok(s.told.get('bob').some((m) => m.t === 's'), 'bob still gets every tick');
    }
    assert.equal(ann.closed, undefined, 'not closed before ten seconds');
    at(() => t0 + STUCK_MS, () => s.game.tick());
  });
  assert.equal(ann.closed, SLOW_CLOSE, 'closed: the page connects again at once');
  assert.ok(ann.ended);
  // A page that recovers by itself is never closed, and its next tick is a full one.
  resetFaults();
  const b = setup();
  b.join('ann');
  b.join('bob');
  const sock = b.socks.get('ann');
  const ok = sock.send;
  sock.send = () => {
    throw new Error('once');
  };
  quiet(() => at(() => t0, () => b.game.tick()));
  sock.send = ok;
  b.told.get('ann').length = 0;
  at(() => t0 + 50, () => b.game.tick());
  const tick = b.told.get('ann').find((m) => m.t === 's');
  assert.ok(tick && tick.p.some((e) => e[0] === 'bob'), 'the next tick has everyone');
  assert.equal(b.game.players.get('ann').snapFail, 0);
});

test('the tick that every page shares keeps failing: after ten seconds the process is told to stop (wedged)', () => {
  resetFaults();
  const s = setup();
  s.join('ann');
  const t0 = 1_900_000_000_000;
  const stops = [];
  setWedged((what) => stops.push(what));
  s.game.gate.insideOf = () => {
    throw new Error('the shared part broke');
  };
  const uptime = process.uptime;
  process.uptime = () => EXIT_AFTER_S + 1; // up for a while: the exit is allowed
  try {
    quiet(() => {
      for (let t = t0; t < t0 + STUCK_MS; t += 50) at(() => t, () => s.game.tick());
      assert.equal(stops.length, 0);
      at(() => t0 + STUCK_MS, () => s.game.tick());
    });
  } finally {
    setWedged(null);
    process.uptime = uptime;
  }
  assert.deepEqual(stops, ['tick.snapshot']);
});

test('stuck within five minutes of a start: no exit (no restart loop), only said in the log', () => {
  const stops = [];
  setWedged((what) => stops.push(what));
  try {
    const lines = quiet(() => {
      assert.equal(wedged('tick.snapshot', 20), false);
      assert.equal(wedged('tick.snapshot', EXIT_AFTER_S - 1), false);
    });
    assert.deepEqual(stops, [], 'stays up, frozen, as before the way out');
    assert.equal(JSON.parse(lines[0]).exit, false);
    quiet(() => assert.equal(wedged('tick.snapshot', EXIT_AFTER_S), true));
    assert.deepEqual(stops, ['tick.snapshot']);
  } finally {
    setWedged(null);
  }
  // Without a way out set (the tests, a tool): never an exit.
  quiet(() => assert.equal(wedged('tick.snapshot', EXIT_AFTER_S * 10), false));
});

test("one game's run is its own: a healthy room's success never wipes a broken room's run of the same name", () => {
  resetFaults();
  const broken = {};
  const healthy = {};
  let outs = 0;
  const boom = () => {
    throw new Error('this room broke');
  };
  quiet(() => {
    for (let t = 0; t <= STUCK_MS; t += 50) {
      safely('tick.snapshot', boom, () => outs++, t, broken);
      safely('tick.snapshot', () => 1, () => outs++, t, healthy);
    }
  });
  assert.equal(outs, 1, 'the broken room got its way out');
});

test('single faults far apart are never a run: a gap of more than GAP_MS without a call starts it again', () => {
  resetFaults();
  let outs = 0;
  const boom = () => {
    throw new Error('now and then');
  };
  quiet(() => {
    // One fault, then an hour with no call (a game with nobody in it), then another: not stuck.
    safely('tick.snapshot', boom, () => outs++, 0);
    safely('tick.snapshot', boom, () => outs++, 3600_000);
    // Faults every 3 s for a minute: each gap longer than GAP_MS.
    for (let t = 4000_000; t < 4060_000; t += GAP_MS + 1000) safely('tick.snapshot', boom, () => outs++, t);
  });
  assert.equal(outs, 0);
});

test("a page's tick that fails once, then again much later, is not closed", () => {
  resetFaults();
  const s = setup();
  s.join('ann');
  s.join('bob');
  const t0 = 1_900_000_000_000;
  const ann = s.socks.get('ann');
  const ok = ann.send;
  const bad = () => {
    throw new Error('now and then');
  };
  quiet(() => {
    ann.send = bad;
    at(() => t0, () => s.game.tick());
    ann.send = ok;
    // Nobody ticks for a while (the room emptied and filled again), then it fails once more, after more than STUCK_MS.
    s.game.players.get('ann').snapFail = t0; // as left by a failure whose run had no success after it
    ann.send = bad;
    at(() => t0 + STUCK_MS + 5000, () => s.game.tick());
  });
  assert.equal(ann.closed, undefined, 'a gap is no run');
});
