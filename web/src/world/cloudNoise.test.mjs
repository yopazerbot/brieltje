import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudBlock } from './cloudNoise.ts';

/** The whole block, as the game makes it a slice at a time. */
function make(n) {
  const g = cloudBlock(n);
  let slices = 0;
  for (;;) {
    const r = g.next();
    if (r.done) return { out: r.value, slices };
    slices++;
  }
}

test('the clouds\' noise block uses its whole range, a slice at a time, the same every time', () => {
  const n = 24;
  const { out, slices } = make(n);
  assert.equal(slices, n);
  assert.equal(out.length, n * n * n * 2);
  for (const c of [0, 1]) {
    let lo = 255, hi = 0, sum = 0;
    for (let i = c; i < out.length; i += 2) lo = Math.min(lo, out[i]), hi = Math.max(hi, out[i]), sum += out[i];
    assert.equal(lo, 0);
    assert.equal(hi, 255);
    const mean = sum / (out.length / 2);
    assert.ok(mean > 90 && mean < 165, `mean ${mean}`);
  }
  assert.deepEqual(make(n).out, out);
});

test('the block repeats without a seam: the step over its edge is like the steps inside', () => {
  const n = 24, { out } = make(n);
  const at = (i, j, k) => out[((k * n + j) * n + i) * 2];
  let seam = 0, inside = 0;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    seam += Math.abs(at(0, a, b) - at(n - 1, a, b)) + Math.abs(at(a, 0, b) - at(a, n - 1, b)) + Math.abs(at(a, b, 0) - at(a, b, n - 1));
    inside += Math.abs(at(12, a, b) - at(11, a, b)) + Math.abs(at(a, 12, b) - at(a, 11, b)) + Math.abs(at(a, b, 12) - at(a, b, 11));
  }
  assert.ok(seam < inside * 1.6, `seam ${seam}, inside ${inside}`);
});
