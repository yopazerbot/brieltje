// node --test src/world/shoulder.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOULDER, Shoulder } from './shoulder.ts';

const DT = 1 / 60;
const rooms = (own, other) => (o) => (o ? other : own);
const run = (s, seconds, room, aiming = true, wide = true) => { for (let t = 0; t < seconds; t += DT) s.pick(DT, aiming, wide, room); return s.other; };

test('a wall at your shoulder: over the other one, at once', () => {
  const s = new Shoulder();
  assert.equal(s.pick(DT, true, false, rooms(0.3, 1)), true);
});

test('room on both sides, or on neither: it stays over your own', () => {
  assert.equal(run(new Shoulder(), 2, rooms(1, 1)), false);
  assert.equal(run(new Shoulder(), 2, rooms(0.3, 0.35)), false);
  assert.equal(run(new Shoulder(), 2, rooms(0.8, 1)), false, 'a little less room is not worth a swing');
});

test('back once your own has had room for a while, not at the first gap', () => {
  const s = new Shoulder();
  run(s, 0.2, rooms(0.2, 1));
  assert.equal(run(s, SHOULDER.hold - 0.1, rooms(1, 1)), true);
  assert.equal(run(s, 0.05, rooms(0.3, 1)), true, 'a doorpost');
  assert.equal(run(s, SHOULDER.hold - 0.1, rooms(1, 1)), true, 'counted anew');
  assert.equal(run(s, 0.2, rooms(1, 1)), false);
});

test('walking along a rough wall it swings at most once', () => {
  const s = new Shoulder();
  let turns = 0, was = false;
  for (let i = 0; i < 600; i++) {
    const own = 0.75 + 0.35 * Math.sin(i / 7);
    const now = s.pick(DT, true, true, rooms(Math.min(1, own), 1));
    if (now !== was) turns++;
    was = now;
  }
  assert.ok(turns <= 1, `${turns} turns`);
});

test('the wall comes to the other side: over your own again', () => {
  const s = new Shoulder();
  run(s, 0.2, rooms(0.2, 1));
  assert.equal(s.pick(DT, true, true, rooms(0.9, 0.3)), false);
});

test('the gun down, it keeps its side until it is back in the middle', () => {
  const s = new Shoulder();
  run(s, 0.2, rooms(0.2, 1));
  assert.equal(s.pick(DT, false, true, rooms(0.2, 1)), true);
  assert.equal(s.pick(DT, false, false, rooms(0.2, 1)), false);
});

test('the shoulder you pick yourself is left alone for a while', () => {
  const s = new Shoulder();
  run(s, 0.2, rooms(0.2, 1));
  s.picked();
  assert.equal(run(s, SHOULDER.own - 0.1, rooms(0.2, 1)), false);
  assert.equal(run(s, 0.3, rooms(0.2, 1)), true);
});
