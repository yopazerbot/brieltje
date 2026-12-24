import assert from 'node:assert/strict';
import test from 'node:test';
import { doorPlace, Game, knownDoor } from './game.mjs';

// A door message refused (game.mjs 'door': within 200 ms of the sender's last, or a code-locked home's door without its
// right) was dropped without a word, and the broadcast leaves the sender out: their page had swung the door already and
// kept it so, out of step with everyone else. Now a door refused for being too quick is told back as it really is. A
// locked home's door without its right stays unanswered: an answer would tell which door ids exist inside a sealed home.

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null };
  const sessions = new Map();
  const auth = { session: (req) => sessions.get(req.headers.cookie) ?? null, store, log: () => {}, addressOf: () => '127.0.0.1', sessions };
  const game = new Game(auth, [], null);
  for (const t of game.timers) clearInterval(t);
  const socks = new Map();
  game.wss.handleUpgrade = (req, sock, head, done) => {
    const ws = { got: [], readyState: 1, OPEN: 1, bufferedAmount: 0, send: (d) => ws.got.push(JSON.parse(d)), close() {}, terminate() {}, on() {} };
    socks.set(req.headers.cookie, ws);
    done(ws);
  };
  const join = (name) => {
    sessions.set(name, { username: name, role: 'guest', key: `k-${name}` });
    game.upgrade({ url: '/ws?v=2', headers: { origin: 'http://local.test', host: 'local.test', cookie: name }, socket: {} }, { write() {}, destroy() {} }, Buffer.alloc(0));
  };
  const door = (name, id, open, ms = 0) => {
    clock += ms;
    const p = game.players.get(name);
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    const by = doorPlace(id); // from beside it (server/doorReach.mjs)
    p.state = { ...p.state, x: by.x, y: by.y0, z: by.z };
    game.handle(name, p, JSON.stringify({ t: 'door', id, open, dir: 1 }));
  };
  const doors = (name) => socks.get(name).got.filter((m) => m.t === 'door');
  return { game, join, door, doors, socks };
}

const ID = 'keet-front'; // the café's front door (shared/keet.mjs): no home's right needed

test('two presses within 200 ms: the second is refused and the sender is told the door is still open', () => {
  assert.ok(knownDoor(ID), 'a door of the game');
  const s = setup();
  s.join('ann');
  s.join('bob');
  s.door('ann', ID, true, 1000);
  s.door('ann', ID, false, 50);
  assert.equal(s.game.doorNow(ID), true, 'the server kept the first');
  assert.deepEqual(s.doors('bob').map((m) => m.open), [true], 'the others saw only the first');
  const back = s.doors('ann');
  assert.equal(back.length, 1, 'the sender is told once');
  assert.equal(back[0].open, true, 'as it really is');
  // After the 200 ms the press counts, as before, and the sender is not told their own.
  s.door('ann', ID, false, 300);
  assert.equal(s.game.doorNow(ID), false);
  assert.equal(s.doors('ann').length, 1);
  assert.deepEqual(s.doors('bob').map((m) => m.open), [true, false]);
});

test("a locked home's door without its right: no answer (which doors exist inside stays unknown), and nothing changes", () => {
  const s = setup();
  s.join('ann');
  s.join('bob');
  s.game.doors[ID] = true;
  s.game.gate.door = (p) => p !== s.game.players.get('ann'); // ann has no right to this door's home
  s.door('ann', ID, false, 1000);
  assert.equal(s.game.doorNow(ID), true, 'unchanged');
  assert.equal(s.doors('ann').length, 0, 'silent: not even that the door exists');
  assert.equal(s.doors('bob').length, 0);
});

test('a door nobody touched is told as it stood at the start', () => {
  const s = setup();
  s.join('ann');
  s.door('ann', ID, true, 1000);
  delete s.game.doors[ID];
  s.door('ann', ID, true, 10);
  const start = s.doors('ann').at(-1).open;
  assert.equal(typeof start, 'boolean');
  assert.equal(start, s.game.doorNow(ID), "the door's start state, as the page has it");
});
