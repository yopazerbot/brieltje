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

// Information disclosure across a private home's boundary: a page back from a skip must be told only about what it itself
// was sent before. Its "gone" list once came from the last shared tick (what everyone had), so a thing that appeared
// inside a code-locked home while the page was skipped was named to a page that never typed the code.
test('a resync after a skip names nothing from inside a private home to a page without its code', () => {
  const s = setup();
  s.join('ann'); // never typed the code
  s.join('bob'); // has it, and walks in
  const ann = () => s.game.players.get('ann');
  const bob = () => s.game.players.get('bob');
  s.game.tick(); // nothing inside any home: the shared lists
  s.game.tick();
  const sock = s.socks.get('ann');
  sock.bufferedAmount = SLOW_BYTES + 1; // behind
  // Meanwhile bob goes inside the home, and a car appears in it (one ann never had).
  s.game.cars.ghost = { ...s.game.cars.tesla, id: 'ghost' };
  const home = 'privatehome';
  const realHome = s.game.homeOf.bind(s.game);
  s.game.homeOf = (kind, t) => (kind === 'car' && t?.id === 'ghost' ? home : realHome(kind, t));
  s.game.gate.insideOf = (p) => (p === bob() ? home : null);
  const may = s.game.gate.may.bind(s.game.gate);
  s.game.gate.may = (p, h) => (h === home ? p !== ann() : may(p, h));
  s.game.tick(); // skipped for ann
  s.game.tick();
  sock.got.length = 0;
  sock.bufferedAmount = 0;
  s.game.tick(); // the full resync
  s.game.tick();
  const text = JSON.stringify(ticks(sock));
  assert.ok(ticks(sock).length >= 1, 'ann is served again');
  assert.ok(!text.includes('"ghost"'), `no key from inside the home: ${text.slice(0, 300)}`);
  assert.ok(!ticks(sock).some((t) => (t.p ?? []).some((e) => e[0] === 'bob')), "bob's state, inside, is not sent");
  delete s.game.cars.ghost;
});
