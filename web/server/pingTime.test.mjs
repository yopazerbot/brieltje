// Every ping says the server's time: a page that read its welcome late puts its clock right by it (src/net/serverTime.ts).
// Run: node --test server/pingTime.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.mjs';

test('a ping says what time it is, on the clock the villagers and the cats go by', (t) => {
  t.mock.method(Date, 'now', () => 1_798_000_123_456);
  const told = [], page = { heard: Infinity, pingNext: 0, rtt: 12.5, ws: {} };
  Game.prototype.pings.call({ players: new Map([['kid', page]]), watchers: new Set(), send: (_ws, m) => told.push(m) });
  assert.equal(told.length, 1);
  assert.deepEqual(told[0], { t: 'ping', n: page.pingN, rtt: 12.5, at: 1_798_000_123_456 });
});
