// The sketch of different names (server/sketch.mjs): close to exact for a village, within a few percent for many,
// merges as a union, and reads back only what it wrote.
// Run: node --test server/sketch.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Sketch } from './sketch.mjs';

const key = Buffer.alloc(32, 7); // fixed: the same registers every run
const h = (s) => createHmac('sha256', key).update(s).digest();
const fill = (names, s = new Sketch()) => {
  for (const n of names) s.addHash(h(n));
  return s;
};
const range = (a, b, prefix = 'p') => Array.from({ length: b - a }, (_, i) => `${prefix}${a + i}`);

test('small numbers are counted (close to) exactly, and the same name twice counts once', () => {
  assert.equal(new Sketch().count(), 0);
  assert.equal(fill(['anna']).count(), 1);
  assert.equal(fill(['anna', 'anna', 'bert']).count(), 2);
  for (const n of [5, 12, 20]) assert.equal(fill(range(0, n)).count(), n, `${n}`);
  // Over 20 keys (fixed, so every run is the same): a village's numbers are a few off at most.
  for (let k = 0; k < 20; k++) {
    for (const [n, off] of [[50, 2], [120, 4], [300, 10]]) {
      const s = new Sketch();
      for (const x of range(0, n)) s.addHash(createHmac('sha256', Buffer.alloc(32, 100 + k)).update(x).digest());
      assert.ok(Math.abs(s.count() - n) <= off, `${n}: ${s.count()}`);
    }
  }
});

test('larger numbers within a few percent', () => {
  for (const n of [1000, 5000, 20000, 60000]) {
    const got = fill(range(0, n)).count();
    assert.ok(Math.abs(got - n) / n < 0.05, `${n}: ${got}`);
  }
});

test('merging days is the union: overlap counts once', () => {
  // 30 days, each with 40 regulars and 10 new ones: 40 + 300 different players.
  const days = Array.from({ length: 30 }, (_, d) => fill([...range(0, 40, 'regular'), ...range(d * 10, d * 10 + 10, 'new')]));
  const all = days.reduce((a, s) => a.merge(s), new Sketch());
  const got = all.count();
  assert.ok(Math.abs(got - 340) <= 4, `${got}`);
  // Order doesn't matter, and merging into itself changes nothing.
  const back = [...days].reverse().reduce((a, s) => a.merge(s), new Sketch());
  assert.equal(back.count(), got);
  assert.equal(all.merge(all).count(), got);
});

test('stored small when few names, whole when many; read back the same; anything else refused', () => {
  const few = fill(range(0, 30));
  const s = few.encode();
  assert.equal(s[0], 's');
  assert.ok(s.length < 130, `${s.length}`);
  assert.equal(Sketch.decode(s).count(), 30);
  const many = fill(range(0, 5000));
  const d = many.encode();
  assert.equal(d[0], 'd');
  assert.deepEqual(Sketch.decode(d).reg, many.reg);
  for (const bad of [null, '', 'x', 'qAAAA', `d${Buffer.alloc(10).toString('base64')}`, `s${Buffer.from([255, 255, 1]).toString('base64')}`,
    `s${Buffer.from([0, 1, 60]).toString('base64')}`, `d${Buffer.alloc(4096, 99).toString('base64')}`, 's'.repeat(9000)]) {
    assert.equal(Sketch.decode(bad), null, String(bad).slice(0, 20));
  }
});

test('without the key a name can not be tested: another key fills other registers', () => {
  const other = Buffer.alloc(32, 8);
  const a = fill(['anna']);
  const b = new Sketch().addHash(createHmac('sha256', other).update('anna').digest());
  assert.notDeepEqual(a.reg, b.reg);
});
