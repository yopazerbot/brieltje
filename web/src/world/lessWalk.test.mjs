// The scene's shorter walk (world/lessWalk.ts): what is shown stands where three.js would have it, every frame.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { lessWalk, TURNS } from './lessWalk.ts';

/** A number between 0 and 1, the same each run. */
const dice = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

/** Where three.js would have a thing: every place above it worked out anew. */
function right(o) {
  const own = o.matrixAutoUpdate ? new THREE.Matrix4().compose(o.position, o.quaternion, o.scale) : o.matrix;
  return o.parent ? right(o.parent).clone().multiply(own) : own.clone();
}
const off = (o) => Math.max(...right(o).elements.map((v, i) => Math.abs(v - o.matrixWorld.elements[i])));
const shown = (o) => !o || (o.visible && shown(o.parent));

function village(rnd) {
  const scene = new THREE.Scene(), still = new THREE.Group();
  scene.add(still);
  const all = [];
  for (let i = 0; i < 60; i++) {
    const m = new THREE.Mesh();
    m.position.set(rnd() * 100, 0, rnd() * 100);
    still.add(m);
  }
  for (let i = 0; i < 400; i++) {
    const o = i % 40 === 0 ? new THREE.PerspectiveCamera() : i % 17 === 0 ? new THREE.SkinnedMesh(new THREE.BufferGeometry()) : new THREE.Group();
    (all.length && rnd() < 0.75 ? all[Math.floor(rnd() * all.length)] : scene).add(o);
    o.position.set(rnd(), rnd(), rnd());
    all.push(o);
  }
  return { scene, still, all };
}

test('what is shown stands where three.js would have it, whatever moves, is hidden, shown or added', () => {
  const rnd = dice(7);
  const { scene, still, all } = village(rnd);
  lessWalk(scene).still(still);
  for (let frame = 0; frame < 120; frame++) {
    for (let k = 0; k < 25; k++) {
      const o = all[Math.floor(rnd() * all.length)];
      const what = rnd();
      if (what < 0.45) o.position.set(rnd() * 9, rnd() * 9, rnd() * 9);
      else if (what < 0.6) o.rotation.set(rnd(), rnd(), rnd());
      else if (what < 0.65) o.scale.setScalar(0.5 + rnd());
      else o.visible = !o.visible;
    }
    if (frame % 9 === 0) {
      const o = new THREE.Group();
      o.position.set(rnd(), rnd(), rnd());
      all[Math.floor(rnd() * all.length)].add(o);
      all.push(o);
    }
    scene.updateMatrixWorld();
    for (const o of all) if (shown(o)) assert.ok(off(o) < 1e-9, `frame ${frame}: ${o.type} ${o.id} is ${off(o)} off`);
  }
});

test('a camera\'s own numbers follow it, and what hangs off it too', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), gun = new THREE.Group(), sight = new THREE.Group();
  scene.add(camera.add(gun.add(sight)));
  gun.visible = false;
  lessWalk(scene);
  for (let i = 1; i < 40; i++) {
    camera.position.set(i, 2, -i);
    sight.position.y = i / 10;
    scene.updateMatrixWorld();
    assert.deepEqual(camera.matrixWorldInverse.elements.slice(12, 15), [-i, -2, i]);
  }
  gun.visible = true;
  scene.updateMatrixWorld();
  assert.ok(off(gun) < 1e-9 && off(sight) < 1e-9);
  assert.equal(camera.children[0], gun, 'the camera still holds the gun');
});

test('a place given by hand (matrixAutoUpdate off) is taken over each frame, as three.js does', () => {
  const scene = new THREE.Scene(), bar = new THREE.Mesh();
  bar.matrixAutoUpdate = false;
  scene.add(bar);
  lessWalk(scene);
  for (let i = 0; i < 5; i++) {
    bar.matrix.makeTranslation(i, 0, 0);
    scene.updateMatrixWorld();
    assert.equal(bar.matrixWorld.elements[12], i);
  }
});

test('what is hidden is never more than a round behind, and a new thing is there at once', () => {
  const scene = new THREE.Scene(), box = new THREE.Group(), thing = new THREE.Group();
  scene.add(box.add(thing));
  box.visible = false;
  thing.position.x = 3;
  lessWalk(scene);
  scene.updateMatrixWorld();
  assert.equal(thing.matrixWorld.elements[12], 3, 'new and hidden: worked out at once');
  thing.position.x = 8;
  for (let i = 0; i < TURNS; i++) scene.updateMatrixWorld();
  assert.equal(thing.matrixWorld.elements[12], 8);
});

test('what stands still: a thing added is there at once, one moved after all within a round; in full on request', () => {
  const scene = new THREE.Scene(), still = new THREE.Group();
  scene.add(still);
  lessWalk(scene).still(still);
  for (let i = 0; i < 50; i++) still.add(new THREE.Mesh());
  scene.updateMatrixWorld();
  const house = new THREE.Group(), door = new THREE.Mesh();
  house.position.x = 40;
  door.position.x = 2;
  still.add(house.add(door));
  scene.updateMatrixWorld();
  assert.equal(door.matrixWorld.elements[12], 42);
  door.position.x = 3;
  for (let i = 0; i < TURNS; i++) scene.updateMatrixWorld();
  assert.equal(door.matrixWorld.elements[12], 43);
  door.position.x = 4;
  scene.updateMatrixWorld(true);
  assert.equal(door.matrixWorld.elements[12], 44);
});

test('a fine and a coarse version (LOD), picked as it is drawn, after the walk: either stands right', () => {
  const scene = new THREE.Scene(), hand = new THREE.Group(), lod = new THREE.LOD(), eye = new THREE.PerspectiveCamera();
  const parts = [0, 10, 30].map((far) => {
    const level = new THREE.Group(), part = new THREE.Mesh();
    part.position.x = 0.5;
    lod.addLevel(level.add(part), far);
    return part;
  });
  scene.add(eye, hand.add(lod));
  lessWalk(scene);
  for (let i = 0; i < 90; i++) {
    hand.position.z = (i * 7) % 45;
    hand.rotation.y = i / 5;
    scene.updateMatrixWorld();
    lod.update(eye); // as three.js's drawing does
    const seen = parts.filter(shown);
    assert.equal(seen.length, 1);
    assert.ok(off(seen[0]) < 1e-9, `frame ${i}: version ${parts.indexOf(seen[0])}`);
  }
});

test('the lights: the same ones, in the same order, as three.js finds by going through everything', () => {
  const rnd = dice(11);
  const { scene, still, all } = village(rnd);
  const walk = lessWalk(scene);
  walk.still(still);
  const lamps = Array.from({ length: 12 }, (_, i) => (i % 3 ? new THREE.PointLight() : new THREE.SpotLight()));
  lamps.forEach((l, i) => (i < 2 ? scene : i < 4 ? still.children[i * 7] : all[Math.floor(rnd() * all.length)]).add(l));
  const found = (look) => {
    const l = [];
    look((o) => o.isLight && l.push(o.id));
    return l;
  };
  for (let frame = 0; frame < 60; frame++) {
    for (let k = 0; k < 12; k++) all[Math.floor(rnd() * all.length)].visible = rnd() < 0.8;
    lamps[Math.floor(rnd() * lamps.length)].visible = rnd() < 0.7;
    if (frame === 30) still.children[3].add(lamps[11]), still.add(new THREE.Group());
    scene.updateMatrixWorld(frame === 41);
    if (frame % 5 === 4) lamps[frame % 12].visible = false; // put out after the walk (a helper picture without lights)
    let few = [];
    walk.lights(() => (few = found((see) => scene.traverseVisible(see))));
    const every = found((see) => scene.traverseVisible(see));
    assert.deepEqual([...few].sort(), [...every].sort(), `frame ${frame}`);
    const moving = (l) => l.filter((id) => !still.getObjectById(id));
    assert.deepEqual(moving(few), moving(every), `frame ${frame}: in order`);
  }
  assert.equal(scene.traverseVisible, THREE.Object3D.prototype.traverseVisible);
});

test('it goes past what is hidden and what stands still', () => {
  const rnd = dice(3);
  const { scene, still, all } = village(rnd);
  for (const o of all) o.visible = rnd() < 0.3;
  lessWalk(scene).still(still);
  scene.updateMatrixWorld();
  let done = 0;
  const own = THREE.Matrix4.prototype.multiplyMatrices;
  THREE.Matrix4.prototype.multiplyMatrices = function (a, b) {
    done++;
    return own.call(this, a, b);
  };
  try {
    for (let i = 0; i < TURNS; i++) scene.updateMatrixWorld();
  } finally {
    THREE.Matrix4.prototype.multiplyMatrices = own;
  }
  const seen = all.filter(shown).length;
  assert.ok(done / TURNS < seen + (all.length - seen + still.children.length) / TURNS + 1, `${(done / TURNS).toFixed(1)} a walk, ${seen} shown of ${all.length + still.children.length}`);
});
