import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catWalk } from '../../shared/cats.mjs';
import { facing, flight, GONE, pauseClip, RUN_V, runOn, turned } from './catMoves.ts';

const CATS = JSON.parse(readFileSync(new URL('../../shared/cats.json', import.meta.url), 'utf8'));

test('the legs count up one by one as the clock runs, a pause and then a walk each', () => {
  for (let i = 0; i < CATS.cats.length; i++) {
    let was = catWalk(CATS, i, 5e8);
    for (let t = 0; t < 120; t += 0.05) {
      const p = catWalk(CATS, i, 5e8 + t);
      assert.ok(p.leg === was.leg || p.leg === was.leg + 1, `cat ${i}: ${was.leg} to ${p.leg}`);
      if (p.leg !== was.leg) assert.ok(was.walking && !p.walking);
      assert.ok(p.since >= 0 && (p.walking || p.since < CATS.pause));
      was = p;
    }
  }
});

test('in its pauses a cat does different things, and every one of them', () => {
  for (let i = 0; i < 4; i++) {
    const seen = Array.from({ length: 7 }, (_, k) => pauseClip(i, 1000 + k));
    assert.deepEqual([...new Set(seen)].sort(), ['Look', 'Sit', 'Stretch', 'Wash']);
    assert.ok(seen.every((c, k) => !k || c !== seen[k - 1]), seen.join());
  }
});

test('it looks the way it came until it sets off, and turns the short way round', () => {
  const p = { x: 0, z: 0, heading: 2, walking: false, leg: 1, since: 1 };
  assert.equal(facing(0.5, p, 4), 0.5);
  assert.equal(facing(0.5, { ...p, since: 3.8 }, 4), 2);
  assert.equal(facing(0.5, { ...p, walking: true }, 4), 2);
  assert.ok(turned(3, -3, 0.1) > 3);
  assert.ok(Math.abs(turned(1, 1.05, 0.1) - 1.05) < 1e-9);
});

test('hit, it runs on along its own loop and is out of sight before it stops', () => {
  const loop = CATS.cats[0];
  const start = runOn(loop, 0, loop[0][0], loop[0][1], 0);
  assert.deepEqual([start.x, start.z], loop[0]);
  let was = start;
  for (let t = 0; t < GONE[1]; t += 0.02) {
    const p = runOn(loop, 4, loop[0][0], loop[0][1], flight(t).far);
    assert.ok(Math.hypot(p.x - was.x, p.z - was.z) <= RUN_V * 0.0201);
    was = p;
  }
  assert.equal(flight(0).shown, 1);
  assert.equal(flight(GONE[1]).shown, 0);
  assert.ok(flight(0.2).up > 0.25 && flight(0.5).up === 0);
});
