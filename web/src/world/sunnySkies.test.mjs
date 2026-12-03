import test from 'node:test';
import assert from 'node:assert/strict';
import { noonSunHeight, parseDay } from './season.ts';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { BAKE_SKY, SUNNY_SKIES, hazeScale, skyUrl, sunnySkyFor } from './sunnySkies.ts';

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

/**
 * A photo's sun height and its sky's light read from its 1k file, as world/environment.ts works them out: the
 * brightest pixel is the sun; the sun painted out (9 to 16 degrees round it, from the ring's mean colour); the light
 * onto open ground the cosine-weighted mean of the upper half.
 */
function readSky(url) {
  const buf = readFileSync(new URL(`../../public${url}`, import.meta.url));
  const { data, width: w, height: h } = new HDRLoader().setDataType(THREE.FloatType).parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  const lum = (i) => data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
  let best = 0, at = 0;
  for (let i = 0; i < w * h; i++) if (lum(i * 4) > best) { best = lum(i * 4); at = i; }
  const latOf = (y) => (0.5 - (y + 0.5) / h) * Math.PI;
  const lonOf = (x) => ((x + 0.5) / w - 0.5) * Math.PI * 2;
  const sLat = latOf(Math.floor(at / w)), sLon = lonOf(at % w);
  const sun = [Math.cos(sLat) * Math.cos(sLon), Math.sin(sLat), Math.cos(sLat) * Math.sin(sLon)];
  const angle = (x, y) => Math.acos(Math.min(1, Math.cos(latOf(y)) * Math.cos(lonOf(x)) * sun[0] + Math.sin(latOf(y)) * sun[1] + Math.cos(latOf(y)) * Math.sin(lonOf(x)) * sun[2]));
  for (let i = 0; i < data.length; i++) if (data[i] > 60000) data[i] = 60000;
  const IN = (9 * Math.PI) / 180, OUT = (16 * Math.PI) / 180, RING = OUT + (4 * Math.PI) / 180;
  const mean = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = angle(x, y);
    if (a < OUT || a > RING) continue;
    const k = Math.cos(latOf(y));
    for (let c = 0; c < 3; c++) mean[c] += data[(y * w + x) * 4 + c] * k;
    n += k;
  }
  for (let y = 0; y < h / 2; y++) for (let x = 0; x < w; x++) {
    const a = angle(x, y);
    if (a >= OUT) continue;
    const t = Math.min(1, (OUT - a) / (OUT - IN)), e = t * t * (3 - 2 * t);
    for (let c = 0; c < 3; c++) { const i = (y * w + x) * 4 + c; data[i] += (mean[c] / n - data[i]) * e; }
  }
  let light = 0, weight = 0;
  for (let y = 0; y < h / 2; y++) {
    const k = Math.sin(latOf(y)) * Math.cos(latOf(y));
    for (let x = 0; x < w; x++) { light += lum((y * w + x) * 4) * k; weight += k; }
  }
  return { height: (sLat * 180) / Math.PI, light: light / weight };
}

test("each photo's sun height and sky light as its file has them", () => {
  for (const s of SUNNY_SKIES) {
    const got = readSky(skyUrl(s, true));
    assert.ok(Math.abs(got.height - s.height) < 0.5, `${s.name}: the sun at ${got.height.toFixed(2)}, the table ${s.height}`);
    assert.ok(Math.abs(got.light / s.light - 1) < 0.03, `${s.name}: the sky's light ${got.light.toFixed(4)}, the table ${s.light}`);
  }
});

test("the sunny sky's haze stays within 0.8 to 1.2 of the tuned photo's, the tuned one as it is", () => {
  assert.equal(hazeScale(BAKE_SKY.haze), 1);
  for (const lum of [0.869, 0.973, 0.454, 0.318]) {
    const k = lum * hazeScale(lum);
    assert.ok(k >= 0.8 * BAKE_SKY.haze - 1e-9 && k <= 1.2 * BAKE_SKY.haze + 1e-9, String(k));
  }
  assert.equal(hazeScale(0.454), 1); // the 38-degree photo's is near enough already
});
