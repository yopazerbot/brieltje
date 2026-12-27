// The one list of the messages a page may send (server/messages.mjs): Game.handle takes nothing else, and what the server's
// files read is on it, all of it and nothing more. Run: node --test server/messages.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Game } from './game.mjs';
import { MESSAGE_TYPES } from './messages.mjs';

test('every type the server reads is on the list, and every type on it is read', () => {
  const dir = new URL('./', import.meta.url);
  const read = new Set();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs') && !n.includes('.test.'))) {
    for (const [, type] of readFileSync(new URL(f, dir), 'utf8').matchAll(/\bm\.t === '([a-z0-9_]+)'/g)) read.add(type);
  }
  assert.ok(read.size > 40, `${read.size} types`);
  assert.deepEqual([...MESSAGE_TYPES].sort(), [...read].sort());
  assert.equal(new Set(MESSAGE_TYPES).size, MESSAGE_TYPES.length, 'each once');
  assert.ok(Object.isFrozen(MESSAGE_TYPES));
});

test('a type that is not on the list goes no further than the count', () => {
  const game = new Game({ session: () => null, store: { addStats: async () => {} } }, []);
  for (const t of game.timers) clearInterval(t);
  let taken = 0;
  Object.defineProperty(game.modes, 'noShooting', { get: () => (taken++, false) }); // the first thing asked of every message that is taken
  const p = { ws: { readyState: 1, OPEN: 1, send() {} }, key: 'k', role: 'guest', alive: true, state: null, window: Date.now(), msgs: 0, states: 0, others: 0 };
  game.players.set('ann', p);
  for (const t of ['loadout', '__proto__', 'constructor', '', 'STATE', 7, null, ['hit'], { t: 'hit' }]) game.handle('ann', p, JSON.stringify({ t }));
  assert.equal(p.others, 9, 'counted as any message');
  assert.equal(taken, 0);
  game.handle('ann', p, JSON.stringify({ t: 'pong' }));
  assert.equal(taken, 1, 'one on the list is taken');
});
