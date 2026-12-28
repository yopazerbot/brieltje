// A model painted by its joints (world/paint.ts): in one mesh (the horses) every corner goes where its joint takes it, as with
// a mesh per joint; its copies share the shapes, each with its own colours and joints.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { paintJoints, paintWhole, repainted } from './paint.ts';

const JOINTS = ['Body', 'Neck', 'Head', 'Bit', 'Tail'];
/** Two materials and five joints, the Tail and the Bit meshes themselves, the others holding theirs. */
function model() {
  const coat = Object.assign(new THREE.MeshStandardMaterial({ color: '#804020' }), { name: 'Coat' }), dark = Object.assign(new THREE.MeshStandardMaterial({ color: '#101010' }), { name: 'Dark' });
  const node = (name, x, y, z, ...parts) => {
    const g = Object.assign(new THREE.Group(), { name });
    g.position.set(x, y, z);
    return parts.length ? g.add(...parts) : g;
  };
  const box = (m, w, h, d, y = 0) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, y, 0), m);
  const tail = Object.assign(box(dark, 0.1, 0.8, 0.1, -0.4), { name: 'Tail' }), bit = Object.assign(box(dark, 0.2, 0.05, 0.05), { name: 'Bit' });
  tail.position.set(0, 0.2, -1);
  bit.position.set(0, -0.1, 0.3);
  const head = node('Head', 0, 0.9, 0.1, box(coat, 0.3, 0.3, 0.7), box(dark, 0.1, 0.1, 0.1, 0.2), bit), neck = node('Neck', 0, 0.4, 0.9, box(coat, 0.3, 1, 0.3, 0.4), head);
  neck.rotation.x = 0.3;
  return new THREE.Group().add(node('Body', 0, 1.2, 0, box(coat, 0.6, 0.7, 2), neck, tail));
}
/** The corners of what is drawn of `root`, where they are, as text, each once. */
function corners(root) {
  root.updateMatrixWorld(true);
  const out = new Set(), v = new THREE.Vector3(), layers = new THREE.Layers();
  root.traverse((o) => {
    if (!o.isMesh || !o.layers.test(layers) || !o.geometry.attributes.position) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    const { position, color } = o.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
      v.applyMatrix4(o.matrixWorld);
      out.add([...v.toArray(), color.getX(i)].map((n) => (Math.round(n * 1000) / 1000 + 0).toFixed(3)).join());
    }
  });
  return [...out].sort();
}
const pose = (root) => {
  root.position.set(3, 0.5, -2);
  root.rotation.y = 0.8;
  for (const [n, x, z] of [['Body', 0.1, 0.05], ['Neck', 0.9, 0], ['Head', -0.6, 0.2], ['Tail', 0.5, -0.3]]) root.getObjectByName(n).rotation.set(x, 0, z);
  return root;
};

test('in one mesh every corner goes where its joint takes it, as with a mesh per joint', () => {
  const each = model(), whole = model();
  paintJoints(each, JOINTS);
  paintWhole(whole, JOINTS, ['Bit']);
  const copy = repainted(whole, {});
  assert.deepEqual(corners(copy), corners(each));
  assert.deepEqual(corners(pose(copy)), corners(pose(each)));
  const drawn = [];
  copy.traverse((o) => o.isMesh && o.layers.mask && o.geometry.attributes.position && drawn.push(o.parent.name));
  assert.deepEqual(drawn.sort(), ['', 'Bit'], 'one mesh, and the one that hides by itself');
});

test('its copies: the shapes shared, colours by material, and joints of their own', () => {
  const root = model();
  paintWhole(root, JOINTS, ['Bit']);
  const [a, b] = ['#ffffff', '#000000'].map((Coat) => repainted(root, { Coat })), mesh = (r) => r.getObjectByProperty('isSkinnedMesh', true);
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) assert.equal(mesh(a).geometry.attributes[name], mesh(b).geometry.attributes[name]);
  assert.equal(mesh(a).geometry.index, mesh(b).geometry.index);
  const tones = (r) => new Set(Array.from(mesh(r).geometry.attributes.color.array, (n) => n.toFixed(3)));
  const dark = new THREE.Color('#101010').r.toFixed(3);
  assert.deepEqual([...tones(a)].sort(), [dark, '1.000'].sort());
  assert.deepEqual([...tones(b)].sort(), [dark, '0.000'].sort());
  const still = corners(b);
  pose(a);
  assert.deepEqual(corners(b), still);
  // Wherever its joints go it is not taken for out of the picture.
  const round = mesh(a).boundingSphere, v = new THREE.Vector3();
  mesh(a).skeleton.update();
  for (let i = 0; i < mesh(a).geometry.attributes.position.count; i++) {
    mesh(a).applyBoneTransform(i, v.fromBufferAttribute(mesh(a).geometry.attributes.position, i));
    assert.ok(v.distanceTo(round.center) <= round.radius, `${v.toArray()}`);
  }
});
