import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The everyday cars' models (tools/traffic_cars.py) as world/traffic.ts and the server (server/game.mjs, the parked
// cars' blocks) read them: traffic.glb for everyone, traffic_close.glb for computers on Medium and up.
const read = (name) => {
  const bytes = readFileSync(new URL(`../../public/models/${name}.glb`, import.meta.url));
  return { bytes, json: JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) };
};
const main = read('traffic');
const close = read('traffic_close');
const KINDS = ['hatch', 'estate', 'van'];
const node = (file, name) => file.json.nodes.find((n) => n.name === name);
const triangles = (file, name) =>
  file.json.meshes[node(file, name).mesh].primitives.reduce((a, p) => a + file.json.accessors[p.indices].count / 3, 0);
const parts = (file, name) => file.json.meshes[node(file, name).mesh].primitives.map((p) => file.json.materials[p.material].name);

test('every kind of car has its three levels of detail, and the wheels their two', () => {
  for (const k of KINDS) {
    for (const [file, name] of [[main, k], [main, `${k}_far`], [close, `${k}_close`]]) assert.ok(node(file, name), name);
  }
  assert.ok(node(main, 'wheel') && node(close, 'wheel_close'));
});

test('the models are as long and as wide as the parked cars’ places (tools/roads.py)', () => {
  const tool = readFileSync(new URL('../../../tools/roads.py', import.meta.url), 'utf8');
  const sizes = [.../^KINDS = \{(.*)\}$/m.exec(tool)[1].matchAll(/\(([\d.]+), ([\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  KINDS.forEach((k, i) => {
    const u = node(main, k).extras;
    assert.ok(Math.abs(u.length - sizes[i][0]) < 0.04 && Math.abs(u.width - sizes[i][1]) < 0.04, `${k}: ${u.length} x ${u.width}`);
    assert.ok(u.axles.length === 2 && u.track > 1 && u.wheel > 0.25 && u.height > 1.3, k);
  });
});

test('a car has the parts that are tinted, see-through or lit apart, and each level stays light enough to draw', () => {
  for (const k of KINDS) {
    for (const name of ['Paint', 'Glass', 'Lens', 'TailLens', 'Tail', 'Lamp']) {
      assert.ok(parts(main, k).includes(name) && parts(close, `${k}_close`).includes(name), `${k}: ${name}`);
    }
    assert.ok(triangles(main, `${k}_far`) < 1500 && triangles(main, k) < 14000 && triangles(close, `${k}_close`) < 70000, k);
  }
  assert.ok(main.bytes.length < 1.3e6 && close.bytes.length < 4e6, `${main.bytes.length}, ${close.bytes.length}`);
});
