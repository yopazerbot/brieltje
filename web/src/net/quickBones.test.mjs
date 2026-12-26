import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { quick, posing } from './quickBones.ts';

/** The same figure twice: `a` as three.js has it, `b` with quick bones. Something plain hangs from a bone of each, as a hat does. */
function twins(seed, bones = 40) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const pair = (make) => [make(), make()];
  const [sceneA, sceneB] = pair(() => new THREE.Scene());
  const [heldA, heldB] = pair(() => new THREE.Group());
  sceneA.add(heldA), sceneB.add(heldB);
  const all = [[heldA, heldB]];
  const parts = [[heldA, heldB]];
  for (let i = 0; i < bones; i++) {
    const plain = i % 9 === 8; // a hat, a mug
    const [a, b] = pair(() => (plain ? new THREE.Group() : i < 2 ? new THREE.Group() : new THREE.Bone()));
    const k = Math.floor(rand() * parts.length);
    const [pa, pb] = parts[i < 6 ? parts.length - 1 : k];
    pa.add(a), pb.add(b);
    all.push([a, b]);
    if (!plain) parts.push([a, b]), quick(b);
    const at = [rand() - 0.5, rand() - 0.5, rand() - 0.5], turn = new THREE.Quaternion(rand() - 0.5, rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    for (const o of [a, b]) o.position.fromArray(at), o.quaternion.copy(turn), i === 3 && o.scale.setScalar(0.01);
  }
  return { sceneA, sceneB, all, parts, rand };
}
const same = (a, b, what) => assert.deepEqual([...b.matrixWorld.elements].map((v) => v + 0), [...a.matrixWorld.elements].map((v) => v + 0), what);

test('whatever is asked for, in whatever order, is where three.js has it, to the last digit', () => {
  for (const seed of [3, 11, 29, 47]) {
    const { sceneA, sceneB, all, parts, rand } = twins(seed);
    const [qa, qb] = [new THREE.Quaternion(), new THREE.Quaternion()], [va, vb] = [new THREE.Vector3(), new THREE.Vector3()];
    sceneA.updateMatrixWorld(true), sceneB.updateMatrixWorld(true);
    for (let i = 0; i < 1500; i++) {
      const [a, b] = all[Math.floor(rand() * all.length)], what = rand();
      if (what < 0.35) {
        const turn = new THREE.Quaternion(rand() - 0.5, rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
        a.quaternion.copy(turn), b.quaternion.copy(turn);
      } else if (what < 0.45) {
        const x = rand();
        a.position.x = x, b.position.x = x;
      } else if (what < 0.5) {
        const k = 0.5 + rand();
        a.scale.setScalar(k), b.scale.setScalar(k);
      } else if (what < 0.75) {
        assert.deepEqual(b.getWorldQuaternion(qb).toArray(), a.getWorldQuaternion(qa).toArray());
        assert.deepEqual(b.getWorldPosition(vb).toArray(), a.getWorldPosition(va).toArray());
        same(a, b, 'the one asked for');
        same(a.parent, b.parent, 'and what holds it');
      } else if (what < 0.85) {
        a.updateWorldMatrix(true, true), b.updateWorldMatrix(true, true);
        a.traverse((o) => same(o, all.find(([p]) => p === o)[1], 'all that hangs from it'));
      } else if (what < 0.93) {
        // As the figure's code does it: this branch only, whatever is over it as it was left.
        a.updateMatrixWorld(true), b.updateMatrixWorld(true);
        a.traverse((o) => same(o, all.find(([p]) => p === o)[1], 'the branch'));
      } else sceneA.updateMatrixWorld(), sceneB.updateMatrixWorld(), all.forEach(([p, q]) => same(p, q, 'all'));
    }
    assert.ok(parts.length > 20);
  }
});

test('hung from something else, it goes by that', () => {
  const { sceneA, sceneB, all, rand } = twins(5);
  sceneA.updateMatrixWorld(true), sceneB.updateMatrixWorld(true);
  let moved = 0;
  for (let i = 0; i < 60; i++) {
    const [a, b] = all[1 + Math.floor(rand() * (all.length - 1))], [pa, pb] = all[Math.floor(rand() * all.length)];
    let into = false;
    a.traverse((o) => (into ||= o === pa));
    if (into) continue;
    moved++;
    if (i % 2) pa.attach(a), pb.attach(b);
    else pa.add(a), pb.add(b);
    sceneA.updateMatrixWorld(), sceneB.updateMatrixWorld();
    for (const [p, q] of all) same(p, q);
  }
  assert.ok(moved > 20);
});

test('from a plain thing to a quick one and back, from nothing and to nothing', () => {
  const scene = new THREE.Scene(), plain = new THREE.Group(), fast = new THREE.Group(), bone = new THREE.Bone();
  scene.add(plain, fast), plain.position.set(1, 0, 0), fast.position.set(0, 5, 0), bone.position.set(0, 0, 2);
  quick(fast, bone);
  const at = () => (bone.updateWorldMatrix(true, false), bone.matrixWorld.elements.slice(12, 15));
  assert.deepEqual(at(), [0, 0, 2], 'on its own');
  for (let i = 0; i < 3; i++) {
    plain.add(bone);
    assert.deepEqual(at(), [1, 0, 2]);
    fast.add(bone);
    assert.deepEqual(at(), [0, 5, 2]);
    plain.add(bone);
    assert.deepEqual(at(), [1, 0, 2]);
    bone.removeFromParent();
    assert.deepEqual(at(), [0, 0, 2]);
  }
});

test('nothing new is nothing to work out: only what changed, and what hangs from it, is made again', () => {
  const root = new THREE.Group(), scene = new THREE.Scene();
  scene.add(root);
  const row = [root];
  for (let i = 0; i < 10; i++) row.push(new THREE.Bone()), row[i].add(row[i + 1]);
  quick(...row);
  scene.updateMatrixWorld();
  const number = () => row.map((o) => o.quick[10]);
  const before = number();
  for (let i = 0; i < 5; i++) row[10].getWorldQuaternion(new THREE.Quaternion()), scene.updateMatrixWorld(), root.updateMatrixWorld(true);
  assert.deepEqual(number(), before);
  row[6].rotateX(0.2);
  row[10].getWorldQuaternion(new THREE.Quaternion());
  assert.deepEqual(number().map((n, i) => n !== before[i]), row.map((_, i) => i >= 6));
});

test('while a figure is posed its fingers wait, and are there for the picture', () => {
  const scene = new THREE.Scene(), root = new THREE.Group(), wrist = new THREE.Bone(), finger = new THREE.Bone(), tip = new THREE.Bone();
  scene.add(root), root.add(wrist), wrist.add(finger), finger.add(tip);
  finger.position.x = tip.position.x = 0.1;
  quick(root, wrist, finger, tip);
  finger.later = true;
  scene.updateMatrixWorld();
  const x = (o) => +o.matrixWorld.elements[12].toFixed(3);
  posing(() => {
    root.position.x = 5;
    root.updateMatrixWorld(true);
    assert.deepEqual([x(wrist), x(finger), x(tip)], [5, 0.1, 0.2]);
    assert.equal(+tip.getWorldPosition(new THREE.Vector3()).x.toFixed(3), 5.2, 'asked for by itself it is brought up to date');
    root.position.x = 6;
    root.updateMatrixWorld(true);
  });
  assert.deepEqual([x(wrist), x(tip)], [6, 5.2]);
  scene.updateMatrixWorld();
  assert.deepEqual([x(wrist), x(finger), x(tip)], [6, 6.1, 6.2]);
});

test('a pose that goes wrong leaves nothing waiting', () => {
  const root = new THREE.Group(), finger = new THREE.Bone();
  new THREE.Scene().add(root), root.add(finger);
  quick(root, finger);
  finger.later = true;
  assert.throws(() => posing(() => { throw new Error('no'); }));
  root.position.x = 2;
  root.updateMatrixWorld(true);
  assert.equal(finger.matrixWorld.elements[12], 2);
});
