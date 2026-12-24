import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { isVeil, setSoftCuts, softCut } from './softCut.ts';

test('a cut follows the preset, made before the switch or after it', () => {
  const early = softCut(new THREE.MeshStandardMaterial({ alphaTest: 0.5 }));
  assert.equal(early.alphaToCoverage, false);
  setSoftCuts(true);
  const late = softCut(new THREE.MeshStandardMaterial({ alphaTest: 0.5 }));
  assert.ok(early.alphaToCoverage && late.alphaToCoverage);
  setSoftCuts(false);
  assert.ok(!early.alphaToCoverage && !late.alphaToCoverage);
});

test('a veil is blended while the edges are soft, and a plain cut-out again after', () => {
  const wire = softCut(new THREE.MeshStandardMaterial({ alphaTest: 0.5 }), 'veil');
  assert.ok(isVeil(wire) && !wire.transparent);
  setSoftCuts(true);
  assert.ok(wire.transparent && !wire.depthWrite && 'CUT_VEIL' in wire.defines && wire.alphaTest === 0.5); // its shadow is still cut at alphaTest
  setSoftCuts(false);
  assert.ok(!wire.transparent && wire.depthWrite && !('CUT_VEIL' in wire.defines));
});

test("three's shaders still take their cut from the piece replaced here", () => {
  assert.match(THREE.ShaderLib.standard.fragmentShader, /#include <alphatest_fragment>/);
  assert.match(THREE.ShaderChunk.alphatest_fragment, /CUT_VEIL/);
});
