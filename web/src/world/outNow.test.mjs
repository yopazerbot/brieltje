// Who is about out of doors, by the time of year, the hour and the weather. Run: node --test src/world/outNow.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { atRoost, insectsOut, mowerMay, ROOST } from './outNow.ts';

const FAIR = { night: 0, rain: 0, wet: 0, snowing: 0, snow: 0 };
const day = (m, d = 15) => ({ y: 2027, m, d });

test('insects fly from April to September, by day, in the dry', () => {
  for (let m = 1; m <= 12; m++) assert.equal(insectsOut(day(m), FAIR), m >= 4 && m <= 9 ? 1 : 0, `month ${m}`);
  assert.equal(insectsOut(day(4, 1), FAIR), 1);
  assert.equal(insectsOut(day(3, 31), FAIR), 0);
  for (const not of [{ night: 1 }, { night: 0.6 }, { wet: 1 }, { snowing: 1 }, { snow: 1 }]) assert.equal(insectsOut(day(7), { ...FAIR, ...not }), 0, JSON.stringify(not));
  assert.ok(insectsOut(day(7), { ...FAIR, night: 0.4 }) < 1, 'fewer and fewer as it gets dark');
});

test('the mower works while the grass grows, never in rain or snow, nor by night', () => {
  for (let m = 1; m <= 12; m++) assert.equal(mowerMay(day(m), FAIR, true), m >= 4 && m <= 10, `month ${m}`);
  for (const not of [{ rain: 0.3 }, { wet: 0.8 }, { snowing: 0.3 }, { snow: 0.4 }, { night: 1 }]) {
    assert.equal(mowerMay(day(7), { ...FAIR, ...not }, true), false, JSON.stringify(not));
    assert.equal(mowerMay(day(7), { ...FAIR, ...not }, false), false, JSON.stringify(not));
  }
  // On grass that dries it doesn't go in and out by turns.
  const damp = { ...FAIR, wet: 0.28 };
  assert.equal(mowerMay(day(7), damp, true), true);
  assert.equal(mowerMay(day(7), damp, false), false);
});

test('every bird is at its roost by night and none by day, one after the other as it gets dark', () => {
  for (let bed = 0; bed <= 1; bed += 0.1) {
    assert.equal(atRoost(1, bed, false), true);
    assert.equal(atRoost(0.1, bed, true), false);
  }
  const at = (night) => [...Array(11).keys()].filter((k) => atRoost(night, k / 10, false)).length;
  assert.ok(at((ROOST[0] + ROOST[1]) / 2) > 2 && at((ROOST[0] + ROOST[1]) / 2) < 9);
  // The light doesn't flicker a bird in and out of its hedge.
  assert.equal(atRoost(0.45, 0.5, true), true);
  assert.equal(atRoost(0.36, 0.5, true), true);
  assert.equal(atRoost(0.36, 0.5, false), false);
});
