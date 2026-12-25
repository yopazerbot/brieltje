// The raised bed by the church: the gardens' plants take the place of the model's folded ones, of those alone, and stand inside its wall.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// The modules import each other without extensions, as Vite has them: add .ts here.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { churchBed, foldedPlants, inChurch } = await import('./churchBed.ts');

test('every plant stands in the bed, on its earth, the band of grass without a gap', () => {
  const plants = churchBed((x) => x / 100);
  assert.ok(plants.length > 35 && plants.length < 60, `${plants.length}`);
  const at = plants.map((p) => ({ ...p, u: inChurch(p.x, p.z)[0], v: inChurch(p.x, p.z)[1] }));
  for (const p of at) {
    assert.ok(p.u > -15.82 && p.u < -0.08 && p.v > -6.42 && p.v < -5.44, `${p.u} ${p.v}`);
    assert.ok(Math.abs(p.y - p.x / 100 - 0.36) < 1e-9);
  }
  const grass = at.filter((p) => p.kind === 3).sort((a, b) => a.u - b.u);
  for (let i = 1; i < grass.length; i++) assert.ok(grass[i].u - grass[i - 1].u < 0.4);
});

test('the model leaves out its own plants there and nothing else', async () => {
  globalThis.self ??= globalThis;
  const file = readFileSync(new URL('../../public/models/school.glb', import.meta.url));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()); // its pictures aren't needed here
  const { origin } = json.nodes.find((n) => n.extras?.origin).extras;
  const mesh = json.meshes.find((m) => m.name === 'school_fittings') ?? json.meshes[json.nodes.find((n) => n.name === 'school_fittings').mesh];
  json.materials = [{ name: 'plain' }];
  json.images = json.textures = json.samplers = undefined;
  json.meshes = [{ ...mesh, primitives: mesh.primitives.map((p) => ({ ...p, material: 0 })) }];
  json.nodes = [{ name: 'school_fittings', mesh: 0 }];
  json.scenes = [{ nodes: [0] }];
  const text = Buffer.from(JSON.stringify(json)), pad = (4 - (text.length % 4)) % 4, rest = file.subarray(20 + file.readUInt32LE(12));
  const head = Buffer.alloc(20);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + text.length + pad + rest.length, 8);
  head.writeUInt32LE(text.length + pad, 12);
  head.write('JSON', 16);
  const all = Buffer.concat([head, text, Buffer.alloc(pad, 32), rest]);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), '');
  scene.position.set(origin[0], 0, origin[1]);
  const geometry = scene.getObjectByName('school_fittings').geometry, whole = geometry.index;
  const plants = foldedPlants(scene);
  assert.equal(plants.visible, true);
  plants.visible = false;
  assert.equal(plants.visible, false);
  const gone = (whole.count - geometry.index.count) / 3;
  assert.ok(gone > 2300 && gone < 2700, `${gone} triangles`);
  // The signs' orange posts and the flags still stand there.
  const kinds = new Set();
  const c = geometry.getAttribute('color'), p = geometry.getAttribute('position');
  for (let i = 0; i < geometry.index.count; i++) {
    const k = geometry.index.getX(i), [u, v] = inChurch(p.getX(k) + origin[0], p.getZ(k) + origin[1]);
    if (u > -15.82 && u < -0.08 && v > -6.42 && v < -5.44) kinds.add(new THREE.Color(c.getX(k), c.getY(k), c.getZ(k)).getHexString());
  }
  for (const k of ['e0682c', '1f5fa8', 'f2d21e', '4a3c30']) assert.ok(kinds.has(k), k);
  for (const k of ['cfb67e', '7f8b74', '8a5a3c', '6f5c3c']) assert.ok(!kinds.has(k), k);
  plants.visible = true;
  assert.equal(geometry.index, whole);
});
