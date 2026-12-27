// The time left in the game that is on (ui/gameClock.ts): it runs between the server's words, and stands in a freeze or without a connection.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GameClock } from './gameClock.ts';

/** A clock of the game, and one of our own to turn. */
function clock(t) {
  let at = 5000;
  t.mock.method(performance, 'now', () => at);
  return [new GameClock(), (ms) => (at += ms)];
}

test('it runs by itself between two words of the server', (t) => {
  const [c, pass] = clock(t);
  c.set(60_000);
  pass(1500);
  assert.equal(c.left, 58_500);
  c.set(58_000);
  assert.equal(c.left, 58_000);
});

test("in the host's freeze it stands, also between the server's words, and goes on from there", (t) => {
  const [c, pass] = clock(t);
  c.set(60_000);
  pass(1000);
  c.stand('freeze', true);
  for (let i = 0; i < 5; i++) {
    pass(900);
    assert.equal(c.left, 59_000);
    c.set(59_000); // the standing clock, once a second
  }
  c.stand('freeze', false);
  assert.equal(c.left, 59_000);
  pass(500);
  assert.equal(c.left, 58_500);
});

test('frozen and the connection down: it runs again only when both are over', (t) => {
  const [c, pass] = clock(t);
  c.set(10_000);
  c.stand('freeze', true);
  c.stand('offline', true);
  pass(3000);
  c.stand('offline', false);
  assert.equal(c.left, 10_000);
  pass(3000);
  assert.equal(c.left, 10_000);
  c.stand('freeze', false);
  pass(1000);
  assert.equal(c.left, 9000);
});

test('let go of twice, or without a freeze, it just runs', (t) => {
  const [c, pass] = clock(t);
  c.set(10_000);
  c.stand('freeze', false);
  pass(1000);
  c.stand('offline', false);
  assert.equal(c.left, 9000);
});
