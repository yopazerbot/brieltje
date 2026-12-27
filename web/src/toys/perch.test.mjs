import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { makeChurch } from '../../shared/church.mjs';
import { makeTerrain } from '../../shared/terrain.mjs';
import { AHEAD, boxOf, deskAt, feetAt, ON_RAIL, perchNear, seatUnder } from './perch.ts';

/** A flat floor at height 0 with blocks on it: [x0, z0, x1, z1, top, mat?, name?]. */
function floors(blocks) {
  const over = (x, z) => blocks.filter(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  return {
    ledgeAt(x, z, floor, lo, hi) {
      const best = over(x, z).filter((b) => b[4] >= floor + lo).sort((a, b) => b[4] - a[4])[0];
      return best && best[4] <= floor + hi ? { y: best[4], ring: [[best[0], best[1]], [best[2], best[1]], [best[2], best[3]], [best[0], best[3]]], mat: best[5], name: best[6] } : null;
    },
    groundAt: (x, z, feet, step) => ({ y: Math.max(0, ...over(x, z).filter((b) => b[4] <= feet + step).map((b) => b[4])) }),
    boxFree: (cx, cz, yaw, hl, hw, y0) => !blocks.some(([x0, z0, x1, z1, top]) => top > y0 && x1 > cx - hw && x0 < cx + hw && z1 > cz - hl && z0 < cz + hl),
  };
}
const near = (a, b, e = 0.02) => Math.abs(a - b) < e;
const way = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];

test('a low wall: you sit on the side you stand on, the feet before it', () => {
  const w = floors([[-2, -0.2, 2, 0.2, 0.45, 'concrete']]);
  const p = perchNear(w, [], 0.3, -0.9, 0, Math.PI); // south of it, looking at it (+z)
  assert.ok(p);
  assert.ok(near(p.yaw, 0) || near(Math.abs(p.yaw), 2 * Math.PI), 'looks away from the wall, to -z');
  assert.ok(near(p.x, 0.3) && near(p.y, 0.45) && near(p.floor, 0));
  assert.ok(near(p.from[1], p.z - AHEAD), 'it stands where the feet will be');
  assert.equal(p.table, false);
});

test('a chair with a back: you sit away from the back, wherever you stand', () => {
  const chair = [[-0.22, -0.22, 0.22, 0.22, 0.46], [-0.22, 0.2, 0.22, 0.25, 0.9]];
  for (const [x, z, yaw] of [[0, -0.8, Math.PI], [0.8, -0.1, Math.PI / 2]]) {
    const p = perchNear(floors(chair), [], x, z, 0, yaw);
    assert.ok(p, `from ${x}, ${z}`);
    const [fx, fz] = way(p.yaw);
    assert.ok(near(fx, 0) && near(fz, -1), 'the back is behind you');
  }
});

test('a chair at a table: onto it from beside, facing the table', () => {
  const w = floors([[-0.21, -0.21, 0.21, 0.21, 0.46], [-0.6, -1.0, 0.6, -0.3, 0.75]]);
  const p = perchNear(w, [], 0.75, 0, 0, Math.PI / 2);
  assert.ok(p?.table);
  const [fx, fz] = way(p.yaw);
  assert.ok(near(fx, 0) && near(fz, -1));
  assert.ok(p.from[0] > 0.4 && Math.abs(p.from[1]) < 0.3, 'you stand on its free side first');
});

test('not on a table, a hedge, a trampoline, a step or a wall too high', () => {
  for (const block of [[-1, -0.4, 1, 0.4, 0.76], [-1, -0.4, 1, 0.4, 0.45, 'hedge'], [-1, -0.4, 1, 0.4, 0.5, 'trampoline'], [-1, -0.4, 1, 0.4, 0.18], [-1, -0.4, 1, 0.4, 1.1],
    [-1, -0.4, 1, 0.4, 0.5, 'stair', 'stairs'], [-1, -0.4, 1, 0.4, 0.5, 'stair', 'church-stairs']]) {
    assert.equal(perchNear(floors([block]), [], 0, -0.9, 0, Math.PI), null, JSON.stringify(block));
  }
});

test('a known bench: a free place along it, never from behind, never the legs through its back', () => {
  const bench = [0, 0, 0, 0.7, 0.46]; // looks to -z
  const w = floors([[-0.95, -0.1, 0.95, 0.25, 0.8]]); // seat and back in one block
  const at = perchNear(w, [bench], 0.2, -0.7, 0, Math.PI);
  assert.ok(near(at.x, 0.2) && near(at.z, 0) && near(at.y, 0.46));
  // Someone sits there: beside them, on the nearer side with room.
  const beside = perchNear(w, [bench], 0.2, -0.7, 0, Math.PI, (x) => Math.abs(x - 0.2) > 0.42);
  assert.ok(near(beside.x, 0.2 - 0.62), `${beside.x}`);
  assert.equal(perchNear(w, [bench], 0.2, -0.7, 0, Math.PI, () => false), null, 'full');
  assert.equal(perchNear(w, [bench], 0, 0.9, 0, 0), null, 'from behind');
  assert.equal(perchNear(w, [bench], 0, -2.2, 0, Math.PI), null, 'too far');
});

test('a bar stool: the feet go up onto its rail, one after the other', () => {
  const stool = [0, 0, 0, 0, 0.83, 0.31];
  const p = perchNear(floors([[-1, -1.0, 1, -0.4, 1.1]]), [stool], 0.6, 0.1, 0, Math.PI / 2);
  assert.ok(p.table && near(p.rail, 0.31) && near(p.y, 0.83));
  const start = feetAt(0, p.from, p.x, p.z, p.yaw, p.rail);
  const end = feetAt(1, p.from, p.x, p.z, p.yaw, p.rail);
  for (const f of start) assert.ok(near(f[1], 0), 'both on the floor');
  for (const f of end) assert.ok(near(f[1], 0.31, 0.01) && near(f[2], -ON_RAIL), 'both on the rail');
  const half = feetAt(0.42, p.from, p.x, p.z, p.yaw, p.rail);
  assert.ok(Math.abs(half[0][1] - half[1][1]) > 0.1, 'one at a time');
});

test('sitting straight down the feet stay where they are', () => {
  const from = [0, -AHEAD];
  for (let k = 0; k <= 1; k += 0.1) {
    const [l, r] = feetAt(k, from, 0, 0, 0);
    for (const f of [l, r]) assert.ok(near(f[1], 0) && near(f[2], -AHEAD), `k ${k}`);
    assert.ok(Math.abs(l[0]) > 0.09 && Math.abs(l[0]) < 0.13 && near(l[0], -r[0]));
  }
});

test('someone else sits when they are down inside a seat, not on a mat or a floor', () => {
  const bench = [5, 5, 0, 0.7, 0.46];
  const w = floors([[-0.2, -0.2, 0.2, 0.2, 0.45], [2, 2, 3, 3, 0.5, 'trampoline']]);
  assert.ok(near(seatUnder(w, [bench], 0, 0, 0).y, 0.45));
  assert.ok(near(seatUnder(w, [bench], 5.5, 5.05, 0).y, 0.46));
  assert.equal(seatUnder(w, [bench], 5, 5.5, 0), null);
  assert.equal(seatUnder(w, [bench], 2.5, 2.5, 0), null);
  assert.equal(seatUnder(w, [bench], 9, 9, 0), null);
  // Up in a tree hut: only for someone up there.
  assert.equal(seatUnder(w, [[8, 8, 0, 0.7, 0.46, 0, 4]], 8, 8, 0), null);
  assert.ok(seatUnder(w, [[8, 8, 0, 0.7, 0.46, 0, 4]], 8, 8, 4));
});

test('an outline\'s rectangle, turned any way', () => {
  for (const q of [0, 0.4, 1.3, 2.9]) {
    const [s, c] = [Math.sin(q), Math.cos(q)];
    const ring = [[-1, -0.25], [1, -0.25], [1, 0.25], [-1, 0.25]].map(([a, b]) => [3 + a * c - b * s, -2 + a * s + b * c]);
    const b = boxOf(ring);
    assert.ok(near(b.x, 3) && near(b.z, -2) && near(b.hl, 1) && near(b.hw, 0.25));
    assert.ok(near(Math.abs(b.ax * c + b.az * s), 1));
  }
});

test('the seats out of the café\'s plan and the church\'s: numbers that fit a seat, none twice', () => {
  const { seats } = JSON.parse(readFileSync(new URL('../data/seats.json', import.meta.url), 'utf8'));
  assert.ok(seats.length > 60);
  const seen = new Set();
  for (const [x, z, yaw, half, h, rail, at, top, edge] of seats) {
    assert.ok([x, z, yaw, half, h].every(Number.isFinite));
    assert.ok(h > 0.35 && h < 0.9 && half >= 0 && half < 4 && Math.abs(yaw) <= Math.PI + 1e-6);
    assert.ok(!rail || (rail > 0.2 && rail < 0.4 && h > 0.7));
    assert.ok(at == null || Number.isFinite(at), 'the height of its floor, where others lie over it');
    assert.ok(top === undefined || (top - h > 0.14 && top - h < 0.42 && edge >= 0.1 && edge < 0.56), 'a table the forearms reach');
    const key = `${x.toFixed(1)} ${z.toFixed(1)}`;
    assert.ok(!seen.has(key), key);
    seen.add(key);
  }
});

test('a table before the seat takes the forearms; none too high, too far or too low', () => {
  const at = (top, near) => deskAt(floors([[-0.5, -1.2, 0.5, near, top]]), 0, 0, 0, 0.46, 0);
  const [top, edge] = at(0.75, -0.3);
  assert.ok(near(top, 0.75) && near(edge, 0.32, 0.03));
  assert.equal(at(1.1, -0.3), null, 'a counter over the chin');
  assert.equal(at(0.5, -0.3), null, 'a low one');
  assert.equal(at(0.75, -0.7), null, 'out of reach');
  // A chair of the café at its table: the same for whoever sees someone else sit there.
  const w = floors([]);
  const chair = [10, 5, 0, 0, 0.485, 0, null, 0.75, 0.33];
  assert.deepEqual(perchNear(w, [chair], 10, 5.5, 0, 0).desk, [0.75, 0.33]);
  assert.deepEqual(seatUnder(w, [chair], 10, 5, 0).desk, [0.75, 0.33]);
  assert.equal(perchNear(w, [[10, 5, 0, 0, 0.485]], 10, 5.5, 0, 0).desk, null);
});

test('the church\'s chairs: from the way before them, not over their backs, nor from the roof walk over them', () => {
  const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const terrain = makeTerrain(read('../../shared/terrain.json'));
  const load = (file, deps, name) => new Function(...Object.keys(deps), `${stripTypeScriptTypes(readFileSync(new URL(file, import.meta.url), 'utf8')
    .replace(/^import[^;]*;\s*$/gm, '').replace(/^export (?=(class|function|const|interface|type) )/gm, ''), { mode: 'transform' })}\nreturn ${name};`)(...Object.values(deps));
  const RoofField = load('../world/roofField.ts', {}, 'RoofField');
  const World = load('../world/collision.ts', { terrain, raisedAt: () => null, RoofField, climb: load('../world/roofField.ts', {}, 'climb') }, 'World');
  const data = read('../../shared/church.json');
  const base = read('../data/house_shell.json').ground;
  const church = makeChurch(data, base + terrain.height(...data.origin));
  const w = new World(church.prisms, base);
  const all = read('../data/seats.json').seats;
  const chairs = all.filter((s) => s[6] > 5);
  assert.ok(chairs.length > 140);
  for (const s of chairs) {
    const [x, z, yaw, , h, , at] = s;
    const [fx, fz] = way(yaw);
    assert.ok(Math.abs(at - church.floor) < 0.1, 'on the church\'s floor');
    const p = perchNear(w, all, x + fx * 0.55, z + fz * 0.55, church.floor, yaw + Math.PI);
    assert.ok(p && near(p.x, x, 0.02) && near(p.z, z, 0.02), `the chair at ${x}, ${z}`);
    assert.ok(near(p.y, church.floor + h) && near(p.floor, church.floor) && !p.table, 'its seat, the feet on the floor before it');
    const behind = perchNear(w, all, x - fx * 0.55, z - fz * 0.55, church.floor, yaw);
    assert.ok(!behind || Math.hypot(behind.x - x, behind.z - z) > 0.3, 'not over its back');
    const over = perchNear(w, all, x, z, church.floor + 12.4, yaw);
    assert.ok(!over || over.y > church.floor + 12, 'from the roof walk');
  }
});
