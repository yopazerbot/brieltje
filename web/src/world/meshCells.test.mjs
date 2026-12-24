import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { inCells } from './meshCells.ts';

/** Triangles of 1 m, one every 10 m along x, in packed positions on a scaled node as the street models have them. */
function row(n, interleaved = false) {
  const half = (n * 10) / 2;
  const raw = [];
  for (let i = 0; i < n; i++) for (const [x, y, z] of [[0, 0, 0], [1, 0, 0], [0, 1, 1]]) raw.push(((i * 10 + x - half) / half) * 32767, (y / 2) * 32767, (z / 2) * 32767);
  const g = new THREE.BufferGeometry();
  if (interleaved) {
    const four = new Int16Array(n * 3 * 4);
    for (let i = 0; i < n * 3; i++) for (let c = 0; c < 3; c++) four[i * 4 + c] = raw[i * 3 + c];
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(four, 4), 3, 0, true));
  } else g.setAttribute('position', new THREE.BufferAttribute(Int16Array.from(raw), 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from({ length: n * 9 }, (_, i) => Math.floor(i / 9)), 3, true));
  g.setIndex([...Array(n * 3).keys()]);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  mesh.name = 'mh_detail_e';
  mesh.position.set(half, 0, 0);
  mesh.scale.set(half, 2, 2);
  return mesh;
}
const world = (mesh, i) => {
  mesh.updateMatrix();
  return new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.matrix);
};

for (const interleaved of [false, true]) {
  test(`a long mesh comes in pieces that hold all of it, in place${interleaved ? ' (interleaved)' : ''}`, () => {
    const pieces = inCells(row(66, interleaved), 90);
    assert.equal(pieces.length, 8);
    assert.equal(pieces.reduce((t, m) => t + m.geometry.index.count / 3, 0), 66);
    const xs = [];
    for (const m of pieces) {
      assert.equal(m.name, 'mh_detail_e');
      m.geometry.computeBoundingSphere();
      assert.ok(m.geometry.boundingSphere.radius < 50, 'a piece is about its cell');
      for (let t = 0; t < m.geometry.index.count; t += 3) {
        const i = m.geometry.index.getX(t);
        const x = world(m, i).x;
        xs.push(Math.round(x));
        assert.equal(m.geometry.attributes.color.array[i * 3], Math.round(x / 10), 'each keeps its own colour');
      }
    }
    assert.deepEqual(xs.sort((a, b) => a - b), Array.from({ length: 66 }, (_, i) => i * 10));
  });
}

test('a mesh within one cell stays as it is', () => {
  const mesh = row(5);
  assert.deepEqual(inCells(mesh, 90), [mesh]);
});
