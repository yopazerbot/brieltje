import test from 'node:test';
import assert from 'node:assert/strict';

// The haze's colour by the way you look (world/hazeWay.ts), as the shader reads it (world/airHaze.ts airTone).
const { hazeRound, ROUND } = await import('./hazeWay.ts');

const mean = { r: 0.4, g: 0.5, b: 0.6 };
const sky = (colour) => Float32Array.from({ length: ROUND * 3 }, (_, i) => colour((Math.floor(i / 3) / ROUND) * Math.PI * 2)[i % 3]);
const tone = (way, a) => {
  const [x, z] = [Math.cos(a), Math.sin(a)];
  return [mean.r, mean.g, mean.b].map((m, j) => m + way[j] + way[3 + j] * x + way[6 + j] * z + way[9 + j] * (x * x - z * z) + way[12 + j] * 2 * x * z);
};

test('a sky of one colour all round leaves the haze that colour', () => {
  const way = hazeRound(sky(() => [0.3, 0.45, 0.55]), mean);
  for (let a = 0; a < 6.3; a += 0.4) tone(way, a).forEach((v, j) => assert.ok(Math.abs(v - [0.3, 0.45, 0.55][j]) < 1e-6));
});

test('warmer and brighter towards a low sun, the sky\'s own colour away from it', () => {
  const sun = 1.1;
  const way = hazeRound(sky((a) => { const near = Math.max(0, Math.cos(a - sun)) ** 2; return [0.32 + 0.3 * near, 0.44 + 0.16 * near, 0.6]; }), mean);
  const [to, away] = [tone(way, sun), tone(way, sun + Math.PI)];
  assert.ok(to[0] > away[0] + 0.15 && to[0] / to[2] > away[0] / away[2] + 0.2, `${to} against ${away}`);
  assert.ok(Math.abs(away[0] - 0.32) < 0.06, `no dark ring opposite the sun: ${away}`);
});

test('a blinding stretch of sky is held back, and nothing goes under nought', () => {
  const way = hazeRound(sky((a) => (Math.cos(a) > 0.9 ? [40, 38, 30] : [0.35, 0.45, 0.55])), mean);
  const bright = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const all = Array.from({ length: 64 }, (_, i) => bright(tone(way, (i / 64) * Math.PI * 2)));
  assert.ok(Math.max(...all) < 1.4 * bright([mean.r, mean.g, mean.b]), `${Math.max(...all)}`);
  assert.ok(Math.min(...all) > 0.3 * bright([mean.r, mean.g, mean.b]), `${Math.min(...all)}`);
});
