import test from 'node:test';
import assert from 'node:assert/strict';
import { evenConcrete } from './concreteTone.ts';

const linear = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4;
const PICTURE = [141, 134, 111].map(linear);

test('a grey tint on the concrete picture comes out grey', () => {
  const c = { r: 0.5, g: 0.5, b: 0.5 };
  evenConcrete(c, 'concrete');
  const out = [c.r * PICTURE[0], c.g * PICTURE[1], c.b * PICTURE[2]];
  assert.ok(Math.max(...out) / Math.min(...out) < 1.12, `even: ${out}`);
  assert.ok(out[0] >= out[2], 'a little warm, never blue');
  // As bright as before.
  const lum = (v) => v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722;
  assert.ok(Math.abs(lum(out) / lum(PICTURE.map((v) => v * 0.5)) - 1) < 0.02);
});

test('other pictures keep their colour', () => {
  for (const tex of ['plaster', 'road_concrete', undefined]) {
    const c = { r: 0.5, g: 0.4, b: 0.3 };
    evenConcrete(c, tex);
    assert.deepEqual(c, { r: 0.5, g: 0.4, b: 0.3 });
  }
});
