// What may be in a message with music, and who sits at an instrument (shared/band.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { KEYS, PARTS, playedOf, REST, Seat, SOUNDS, VOICES } from './band.mjs';

test('the drums: every part, struck with some force', () => {
  for (let n = 0; n < PARTS; n++) assert.deepEqual(playedOf({ v: [n, 1, 0, n, 100, REST] }, 'drums'), [n, 1, 0, n, 100, REST]);
  for (const v of [[PARTS, 50, 0], [-1, 50, 0], [0, 0, 0], [0, 101, 0], [0, 50, REST + 1], [0, 50, 0.5], [KEYS[0], 50, 0]]) assert.equal(playedOf({ v }, 'drums'), null, String(v));
});

test('the keyboard: its keys, let go too, and its voices', () => {
  for (const v of [[KEYS[0], 0, 5], [KEYS[1], 100, 0], [0, 1, 0], [VOICES - 1, 50, 0]]) assert.deepEqual(playedOf({ v }, 'keys'), v);
  for (const v of [[KEYS[0] - 1, 50, 0], [KEYS[1] + 1, 50, 0], [VOICES, 50, 0], [0, 0, 0], [60, 50, -1], [60, '50', 0]]) assert.equal(playedOf({ v }, 'keys'), null, String(v));
});

test('a message holds twelve sounds at most, in threes, and what comes out is its own copy', () => {
  const v = Array(SOUNDS).fill([1, 50, 10]).flat();
  const got = playedOf({ v }, 'drums');
  assert.deepEqual(got, v);
  assert.notEqual(got, v);
  assert.equal(playedOf({ v: [...v, 1, 50, 10] }, 'drums'), null);
  assert.equal(playedOf({ v: v.slice(1) }, 'drums'), null);
  for (const m of [null, undefined, {}, { v: null }, { v: 'abc' }, { v: { length: 3, 0: 1, 1: 50, 2: 0 } }, { v: [] }]) assert.equal(playedOf(m, 'drums'), null);
});

test('one at a time; the keyboard remembers its voice, the drums have none', () => {
  const s = new Seat('keys');
  assert.ok(s.join('ann', 5));
  assert.equal(s.join('ben', 6), false);
  assert.equal(s.play('ben', [2, 50, 0], 7), false);
  assert.ok(s.play('ann', [2, 50, 0, 60, 50, 0], 8));
  assert.deepEqual([s.voice, s.last, s.state()], [2, 8, { p: [['ann']], v: 2 }]);
  assert.equal(s.leave('ben'), false);
  assert.ok(s.leave('ann'));
  assert.deepEqual(s.state(), { p: [], v: 2 });
  const d = new Seat('drums');
  d.join('ann', 1);
  d.play('ann', [2, 50, 0], 2);
  assert.equal(d.voice, 0);
});
