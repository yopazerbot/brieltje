// node --test src/world/drawAhead.test.mjs (in web/): what is drawn once ahead of play, and how much at a time
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { asFloats, drawAhead, Handful, samples } from './drawAhead.ts';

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

test('what comes in while the game is on: only that is drawn, once, and it is out of the scene again', async () => {
  const [old, fresh] = [material(), material()];
  const programs = new Map([[old, { id: 9001 }], [fresh, { id: 9002 }]]);
  const scene = new THREE.Scene().add(new THREE.Mesh(box, old));
  const stand = new THREE.Group().add(new THREE.InstancedMesh(box, fresh, 1));
  const drawn = [];
  const renderer = {
    properties: books(programs), shadowMap: { autoUpdate: true, needsUpdate: false }, getRenderTarget: () => null, setRenderTarget: () => undefined, initTexture: () => undefined,
    render: (s, eye) => s.traverseVisible((o) => o.isMesh && o.layers.test(eye.layers) && drawn.push(o.material)),
  };
  const ahead = () => drawAhead({ renderer, scene, camera: new THREE.PerspectiveCamera(), target: null, extra: [stand], only: true, done: () => Promise.resolve() });
  assert.equal(await ahead(), 1);
  assert.deepEqual(drawn, [fresh]);
  assert.equal(stand.parent, null);
  assert.equal(await ahead(), 0, 'once');
});

test('quick ones make the next handful bigger, slow ones smaller, never none', async () => {
  const hand = new Handful(2);
  await hand.time(async () => undefined);
  assert.equal(hand.size, 4);
  for (let i = 0; i < 4; i++) await hand.time(() => new Promise((r) => setTimeout(r, 75)));
  assert.equal(hand.size, 1);
});

test('a shape that comes in during play: whole numbers become floats, the rest stays as it is', () => {
  const geo = new THREE.BufferGeometry();
  const given = {
    position: new THREE.BufferAttribute(new Float32Array([1, 2, 3]), 3),
    normal: new THREE.BufferAttribute(new Int8Array([0, 127, 0]), 3, true),
    skinIndex: new THREE.BufferAttribute(new Uint8Array([3, 0, 255, 7]), 4),
    cWhat: new THREE.BufferAttribute(new Int16Array([-2, 300]), 2),
    half: new THREE.Float16BufferAttribute(new Uint16Array([15360]), 1),
    each: new THREE.InstancedBufferAttribute(new Uint8Array([9]), 1),
  };
  for (const [name, a] of Object.entries(given)) geo.setAttribute(name, a);
  asFloats(geo);
  for (const name of ['position', 'normal', 'half', 'each']) assert.equal(geo.attributes[name], given[name], name);
  assert.ok(geo.attributes.skinIndex.array instanceof Float32Array);
  assert.deepEqual([...geo.attributes.skinIndex.array], [3, 0, 255, 7]);
  assert.equal(geo.attributes.skinIndex.itemSize, 4);
  assert.deepEqual([...geo.attributes.cWhat.array], [-2, 300]);
});

test("the cafés' look: whoever makes a shape for it hands its whole numbers over as shares, as its shader reads them", () => {
  const src = new URL('../', import.meta.url);
  const look = readFileSync(new URL('world/cafeRoomsLook.ts', src), 'utf8');
  assert.match(look, /more \* 255\.0/);
  assert.match(look, /grain \* 65535\.0/);
  let makers = 0;
  for (const file of readdirSync(src, { recursive: true }).filter((f) => /\.ts$/.test(f))) {
    const lines = readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8').split('\n');
    for (const line of lines.filter((l) => /setAttribute\('(grain|more)'/.test(l))) {
      makers++;
      assert.match(line, /, [24], true\)\);$/, `${file}: ${line.trim().slice(0, 120)}`);
    }
  }
  assert.ok(makers >= 7, `${makers} makers found`);
});
