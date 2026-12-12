// Auto's choice of preset (src/graphics.ts): a phone or tablet on Auto stays on Low, however fast its chip
// (AGENTS.md, Graphics: a phone's browser ends a page that holds too much memory).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickQuality, startQuality } from './graphics.ts';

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
