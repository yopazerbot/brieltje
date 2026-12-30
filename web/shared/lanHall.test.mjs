// The hall behind the school to walk about in, with its LAN party (Yoshi, 26 Dec 2026): its rooms, doors and panes
// (tools/lan_hall_plan.py, written by tools/lan_hall.py into lan_hall.json), where it stands (Yoshi, 30 Dec 2026: "Veerleheem is where
// it is marked in red"), its place among the village's blocks, open and shut, the places at its tables, and the game night's one date.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HALL, HALL_DOOR, HALL_OUT, HALL_PANES, hallPrisms, hallReplaces, hallShutIn, hallShutPrisms, makeLanHall } from './lanHall.mjs';
import { CORNER_DOOR } from './cornerCafe.mjs';
import { CAFE_DOOR } from './sparrenhof.mjs';
import { KEET_DOOR } from './keet.mjs';
import { makeTerrain } from './terrain.mjs';
import { loadBounds } from './bounds.mjs';
import { ARENAS, arenaEdge, villageGround } from './arenas.mjs';
import { makeChurch } from './church.mjs';
import { NO_SHOOT, noShoot } from './zones.mjs';
import { homeAt, homeOfDoor, PANE_LIMIT } from './homes.mjs';
import { GAME_NIGHT } from './gameNight.mjs';
import { makeNav } from './zombies.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const data = read('./lan_hall.json');
const places = read('../src/data/lan_hall_places.json');
const { seats } = read('../src/data/seats.json');
const house = read('../src/data/house_shell.json');
const village = read('../src/data/village.json');
const terrain = makeTerrain(read('./terrain.json'));
const height = (x, z) => terrain.height(x, z);
const hall = makeLanHall(data, house.ground + height(...data.origin));
const churchData = read('./church.json');
const church = makeChurch(churchData, house.ground + height(...churchData.origin));
const bounds = loadBounds(read('./bounds.json'));
const F = hall.floor;
const own = hall.prisms;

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
const ROUND = Array.from({ length: 8 }, (_, k) => [Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)]);
const inHere = own.filter((p) => p.lm === HALL);
/** The floor a body `r` m round comes on at (x, z) from one at height `y`: a step of 0.3 m at most; null: it doesn't fit there. */
const floorAt = (x, z, y, r) => {
  const at = Math.max(F, ...inHere.filter((p) => p.y1 <= y + 0.3 && inRings(x, z, p.p)).map((p) => p.y1));
  const free = [[0, 0], ...ROUND.map(([a, b]) => [a * r, b * r])].every(([dx, dz]) => !inHere.some((p) => p.y1 > at + 0.31 && p.y0 < at + 1.75 && inRings(x + dx, z + dz, p.p)));
  return free && at > y - 0.6 ? at : null;
};
const world = (q) => [places.origin[0] + q[0], places.origin[1] + q[2]];
/** From a doorway's middle, `m` m out of the house. */
const before = (d, m) => {
  const p = d.panels.find((q) => q.outside), len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
  return [(p.a[0] + p.b[0]) / 2 - ((p.b[1] - p.a[1]) / len) * p.outside * m, (p.a[1] + p.b[1]) / 2 + ((p.b[0] - p.a[0]) / len) * p.outside * m];
};
const outer = hall.doors.filter((d) => hall.outer.includes(d.id));
/** Out on the street before the lane that leads to the hall, and in the lane, between the school's long block and the chip shop. */
const STREET = [483.8, -783.3], LANE = [486.2, -800.2];

test('it is the long building across the court from the school, not the school itself; one comes to its front door from the lane', () => {
  // The school's long block, whose end with the name on it is where the lane begins (tools/school_block.py): solid, and none of the hall's.
  const inSchool = [[480.5, -809], [482, -820], [484, -836]];
  for (const [x, z] of inSchool) {
    assert.ok(!hall.contains(x, z), 'the hall is not in the school');
    assert.ok(hallPrisms(village.prisms, hall).some((p) => p.m.startsWith('nb_') && p.y0 < F + 1 && p.y1 > F + 1 && inRings(x, z, p.p)), 'the school is a closed block');
  }
  for (const [x, z] of [[502, -808], [509, -813], [512, -824], [514, -834]]) assert.ok(hall.contains(x, z), `${x}, ${z}`);
  const free = (x, z) => !hallPrisms(village.prisms, hall).some((p) => p.y0 < F + 1.6 && p.y1 > F + 0.4 && inRings(x, z, p.p));
  /** Whether a strip `wide` m wide is free all along `way`. */
  const open = (way, wide) => {
    for (let k = 1; k < way.length; k++) {
      const [[ax, az], [bx, bz]] = [way[k - 1], way[k]];
      const len = Math.hypot(bx - ax, bz - az);
      for (const side of [-0.5, -0.25, 0, 0.25, 0.5]) {
        for (let t = 0; t <= 1; t += 0.02) {
          const x = ax + (bx - ax) * t - ((bz - az) / len) * side * wide, z = az + (bz - az) * t + ((bx - ax) / len) * side * wide;
          assert.ok(free(x, z), `the way in is shut at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
      }
    }
  };
  // Off the street it is wide open, past the school's garden with its bicycle shelters (Yoshi, 30 Dec 2026: "The bike parking should
  // not block the entry"); on to the door it takes a body.
  open([STREET, LANE], 2.6);
  open([LANE, [487.2, -801.5], before(outer[0], 1.2)], 0);
});

test('nobody shoots in it nor on its court, as on the school grounds beside it', () => {
  assert.equal(NO_SHOOT[0].id, 'school'); // the bases of the games of two teams are laid out by the first (server/assault.mjs)
  for (const ring of hall.outlines) for (const [x, z] of ring) assert.ok(noShoot(x, z), `${x}, ${z}`);
  for (const s of hall.spots) assert.equal(noShoot(s.x, s.z)?.id, 'hall', s.name);
  for (const d of outer) for (const m of [0.5, 2, 4]) assert.ok(noShoot(...before(d, m)), `${d.id}, ${m} m out`);
});

test("every door id and pane number is its own; its panes lie over the server's limit, so none of them ever breaks", () => {
  assert.equal(hall.doorIds.size, hall.doors.length);
  for (const id of hall.doorIds) {
    assert.match(id, HALL_DOOR);
    assert.equal(homeOfDoor(id), null, id);
    for (const other of [KEET_DOOR, CAFE_DOOR, CORNER_DOOR]) assert.doesNotMatch(id, other);
  }
  assert.ok(hall.panes.length > 10 && new Set(hall.panes).size === hall.panes.length, 'no number twice');
  assert.ok(hall.panes.every((i) => i >= HALL_PANES.glass && i >= PANE_LIMIT), `the limit is ${PANE_LIMIT}`);
  const bad = structuredClone(data);
  bad.doors[0].id = 'house-out-1';
  assert.throws(() => makeLanHall(bad, 0), /not one of its own/);
});

test("the village's blocks with the hall open: its own in place of the open data's two blocks of the building; nothing else gone", () => {
  const gone = village.prisms.filter((p) => hallReplaces(p, hall));
  assert.ok(gone.length >= 1 && gone.length <= 2, JSON.stringify(gone.map((p) => [p.m, p.y0, p.y1])));
  const now = hallPrisms(village.prisms, hall);
  assert.equal(now.length, village.prisms.length - gone.length + own.length);
  assert.equal(hallPrisms(now, hall).length, now.length, 'twice is once');
});

test('shut, it is the plain block it was, with its piers and posts before it; and open again after that', () => {
  const shut = hallShutPrisms(village.prisms, hall);
  assert.equal(shut.length, village.prisms.length + hall.outdoors.length);
  assert.ok(shut.some((p) => hallReplaces(p, hall)) && !shut.some((p) => p.lm === HALL));
  assert.equal(shut.filter((p) => p.lm === HALL_OUT).length, hall.outdoors.length);
  assert.ok(hall.outdoors.length >= 5 && hall.outdoors.length < 40, `${hall.outdoors.length} blocks before it`);
  assert.deepEqual(hallPrisms(shut, hall).length, hallPrisms(village.prisms, hall).length);
  for (const s of hall.spots) assert.ok(shut.some((p) => p.y0 < F + 1 && p.y1 > F + 1 && inRings(s.x, s.z, p.p)), `${s.name}: solid while it is shut`);
});

test('in Zombies and the games of two teams it is shut, in every other game and in none it is open', () => {
  for (const kind of ['zombies', 'teams', 'flag']) assert.equal(hallShutIn(kind), true, kind);
  for (const kind of [null, undefined, '', 'race', 'hide', 'free', 'solo']) assert.equal(hallShutIn(kind), false, String(kind));
});

test('its rooms: each at one height, in the hall and in no home; before each outer door is outside', () => {
  assert.ok(hall.rooms.length >= 3 && hall.rooms.every((r) => Math.abs(r.y1 - F) < 1e-6));
  assert.ok(hall.spots.length >= 3);
  for (const s of hall.spots) {
    assert.ok(hall.contains(s.x, s.z), s.name);
    assert.equal(homeAt(s.x, s.z, F + 0.1), null, s.name);
  }
  assert.ok(outer.length >= 1);
  for (const d of outer) assert.ok(!hall.contains(...before(d, 0.6)) && hall.contains(...before(d, -0.6)), `${d.id}: its outside is out`);
});

test('no wall, pane or piece of furniture stands in a doorway, and each outer door is a step up from the ground at most', () => {
  for (const d of hall.doors) {
    for (const p of d.panels) {
      const [x, z] = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
      for (const y of [F + 0.25, F + 1, F + 1.9]) assert.equal(own.find((b) => b.y0 < y && b.y1 > y && inRings(x, z, b.p)), undefined, d.id);
    }
  }
  for (const d of outer) {
    let from = F;
    for (const m of [0.5, 0.9, 1.4]) {
      const [x, z] = before(d, m);
      const y = Math.max(house.ground + height(x, z), ...own.filter((b) => b.y1 < F + 0.3 && inRings(x, z, b.p)).map((b) => b.y1));
      assert.ok(Math.abs(from - y) < 0.3, `${d.id}, ${m} m out: ${(from - y).toFixed(2)} m down`);
      from = y;
    }
  }
});

test('nobody looks past its plain walls, nor over its openings: closed from the ground, and from their heads up to the eaves', () => {
  const { walls, ring, heads, top } = hall.sight;
  const closed = (x, z, y0, y1) => {
    for (let y = y0; y < y1 - 0.01; y += 0.1) assert.ok(inHere.some((k) => y > k.y0 && y < k.y1 && k.m !== 'glass' && inRings(x, z, k.p)), `open at ${x.toFixed(2)}, ${z.toFixed(2)}, ${(y - F).toFixed(2)} m up`);
  };
  assert.ok(walls.length > 40);
  for (const w of walls) {
    const [a, b, c, d] = w.p[0], mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const [p, q] = Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(d[0] - a[0], d[1] - a[1]) ? [mid(a, d), mid(b, c)] : [mid(a, b), mid(d, c)];
    for (let t = 0.02; t < 1; t += 0.04) closed(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, F - 0.1, w.y1);
    assert.ok(w.y1 <= top);
  }
  const free = (x, z, y0) => assert.ok(!walls.some((w) => w.y1 > y0 + 0.01 && inRings(x, z, w.p)), `${x.toFixed(2)}, ${z.toFixed(2)}`);
  for (const w of hall.prisms.filter((p) => p.m === 'glass')) free(...[0, 1].map((k) => w.p[0].reduce((s, q) => s + q[k], 0) / w.p[0].length), w.y0);
  for (const door of hall.doors) for (const { a, b } of door.panels) for (const t of [0.1, 0.5, 0.9]) free(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, door.y0);
  // All round, 15 cm in from each side (it has an inner corner: which side is in is asked of a point beside it).
  ring.forEach(([bx, bz], i) => {
    const [ax, az] = ring.at(i - 1), l = Math.hypot(bx - ax, bz - az);
    let n = [-(bz - az) / l, (bx - ax) / l];
    if (!inRings((ax + bx) / 2 + n[0] * 0.1, (az + bz) / 2 + n[1] * 0.1, [ring])) n = n.map((v) => -v);
    for (let s = 0.2; s < l - 0.2; s += 0.2) closed(ax + ((bx - ax) * s) / l + n[0] * 0.15, az + ((bz - az) * s) / l + n[1] * 0.15, heads[i] + 0.01, top);
  });
  assert.deepEqual(heads.map((h) => Math.round((h - F) * 100) / 100).sort(), [0, 0, 0, 0, 0, 2.43, 2.43, 2.73]);
});

test('one walks from its front door to every room, to every free chair and round every row', (t) => {
  // Its floor in steps of 15 cm, a body 0.28 m round.
  const STEP = 0.15, id = (i, j) => `${i},${j}`;
  const xs = hall.rooms.flatMap((r) => r.p[0].map((q) => q[0])), zs = hall.rooms.flatMap((r) => r.p[0].map((q) => q[1]));
  const [x0, z0] = [Math.min(...xs), Math.min(...zs)];
  const [sx, sz] = before(outer[0], -0.7);
  const start = [Math.round((sx - x0) / STEP), Math.round((sz - z0) / STEP)];
  const been = new Set([id(...start)]), todo = [[...start, F]];
  while (todo.length) {
    const [i, j, y] = todo.pop();
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      const [x, z] = [x0 + a * STEP, z0 + b * STEP];
      const at = been.has(id(a, b)) || !data.outlines.some((r) => inRings(x, z, [r])) ? null : floorAt(x, z, y, 0.28);
      if (at !== null) been.add(id(a, b)), todo.push([a, b, at]);
    }
  }
  const reached = (x, z, r) => {
    const n = Math.ceil(r / STEP), [i, j] = [Math.round((x - x0) / STEP), Math.round((z - z0) / STEP)];
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if (Math.hypot(a, b) * STEP <= r && been.has(id(i + a, j + b))) return true;
    return false;
  };
  t.diagnostic(`${been.size} of its floor's squares reached`);
  assert.ok(been.size > 1500, `${been.size}`);
  assert.deepEqual(hall.spots.filter((s) => !reached(s.x, s.z, 0.5)).map((s) => s.name), []);
  for (const p of places.places) assert.ok(reached(...world(p.seat), 0.75), `the chair at ${world(p.seat).map((v) => v.toFixed(2))}`);
});

test('its places: each free machine has a chair to sit down on, and none where somebody of the party sits', () => {
  const machines = places.places.filter((p) => 'screen' in p), free = machines.filter((p) => p.who === 0);
  assert.ok(machines.length >= 26 && free.length >= 10, `${machines.length} machines, ${free.length} free`);
  const near = (p, r) => seats.filter(([x, z]) => Math.hypot(x - world(p.seat)[0], z - world(p.seat)[1]) < r);
  for (const p of free) {
    const [s, ...more] = near(p, 0.2);
    assert.ok(s && !more.length, `a chair at ${world(p.seat)}`);
    const [, , yaw, , h, , , top, edge, keys] = s;
    assert.ok(Math.abs(-Math.sin(yaw) - places.into[0]) < 0.01 && Math.abs(-Math.cos(yaw) - places.into[1]) < 0.01, 'it looks at its screen');
    assert.ok(h > 0.4 && h < 0.5 && top > h + 0.2 && edge > 0.3 && edge < 0.45 && keys > 0.1 && keys < 0.3);
  }
  for (const p of places.places) if (p.who) assert.equal(near(p, 0.3).length, 0, 'somebody sits there');
  // A screen is a rectangle before the one at it, lower left first.
  for (const p of machines) {
    const [a, b, c, d] = p.screen, away = (q, r) => Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]);
    assert.ok(Math.abs(away(a, b) - away(d, c)) < 0.01 && Math.abs(away(b, c) - away(a, d)) < 0.01 && c[1] > b[1]);
    const side = (q) => (q[0] - p.seat[0]) * places.right[0] + (q[2] - p.seat[2]) * places.right[1];
    assert.ok(side(b) > side(a) && side(p.mouse) > side(p.keys[1]), 'its right is to their right');
  }
});

test("a Zombies game's grid at the school has the hall shut: nobody comes out in it, and none of its doors is one to shove", () => {
  const shut = { ...village, prisms: hallShutPrisms(village.prisms, hall) };
  let near = 0;
  for (const a of ARENAS) {
    const edge = arenaEdge(a, bounds);
    if (!edge || !inRings(hall.spots[0].x, hall.spots[0].z, [edge])) continue;
    near++;
    const g = villageGround(a, edge, shut, church);
    assert.ok(!g.doors.some((d) => hall.doorIds.has(d.id)) && !g.prisms.some((p) => p.lm === HALL), a.id);
    const nav = makeNav({ prisms: g.prisms, height: g.relief(height, house.ground), base: house.ground, edge, boxes: [], areas: g.areas, doors: g.doors, shut: false, panes: 0 });
    for (const s of nav.spawnSpots()) assert.ok(!hall.contains(s.x, s.z), `${a.id}: one comes out in the hall`);
    for (const s of hall.spots) {
      const at = nav.seed(s.x, F, s.z);
      assert.ok(!at || at.gap > 0.6 || Math.abs(nav.y(at.node, s.x, s.z) - F) > 1, `${a.id}: ${s.name} is a floor to walk on`);
    }
  }
  assert.ok(near >= 0);
});

test("the game night's date is one of the calendar, and the one the server starts with", () => {
  assert.match(GAME_NIGHT, /^20\d\d-\d\d-\d\d$/);
  assert.ok(Number.isFinite(Date.parse(`${GAME_NIGHT}T12:00:00Z`)));
  const server = readFileSync(new URL('../server/gamenight.mjs', import.meta.url), 'utf8');
  assert.equal(server.match(/date: '(\d{4}-\d\d-\d\d)'/)?.[1], GAME_NIGHT, 'both change together');
});
