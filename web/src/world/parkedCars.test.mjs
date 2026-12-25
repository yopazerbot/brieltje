import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeDoor, beforeGarage, frontDoors, garageWays, wayOut } from '../../../tools/door_ways.mjs';
import { boxDistance, makeSolids } from '../../shared/parking.mjs';
import { solidBlocks } from '../../shared/solidBlocks.mjs';
import { makeTerrain } from '../../shared/terrain.mjs';

// The cars parked on the drives (tools/roads.py writes them to roads.json; world/traffic.ts draws them).
const roads = JSON.parse(readFileSync(new URL('../data/roads.json', import.meta.url), 'utf8'));
// Their sizes, as tools/roads.py fits them: length and width per kind (hatch, estate, van).
const tool = readFileSync(new URL('../../../tools/roads.py', import.meta.url), 'utf8');
const sizes = [.../^KINDS = \{(.*)\}$/m.exec(tool)[1].matchAll(/\(([\d.]+), ([\d.]+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);

/** A parked car's outline on the plan: its four corners (nose along -z turned by its yaw). */
function outline([x, z, yaw, kind]) {
  const [length, width] = sizes[kind];
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + (fx * length * a) / 2 - (fz * width * b) / 2, z + (fz * length * a) / 2 + (fx * width * b) / 2]);
}

/** The gap between two rectangles along the axis that parts them most (negative: they overlap). */
function gap(a, b) {
  let best = -Infinity;
  for (const poly of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const [x1, z1] = poly[i];
      const [x2, z2] = poly[(i + 1) % 4];
      const l = Math.hypot(x2 - x1, z2 - z1);
      const nx = (z2 - z1) / l;
      const nz = -(x2 - x1) / l;
      const pa = a.map(([x, z]) => x * nx + z * nz);
      const pb = b.map(([x, z]) => x * nx + z * nz);
      best = Math.max(best, Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb));
    }
  }
  return best;
}

test('three kinds of parked car, each spot a known kind', () => {
  assert.equal(sizes.length, 3);
  assert.ok(roads.parked.length > 200);
  for (const p of roads.parked) assert.ok(p[3] >= 0 && p[3] < sizes.length, JSON.stringify(p));
});

test('no two parked cars overlap or stand closer than 0.7 m (room to open a door)', () => {
  const rings = roads.parked.map(outline);
  const close = [];
  for (let i = 0; i < rings.length; i++) {
    for (let j = i + 1; j < rings.length; j++) {
      if (Math.hypot(roads.parked[i][0] - roads.parked[j][0], roads.parked[i][1] - roads.parked[j][1]) > 8) continue;
      const g = gap(rings[i], rings[j]);
      if (g < 0.7) close.push(`${JSON.stringify(roads.parked[i])} and ${JSON.stringify(roads.parked[j])}: ${g.toFixed(2)} m`);
    }
  }
  assert.deepEqual(close, []);
});

test('the cars on the drives round our home (tools/drive_cars.mjs): last in the list, off our street, clear of walls, level, out of the way', () => {
  const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
  const village = read('../data/village.json');
  const terrain = makeTerrain(read('../../shared/terrain.json'));
  const prisms = [...solidBlocks(village.prisms, village.walls), ...solidBlocks(read('../data/house_shell.json').surroundings.prisms), ...Object.values(read('../data/homestreet.json').clusters).flatMap((c) => c.blocks ?? [])];
  const solids = makeSolids(prisms, (x, z) => terrain.height(x, z));
  const walks = read('../data/villagers.json').walks;
  const near = roads.parked.slice(-roads.near);
  assert.ok(roads.near > 30 && near.length === roads.near);
  for (const car of near) {
    const [x, z, yaw, kind] = car;
    const [length, width] = sizes[kind];
    const from = Math.hypot(x - 4.45, z + 3);
    assert.ok(from > 105 && from < 560, `${car}: ${from.toFixed(0)} m from home`);
    const y = terrain.height(x, z);
    assert.ok(solids.boxFree(x, z, yaw, length / 2 + 0.3, width / 2 + 0.3, y + 0.25, y + 2), `${car}: against a wall or a fence`);
    for (const [cx, cz] of outline(car)) assert.ok(Math.abs(terrain.height(cx, cz) - y) < 0.25, `${car}: a wheel in the air`);
    const box = { x, z, yaw, halfL: length / 2, halfW: width / 2 };
    for (const w of walks) for (let i = 0; i < w.length; i += 2) assert.ok(boxDistance(box, w[i], w[i + 1]) > 0.35, `${car}: on a pavement`);
  }
});

test('no parked car stands before the garage of a home one can enter (else run tools/drive_cars.mjs)', () => {
  const data = new URL('../data/', import.meta.url);
  const shells = readdirSync(data).filter((f) => f.endsWith('_shell.json')).map((f) => JSON.parse(readFileSync(new URL(f, data), 'utf8'))).filter((s) => s.frame && s.centre);
  const ways = garageWays(shells);
  assert.ok(ways.length > 0);
  for (const [x, z, yaw, kind] of roads.parked) assert.ok(!beforeGarage(ways, { x, z, yaw, halfL: sizes[kind][0] / 2, halfW: sizes[kind][1] / 2 }), `the car at ${x}, ${z}`);
});

test('no parked car stands before a front door or shuts one in (else run tools/drive_cars.mjs)', () => {
  const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
  const village = read('../data/village.json'), shell = read('../data/house_shell.json');
  const terrain = makeTerrain(read('../../shared/terrain.json'));
  const height = (x, z) => terrain.height(x, z);
  const prisms = [...solidBlocks(village.prisms, village.walls), ...solidBlocks(shell.surroundings.prisms), ...Object.values(read('../data/homestreet.json').clusters).flatMap((c) => c.blocks ?? [])];
  const roadRings = prisms.filter((p) => p.m === 'road').map((p) => ({ p: p.p, x: p.p[0].map((q) => q[0]), z: p.p[0].map((q) => q[1]) })).map((r) => ({ p: r.p, box: [Math.min(...r.x), Math.min(...r.z), Math.max(...r.x), Math.max(...r.z)] }));
  const inside = (x, z, ring) => ring.reduce((hit, [xi, zi], i) => { const [xj, zj] = ring.at(i - 1); return zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi ? !hit : hit; }, false);
  const road = (x, z) => roadRings.some(({ p, box: [x0, z0, x1, z1] }) => x > x0 && x < x1 && z > z0 && z < z1 && p.reduce((hit, ring) => (inside(x, z, ring) ? !hit : hit), false));
  const site = { solids: makeSolids(prisms, height), height, road };
  const doors = frontDoors({ village, shell, models: read('../data/modelDoors.json'), drawn: read('./drawnWalls.json'), height });
  assert.ok(doors.length > 900, `${doors.length} doors`);
  const cars = [
    ...roads.parked.map(([x, z, yaw, kind]) => ({ x, z, yaw, halfL: sizes[kind][0] / 2, halfW: sizes[kind][1] / 2 })),
    ...Object.values(read('../../shared/car.json').cars).map((c) => ({ ...c.park, halfL: 2.4, halfW: 1 })),
  ];
  const bad = [];
  for (const d of doors) {
    const by = cars.filter((c) => Math.hypot(d[0] - c.x, d[1] - c.z) < 8);
    const at = `the door at (${d[0].toFixed(1)}, ${d[1].toFixed(1)}), the car at ${by.map((c) => `(${c.x}, ${c.z})`).join(' or ')}`;
    if (by.some((c) => beforeDoor(d, c))) bad.push(`${at}: right before it`);
    else if (by.length && wayOut(d, by, site) === false && wayOut(d, [], site)) bad.push(`${at}: shut in`);
  }
  assert.deepEqual(bad, []);
});
