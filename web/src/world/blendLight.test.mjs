import test from 'node:test';
import assert from 'node:assert/strict';
import { blendProduct, productOfBlends } from './blendLight.ts';

// A night and a sunny day as the weather has them (world/weather.ts): the sky's light (a small night photo, the
// sunny one), its gain, `fill`; the bakes' scale's factors; the hemisphere's strength and a colour channel.
const NIGHT = { sky: [0.016, 1, 2.1], bake: [0.04, 1.8, 2.1], hemi: [3.1, 0.07] };
const SUNNY = { sky: [0.41, 1, 1], bake: [1, 1, 1], hemi: [1, 0.79] };

test('a blend of products never leaves the range of the two moods', () => {
  for (const key of ['sky', 'bake', 'hemi']) {
    const a = NIGHT[key];
    const b = SUNNY[key];
    const lo = Math.min(blendProduct(a, b, 0), blendProduct(a, b, 1));
    const hi = Math.max(blendProduct(a, b, 0), blendProduct(a, b, 1));
    for (let k = 0; k <= 1.0001; k += 0.01) {
      const v = blendProduct(a, b, k);
      assert.ok(v >= lo - 1e-12 && v <= hi + 1e-12, `${key} at ${k.toFixed(2)}: ${v}`);
    }
  }
});

test('the ends are each mood\'s own product', () => {
  assert.equal(blendProduct([2, 3], [5, 7], 0), 6);
  assert.equal(blendProduct([2, 3], [5, 7], 1), 35);
});

test('blending the factors apart (as before) peaks above both ends for night to sunny', () => {
  const a = NIGHT.bake;
  const b = SUNNY.bake;
  let peak = 0;
  for (let k = 0; k <= 1; k += 0.01) peak = Math.max(peak, productOfBlends(a, b, k));
  assert.ok(peak > Math.max(blendProduct(a, b, 0), blendProduct(a, b, 1)), String(peak));
});
