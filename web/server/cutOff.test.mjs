// A connection the server ended (replaced by a newer one, kicked, its session over, its room closed, moved to a room) is not
// listened to any more, and is cut off a second later when the other side doesn't answer the close (server/cutOff.mjs).
// Attack class: an ended session (or a kicked player) that keeps playing by not answering the close.
// Run: node --test server/cutOff.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { createServer } from 'node:http';
import { WebSocket } from 'ws';
import { cutOff, CUT_MS } from './cutOff.mjs';
import { Game } from './game.mjs';
import { Rooms } from './rooms.mjs';

/** A page that never answers a close: it stays in "closing" and goes on sending, until the server cuts the socket. */
class Stubborn extends EventEmitter {
  constructor() {
    super();
    Object.assign(this, { readyState: 1, OPEN: 1, closed: [], cut: 0, got: [], bufferedAmount: 0 });
  }
  send(d) {
    if (this.readyState === 1 && !d.startsWith('{"t":"snap')) this.got.push(JSON.parse(d));
  }
  ping() {}
  close(code) {
    if (this.readyState === 1) this.readyState = 2;
    this.closed.push(code);
  }
  terminate() {
    this.cut++;
    this.readyState = 3;
    this.emit('close');
  }
  says(m) {
    this.emit('message', JSON.stringify(m));
  }
}

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sessions = new Map();
  const auth = {
    sessions, log() {}, addressOf: () => '192.0.2.1', session: () => null, touchGame() {}, kick: async (n) => sessions.delete(`k-${n}`),
    store: { saveZombieRun: async () => true, addStats: async () => {}, setMeta: async () => {} },
  };
  const quiet = (g) => {
    for (const x of g.timers) clearInterval(x);
    return g;
  };
  // The sessions sweep, caught as the game sets it up, to run by hand.
  const every = [];
  const real = globalThis.setInterval;
  globalThis.setInterval = (fn, ms) => (every.push({ fn, ms }), real(() => {}, 1 << 30));
  let main;
  try {
    main = quiet(new Game(auth));
  } finally {
    globalThis.setInterval = real;
  }
  const sweep = () => every.filter((e) => e.ms === 1000).forEach((e) => e.fn());
  const rooms = new Rooms(main, (room) => quiet(new Game(auth, undefined, room)));
  clearInterval(rooms.duel.timer);
  const join = (game, name, role = 'player') => {
    const ws = new Stubborn();
    sessions.set(`k-${name}`, { username: name, role, expires: Infinity });
    game.join(ws, { username: name, role, key: `k-${name}` }, { headers: {}, socket: {}, url: '/ws?v=2' });
    return ws;
  };
  return { main, rooms, sessions, join, sweep, wait: (ms) => t.mock.timers.tick(ms) };
}
const heard = (ws, text) => ws.got.some((m) => m.t === 'chat' && m.text === text);

/** Whatever ended `ws`: what it still sends reaches nobody (`other` is asked), and it is cut off after CUT_MS. */
function deaf(s, ws, code, other) {
  assert.deepEqual(ws.closed, [code]);
  ws.says({ t: 'chat', text: 'still here' });
  assert.equal(heard(other, 'still here'), false, 'not listened to any more');
  s.wait(CUT_MS - 1);
  assert.equal(ws.cut, 0, 'it has a second to answer');
  s.wait(1);
  assert.equal(ws.cut, 1, 'then the socket is ended without it');
}

test('replaced by a newer connection of the same name: the old one is deaf and cut off, the new one plays', (t) => {
  const s = setup(t);
  const bob = s.join(s.main, 'bob');
  const old = s.join(s.main, 'ann');
  old.says({ t: 'chat', text: 'hello' });
  assert.ok(heard(bob, 'hello'), 'a chat line arrives while it plays');
  const now = s.join(s.main, 'ann');
  deaf(s, old, 4000, bob);
  assert.equal(s.main.players.get('ann').ws, now, 'its close takes nothing from the new one');
  now.says({ t: 'chat', text: 'me again' });
  assert.ok(heard(bob, 'me again'));
  s.main.close();
});

test('kicked: out at once for the others, whatever the page answers', async (t) => {
  const s = setup(t);
  const bob = s.join(s.main, 'bob');
  const ann = s.join(s.main, 'ann');
  await s.main.kick('ann', 'admin');
  deaf(s, ann, 4001, bob);
  assert.equal(s.main.players.has('ann'), false, 'and gone from the house with the socket');
  s.main.close();
});

test('a session that ended: closed once, not every second again; a watch view too', (t) => {
  const s = setup(t);
  const bob = s.join(s.main, 'bob');
  const ann = s.join(s.main, 'ann');
  const hall = new Stubborn();
  s.sessions.set('k-admin', { username: 'admin', role: 'admin', expires: Infinity });
  s.main.watcher(hall, { key: 'k-admin', role: 'admin' });
  s.sweep();
  assert.deepEqual([ann.closed, hall.closed], [[], []], 'sessions that last keep their connection');
  s.sessions.delete('k-ann');
  s.sessions.delete('k-admin');
  s.sweep();
  s.sweep();
  const [w] = s.main.watchers;
  const at = w.heard = -1;
  w.pingN = 5;
  hall.says({ t: 'pong', n: 5 });
  assert.equal(w.heard, at, 'a watch view\'s answers don\'t count any more either');
  deaf(s, ann, 4002, bob);
  assert.deepEqual([hall.closed, hall.cut], [[4002], 1]);
  assert.equal(s.main.watchers.size, 0);
  s.main.close();
});

test('a room closes, and somebody who comes in elsewhere: both by the same rule', (t) => {
  const s = setup(t);
  const bob = s.join(s.main, 'bob');
  const r = s.rooms.create({ username: 'eva', role: 'player' }, 'church');
  const room = s.rooms.rooms.get(r.room.id).game;
  const [eva, fay] = [s.join(room, 'eva'), s.join(room, 'fay')];
  s.join(s.main, 'eva'); // back in the open world: the room's connection ends
  deaf(s, eva, 4000, bob);
  assert.equal(room.players.has('eva'), false);
  room.close();
  deaf(s, fay, 4004, bob);
  s.main.close();
});

test('a guard\'s stand-in for a socket: ended without a timer or an error; an honest page is not cut off', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let cut = 0;
  const stub = { ws: { readyState: 3, close() {}, terminate: () => cut++ } };
  cutOff(stub, 4004, 'x');
  const honest = { ws: { readyState: 1, close() { this.readyState = 3; }, terminate: () => cut++ } };
  cutOff(honest, 4004, 'x');
  const broken = { ws: { readyState: 1, close() { throw new Error('no'); }, terminate: () => cut++ } };
  cutOff(broken, 4004, 'x');
  t.mock.timers.tick(CUT_MS * 2);
  assert.equal(cut, 1, 'only the one that never closed');
});

test('on real sockets: a page that answers gets the close code; one that doesn\'t is gone within two seconds', async () => {
  const s = { sessions: new Map([['k-ann', { username: 'ann', role: 'player', expires: Infinity }]]) };
  const game = new Game({
    sessions: s.sessions, log() {}, addressOf: () => '127.0.0.1', session: () => ({ username: 'ann', role: 'player', key: 'k-ann' }), touchGame() {}, kick: async () => {},
    store: { addStats: async () => {}, setMeta: async () => {} },
  });
  const http = createServer();
  http.on('upgrade', (req, socket, head) => game.wss.handleUpgrade(req, socket, head, (ws) => game.join(ws, { username: 'ann', role: 'player', key: 'k-ann' }, req)));
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  const open = async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${http.address().port}/ws?v=2`);
    await once(ws, 'open');
    return ws;
  };
  try {
    const first = await open();
    const second = await open(); // the same name: the first one is replaced
    assert.equal((await once(first, 'close'))[0], 4000, 'the page is told why');
    // One that reads nothing any more, so it never answers the close.
    second._socket.pause();
    const server = game.players.get('ann').ws;
    const t0 = Date.now();
    const third = await open();
    await once(server, 'close');
    assert.ok(Date.now() - t0 < 2000 + CUT_MS, 'not the half minute the library waits');
    second.terminate();
    third.terminate();
  } finally {
    game.close();
    http.close();
  }
});
