// The villagers' hats, scarves and hair, put right as their model comes in (src/world/villagerHead.ts), on the model itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dressHead, UNDER } from './villagerHead.ts';

const b = readFileSync(new URL('../../public/models/villagers.glb', import.meta.url));
const n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(28 + n);
const KIND = { 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3 };
function read(i) {
  const a = j.accessors[i], v = j.bufferViews[a.bufferView], [T, s] = KIND[a.componentType], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), long = a.count * SIZE[a.type] * s;
  assert.ok(!v.byteStride || v.byteStride === SIZE[a.type] * s, 'packed');
  return new T(Uint8Array.from(bin.subarray(from, from + long)).buffer);
}
const figures = j.meshes.filter((m) => !m.name.includes('dog')).map((m) => {
  const { attributes: a, indices } = m.primitives[0];
  return { name: m.name, position: read(a.POSITION), normal: read(a.NORMAL), uv: read(a.TEXCOORD_0), index: read(indices) };
});
const HAT = 3, HAIR = [6, 7], group = (uv, i) => Math.floor(uv[i * 2] / 16);

test('every figure with a hat gets its head put right, with no more triangles than it had', () => {
  assert.equal(figures.length, 12);
  for (const f of figures) {
    const d = dressHead(f), points = d.from.length;
    assert.ok(d.index.length <= f.index.length, f.name);
    assert.ok(points <= f.uv.length / 2 && points < 65536, f.name);
    for (const a of [d.position, d.normal, d.uv]) assert.ok(a.every(Number.isFinite), f.name);
    assert.ok(d.index.every((i) => i < points), f.name);
    assert.ok(d.from.every((i) => i < f.uv.length / 2), f.name);
    for (let i = 0; i < points; i++) assert.ok(Math.abs(Math.hypot(d.normal[i * 3], d.normal[i * 3 + 1], d.normal[i * 3 + 2]) - 1) < 0.01, `${f.name}: a normal`);
  }
});

test('under a hat no hair comes through it, and what hangs below it stays', () => {
  for (const f of figures) {
    const d = dressHead(f), hat = [], hair = [];
    for (let i = 0; i < d.from.length; i++) (group(d.uv, i) === HAT ? hat : HAIR.includes(group(d.uv, i)) ? hair : []).push(i);
    const at = (i, on) => [0, 1, 2].map((c) => d.position[i * 3 + c] + (on ? (d.under[i * 4 + c] / 127) * UNDER : 0));
    const top = Math.max(...hat.map((i) => at(i)[1])), low = Math.min(...hat.map((i) => at(i)[1])), wide = (top + low) / 2;
    const half = Math.max(...hat.map((i) => Math.abs(at(i)[0])));
    let still = 0;
    for (const i of hair) {
      const [x, y] = at(i, true);
      assert.ok(y < top - 0.015, `${f.name}: ${y} under ${top}`);
      if (y > wide) assert.ok(Math.abs(x) < half, `${f.name}: ${x} within ${half}`);
      if (d.under[i * 4] === 0 && d.under[i * 4 + 1] === 0 && d.under[i * 4 + 2] === 0) still++;
    }
    // Nobody is bald at the nape: a good part of the hair doesn't move at all.
    assert.ok(still > hair.length * 0.1, `${f.name}: ${still} of ${hair.length}`);
    // And nothing but hair moves.
    for (let i = 0; i < d.from.length; i++) if (!HAIR.includes(group(d.uv, i))) assert.equal(d.under[i * 4] || d.under[i * 4 + 1] || d.under[i * 4 + 2], 0);
  }
});

test('a band hugs the head', () => {
  const wide = (p, uv) => Math.max(...Array.from({ length: uv.length / 2 }, (_, i) => i).filter((i) => group(uv, i) === HAT).map((i) => Math.abs(p[i * 3])));
  const f = figures.find((q) => q.name === 'vil_woman_body'), d = dressHead(f);
  assert.ok(wide(d.position, d.uv) < wide(f.position, f.uv) - 0.01);
});
