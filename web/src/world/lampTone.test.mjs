// The tone of a home's lamps in the shade (lampTone.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { LAMP_TONE, lampTone } from './lampTone.ts';

const bright = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const warm = [1, 0.8, 0.55].map((v) => v / bright([1, 0.8, 0.55]));

test('the shade stays as bright and gets a third paler, a wall by a lamp stays as it is', () => {
  const dim = lampTone(warm.map((v) => v * 0.15));
  assert.ok(Math.abs(bright(dim) - 0.15) < 1e-9);
  const spread = (c) => (c[0] - c[2]) / bright(c);
  assert.ok(Math.abs(spread(dim) / spread(warm) - 0.67) < 1e-9);
  assert.deepEqual(lampTone(warm), [...warm]);
  assert.deepEqual(lampTone([0, 0, 0]), [0, 0, 0]);
});

test('no step between the two: ever warmer with more light', () => {
  let was = 0;
  for (let l = 0.05; l < 1; l += 0.01) {
    const c = lampTone(warm.map((v) => v * l));
    const ratio = c[0] / c[2];
    assert.ok(ratio >= was - 1e-9);
    was = ratio;
  }
});

test('the shader has the same numbers', () => {
  for (const n of ['0.33', '0.20', '0.60', '0.2126, 0.7152, 0.0722']) assert.ok(LAMP_TONE.includes(n), n);
});
