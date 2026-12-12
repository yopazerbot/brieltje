// The late Zombies waves (shared/zombies.mjs ZOMBIE.late...): up to wave lateFrom nothing changed; past it each wave is
// a little harder than the one before (more of them, tougher, more runners, more up at once, pulses sooner, a big one
// every other wave), and a swipe stays one of several: never one blow from full health.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aliveCap, bigOf, lateOf, runnersOf, waveSize, zombieStats, ZOMBIE } from './zombies.mjs';

/** The rules as they were before the late waves (main up to 12 Dec 2026), to compare with. */
const was = {
  size: (n, p) => Math.round((3 + 2 * n) * (0.6 + 0.4 * Math.min(p, 8) + 0.4 * Math.max(0, p - 8))),
  big: (n) => (n % 5 === 0 ? Math.min(3, n / 5) : 0),
  hp: (n) => 50 + 12 * (n - 1),
  hit: (n) => Math.min(25, 10 + n - 1),
};

test('up to lateFrom every rule is as it was', () => {
  assert.equal(ZOMBIE.lateFrom, 10);
  for (let n = 1; n <= ZOMBIE.lateFrom; n++) {
    assert.equal(lateOf(n), 0);
    assert.equal(bigOf(n), was.big(n), `wave ${n}: the big ones`);
    assert.equal(zombieStats(n, false).hp, was.hp(n), `wave ${n}: health`);
    assert.equal(zombieStats(n, false).damage, was.hit(n), `wave ${n}: a swipe`);
    assert.equal(zombieStats(n, true).hp, 8 * was.hp(n), `wave ${n}: the big one's health`);
    assert.equal(zombieStats(n, true).damage, 30, `wave ${n}: the big one's pound`);
    for (const p of [1, 2, 4, 8, 15, 30]) {
      assert.equal(waveSize(n, p), was.size(n, p), `wave ${n}, ${p} players: the size`);
      assert.equal(aliveCap(p, n), aliveCap(p), `wave ${n}, ${p} players: the most up at once`);
    }
  }
  assert.equal(lateOf(NaN), 0);
  assert.equal(lateOf(undefined), 0);
});

test('past lateFrom each wave is at least as hard as the one before, and harder than it was', () => {
  for (let n = ZOMBIE.lateFrom + 1; n <= 60; n++) {
    const [a, b] = [zombieStats(n - 1, false), zombieStats(n, false)];
    assert.ok(b.hp > a.hp && b.damage >= a.damage, `wave ${n}: health and swipe`);
    assert.ok(zombieStats(n, false).hp > was.hp(n), `wave ${n}: tougher than it was`);
    assert.ok(zombieStats(n, true).hp > zombieStats(n - 1, true).hp, `wave ${n}: the big one`);
    for (const p of [1, 2, 4, 8, 30]) {
      assert.ok(waveSize(n, p) > waveSize(n - 1, p) && waveSize(n, p) >= was.size(n, p), `wave ${n}, ${p} players: the size`);
      assert.ok(aliveCap(p, n) >= aliveCap(p, n - 1), `wave ${n}, ${p} players: the most up at once`);
      const share = (k) => runnersOf(k, waveSize(k, p)) / waveSize(k, p);
      assert.ok(share(n) >= share(n - 1) - 0.02, `wave ${n}, ${p} players: the runners' share (within rounding)`);
    }
    assert.ok(bigOf(n) >= 1 || n < ZOMBIE.lateBigFrom || n % 2 === 0, `wave ${n}: a big one every other wave`);
  }
  assert.deepEqual([15, 16, 17, 18, 19, 20, 21].map(bigOf), [3, 0, 1, 0, 1, 3, 1]);
});

test('the late waves stay within bounds: a few swipes to go down, the most up at once never past crowdMax, at most three big ones', () => {
  for (let n = 1; n <= 9999; n += n < 100 ? 1 : 97) {
    const s = zombieStats(n, false);
    assert.ok(s.damage <= 25 + ZOMBIE.lateHitMax && s.damage * 2 < 100, `wave ${n}: a swipe never takes half your health`);
    assert.ok(zombieStats(n, true).damage <= 30 + ZOMBIE.lateHitMax, `wave ${n}: the pound`);
    assert.ok(Number.isSafeInteger(s.hp) && Number.isSafeInteger(zombieStats(n, true).hp), `wave ${n}: whole health`);
    assert.ok(bigOf(n) <= 3);
    for (const p of [1, 4, 8, 9, 20, 30, 60]) {
      assert.ok(aliveCap(p, n) <= Math.max(ZOMBIE.crowdMax, ZOMBIE.maxAlive + ZOMBIE.lateCapMax), `wave ${n}, ${p} players`);
      if (p > ZOMBIE.crowd) assert.ok(aliveCap(p, n) <= ZOMBIE.crowdMax, `wave ${n}, ${p} players: crowdMax`);
      assert.ok(runnersOf(n, waveSize(n, p)) <= Math.ceil(waveSize(n, p) * ZOMBIE.lateRunMax));
    }
  }
  // Wave 26, the wave two players reached before: health 1.64 times the old rule's, a swipe 33, 11 + 6 up at once alone.
  assert.equal(zombieStats(26, false).hp, Math.round(was.hp(26) * 1.64));
  assert.equal(zombieStats(26, false).damage, 33);
  assert.equal(aliveCap(1, 26), 17);
  assert.equal(aliveCap(30, 26), ZOMBIE.crowdMax);
});
