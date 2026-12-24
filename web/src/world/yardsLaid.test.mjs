import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The yards and drives lie in straight strips with square corners (tools/straighten_pavings.py), not in the outline of
// the light patches they were traced from.
const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const files = { village: read('../data/village.json'), 'the ring round home': read('../data/house_shell.json').surroundings };
const isYard = (p) => ['pave_light', 'pave_warm', 'gravel'].includes(p.m) && p.y1 === -0.075 && p.d === 8 && !p.lm;
const turnAt = (r, i) => {
  const [a, b, c] = [r[(i + r.length - 1) % r.length], r[i], r[(i + 1) % r.length]];
  const [u, v] = [Math.atan2(b[1] - a[1], b[0] - a[0]), Math.atan2(c[1] - b[1], c[0] - b[0])];
  return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) * (180 / Math.PI);
};

for (const [name, data] of Object.entries(files)) {
  test(`${name}: laid yards, most corners square (else run tools/straighten_pavings.py and what it names)`, () => {
    assert.equal(data.laid, 1);
    const yards = data.prisms.filter(isYard);
    assert.ok(yards.length > 200);
    let square = 0, all = 0;
    for (const p of yards) for (const r of p.p) for (let i = 0; i < r.length; i++) {
      const t = turnAt(r, i);
      if (t < 4) continue; // on a straight side
      all++;
      if (t > 75 && t < 105) square++;
    }
    assert.ok(square / all > 0.6, `${Math.round((100 * square) / all)} % square`);
  });

  test(`${name}: every yard is an outline that can be drawn`, () => {
    for (const p of data.prisms.filter(isYard)) for (const r of p.p) {
      assert.ok(r.length > 2 && r.every((q) => q.every(Number.isFinite)));
      const area = Math.abs(r.reduce((s, [x, z], i) => { const [u, w] = r[(i + 1) % r.length]; return s + x * w - u * z; }, 0)) / 2;
      assert.ok(area > 0.2, `an outline of ${area.toFixed(2)} m2 at ${r[0]}`);
    }
  });
}
