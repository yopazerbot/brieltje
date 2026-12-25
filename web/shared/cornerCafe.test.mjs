// The café on the corner by the church to walk about in (Yoshi, 24 Dec 2026): its rooms, doors and panes
// (tools/corner_cafe_plan.py, written by tools/corner_cafe.py into corner_cafe.json), its place among the village's blocks,
// and the zombies of the church place following a player through it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CORNER, CORNER_DOOR, CORNER_PANES, cornerPrisms, cornerReplaces, makeCornerCafe } from './cornerCafe.mjs';
import { CAFE_DOOR, CAFE_PANES, cafePrisms, makeCafe } from './sparrenhof.mjs';
import { churchPrisms, makeChurch } from './church.mjs';
import { makeTerrain } from './terrain.mjs';
import { loadBounds } from './bounds.mjs';
import { ARENAS, arenaEdge, arenaOf, portalOf, villageGround } from './arenas.mjs';
import { DOOR_GLASS, END_DOOR_GLASS, homeAt, homeOfDoor, PANE_LIMIT, WALK_IN_GLASS, WALK_INS } from './homes.mjs';
import { KEET_DOOR, makeKeet, PUBLIC_WALK_INS } from './keet.mjs';
import { makeIndoors } from './parking.mjs';
import { stallBox } from './stall.mjs';
import { Horde, makeNav } from './zombies.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const data = read('./corner_cafe.json');
const house = read('../src/data/house_shell.json');
const village = read('../src/data/village.json');
const terrain = makeTerrain(read('./terrain.json'));
const height = (x, z) => terrain.height(x, z);
const corner = makeCornerCafe(data, house.ground + height(...data.origin));
const cafeData = read('./sparrenhof.json');
const cafe = makeCafe(cafeData, house.ground + height(...cafeData.origin), read('./tree_huts.json'));
const churchData = read('./church.json');
const church = makeChurch(churchData, house.ground + height(...churchData.origin));
const keet = makeKeet(read('../src/data/keet_shell.json'), read('../src/data/keet_rooms.json'));
const bounds = loadBounds(read('./bounds.json'));
const arena = arenaOf('church');
const F = corner.floor;
const own = corner.prisms.filter((p) => p.lm === CORNER);

const inRings = (x, z, rings) => {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
  }
  return hit;
};
const middle = (r) => [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length];
const solids = own.filter((p) => p.y1 > F + 0.35 && p.y0 < F + 1.75);
/** Whether a body (0.3 m round) can stand on the floor at (x, z): nothing solid there between knee and head. */
const free = (x, z) => [[0, 0], ...Array.from({ length: 8 }, (_, k) => [0.3 * Math.sin((k * Math.PI) / 4), 0.3 * Math.cos((k * Math.PI) / 4)])].every(([dx, dz]) => !solids.some((p) => inRings(x + dx, z + dz, p.p)));
/** Points every half metre over the rooms' floors where a body fits. */
const lattice = corner.rooms.flatMap((f) => {
  const xs = f.p[0].map((q) => q[0]), zs = f.p[0].map((q) => q[1]);
  const out = [];
  for (let x = Math.min(...xs) + 0.2; x < Math.max(...xs); x += 0.5) {
    for (let z = Math.min(...zs) + 0.2; z < Math.max(...zs); z += 0.5) if (inRings(x, z, f.p) && free(x, z)) out.push({ room: f.n, x, z });
  }
  return out;
});

/** The church place's grid as the server makes it (server/game.mjs zombieGround); `extra`: blocks added (a doorway shut for a test). */
const grid = (extra = []) => {
  const edge = arenaEdge(arena, bounds);
  const g = villageGround(arena, edge, village, church, cafe, keet, corner);
  const nav = makeNav({ prisms: [...g.prisms, ...extra], height: g.relief(height, house.ground), base: house.ground, edge, boxes: [stallBox(arena.id)].filter(Boolean), areas: g.areas, doors: g.doors, shut: false, panes: 0 });
  return { nav, g, spots: nav.spawnSpots() };
};
const whole = grid();
const regionsOf = ({ nav, spots }) => new Set(spots.map((s) => nav.region(s.node)));
/** A wall across a doorway (its leaf's line, 0.4 m thick, floor to head): the way through it shut. */
const wallAcross = (id) => {
  const { a: [ax, az], b: [bx, bz] } = corner.doors.find((q) => q.id === id).panels[0];
  const len = Math.hypot(bx - ax, bz - az);
  const nx = (-(bz - az) / len) * 0.2, nz = ((bx - ax) / len) * 0.2;
  const ex = ((bx - ax) / len) * 0.1, ez = ((bz - az) / len) * 0.1;
  return { m: 'wall', y0: F - 1, y1: F + 2.2, p: [[[ax - ex + nx, az - ez + nz], [bx + ex + nx, bz + ez + nz], [bx + ex - nx, bz + ez - nz], [ax - ex - nx, az - ez - nz]]] };
};
const OUTER = corner.doors.filter((d) => d.panels[0].outside).map((d) => d.id);

test("its pane numbers lie in no other house's range and under the server's limit", () => {
  const ranges = [
    ...[...Object.values(WALK_INS), ...Object.values(PUBLIC_WALK_INS), CAFE_PANES].flatMap((w) => [[w.glass, w.glass + w.size], [w.doorGlass, w.doorGlass + w.size]]),
    [WALK_IN_GLASS, WALK_IN_GLASS + 1000], [DOOR_GLASS, DOOR_GLASS + 1000], [END_DOOR_GLASS, END_DOOR_GLASS + 1000], [5000, 6000],
  ];
  const r = CORNER_PANES;
  for (const [a, b] of [[r.glass, r.glass + r.size], [r.doorGlass, r.doorGlass + r.size]]) {
    for (const [c, d] of ranges) assert.ok(b <= c || a >= d, `its ${a}..${b} overlaps ${c}..${d}`);
    assert.ok(b <= PANE_LIMIT, `${b} is over the limit ${PANE_LIMIT}`);
  }
  const windows = own.filter((p) => p.m === 'glass').map((p) => p.glass);
  const leaves = corner.doors.flatMap((d) => d.panels).filter((p) => p.glass).map((p) => p.glassNo);
  assert.equal(windows.length, 10);
  assert.equal(leaves.length, 3);
  assert.deepEqual(corner.panes, [...windows, ...leaves]);
  assert.equal(new Set(corner.panes).size, corner.panes.length, 'no number twice');
  for (let i = 13990; i < 15010; i++) assert.equal(corner.publicPane(i), corner.panes.includes(i), `pane ${i}: only the numbers that exist`);
  for (const bad of ['14000', 14000.5, NaN, null, undefined, {}]) assert.equal(corner.publicPane(bad), false, String(bad));
});

test("every door id is its own: none a home's, none another café's", () => {
  assert.equal(corner.doorIds.size, 6);
  for (const id of corner.doorIds) {
    assert.match(id, CORNER_DOOR);
    assert.equal(homeOfDoor(id), null, id);
    assert.doesNotMatch(id, KEET_DOOR);
    assert.doesNotMatch(id, CAFE_DOOR);
  }
  const bad = structuredClone(data);
  bad.doors[0].id = 'house-out-1';
  assert.throws(() => makeCornerCafe(bad, 0), /not one of its own/);
  assert.deepEqual(OUTER, ['hoek-front', 'hoek-side', 'hoek-yard']);
});

test("the village's blocks: its own in place of the one block of its house, and nothing else gone", () => {
  const plain = cafePrisms(churchPrisms(village.prisms, church), cafe);
  const gone = plain.filter((p) => cornerReplaces(p, corner));
  assert.equal(gone.length, 1, JSON.stringify(gone.map((p) => [p.m, p.y0, p.y1])));
  const now = cornerPrisms(plain, corner);
  assert.equal(now.length, plain.length - 1 + corner.prisms.length);
  assert.deepEqual(cornerPrisms(now, corner).length, now.length, 'twice is once');
});

test('the rooms: each at one height, in the house and in no home; the porch and the street are outside', () => {
  assert.deepEqual([...new Set(corner.rooms.map((r) => r.n))].sort(), ['Billiard room', 'Café passage', 'Card room', 'Taproom', 'Toilet']);
  assert.ok(corner.rooms.every((r) => Math.abs(r.y1 - F) < 1e-6));
  const indoors = makeIndoors(corner.rooms, [...new Set(corner.rooms.map((r) => r.n))]);
  for (const s of corner.spots) {
    assert.ok(corner.contains(s.x, s.z), s.name);
    assert.ok(indoors(s.x, s.z) && indoors(s.x, s.z, F + 1.6), `${s.name}: indoors`);
    assert.equal(homeAt(s.x, s.z, F + 0.1), null, s.name);
  }
  for (const id of OUTER) {
    const p = corner.doors.find((d) => d.id === id).panels[0];
    const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    const out = (m) => [(p.a[0] + p.b[0]) / 2 - ((p.b[1] - p.a[1]) / len) * p.outside * m, (p.a[1] + p.b[1]) / 2 + ((p.b[0] - p.a[0]) / len) * p.outside * m];
    assert.ok(!corner.contains(...out(0.6)) && corner.contains(...out(-0.6)), `${id}: its outside is out`);
  }
});

test('no wall, pane or piece of furniture stands in a doorway, and every leaf hangs in its wall', () => {
  for (const d of corner.doors) {
    for (const p of d.panels) {
      const [x, z] = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
      for (const y of [F + 0.25, F + 1, F + 1.9]) {
        const hit = own.find((b) => b.y0 < y && b.y1 > y && inRings(x, z, b.p));
        assert.equal(hit, undefined, `${d.id}: ${JSON.stringify(hit)}`);
      }
      assert.ok(own.some((b) => b.y1 > d.y1 + 0.1 && b.y0 <= d.y1 + 0.1 && inRings(x, z, b.p)), `${d.id}: a wall over its frame`);
    }
  }
});

test('its floor lies a step over the pavement at each street door, and is reached on foot', () => {
  for (const id of ['hoek-front', 'hoek-side']) {
    const p = corner.doors.find((d) => d.id === id).panels[0];
    const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    for (const m of [0.9, 1.6]) {
      const x = (p.a[0] + p.b[0]) / 2 - ((p.b[1] - p.a[1]) / len) * p.outside * m, z = (p.a[1] + p.b[1]) / 2 + ((p.b[0] - p.a[0]) / len) * p.outside * m;
      const under = Math.max(house.ground + height(x, z), ...own.filter((b) => b.y1 < F + 0.3 && inRings(x, z, b.p)).map((b) => b.y1));
      assert.ok(F - under < 0.5 && F - under > -0.05, `${id}, ${m} m out: ${(F - under).toFixed(2)} m under the floor`);
    }
  }
});

test('every room is reached from where the zombies come out, and every half metre of floor a body fits on', (t) => {
  t.diagnostic(`${lattice.length} points on ${corner.rooms.length} floors; the grid ${whole.nav.nodes} nodes`);
  const regions = regionsOf(whole);
  assert.ok(lattice.length > 130, `${lattice.length} points`);
  for (const n of new Set(corner.rooms.map((r) => r.n))) assert.ok(lattice.some((q) => q.room === n), `points in ${n}`);
  const h = new Horde(whole.nav, whole.spots, { home: { x: portalOf(arena).out[0], z: portalOf(arena).out[1] } });
  for (const q of lattice) {
    const s = whole.nav.seed(q.x, F, q.z, (k) => regions.has(whole.nav.region(k)));
    assert.ok(s && s.gap <= 0.45 && Math.abs(whole.nav.y(s.node, q.x, q.z) - F) < 0.45, `${q.room} at ${q.x.toFixed(2)}, ${q.z.toFixed(2)}: ${JSON.stringify(s)}`);
    assert.equal(h.reachOf({ name: 'p', x: q.x, y: F, z: q.z })?.ok, true, `${q.room} ${q.x.toFixed(2)} ${q.z.toFixed(2)}`);
  }
  // Up on the furniture too, where there is room over it for a body: no perch out of reach.
  let tops = 0;
  for (const p of own.filter((b) => b.m === 'oak' && b.y1 > F + 0.35 && b.y1 <= F + 1.15 && b.y0 < F + 0.35)) {
    const [x, z] = middle(p.p[0]);
    if (own.some((b) => b !== p && b.y1 > p.y1 + 0.05 && b.y0 < p.y1 + 1.5 && inRings(x, z, b.p))) continue;
    tops++;
    assert.equal(h.reachOf({ name: 'p', x, y: p.y1, z })?.ok, true, `on the piece ${(p.y1 - F).toFixed(2)} m high at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
  assert.ok(tops > 15, `${tops} pieces to stand on`);
});

test('a way round: with any one door walled up every room is still reached, except the toilets behind theirs', () => {
  for (const d of corner.doors) {
    const g = grid([wallAcross(d.id)]);
    const regions = regionsOf(g);
    const lost = [...new Set(corner.rooms.map((r) => r.n))].filter((n) => !lattice.filter((q) => q.room === n).some((q) => {
      const s = g.nav.seed(q.x, F, q.z);
      return s && regions.has(g.nav.region(s.node));
    }));
    assert.deepEqual(lost, d.id === 'hoek-toilet1' ? ['Toilet'] : [], `${d.id} walled up`);
  }
});

test('the windows are no way in, whole or broken: with its three outer doors walled up nobody gets in', () => {
  const g = grid(OUTER.map(wallAcross));
  for (const broken of [[], corner.panes]) {
    g.nav.setPanes(broken);
    const regions = regionsOf(g);
    for (const q of lattice) {
      const s = g.nav.seed(q.x, F, q.z);
      assert.ok(!s || !regions.has(g.nav.region(s.node)), `${broken.length} broken: ${q.room} at ${q.x.toFixed(2)}, ${q.z.toFixed(2)}`);
    }
  }
});

test('a wave at the church: the zombies reach a player in its toilet behind shut doors, and follow them out again', (t) => {
  const open = new Map([...keet.doors, ...corner.doors].map((d) => [d.id, d.open ?? false]));
  let s0 = 7;
  const rand = () => ((s0 = (s0 * 16807) % 2147483647) - 1) / 2147483646;
  const [ox, oz] = portalOf(arena).out;
  const h = new Horde(whole.nav, whole.spots, { home: { x: ox, z: oz }, doors: whole.g.doors, doorOpen: (id) => open.get(id) ?? true, rand });
  h.start(0);
  const wc = corner.spots.find((s) => s.name === 'Toilet');
  let me = { name: 'p', x: wc.x, y: F, z: wc.z, alive: true, fighter: true, safe: false };
  const shoved = new Set();
  let swipeAt = -1, outAt = -1, worst = 0;
  for (let now = 0; now < 240000 && outAt < 0; now += 50) {
    if (swipeAt >= 0) me = { ...me, x: 541, y: house.ground + height(541, -745), z: -745 }; // out on the square
    for (const e of h.tick(now, 0.05, [me])) {
      if (e.type === 'door') {
        shoved.add(e.id);
        open.set(e.id, true);
      }
      if (e.type === 'swipe' && swipeAt < 0) swipeAt = now;
      if (e.type === 'perch') assert.fail('perched in the toilet');
    }
    const inside = [...h.zombies.values()].filter((z) => z.act !== 'down' && corner.contains(z.x, z.z));
    for (const z of inside) worst = Math.max(worst, z.y - F);
    if (swipeAt >= 0 && now > swipeAt + 1000 && !inside.length) outAt = now;
  }
  assert.ok(swipeAt >= 0 && swipeAt < 130000, `a swipe in the toilet after ${swipeAt} ms`);
  assert.ok([...shoved].some((id) => /toilet/.test(id)), `doors shoved: ${[...shoved]}`);
  assert.ok(worst < 0.45, `no zombie walks over the furniture: ${worst.toFixed(2)} m`);
  assert.ok(outAt >= 0, 'and out after the player');
  t.diagnostic(`first swipe ${swipeAt} ms after the start; all out ${outAt - swipeAt} ms after; doors shoved ${[...shoved].join(' ')}`);
});

test('only the church place has its rooms in the grid: everywhere else it is a house like the others', () => {
  for (const a of ARENAS.filter((q) => ['molenhoek', 'molenhoek_mid', 'molenhoek_end', 'sparrenhof'].includes(q.id))) {
    const g = villageGround(a, arenaEdge(a, bounds), village, church, cafe, keet, corner);
    assert.ok(!g.doors.some((d) => corner.doorIds.has(d.id)), a.id);
    assert.ok(!g.prisms.some((p) => p.lm === CORNER), a.id);
  }
});
