// The Sparrenhof's ground floor to walk about in (Yoshi, 24 Dec 2026): its rooms, doors and panes (tools/sparrenhof_plan.py,
// written by tools/sparrenhof.py into sparrenhof.json), and the zombies following a player through them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAFE_DOOR, CAFE_PANES, makeCafe } from './sparrenhof.mjs';
import { makeChurch } from './church.mjs';
import { makeTerrain } from './terrain.mjs';
import { loadBounds } from './bounds.mjs';
import { arenaEdge, arenaOf, arenaSpots, portalOf, villageGround } from './arenas.mjs';
import { DOOR_GLASS, END_DOOR_GLASS, HOMES, homeAt, homeOfDoor, PANE_LIMIT, WALK_IN_GLASS, WALK_INS } from './homes.mjs';
import { KEET_DOOR, PUBLIC_WALK_INS } from './keet.mjs';
import { makeIndoors } from './parking.mjs';
import { Horde, makeNav } from './zombies.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const data = read('./sparrenhof.json');
const house = read('../src/data/house_shell.json');
const village = read('../src/data/village.json');
const terrain = makeTerrain(read('./terrain.json'));
const height = (x, z) => terrain.height(x, z);
const cafe = makeCafe(data, house.ground + height(...data.origin), read('./tree_huts.json'));
const churchData = read('./church.json');
const church = makeChurch(churchData, house.ground + height(...churchData.origin));
const arena = arenaOf('sparrenhof');
const edge = arenaEdge(arena, loadBounds(read('./bounds.json')));
const F = cafe.floor;
const own = cafe.prisms.filter((p) => p.lm === 'sparrenhof');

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
/** Points every half metre over each room's floor where a body fits. */
const lattice = cafe.rooms.flatMap((f) => {
  const r = f.p[0];
  const along = (p, q, n) => Array.from({ length: n }, (_, i) => [p[0] + ((q[0] - p[0]) * (i + 0.5)) / n, p[1] + ((q[1] - p[1]) * (i + 0.5)) / n]);
  const nu = Math.max(1, Math.round(Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]) / 0.5));
  const nv = Math.max(1, Math.round(Math.hypot(r[3][0] - r[0][0], r[3][1] - r[0][1]) / 0.5));
  const near = along(r[0], r[1], nu), far = along(r[3], r[2], nu);
  return near.flatMap((p, i) => along(p, far[i], nv)).filter(([x, z]) => free(x, z)).map(([x, z]) => ({ room: f.n, x, z }));
});

/** The floors with room to stand: not the strip under the front window nor the hearth's nook, a metre deep each (the bar's). */
const roomy = cafe.rooms.filter((f) => {
  const r = f.p[0];
  return Math.min(Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), Math.hypot(r[3][0] - r[0][0], r[3][1] - r[0][1])) > 1.1;
});

const ground = villageGround(arena, edge, village, church, cafe);
/** The place's grid as the game makes it (server/game.mjs NAVS); `extra`: blocks added (a doorway shut for a test). */
const grid = (extra = []) => {
  const nav = makeNav({ prisms: [...ground.prisms, ...extra], height: ground.relief(height, house.ground), base: house.ground, edge, areas: ground.areas, doors: ground.doors, shut: false, panes: 0 });
  return { nav, spots: arenaSpots(arena, nav.spawnSpots(), village, cafe) };
};
const whole = grid();
const regionsOf = ({ nav, spots }) => new Set(spots.map((s) => nav.region(s.node)));
/** A wall across a doorway (its leaves' line, 0.4 m thick, floor to head): the way through it shut. */
const wallAcross = (id) => {
  const d = cafe.doors.find((q) => q.id === id);
  const [ax, az] = d.panels[0].a;
  const [bx, bz] = d.panels.length > 1 ? d.panels[1].a : d.panels[0].b;
  const len = Math.hypot(bx - ax, bz - az);
  const nx = (-(bz - az) / len) * 0.2, nz = ((bx - ax) / len) * 0.2;
  const ex = ((bx - ax) / len) * 0.1, ez = ((bz - az) / len) * 0.1;
  return { m: 'wall', y0: F - 1, y1: F + 2.2, p: [[[ax - ex + nx, az - ez + nz], [bx + ex + nx, bz + ez + nz], [bx + ex - nx, bz + ez - nz], [ax - ex - nx, az - ez - nz]]] };
};
const OUTER = cafe.doors.filter((d) => d.panels[0].outside).map((d) => d.id);

test("the café's pane numbers lie in no other house's range and under the server's limit", () => {
  const ranges = [
    ...[...Object.values(WALK_INS), ...Object.values(PUBLIC_WALK_INS)].flatMap((w) => [[w.glass, w.glass + w.size], [w.doorGlass, w.doorGlass + w.size]]),
    [WALK_IN_GLASS, WALK_IN_GLASS + 1000], [DOOR_GLASS, DOOR_GLASS + 1000], [END_DOOR_GLASS, END_DOOR_GLASS + 1000], [5000, 6000],
  ];
  const r = CAFE_PANES;
  for (const [a, b] of [[r.glass, r.glass + r.size], [r.doorGlass, r.doorGlass + r.size]]) {
    for (const [c, d] of ranges) assert.ok(b <= c || a >= d, `the café's ${a}..${b} overlaps ${c}..${d}`);
    assert.ok(b <= PANE_LIMIT, `${b} is over the limit ${PANE_LIMIT}`);
  }
  const windows = own.filter((p) => p.m === 'glass').map((p) => p.glass);
  const leaves = cafe.doors.flatMap((d) => d.panels).filter((p) => p.glass).map((p) => p.glassNo);
  assert.equal(windows.length, 17);
  assert.equal(leaves.length, 13);
  assert.deepEqual(cafe.panes, [...windows, ...leaves]);
  assert.equal(new Set(cafe.panes).size, cafe.panes.length, 'no number twice');
  for (let i = 12990; i < 14010; i++) assert.equal(cafe.publicPane(i), cafe.panes.includes(i), `pane ${i}: only the numbers that exist`);
  for (const bad of ['13000', 13000.5, NaN, null, undefined, {}]) assert.equal(cafe.publicPane(bad), false, String(bad));
});

test("every door id is its own: none a home's, none the church café's", () => {
  assert.equal(cafe.doorIds.size, 17);
  for (const id of cafe.doorIds) {
    assert.match(id, CAFE_DOOR);
    assert.equal(homeOfDoor(id), null, id);
    assert.doesNotMatch(id, KEET_DOOR);
  }
  const bad = structuredClone(data);
  bad.doors[0].id = 'house-out-1';
  assert.throws(() => makeCafe(bad, 0), /not one of its own/);
  assert.equal(OUTER.length, 9, OUTER.join(' '));
});

test('the rooms: each has its floor at one height, in the building and in no home; the porch and the roofs are outside', () => {
  assert.deepEqual([...new Set(cafe.rooms.map((r) => r.n))].sort(), ['Back passage', 'Bar', 'Café kitchen', 'Lounge', 'Party hall', 'Restaurant', 'Toilet']);
  const indoors = makeIndoors(cafe.rooms, [...new Set(cafe.rooms.map((r) => r.n))]);
  for (const s of cafe.spots) {
    assert.ok(cafe.contains(s.x, s.z), s.name);
    assert.ok(indoors(s.x, s.z) && indoors(s.x, s.z, F + 1.6), `${s.name}: indoors`);
    assert.equal(homeAt(s.x, s.z, F + 0.1), null, s.name);
  }
  for (const r of cafe.roofs.filter((q) => cafe.contains(q.at.x, q.at.z))) assert.ok(!indoors(r.at.x, r.at.z, r.at.y + 1.6), `${r.id}: out of doors on the roof`);
  const front = cafe.doors.find((d) => d.id === 'spar-front').panels[0];
  const out = (p, m) => {
    const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    const n = [(-(p.b[1] - p.a[1]) / len) * p.outside * m, ((p.b[0] - p.a[0]) / len) * p.outside * m];
    return [(p.a[0] + p.b[0]) / 2 + n[0], (p.a[1] + p.b[1]) / 2 + n[1]];
  };
  assert.ok(!cafe.contains(...out(front, 0.5)), 'the porch is outside');
  for (const id of OUTER) {
    for (const p of cafe.doors.find((d) => d.id === id).panels) {
      assert.ok(!cafe.contains(...out(p, 0.6)) && cafe.contains(...out(p, -0.6)), `${id}: its outside is out`);
    }
  }
  assert.ok(HOMES.length > 0);
});

test('no wall, pane or piece of furniture stands in a doorway, and every leaf hangs in its wall', () => {
  for (const d of cafe.doors) {
    for (const p of d.panels) {
      const [x, z] = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
      for (const y of [F + 0.1, F + 1, F + 1.9]) {
        const hit = own.find((b) => b.y0 < y && b.y1 > y && inRings(x, z, b.p));
        assert.equal(hit, undefined, `${d.id}: ${JSON.stringify(hit)}`);
      }
      assert.ok(own.some((b) => b.y1 > d.y1 + 0.05 && b.y0 <= d.y1 + 0.05 && inRings(x, z, b.p)), `${d.id}: a wall over its head`);
    }
  }
});

test('every room is reached from where the zombies come out, and every half metre of floor a body fits on', (t) => {
  t.diagnostic(`${lattice.length} points on ${cafe.rooms.length} floors; the grid ${whole.nav.nodes} nodes`);
  const regions = regionsOf(whole);
  assert.ok(lattice.length > 500, `${lattice.length} points`);
  assert.equal(roomy.length, cafe.rooms.length - 2);
  for (const r of roomy) assert.ok(lattice.some((q) => inRings(q.x, q.z, r.p)), `points in ${r.n}`);
  for (const q of lattice) {
    const s = whole.nav.seed(q.x, F, q.z, (k) => regions.has(whole.nav.region(k)));
    assert.ok(s && s.gap <= 0.45 && Math.abs(whole.nav.y(s.node, q.x, q.z) - F) < 0.45, `${q.room} at ${q.x.toFixed(2)}, ${q.z.toFixed(2)}: ${JSON.stringify(s)}`);
  }
  const h = new Horde(whole.nav, whole.spots, { home: { x: portalOf(arena).out[0], z: portalOf(arena).out[1] } });
  for (const q of lattice) assert.equal(h.reachOf({ name: 'p', x: q.x, y: F, z: q.z })?.ok, true, `${q.room} ${q.x.toFixed(2)} ${q.z.toFixed(2)}`);
  // Up on the furniture too, where there is room over it for a body: no perch out of reach.
  for (const p of own.filter((b) => b.m === 'oak' && b.y1 > F + 0.35 && b.y1 <= F + 1.15 && b.y0 < F + 0.35)) {
    const [x, z] = middle(p.p[0]);
    if (own.some((b) => b !== p && b.y1 > p.y1 + 0.05 && b.y0 < p.y1 + 1.5 && inRings(x, z, b.p))) continue; // the back bar's shelves
    assert.equal(h.reachOf({ name: 'p', x, y: p.y1, z })?.ok, true, `on the piece ${(p.y1 - F).toFixed(2)} m high at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
});

test('a way round: with any one door walled up every room is still reached, except a toilet by its own door', () => {
  for (const d of cafe.doors) {
    const g = grid([wallAcross(d.id)]);
    const regions = regionsOf(g);
    const lost = new Set(roomy.filter((r) => !lattice.filter((q) => inRings(q.x, q.z, r.p)).some((q) => {
      const s = g.nav.seed(q.x, F, q.z);
      return s && regions.has(g.nav.region(s.node));
    })).map((r) => r.n));
    assert.deepEqual([...lost], /toilet/.test(d.id) ? ['Toilet'] : [], `${d.id} walled up`);
  }
});

test('the windows are no way in, whole or broken: with every outer door walled up nobody gets in', () => {
  const g = grid(OUTER.map(wallAcross));
  for (const broken of [[], cafe.panes]) {
    g.nav.setPanes(broken);
    const regions = regionsOf(g);
    for (const q of lattice) {
      const s = g.nav.seed(q.x, F, q.z);
      assert.ok(!s || !regions.has(g.nav.region(s.node)), `${broken.length} broken: ${q.room} at ${q.x.toFixed(2)}, ${q.z.toFixed(2)}`);
    }
  }
});

test('a wave: the zombies reach a player in a toilet behind shut doors, and follow them out again', (t) => {
  const open = new Map(cafe.doors.map((d) => [d.id, d.open]));
  let s0 = 7;
  const rand = () => ((s0 = (s0 * 16807) % 2147483647) - 1) / 2147483646;
  const h = new Horde(whole.nav, whole.spots, { home: { x: portalOf(arena).out[0], z: portalOf(arena).out[1] }, doors: ground.doors, doorOpen: (id) => open.get(id) ?? true, rand });
  h.start(0);
  const wc = cafe.spots.find((s) => s.name === 'Toilet');
  const [ox, oz] = portalOf(arena).out;
  let me = { name: 'p', x: wc.x, y: F, z: wc.z, alive: true, fighter: true, safe: false };
  const shoved = new Set();
  let swipeAt = -1, outAt = -1, worst = 0;
  for (let now = 0; now < 240000 && outAt < 0; now += 50) {
    if (swipeAt >= 0) me = { ...me, x: ox, y: house.ground + height(ox, oz), z: oz };
    for (const e of h.tick(now, 0.05, [me])) {
      if (e.type === 'door') {
        shoved.add(e.id);
        open.set(e.id, true);
      }
      if (e.type === 'swipe' && swipeAt < 0) swipeAt = now;
      if (e.type === 'perch') assert.fail('perched in the toilet');
    }
    const inside = [...h.zombies.values()].filter((z) => z.act !== 'down' && cafe.contains(z.x, z.z) && z.y < F + 2);
    for (const z of inside) worst = Math.max(worst, z.y - F);
    if (swipeAt >= 0 && now > swipeAt + 1000 && !inside.length) outAt = now;
  }
  assert.ok(swipeAt >= 0 && swipeAt < 130000, `a swipe in the toilet after ${swipeAt} ms`);
  assert.ok([...shoved].some((id) => /toilet/.test(id)), `doors shoved: ${[...shoved]}`);
  assert.ok(worst < 0.45, `no zombie walks over the furniture: ${worst.toFixed(2)} m`);
  assert.ok(outAt >= 0, 'and out after the player');
  t.diagnostic(`first swipe ${swipeAt} ms after the start; all out ${outAt - swipeAt} ms after; doors shoved ${[...shoved].join(' ')}`);
});
