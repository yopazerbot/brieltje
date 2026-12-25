// A café seen from the street: Low's things stand in for the full ones, in the full file's colours and light (cafeRoomsPack.ts
// `street`), and what stands in a room lies in cells, so only what is in view is drawn (world/viewCells.ts).
// Run: node --test src/world/cafeStreet.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { buffers, unpack } from './cafeRoomsPack.ts';

const file = (name) => new Uint8Array(gunzipSync(readFileSync(new URL(`../../public/models/${name}.bin`, import.meta.url))));
const CAFES = ['sparrenhof', 'corner_cafe'];
const files = Object.fromEntries(CAFES.map((id) => [id, { full: file(`${id}_inside`), low: file(`${id}_inside_low`) }]));
const triangles = (b) => (b ? b.index.length / 3 : 0);
/** The things in a bunch, one by one: its triangles, its first corner and how many it has, its surface, and what it is known by. */
function things(b) {
  if (!b) return [];
  const { starts, boxes } = b.cells;
  return Array.from({ length: starts.length - 1 }, (_, c) => {
    const index = b.index.subarray(starts[c], starts[c + 1]);
    const first = index.reduce((m, v) => Math.min(m, v), Infinity), last = index.reduce((m, v) => Math.max(m, v), 0);
    let surface = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => b.position.subarray(index[i + k] * 3, index[i + k] * 3 + 3));
      const [x, y, z, u, v, w] = [q[0] - p[0], q[1] - p[1], q[2] - p[2], r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      surface += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) / 2;
    }
    return { triangles: index.length / 3, first, n: last + 1 - first, surface, known: `${index.length} ${[...boxes.subarray(c * 6, c * 6 + 6)].map((v) => v.toFixed(3))}` };
  });
}

for (const id of CAFES) {
  const { full, low } = files[id];
  const got = unpack(full, true, low);
  const own = unpack(low, true);
  const { head, rooms, street } = got;
  const picture = head.kinds.indexOf('picture');

  test(`${id}: every room has its things for the street too, a third of the triangles at most`, () => {
    for (const [i, r] of rooms.entries()) assert.equal(!!r.big, !!street[i].big, head.rooms[i]);
    const [a, b] = [rooms, street].map((l) => l.reduce((s, r) => s + triangles(r.big) + triangles(r.small), 0));
    assert.ok(b < a / 3 && b < 125000, `${b} for ${a}`);
  });

  test(`${id}: each is Low's, or the full one where Low has no more than a sketch of it`, () => {
    for (const [i, r] of rooms.entries()) for (const part of ['big', 'small']) {
      const [full, light, now] = [r[part], own.rooms[i][part], street[i][part]].map(things);
      assert.deepEqual([full.length, now.length], [light.length, light.length]);
      const drawn = new Set(now.map((t) => t.known));
      const pictures = new Set(things(r[part]).filter((t) => { for (let v = t.first; v < t.first + t.n; v++) if (head.palette[r[part].more[v * 4 + 2]][1] === picture) return true; return false; }).map((t) => t.known));
      full.forEach((t, k) => {
        const whole = pictures.has(t.known) || (t.triangles < 3000 && light[k].surface < 0.49 * t.surface);
        if (whole) assert.ok(drawn.has(t.known), `${head.rooms[i]} ${part} ${k}`);
        else if (light[k].surface > 0.51 * t.surface) assert.ok(drawn.has(light[k].known), `${head.rooms[i]} ${part} ${k}`);
      });
    }
  });

  test(`${id}: Low's things have the same colours there and are as brightly lit`, () => {
    for (const [i, r] of own.rooms.entries()) {
      const [was, now] = [r.big, street[i].big];
      const known = new Map(things(was).map((t) => [t.known, t]));
      let clipped = 0, corners = 0;
      for (const t of things(now)) {
        const from = known.get(t.known);
        if (!from) continue; // a full one
        corners += t.n;
        for (let c = 0; c < t.n; c++) {
          const v = (from.first + c) * 4, w = (t.first + c) * 4;
          assert.deepEqual(head.palette[now.more[w + 2]], own.head.palette[was.more[v + 2]]);
          assert.equal(now.more[w + 3], i);
          for (const [a, b, k] of [[was.lit[v], now.lit[w], 0], [was.lit[v + 1], now.lit[w + 1], 0], [was.lit[v + 2], now.lit[w + 2], 0], [was.lit[v + 3], now.lit[w + 3], 1], [was.more[v], now.more[w], 2], [was.more[v + 1], now.more[w + 1], 3]]) {
            if (b === 255) clipped++; // brighter than the full file goes: a lamp's own glass
            else assert.ok(Math.abs(a * Math.sqrt(own.head.scale[k]) - b * Math.sqrt(head.scale[k])) <= 0.6 * Math.sqrt(head.scale[k]), `${a} and ${b}`);
          }
        }
      }
      assert.ok(corners > 0.7 * (was.more.length / 4), head.rooms[i]);
      assert.ok(clipped < 0.03 * 6 * corners, `${clipped} numbers in ${corners} corners`);
    }
  });

  test(`${id}: the pictures on the walls stay the full ones, for Low has only sketches of them`, () => {
    const faces = (list, palette) => list.reduce((s, r) => s + (r.small ? r.small.index.filter((v) => palette[r.small.more[v * 4 + 2]][1] === picture).length : 0), 0);
    assert.ok(faces(rooms, head.palette) > 0);
    assert.equal(faces(street, head.palette), faces(rooms, head.palette));
  });

  test(`${id}: the full things are what they are without Low's file`, () => {
    const plain = unpack(full, true);
    assert.equal(plain.street, null);
    assert.ok(head.palette.length <= 256);
    assert.deepEqual(head.palette.slice(0, plain.head.palette.length), plain.head.palette);
    for (const [i, r] of plain.rooms.entries()) assert.deepEqual(r.big, rooms[i].big);
  });

  test(`${id}: the cells follow each other through all of a mesh, and each box holds its thing`, () => {
    for (const b of [...rooms, ...street].flatMap((r) => Object.values(r)).concat(got.leaves.flatMap((l) => [l.bunch, l.street])).filter(Boolean)) {
      const { starts, boxes } = b.cells;
      assert.equal(starts[0], 0);
      assert.equal(starts.at(-1), b.index.length);
      for (let c = 0; c + 1 < starts.length; c++) {
        assert.ok(starts[c + 1] > starts[c]);
        for (let i = starts[c]; i < starts[c + 1]; i++) for (let k = 0; k < 3; k++) {
          const v = b.position[b.index[i] * 3 + k];
          if (v < boxes[c * 6 + k] - 1e-5 || v > boxes[c * 6 + 3 + k] + 1e-5) assert.fail(`thing ${c}: ${v}`);
        }
      }
    }
  });

  test(`${id}: its doors' leaves are there for the street too, in the same place`, () => {
    for (const l of got.leaves) {
      const at = `${l.door}/${l.panel}`;
      assert.ok(triangles(l.street) > 100 && triangles(l.street) < triangles(l.bunch) * 0.4, at);
      l.bunch.box.forEach((v, k) => assert.ok(Math.abs(v - l.street.box[k]) < 0.06, `${at}: ${v} and ${l.street.box[k]}`));
    }
  });

  test(`${id}: all of it goes from the worker to the page without a copy, each array once`, () => {
    const all = buffers(got);
    assert.equal(new Set(all).size, all.length);
    assert.ok(street.every((r) => !r.big || all.includes(r.big.index.buffer)));
  });
}

test("another café's file is not taken for its own", () => {
  assert.equal(unpack(files.sparrenhof.full, true, files.corner_cafe.low).street, null);
});
