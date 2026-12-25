// Auto's choice of preset (src/graphics.ts): a phone or tablet on Auto stays on Low, however fast its chip
// (AGENTS.md, Graphics: a phone's browser ends a page that holds too much memory).
import test from 'node:test';
import assert from 'node:assert/strict';
import { keepAuto, lastAuto, pickQuality, PRESETS, samplesFit, startQuality } from './graphics.ts';

/** A measure that finds every preset fast, and remembers which ones it tried. */
function fast() {
  const tried = [];
  return { tried, measure: (q) => (tried.push(q), 1) };
}

test('a phone on Auto: the test frames never try above Low, and Low is picked', async () => {
  // main.ts: a phone's cap (autoTop) is Low, and so is its guess.
  for (const guess of ['low', 'medium', 'high', 'ultra']) {
    const m = fast();
    const { quality } = await pickQuality(guess, m.measure, 1, 'low');
    assert.equal(quality, 'low');
    assert.deepEqual([...new Set(m.tried)], ['low'], `guess ${guess}: tried ${m.tried}`);
  }
});

test('a phone on Auto starts on Low, even with a strong chip', () => {
  // No storage in node: the mode reads as Auto.
  assert.equal(startQuality('Apple M3 Max', true), 'low');
  assert.equal(startQuality('NVIDIA GeForce RTX 4090', true), 'low');
});

test('a computer on Auto with a fast chip goes up to Ultra', async () => {
  const m = fast();
  assert.equal((await pickQuality('medium', m.measure)).quality, 'ultra');
  assert.equal(startQuality('NVIDIA GeForce RTX 4090', false), 'ultra');
});

test('what an earlier start chose: kept, and the preset above tried again only with time to spare', async () => {
  const run = async (ms) => {
    const tried = [];
    const { quality } = await pickQuality('high', (q) => (tried.push(q), q === 'ultra' ? 20 : ms), 1, 'ultra', true);
    return `${quality}: ${tried}`;
  };
  assert.equal(await run(10), 'high: high');
  assert.equal(await run(5), 'high: high,ultra');
  assert.equal(await run(16), 'low: high,medium,low');
});

test('it is remembered for the same chip and about the same screen, two weeks', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  try {
    const px = (n) => () => n, day = 864e5;
    assert.equal(lastAuto('A', px(1e6), 0), null);
    keepAuto('A', 'high', 9, px(1e6), 0);
    assert.equal(lastAuto('A', px(1.1e6), day), 'high');
    assert.equal(lastAuto('B', px(1e6), day), null);
    assert.equal(lastAuto('A', px(4e6), day), null);
    assert.equal(lastAuto('A', px(1e6), 15 * day), null);
    keepAuto('A', 'low', 18, px(1e6), 0); // too slow on Low as well: a day
    assert.equal(lastAuto('A', px(1e6), day / 2), 'low');
    assert.equal(lastAuto('A', px(1e6), 2 * day), null);
    for (const bad of ['x', '[]', '{"gpu":"A","q":"best","px":1000000,"at":0,"days":14}', '{"gpu":"A","q":"high","px":"1","at":0,"days":14}']) {
      store.set('briel.auto', bad);
      assert.equal(lastAuto('A', px(1e6), day), null, bad);
    }
  } finally {
    delete globalThis.localStorage;
  }
});

test('a player who has waited long enough: nothing more is tried, and a slow preset is stepped down from untested', async () => {
  const cost = { low: 20, medium: 25, high: 40, ultra: 60 };
  const tried = [];
  const measure = (q) => (tried.push(q), cost[q]);
  assert.deepEqual(await pickQuality('high', measure, 1, 'ultra', false, () => true), { quality: 'low', ms: 40 }, 'twice its time and more: two steps');
  assert.deepEqual(tried, ['high']);
  tried.length = 0;
  assert.equal((await pickQuality('medium', measure, 1, 'ultra', false, () => true)).quality, 'low');
  assert.deepEqual(tried, ['medium']);
  tried.length = 0;
  assert.equal((await pickQuality('medium', (q) => (tried.push(q), 5), 1, 'ultra', false, () => true)).quality, 'medium');
  assert.deepEqual(tried, ['medium'], 'fast enough: kept, nothing higher tried');
});

test('the extra samples: from Medium up, and Auto starts with them only where 60 frames a second leave room', () => {
  assert.deepEqual(['low', 'medium', 'high', 'ultra'].map((q) => PRESETS[q].samples), [0, 4, 4, 4]);
  assert.ok(samplesFit(8) && samplesFit(13));
  assert.ok(!samplesFit(13.9), 'a frame of 13.9 ms has no room left');
  assert.ok(!samplesFit(8, 2) && samplesFit(6, 2), 'two views share the chip');
});
