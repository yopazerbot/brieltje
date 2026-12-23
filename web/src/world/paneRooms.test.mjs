import test from 'node:test';
import assert from 'node:assert/strict';
import { paneRooms } from './paneRooms.ts';

const quad = (m, a, b, c, d) => {
  const n = m.xyz.length / 3;
  m.xyz.push(...a, ...b, ...c, ...d);
  m.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} is not ${b}`);

test('each window gets its own middle, foot, height and width, in a wall at any angle', () => {
  const m = { xyz: [], index: [] };
  quad(m, [0, 1, 0], [2, 1, 0], [2, 2.5, 0], [0, 2.5, 0]);
  quad(m, [5, 4, 5], [5.6, 4, 5.8], [5.6, 5.2, 5.8], [5, 5.2, 5]);
  const { at, width } = paneRooms(m.xyz, m.index);
  [1, 1, 0, 1.5].forEach((v, k) => near(at[k], v));
  near(width[0], 2);
  [5.3, 4, 5.4, 1.2].forEach((v, k) => near(at[4 * 4 + k], v));
  near(width[4], 1);
});

test('two halves of one window that share an edge are one', () => {
  const m = { xyz: [], index: [] };
  quad(m, [0, 0, 0], [1, 0, 0], [1, 2, 0], [0, 2, 0]);
  quad(m, [1, 0, 0], [2, 0, 0], [2, 2, 0], [1, 2, 0]);
  const { width } = paneRooms(m.xyz, m.index);
  for (const w of width) near(w, 2);
});

test('a solar panel and a sliver are no windows', () => {
  const m = { xyz: [], index: [] };
  quad(m, [0, 3, 0], [2, 3, 0], [2, 3.3, 1], [0, 3.3, 1]);
  quad(m, [0, 0, 0], [2, 0, 0], [2, 0.1, 0], [0, 0.1, 0]);
  assert.deepEqual([...paneRooms(m.xyz, m.index).width], new Array(8).fill(0));
});
