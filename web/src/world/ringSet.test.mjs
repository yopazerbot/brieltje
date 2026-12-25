import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

// The gardens, paths and hedges of the streets round the start (world/ringPlots.ts): laid out as the page does it, from
// the same data and the same clear ground (world/ringSet.ts). None on a wall, a street or a way, none by a private home,
// none on the ground a game in the house is played on, and none over what lies about there to be found.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { plotCovers, frontClear, overlaps, Streets, toRing, isCover } = await import('./plots.ts');
const { backGardens } = await import('./backGardens.ts');
const { tidyPaving } = await import('./pavingTidy.ts');
const { PANEL_FENCES } = await import('./panelFences.ts');
const { Houses, inside } = await import('./houseKeys.ts');
const { besideRing, standsFor } = await import('./ringSet.ts');
const { besideOf } = await import('../../../tools/ring_beside.mjs');
const { makeTerrain } = await import('../../shared/terrain.mjs');
const { HOMES } = await import('../../shared/homes.mjs');
const { PORTALS } = await import('../../shared/portals.mjs');

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const shell = read('../data/house_shell.json');
const village = read('../data/village.json');
const made = read('../data/ringBeside.json');
const detail = read('../data/roadDetail.json');
const roads = read('../data/roads.json');
const cars = read('../../shared/car.json');
const villagers = read('../data/villagers.json');
const party = read('../../shared/bounds.json').party;
const terrain = makeTerrain(read('../../shared/terrain.json'));
const groundAt = (x, z) => shell.ground + terrain.height(x, z);
const ring = shell.surroundings;
const clusters = Object.values(read('../data/homestreet.json').clusters);
const middle = (r) => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
const near = (a, b, m) => overlaps(a, b) || a.some(([x, z]) => toRing(b, x, z) < m) || b.some(([x, z]) => toRing(a, x, z) < m);

// The ring without the houses our models stand in for and what the streets' detail hides, as the page has it.
const hidden = new Set(detail.hide);
const outlines = clusters.flatMap((c) => c.replace);
const ours = (pts) => outlines.some((r) => inside(r, ...middle(pts)));
const set = { prisms: ring.prisms.filter((p) => !hidden.has(`${p.m}|${p.p[0][0][0]}|${p.p[0][0][1]}|${p.p[0].length}`) && !(p.d === undefined && ours(p.p[0]))) };
const streets = new Streets(detail.runs);
tidyPaving(set, (x, z) => !!streets.at(x, z));
const houses = new Houses(set.prisms);
const models = standsFor(clusters).map((m) => m.userData);
const beside = besideRing(shell.prisms, made, party);
const clear = frontClear(read('../../shared/places.json').places);
const openings = ring.openings.filter((o) => !ours([[(o.a[0] + o.b[0]) / 2 - o.n[0] * 0.3, (o.a[1] + o.b[1]) / 2 - o.n[1] * 0.3]]));
const input = {
  prisms: set.prisms,
  openings,
  trees: [...ring.trees, ...beside.trees],
  beside: beside.prisms,
  dips: shell.dips,
  runs: detail.runs,
  fills: detail.fills.map((f) => f.r.map((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]]))),
  things: [
    ...roads.boxes.map(([x, z]) => [x, z, 0.2]),
    ...roads.signs.map(([x, z]) => [x, z, 0.15]),
    ...roads.bikes.map(([x, z]) => [x, z, 0.9]),
    ...ring.posts.map(([x, z]) => [x, z, 0.1]),
    ...ring.poles.map((p) => [p.x, p.z, 0.2]),
  ],
  cars: [...roads.parked.map(([x, z, yaw]) => [x, z, yaw]), ...Object.values(cars.cars).map((c) => [c.park.x, c.park.z, c.park.yaw])],
  keyAt: (x, z) => houses.at(x, z),
  keepOut: [],
  models: models.flatMap((m) => [...m.replaces, ...m.clear]),
  standIns: outlines,
  openGround: models.flatMap((m) => m.clear),
  standing: models.flatMap((m) => m.blocks),
  walkways: [...villagers.walks, ...villagers.bikes],
  panels: PANEL_FENCES,
  ...clear,
  clearRings: [...clear.clearRings, ...beside.clear],
  groundAt,
};
const plots = plotCovers(input);
const gardens = backGardens(input, { plots, grass: ring.grass });
/** All that stands in the gardens: hedges, walls and fences, sheds, props and trees; and with it the terraces and beds. */
const upright = [
  ...plots.fronts.map((p) => ({ what: `a front ${p.m}`, ring: p.p[0] })),
  ...gardens.blocks.map((p) => ({ what: `a back ${p.m}`, ring: p.p[0] })),
  ...gardens.gardens.flatMap((g) => g.items).filter((i) => !['terrace', 'patch', 'bed'].includes(i.what)),
];
const flat = [...gardens.gardens.flatMap((g) => g.items).filter((i) => ['terrace', 'patch'].includes(i.what)), ...gardens.beds.map((r) => ({ what: 'a bed', ring: r }))];
const all = [...upright, ...flat];
const at = (i) => `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))}`;

test('what lies beside these streets is the village of today (tools/ring_beside.mjs)', () => {
  assert.deepEqual(made, JSON.parse(JSON.stringify(besideOf(village, ring))));
});

test('the houses round the start get paths, hedges and gardens, the same every time', () => {
  assert.ok(plots.paths >= 30 && plots.drives >= 8, `${plots.paths} paths, ${plots.drives} drives`);
  assert.ok(plots.fronts.length > 100, `${plots.fronts.length} pieces along the street`);
  assert.ok(gardens.gardens.length > 60 && gardens.sheds.length > 10 && gardens.plants.length > 400, `${gardens.gardens.length} gardens, ${gardens.sheds.length} sheds, ${gardens.plants.length} plants`);
  assert.equal(JSON.stringify(backGardens(input, { plots, grass: ring.grass })), JSON.stringify(gardens));
});

test('nothing on the ground of a game in the house: its zombies walk a grid that knows no gardens', () => {
  for (const i of all) assert.ok(!near(i.ring, party, 0.5) && !inside(party, ...middle(i.ring)), at(i));
});

test('nothing by the private homes, on a model of ours, on the main house or in the village', () => {
  const others = [...outlines, ...models.flatMap((m) => m.blocks.map((b) => b.p[0]))];
  const standing = [...shell.prisms.filter((p) => p.y0 < 1.5), ...village.prisms].filter((p) => !isCover(p) && p.m !== 'nb_roof');
  for (const i of all) {
    for (const h of HOMES) for (const b of h.bands) assert.ok(!near(i.ring, b.ring, 4), `${at(i)} by a private home`);
    for (const r of others) assert.ok(!overlaps(i.ring, r), `${at(i)} on a model of ours`);
    const [x, z] = middle(i.ring);
    for (const p of standing) if (Math.abs(p.p[0][0][0] - x) < 60 && Math.abs(p.p[0][0][1] - z) < 60) assert.ok(!overlaps(i.ring, p.p[0]), `${at(i)} runs into a ${p.m}`);
  }
  // Nor a path or a drive over the main house's own ground.
  for (const w of plots.ways) for (const p of shell.prisms) if (p.y0 < 1.5) assert.ok(!overlaps(w.ring, p.p[0]), `a ${w.kind} at ${middle(w.ring).map((v) => v.toFixed(1))} on the main house's ${p.m}`);
});

test('every front door keeps its way out, a garage its drive', () => {
  const doors = [...openings, ...made.doors.map(([ax, az, bx, bz, nx, nz, k]) => ({ a: [ax, az], b: [bx, bz], n: [nx, nz], k }))].filter((o) => o.k === 'd' || o.k === 'g');
  assert.ok(doors.length > 100);
  for (const o of doors) {
    const out = o.k === 'g' ? 4 : 1.4;
    const way = [o.a, o.b, [o.b[0] + o.n[0] * out, o.b[1] + o.n[1] * out], [o.a[0] + o.n[0] * out, o.a[1] + o.n[1] * out]];
    for (const i of upright) if (Math.abs(i.ring[0][0] - o.a[0]) < 40 && Math.abs(i.ring[0][1] - o.a[1]) < 40) assert.ok(!overlaps(i.ring, way), `${at(i)} before a door at ${o.a}`);
  }
});

test("nothing on a street, a path, a drive or a pond, nor across a villager's way", () => {
  for (const i of all) {
    for (const [x, z] of [...i.ring, middle(i.ring)]) assert.ok(!streets.at(x, z), `${at(i)} on a street`);
    for (const d of shell.dips) if (d.water !== undefined) assert.ok(!overlaps(i.ring, d.rim), `${at(i)} in a pond`);
  }
  for (const i of upright) for (const w of plots.ways) assert.ok(!overlaps(i.ring, w.ring), `${at(i)} on a ${w.kind}`);
  for (const w of [...villagers.walks, ...villagers.bikes]) {
    for (let k = 0; k + 3 < w.length; k += 2) {
      const seg = [[w[k], w[k + 1]], [w[k + 2], w[k + 3]]];
      for (const i of upright) {
        const [x, z] = middle(i.ring);
        if (Math.abs(x - w[k]) > 60 || Math.abs(z - w[k + 1]) > 60) continue;
        assert.ok(!near(i.ring, seg, 0.5), `${at(i)} across a villager's way`);
      }
    }
  }
});

test('nothing over what the game has lying, standing or walking about: portals, gnomes, weapons, clowns, horses, helicopters, bikes, cars', () => {
  const spots = [
    ...PORTALS.map((p) => [p.x, p.z, 2]),
    ...read('../../shared/gnomes.json').gnomes.map((g) => [g.x, g.z, 0.6]),
    ...read('../../shared/pickups.json').map((p) => [p.x, p.z, 0.6]),
    ...read('../../shared/spawns.json').map((p) => [p.x, p.z, 0.6]),
    ...read('../../shared/clowns.json').spots.map(([x, , z]) => [x, z, 0.6]),
    ...read('../../shared/horses.json').herd.flatMap((h) => h.loop).map(([x, z]) => [x, z, 1.5]),
    ...Object.values(read('../../shared/bike.json').bikes).map((b) => [b.park.x, b.park.z, 0.8]),
    ...read('../../shared/heli.json').machines.map((m) => [m.park.x, m.park.z, 6]),
    ...input.cars.map(([x, z]) => [x, z, 1.2]),
  ].filter((s) => Number.isFinite(s[0]) && Number.isFinite(s[1]));
  assert.ok(spots.length > 100);
  for (const [x, z, r] of spots) for (const i of upright) if (Math.abs(i.ring[0][0] - x) < 40 && Math.abs(i.ring[0][1] - z) < 40) assert.ok(!inside(i.ring, x, z) && toRing(i.ring, x, z) > r, `${at(i)} over something at ${x}, ${z}`);
});
