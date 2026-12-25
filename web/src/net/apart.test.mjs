// Nobody is drawn standing in another, nor in you (net/apart.ts). Run: node --test src/net/apart.test.mjs (from web/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { standApart } from './apart.ts';

const someone = (x, z, y = 0) => ({ x, y, z, push: { x: 0, y: 0 }, want: { x: 0, y: 0 } });
/** `s` seconds of it, 60 pictures a second, eased as net/avatars.ts does. */
const wait = (all, me, s = 1.5) => {
  for (let i = 0; i < s * 60; i++) {
    standApart(all, me);
    for (const a of all) for (const k of ['x', 'y']) a.push[k] += (a.want[k] - a.push[k]) * (1 - Math.exp(-6 / 60));
  }
};
const at = (a) => [a.x + a.push.x, a.z + a.push.y];
const between = (a, b) => Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]);

test('one who starts on your very spot is drawn beside you, not in you and not before your eyes', () => {
  for (const yaw of [0, 1, -2.5, Math.PI]) {
    const a = someone(4.5, 19);
    wait([a], { x: 4.5, z: 19, yaw });
    assert.ok(Math.abs(Math.hypot(a.push.x, a.push.y) - 0.35) < 0.005, `${Math.hypot(a.push.x, a.push.y)} m aside`);
    const ahead = -Math.sin(yaw) * a.push.x - Math.cos(yaw) * a.push.y;
    assert.ok(Math.abs(ahead) < 0.01, `${ahead} m ahead`);
    assert.ok(Math.cos(yaw) * a.push.x - Math.sin(yaw) * a.push.y > 0.3, 'the first to your right');
  }
});

test('looking round, they stay on the side they are on', () => {
  const a = someone(0, 0);
  wait([a], { x: 0, z: 0, yaw: 0 });
  const was = { ...a.push };
  for (let i = 0; i < 40; i++) wait([a], { x: 0, z: 0, yaw: i * 0.2 }, 0.05);
  assert.ok(Math.hypot(a.push.x - was.x, a.push.y - was.y) < 0.005);
});

test('friends on one start place, three to seven of you: everyone apart, a head from a head at the least', () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const all = Array.from({ length: n }, () => someone(0, 0));
    wait(all, { x: 0, z: 0, yaw: 0.7 }, 3);
    for (const [i, a] of all.entries()) {
      assert.ok(Math.hypot(...at(a)) > 0.3, `${n}: ${i} is ${Math.hypot(...at(a)).toFixed(2)} m from you`);
      for (const b of all.slice(i + 1)) assert.ok(between(a, b) > 0.28, `${n}: ${between(a, b).toFixed(2)} m between two`);
    }
  }
});

test('one you walk into steps out of your way; one 0.6 m off, or on another floor than another, stands still', () => {
  const near = someone(0.1, 0);
  const off = someone(0, 0.61);
  const up = someone(0.1, 0, 3);
  wait([near, off, up], { x: 0, z: 0, yaw: 0 });
  assert.ok(near.push.x > 0.3 && Math.abs(near.push.y) < 0.05);
  assert.equal(Math.hypot(off.push.x, off.push.y) < 0.12, true);
  const alone = [someone(5, 5), someone(5, 5, 3)];
  wait(alone, null);
  assert.deepEqual(alone.map((a) => a.push), [{ x: 0, y: 0 }, { x: 0, y: 0 }]);
});

test('two others on the very same spot come apart too, and go back when one leaves', () => {
  const [a, b] = [someone(3, 3), someone(3, 3)];
  wait([a, b], null);
  assert.ok(between(a, b) > 0.55);
  b.x = 9;
  wait([a, b], null, 2);
  assert.ok(Math.hypot(a.push.x, a.push.y) < 0.01);
});
