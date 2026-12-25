// The rooms of the café on the corner by the church as they come to the page, as src/world/cafeRooms.test.mjs does for the
// Sparrenhof: its packed files unrolled, the same doors and the same floor as the server's café (shared/corner_cafe.json),
// which rooms are in sight from where, and its own kinds of things kept out of the other café's shaders.
// Run: node --test src/world/cornerCafe.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { hitOf, unpack } from './cafeRoomsPack.ts';
import { roomsSeen } from './cafeRoomsSight.ts';

const file = (name) => new Uint8Array(gunzipSync(readFileSync(new URL(`../../public/models/${name}.bin`, import.meta.url))));
const files = { full: file('corner_cafe_inside'), low: file('corner_cafe_inside_low') };
const data = JSON.parse(readFileSync(new URL('../../shared/corner_cafe.json', import.meta.url), 'utf8'));
const full = unpack(files.full, true);
const { head } = full;
const room = (name) => head.rooms.indexOf(name);
const inPlan = (x, z) => {
  const a = x - head.corner[0], b = z - head.corner[1];
  return [a * head.u[0] + b * head.u[1], a * head.d[0] + b * head.d[1]];
};

test('both files unroll whole: every corner in its room, every triangle on corners of its own, light enough for a phone', () => {
  for (const [name, bytes] of Object.entries(files))
    for (const christmas of [true, false]) {
      const got = unpack(bytes, christmas);
      let triangles = 0;
      for (const b of [...got.rooms.flatMap((r) => Object.values(r).filter(Boolean)), ...got.leaves.map((l) => l.bunch)]) {
        const n = b.position.length / 3;
        triangles += b.index.length / 3;
        assert.ok(b.index.every((i) => i < n), name);
        assert.ok(b.position.every(Number.isFinite), name);
        for (let i = 0; i < n; i += 7) assert.ok(Math.abs(Math.hypot(b.normal[i * 4], b.normal[i * 4 + 1], b.normal[i * 4 + 2]) - 127) < 3, 'a direction for each corner');
      }
      for (const [i, r] of got.rooms.entries()) {
        const s = got.head.seen[i];
        for (const part of ['big', 'small', 'net']) {
          const b = r[part];
          if (!b) continue;
          for (let k = 0; k < b.position.length; k += 3) {
            const [u, d] = inPlan(b.position[k], b.position[k + 2]);
            // (the passage goes on to the billiard room's door to the yard: its end belongs to that room)
            const beside = got.head.rooms[i] === 'billiard' ? 2.2 : 0.75;
            assert.ok(u > s[3] - 0.75 && u < s[4] + beside && d > s[5] - 0.75 && d < s[6] + 0.75, `${name} ${got.head.rooms[i]}: ${u.toFixed(2)}, ${d.toFixed(2)}`);
          }
        }
      }
      if (name === 'full') assert.ok(triangles > 250000 && triangles < 560000, `${triangles}`);
      else assert.ok(triangles > 40000 && triangles < 110000, `${triangles}`);
    }
});

test('its net curtains hang in the rooms with nets, and are seen from the street: not among the small glassware', () => {
  for (const bytes of Object.values(files)) {
    const got = unpack(bytes, false);
    const lace = got.head.kinds.indexOf('lace');
    assert.deepEqual(got.head.rooms.filter((_, i) => got.rooms[i].net), ['taproom', 'cards']);
    for (const r of got.rooms.filter((q) => q.net)) for (let i = 0; i < r.net.more.length; i += 4) assert.equal(got.head.palette[r.net.more[i + 2]][1], lace);
  }
});

test('a shot knows what it hits: curtains let it through, the stove gives sparks, the tables chips', () => {
  const made = (color, kind) => hitOf(head, head.palette.findIndex((p) => p[0] === color && head.kinds[p[1]] === kind));
  const of = (kind) => new Set(head.palette.flatMap((p, i) => (head.kinds[p[1]] === kind ? [hitOf(head, i)] : [])));
  assert.deepEqual([...of('cloth'), ...of('lace')], ['curtain', 'curtain']);
  assert.deepEqual([...of('metal'), ...of('metal_paint')], ['steel', 'steel']);
  assert.deepEqual([...of('marble_worn')], ['stone']);
  assert.deepEqual([...of('wood'), ...of('paint'), ...of('wicker')], ['oak', 'oak', 'oak']);
  assert.equal(made('none', 'none'), 'oak'); // a row that isn't there
});

/** What falls on each thing by the lamps: for each colour in it the surface, and the light over that surface. */
function lampLight({ head, rooms }) {
  return rooms.flatMap((r) => [r.big, r.small]).filter(Boolean).flatMap((b) => Array.from(b.cells.starts.subarray(1), (end, c) => {
    const got = new Map();
    for (let i = b.cells.starts[c]; i < end; i += 3) {
      const v = [b.index[i], b.index[i + 1], b.index[i + 2]];
      const [p, q, r] = v.map((k) => b.position.subarray(k * 3, k * 3 + 3));
      const [x, y, z, s, t, w] = [q[0] - p[0], q[1] - p[1], q[2] - p[2], r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const surface = Math.hypot(y * w - z * t, z * s - x * w, x * t - y * s) / 2;
      const made = head.palette[b.more[v[0] * 4 + 2]].slice(0, 2).join();
      const of = got.get(made) ?? [0, 0];
      got.set(made, [of[0] + surface, of[1] + v.reduce((l, k) => l + (b.lit[k * 4 + 1] / 255) ** 2 / 3, 0) * head.scale[0] * surface]);
    }
    return got;
  }));
}

test('nothing is dark on a phone that is lit in the full version: Low has few corners, and one may lie under a rim', () => {
  const [all, light] = [full, unpack(files.low, true)].map(lampLight);
  assert.equal(all.length, light.length);
  let looked = 0;
  all.forEach((thing, i) => {
    for (const [made, [surface, lit]] of thing) {
      const low = light[i].get(made);
      if (!low || surface < 0.05 || lit / surface < 0.05) continue;
      looked++;
      assert.ok(low[1] / low[0] > (0.4 * lit) / surface, `thing ${i}, ${made}: ${(low[1] / low[0]).toFixed(3)} for ${(lit / surface).toFixed(3)}`);
    }
  });
  assert.ok(looked > 100, `${looked}`);
});

test("the Christmas greens only at Christmas, and the other café's file names none of this one's own kinds", () => {
  const count = (g) => g.rooms.reduce((s, r) => s + Object.values(r).reduce((t, b) => t + (b ? b.index.length : 0), 0), 0);
  assert.ok(count(full) > count(unpack(files.full, false)));
  for (const k of ['tile_cement', 'plaster_smoke', 'opal', 'lace']) {
    assert.ok(head.kinds.includes(k), k);
    assert.ok(!unpack(file('sparrenhof_inside'), true).head.palette.some((p) => head.kinds[p[1]] === k), k);
  }
});

test('a leaf for every panel of every door the server knows, as wide as its panel and as high as its door', () => {
  const panels = data.doors.flatMap((d) => d.panels.map((p, i) => ({ key: `${d.id}/${i}`, wide: Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), high: d.y1 - d.y0 })));
  for (const bytes of Object.values(files)) {
    const { leaves } = unpack(bytes, false);
    assert.deepEqual(leaves.map((l) => `${l.door}/${l.panel}`).sort(), panels.map((p) => p.key).sort());
    for (const l of leaves) {
      const p = panels.find((q) => q.key === `${l.door}/${l.panel}`);
      assert.ok(Math.abs(l.bunch.box[3] - p.wide) < 0.05 && l.bunch.box[0] > -0.05, `${p.key}: ${l.bunch.box[3]} for ${p.wide}`);
      assert.ok(l.bunch.box[4] - l.bunch.box[1] < p.high + 0.03 && l.bunch.box[4] - l.bunch.box[1] > p.high - 0.06, `${p.key}: ${l.bunch.box[4] - l.bunch.box[1]} for ${p.high}`);
    }
  }
});

test('the floors drawn lie on the floor that is walked on', () => {
  assert.ok(Math.abs(head.floor - data.floor) < 1e-6);
});

const middles = head.seen.map((s) => [s[0], s[2]]);
const see = (from, u, d, open = () => false) => roomsSeen(head.through, middles, from, u, d, open).map((i) => head.rooms[i]);

test('which rooms are in sight: the card room through the wide way, the others behind their doors', () => {
  const got = see(room('taproom'), 3, 3);
  assert.equal(got[0], 'taproom');
  assert.ok(got.includes('cards'), got.join());
  for (const no of ['toilets', 'passage']) assert.ok(!got.includes(no), `${no} from the taproom`);
  assert.ok(see(room('billiard'), 9.6, 8.5, (id) => id === 'hoek-toilet1' || id === 'hoek-toilet2' || id === 'hoek-back').length > 1, 'an open door shows what is behind it');
});

test('from the square: the rooms with windows there; from anywhere round it no room twice', () => {
  const front = see(-1, 5, -6);
  assert.ok(front.includes('taproom') && front.includes('cards'), front.join());
  assert.ok(!front.includes('toilets'));
  for (let a = 0; a < 6.28; a += 0.2) {
    const got = see(-1, 6 + 30 * Math.cos(a), 5 + 30 * Math.sin(a));
    assert.equal(new Set(got).size, got.length);
  }
  for (const [i, s] of head.seen.entries())
    for (let k = 0; k < 40; k++) {
      const u = s[3] + (s[4] - s[3]) * ((k * 0.37) % 1), d = s[5] + (s[6] - s[5]) * ((k * 0.61) % 1);
      const got = see(i, u, d, () => true);
      assert.equal(got[0], head.rooms[i]);
      assert.equal(new Set(got).size, got.length);
    }
});
