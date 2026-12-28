// Which points of a figure hang loose, and how they are moved on as it is drawn (net/looseGear.ts; the springs: gearSway.test.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import * as gearSway from './gearSway.ts';
import { PoseTurns } from './poseTurns.ts';

const load = (file, names, given) => {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/^import .*;\n/gm, '').replaceAll('export ', '');
  return new Function(...Object.keys(given), `${stripTypeScriptTypes(source)}; return { ${names} };`)(...Object.values(given));
};
const { shareClothes, swayOf, Loose } = load('./looseGear.ts', 'shareClothes, swayOf, Loose', { THREE, ...gearSway });

const ARM = 1;
/** Points of everyday clothes: where, `slot` (1 hair, 2 the top, 3 trousers), and the bone they go with. */
function shares(points, body) {
  const geo = new THREE.BufferGeometry(), put = (name, all, n) => geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(all), n));
  put('position', points.flatMap((p) => p.at), 3);
  put('cWhat', points.flatMap((p) => [p.slot, p.layer ?? 0]), 2);
  put('skinIndex', points.flatMap((p) => [p.bone ?? 0, 0, 0, 0]), 4);
  put('skinWeight', points.flatMap(() => [1, 0, 0, 0]), 4);
  shareClothes(geo, body, (b) => b === ARM);
  return points.map((_, i) => [...geo.attributes.cSway.array.slice(i * 4, i * 4 + 4)]);
}

test('a hem hangs loose and what it is sewn to does not, nor a sleeve beside it', () => {
  for (const body of [0, 1]) {
    const [hem, waist, chest, sleeve] = shares([{ at: [0, 0.91, -0.15], slot: 2 }, { at: [0, 1.05, -0.12], slot: 2 }, { at: [0, 1.3, -0.12], slot: 2 }, { at: [0.3, 0.92, 0], slot: 2, bone: ARM }], body);
    assert.ok(hem[1] > 140 && waist[1] < hem[1] && waist[1] > 0, `${hem} ${waist}`);
    assert.equal(chest[1], 0);
    assert.equal(sleeve[1], 0);
  }
});

test('the trousers under a hem go along with it as far as it does, and just below it they stay', () => {
  for (const [body, hem] of [[0, 0.9], [1, 0.93]]) {
    for (const y of [hem + 0.02, hem + 0.05, hem + 0.1]) {
      const [top, under] = shares([{ at: [0, y, -0.15], slot: 2 }, { at: [0, y, -0.14], slot: 3 }], body);
      assert.deepEqual(under, top, `body ${body} at ${y} m`);
    }
    assert.equal(shares([{ at: [0, hem - 0.04, -0.14], slot: 3 }], body)[0][1], 0);
  }
});

test("only a woman's hair has a tail, from its band down; the hair on her head stays", () => {
  const points = [{ at: [0, 1.4, -0.12], slot: 1 }, { at: [0, 1.68, -0.12], slot: 1 }, { at: [0, 1.75, -0.12], slot: 1 }, { at: [0.05, 1.6, 0], slot: 1 }];
  const [end, band, head, side] = shares(points, 1);
  assert.ok(end[1] > 200 && band[1] < 30, `${end} ${band}`);
  assert.deepEqual([head[1], side[1]], [0, 0]);
  assert.ok(shares(points, 0).every((s) => s[1] === 0));
});

/** A figure of the bones it needs, standing at (0, 0, 0), and a camera 3 m behind it. */
function figure() {
  const bones = Object.entries({ Hips: 0.95, Chest: 1.3, UpperLegR: 0.9, LowerLegL: 0.45, LowerLegR: 0.45 }).map(([name, y]) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.y = y;
    return b;
  });
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()), all = new THREE.Group();
  all.add(mesh, ...bones);
  all.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 3);
  camera.updateMatrixWorld();
  return { mesh, all, camera, pack: swayOf(mesh.material).figSway.value[0] };
}
/** `n` pictures at 60 a second, `speed` m/s along x; the furthest the pack was from its place (m). */
function go({ mesh, all, camera, pack }, loose, n, speed) {
  let most = 0;
  for (let i = 0; i < n; i++) {
    all.position.x += speed / 60;
    camera.position.x += speed / 60;
    all.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    loose.passed += 1 / 60;
    mesh.onBeforeRender(null, null, camera);
    most = Math.max(most, pack.length());
  }
  return most;
}

test('a pack stays behind as its wearer sets off and goes on as they stop, and hangs still again', () => {
  const f = figure(), loose = new Loose(f.mesh, null, 0);
  assert.equal(go(f, loose, 30, 0), 0);
  go(f, loose, 4, 4);
  assert.ok(f.pack.x < -0.005, `behind: ${f.pack.x}`);
  go(f, loose, 120, 4);
  go(f, loose, 4, 0);
  assert.ok(f.pack.x > 0.005, `on: ${f.pack.x}`);
  go(f, loose, 120, 0);
  assert.ok(f.pack.length() < 0.0005);
});

test('nothing swings on who swims, sits in a car or lies dead, nor on who is far away', () => {
  const f = figure(), loose = new Loose(f.mesh, null, 0);
  loose.free = false;
  go(f, loose, 60, 0);
  assert.equal(go(f, loose, 30, 4), 0);
  const g = figure();
  g.camera.position.z = 20;
  assert.equal(go(g, new Loose(g.mesh, null, 0), 30, 4), 0);
});

test('a second look in the same picture (a mirror) moves nothing on', () => {
  const f = figure(), loose = new Loose(f.mesh, null, 0);
  go(f, loose, 30, 0);
  go(f, loose, 4, 4);
  const was = f.pack.clone();
  f.mesh.onBeforeRender(null, null, f.camera);
  assert.deepEqual(f.pack, was);
});

test('a figure that is drawn still counts as drawn, so it is posed for every picture (net/poseTurns.ts)', () => {
  const f = figure(), turns = new PoseTurns();
  turns.watch(f.mesh);
  const loose = new Loose(f.mesh, null, 0);
  for (let i = 0; i < 10; i++) {
    assert.ok(turns.next(1 / 60, 5, true, false) >= 0, `picture ${i}`);
    go(f, loose, 1, 1);
  }
});
