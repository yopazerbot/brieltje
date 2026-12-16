// Where the windows and doors are in a house model's triangles (world/houseOpenings.ts), for the detail near the eye.
// Run: node --test src/world/houseOpenings.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doorsOf, lightsOf, rainGoodsOf, RectField, WallField, windowsOf } from './houseOpenings.ts';

/** A wall's measures to the world: the wall faces (nx, nz), `s` runs along (nz, -nx). */
const place = (nx, nz) => (s, y, d) => [nz * s + nx * d, y, -nx * s + nz * d];
/** Rectangles [s0, s1, y0, y1, d, colour] on a wall, as two triangles each, facing out. */
function tris(at, rects) {
  const pos = [];
  const col = [];
  for (const [s0, s1, y0, y1, d, c = [1, 1, 1]] of rects) {
    const q = [at(s0, y0, d), at(s1, y0, d), at(s1, y1, d), at(s0, y1, d)];
    const n = at(0, 0, 1).map((x, i) => x - at(0, 0, 0)[i]);
    const [a, b, e] = [q[0], q[1], q[2]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    const out = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[0] * v[1] - u[1] * v[0]) * n[2] > 0;
    for (const i of out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) pos.push(...q[i]);
    col.push(...c, ...c);
  }
  return { pos: Float32Array.from(pos), col: Float32Array.from(col) };
}
const near = (a, b, e = 2e-3) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

for (const [name, nx, nz] of [['north', 0, -1], ['on the slant', Math.cos(0.7), Math.sin(0.7)]]) {
  const at = place(nx, nz);
  test(`a window with a bar down its middle has two lights, each with its frame (${name})`, () => {
    const green = [0.1, 0.2, 0.1];
    const frame = [
      [0, 0.06, 1, 2.4, 0.07, green], [1.54, 1.6, 1, 2.4, 0.07, green], [0.06, 1.54, 1, 1.06, 0.07, green], [0.06, 1.54, 2.34, 2.4, 0.07, green],
      [0.77, 0.83, 1.06, 2.34, 0.065, green],
    ];
    const [w, ...more] = windowsOf(tris(at, [[0, 1.6, 1, 2.4, 0]]), new RectField(tris(at, frame)));
    assert.equal(more.length, 0);
    assert.ok(!w.inDoor);
    assert.equal(w.lights.length, 2);
    near(w.nx, nx);
    near(w.color[1], 0.2);
    const [l, r] = [...w.lights].sort((a, b) => a.s0 - b.s0);
    near(l.s1 - l.s0, 0.71);
    near(r.y1 - r.y0, 1.28);
    near(l.sides[0].w, 0.06); // the frame at its side
    near(l.sides[1].w, 0.03); // half of the bar between the two
    near(l.sides[1].d, 0.065);
  });

  test(`a door leaf with a pane and a handle, not its back nor a window's shutter (${name})`, () => {
    const brown = [0.2, 0.1, 0.05];
    const leaf = [[0, 1, 0, 2.2, 0, brown], [3, 4.2, 1, 2.2, 0, brown]]; // the second: too low for a door
    const on = [[0.1, 0.14, 0.9, 1.1, 0.03]];
    const doors = doorsOf(new RectField(tris(at, leaf)), new RectField(tris(at, [...leaf, ...on])));
    assert.equal(doors.length, 1);
    assert.equal(doors[0].on.length, 1);
    near(doors[0].on[0][4], 0.03);
  });

  test(`a wall's depth beside a window, and none where it stops (${name})`, () => {
    const walls = new WallField();
    walls.add(tris(at, [[-2, 4, 0, 3, 0.15]]));
    const q = { nx, nz, ax: nz, az: -nx, off: 0 };
    near(walls.at(q, 1, 1, -0.05, 0.4), 0.15);
    assert.equal(walls.at(q, 5, 1, -0.05, 0.4), null);
    assert.equal(walls.at(q, 1, 4, -0.05, 0.4), null);
  });
}

test('a frosted pane with a shutter half way down keeps its lower light only', () => {
  const lights = lightsOf({ s0: 0, s1: 1, y0: 0, y1: 2 }, [{ s0: 0, s1: 1, y0: 1, y1: 2, d: 0.02 }]);
  assert.equal(lights.length, 1);
  near(lights[0].y1, 1);
});

test('glass without anything before it is a pane of a door', () => {
  const at = place(1, 0);
  const [w] = windowsOf(tris(at, [[0, 0.3, 1, 1.8, 0]]), new RectField());
  assert.ok(w.inDoor);
});

/** A box's twelve triangles. */
function box(x0, x1, y0, y1, z0, z1) {
  const v = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) v.push([x, y, z]);
  const pos = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]].flatMap(([a, b, c, d]) => [a, b, c, a, c, d]).flatMap((i) => v[i]);
  return { pos: Float32Array.from(pos), col: new Float32Array(36).fill(0.5) };
}

test('a square downpipe along a wall and the gutter over it; not a post standing free', () => {
  const walls = new WallField();
  walls.add(tris(place(0, 1), [[-5, 5, 0, 5, 0]]));
  const parts = [box(1, 1.09, 0, 4, 0.03, 0.12), box(-5, 5, 4.4, 4.53, 0.3, 0.43), box(1, 1.09, 0, 4, 3, 3.09)];
  const t = { pos: Float32Array.from(parts.flatMap((p) => [...p.pos])), col: Float32Array.from(parts.flatMap((p) => [...p.col])) };
  const { pipes, gutters } = rainGoodsOf(t, walls);
  assert.equal(pipes.length, 1);
  assert.ok(pipes[0].square);
  near(pipes[0].wall, 0.075);
  near(pipes[0].nz, 1);
  assert.equal(gutters.length, 1);
  near(gutters[0].half, 0.065);
});
