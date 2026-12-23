import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readLight } from './cafeLight.ts';

const file = (p) => readFileSync(new URL(p, import.meta.url));
const { head, a, b } = readLight(gunzipSync(file('../../public/models/cafe_light.bin')));
const rooms = JSON.parse(file('../data/keet_rooms.json'));
const more = JSON.parse(file('../data/keet_more.json'));

/** Over (u, y, v): the lamps' own light, and the daylight. */
const at = (u, y, v) => {
  const [i, j, k] = [u, y, v].map((x) => Math.floor(x / head.cell));
  const n = ((k * head.size[1] + j) * head.size[0] + i) * 4;
  return { lamps: (a[n + 3] / 255) ** 2 * head.direct, day: (b[n + 3] / 255) ** 2 * head.day };
};

test('the light covers the whole café', () => {
  head.size.forEach((n, i) => assert.ok(n * head.cell >= [5.73, 2.75, 17.44][i], `side ${i}`));
});

test('there is shade under the pool table and the tables, and light on them', () => {
  for (const [u, v, top] of [[2.5, 4.4, 0.8], [1.4, 0.68, 0.74], [3.95, 16.05, 0.75]]) {
    assert.ok(at(u, top + 0.15, v).lamps > 4 * at(u, 0.3, v).lamps, `${u}, ${v}`);
  }
});

test('daylight comes in at the windows', () => {
  assert.ok(at(2.2, 2.2, 0.6).day > 5 * at(2.2, 1.2, 7.2).day);
});

test('a file of another size is refused', () => {
  assert.throws(() => readLight(new TextEncoder().encode('{"size":[2,2,2]}\n123')));
});

// What is added on Medium and up has no block of its own: nobody may walk through it.
test('nothing is added in the way: it stands on furniture, against a wall or over a head', () => {
  const solids = rooms.prisms.filter((p) => p.s !== 0 && p.y1 > 0.3).map((p) => ({ p, us: p.p[0].map((q) => q[0]), vs: p.p[0].map((q) => q[1]) }));
  const over = (u, v, m) => solids.some(({ us, vs }) => u > Math.min(...us) - m && u < Math.max(...us) + m && v > Math.min(...vs) - m && v < Math.max(...vs) + m);
  for (const p of more.dressing) {
    const spots = p[0] === 'b' || p[0] === 'l' ? [[p[1], p[2], p[3]]] : [[p[1], p[2], p[3]], [p[4], p[5], p[6]]];
    for (const [u, y, v] of spots) if (y < 1.9) assert.ok(over(u, v, 0.2), `${p[0]} at ${u}, ${y}, ${v}`);
  }
});
