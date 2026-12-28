// The routes' floors (server/floors.mjs): the page's own numbers, copied here, still the page's; the tightest line
// through the rings; each floor under every honest way round. Run: node --test server/floors.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BIKE, bikeTime, CAR, carTime, cutPath, floors, footTime, RUN } from './floors.mjs';
import { readGoals } from './goals.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { makeRoads } from '../shared/roadPath.mjs';
import { alongTrail, trailLine } from '../shared/trail.mjs';

const text = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const json = (p) => JSON.parse(text(p));
/** `const NAME = 1.2;` in a page file. */
const constant = (src, name) => Number(new RegExp(`const ${name} = ([0-9.]+);`).exec(src)?.[1]);
const TERRAIN = makeTerrain(json('../shared/terrain.json'));
const BIKES = json('../shared/bike.json');
const CARS = json('../shared/car.json');
const SPRINT = { accel: constant(text('../src/world/bike.ts'), 'SPRINT_ACCEL'), power: constant(text('../src/world/bike.ts'), 'SPRINT_POWER') };
const MODELS = { height: (x, z) => TERRAIN.height(x, z), bike: { pedal: BIKES.sprintSpeed, max: BIKES.maxSpeed, ...SPRINT }, car: { top: Math.max(...Object.values(CARS.cars).map((c) => c.maxSpeed)) } };
// The mountain bikes' numbers at a sprint, as the page has them (src/world/mtb.ts), on the track in the woods (src/world/bikeRider.ts TRAIL).
const mtb = text('../src/world/mtb.ts');
const [, top, accel, power] = /sprint: \{ top: ([0-9.]+), accel: ([0-9.]+), power: ([0-9.]+) \}/.exec(mtb).map(Number);
const TRAIL = Number(/export const TRAIL = ([0-9.]+);/.exec(text('../src/world/bikeRider.ts'))[1]);
const MTB = { pedal: Math.round(top * TRAIL * 1000) / 1000, max: Number(/\bmax: ([0-9.]+),/.exec(mtb)[1]), accel, power };
MODELS.mtb = MTB;
MODELS.quad = { top: CARS.cars.quad1.maxSpeed };
const SIDE = trailLine('side');

test('the page\'s numbers copied here are still the page\'s (src/world/bike.ts, car.ts, main.ts)', () => {
  const bike = text('../src/world/bike.ts');
  for (const k of ['ACCEL', 'POWER', 'MASS', 'DRAG']) assert.equal(constant(bike, k), BIKE[k], `bike.ts ${k}`);
  // What the ground takes (src/world/bikeGround.ts): the floors count with the best there is, a dry road all the way.
  const ground = text('../src/world/bikeGround.ts'), rows = [...ground.slice(ground.indexOf('const SOILS')).matchAll(/\[(0\.\d+), ([\d.]+), [\d.]+, [\d.]+, [\d.]+\]/g)];
  assert.match(ground, new RegExp(`FIRM: Readonly<Soil> = \\{ roll: ${BIKE.ROLL}, pace: 1,`), 'bikeGround.ts FIRM');
  assert.equal(rows.length, 14, 'every ground, for both kinds of bike');
  for (const [row, roll, pace] of rows) assert.ok(+roll >= BIKE.ROLL && +pace <= 1, `bikeGround.ts ${row}: no ground rolls easier or lets them pedal faster`);
  assert.match(bike, /return PEDAL \* \(1 - clamp\(slope \* 8, -0\.3, 0\.35\)\);/, 'bike.ts pedalCap');
  assert.match(bike, /const SPRINT = BIKES\.sprintSpeed;/, 'bike.ts SPRINT');
  assert.match(bike, /Math\.min\(k\.kind\.max, \(pedalCap\(slope\) \/ PEDAL\) \* k\.kind\.sprint\.top \* sprintShare\(k\.tread, k\.trail\)\)/, 'bike.ts sprintCap');
  assert.ok(text('./game.mjs').includes(`const BIKE = { pedal: BIKES.sprintSpeed, max: BIKES.maxSpeed, accel: ${SPRINT.accel}, power: ${SPRINT.power} };`), 'the bikes\' sprint');
  const car = text('../src/world/car.ts');
  for (const k of ['ACCEL', 'BRAKE', 'TYRE']) assert.equal(constant(car, k), CAR[k], `car.ts ${k}`);
  assert.match(car, /\(this\.spec\.accel \?\? ACCEL\) \* this\.pedal \* Math\.max\(0, 1 - 0\.65 \* \(u \/ max\) \*\* 2\)/, 'car.ts: the pull less towards the top');
  assert.equal(RUN, 3.5);
  assert.ok(text('./game.mjs').includes(`const MTB = { pedal: ${MTB.pedal}, max: ${MTB.max}, accel: ${MTB.accel}, power: ${MTB.power} };`), 'mtb.ts');
  for (const k of Object.values(BIKES.bikes)) if (k.kind === 'mtb') assert.equal(k.maxSpeed, MTB.max);
});

test('the tightest line touches every ring in order and is shorter than the line through the centres', () => {
  for (const r of readGoals().routes) {
    const { pts, length } = cutPath(r);
    const centres = [r.gate, ...r.checkpoints, r.gate];
    assert.equal(pts.length, centres.length);
    pts.forEach(([x, z], i) => assert.ok(Math.abs(Math.hypot(x - centres[i][0], z - centres[i][1]) - r.radius) < 1e-6, `${r.id} ${i}`));
    let straight = 0;
    for (let i = 1; i < centres.length; i++) straight += Math.hypot(centres[i][0] - centres[i - 1][0], centres[i][1] - centres[i - 1][1]);
    assert.ok(length < straight - 2 * r.radius, `${r.id}: ${length} against ${straight}`);
  }
});

test('each floor: the tightest line at the page\'s top, a little under; every honest way round the roads takes longer', () => {
  const routes = readGoals().routes;
  const f = floors(routes, MODELS);
  // The floors as built (ms) from today's layouts.
  assert.deepEqual(Object.fromEntries(Object.entries(f).map(([id, v]) => [id, Math.round(v.ms / 100) / 10])), { foot: 26.4, bike: 47.7, car: 39.8, mtb: 39.9, quad: 30.8 });
  // Along the road register (the sat-nav's line), at the page's own top: over the floor, for each way.
  const net = makeRoads(json('../src/data/streets.json').graph);
  for (const r of routes) {
    if (r.by === 'mtb' || r.by === 'quad') {
      // Along the track, and on the mountain bikes' own line where that is the shorter way: over the floor too.
      const all = [r.gate, ...r.checkpoints, r.gate];
      const track = all.slice(1).flatMap((p, i) => (i === 4 && r.by === 'mtb' ? [...alongTrail(all[i], SIDE.at(0).slice(0, 2)), ...alongTrail(SIDE.at(0.5).slice(0, 2), p)] : alongTrail(all[i], p)));
      const s = r.by === 'quad' ? carTime(track, MODELS.quad) : bikeTime(track, MODELS.height, MODELS[r.by]);
      assert.ok(s * 1000 > f[r.id].ms, `${r.id}: the track in ${s.toFixed(1)} s, the floor ${f[r.id].ms} ms`);
      continue;
    }
    const centres = [r.gate, ...r.checkpoints, r.gate];
    let road = [];
    for (let i = 1; i < centres.length; i++) {
      const line = net.route(centres[i - 1], centres[i]);
      const pts = Array.isArray(line) ? line : line?.line ?? [centres[i - 1], centres[i]];
      road = road.concat(road.length ? pts.slice(1) : pts);
    }
    const s = r.by === 'foot' ? footTime(road) : r.by === 'bike' ? bikeTime(road, MODELS.height, MODELS.bike) : carTime(road, MODELS.car);
    assert.ok(s * 1000 > f[r.id].ms, `${r.id}: the roads in ${s.toFixed(1)} s, the floor ${f[r.id].ms} ms`);
  }
  // A bike at its sprint on the flat, without a slope: the model holds it there; and pedalling along, slower, there.
  assert.ok(Math.abs(bikeTime([[0, 0], [1000, 0]], () => 0, MODELS.bike) - 1000 / BIKES.sprintSpeed) < 1);
  assert.ok(Math.abs(bikeTime([[0, 0], [1000, 0]], () => 0, { pedal: BIKES.pedalSpeed, max: BIKES.maxSpeed }) - 1000 / BIKES.pedalSpeed) < 3);
  // A car on a straight 1 km from its top speed: the top speed all the way.
  assert.ok(Math.abs(carTime([[0, 0], [1000, 0]], MODELS.car) - 1000 / MODELS.car.top) < 0.5);
});
