import assert from 'node:assert/strict';
import test from 'node:test';
import { landings, passed } from './footfalls.ts';

/** A loop of 40 frames: the foot comes forward from frame `from` to `to`, its toes `clear` m up on the way, and goes back with the ground after. */
const loop = (from, to, clear) => Array.from({ length: 40 }, (_, i) => {
  const len = (to - from + 40) % 40, k = (i - from + 40) % 40;
  if (k > len) return { ankle: 0.09, toe: 0.04, along: 0.35 - (0.6 * (k - len)) / (40 - len) };
  const u = k / len;
  return { ankle: 0.09 + 0.16 * Math.sin(Math.PI * u), toe: 0.04 + clear * Math.sin(Math.PI * Math.min(1, u * 1.4)) + 0.05 * Math.max(0, u - 0.6), along: -0.25 + 0.6 * u };
});

test('a foot lands where its ankle comes back down, once a loop', () => {
  const [one, ...rest] = landings(loop(10, 24, 0.05));
  assert.equal(rest.length, 0);
  assert.equal(one.at, 24 / 40);
  assert.equal(one.scrape, 0);
});

test('one in the air over the seam of the loop lands after it', () => {
  const [one, ...rest] = landings(loop(34, 8, 0.05));
  assert.equal(rest.length, 0);
  assert.ok(one.at > 0.12 && one.at < 0.22, String(one.at));
});

test('toes that hardly come off the ground scrape for as long as the foot comes forward', () => {
  const [one] = landings(loop(10, 24, 0.012));
  assert.ok(one.scrape > 0.25 && one.scrape < 0.38, String(one.scrape));
});

test('it is said where the foot stands as it lands: ahead of the figure, on its own side', () => {
  const foot = loop(10, 24, 0.05).map((f) => ({ ...f, across: -0.11 }));
  const [one] = landings(foot);
  assert.equal(one.ahead, foot[24].along);
  assert.ok(one.ahead > 0.3);
  assert.equal(one.aside, -0.11);
});

test('a foot that stays put makes no sound', () => {
  assert.deepEqual(landings(Array.from({ length: 40 }, () => ({ ankle: 0.09, toe: 0.04, along: 0 }))), []);
  assert.deepEqual(landings([]), []);
});

test('a loop passes a moment once, also at its seam', () => {
  assert.ok(passed(3.4, 3.6, 0.5));
  assert.ok(!passed(3.5, 3.6, 0.5));
  assert.ok(passed(3.95, 4.05, 0));
  assert.ok(passed(3.9, 4.15, 0.1));
  let n = 0;
  for (let t = 0; t < 10; t += 0.037) if (passed(t, t + 0.037, 0.3)) n++;
  assert.equal(n, 10);
});
