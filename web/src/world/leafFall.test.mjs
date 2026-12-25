import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isLeaf, leavesLeft, withoutFallen } from './leafFall.ts';

// The hazel's yellow leaves (world/leafFall.ts), on the model as it is served.
const file = fs.readFileSync(new URL('../../public/models/undergrowth.glb', import.meta.url));
const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
const bin = file.subarray(20 + file.readUInt32LE(12) + 8);
const TYPES = { 5121: [1, 'readUInt8', 255], 5123: [2, 'readUInt16LE', 65535], 5125: [4, 'readUInt32LE', 1], 5126: [4, 'readFloatLE', 1] };
function numbers(accessor, items) {
  const a = gltf.accessors[accessor], v = gltf.bufferViews[a.bufferView];
  const [size, read, whole] = TYPES[a.componentType];
  const step = v.byteStride ?? size * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const out = [];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < items; k++) out.push(bin[read]((v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * step + k * size) / (a.normalized ? whole : 1));
  return out;
}
const shape = (name) => {
  const { attributes, indices } = gltf.meshes[gltf.nodes.find((n) => n.name === name).mesh].primitives[0];
  return [numbers(attributes.POSITION, 3), numbers(attributes.COLOR_0, 3), numbers(indices, 1)];
};
const yellow = ([, color], index) => index.filter((i, t) => t % 3 === 0 && isLeaf(color[3 * i], color[3 * i + 1], color[3 * i + 2])).length;

test('the hazel is bare in winter, its catkins and twigs stay, in summer it keeps every leaf', () => {
  for (const name of ['Hazel', 'HazelFar']) {
    const s = shape(name);
    const leaves = yellow(s, s[2]);
    assert.ok(leaves > 10 && leaves < s[2].length / 3 / 5, `${name}: ${leaves} of ${s[2].length / 3} triangles are leaves`);
    assert.equal(withoutFallen(...s, 0).length, s[2].length, `${name} in summer`);
    const winter = withoutFallen(...s, 1);
    assert.equal(yellow(s, winter), 0, `${name}: leaves left in winter`);
    assert.equal(winter.length, s[2].length - 3 * leaves, `${name}: more than its leaves gone`);
  }
});

test('in November some hang still, whole ones', () => {
  const s = shape('Hazel');
  const some = withoutFallen(...s, 0.6);
  const left = yellow(s, some), all = yellow(s, s[2]);
  assert.ok(left > all * 0.15 && left < all * 0.7, `${left} of ${all}`);
  // A leaf is there or not: what is left is made of as many triangles a leaf as before.
  const parts = (index) => {
    const near = new Map();
    for (let t = 0; t < index.length; t += 3) {
      if (!isLeaf(...[0, 1, 2].map((k) => s[1][3 * index[t] + k]))) continue;
      const keys = [0, 1, 2].map((k) => [0, 1, 2].map((q) => s[0][3 * index[t + k] + q].toFixed(4)).join());
      const sets = [...new Set(keys.map((k) => near.get(k)).filter(Boolean))];
      const one = { tris: 1 + sets.reduce((n, q) => n + q.tris, 0), keys: new Set([...keys, ...sets.flatMap((q) => [...q.keys])]) };
      for (const k of one.keys) near.set(k, one);
    }
    return [...new Set(near.values())].map((p) => p.tris).sort((a, b) => a - b);
  };
  const whole = new Set(parts(s[2]));
  for (const n of parts(some)) assert.ok(whole.has(n), `a leaf of ${n} triangles`);
});

test('a crown whose leaves lie in no order: whole leaves, all in summer, none in winter', () => {
  assert.equal(leavesLeft(1920, 0), 1920);
  assert.equal(leavesLeft(1920, 1), 0);
  for (const bare of [0.1, 0.333, 0.62, 0.999]) assert.equal(leavesLeft(1920, bare) % 2, 0);
  assert.ok(leavesLeft(1920, 0.62) < leavesLeft(1920, 0.3));
});
