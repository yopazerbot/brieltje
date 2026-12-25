// Which look the zombies have: the beach crew only while the host has it on, and the usual ones whenever a file of it is missing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareShape } from './beachShape.ts';
import { lookNow } from './zombieLook.ts';

const LOOKS = ['plain', 'real', 'beach', 'beachLow'];
const has = (there, coming = []) => (l) => (there.includes(l) ? 'there' : coming.includes(l) ? 'coming' : undefined);

test('the beach crew is never seen while it is off, whatever is loaded', () => {
  for (const now of LOOKS) for (const low of [false, true]) for (const coming of [[], ['real'], ['beach'], ['beachLow']]) {
    assert.equal(lookNow(now, low, false, has(LOOKS.filter((l) => !coming.includes(l)), coming)).startsWith('beach'), false, `${now}, ${low ? 'Low' : 'Medium'}, on its way: ${coming}`);
  }
});

test('on: the beach crew, on Low its light figures; Low never has the real-looking ones', () => {
  assert.equal(lookNow('plain', false, true, has(LOOKS)), 'beach');
  assert.equal(lookNow('real', true, true, has(LOOKS)), 'beachLow');
  for (const now of LOOKS) for (const beach of [false, true]) assert.ok(!['real', 'beach'].includes(lookNow(now, true, beach, has(LOOKS))));
});

test('a file that is missing: the usual ones, and the plain ones before any of them', () => {
  assert.equal(lookNow('plain', false, true, has(['plain', 'real'])), 'real');
  assert.equal(lookNow('plain', true, true, has(['plain'])), 'plain');
  assert.equal(lookNow('plain', false, true, has(['plain'])), 'plain');
  assert.equal(lookNow('plain', false, false, has(['plain'])), 'plain');
});

test('they change once, not twice: what they wear stays on while the crew is on its way, but goes at once when it is switched off', () => {
  assert.equal(lookNow('plain', false, true, has(['plain', 'real'], ['beach'])), 'plain');
  assert.equal(lookNow('real', false, true, has(['plain', 'real'], ['beach'])), 'real');
  assert.equal(lookNow('beach', false, false, has(['plain', 'real', 'beach'])), 'real');
  assert.equal(lookNow('beachLow', true, false, has(['plain', 'beachLow'])), 'plain');
  assert.equal(lookNow('beach', false, false, has(['plain', 'beach'], ['real'])), 'plain');
});

test('two looks in one shape: each has its own triangles and those of both', () => {
  // Five triangles of three points each: both's, the first's, the second's, both's (a suit on the second), the first's.
  const whose = [0, 1, 2, 3, 1], geo = { index: { array: Uint16Array.from({ length: 15 }, (_, i) => i) }, userData: {} };
  shareShape(geo, (i) => whose[Math.floor(i / 3)]);
  const faces = geo.userData.looks.map((l) => [...new Set([...l].map((i) => Math.floor(i / 3)))]);
  assert.deepEqual(faces, [[0, 1, 3, 4], [0, 2, 3]]);
});
