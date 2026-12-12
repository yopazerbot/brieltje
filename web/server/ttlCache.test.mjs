import assert from 'node:assert/strict';
import test from 'node:test';
import { ttlCache } from './ttlCache.mjs';

// /api/leaderboard asked the database on every request; it now keeps the rows 15 s (server/ttlCache.mjs), as /api/scores
// keeps its boards, and a burst of requests shares one query.

test('kept for its time, then loaded anew; a burst at once shares one load', async () => {
  let t = 0;
  let loads = 0;
  const c = ttlCache(15_000, async () => ++loads, () => t);
  const burst = await Promise.all(Array.from({ length: 50 }, () => c.get()));
  assert.deepEqual(new Set(burst), new Set([1]));
  assert.equal(loads, 1, 'one load for fifty requests');
  t = 14_999;
  assert.equal(await c.get(), 1, 'still kept');
  t = 15_000;
  assert.equal(await c.get(), 2, 'loaded anew');
  c.clear();
  assert.equal(await c.get(), 3, 'cleared: loaded anew');
});

test('a failed load is not kept; a load from before a clear is not kept either', async () => {
  let fail = true;
  let n = 0;
  const c = ttlCache(15_000, async () => {
    if (fail) throw new Error('the database is away');
    return ++n;
  });
  await assert.rejects(c.get());
  fail = false;
  assert.equal(await c.get(), 1, 'tried again');
  let release;
  const slow = ttlCache(15_000, () => new Promise((done) => (release = done)));
  const first = slow.get();
  slow.clear();
  release('old');
  assert.equal(await first, 'old');
  const second = slow.get();
  release('new');
  assert.equal(await second, 'new', 'the old value was not kept');
});
