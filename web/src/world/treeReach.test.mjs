import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL, divide, within } from './treeReach.ts';

// 400 copies on a 10 m grid, each matrix naming its number.
const n = 400;
const source = new Float32Array(n * 16);
for (let k = 0; k < n; k++) {
  source[k * 16] = k;
  source[k * 16 + 12] = (k % 20) * 10;
  source[k * 16 + 14] = Math.floor(k / 20) * 10;
}
const names = (out, count) => Array.from({ length: count }, (_, i) => out[i * 16]);

test('every copy is drawn once: in full or as its lighter version, never both, never neither', () => {
  for (const [x, z] of [[0, 0], [95, 95], [190, 40], [-300, 0]]) {
    const near = new Float32Array(n * 16);
    const far = new Float32Array(n * 16);
    const a = divide(source, 0, n, x, z, FULL, false, near, 0);
    const b = divide(source, 0, n, x, z, FULL, true, far, 0);
    assert.equal(a + b, n);
    assert.equal(new Set([...names(near, a), ...names(far, b)]).size, n);
    for (const k of names(near, a)) assert.ok(Math.hypot(source[k * 16 + 12] - x, source[k * 16 + 14] - z) < FULL);
  }
});

test('they go after what is there already, whole', () => {
  const out = new Float32Array(n * 16);
  const a = divide(source, 0, 20, 0, 0, 25, false, out, 0);
  assert.deepEqual(names(out, a), [0, 1, 2]);
  const b = divide(source, 20, 40, 0, 0, 25, false, out, a);
  assert.deepEqual(names(out, b), [0, 1, 2, 20, 21, 22]);
  assert.deepEqual(Array.from(out.subarray(3 * 16, 4 * 16)), Array.from(source.subarray(20 * 16, 21 * 16)));
});

test('nothing is sent again until one of them comes or goes', () => {
  const at = (x, z) => within(source, 0, n, x, z, FULL);
  assert.equal(at(95, 95), at(95.05, 95));
  assert.notEqual(at(95, 95), at(115, 95));
  assert.equal(at(-300, 0), at(-320, 0));
});
