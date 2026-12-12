import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECK_MS, DEAD_MS, RETRY_MAX_MS, retryDelay, UNSTABLE_MS, Watchdog } from './link.ts';

/** Checks every CHECK_MS from `from` to `to`, as the page's timer does; the last state. */
function run(dog, from, to, hidden = false) {
  let state = 'ok';
  for (let now = from; now <= to; now += CHECK_MS) state = dog.check(now, hidden);
  return state;
}

test('messages flowing: ok', () => {
  const dog = new Watchdog();
  dog.heard(0);
  for (let now = CHECK_MS; now < 30_000; now += CHECK_MS) {
    if (now % 1000 === 0) dog.heard(now);
    assert.equal(dog.check(now, false), 'ok');
  }
});

test('a few seconds of silence: unstable; longer: dead', () => {
  const dog = new Watchdog();
  dog.heard(0);
  assert.equal(run(dog, CHECK_MS, UNSTABLE_MS - CHECK_MS), 'ok');
  assert.equal(run(dog, UNSTABLE_MS, UNSTABLE_MS), 'unstable');
  assert.equal(run(dog, UNSTABLE_MS + CHECK_MS, DEAD_MS - CHECK_MS), 'unstable');
  assert.equal(run(dog, DEAD_MS, DEAD_MS), 'dead');
});

test('a message after the silence: ok again', () => {
  const dog = new Watchdog();
  dog.heard(0);
  assert.equal(run(dog, CHECK_MS, 4000), 'unstable');
  dog.heard(4100);
  assert.equal(dog.check(4500, false), 'ok');
});

test('a hidden tab never counts, and its clock starts again once shown', () => {
  const dog = new Watchdog();
  dog.heard(0);
  assert.equal(run(dog, CHECK_MS, 60_000, true), 'ok');
  dog.resume(60_000);
  assert.equal(run(dog, 60_000 + CHECK_MS, 60_000 + UNSTABLE_MS - CHECK_MS), 'ok');
  assert.equal(run(dog, 60_000 + UNSTABLE_MS, 60_000 + UNSTABLE_MS), 'unstable');
});

test('a page that stood still (throttled timers, a long hitch) gets a grace, not a reconnect', () => {
  const dog = new Watchdog();
  dog.heard(0);
  assert.equal(dog.check(CHECK_MS, false), 'ok');
  // The next check comes 20 s late: the silence was the page's own.
  assert.equal(dog.check(20_000, false), 'ok');
  assert.equal(run(dog, 20_000 + CHECK_MS, 20_000 + UNSTABLE_MS - CHECK_MS), 'ok');
  assert.equal(run(dog, 20_000 + UNSTABLE_MS, 20_000 + DEAD_MS), 'dead');
});

test('retries: quick at first, never above the cap, jittered', () => {
  assert.equal(retryDelay(0, () => 0), 500);
  assert.equal(retryDelay(0, () => 1), 250);
  assert.equal(retryDelay(1, () => 0), 1000);
  for (let n = 0; n < 50; n++) {
    for (const r of [0, 0.3, 0.999]) {
      const d = retryDelay(n, () => r);
      assert.ok(d > 0 && d <= RETRY_MAX_MS, `${n}: ${d}`);
    }
  }
  assert.equal(retryDelay(40, () => 0), RETRY_MAX_MS);
  // Thirty pages that lost the server at once spread their knocks.
  const spread = new Set(Array.from({ length: 30 }, () => retryDelay(5)));
  assert.ok(spread.size > 10);
});
