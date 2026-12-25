import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { across, mirrorsIn, shownPart } from './flatMirrors.ts';

/** A bunch of a room's things (world/cafeRoomsPack.ts) from flat pieces: [corners, triangles, way it faces, number in the palette]. */
function bunch(...pieces) {
  const position = [], normal = [], more = [], index = [];
  for (const [corners, triangles, way, palette] of pieces) {
    const first = position.length / 3;
    for (const c of corners) {
      position.push(...c);
      normal.push(...way.map((v) => v * 127), 0);
      more.push(0, 0, palette, 0);
    }
    index.push(...triangles.map((i) => i + first));
  }
  return { position: Float32Array.from(position), normal: Int8Array.from(normal), more: Uint8Array.from(more), index: Uint32Array.from(index) };
}
const upright = (x, y, z, w, h, way = [0, 0, -1], palette = 7) => [[[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z]], [0, 1, 2, 0, 2, 3], way, palette];
const isMirror = (n) => n === 7;

test('a mirror on the wall is found with its middle, its sides and the way its normals say, in the world', () => {
  const [m, ...more] = mirrorsIn(bunch(upright(1, 1.1, 3, 0.6, 1.2)), 4, isMirror, new THREE.Vector3(100, 5, -20));
  assert.equal(more.length, 0);
  assert.equal(m.room, 4);
  assert.deepEqual(m.middle.toArray().map((v) => +v.toFixed(4)), [101.3, 6.7, -17]);
  assert.deepEqual(m.normal.toArray().map((v) => +v.toFixed(4) + 0), [0, 0, -1]);
  assert.deepEqual(m.half.map((v) => +v.toFixed(4)), [0.3, 0.6]);
  assert.ok(Math.abs(m.right.dot(m.normal)) < 1e-9 && Math.abs(m.up.dot(m.normal)) < 1e-9 && m.up.y > 0.99);
});

test('two mirrors on one wall are two, one of two triangles is one', () => {
  const found = mirrorsIn(bunch(upright(0, 1, 3, 0.5, 1), upright(1.6, 1, 3, 0.5, 1)), 0, isMirror);
  assert.equal(found.length, 2);
  assert.deepEqual(found.map((m) => +m.middle.x.toFixed(3)).sort(), [0.25, 1.85]);
});

test('a leaning mirror is one; a shaving mirror, one that lies flat and what is no mirror are none', () => {
  const lean = [[[0, 0, 0], [0.6, 0, 0], [0.6, 1.8, 0.14], [0, 1.8, 0.14]], [0, 1, 2, 0, 2, 3], [0, 0.0775, -0.997], 7];
  assert.equal(mirrorsIn(bunch(lean), 0, isMirror).length, 1);
  const flat = [[[0, 0.8, 0], [1, 0.8, 0], [1, 0.8, 1], [0, 0.8, 1]], [0, 1, 2, 0, 2, 3], [0, 1, 0], 7];
  assert.equal(mirrorsIn(bunch(upright(0, 1, 0, 0.2, 0.2), flat, upright(0, 1, 5, 2, 2, [0, 0, 1], 3)), 0, isMirror).length, 0);
});

test('the part of the view a mirror takes up: kept inside the view and inside the frame its room shows in, null when out of it', () => {
  const sheet = (x0, y0, x1, y1, w = 1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, w }));
  const round = (part) => part?.map((v) => +v.toFixed(6));
  assert.deepEqual(round(shownPart([sheet(-1, -0.5, 4, 1, 2)])), [-0.5, -0.25, 1, 0.5]);
  assert.deepEqual(round(shownPart([sheet(-0.5, -0.5, 0, 0), sheet(0.2, 0, 0.4, 0.8)])), [-0.5, -0.5, 0.4, 0.8]);
  assert.equal(shownPart([sheet(3, 0, 5, 1)]), null);
  assert.equal(shownPart([sheet(0, 0, 1, 1, -1)]), null);
  assert.deepEqual(round(shownPart([sheet(-0.5, -0.5, 0.5, 0.5)], [0, -1, 1, 1])), [0, -0.5, 0.5, 0.5]);
  assert.equal(shownPart([sheet(-0.5, -0.5, 0.5, 0.5)], [0.7, -1, 1, 1]), null, 'behind the wall beside the door');
});

test('a mirror on the wall beside you, half behind the eye, takes up only what is in the view of it', () => {
  // On a wall 0.6 m to the left of an eye looking straight ahead: from half a metre behind it to `far` before it.
  const wall = (far) => [[-0.5, -0.4], [far, -0.4], [far, 0.8], [-0.5, 0.8]].map(([w, y]) => ({ x: -0.6, y, w }));
  assert.equal(shownPart([wall(0.55)]), null);
  const part = shownPart([wall(1.2)]);
  assert.deepEqual(part.map((v) => +v.toFixed(3)), [-1, -0.667, -0.5, 1]);
});

test('how large a mirror shows: the side of a square as large, in the pixels of the view', () => {
  assert.equal(across([-1, -1, 1, 1], 1600, 900), 1200);
  assert.equal(Math.round(across([0, 0, 0.1, 0.3], 1400, 788)), 91); // 70 by 118: a strip at the edge of the view
});
