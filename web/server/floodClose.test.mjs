import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';

// The flood guard drops what is over 80 messages a second, but a socket that kept sending thousands a second stayed
// open, and each message still cost its reading and parsing. At ten times the limit in one second the socket is closed
// (4009), once; up to the limit and a little over, it stays open (an honest page on a stutter of the network).

function setup() {
  const game = new Game({ session: () => null, store: { addStats: async () => {} } }, []);
  for (const t of game.timers) clearInterval(t);
  const closes = [];
  const now = Date.now();
  const p = {
    ws: { readyState: 1, OPEN: 1, send() {}, close: (code) => closes.push(code) }, key: 'k-ann', role: 'guest', alive: true,
    state: null, window: now, msgs: 0, states: 0, others: 0,
  };
  game.players.set('ann', p);
  return { game, p, closes };
}

test('ten times the limit in one second closes the socket, once', () => {
  const { game, p, closes } = setup();
  p.window = Date.now();
  for (let i = 0; i < 800; i++) game.handle('ann', p, '{"t":"nothing"}');
  assert.deepEqual(closes, [], 'at 800: still open');
  for (let i = 0; i < 500; i++) game.handle('ann', p, '{"t":"nothing"}');
  assert.deepEqual(closes, [4009], 'closed once');
});

test('a burst a little over the limit, second after second, keeps the socket open', () => {
  const { game, p, closes } = setup();
  for (let s = 0; s < 5; s++) {
    p.window = Date.now() - 2000; // a new second
    for (let i = 0; i < 200; i++) game.handle('ann', p, '{"t":"nothing"}');
  }
  assert.deepEqual(closes, []);
});
