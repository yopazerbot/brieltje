import test from 'node:test';
import assert from 'node:assert/strict';
import { sunnyLight, winterOf } from './winterSun.ts';

const DEG = Math.PI / 180;

test('from 48 degrees up a sunny day is lit as it was tuned', () => {
  for (const h of [48, 55, 62.5]) assert.deepEqual(sunnyLight(h * DEG), { sun: 5, fill: 1, hemi: 1, sunColor: '#fff1de', hemiSky: '#dfe9f5' });
  assert.equal(winterOf(62.5 * DEG), 0);
});

test('at midwinter the sun is stronger and warmer, the sky weaker and bluer', () => {
  const w = sunnyLight(15.6 * DEG);
  assert.equal(winterOf(15.6 * DEG), 1);
  assert.equal(winterOf(5 * DEG), 1);
  assert.ok(w.sun > 8 && w.sun < 9);
  assert.ok(w.fill < 0.8 && w.hemi < 0.8);
  const red = (s) => parseInt(s.slice(1, 3), 16);
  const blue = (s) => parseInt(s.slice(5, 7), 16);
  assert.ok(red(w.sunColor) - blue(w.sunColor) > 40);
  assert.ok(blue(w.hemiSky) - red(w.hemiSky) > 30);
});

test('it goes with the date without a jump, and open ground stays about as light', () => {
  let was = sunnyLight(15.6 * DEG);
  for (let h = 16; h <= 63; h += 0.5) {
    const now = sunnyLight(h * DEG);
    assert.ok(now.sun <= was.sun && was.sun - now.sun < 0.08, `${h}`);
    assert.ok(now.fill >= was.fill && now.fill - was.fill < 0.02);
    was = now;
  }
});

test('Low takes only half of it', () => {
  const half = sunnyLight(15.6 * DEG, 0.5);
  const all = sunnyLight(15.6 * DEG);
  assert.ok(Math.abs(half.sun - (5 + all.sun) / 2) < 1e-9);
});
