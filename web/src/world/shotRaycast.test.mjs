import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import * as THREE from 'three';
// The page's module and the tree it shares with its worker, as one piece of plain JavaScript.
const read = (name) => stripTypeScriptTypes(readFileSync(new URL(name, import.meta.url), 'utf8').replace(/^import .*;\n/gm, '').replaceAll('export ', '').replaceAll('import.meta.url', '"file:///"'));
const { prepareShotMesh, prepareShotRaycasts, wholeShotTree } = new Function('THREE', 'Worker', `${read('./shotTree.ts')}; ${read('./shotRaycast.ts')}; return { prepareShotMesh, prepareShotRaycasts, wholeShotTree };`)(THREE, class {
  // A worker that answers with what world/shotWorker.ts would: the message copied, its buffers handed over.
  constructor() { this.fails = globalThis.brokenWorker; }
  postMessage(m, transfer) {
    const data = structuredClone(m, { transfer });
    setTimeout(() => (this.fails ? this.onerror() : this.onmessage({ data: wholeShotTree(data) })), 0);
  }
  terminate() {}
});

test('from the worker the same hits, the mesh its own numbers still; made on the page when the worker fails', async () => {
  for (const broken of [false, true]) {
    globalThis.brokenWorker = broken;
    const root = new THREE.Group();
    const plain = new THREE.Mesh(new THREE.TorusKnotGeometry(8, 2, 200, 24), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    // The same shape in whole numbers, interleaved with others, as the compressed models have it.
    const from = plain.geometry.getAttribute('position');
    const packed = new Int16Array(from.count * 4);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < 3; k++) packed[i * 4 + k] = Math.round((from.getComponent(i, k) / 12) * 32767);
    const small = new THREE.BufferGeometry().setIndex(plain.geometry.index.clone());
    small.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(packed, 4), 3, 0, true));
    const quantized = new THREE.Mesh(small, plain.material);
    quantized.scale.setScalar(12);
    root.add(plain, quantized);
    root.updateMatrixWorld(true);
    const rays = Array.from({ length: 40 }, (_, i) => new THREE.Raycaster(new THREE.Vector3(i / 2 - 10, 3, 30), new THREE.Vector3(0.01 * i - 0.2, -0.05, -1).normalize()));
    const seen = (mesh) => rays.map((r) => r.intersectObject(mesh, false).map((h) => [h.faceIndex, h.distance]));
    const before = [seen(plain), seen(quantized)];
    assert.ok(before[1].flat().length > 20);
    await prepareShotRaycasts(root, async () => 50);
    assert.notEqual(plain.raycast, THREE.Mesh.prototype.raycast);
    assert.notEqual(quantized.raycast, THREE.Mesh.prototype.raycast);
    assert.equal(packed.length, from.count * 4);
    const sorted = (list) => list.map((hits) => hits.sort((a, b) => a[1] - b[1] || a[0] - b[0]));
    assert.deepEqual([seen(plain), seen(quantized)].map(sorted), before.map(sorted));
  }
});

test('indexed and non-indexed static map searches preserve every hit and surface detail', () => {
  for (const indexed of [true, false]) {
    const base = new THREE.BoxGeometry(20, 12, 30, 24, 16, 24);
    const geometry = indexed ? base : base.toNonIndexed();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.position.set(100, 8, -25);
    mesh.rotation.set(.2, .6, -.1);
    mesh.scale.set(1.5, .7, 2);
    mesh.updateMatrixWorld(true);
    const original = mesh.raycast;
    const rays = [];
    for (let i = 0; i < 50; i++) {
      const origin = new THREE.Vector3(70 + i * 1.3, 3 + i % 12, 50);
      const direction = new THREE.Vector3(100 + i % 15 - 7, 8, -25).sub(origin).normalize();
      const ray = new THREE.Raycaster(origin, direction, i % 3 ? 0 : 5, i % 4 ? 200 : 10);
      rays.push(ray);
    }
    const describe = (ray) => ray.intersectObject(mesh, false).map(h => ({
      distance: h.distance, point: h.point.toArray(), normal: h.normal.toArray(), uv: h.uv.toArray(),
      face: h.face, faceIndex: h.faceIndex, originalObject: h.object === mesh,
    })).sort((a, b) => a.distance - b.distance || a.faceIndex - b.faceIndex);
    const expected = rays.map(describe);
    assert.equal(prepareShotMesh(mesh), true);
    assert.notEqual(mesh.raycast, original);
    assert.deepEqual(rays.map(describe), expected);
    const fast = mesh.raycast;
    for (const [start, count] of [[60, 6000], [0, 0], [900, 12000], [0, Infinity]]) {
      geometry.setDrawRange(start, count);
      const actual = rays.map(describe);
      mesh.raycast = original;
      assert.deepEqual(rays.map(describe), actual);
      mesh.raycast = fast;
    }
    mesh.position.x += 3;
    mesh.updateMatrixWorld(true);
    const accelerated = rays.map(describe);
    mesh.raycast = original;
    assert.deepEqual(rays.map(describe), accelerated);
  }
});

test('animated, instanced and custom geometries keep their own raycasts', () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1, 24, 24, 24);
  for (const mesh of [new THREE.SkinnedMesh(geometry), new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(), 1)]) {
    const original = mesh.raycast;
    assert.equal(prepareShotMesh(mesh), false);
    assert.equal(mesh.raycast, original);
  }
  const mesh = new THREE.Mesh(geometry);
  mesh.raycast = () => {};
  assert.equal(prepareShotMesh(mesh), false);
});
