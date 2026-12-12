import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadBounds } from '../shared/bounds.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { Game } from './game.mjs';
import { HELI_SPEED } from './helis.mjs';

// The bays between the map's arms (Yoshi, 12 Dec 2026: "I only want an invisible wall around the outsides of the map",
// and "also on foot, by car, bike or horse, I want this to be the same"): shared/bounds.json `map` is the built-up area
// (`built`) with those bays filled, and the server holds every way of moving to it alike. Across a bay is accepted on
// foot, in a car and in a helicopter; past the outer outline is put back inside, as before.

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const BOUNDS = loadBounds(read('../shared/bounds.json'));
const TERRAIN = makeTerrain(read('../shared/terrain.json'));
const HELI_ID = read('../shared/heli.json').machines[0].id;
const HOUSE_GROUND = -0.1; // the house data's ground (HOUSE.ground), as helis.test.mjs checks it
const RUN_SPEED = 1.4 * 2.5 * 1.3; // m/s across on foot (game.mjs)
/** Across the big bay east of the village, from the arm south of it to the arm north of it (model x, z). */
const FROM = { x: 1400, z: -300 };
const TO = { x: 1400, z: 160 };
const floor = (x, z) => HOUSE_GROUND + TERRAIN.height(x, z);

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  game.send = () => {};
  game.stampState = () => {};
  const player = (name, at) => {
    const p = {
      ws: { name }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    game.players.set(name, p);
    return p;
  };
  /** A message from `p`, with the flood guard's window and the vehicles' 300 ms gate let go. */
  const send = (name, p, m) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    p.nextCar = 0;
    game.handle(name, p, JSON.stringify(m));
  };
  /** A state `dt` ms after the last, at `to` (missing fields: where the server has them). */
  const state = (name, p, to = {}, dt = 50) => {
    clock += dt;
    const s = p.state;
    send(name, p, { t: 'state', x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, armed: false, w: 'pistol', ...to });
  };
  return { game, player, send, state };
}

/**
 * Steps of `step` metres from FROM to TO, each sent as a state (`extra`: the rest of it at (x, z)); every one must be
 * taken where it was sent. Returns how many steps lay in the bay (inside the map, outside the built-up area).
 */
function cross(s, name, p, step, extra) {
  const len = Math.hypot(TO.x - FROM.x, TO.z - FROM.z);
  let inBay = 0;
  for (let d = step; d <= len; d += step) {
    const x = FROM.x + ((TO.x - FROM.x) * d) / len, z = FROM.z + ((TO.z - FROM.z) * d) / len;
    s.state(name, p, { x, z, ...extra(x, z) });
    assert.ok(Math.abs(p.state.x - x) < 1e-6 && Math.abs(p.state.z - z) < 1e-6, `${name} taken at (${x.toFixed(1)}, ${z.toFixed(1)}), not (${p.state.x.toFixed(1)}, ${p.state.z.toFixed(1)})`);
    if (BOUNDS.map.inside(x, z) && !BOUNDS.built.inside(x, z)) inBay++;
  }
  return inBay;
}

test('the map holds the built-up area whole and fills the bays between its arms', () => {
  for (const [x, z] of BOUNDS.built.ring) assert.ok(BOUNDS.map.depth(x, z) > -0.05, `(${x}, ${z}) of the built-up area inside the map`);
  // The test's way across: from one arm, over the bay, to the next arm.
  assert.ok(BOUNDS.built.inside(FROM.x, FROM.z) && BOUNDS.built.inside(TO.x, TO.z));
  assert.ok(BOUNDS.map.inside(1400, -50) && !BOUNDS.built.inside(1400, -50), 'the middle is a bay');
  // The relief covers the bays (no hole in the ground under them).
  assert.ok(BOUNDS.map.minX >= TERRAIN.x0 && BOUNDS.map.maxX <= TERRAIN.x0 + (TERRAIN.nx - 1) * TERRAIN.step);
  assert.ok(BOUNDS.map.minZ >= TERRAIN.z0 && BOUNDS.map.maxZ <= TERRAIN.z0 + (TERRAIN.nz - 1) * TERRAIN.step);
});

test('on foot across a bay is accepted; past the outer outline is put back inside', () => {
  const s = setup();
  const p = s.player('wim', { x: FROM.x, y: floor(FROM.x, FROM.z), z: FROM.z });
  const inBay = cross(s, 'wim', p, RUN_SPEED * 0.05 * 0.8, (x, z) => ({ y: floor(x, z) }));
  assert.ok(inBay > 100, `${inBay} steps in the bay`);
  assert.deepEqual(s.game.fence().ring, BOUNDS.map.ring);
  // Out past the outer edge (the bay's far side is the map's own edge further east): put back on it.
  const edge = BOUNDS.map.nearest(p.state.x, p.state.z);
  Object.assign(p.state, { x: edge.x + edge.nx * 1, z: edge.z + edge.nz * 1 });
  for (let i = 0; i < 20; i++) s.state('wim', p, { x: p.state.x - edge.nx * 0.4, z: p.state.z - edge.nz * 0.4 });
  assert.ok(BOUNDS.map.inside(p.state.x, p.state.z), 'inside the map');
});

test('a car across a bay is accepted', () => {
  const s = setup();
  const car = s.game.cars.tesla;
  Object.assign(car, { x: FROM.x, y: floor(FROM.x, FROM.z), z: FROM.z, yaw: 0 });
  const dan = s.player('dan', { x: car.x - 1.5, y: car.y, z: car.z });
  s.send('dan', dan, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, 'dan');
  Object.assign(dan.state, { x: car.x, y: car.y, z: car.z });
  const inBay = cross(s, 'dan', dan, 1, (x, z) => ({ y: floor(x, z), s: 0.5 }));
  assert.ok(inBay > 100, `${inBay} steps in the bay`);
  assert.ok(Math.abs(car.x - TO.x) < 1 && Math.abs(car.z - TO.z) < 1, 'the car went along');
});

test('a helicopter across a bay is accepted; past the outer outline it is put back inside', () => {
  const s = setup();
  const h = s.game.helis.machines.get(HELI_ID);
  const y = floor(FROM.x, FROM.z) + 60;
  Object.assign(h, { x: FROM.x, y, z: FROM.z, g: 0 });
  // Beside the cabin (as helis.test.mjs boards): 1.5 m to its right.
  const pia = s.player('pia', { x: h.x + 1.5 * Math.cos(h.yaw) - 0.4 * Math.sin(h.yaw), y, z: h.z - 1.5 * Math.sin(h.yaw) - 0.4 * Math.cos(h.yaw) });
  s.send('pia', pia, { t: 'heli', op: 'in', id: HELI_ID });
  assert.equal(h.seats[0], 'pia');
  const inBay = cross(s, 'pia', pia, HELI_SPEED * 0.05 * 0.8, () => ({ y, yaw: h.yaw }));
  assert.ok(inBay > 10, `${inBay} steps in the bay`);
  assert.ok(Math.abs(h.x - TO.x) < 3 && Math.abs(h.z - TO.z) < 3, 'the machine went along');
  // Straight out over the map's outer edge east of the bay: never past it.
  for (let i = 0; i < 400; i++) s.state('pia', pia, { x: h.x + HELI_SPEED * 0.05 * 0.8, y, z: h.z, yaw: h.yaw });
  assert.ok(BOUNDS.map.inside(h.x, h.z), `(${h.x.toFixed(1)}, ${h.z.toFixed(1)}) inside the map`);
  assert.ok(h.x > 1800, 'it got to the outer edge');
});
