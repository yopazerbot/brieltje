// What the start asks shaders for (askedOnce.ts): each material once for each kind of thing it is on, and again when it changed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { AskedOnce, kindOf, lightOf } from './askedOnce.ts';

const box = () => new THREE.BoxGeometry(1, 1, 1);

test('the same material on the same kind of thing is asked for once', () => {
  const once = new AskedOnce(() => false);
  const mat = new THREE.MeshStandardMaterial();
  const root = new THREE.Group().add(new THREE.Mesh(box(), mat), new THREE.Mesh(box(), mat));
  assert.equal(once.take(root, 'day').fresh.length, 1);
  const again = once.take(root, 'day');
  assert.equal(again.fresh.length, 0);
  assert.deepEqual([...again.known], [mat]); // still waited for
  root.add(new THREE.InstancedMesh(box(), mat, 3));
  assert.equal(once.take(root, 'day').fresh.length, 1); // copies: another shader
  assert.equal(once.take(root, 'night').fresh.length, 2); // other lights: all of them again
});

test('a material that changed is asked for again, with or without needsUpdate', () => {
  const once = new AskedOnce(() => false);
  const mat = new THREE.MeshStandardMaterial();
  const root = new THREE.Group().add(new THREE.Mesh(box(), mat));
  const fresh = () => once.take(root, 'day').fresh.length;
  assert.equal(fresh(), 1);
  mat.needsUpdate = true;
  assert.equal(fresh(), 1);
  mat.onBeforeCompile = () => {};
  assert.equal(fresh(), 1);
  mat.map = new THREE.Texture();
  assert.equal(fresh(), 1);
  mat.defines = { ...mat.defines, DEEP: 1 };
  assert.equal(fresh(), 1);
  mat.customProgramCacheKey = () => 'mine';
  assert.equal(fresh(), 1);
  mat.side = THREE.DoubleSide;
  assert.equal(fresh(), 1);
  assert.equal(fresh(), 0);
});

test('a material three let go of is asked for anew', () => {
  let gone = false;
  const once = new AskedOnce(() => gone);
  const root = new THREE.Mesh(box(), new THREE.MeshStandardMaterial());
  assert.equal(once.take(root, 'day').fresh.length, 1);
  gone = true;
  assert.equal(once.take(root, 'day').fresh.length, 1);
});

test('one new material of several is enough, and what has none is passed over', () => {
  const once = new AskedOnce(() => false);
  const [a, b] = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  const root = new THREE.Group().add(new THREE.Mesh(box(), a), new THREE.Mesh(box(), [a, b]), new THREE.Mesh(box(), null));
  assert.equal(once.take(root, 'day').fresh.length, 2);
  assert.equal(once.take(root, 'day').fresh.length, 0);
});

test('what of a thing itself counts: copies, colours, a skeleton, its corners\' numbers', () => {
  const mat = new THREE.MeshBasicMaterial();
  const plain = new THREE.Mesh(box(), mat);
  const coloured = new THREE.Mesh(box().setAttribute('color', new THREE.BufferAttribute(new Float32Array(72), 3)), mat);
  const clear = new THREE.Mesh(box().setAttribute('color', new THREE.BufferAttribute(new Float32Array(96), 4)), mat);
  const bare = new THREE.Mesh(box().deleteAttribute('normal'), mat);
  const copies = new THREE.InstancedMesh(box(), mat, 2);
  const own = new THREE.InstancedMesh(box(), mat, 2);
  own.setColorAt(0, new THREE.Color());
  const kinds = [plain, coloured, clear, bare, copies, own, new THREE.SkinnedMesh(box(), mat)].map(kindOf);
  assert.equal(new Set(kinds).size, kinds.length);
  assert.equal(kindOf(new THREE.Mesh(box(), mat)), kinds[0]);
});

test('the scene\'s lights, fog and sky are part of it', () => {
  const renderer = { getRenderTarget: () => null, shadowMap: { enabled: true, type: 1 }, toneMapping: 0, localClippingEnabled: false };
  const camera = new THREE.PerspectiveCamera();
  const scene = new THREE.Scene();
  const said = () => lightOf(renderer, scene, scene, camera);
  const seen = new Set([said()]);
  const lamp = new THREE.PointLight();
  scene.add(lamp);
  seen.add(said());
  lamp.castShadow = true;
  seen.add(said());
  scene.fog = new THREE.FogExp2('#fff', 0.01);
  seen.add(said());
  assert.equal(seen.size, 4);
  lamp.visible = false;
  scene.fog = null;
  assert.ok(seen.has(said()));
});
