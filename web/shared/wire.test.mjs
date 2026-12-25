// The `aim` flag in a player's state (shared/wire.mjs): the gun at their eye, for how the others see them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bikeFields, FLAG, heliFields, heliOf, playerFields, readBike, readHeli, readPlayer } from './wire.mjs';

const state = { x: 1, y: 2, z: 3, yaw: 0.5, pitch: 0.1, armed: true, flying: false, w: 'sniper', c: false };

test('aiming travels in the flags and comes out again', () => {
  const aiming = readPlayer(['anna', 0, ...playerFields({ ...state, a: true }, true, false, 0)]);
  assert.equal(aiming.aim, true);
  assert.equal(aiming.armed, true);
  assert.equal(aiming.w, 'sniper');
  assert.equal(readPlayer(['anna', 0, ...playerFields(state, true, false, 0)]).aim, false);
});

test('the aim bit leaves every older flag and the teleport counter alone', () => {
  const full = { ...state, flying: true, c: true, d: true, chute: true, open: true, bk: true };
  for (const warp of [0, 1, 2, 3]) {
    const without = readPlayer(['a', 0, ...playerFields(full, true, true, warp)]);
    const withAim = readPlayer(['a', 0, ...playerFields({ ...full, a: true }, true, true, warp)]);
    assert.deepEqual({ ...withAim, aim: false }, without);
    assert.equal(withAim.warp, warp);
  }
  assert.equal(FLAG.aim, 2048);
});

// The `reload` flag: reloading, for how the others see them (src/net/swat.ts RELOAD).
test('reloading travels in the flags and leaves every other flag, the gesture and the teleport counter alone', () => {
  const full = { ...state, flying: true, c: true, d: true, chute: true, open: true, bk: true, a: true, gs: 3 };
  for (const warp of [0, 1, 2, 3]) {
    const without = readPlayer(['a', 0, ...playerFields(full, true, true, warp)]);
    const withReload = readPlayer(['a', 0, ...playerFields({ ...full, rl: true }, true, true, warp)]);
    assert.equal(withReload.rl, true);
    assert.equal(without.rl, false);
    assert.deepEqual({ ...withReload, rl: false }, without);
  }
  assert.equal(FLAG.reload, 16384);
  // An entry from before it (no such bit) reads as not reloading.
  assert.equal(readPlayer(['a', 0, 1, 2, 3, 0, 0, FLAG.armed | FLAG.aim, 'rifle']).rl, false);
});

// A bike knocked over by a car (shared/bikeKnock.mjs): the side it lies on, last in its entry.
test('a lying bike travels in the tick; an entry from before it reads as standing', () => {
  const bike = { x: 1.234, y: 0.5, z: -3.456, yaw: 0.7, rider: null };
  for (const lie of [1, -1, 0]) assert.equal(readBike(['house', 0, ...bikeFields({ ...bike, lie })]).lie, lie);
  for (const lie of [2, '1', NaN, undefined, null]) assert.equal(bikeFields({ ...bike, lie })[5], 0, String(lie));
  const old = readBike(['house', 12, 1.23, 0.5, -3.46, 0.7, 'anna']);
  assert.deepEqual(old, { id: 'house', age: 12, x: 1.23, y: 0.5, z: -3.46, yaw: 0.7, rider: 'anna', lie: 0 });
  assert.equal(readBike(['house', 0, 1, 0, 1, 0, null, 7]).lie, 0, 'a made-up side reads as standing');
});

// A helicopter (server/helis.mjs): its pose, its rotor and who sits where, in its tick entry.
test('a helicopter travels in the tick and comes out again; a hostile entry reads as zeros and empty seats', () => {
  const h = { x: -32.123, y: 41.5, z: -8.456, yaw: 3.5, p: 0.25, r: -0.4, n: 0.876, g: 0, seats: ['anna', null, 'bert', null] };
  const back = readHeli(['house', 40, ...heliFields(h)]);
  const yaw = Math.round(Math.atan2(Math.sin(3.5), Math.cos(3.5)) * 1000) / 1000;
  assert.deepEqual(back, { id: 'house', age: 40, x: -32.12, y: 41.5, z: -8.46, yaw, p: 0.25, r: -0.4, n: 0.88, g: 0, seats: ['anna', null, 'bert', null] });
  assert.equal(readHeli(['house', 0, ...heliFields({ ...h, g: 1 })]).g, 1);
  assert.equal(heliFields({ x: 0, y: 0, z: 0, yaw: 0 }).length, 12, 'no seats given: four empty ones');
  const hostile = readHeli(['house', '9', 'x', {}, [], null, '1', true, NaN, '1', { name: 'a' }, ['b'], 7, '<b>']);
  assert.deepEqual(hostile, { id: 'house', age: 0, x: 0, y: 0, z: 0, yaw: 0, p: 0, r: 0, n: 0, g: 0, seats: [null, null, null, '<b>'] });
  assert.deepEqual(readHeli(['house', 0]).seats, [null, null, null, null], 'a short entry: empty seats');
});

test('a helicopter with huge numbers is held within reach, in a tick and in a message alike', () => {
  const big = readHeli(['house', 5, 1e300, -1e308, 1e300, 1e300, 1e300, -1e300, 1e300, 1, 'p', null, null, null]);
  assert.deepEqual(big, { id: 'house', age: 5, x: 1e5, y: -1e5, z: 1e5, yaw: 10, p: 1, r: -1, n: 1, g: 1, seats: ['p', null, null, null] });
  const msg = heliOf('church', { x: -1e300, y: 7, z: Infinity, yaw: -1e9, p: 0.3, r: -2, n: -4, g: true, seats: 'abcd' });
  assert.deepEqual(msg, { id: 'church', x: -1e5, y: 7, z: 0, yaw: -10, p: 0.3, r: -1, n: 0, g: 0, seats: [null, null, null, null] });
  // The server's own values pass unchanged.
  const h = { x: 512.54, y: 18.59, z: -750.51, yaw: -0.617, p: 0.9, r: -0.9, n: 1, g: 1, seats: ['a', 'b', null, 'c'] };
  assert.deepEqual(heliOf('church', h), { id: 'church', ...h });
});

test("a figure walking its own way (filmed from behind) sends that way last, and only then; pages from before read the rest", () => {
  const s = { x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.2, armed: true, w: 'rifle' };
  const plain = playerFields(s, true, false, 0);
  assert.equal(plain.length, 7, 'no facing: as before');
  assert.equal(readPlayer(['A', 0, ...plain]).fy, null);
  const own = playerFields({ ...s, fy: 2 * Math.PI + 1.25 }, true, false, 0);
  assert.equal(own.length, 8);
  const back = readPlayer(['A', 0, ...own]);
  assert.equal(back.fy, 1.25, 'wrapped');
  assert.equal(back.yaw, 0.5, 'where they look stays as it is');
  assert.equal(back.w, 'rifle');
  assert.equal(readPlayer(['A', 0, ...own.slice(0, 7), 'junk']).fy, null, 'not a number: none');
});

test('what someone carries from the Christmas market goes after the way they face, and only when there is something', () => {
  const s = { x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.2, armed: true, w: 'rifle' };
  assert.equal(playerFields({ ...s, tr: 0 }, true, false, 0).length, 7);
  const held = playerFields({ ...s, tr: 49 }, true, false, 0);
  assert.deepEqual(held.slice(7), [null, 49]);
  assert.equal(readPlayer(['A', 0, ...held]).tr, 49);
  assert.equal(readPlayer(['A', 0, ...held]).fy, null, 'facing where they look');
  const both = readPlayer(['A', 0, ...playerFields({ ...s, fy: 1.25, tr: 9 }, true, false, 0)]);
  assert.deepEqual([both.fy, both.tr], [1.25, 9]);
  assert.equal(readPlayer(['A', 0, ...held.slice(0, 8), 'junk']).tr, 0);
});
