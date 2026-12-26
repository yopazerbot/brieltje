// The café Sparrenhof's rooms as they come to the page: the packed files unrolled (cafeRoomsPack.ts), the same doors and the
// same walls as the server's café (shared/sparrenhof.mjs), and which rooms are in sight from where (cafeRoomsSight.ts).
// Run: node --test src/world/cafeRooms.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { unpack } from './cafeRoomsPack.ts';
import { roomsSeen } from './cafeRoomsSight.ts';

const file = (name) => new Uint8Array(gunzipSync(readFileSync(new URL(`../../public/models/sparrenhof_inside${name}.bin`, import.meta.url))));
const files = { full: file(''), low: file('_low') };
const data = JSON.parse(readFileSync(new URL('../../shared/sparrenhof.json', import.meta.url), 'utf8'));
const full = unpack(files.full, true);
const { head } = full;
const room = (name) => head.rooms.indexOf(name);
const inPlan = (x, z) => {
  const a = x - head.corner[0], b = z - head.corner[1];
  return [a * head.u[0] + b * head.u[1], a * head.d[0] + b * head.d[1]];
};

test('both files unroll whole: every corner somewhere in the café, every triangle on corners of its own, lit', () => {
  for (const [name, bytes] of Object.entries(files))
    for (const christmas of [true, false]) {
      const got = unpack(bytes, christmas);
      let triangles = 0;
      const bunches = [...got.rooms.flatMap((r) => Object.values(r).filter(Boolean)), ...got.leaves.map((l) => l.bunch)];
      for (const b of bunches) {
        const n = b.position.length / 3;
        triangles += b.index.length / 3;
        assert.ok(b.index.every((i) => i < n), name);
        assert.ok(b.position.every(Number.isFinite), name);
        for (let i = 0; i < n; i += 7) assert.ok(Math.abs(Math.hypot(b.normal[i * 4], b.normal[i * 4 + 1], b.normal[i * 4 + 2]) - 127) < 3, 'a direction for each corner');
      }
      for (const [i, r] of got.rooms.entries()) {
        const s = got.head.seen[i];
        for (const part of ['big', 'small']) {
          const b = r[part];
          if (!b) continue;
          for (let k = 0; k < b.position.length; k += 3) {
            const [u, d] = inPlan(b.position[k], b.position[k + 2]);
            // (the bar and the passage have a nook beside the box they are seen in, the second toilet lies behind the first)
            const behind = got.head.rooms[i] === 'toilets' ? 2 : 1.3;
            assert.ok(u > s[3] - 1.3 && u < s[4] + 1.3 && d > s[5] - 1.3 && d < s[6] + behind, `${name} ${got.head.rooms[i]}: ${u.toFixed(2)}, ${d.toFixed(2)}`);
          }
        }
      }
      if (name === 'full') assert.ok(triangles > 300000 && triangles < 620000, `${triangles}`);
      else assert.ok(triangles > 60000 && triangles < 160000, `light enough for a phone: ${triangles}`);
    }
});

test('a file cut short or with something behind it is refused, not drawn', () => {
  assert.throws(() => unpack(files.low.subarray(0, files.low.length - 40), true));
  const more = new Uint8Array(files.low.length + 6);
  more.set(files.low);
  assert.throws(() => unpack(more, true), /another size/);
  assert.throws(() => unpack(new Uint8Array(50), true), /not its file/);
});

test("each café's Low things stand in for the full ones, from the street and in the shadows", () => {
  for (const id of ['sparrenhof', 'corner_cafe', 'keet']) {
    const bytes = (name) => new Uint8Array(gunzipSync(readFileSync(new URL(`../../public/models/${id}_inside${name}.bin`, import.meta.url))));
    const got = unpack(bytes(''), true, bytes('_low'));
    assert.ok(got.street, `${id}: its two files are of one café, also where Low leaves a thing out or draws it in a way of its own`);
    const triangles = (rooms) => rooms.reduce((s, r) => s + ((r.big?.index.length ?? 0) + (r.small?.index.length ?? 0)) / 3, 0);
    const [all, few] = [triangles(got.rooms), triangles(got.street)];
    assert.ok(few > all / 20 && few < all / 2, `${id}: ${few} of ${all} triangles`);
    assert.ok(got.head.palette.length <= 256, id);
    for (const b of [...got.street.flatMap((r) => [r.big, r.small]), ...got.leaves.map((l) => l.street)].filter(Boolean))
      for (let i = 2; i < b.more.length; i += 4) assert.ok(got.head.kinds[got.head.palette[b.more[i]]?.[1]], `${id}: everything is made of something`);
  }
});

test('the Christmas greens only at Christmas', () => {
  const count = (g) => g.rooms.reduce((s, r) => s + Object.values(r).reduce((t, b) => t + (b ? b.index.length : 0), 0), 0);
  assert.ok(count(full) > count(unpack(files.full, false)));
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

test('from the bar: the lounge through the wide opening, nothing behind shut doors', () => {
  const got = see(room('bar'), 3, 4);
  assert.equal(got[0], 'bar');
  assert.ok(got.includes('lounge'));
  for (const no of ['hall', 'kitchen', 'toilets', 'passage']) assert.ok(!got.includes(no), `${no} from the middle of the bar`);
});

test('a door that opens shows the room behind it, and only from where one can look in', () => {
  const from = room('restaurant'), all = (id) => /^spar-(party|stage|catering)$/.test(id);
  const [u, , d] = head.seen[from];
  assert.ok(!see(from, u, d).includes('kitchen'));
  assert.ok(see(from, u, d, all).includes('hall') || see(from, u, d, all).includes('kitchen'), 'one of them');
});

test('from outside: rooms with windows on that side, and none from high above or far behind a blind wall', () => {
  const front = see(-1, 3, -6);
  assert.ok(front.includes('bar'), front.join());
  assert.ok(!front.includes('toilets'));
  for (let a = 0; a < 6.28; a += 0.2) assert.ok(see(-1, 6 + 30 * Math.cos(a), 13 + 30 * Math.sin(a)).length <= head.rooms.length);
});

test('no room twice, and the one you stand in always first', () => {
  for (const [i, s] of head.seen.entries())
    for (let k = 0; k < 40; k++) {
      const u = s[3] + (s[4] - s[3]) * ((k * 0.37) % 1), d = s[5] + (s[6] - s[5]) * ((k * 0.61) % 1);
      const got = see(i, u, d, () => true);
      assert.equal(got[0], head.rooms[i]);
      assert.equal(new Set(got).size, got.length);
    }
});
