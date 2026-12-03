import test from 'node:test';
import assert from 'node:assert/strict';
import { noonSunHeight, parseDay } from './season.ts';
import { BAKE_SKY, SUNNY_SKIES, sunnySkyFor } from './sunnySkies.ts';

const DEG = 180 / Math.PI;
const skyOn = (text) => sunnySkyFor(noonSunHeight(parseDay(text)));

test('each season shows the photo whose sun stands nearest the noon sun', () => {
  assert.equal(skyOn('2026-12-21').url, '/env/sunny19_1k.hdr');
  assert.equal(skyOn('2026-11-05').url, '/env/sunny19_1k.hdr');
  assert.equal(skyOn('2027-02-20').url, '/env/sunny28_1k.hdr');
  assert.equal(skyOn('2027-03-20').url, '/env/sunny38_1k.hdr');
  assert.equal(skyOn('2027-04-20').url, BAKE_SKY.url);
  assert.equal(skyOn('2027-06-21').url, '/env/sunny58_1k.hdr');
});

test('the sun you see stands within 5.5 degrees of the light all year, and every photo is used', () => {
  const used = new Set();
  for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += 86_400_000) {
    const d = new Date(t);
    const noon = noonSunHeight({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
    const s = sunnySkyFor(noon);
    used.add(s.url);
    assert.ok(Math.abs(s.height - noon * DEG) <= 5.5, `${d.toISOString().slice(0, 10)}: ${s.height} against ${(noon * DEG).toFixed(1)}`);
  }
  assert.equal(used.size, SUNNY_SKIES.length);
});

test('the photos go up in height, gains stay modest, the bakes\' photo at gain 1', () => {
  for (let i = 1; i < SUNNY_SKIES.length; i++) assert.ok(SUNNY_SKIES[i].height > SUNNY_SKIES[i - 1].height);
  for (const s of SUNNY_SKIES) assert.ok(s.gain > 0.25 && s.gain < 4);
  assert.equal(SUNNY_SKIES.find((s) => s.url === BAKE_SKY.url).gain, 1);
});
