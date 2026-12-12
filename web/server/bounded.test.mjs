import assert from 'node:assert/strict';
import test from 'node:test';
import { Auth } from './auth.mjs';
import { setBounded } from './bounded.mjs';
import { Game } from './game.mjs';

// The maps by name that only grew (a guest name made up on each join took memory until a restart): kept to a bound,
// the least recently set going first.

test('setBounded keeps at most max entries; the least recently set goes first', () => {
  const m = new Map();
  for (let i = 0; i < 10; i++) setBounded(m, `n${i}`, i, 5);
  assert.deepEqual([...m.keys()], ['n5', 'n6', 'n7', 'n8', 'n9']);
  setBounded(m, 'n5', 'again', 5); // set again: the newest now
  setBounded(m, 'x', 0, 5);
  assert.deepEqual([...m.keys()], ['n7', 'n8', 'n9', 'n5', 'x']);
  assert.equal(m.get('n5'), 'again');
});

test("the game's roles and last places, and the revocation counters, stay bounded", () => {
  const store = { addStats: async () => {}, setMeta: async () => {}, getMeta: async () => null };
  const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, []);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  game.send = () => {};
  game.stampState = () => {};
  game.rules.maxPlayers = 0;
  for (let i = 0; i < 6000; i++) {
    const name = `guest${i}`;
    let close = null;
    const ws = { name, readyState: 1, OPEN: 1, send() {}, on: (ev, fn) => ev === 'close' && (close = fn), close: () => {} };
    game.join(ws, { username: name, role: 'guest', key: `k-${name}` }, { headers: {}, socket: {} });
    close();
  }
  assert.equal(game.players.size, 0, 'all came and went');
  assert.equal(game.roles.size, 5000, 'roles');
  assert.equal(game.lastPos.size, 5000, 'last places');
  assert.ok(game.roles.has('guest5999') && game.lastPos.has('guest5999'), 'the newest kept');
  assert.ok(!game.roles.has('guest0') && !game.lastPos.has('guest0'), 'the oldest gone');
  const auth = Object.create(Auth.prototype);
  auth.epoch = new Map();
  auth.sessions = new Map();
  for (let i = 0; i < 12_000; i++) auth.revoke(`name${i}`);
  assert.equal(auth.epoch.size, 10_000);
  auth.revoke('name11999');
  assert.equal(auth.epoch.get('name11999'), 2, 'a recent one counts on');
});
