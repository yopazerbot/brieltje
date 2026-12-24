import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { leafShutter, shutterKind } from './shutters.ts';

// Leaf shutters beside a window (world/shutters.ts): every piece stays within the leaf and off the wall.
const seen = [];
const make = {
  lean: false,
  face: (at, d, n, w, h) => (seen.push({ at: at.clone(), w, h, t: 0 }), new THREE.BufferGeometry()),
  box: (at, d, n, w, h, t) => (seen.push({ at: at.clone(), w, h, t }), new THREE.BufferGeometry()),
};

test('half the houses have boards, the others slats or panels', () => {
  assert.deepEqual([0, 0.49, 0.5, 0.79, 0.8, 0.99].map(shutterKind), ['boards', 'boards', 'slats', 'slats', 'panels', 'panels']);
});

test('every piece lies within the leaf, in front of the wall, no thicker than 8 cm', () => {
  const at = new THREE.Vector3(10, 2, -5);
  const d = new THREE.Vector3(0, 0, 1);
  const n = new THREE.Vector3(-1, 0, 0);
  for (const [kind, lean] of ['boards', 'slats', 'panels'].flatMap((k) => [[k, false], [k, true]])) {
    make.lean = lean;
    for (const [w, h] of [[0.3, 0.7], [0.9, 1.9]]) {
      seen.length = 0;
      const parts = leafShutter(make, kind, at, d, n, w, h, new THREE.Color('#5a3d2b'), 1, () => 0.5);
      assert.equal(parts.length, seen.length);
      for (const p of seen) {
        const along = p.at.clone().sub(at).dot(d);
        const out = p.at.clone().sub(at).dot(n);
        assert.ok(Math.abs(p.at.y - at.y) + p.h / 2 <= h / 2 + 1e-6, `${kind} ${w}x${h}: too high`);
        assert.ok(Math.abs(along) + p.w / 2 <= w / 2 + 0.12, `${kind} ${w}x${h}: too wide`); // the hinges on a narrow leaf
        assert.ok(out - p.t / 2 > 0.005 && out + p.t / 2 < 0.08, `${kind}: ${out}`);
      }
    }
  }
});

test('a phone gets fewer pieces', () => {
  const count = (kind, lean) => leafShutter({ ...make, lean }, kind, new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), 0.6, 1.3, new THREE.Color(), 1, () => 0).length;
  for (const kind of ['boards', 'slats', 'panels']) assert.ok(count(kind, true) < count(kind, false), kind);
});
