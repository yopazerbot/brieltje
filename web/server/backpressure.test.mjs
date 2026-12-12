import assert from 'node:assert/strict';
import test from 'node:test';
import { DROP_BYTES, SLOW_BYTES, SLOW_CLOSE } from './backpressure.mjs';
import { monitor } from './monitor.mjs';
import { Game } from './game.mjs';

// A page on a slow link (Wi-Fi at the LAN night): with more than SLOW_BYTES waiting to go out to it, its ticks are
// skipped and its one-off messages still go; once it drained, its next tick carries everything; with more than DROP_BYTES
// waiting it is closed (the page connects again and gets a fresh welcome). A fake socket whose queue the test sets.

function setup() {
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null };
  const sessions = new Map();
  const auth = { session: (req) => sessions.get(req.headers.cookie) ?? null, store, log: () => {}, addressOf: () => '127.0.0.1', sessions };
  const game = new Game(auth, [], null);
  for (const t of game.timers) clearInterval(t);
  const socks = new Map();
  const socket = (name) => {
    const ws = {
      got: [], closed: null, ended: false, readyState: 1, OPEN: 1, bufferedAmount: 0,
      send: (d) => ws.got.push(JSON.parse(d)),
      close: (code) => (ws.closed = code),
      terminate: () => (ws.ended = true),
      on() {},
    };
    socks.set(name, ws);
    return ws;
  };
  game.wss.handleUpgrade = (req, sock, head, done) => done(socket(req.headers.cookie));
  const join = (name) => {
    sessions.set(name, { username: name, role: 'guest', key: `k-${name}` });
    game.upgrade({ url: '/ws?v=2', headers: { origin: 'http://local.test', host: 'local.test', cookie: name }, socket: {} }, { write() {}, destroy() {} }, Buffer.alloc(0));
  };
  return { game, join, socks };
}

const ticks = (ws) => ws.got.filter((m) => m.t === 's');

test('behind: ticks skipped, one-off messages still sent; drained: the next tick has every player again', () => {
  const s = setup();
  s.join('ann');
  s.join('bob');
  s.join('cas');
  s.game.tick(); // the first, full ticks
  s.game.tick();
  const ann = s.socks.get('ann');
  const skips = monitor.totals.slowSkips;
  ann.got.length = 0;
  ann.bufferedAmount = SLOW_BYTES + 1;
  // Meanwhile the others move, and something happens that every page must hear.
  s.game.players.get('bob').state.x += 3;
  s.game.players.get('bob').fresh = true;
  s.game.tick();
  s.game.broadcast({ t: 'chat', from: 'cas', color: '#fff', text: 'hi' });
  s.game.tick();
  assert.equal(ticks(ann).length, 0, 'no tick while behind');
  assert.ok(ann.got.some((m) => m.t === 'chat'), 'the chat line still went');
  assert.equal(monitor.totals.slowSkips - skips, 2, 'two skips counted');
  assert.ok(ticks(s.socks.get('bob')).length >= 2, 'the others went on as ever');
  // Drained: the next tick is a full one, with both others in it whether they moved or not.
  ann.bufferedAmount = 0;
  s.game.tick();
  const t = ticks(ann);
  assert.equal(t.length, 1);
  const names = t[0].p.map((e) => e[0]).sort();
  assert.deepEqual(names, ['bob', 'cas'], 'every other player, not only those who moved');
  // And after that, as before: only what changes or is due.
  ann.got.length = 0;
  s.game.tick();
  assert.ok(ticks(ann).length === 1 && (ticks(ann)[0].p ?? []).length < 2);
});

test('too far behind: closed with its code, counted, and the others go on', () => {
  const s = setup();
  s.join('ann');
  s.join('bob');
  s.game.tick();
  const ann = s.socks.get('ann');
  const closes = monitor.totals.slowCloses;
  ann.bufferedAmount = DROP_BYTES + 1;
  const was = console.error;
  const lines = [];
  console.error = (l) => lines.push(l);
  try {
    s.game.tick();
  } finally {
    console.error = was;
  }
  assert.equal(ann.closed, SLOW_CLOSE);
  assert.ok(ann.ended, 'the socket ends at once (the close frame would wait behind the queue)');
  assert.equal(monitor.totals.slowCloses - closes, 1);
  assert.equal(JSON.parse(lines[0]).event, 'slow_close');
  assert.ok(ticks(s.socks.get('bob')).length >= 2, 'the other page still gets its ticks');
});

test('a page under the limit is never skipped', () => {
  const s = setup();
  s.join('ann');
  s.join('bob');
  const ann = s.socks.get('ann');
  ann.bufferedAmount = SLOW_BYTES;
  s.game.tick();
  s.game.tick();
  assert.equal(ticks(ann).length, 2);
});
