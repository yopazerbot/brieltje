// The camera on a beaten player (src/downView.ts): it finds room, and never looks out of the figure's own eyes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOWN, downPitch, freeSide, ownShare } from './downView.ts';

test('with room behind you it stays the way you looked', () => {
  assert.equal(freeSide(0, () => DOWN.dist), 0);
  assert.equal(freeSide(1, () => DOWN.least), 1, 'and where it went round to, while that has room');
});

test('a wall at your back: round to the nearest side that is free, not the freest', () => {
  // Room for it only from 50 degrees round on the left, most of it right across.
  const room = (s) => (s < 0.9 ? 0.6 : s > 3 ? 3.3 : 2.4);
  assert.equal(freeSide(0, room), 1);
});

test('no side with enough room: the one with most', () => {
  assert.equal(freeSide(0, (s) => (s === -1.6 ? 1.7 : 0.8)), -1.6);
  assert.equal(freeSide(0, () => 0.5), 0, 'all alike: it stays');
});

test('it always looks down at you', () => {
  for (const p of [-1.4, -0.6, 0, 0.5, 1.4]) assert.ok(downPitch(p) <= DOWN.pitch[1] && downPitch(p) >= DOWN.pitch[0], String(p));
});

test('your own figure: gone right by the camera, whole at arm\'s length', () => {
  assert.equal(ownShare(0.2), 0);
  assert.equal(ownShare(0.75), 1);
  assert.ok(ownShare(0.5) > 0.4 && ownShare(0.5) < 0.6);
});

test('a post beside the line sends it on to a side without one, and with posts all round it stays', () => {
  const room = (posts) => (s) => DOWN.dist * (posts(s) ? DOWN.cut : 1);
  assert.equal(freeSide(0, room((s) => s === 0)), 0.5);
  assert.equal(freeSide(0, room((s) => Math.abs(s) < 0.8)), 1);
  assert.equal(freeSide(0, room(() => true)), 0);
});
