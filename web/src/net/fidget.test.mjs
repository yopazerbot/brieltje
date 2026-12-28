// node --test src/net/fidget.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Fidget, FIDGET } from './fidget.ts';

const LONG = [4.5, 3.7, 5.5, 6];
const rand = (seed) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

test('standing about, one comes now and then, and never the same twice', () => {
  const f = new Fidget(LONG, rand(7)), seen = [];
  let was = 0, most = 0, first = 0, t = 0;
  for (; t < 240; t += 1 / 60) {
    f.step(1 / 60, true);
    assert.ok(Math.abs(f.w - was) < 0.09, 'comes in and goes out over several pictures');
    if (f.w > 0 && was === 0) seen.push(f.which), (first ||= t);
    most = Math.max(most, f.w);
    was = f.w;
  }
  assert.ok(first >= FIDGET.first[0] - 0.1 && first <= FIDGET.first[1] + 0.1, `the first after ${first.toFixed(1)} s`);
  assert.ok(seen.length >= 8 && seen.length <= 24, `${seen.length} in four minutes`);
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
  assert.equal(new Set(seen).size, 4);
  assert.ok(most > 0.999);
});

test('setting off, it is gone at once and does not come back halfway', () => {
  const f = new Fidget(LONG, rand(3));
  while (f.w < 0.99) f.step(1 / 60, true);
  let n = 0;
  while (f.w > 0) f.step(1 / 60, false), n++;
  assert.ok(n / 60 <= FIDGET.off + 0.03, `${(n / 60).toFixed(2)} s`);
  let quiet = 0;
  while (f.w === 0) f.step(1 / 60, true), quiet += 1 / 60;
  assert.ok(quiet >= FIDGET.first[0] - 0.1, 'stands a while first');
  // Two pictures of moving in the middle: it goes all the way out.
  while (f.w < 0.99) f.step(1 / 60, true);
  f.step(1 / 60, false);
  for (let i = 0; i < 20; i++) f.step(1 / 60, true);
  assert.equal(f.w, 0);
});

test('a model without them stands as it did', () => {
  const f = new Fidget([]);
  for (let i = 0; i < 2000; i++) f.step(1 / 60, true);
  assert.equal(f.w, 0);
});
