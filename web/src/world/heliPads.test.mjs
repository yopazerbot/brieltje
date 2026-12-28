// The helicopters' pad on the ground (world/heliPads.ts): a slab one sees as round, its pictures in metres, its joints from Medium up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HELIS = JSON.parse(readFileSync(new URL('../../shared/heli.json', import.meta.url), 'utf8'));
const source = readFileSync(new URL('./heliPads.ts', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '').replaceAll('export ', '');
const { slab, groundPads, pavePads } = new Function('THREE', 'mergeGeometries', 'HELIS', `${stripTypeScriptTypes(source)}; return { slab, groundPads, pavePads };`)(THREE, mergeGeometries, HELIS);

test('the slab: round to the eye, a side into the grass, its pictures in metres', () => {
  const g = slab(5), p = g.getAttribute('position'), uv = g.getAttribute('uv');
  const rim = [];
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    assert.ok(p.getY(i) <= 1e-6 && p.getY(i) > -0.13 && r < 5.0001);
    if (p.getY(i) > -1e-6 && r > 4.99) rim.push(Math.atan2(p.getZ(i), p.getX(i)));
  }
  rim.sort((a, b) => a - b);
  const gap = Math.max(...rim.slice(1).map((a, i) => a - rim[i]));
  assert.ok(5 * (1 - Math.cos(gap / 2)) < 0.003, `the longest straight piece lies ${(5000 * (1 - Math.cos(gap / 2))).toFixed(1)} mm inside the circle`);
  g.computeBoundingBox();
  assert.ok(Math.max(...Array.from({ length: 97 }, (_, i) => Math.abs(uv.getX(i)))) > 4.9, 'a picture of 2 m lies five times across it');
  assert.ok(g.index.count / 3 < 400, 'light enough for a phone');
});

test('from Medium up: every marked pad in the concrete it is given, with joints clear of the yellow ring', () => {
  const pads = groundPads(() => 0), marked = HELIS.pads.filter((s) => s.marked).length;
  assert.ok(marked && pads.children.length === marked);
  const plain = pads.children[0].children.length, concrete = new THREE.MeshStandardMaterial();
  pavePads(pads, concrete);
  for (const pad of pads.children) {
    const own = pad.children.find((o) => o.name === 'pad slab');
    assert.equal(own.material, concrete);
    assert.equal(pad.children.length, plain, 'the paint stays as it was');
    const at = own.children[0].geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const r = Math.hypot(at.getX(i), at.getZ(i));
      assert.ok(r > 2.5 && r < 5.001, `a joint at ${r.toFixed(3)} m`);
    }
  }
});
