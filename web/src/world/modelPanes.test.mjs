import assert from 'node:assert/strict';
import test from 'node:test';
import { panesOf } from './modelPanes.ts';
import { paneRooms } from './paneRooms.ts';

/** A window in the wall z = `z`, from x0 to x1 and y0 to y1; `south`: its face looks to +z. */
const pane = (x0, x1, y0, y1, z, south = true) => {
  const [a, b, c, d] = [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  return south ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
};
const read = (corners, cx = 0, cz = 0) => {
  const xyz = corners.flat();
  const index = corners.map((_, i) => i);
  const { at, width } = paneRooms(xyz, index);
  return panesOf(xyz, index, at, width, cx, cz);
};

test('each window once, with its size and the way it faces', () => {
  const list = read([...pane(-1, 1, 1, 2.2, 5), ...pane(3, 4, 0.9, 2.2, -5, false)]);
  assert.equal(list.length, 2);
  const [front, back] = list;
  assert.ok(Math.abs(front.w - 2) < 1e-6 && Math.abs(front.h - 1.2) < 1e-6 && Math.abs(front.y - 1) < 1e-6);
  assert.deepEqual([Math.round(front.nx), Math.round(front.nz)], [0, 1]);
  assert.deepEqual([Math.round(back.nx), Math.round(back.nz)], [0, -1]);
});

test('a pane drawn from both sides faces away from the house', () => {
  const both = [...pane(-1, 1, 1, 2.2, 5), ...pane(-1, 1, 1, 2.2, 5, false)];
  assert.equal(Math.round(read(both)[0].nz), 1);
  assert.equal(Math.round(read(both, 0, 9)[0].nz), -1);
});

test('small panes and glass lying flat are left out', () => {
  assert.equal(read(pane(0, 0.3, 1, 2, 5)).length, 0);
  assert.equal(read(pane(0, 1, 1, 1.3, 5)).length, 0);
  assert.equal(read([[0, 3, 0], [0, 3, 2], [2, 3, 2]]).length, 0);
});

test('the way the glass is shaded comes along, turned out of the house too', () => {
  const corners = pane(-1, 1, 1, 2.2, 5);
  const xyz = corners.flat();
  const index = corners.map((_, i) => i);
  const { at, width } = paneRooms(xyz, index);
  const inward = corners.flatMap(() => [-0.24, 0, -0.97]); // 14 degrees off, and pointing into the house
  const [p] = panesOf(xyz, index, at, width, 0, 0, inward);
  assert.ok(Math.abs(p.nz - 1) < 1e-6 && Math.abs(p.sx - 0.24) < 0.01 && Math.abs(p.sz - 0.97) < 0.01);
  const [plain] = panesOf(xyz, index, at, width, 0, 0);
  assert.deepEqual([plain.sx, plain.sz], [plain.nx, plain.nz]);
});
