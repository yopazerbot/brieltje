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
  assert.equal(material.lampSpots.value.length, SLOTS * 4);
  setLampSpots(lamps, new THREE.Vector3(500, 1.7, 0), 1);
  assert.ok(material.lampSpots.value.every((v) => v === 0), 'out of reach: every slot empty');
});
