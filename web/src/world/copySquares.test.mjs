import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\//.test(name) && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
const { Tiles, TILE, tileKey, SHADOW_LAYER } = await import('./tiles.ts');
const { FULL } = await import('./treeReach.ts');
const { Horizon } = await import('./behindWalls.ts');

let seed = 11;
const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** A village of 1200 trees over nine tiles, each its number in `n` of the matrix' last row (left alone by everything here). */
const trees = Array.from({ length: 1200 }, (_, n) => {
  const m = new THREE.Matrix4().makeRotationY(r() * 6.28).setPosition((r() - 0.5) * 3 * TILE, 0, (r() - 0.5) * 3 * TILE);
  m.elements[3] = n; // no picture is drawn here: the place to write its number
  return m;
});
const crown = new THREE.BoxGeometry(6, 9, 6).translate(0, 4.5, 0);
const thin = new THREE.BoxGeometry(5, 8, 5).translate(0, 4.5, 0);
const materials = { near: new THREE.MeshBasicMaterial(), far: new THREE.MeshBasicMaterial(), post: new THREE.MeshBasicMaterial() };

function village() {
  const tiles = new Tiles();
  const by = new Map();
  for (const m of trees) {
    const key = tileKey(m.elements[12], m.elements[14]);
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(m);
  }
  const pieces = (at) => [
    { material: materials.near, geometry: crown, tag: 'near', shadow: false, at, lod: 'near' },
    { material: materials.far, geometry: thin, tag: 'far', shadow: false, at, lod: 'far' },
    { material: materials.far, geometry: thin, tag: 'stand-in', shadow: true, at, lod: 'near', shadowOnly: true },
    { material: materials.post, geometry: thin, tag: 'post', shadow: true, at },
  ];
  tiles.addSet([...by].map(([key, at]) => ({ key, pieces: pieces(at) })), true);
  return tiles;
}
const mesh = (tiles, name, twin = false) => tiles.group.children.find((m) => m.name === name && !!m.userData.twin === twin);
/** The numbers of the copies a mesh would draw now. */
const drawn = (m) => Array.from({ length: m.count }, (_, k) => m.instanceMatrix.array[k * 16 + 3]);
/** What was sent to the graphics chip covers what is drawn. */
const sent = (m) => assert.ok(m.instanceMatrix.updateRanges.every((u) => u.start === 0 && u.count >= m.count * 16), `${m.name}: drawn past what was sent`);

function eyeAt() {
  const camera = new THREE.PerspectiveCamera(65, 1.9, 0.05, 900);
  camera.position.set((r() - 0.5) * 2 * TILE, 1.7, (r() - 0.5) * 2 * TILE);
  camera.rotation.set((r() - 0.5) * 0.6, r() * 6.283, 0, 'YXZ');
  camera.updateMatrixWorld();
  return camera;
}
const frustumOf = (camera) => new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
const boxOf = (n, shape = thin) => {
  const m = trees[n].clone();
  m.elements[3] = 0;
  return shape.boundingBox.clone().applyMatrix4(m);
};

test('every tree in your view is drawn once, in full or lighter, and what is out of it mostly not at all', () => {
  const tiles = village();
  let [all, some] = [0, 0];
  for (let round = 0; round < 40; round++) {
    const camera = eyeAt();
    tiles.update(1, camera.position);
    for (let step = 0; step < 5; step++) {
      camera.position.x += (r() - 0.5) * 3;
      camera.position.z += (r() - 0.5) * 3;
      camera.rotation.y += (r() - 0.5) * 0.3;
      camera.updateMatrixWorld();
      tiles.look(camera);
      const [near, far, post] = [mesh(tiles, 'near'), mesh(tiles, 'far'), mesh(tiles, 'post')];
      [near, far, post].forEach(sent);
      const now = [...drawn(near), ...drawn(far)];
      const once = new Set(now);
      assert.equal(once.size, now.length, 'one drawn twice');
      const posts = new Set(drawn(post));
      const view = frustumOf(camera);
      for (let n = 0; n < trees.length; n++) {
        if (!view.intersectsBox(boxOf(n, crown))) continue;
        assert.ok(once.has(n), `tree ${n} is in view and not drawn`);
        assert.ok(!view.intersectsBox(boxOf(n)) || posts.has(n));
      }
      for (const n of drawn(near)) assert.ok(Math.hypot(trees[n].elements[12] - camera.position.x, trees[n].elements[14] - camera.position.z) < FULL + 25);
      some += now.length;
      all += trees.length;
      tiles.lookAll();
    }
  }
  assert.ok(some / all < 0.55, `${((100 * some) / all).toFixed(0)}% drawn`);
});

test('a wall hides the trees behind it, and only those', () => {
  const tiles = village();
  const camera = new THREE.PerspectiveCamera(65, 1.9, 0.05, 900);
  camera.position.set(0, 1.7, 0);
  camera.updateMatrixWorld(); // looking along -z
  tiles.update(1, camera.position);
  const walls = new Horizon();
  walls.begin(0, 1.7, 0);
  walls.wall(-20, -10, 20, -10, 14);
  tiles.look(camera);
  const open = new Set([...drawn(mesh(tiles, 'near')), ...drawn(mesh(tiles, 'far'))]);
  tiles.lookAll();
  tiles.look(camera, walls);
  const left = new Set([...drawn(mesh(tiles, 'near')), ...drawn(mesh(tiles, 'far'))]);
  assert.ok(left.size < open.size / 3, `${left.size} of ${open.size}`);
  for (const n of open) if (!left.has(n)) assert.ok(boxOf(n, crown).max.z < -10);
  // The wall gone, or another eye's walls: picked again.
  tiles.look(camera);
  assert.equal(drawn(mesh(tiles, 'near')).length + drawn(mesh(tiles, 'far')).length, open.size);
  walls.begin(0, 1.7, 0);
  tiles.look(camera, walls);
  assert.equal(drawn(mesh(tiles, 'near')).length + drawn(mesh(tiles, 'far')).length, open.size);
});

test('a reflection takes what is in its own view, the lighter crowns for the near trees too, and yours is as it was after it', () => {
  const tiles = village();
  const camera = eyeAt();
  tiles.update(1, camera.position);
  tiles.look(camera);
  const mine = drawn(mesh(tiles, 'post')).sort((a, b) => a - b);
  tiles.lookAll();
  const side = new THREE.PerspectiveCamera(90, 1, 0.3, 500);
  side.position.copy(camera.position);
  side.layers.enable(SHADOW_LAYER);
  for (const turn of [0, 1.5708, 3.1416, 4.7124]) {
    side.rotation.set(0, turn, 0);
    side.updateMatrixWorld();
    materials.near.visible = false; // as world/reflections.ts leaves the full crowns out
    tiles.mirror(side, null);
    materials.near.visible = true;
    const own = tiles.group.children.find((o) => o.isGroup);
    assert.ok(own.visible);
    for (const m of tiles.group.children) if (m.isInstancedMesh) assert.equal(m.count, 0);
    assert.ok(!own.children.some((m) => m.name === 'near' && m.count));
    const twice = ['far', 'stand-in'].flatMap((name) => drawn(own.children.find((m) => m.name === name)));
    own.children.forEach(sent);
    const once = new Set(twice);
    assert.equal(once.size, twice.length, 'one stands there twice');
    const view = frustumOf(side);
    for (let n = 0; n < trees.length; n++) if (view.intersectsBox(boxOf(n))) assert.ok(once.has(n), `tree ${n}`);
    tiles.lookAll();
    assert.ok(!own.visible);
  }
  tiles.look(camera);
  assert.deepEqual(drawn(mesh(tiles, 'post')).sort((a, b) => a - b), mine);
});

test('each of the sun\'s maps takes the casters in it, those between it and the sun too', () => {
  const tiles = village();
  const sunCam = (half) => {
    const c = new THREE.OrthographicCamera(-half, half, half, -half, 1, 200);
    c.position.set(40, 30, 50);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    return c;
  };
  const [near, far] = [sunCam(22), sunCam(60)];
  tiles.sunFrom(near, far);
  tiles.shadowAt(0, 0, true);
  const camera = new THREE.PerspectiveCamera(65, 1.9, 0.05, 900);
  camera.updateMatrixWorld();
  tiles.update(1, camera.position);
  tiles.look(camera);
  const post = mesh(tiles, 'post', true);
  assert.ok(post.castShadow && !mesh(tiles, 'post').castShadow);
  sent(post);
  const inside = (cam, n) => { // its box, seen by the sun, over the map's square
    const b = boxOf(n).applyMatrix4(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    return b.max.x > -1 && b.min.x < 1 && b.max.y > -1 && b.min.y < 1;
  };
  for (const cam of [near, far]) {
    post.onBeforeShadow(null, post, camera, cam);
    const now = new Set(drawn(post));
    let many = 0;
    for (let n = 0; n < trees.length; n++) {
      if (!inside(cam, n)) continue;
      many++;
      assert.ok(now.has(n), `tree ${n}`);
    }
    assert.ok(many > 0 && now.size < trees.length / 2, `${now.size} for ${many}`);
    post.onAfterShadow();
  }
  // For anything else, the start's warm-up say, all of them.
  tiles.lookAll();
  tiles.drawAll();
  sent(post);
  assert.equal(new Set(drawn(post)).size, trees.length);
});

test('a drawing for something else gets every shown copy, once', () => {
  const tiles = village();
  const camera = eyeAt();
  tiles.update(1, camera.position);
  tiles.look(camera);
  tiles.lookAll();
  tiles.drawAll();
  const [near, far] = [mesh(tiles, 'near'), mesh(tiles, 'far')];
  sent(near);
  sent(far);
  const now = [...drawn(near), ...drawn(far)];
  assert.equal(now.length, trees.length);
  assert.equal(new Set(now).size, trees.length);
  // And yours after it is still its own few.
  tiles.look(camera);
  assert.ok(near.count + far.count < trees.length);
});

test('a shot hits what it would if every tree were a mesh of its own', () => {
  // The numbers in the matrices would bend them: a village without them.
  trees.forEach((m) => (m.elements[3] = 0));
  const tiles = village();
  const single = trees.map((m) => {
    const one = new THREE.Mesh(thin, materials.post);
    one.matrixAutoUpdate = false;
    one.matrix.copy(m);
    one.updateMatrixWorld(true);
    return one;
  });
  trees.forEach((m, n) => (m.elements[3] = n));
  const camera = eyeAt();
  tiles.update(1, camera.position);
  tiles.group.updateMatrixWorld(true);
  tiles.look(camera);
  tiles.lookAll();
  const target = mesh(tiles, 'post');
  let hits = 0;
  for (let shot = 0; shot < 150; shot++) {
    const from = new THREE.Vector3((r() - 0.5) * 500, 0.5 + r() * 9, (r() - 0.5) * 500);
    const ray = new THREE.Raycaster(from, new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.1, r() - 0.5).normalize(), 0, 60 + r() * 200);
    const a = ray.intersectObject(target, false);
    const b = ray.intersectObjects(single, false);
    assert.equal(a.length, b.length);
    if (!a.length) continue;
    hits++;
    assert.ok(Math.abs(a[0].distance - b[0].distance) < 1e-3);
    assert.equal(a[0].object, target);
  }
  assert.ok(hits > 40, `${hits} hits`);
});

test('a copy taken away stays away, and is back where it stood', () => {
  const tiles = village();
  const camera = new THREE.PerspectiveCamera(65, 1.9, 0.05, 900);
  camera.updateMatrixWorld();
  tiles.update(1, camera.position);
  tiles.look(camera);
  const post = mesh(tiles, 'post');
  const n = drawn(post)[0];
  const saved = [];
  tiles.lookAll();
  tiles.editInstances((m) => m.name === 'post', (src, m) => {
    for (let k = 0; k < src.length / 16; k++) {
      if (src[k * 16 + 3] !== n) continue;
      saved.push([m, k, src.slice(k * 16, k * 16 + 16)]);
      for (let c = 0; c < 15; c++) src[k * 16 + c] = 0;
    }
    return true;
  });
  assert.equal(saved.length, 2, 'the one you see and the one for its shadow, each whole'); // each from a matrix that wasn't cleared yet
  tiles.look(camera);
  assert.ok(!drawn(post).includes(n));
  tiles.lookAll();
  tiles.editInstances((m) => m.name === 'post', (src, m) => {
    for (const [mine, k, was] of saved) if (mine === m) src.set(was, k * 16);
    return true;
  });
  tiles.look(camera);
  assert.ok(drawn(post).includes(n));
});
