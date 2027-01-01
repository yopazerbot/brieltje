// The rooms' own light in the air (homeAir.ts): which strips of light it was worked out with, so that what such a strip throws
// on its wall isn't drawn a second time (furnishing.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';

// As the bundler does: TypeScript's own short forms written out, its imports without their ending.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('.ts')) return next(url, context);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});
const { HomeAir } = await import('./homeAir.ts');

const volume = { size: [1, 1, 1], lo: [0, 0], step: [1, 1], ys: [1], scale: [1, 1, 1, 1] };
const strengths = { gain: { value: new THREE.Vector3() }, day: { value: new THREE.Color() }, evening: { value: 0 }, hue: { value: new THREE.Color() }, sun: { value: 0 } };
const corner = new THREE.Vector3(40, 2, -100);
const air = (strips) => new HomeAir({ volume, u: [0, 1], d: [1, 0], strips }, new Uint8Array(6 * 4 * 2), corner, strengths, 'a_home');

test('a strip that hangs where the rooms were lit with it is found', () => {
  const a = air([[3, 1.4, -2], [3, 1.8, -2]]);
  assert.equal(a.hasStrip(new THREE.Vector3(43, 3.4, -102)), true);
  assert.equal(a.hasStrip(new THREE.Vector3(43.03, 3.82, -101.96)), true, 'a few centimetres off is the same shelf');
});

test('one that hangs somewhere else is not, and a file from before the strips were in it has none', () => {
  const a = air([[3, 1.4, -2]]);
  assert.equal(a.hasStrip(new THREE.Vector3(43, 3.8, -102)), false, 'the shelf over it');
  assert.equal(a.hasStrip(new THREE.Vector3(44, 3.4, -102)), false, 'moved along the wall');
  assert.equal(air(undefined).hasStrip(new THREE.Vector3(43, 3.4, -102)), false);
});

test('asking leaves the place asked about as it was', () => {
  const at = new THREE.Vector3(43, 3.4, -102);
  air([[3, 1.4, -2]]).hasStrip(at);
  assert.deepEqual(at.toArray(), [43, 3.4, -102]);
});
