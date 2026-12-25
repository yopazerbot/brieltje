// The church's rooms as they come to the page: the packed files unrolled (cafeRoomsPack.ts), with the same floors and doors as the
// server's church (shared/church.mjs), where the sun comes in, and which rooms show in the picture (churchSight.ts).
// Run: node --test src/world/churchRooms.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import * as THREE from 'three';
import { unpack } from './cafeRoomsPack.ts';
import { ChurchSight, empty, roomOf } from './churchSight.ts';
import { makeChurch } from '../../shared/church.mjs';

const file = (name) => new Uint8Array(gunzipSync(readFileSync(new URL(`../../public/models/church_inside${name}.bin`, import.meta.url))));
const files = { full: file(''), low: file('_low') };
const data = JSON.parse(readFileSync(new URL('../../shared/church.json', import.meta.url), 'utf8'));
const church = makeChurch(data, 0);
const { head } = unpack(files.low, true);
const room = (name) => head.rooms.indexOf(name);

test('both files unroll whole, at Christmas and not: every triangle on corners of its own, each lit and with a direction', () => {
  for (const [name, bytes] of Object.entries(files))
    for (const christmas of [true, false]) {
      const got = unpack(bytes, christmas);
      let triangles = 0;
      for (const b of [...got.rooms.flatMap((r) => Object.values(r).filter(Boolean)), ...got.leaves.map((l) => l.bunch)]) {
        const n = b.position.length / 3;
        triangles += b.index.length / 3;
        assert.ok(b.index.every((i) => i < n) && b.position.every(Number.isFinite), name);
        for (let i = 0; i < n; i += 7) assert.ok(Math.abs(Math.hypot(b.normal[i * 4], b.normal[i * 4 + 1], b.normal[i * 4 + 2]) - 127) < 3, 'a direction for each corner');
      }
      if (name === 'full') assert.ok(triangles > 400000 && triangles < 650000, `${triangles}`);
      else assert.ok(triangles > 90000 && triangles < 170000, `light enough for a phone: ${triangles}`);
    }
});

test('the page\'s rooms and doors are the server\'s', () => {
  const doors = new Set(head.through.map((t) => t[8]).filter(Boolean));
  assert.deepEqual([...doors].toSorted(), church.doors.map((d) => d.id).toSorted());
  // Each room's floor lies as high as the one that is walked on there.
  const holds = (ring, x, z) => ring.reduce((c, [ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !c : c;
  }, false);
  head.rooms.forEach((name, i) => {
    if (name === 'tower') return; // its foot is the porch's
    const { x, z } = church.point([head.seen[i][0], head.seen[i][2], 0]);
    const floors = church.rooms.filter((r) => holds(r.p, x, z)).map((r) => r.y);
    assert.ok(floors.some((y) => Math.abs(y - head.floors[i]) < 0.02), `${name}: ${head.floors[i]}, walked on at ${floors}`);
  });
});

test('the sun comes into the rooms by the front door and the tower\'s openings, and nowhere else', () => {
  /** Whether a straight line from (u, y, n) along (a, b, c) meets one of the boxes that keep the sun out. */
  const stopped = (from, way) => data.sun.some(([u0, u1, n0, n1, y0, y1]) => {
    let near = 1e-6, far = Infinity;
    for (const [p, d, lo, hi] of [[from[0], way[0], u0, u1], [from[1], way[1], y0, y1], [from[2], way[2], n0, n1]]) {
      if (Math.abs(d) < 1e-9) {
        if (p < lo || p > hi) return false;
        continue;
      }
      const a = (lo - p) / d, b = (hi - p) / d;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    return near < far;
  });
  const outer = head.through.filter((o) => o[1] < 0);
  assert.equal(outer.length, 10);
  /** Whether that line goes out by one of the openings, or right past its edge. */
  const goesOut = (from, way) => outer.some(([, , u0, n0, u1, n1, foot, top]) => {
    const across = u0 === u1;
    const t = across ? (u0 - from[0]) / way[0] : (n0 - from[2]) / way[2];
    const y = from[1] + way[1] * t, at = across ? from[2] + way[2] * t : from[0] + way[0] * t;
    const [lo, hi] = across ? [n0, n1] : [u0, u1];
    return t > 0 && y > foot - 0.4 && y < top + 0.4 && at > Math.min(lo, hi) - 0.4 && at < Math.max(lo, hi) + 0.4;
  });
  let through = 0, held = 0;
  head.rooms.forEach((name, i) => {
    const [, , , u0, u1, n0, n1] = head.seen[i];
    const heights = name === 'tower' ? [2, 5, 7.5, 9, 11, 13.6, 14.4] : name === 'nave' ? [0.4, 1.9, 5] : [0.4, 1.9];
    for (const y of heights) for (const a of [0.15, 0.5, 0.85]) for (const b of [0.15, 0.5, 0.85]) {
      const from = [u0 + (u1 - u0) * a, y + (head.floors[i] > 0.31 ? head.floors[i] : 0), n0 + (n1 - n0) * b];
      for (let turn = 0; turn < 360; turn += 7.5) for (const up of [4, 12, 25, 40, 60]) {
        const r = Math.PI / 180, way = [Math.cos(turn * r) * Math.cos(up * r), Math.sin(up * r), Math.sin(turn * r) * Math.cos(up * r)];
        if (stopped(from, way)) held++;
        else {
          through++;
          assert.ok(goesOut(from, way), `${name}: the sun at ${turn}, ${up} high reaches ${from.map((v) => v.toFixed(2))}`);
        }
      }
    }
  });
  assert.ok(held > 20000 && through > 100, `${held} held, ${through} let in`);
  // Straight in by the middle of each of them.
  for (const [room, , u0, n0, u1, n1, foot, top] of outer) {
    const at = [(u0 + u1) / 2, (foot + top) / 2, (n0 + n1) / 2], [mu, , mn] = head.seen[room];
    const out = u0 === u1 ? [Math.sign(u0 - mu), 0, 0] : [0, 0, Math.sign(n0 - mn)];
    assert.ok(!stopped([at[0] - out[0] * 0.3, at[1], at[2] - out[2] * 0.3], out), `shut: ${at}`);
  }
  // What falls in by the front door stays in the porch: none of it on the stairs behind its partition, nor on the loft over it.
  const front = outer.find((o) => o[8] === 'church-front');
  const stairs = Array.from({ length: 12 }, (_, i) => [-14 - i * 0.24, 0.5 + i * 0.172]);
  for (const [u, y] of [...stairs, [-15, 3.45]]) for (const n of y > 3 ? [0.3, 1.5] : [-1.95, -1.55, -1.2]) for (const s of [-1, 0, 1]) for (const h of [0.5, 1.6, 2.8]) {
    assert.ok(stopped([u, y, n], [front[2] - u, h - y, s - n]), `from the front door onto ${u}, ${n}`);
  }
});

/** What shows from the eye at (u, y, n) that looks to (tu, ty, tn); `open`: the doors that stand open. */
const sight = new ChurchSight(head.through, head.seen.map((s) => [s[0], s[2]]));
function look([u, y, n], to, from, open = []) {
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 2000);
  // The plan's own axes are a mirror image of the world's: u, up, n with n to the left of u.
  const plan = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  camera.position.set(u, y, -n);
  camera.lookAt(to[0], to[1], -to[2]);
  camera.updateMatrixWorld();
  const clip = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).multiply(plan);
  sight.look(clip.elements, from === '' ? -1 : room(from), u, y, n, (id) => open.includes(id));
  return { rooms: sight.rooms.map((i) => head.rooms[i]), out: [...sight.parts.at(-1)], of: (name) => [...sight.parts[room(name)]] };
}
const wide = (p) => Math.min(1, p[1]) - Math.max(-1, p[0]);

test('from the ground with the doors shut nothing of the inside shows but the bells\' room, high up', () => {
  const shut = look([-34, 1.95, 5], [-18, 3, 0], '');
  assert.deepEqual(shut.rooms, ['tower']);
  assert.ok(shut.of('tower')[2] > 0.3, 'only over the ground, where its openings are');
  for (const [u, n] of [[-60, 0], [-45, -20], [-30, 20], [0, 30], [0, -30], [40, 0]]) assert.deepEqual(look([u, 1.95, n], [-16, 6, 0], '').rooms.filter((r) => r !== 'tower'), [], `${u}, ${n}`);
});

test('in by the front door and out again: at every centimetre of the way the porch shows', () => {
  let last = -1;
  for (const way of [1, -1])
    for (let k = 0; k <= 400; k++) {
      const u = way > 0 ? -20 + k / 100 : -16 - k / 100;
      last = roomOf(head, last, u, 1.95, 0);
      const got = look([u, 1.95, 0], [-10, 1.95, 0], last < 0 ? '' : head.rooms[last], ['church-front', 'church-porch']);
      assert.ok(got.rooms.includes('porch'), `${way > 0 ? 'in' : 'out'} at ${u}`);
      if (u < -18.6 || u > -17.9) assert.equal(last < 0 ? '' : head.rooms[last], u < -18 ? '' : 'porch');
    }
});

test('through the front door one sees only what stands behind it', () => {
  const got = look([-34, 1.95, 0], [-18, 1.95, 0], '', ['church-front', 'church-porch', 'church-tower']);
  for (const name of ['porch', 'nave', 'transept', 'choir']) assert.ok(got.rooms.includes(name), name);
  assert.ok(!got.rooms.includes('sacn') && !got.rooms.includes('sacs'));
  assert.ok(wide(got.of('nave')) < 0.25, `${wide(got.of('nave'))}`);
  assert.ok(wide(got.of('choir')) <= wide(got.of('nave')) && wide(got.of('nave')) <= wide(got.of('porch')), 'narrower from door to door');
  // From the side no more than the porch.
  assert.deepEqual(look([-22, 1.95, 7], [-18, 1.95, 0], '', ['church-front', 'church-porch']).rooms.filter((r) => r !== 'tower'), ['porch']);
});

test('in the nave the outdoors shows by the open doors only', () => {
  const open = ['church-front', 'church-porch', 'church-tower'];
  assert.ok(empty(look([-6, 1.95, 0], [8, 2, 0], 'nave', open).out), 'to the altar');
  const back = look([-6, 1.95, 0], [-14, 1.95, 0], 'nave', open).out;
  assert.ok(!empty(back) && wide(back) < 0.5, 'to the doors');
  assert.ok(empty(look([-6, 1.95, 0], [-14, 1.95, 0], 'nave').out), 'the doors shut');
  assert.ok(empty(look([10, 2.7, 0], [11, 2.4, 5], 'choir', ['church-sacn']).out));
});

test('on the stairs and by the bells one looks out, and an opening one stands in hides nothing', () => {
  assert.ok(!empty(look([-15.9, 14.4, 0], [-18, 14, 0.6], 'tower').out));
  const door = look([-17.9, 1.95, 0], [-14, 1.95, 0], 'porch', ['church-front']);
  assert.deepEqual(door.out.map((v) => Math.sign(v) * Math.min(2, Math.abs(v))), [-2, 2, -2, 2]);
});
