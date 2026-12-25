import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

// The back gardens (world/backGardens.ts): worked out from the village as world/villagePlots.ts hands it over, after the
// front plots. Nothing of theirs on a house, a drive or path, a street, our models, the private homes or the places the
// server plays on; the same gardens every time; a phone gets the terraces and sheds only.
// The modules import each other without extensions, as Vite has them: add .ts here.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { plotCovers, frontClear, overlaps, Streets, toRing } = await import('./plots.ts');
const { backGardens } = await import('./backGardens.ts');
const { onBed } = await import('./frontGardens.ts');
const { tidyPaving } = await import('./pavingTidy.ts');
const { PANEL_FENCES } = await import('./panelFences.ts');
const { Houses, inside, isBrick } = await import('./houseKeys.ts');
const { VILLAGE_HOUSES } = await import('./villageHouses.ts');
const { makeTerrain } = await import('../../shared/terrain.mjs');
const { HOMES, END_GARDEN } = await import('../../shared/homes.mjs');
const { ARENAS } = await import('../../shared/arenas.mjs');

const read = (file) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const village = read('../data/village.json');
const shell = read('../data/house_shell.json');
const detail = read('../data/roadDetail.json');
const roads = read('../data/roads.json');
const football = read('../../shared/football.json');
const cars = read('../../shared/car.json');
const villagers = read('../data/villagers.json');
const terrain = makeTerrain(read('../../shared/terrain.json'));
const groundAt = (x, z) => shell.ground + terrain.height(x, z);

/** Our models' rings, from their files' roots (as world/villagePlots.ts takes them from the loaded models). */
const models = [];
for (const file of fs.readdirSync(new URL('../../public/models/', import.meta.url))) {
  if (!file.endsWith('.glb')) continue;
  const buf = fs.readFileSync(new URL(`../../public/models/${file}`, import.meta.url));
  if (buf.toString('ascii', 0, 4) !== 'glTF') continue;
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
  const root = (gltf.nodes ?? []).find((n) => n.extras?.landmark);
  if (root) models.push({ name: root.extras.landmark, replaces: root.extras.replaces ?? [], outlines: root.extras.outlines ?? [], clear: root.extras.clear ?? [], solids: root.extras.solids ?? [] });
}
const houseModels = models.filter((m) => VILLAGE_HOUSES.some(([n]) => n === m.name));
const otherModels = models.filter((m) => !houseModels.includes(m));

const streetModels = models.filter((m) => /^(kapellenhoek|molenhoek(_end\d)?)$/.test(m.name));

// Their doors and their own paving (data/modelDoors.json), as world/villagePlots.ts modelHouses gives them.
const known = read('../data/modelDoors.json').models;
const modelPaving = Object.values(known).flatMap((m) => m.paving.map((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]])));
const asDoor = ([ax, az, bx, bz, nx, nz, k]) => ({ a: [ax, az], b: [bx, bz], n: [nx, nz], y: [0, 2.1], k, f: '' });
const streetHouses = streetModels.flatMap((m, j) => m.outlines.flatMap((ring, i) => (known[m.name].doors[i].length ? [{ ring, key: 0x41000000 + j * 1000 + i, doors: known[m.name].doors[i].map(asDoor) }] : [])));
const modelHouses = houseModels.flatMap((m) => {
  const doors = known[m.name]?.doors ?? [];
  if (doors.length !== m.replaces.length || !doors.some((d) => d.length)) return [];
  return m.replaces.map((ring, i) => ({ ring, key: 0x40000000 + i, doors: doors[i].map(([ax, az, bx, bz, nx, nz, k]) => ({ a: [ax, az], b: [bx, bz], n: [nx, nz], y: [0, 2.1], k, f: '' })) }));
});

// The village without the houses our models stand in for (a block whose corner lies in one of their outlines), as the
// page has it, with the rings the page hands over.
const hidden = new Set(detail.hide);
const standIns = models.flatMap((m) => [...m.replaces, ...m.outlines]);
const replaced = (p) => isBrick(p.m) && standIns.some((ring) => inside(ring, ...p.p[0][0]) || p.p[0].every(([x, z]) => toRing(ring, x, z) < 0.05));
const prisms = village.prisms.filter((p) => !hidden.has(`${p.m}|${p.p[0][0][0]}|${p.p[0][0][1]}|${p.p[0].length}`) && !replaced(p));
const houses = new Houses(prisms);
const input = {
  prisms,
  openings: village.openings,
  trees: [...village.trees],
  dips: village.dips ?? [],
  runs: detail.runs,
  fills: detail.fills.map((f) => f.r.map((r) => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]]))),
  things: [
    ...roads.boxes.map(([x, z]) => [x, z, 0.2]),
    ...roads.signs.map(([x, z]) => [x, z, 0.15]),
    ...roads.bikes.map(([x, z]) => [x, z, 0.9]),
    ...(village.posts ?? []).map(([x, z]) => [x, z, 0.1]),
    ...(village.poles ?? []).map((p) => [p.x, p.z, 0.2]),
  ],
  cars: [...roads.parked.map(([x, z, yaw]) => [x, z, yaw]), ...Object.values(cars.cars).filter((c) => c.village).map((c) => [c.park.x, c.park.z, c.park.yaw])],
  keyAt: (x, z) => houses.at(x, z),
  keepOut: [football.platform.ring, football.plot],
  models: [...(village.landmarks ?? []).map((l) => l.p), ...models.flatMap((m) => [...m.replaces, ...m.clear])],
  standIns,
  openGround: [...(village.landmarks ?? []).map((l) => l.p), ...models.flatMap((m) => m.clear)],
  walkways: [...villagers.walks, ...villagers.bikes],
  ...frontClear(read('../../shared/places.json').places),
  panels: PANEL_FENCES,
  modelHouses: [...modelHouses, ...streetHouses],
  modelPaving,
  groundAt,
  standing: models.flatMap((m) => m.solids.map((s) => ({ m: s.m ?? '', y0: s.y0, y1: s.y1, p: [s.p] }))),
};
const plots = plotCovers(input);
const options = { plots, grass: village.grass, modelHomes: houseModels.map((m) => m.replaces), streetHomes: streetModels.flatMap((m) => m.outlines) };
const gardens = backGardens(input, options);
const items = gardens.gardens.flatMap((g) => g.items.map((i) => ({ ...i, key: g.key })));
// The front gardens' beds (world/frontGardens.ts) keep off all the back gardens' things keep off.
items.push(...gardens.beds.map((ring) => ({ what: 'bed', ring })));
const middle = (ring) => [ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length];
const near = (a, b, m) => overlaps(a, b) || a.some(([x, z]) => toRing(b, x, z) < m) || b.some(([x, z]) => toRing(a, x, z) < m);

test('beds before the hand-made houses too, off their doors and their own paving', () => {
  const rings = houseModels.flatMap((m) => m.replaces);
  const theirs = gardens.beds.filter((b) => rings.some((r) => near(b, r, 0.1)));
  assert.ok(theirs.length > 40, `${theirs.length} beds`);
  for (const b of theirs) {
    for (const h of modelHouses) {
      for (const d of h.doors) {
        // The way out of the door: its width, 2.5 m out.
        const way = [d.a, d.b, [d.b[0] + d.n[0] * 2.5, d.b[1] + d.n[1] * 2.5], [d.a[0] + d.n[0] * 2.5, d.a[1] + d.n[1] * 2.5]];
        if (near(b, h.ring, 0.1)) assert.ok(!overlaps(b, way), `a bed before a door at ${middle(b).map((v) => v.toFixed(1))}`);
      }
    }
    for (const p of modelPaving) assert.ok(!overlaps(b, p), `a bed on a drive at ${middle(b).map((v) => v.toFixed(1))}`);
  }
});

test('nothing grows or stands before a door or a garage, its own house or another (25 Dec 2026: 45 beds, sheds and bins did)', () => {
  const doors = [...village.openings, ...input.modelHouses.flatMap((h) => h.doors)].filter((o) => o.k === 'd' || o.k === 'g');
  const upright = items.filter((i) => i.what !== 'terrace');
  assert.ok(doors.length > 700 && upright.length > 1500, `${doors.length} doors, ${upright.length} things`);
  for (const o of doors) {
    const out = o.k === 'g' ? 4 : 1.4;
    const way = [o.a, o.b, [o.b[0] + o.n[0] * out, o.b[1] + o.n[1] * out], [o.a[0] + o.n[0] * out, o.a[1] + o.n[1] * out]];
    for (const i of upright) if (Math.abs(i.ring[0][0] - o.a[0]) < 20 && Math.abs(i.ring[0][1] - o.a[1]) < 20) assert.ok(!overlaps(i.ring, way), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} before a door at ${o.a}`);
  }
});

test('nothing on a piece of road the streets draw beside their runs', () => {
  const on = (x, z) => input.fills.some(([ring, ...holes]) => inside(ring, x, z) && !holes.some((h) => inside(h, x, z)));
  for (const i of items) assert.ok(!on(...middle(i.ring)), `${i.what} on the road at ${middle(i.ring).map((v) => v.toFixed(1))}`);
  for (const p of [...gardens.plants, ...gardens.trees]) assert.ok(!on(p.x, p.z), `a plant on the road at ${p.x}, ${p.z}`);
});

test('the village gets back gardens, furnished', () => {
  assert.ok(gardens.gardens.length > 250, `${gardens.gardens.length} gardens`);
  const count = (what) => items.filter((i) => i.what === what).length;
  for (const what of ['terrace', 'shed', 'hedge', 'fence', 'tree']) assert.ok(count(what) > 20, `${count(what)} ${what}`);
  for (const what of ['washing', 'trampoline', 'compost', 'greenhouse', 'swing']) assert.ok(count(what) > 2, `${count(what)} ${what}`);
  assert.equal(gardens.trees.length, count('tree'));
  assert.equal(gardens.props.length, items.filter((i) => ['washing', 'trampoline', 'compost', 'greenhouse', 'swing'].includes(i.what)).length);
});

test('the same gardens every time', () => {
  const again = backGardens(input, options);
  assert.equal(JSON.stringify(again), JSON.stringify(gardens));
});

test('nothing on a house, a shed or any other wall of the village', () => {
  const walls = prisms.filter((p) => p.d === undefined && p.m !== 'nb_roof' && p.p[0].length > 2);
  const grid = new Map();
  for (const p of walls) {
    const [x, z] = p.p[0][0];
    const k = `${Math.floor(x / 20)}|${Math.floor(z / 20)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)).push(p);
  }
  const around = ([x, z]) => {
    const out = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) out.push(...(grid.get(`${Math.floor(x / 20) + i}|${Math.floor(z / 20) + j}`) ?? []));
    return out;
  };
  // A carport's post may stand on a terrace.
  const post = (ring) => Math.max(...ring.map((q) => Math.hypot(q[0] - ring[0][0], q[1] - ring[0][1]))) < 0.3;
  for (const i of items) {
    const hit = around(middle(i.ring)).find((p) => overlaps(i.ring, p.p[0]) && !(i.what === 'terrace' && post(p.p[0])));
    assert.ok(!hit, `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} runs into a ${hit?.m} block`);
  }
});

test('nothing on a front path or drive, a street or a pond', () => {
  for (const i of items) {
    for (const w of plots.ways) assert.ok(!overlaps(i.ring, w.ring), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} on a ${w.kind}`);
  }
  // The streets as their detail draws them (world/plots.ts Streets): no corner or middle of a thing on one.
  const streets = new Streets(detail.runs);
  for (const i of items) {
    for (const [x, z] of [...i.ring, middle(i.ring)]) assert.ok(!streets.at(x, z), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} on a street`);
  }
  for (const d of village.dips ?? []) {
    if (d.water === undefined) continue;
    for (const i of items) assert.ok(!overlaps(i.ring, d.rim), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} in a pond`);
  }
});

test('nothing on our models, their open ground, or near the private homes and the places the server plays on', () => {
  for (const i of items) {
    for (const m of otherModels) {
      // A street model's houses have gardens of their own: off their walls and all else the model brings.
      if (streetModels.includes(m)) for (const ring of [...m.outlines, ...m.solids.map((s) => s.p)]) assert.ok(!overlaps(i.ring, ring), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} on ${m.name}`);
      else for (const ring of [...m.replaces, ...m.outlines]) assert.ok(!near(i.ring, ring, 2), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} by ${m.name}`);
      for (const ring of m.clear) assert.ok(!overlaps(i.ring, ring), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} on ${m.name}'s open ground`);
    }
    for (const m of houseModels) for (const ring of m.replaces) assert.ok(!overlaps(i.ring, ring), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} on ${m.name}`);
    for (const h of HOMES) for (const b of h.bands) assert.ok(!near(i.ring, b.ring, 10), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} near a private home`);
    assert.ok(!near(i.ring, END_GARDEN.ring, 3), `${i.what} by the end house's garden`);
    const [mx, mz] = middle(i.ring);
    for (const a of ARENAS) if (a.center && a.radius) assert.ok(Math.hypot(a.center[0] - mx, a.center[1] - mz) > a.radius + 2, `${i.what} at ${mx.toFixed(1)}, ${mz.toFixed(1)} in a Zombies place`);
  }
});

test("nothing across the villagers' ways (they walk the same on every page and on the server)", () => {
  for (const w of [...villagers.walks, ...villagers.bikes]) {
    for (let k = 0; k + 3 < w.length; k += 2) {
      const seg = [[w[k], w[k + 1]], [w[k + 2], w[k + 3]]];
      const [x0, x1, z0, z1] = [Math.min(w[k], w[k + 2]) - 30, Math.max(w[k], w[k + 2]) + 30, Math.min(w[k + 1], w[k + 3]) - 30, Math.max(w[k + 1], w[k + 3]) + 30];
      for (const i of items) {
        const [mx, mz] = middle(i.ring);
        if (mx < x0 || mx > x1 || mz < z0 || mz > z1) continue;
        assert.ok(!near(i.ring, seg, 0.8), `${i.what} at ${mx.toFixed(1)}, ${mz.toFixed(1)} across a villager's way`);
      }
    }
  }
});

test('no tree or standing thing of the gardens on a tree of the data, nor on each other', () => {
  const standing = items.filter((i) => ['shed', 'hedge', 'fence', 'greenhouse', 'trampoline', 'swing'].includes(i.what));
  for (const i of standing) {
    const [mx, mz] = middle(i.ring);
    for (const t of village.trees) {
      if (Math.abs(t.x - mx) > 20 || Math.abs(t.z - mz) > 20) continue;
      assert.ok(!inside(i.ring, t.x, t.z) && toRing(i.ring, t.x, t.z) > 0.4, `${i.what} at ${mx.toFixed(1)}, ${mz.toFixed(1)} on a tree`);
    }
  }
  for (const t of gardens.trees) for (const u of village.trees) assert.ok(Math.hypot(t.x - u.x, t.z - u.z) > 3.5, `a garden tree at ${t.x}, ${t.z} by a tree of the data`);
  const sheds = items.filter((i) => i.what === 'shed');
  for (let a = 0; a < sheds.length; a++) for (let b = a + 1; b < sheds.length; b++) assert.ok(!overlaps(sheds[a].ring, sheds[b].ring), 'two sheds overlap');
});

test('a phone gets the terraces and the sheds only', () => {
  const light = backGardens(input, { ...options, light: true });
  assert.equal(light.trees.length, 0);
  assert.equal(light.props.length, 0);
  assert.equal(light.posts.length, 0);
  assert.ok(light.covers.every((p) => /^(pave_light|pave_warm|concrete|gravel)$/.test(p.m)), 'only terraces');
  assert.ok(light.blocks.every((p) => /^(nb_brown|nb_red)$/.test(p.m)), "only the brick sheds' walls");
  assert.ok(light.sheds.length > 50);
});

test('sheds as sheds: 2.3 m along the front or more, an eave about 2 m, a roof, a door in the front, a block to walk against', () => {
  assert.equal(gardens.sheds.length, items.filter((i) => i.what === 'shed').length);
  for (const s of gardens.sheds) {
    const at = `the shed at ${s.x}, ${s.z}`;
    assert.ok(s.w >= 2.3 && s.w <= 3 && s.d >= 2 && s.d <= s.w, `${at}: ${s.w} x ${s.d}`);
    assert.ok(s.eave >= 1.85 && s.eave <= 2 && s.rise >= 0.2 && s.rise < 0.8, `${at}: eave ${s.eave}, rise ${s.rise}`);
    assert.ok(Math.abs(s.doorAt) + (s.doors === 2 ? 0.75 : 0.41) < s.w / 2 - 0.05, `${at}: its door past its corner`);
    assert.ok(s.solid.y1 >= s.eave + s.rise && s.solid.d !== undefined, `${at}: its block`);
    // The block is the shed's own footprint.
    const [mx, mz] = middle(s.solid.p[0]);
    assert.ok(Math.hypot(mx - s.x, mz - s.z) < 0.01, `${at}: its block elsewhere`);
  }
  const share = (f) => gardens.sheds.filter(f).length / gardens.sheds.length;
  assert.ok(share((s) => s.roof === 'gable') > 0.2 && share((s) => s.roof === 'pent') > 0.3, 'pent and gable roofs both');
  assert.ok(share((s) => s.walls === 'timber') > 0.5 && share((s) => s.window) > 0.1 && share((s) => s.doors === 2) > 0.05);
});

// Given a file from tools/dev/houseSets.mjs, the page's own input as well.
if (process.env.HOUSE_SETS) {
  test("the page's own input: nothing on our models' outlines", () => {
    const page = JSON.parse(fs.readFileSync(process.env.HOUSE_SETS, 'utf8')).plots[0];
    const h = new Houses(page.prisms);
    const own = { ...page, keyAt: (x, z) => h.at(x, z), groundAt };
    const g = backGardens(own, { plots: plotCovers(own), grass: village.grass, modelHomes: houseModels.map((m) => m.replaces) });
    assert.ok(g.gardens.length > 250);
    for (const i of g.gardens.flatMap((x) => x.items)) {
      for (const ring of page.standIns ?? []) assert.ok(!overlaps(i.ring, ring), `${i.what} at ${middle(i.ring).map((v) => v.toFixed(1))} on a model's outline`);
    }
  });
}

test('the front gardens: beds with plants on them, none on a phone', () => {
  assert.ok(gardens.beds.length > 250, `${gardens.beds.length} beds`);
  assert.ok(gardens.plants.length > 1500, `${gardens.plants.length} plants`);
  for (const p of gardens.plants) {
    assert.ok([p.x, p.z, p.h, p.w, p.turn, p.tone].every(Number.isFinite) && p.h > 0.15 && p.h < 3 && p.w > 0.15 && p.w < 1.5, JSON.stringify(p));
  }
  const cells = new Map();
  for (const b of gardens.beds) for (const [x, z] of [middle(b), ...b]) (cells.get(`${Math.floor(x / 12)}|${Math.floor(z / 12)}`) ?? cells.set(`${Math.floor(x / 12)}|${Math.floor(z / 12)}`, []).get(`${Math.floor(x / 12)}|${Math.floor(z / 12)}`)).push(b);
  for (const p of gardens.plants) {
    const around = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cells.get(`${Math.floor(p.x / 12) + i}|${Math.floor(p.z / 12) + j}`) ?? []));
    assert.ok(onBed(around, p.x, p.z), `a plant off its bed at ${p.x}, ${p.z}`);
  }
  const phone = backGardens(input, { ...options, light: true });
  assert.equal(phone.beds.length + phone.plants.length, 0);
});

test('paving scraps go, slanting corners are rounded, square ones and those at a wall stay', () => {
  const wall = { m: 'nb_red', y0: 0, y1: 3, p: [[[0, 0], [10, 0], [10, 8], [0, 8]]] };
  const cover = (p) => ({ m: 'pave_light', y0: -0.1, y1: -0.05, d: 8, p: [p] });
  const yard = cover([[0, 8.1], [10, 8.1], [10, 14], [8, 17], [0, 17]]);
  const scrap = cover([[30, 30], [33, 30], [33, 33], [30, 33]]);
  const atStreet = cover([[50, 30], [53, 30], [53, 33], [50, 33]]);
  const data = { prisms: [wall, yard, scrap, atStreet] };
  assert.deepEqual(tidyPaving(data, (x) => x > 53.2 && x < 60), { scraps: 1, rounded: 1 });
  assert.ok(!data.prisms.includes(scrap) && data.prisms.includes(atStreet));
  const ring = yard.p[0];
  for (const c of [[0, 8.1], [10, 8.1], [0, 17]]) assert.ok(ring.some((q) => q[0] === c[0] && q[1] === c[1]), `${c} stays`);
  assert.ok(!ring.some((q) => q[0] === 10 && q[1] === 14) && ring.length > 5);
});
