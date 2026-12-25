// node --test src/world/woodFloor.test.mjs (in web/): the bracken's fronds and the lying wood on a computer (frondCards.ts, deadWood.ts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

registerHooks({ resolve: (name, context, next) => next(/^\.\.?\//.test(name) && !/\.\w+$/.test(name) ? `${name}.ts` : name, context) });
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { bracken, copiesOf } = await import('./frondCards.ts');
const { deadWood } = await import('./deadWood.ts');

const tris = (g) => g.index.count / 3;
const box = (g) => (g.computeBoundingBox(), g.boundingBox);

test('bracken: every look as big as a real one, a far one a fraction of the triangles, all its corners used', () => {
  for (const [look, low, high] of [['green', 0.75, 1.5], ['stand', 0.6, 1.4], ['arch', 0.4, 1.1], ['flat', 0.05, 0.3]]) {
    for (const seed of [11, 24, 37]) {
      const [near, far] = [bracken(look, seed, true), bracken(look, seed, false)];
      assert.ok(tris(near) > 700 && tris(near) < 1300, `${look}: ${tris(near)} near`);
      assert.ok(tris(far) <= 72, `${look}: ${tris(far)} far`);
      for (const g of [near, far]) {
        const b = box(g);
        assert.ok(b.max.y > low && b.max.y < high, `${look} ${seed}: ${b.max.y.toFixed(2)} m high`);
        assert.ok(b.min.y > -0.35, `${look} ${seed}: down to ${b.min.y.toFixed(2)}`);
        assert.ok(Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z) < 1.6, `${look} ${seed}: too wide`);
        for (const name of ['position', 'color', 'uv', 'normal']) assert.ok(g.attributes[name].array.every(Number.isFinite), `${look} ${name}`);
        assert.ok(Math.max(...g.index.array) < g.attributes.position.count);
        // A stalk has no picture (u under -0.5); the leaflets' lie on the atlas.
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) === -2 || (uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1));
      }
    }
  }
});

test('the smaller copies of a picture: as much of a frond is cut out of each as at full size', () => {
  // Thin leaflets: one column in four, half clear between.
  const size = 64;
  const px = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) px.set([200, 180, 160, x % 4 === 1 ? 255 : 0], (y * size + x) * 4);
  const copies = copiesOf(px, size, [[0, 0, 32, 64], [32, 0, 32, 64]], 0.5, 0.72);
  assert.deepEqual(copies.map((c) => c.width), [64, 32, 16, 8, 4, 2, 1]);
  const solid = (c) => c.data.filter((_, i) => i % 4 === 3 && c.data[i] >= 127.5).length / (c.width * c.height);
  assert.equal(solid(copies[0]), 0.25);
  for (const c of copies.slice(1, 4)) assert.ok(solid(c) >= 0.25, `${c.width}: ${solid(c)}`); // left alone: none of it from the third on
  // Between the leaflets the average light, not black: an edge would darken there.
  assert.equal(copies[0].data[0], Math.round(0.72 * 255));
});

test('lying wood: closed skins that look outward, on the ground, a far one a fraction of the triangles', () => {
  for (const [kind, most, far] of [['log', 420, 40], ['stump', 380, 60], ['branch', 520, 64]]) {
    const near = deadWood(kind, true);
    assert.ok(tris(near) <= most, `${kind}: ${tris(near)} near`);
    assert.ok(tris(deadWood(kind, false)) <= far, `${kind}: ${tris(deadWood(kind, false))} far`);
    for (const g of [near, deadWood(kind, false)]) {
      const b = box(g);
      assert.ok(b.min.y > -0.12 && b.min.y < 0.03, `${kind}: its lowest at ${b.min.y.toFixed(3)}`);
      const [p, n] = [g.attributes.position, g.attributes.normal];
      const [a, c, d, u, v] = Array.from({ length: 5 }, () => new THREE.Vector3());
      let wrong = 0;
      for (let i = 0; i < g.index.count; i += 3) {
        const [i0, i1, i2] = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)];
        a.fromBufferAttribute(p, i0), c.fromBufferAttribute(p, i1), d.fromBufferAttribute(p, i2);
        u.subVectors(c, a).cross(v.subVectors(d, a));
        if (u.length() < 1e-9) continue;
        v.fromBufferAttribute(n, i0).add(a.fromBufferAttribute(n, i1)).add(a.fromBufferAttribute(n, i2));
        if (u.dot(v) <= 0) wrong++;
      }
      assert.equal(wrong, 0, `${kind}: ${wrong} of ${tris(g)} faces look inward`);
    }
  }
});
