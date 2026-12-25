import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The power of a number under zero is not a number, and on the screen that is a burning white dot (the bloom makes a
// flare of it). `1.0 - x` goes under zero by a hair where x is told from the corners: at an edge that is smoothed the
// chip works out a point just outside the triangle, and the length of a unit vector is now and then 1.0000001. Filmed
// on 25 Dec 2026: a dotted white line on the road at the end of every car's light.
test('no shader raises 1.0 - x to a power where x may be more than 1', () => {
  const dir = new URL('../', import.meta.url);
  const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.ts'));
  const texts = files.map((file) => fs.readFileSync(new URL(file.replaceAll('\\', '/'), dir), 'utf8'));
  const bad = [];
  files.forEach((file, i) => {
    for (const [all, x] of texts[i].matchAll(/(?<!Math\.)\bpow\(\s*1\.0 - (\w+)\s*,/g)) {
      const kept = new RegExp(`\\b${x} = (saturate|clamp|abs|smoothstep|fract|min)\\(`); // (here; a name of its own also in the shader this is a piece of)
      if (!kept.test(texts[i]) && !(x.length > 4 && texts.some((text) => kept.test(text)))) bad.push(`${file}: ${all} ...`);
    }
  });
  assert.deepEqual(bad, []);
});
