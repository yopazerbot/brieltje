// The dark inside of the hand-made houses (world/wallBacks.ts). Run: node --test src/world/wallBacks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { darkBacks } from './wallBacks.ts';

test('a wall shows its back dark, throws the shadow it threw and is no roof to stand on', () => {
  const m = new THREE.MeshStandardMaterial();
  let own = 0;
  m.onBeforeCompile = () => own++;
  const key = m.customProgramCacheKey();
  darkBacks(m, 'nb_brick');
  darkBacks(m, 'nb_brick');
  assert.equal(m.side, THREE.DoubleSide);
  assert.equal(m.shadowSide, THREE.BackSide);
  assert.equal(m.userData.darkBack, true);
  assert.notEqual(m.customProgramCacheKey(), key);
  const shader = { fragmentShader: THREE.ShaderLib.standard.fragmentShader, vertexShader: '', uniforms: {} };
  m.onBeforeCompile(shader, null);
  assert.equal(own, 1, 'what the material did before is still done');
  assert.equal(shader.fragmentShader.split('gl_FrontFacing ) {').length, 2, 'once');
  assert.ok(shader.fragmentShader.indexOf('uniform vec3 diffuse;') < shader.fragmentShader.indexOf('wbAir'));
});

test('ground, hedges and what already has two sides stay as they were', () => {
  for (const t of ['pavers', 'gravel', 'hedge']) {
    const m = new THREE.MeshStandardMaterial();
    darkBacks(m, t);
    assert.equal(m.side, THREE.FrontSide);
  }
  const both = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  darkBacks(both, 'plaster');
  assert.equal(both.userData.darkBack, undefined);
});
