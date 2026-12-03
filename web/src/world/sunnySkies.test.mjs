import test from 'node:test';
import assert from 'node:assert/strict';
import { noonSunHeight, parseDay } from './season.ts';
import { existsSync } from 'node:fs';
import { BAKE_SKY, SUNNY_SKIES, skyUrl, sunnySkyFor } from './sunnySkies.ts';

const DEG = 180 / Math.PI;
const skyOn = (text) => sunnySkyFor(noonSunHeight(parseDay(text))).name;

test('each season shows the photo whose sun stands nearest the noon sun', () => {
  assert.equal(skyOn('2026-12-21'), 'sunny19');
  assert.equal(skyOn('2026-11-05'), 'sunny19');
  assert.equal(skyOn('2027-02-20'), 'sunny28');
  assert.equal(skyOn('2027-03-20'), 'sunny38');
  assert.equal(skyOn('2027-04-20'), 'sky');
  assert.equal(skyOn('2027-06-21'), 'sunny58');
});

test('the sun you see stands within 5.5 degrees of the light all year, and every photo is used', () => {
  const used = new Set();
  for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += 86_400_000) {
    const d = new Date(t);
    const noon = noonSunHeight({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
    const s = sunnySkyFor(noon);
    used.add(s.name);
    assert.ok(Math.abs(s.height - noon * DEG) <= 5.5, `${d.toISOString().slice(0, 10)}: ${s.height} against ${(noon * DEG).toFixed(1)}`);
  }
  assert.equal(used.size, SUNNY_SKIES.length);
});

test('the photos go up in height, gains stay modest, the bakes\' photo at gain 1', () => {
  for (let i = 1; i < SUNNY_SKIES.length; i++) assert.ok(SUNNY_SKIES[i].height > SUNNY_SKIES[i - 1].height);
  for (const s of SUNNY_SKIES) assert.ok(s.gain > 0.5 && s.gain <= 2);
  assert.equal(SUNNY_SKIES.find((s) => s.height === BAKE_SKY.height).gain, 1);
  assert.equal(skyUrl(SUNNY_SKIES.find((s) => s.height === BAKE_SKY.height), false), '/env/sky_2k.hdr'); // the bakes' photo
});

test('every photo is there at both sizes', () => {
  for (const s of SUNNY_SKIES) for (const small of [false, true]) {
    const url = skyUrl(s, small);
    assert.ok(existsSync(new URL(`../../public${url}`, import.meta.url)), url);
  }
});

test('each sky lights the world within 0.6 to 1.35 of the tuned photo, and no season steps more than 1.5 times', () => {
  const lit = SUNNY_SKIES.map((s) => (s.light * s.gain) / BAKE_SKY.irradiance);
  for (const k of lit) assert.ok(k >= 0.6 && k <= 1.35, String(k));
  for (let i = 1; i < lit.length; i++) assert.ok(Math.max(lit[i], lit[i - 1]) / Math.min(lit[i], lit[i - 1]) <= 1.5, `${i}: ${lit[i - 1]} to ${lit[i]}`);
});
