import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crownBare, LEAVES_GONE, noLeaves, noTwigs, TWIGS_FROM } from './crownBare.ts';
import { leafYear } from './season.ts';

const text = readFileSync(new URL('./leafCards.ts', import.meta.url), 'utf8');

test('the leaf shaders fold their cards by the same sum', () => {
  // The numbers the shaders are written with; if one changes there, it has to change here.
  assert.match(text, /float crownBare = bAmount <= 0\.62 \? bBase \* bAmount : mix\(bBase \* 0\.62, 0\.985, \(bAmount - 0\.62\) \/ 0\.38\);/);
  assert.match(text, /if \(vLeafBare > \$\{LEAVES_GONE\}\) transformed = vec3\(0\.0\);/);
  assert.match(text, /vTwig = smoothstep\(\$\{TWIGS_FROM\}, 0\.6, crownBare\);/);
  assert.ok(Math.abs(crownBare(0.5, 0.62) - 0.31) < 1e-9);
  assert.ok(Math.abs(crownBare(0.5, 1) - 0.985) < 1e-9);
});

test('nothing is left out that a crown still shows', () => {
  for (let bare = 0; bare <= 1.0001; bare += 0.001) {
    const all = Array.from({ length: 51 }, (_, i) => crownBare(i / 50, Math.min(1, bare)));
    if (noLeaves(Math.min(1, bare))) assert.ok(all.every((c) => c > LEAVES_GONE), `leaves at ${bare}`);
    if (noTwigs(Math.min(1, bare))) assert.ok(all.every((c) => c <= TWIGS_FROM), `twigs at ${bare}`);
  }
  assert.equal(noLeaves(1, 0.9), false); // a crown that keeps some leaves by its cap keeps its cards
});

test('the winter has no leaves to draw, the summer no bare twigs, the autumn both', () => {
  const on = (y, m, d) => leafYear({ y, m, d }).bare;
  assert.ok(noLeaves(on(2026, 12, 24)) && !noTwigs(on(2026, 12, 24)));
  assert.ok(noLeaves(on(2027, 2, 14)));
  assert.ok(noTwigs(on(2027, 7, 1)) && !noLeaves(on(2027, 7, 1)));
  assert.ok(!noTwigs(on(2026, 11, 15)) && !noLeaves(on(2026, 11, 15)));
});
