import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shadowLeaf, shadowWalls, THICK } from './shadowWalls.ts';

/** A box of a room, 4 by 3 by 2.7 m, its faces looking in; the ceiling runs on `past` metres beyond the walls. */
function room(past) {
  const at = [], ways = [], index = [];
  const face = (way, ...corners) => {
    const n = at.length / 3;
    for (const c of corners) at.push(...c), ways.push(...way);
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const [w, h, l, p] = [4, 2.7, 3, past];
  face([0, 1, 0], [0, 0, 0], [0, 0, l], [w, 0, l], [w, 0, 0]);
  face([0, -1, 0], [-p, h, -p], [w + p, h, -p], [w + p, h, l + p], [-p, h, l + p]);
  face([1, 0, 0], [0, 0, 0], [0, h, 0], [0, h, l], [0, 0, l]);
  face([-1, 0, 0], [w, 0, 0], [w, 0, l], [w, h, l], [w, h, 0]);
  face([0, 0, 1], [0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]);
  face([0, 0, -1], [0, 0, l], [0, h, l], [w, h, l], [w, 0, l]);
  return { at, ways, index };
}

/** How many of the faces that look away from the sun a ray meets, further than the shadow's margin. */
function met(o, sun, at, index) {
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const p = (i) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
  let n = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = p(index[i]), e = sub(p(index[i + 1]), a), f = sub(p(index[i + 2]), a);
    if (dot(cross(e, f), sun) >= 0) continue;
    const h = cross(sun, f), k = dot(e, h), s = sub(o, a), u = dot(s, h) / k, q = cross(s, e), v = dot(sun, q) / k, t = dot(f, q) / k;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && t > 0.03) n++;
  }
  return n;
}

const SUN = [-0.24, 0.27, 0.93];

for (const past of [0, 0.005]) {
  test(`no sun comes in along the edges of a shut room, its ceiling ${past * 1000} mm past the walls`, () => {
    const r = room(past), s = shadowWalls(r.at, r.ways, r.index);
    // On the wall that looks at the sun (x 4), all along the ceiling and in the corners.
    for (let z = 0.01; z < 3; z += 0.01) for (const y of [2.698, 2.69, 2.6, 0.01]) {
      assert.ok(met([3.99, y, z], SUN, s.at, s.index) > 0, `sun at z ${z.toFixed(2)}, ${y} m up`);
    }
  });
}

test('a step that looks at the sun shades what lies inside it, not itself', () => {
  const s = shadowWalls([0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]);
  assert.ok(met([0.5, 0.8, 0.2], SUN, s.at, s.index) > 0);
  assert.equal(met([0.5, 1.001, 0.2], SUN, s.at, s.index), 0);
});

test('the faces themselves stay where they are, the second layer lies outside them', () => {
  const r = room(0.005), s = shadowWalls(r.at, r.ways, r.index);
  assert.deepEqual([...s.at.slice(0, r.at.length)], [...new Float32Array(r.at)]);
  assert.equal(s.index.length, r.index.length * 3);
  // The floor's first corner goes down and out along both walls.
  assert.deepEqual([...s.at.slice(r.at.length, r.at.length + 3)].map((v) => +v.toFixed(4)), [-THICK, -THICK, -THICK]);
});

test("no sun slips under or beside a shut leaf, and the leaf doesn't shade its own face to the sun", () => {
  const s = shadowLeaf(0.003, 0.897, 0.003, 2.107, 0.04);
  // Behind it: on the floor and up the frame, and as far below and beside as the shadow's soft edge looks (3 cm).
  for (let back = 0.005; back < 0.6; back += 0.01) {
    for (const x of [-0.03, 0.01, 0.45, 0.89]) for (const y of [-0.03, 0, 0.02]) assert.ok(met([x + 0.24 * back, y, -0.02 - back], SUN, s.at, s.index) > 0, `${x} along it, ${y} up, ${back.toFixed(3)} m behind it`);
  }
  for (const x of [0.01, 0.45, 0.89]) for (const y of [0.01, 1, 2.1]) assert.equal(met([x, y, 0.02], SUN, s.at, s.index), 0);
  assert.equal(met([0.45, 0, 0.03], SUN, s.at, s.index), 0); // the floor in front of it
});
