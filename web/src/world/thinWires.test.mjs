import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const { wireGeometry } = await import('./thinWires.ts');

test('every corner of a wire knows its way out from the middle', () => {
  const pts = [new THREE.Vector3(0, 9, 0), new THREE.Vector3(12, 8.6, 5), new THREE.Vector3(24, 9, 10)];
  const g = wireGeometry(pts, 0.028);
  const at = g.getAttribute('position');
  const out = g.getAttribute('wireOut');
  assert.equal(at.count, 48); // two pieces of a box each
  const a = new THREE.Vector3();
  const o = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    a.fromBufferAttribute(at, i);
    o.fromBufferAttribute(out, i);
    assert.ok(Math.abs(o.length() - 0.014 * Math.SQRT2) < 1e-5, 'half the thickness, to the corner');
    const mid = a.clone().sub(o);
    assert.ok(Math.min(...pts.map((p) => p.distanceTo(mid))) < 1e-5, 'the middle is on the line');
  }
});
