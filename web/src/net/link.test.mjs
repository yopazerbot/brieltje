import test from 'node:test';
import assert from 'node:assert/strict';
import { Backoff, CHECK_MS, DEAD_MS, FAST_TRIES, INSTANT_MAX, STEADY_MS, FULL_MAX_MS, FULL_MIN_MS, fullDelay, RETRY_MAX_MS, RETRY_SLOW_MS, retryDelay, UNSTABLE_MS, Watchdog } from './link.ts';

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

test('retries: quick at first, never above the cap, jittered; after FAST_TRIES refused, slower up to RETRY_SLOW_MS', () => {
  assert.equal(retryDelay(0, () => 0), 500);
  assert.equal(retryDelay(0, () => 1), 250);
  assert.equal(retryDelay(1, () => 0), 1000);
  let quick = 0;
  for (let n = 0; n < 50; n++) {
    for (const r of [0, 0.3, 0.999]) {
      const d = retryDelay(n, () => r);
      assert.ok(d > 0 && d <= (n < FAST_TRIES ? RETRY_MAX_MS : RETRY_SLOW_MS), `${n}: ${d}`);
    }
    if (n < FAST_TRIES) quick += retryDelay(n, () => 0);
  }
  assert.ok(quick >= 10_000 && quick <= 20_000, `the quick tries cover a server's restart: ${quick} ms`);
  assert.equal(retryDelay(FAST_TRIES - 1, () => 0), RETRY_MAX_MS);
  assert.ok(retryDelay(FAST_TRIES, () => 0) > RETRY_MAX_MS, 'then slower');
  assert.equal(retryDelay(40, () => 0), RETRY_SLOW_MS);
  // A session that ended (refused for good, every try): over a minute, a handful of knocks, not twenty.
  let t = 0;
  let n = 0;
  while (t < 120_000) t += retryDelay(n++, () => 0);
  assert.ok(n < 20, `${n} tries in two minutes`);
  // Thirty pages that lost the server at once spread their knocks.
  const spread = new Set(Array.from({ length: 30 }, () => retryDelay(5)));
  assert.ok(spread.size > 10);
});

test('a full house: knocked at again every 2 to 5 s, at random, never every half second', () => {
  assert.equal(fullDelay(() => 0), FULL_MIN_MS);
  assert.equal(fullDelay(() => 1), FULL_MAX_MS);
  const waits = Array.from({ length: 30 }, () => fullDelay());
  assert.ok(waits.every((w) => w >= FULL_MIN_MS && w <= FULL_MAX_MS));
  assert.ok(new Set(waits).size > 10, 'thirty waiting pages spread their knocks');
});

test('backoff: a socket that opens and closes at once counts on', () => {
  const b = new Backoff();
  const rand = () => 0;
  const waits = [];
  for (let i = 0; i < FAST_TRIES + 2; i++) {
    b.opened(i * 1000);
    b.closed(i * 1000 + 50);
    waits.push(b.next(rand));
  }
  assert.equal(waits[0], 500);
  assert.equal(waits[FAST_TRIES - 1], RETRY_MAX_MS);
  assert.ok(waits[FAST_TRIES + 1] > RETRY_MAX_MS, 'the waits grow past the quick pace');
});

test('backoff: a welcome or a steady socket starts the count again', () => {
  const rand = () => 0;
  const b = new Backoff();
  for (let i = 0; i < 5; i++) b.next(rand);
  b.opened(0);
  b.welcomed();
  b.closed(100);
  assert.equal(b.next(rand), 500);

  for (let i = 0; i < 5; i++) b.next(rand);
  b.opened(0);
  b.closed(STEADY_MS);
  assert.equal(b.next(rand), 500);

  for (let i = 0; i < 5; i++) b.next(rand);
  b.opened(0);
  b.closed(STEADY_MS - 1);
  assert.ok(b.next(rand) > 500, 'too short and no welcome: no reset');
});

test('backoff: instant reconnects are capped until a good connection', () => {
  const b = new Backoff();
  for (let i = 0; i < INSTANT_MAX; i++) {
    b.opened(i);
    b.closed(i + 1);
    assert.equal(b.instant(), true);
  }
  b.opened(10);
  b.closed(11);
  assert.equal(b.instant(), false);
  b.opened(20);
  b.welcomed();
  b.closed(21);
  assert.equal(b.instant(), true);
});
