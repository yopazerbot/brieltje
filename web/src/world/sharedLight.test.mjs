// The lamps' and the clouds' numbers reach every material: three.js hands a material a copy of its shader's uniforms,
// and only a Float32Array goes through that copy as the same one (vectors in a list were copied, until 23 Dec 2026).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

const { patchLampLight, setLampSpots, SLOTS } = await import('./lampLight.ts');
patchLampLight(new THREE.Color(1, 0.8, 0.5));

test('a lamp set after a material was built is in that material', () => {
  const material = THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms);
  const lamps = [{ x: 3, y: 6, z: 0, strength: 50 }, { x: 0, y: 6, z: 9, strength: 50 }];
  setLampSpots(lamps, new THREE.Vector3(0, 1.7, 0), 1);
  assert.deepEqual([...material.lampSpots.value.slice(0, 7)].map(Math.round), [3, 6, 0, 50, 0, 6, 9]);
  assert.equal(material.lampSpots.value.length, (SLOTS + 2) * 4); // the floodlights' eight after the slots
  setLampSpots(lamps, new THREE.Vector3(500, 1.7, 0), 1);
  assert.ok(material.lampSpots.value.every((v) => v === 0), 'out of reach: every slot empty');
});

test('the floodlights stand after the lamps, and stay when those change', async () => {
  const { lampSpots, setFlood } = await import('./lampLight.ts');
  const pitch = { x: -350, y: -5, z: -1200, way: [0.6, 0.8], half: [50, 30] };
  setFlood(pitch, 4);
  setLampSpots([{ x: 0, y: 6, z: 0, strength: 50 }], new THREE.Vector3(500, 1.7, 0), 1);
  assert.deepEqual([...lampSpots.value.slice(SLOTS * 4)].map((v) => +v.toFixed(2)), [-350, -5, -1200, 4, 0.6, 0.8, 50, 30]);
  setFlood(pitch, 0);
  assert.equal(lampSpots.value[SLOTS * 4 + 3], 0);
});

test('no place in the lamps\' array is read past the end of the empty one a house with its own light takes instead', async () => {
  const { noLamps } = await import('./lampLight.ts');
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const [, long, again, all] = /^const vec4 none\[ (\d+) \] = vec4\[ (\d+) \]\( (.*) \);$/.exec(noLamps('none'));
  assert.equal(long, again);
  assert.equal(all.split('vec4').length - 1, +long);
  const read = [...chunk.matchAll(/lampSpots\[ (\d+) \]/g)].map((m) => +m[1]);
  assert.ok(read.length > 2 && Math.max(...read) < +long, `reads ${Math.max(...read)} of ${long}`);
  assert.equal(+long * 4, THREE.ShaderLib.standard.uniforms.lampSpots.value.length);
});

test('a lamp that is out takes no slot from one that is on', async () => {
  const { lampSpots } = await import('./lampLight.ts');
  const out = Array.from({ length: SLOTS + 1 }, (_, i) => ({ x: i, y: 6, z: 0, strength: 0 }));
  setLampSpots([...out, { x: 0, y: 6, z: 20, strength: 50 }], new THREE.Vector3(0, 1.7, 0), 1);
  assert.deepEqual([...lampSpots.value.slice(0, 8)].map(Math.round), [0, 6, 20, 50, 0, 0, 0, 0]);
});

test('the ground takes the lamps\' light in the materials, and the pools know how much of it', async () => {
  const { LAMP_SHARE, lampSpots } = await import('./lampLight.ts');
  assert.equal((THREE.ShaderChunk.lights_pars_begin.match(/float lampFall\(/g) ?? []).length, 1);
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /lampFall\(/);
  assert.match(LAMP_SHARE, /lampSpots/);
  // A lamp's weight in the slots over its full strength is what the pools leave out: whole under the lamp, less far off.
  const lamp = { x: 0, y: 7, z: 0, strength: 49 };
  const share = (at, on) => { setLampSpots([lamp], new THREE.Vector3(at, 1.7, 0), on); return lampSpots.value[3] / (on * lamp.strength); };
  assert.equal(Math.round(share(5, 1.8) * 100), 100);
  assert.ok(share(38, 1.8) > 0 && share(38, 1.8) < 0.6);
  assert.equal(share(60, 1.8), 0);
});
