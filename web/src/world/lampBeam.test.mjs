// The light of a quad's lamps on rough ground (world/lampBeam.ts): it lies on the track's rolls and banks, begins at the bumper, and asks for few heights.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { makeTerrain } from '../../shared/terrain.mjs';
import { landLift } from '../../shared/bigRamp.mjs';
import { trailLine } from '../../shared/trail.mjs';

const code = readFileSync(new URL('./lampBeam.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const { LampBeam, Heights } = new Function('THREE', stripTypeScriptTypes(code, { mode: 'transform' }) + '\nreturn { LampBeam, Heights };')(THREE);
const terrain = makeTerrain(JSON.parse(readFileSync(new URL('../../shared/terrain.json', import.meta.url), 'utf8'))), loop = trailLine('loop');
const place = (s) => {
  const [x, z, dx, dz] = loop.at(s % loop.long);
  return { x, z, y: terrain.height(x, z), m: new THREE.Matrix4().makeRotationY(Math.atan2(-dx, -dz)).setPosition(x, terrain.height(x, z), z), way: [dx, dz] };
};

const walled = (x, z) => [-0.4, 0, 0.4].some((a) => [-0.4, 0, 0.4].some((b) => landLift(x + a, z + b) > 0));

test('round the whole track it lies on the ground, from the bumper on', () => {
  const beam = new LampBeam(new THREE.MeshBasicMaterial(), 7, 17, (x, z) => terrain.height(x, z));
  let off = 0, sum = 0, n = 0;
  for (let s = 0; s < loop.long; s += 2) {
    const { x, y, z, m, way } = place(s);
    beam.lay(m, 1.05, 1);
    const p = beam.mesh.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      if (walled(p[i] + x, p[i + 2] + z)) continue; // (against the big landing's upright logs it climbs them)
      const e = Math.abs(p[i + 1] + y - 0.05 - terrain.height(p[i] + x, p[i + 2] + z));
      off = Math.max(off, e);
      sum += e;
      n++;
      assert.ok(p[i] * way[0] + p[i + 2] * way[1] > 1.04, 'nothing under or behind it');
    }
  }
  assert.ok(sum / n < 0.01 && off < 0.35, `${(100 * sum / n).toFixed(2)} cm off the ground, ${(100 * off).toFixed(0)} at most, at a lip`);
});

test('the flat is lit evenly, a slope that faces the lamps more, the ground behind a crest hardly', () => {
  const lit = (ground) => {
    const beam = new LampBeam(new THREE.MeshBasicMaterial(), 7, 17, ground);
    beam.lay(new THREE.Matrix4(), 1, 0.8);
    const { position, bright } = beam.mesh.geometry.attributes, near = (d) => [...bright.array].filter((_, i) => Math.abs(-position.array[i * 3 + 2] - d) < 0.4);
    return (d) => near(d).reduce((a, b) => a + b, 0) / near(d).length;
  };
  const flat = lit(() => 0), hump = lit((x, z) => 0.5 * Math.max(0, 1 - Math.abs(-z - 7) / 2)); // half a metre high, 7 m ahead
  for (const d of [2, 5, 9, 14]) assert.ok(Math.abs(flat(d) - 0.8) < 0.01, `${d} m: ${flat(d)}`);
  assert.ok(hump(6) > 1, `its near side ${hump(6).toFixed(2)}`);
  assert.ok(hump(8.2) < 0.12, `its far side ${hump(8.2).toFixed(2)}`);
  assert.ok(Math.abs(hump(3.5) - 0.8) < 0.05, 'before it as ever');
});

test('off the ground its light comes down further on; unlit it is not drawn', () => {
  const beam = new LampBeam(new THREE.MeshBasicMaterial(), 7, 17, () => 0), first = (y) => (beam.lay(new THREE.Matrix4().setPosition(0, y, 0), 1, 1), -beam.mesh.geometry.attributes.position.array[2]);
  assert.equal(beam.mesh.visible, false);
  assert.ok(Math.abs(first(0) - 1) < 1e-6 && first(1) > 2.4);
});

test('a quad at 11 m/s asks for some twenty new heights a frame, standing still for none', () => {
  let asked = 0;
  const beam = new LampBeam(new THREE.MeshBasicMaterial(), 7, 17, () => (asked++, 0));
  for (let i = 0; i < 60; i++) beam.lay(new THREE.Matrix4().setPosition(0, 0, 0), 1, 1);
  const start = asked;
  assert.ok(start < 900, `${start} as they go on`);
  for (let i = 1; i <= 60; i++) beam.lay(new THREE.Matrix4().setPosition(0, 0, (-11 * i) / 60), 1, 1);
  assert.ok((asked - start) / 60 < 25, `${((asked - start) / 60).toFixed(1)} a frame`);
  assert.ok(new Heights((x, z) => x + 2 * z).get(3.3, -7.7, 0) + 12.1 < 1e-5);
});
