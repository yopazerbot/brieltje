import test from 'node:test';
import assert from 'node:assert/strict';
import { SPILL_ACROSS, SPILL_OUT, spillAt, spillPatch } from './windowSpill.ts';

test('a window lights the ground most a little way off the wall, and far less three metres on', () => {
  const high = 1.5;
  const at = (out) => spillAt(out, 0, high, 2);
  let best = 0;
  for (let out = 0; out < 6; out += 0.01) if (at(out) > at(best)) best = out;
  assert.ok(Math.abs(best - high / Math.sqrt(3)) < 0.02, `${best}`);
  assert.ok(at(best + 3) < 0.2 * at(best));
});

test('the patch has no edge: nothing at its rim, and never less than nothing', () => {
  const p = spillPatch(1.6, 0.9, 2.2);
  assert.equal(p.length, SPILL_OUT.length * SPILL_ACROSS);
  p.forEach(({ light }, i) => {
    const side = i % SPILL_ACROSS;
    const last = i >= p.length - SPILL_ACROSS;
    assert.ok(light >= 0);
    if (side === 0 || side === SPILL_ACROSS - 1 || last) assert.ok(light < 1e-9, `corner ${i}: ${light}`);
  });
  assert.ok(Math.max(...p.map(({ light }) => light)) > 0.08);
});

test('a garden door lights the paving more than a small window high in the wall', () => {
  const most = (w, sill, top) => Math.max(...spillPatch(w, sill, top).map(({ light }) => light));
  assert.ok(most(2.4, 0.05, 2.2) > 4 * most(0.8, 1.4, 2.2));
});
