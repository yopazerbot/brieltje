// node --test src/world/drawAhead.test.mjs (in web/): what is drawn once ahead of play, and how much at a time
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Handful, samples } from './drawAhead.ts';

/** three's bookkeeping, as far as samples looks at it: a material's program, ready or not. */
const books = (programs) => ({ get: (o) => (programs.has(o) ? { currentProgram: programs.get(o) } : {}) });
const box = new THREE.BoxGeometry();
const material = (map = null) => new THREE.MeshStandardMaterial({ map });

test('one mesh for each kind of thing, and each picture once', () => {
  const picture = new THREE.Texture();
  const [a, b] = [material(picture), material(picture)];
  const programs = new Map([[a, { id: 1 }], [b, { id: 2 }]]);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(box, a), new THREE.Mesh(box, a), new THREE.Mesh(box, b));
  const got = samples(scene, books(programs), new Set());
  assert.equal(got.meshes.length, 2);
  assert.deepEqual(got.textures, [picture]);
});

test('what was drawn is not drawn again, and a program that is still being made waits for the next look', () => {
  const a = material();
  let ready = false;
  const programs = new Map([[a, { id: 1, isReady: () => ready }]]);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(box, a));
  const had = new Set();
  assert.equal(samples(scene, books(programs), had).meshes.length, 0);
  ready = true;
  assert.equal(samples(scene, books(programs), had).meshes.length, 1);
  assert.equal(samples(scene, books(programs), had).meshes.length, 0);
});

test('hidden things count too, unless a lamp stands under them', () => {
  const [a, b] = [material(), material()];
  const programs = new Map([[a, { id: 1 }], [b, { id: 2 }]]);
  const scene = new THREE.Scene();
  const hidden = new THREE.Group();
  hidden.visible = false;
  const seen = new THREE.Mesh(box, a);
  hidden.add(seen);
  const lit = new THREE.Group();
  lit.visible = false;
  lit.add(new THREE.PointLight(), new THREE.Mesh(box, b));
  scene.add(hidden, lit);
  assert.deepEqual(samples(scene, books(programs), new Set()).meshes, [seen]);
});

test('the trees behind you, with no copies in view, are drawn as well; ones that can have none are not', () => {
  const a = material();
  const programs = new Map([[a, { id: 1 }]]);
  const behind = new THREE.InstancedMesh(box, a, 5);
  behind.count = 0;
  const empty = new THREE.InstancedMesh(box, a, 0);
  const scene = new THREE.Scene();
  scene.add(empty, behind);
  assert.deepEqual(samples(scene, books(programs), new Set()).meshes, [behind]);
});

test('everything goes once, however many go at a time', () => {
  const hand = new Handful(2);
  const got = [];
  for (const some of hand.of([1, 2, 3, 4, 5, 6, 7])) {
    got.push(...some);
    hand.size = 3;
  }
  assert.deepEqual(got, [1, 2, 3, 4, 5, 6, 7]);
});

test('quick ones make the next handful bigger, slow ones smaller, never none', async () => {
  const hand = new Handful(2);
  await hand.time(async () => undefined);
  assert.equal(hand.size, 4);
  for (let i = 0; i < 4; i++) await hand.time(() => new Promise((r) => setTimeout(r, 75)));
  assert.equal(hand.size, 1);
});
