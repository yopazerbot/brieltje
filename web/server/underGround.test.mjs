import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HOMES } from '../shared/homes.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { bankAt, bankOf } from '../src/world/bankShape.ts';
import { Game, UNDER_GROUND } from './game.mjs';

// Two in one car at once, and nobody left under the ground (the game night: "after two of them got into the same car, one
// person stayed behind under the ground"). Getting out is never held back by the 300 ms between car messages: the page's
// "not asked for, give it back" right after an 'in' used to be dropped, leaving a seat the page knew nothing of. And a
// player's copy on the server well under the relief is put back on it (Game.handle state, UNDER_GROUND).

const TERRAIN = makeTerrain(JSON.parse(readFileSync(new URL('../shared/terrain.json', import.meta.url), 'utf8')));
const data = (file) => JSON.parse(readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8'));
const HOUSE = data('house_shell.json');
const relief = (x, z) => HOUSE.ground + TERRAIN.height(x, z);

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const told = [];
  const sent = new Map();
  game.broadcast = (m, except) => told.push(structuredClone({ ...m, except }));
  game.send = (ws, m) => sent.get(ws.name)?.push(structuredClone(m));
  game.stampState = () => {};
  const car = game.cars.tesla;
  const player = (name, at = { x: car.x + 1.5, y: car.y, z: car.z }) => {
    const p = {
      ws: { name }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    sent.set(name, []);
    game.players.set(name, p);
    return p;
  };
  /** A message from `p` (the flood guard's window let go; the car messages' 300 ms gate kept, unlike carSeats.test). */
  const send = (name, p, m) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    game.handle(name, p, JSON.stringify(m));
  };
  const at = (ms) => (clock += ms);
  return { game, told, sent, car, player, send, at };
}

test("getting out right after getting in is taken: the page's give-back is never dropped", () => {
  const { car, player, send, at } = setup();
  const ann = player('ann');
  send('ann', ann, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, 'ann');
  at(50); // well within the 300 ms between car messages
  send('ann', ann, { t: 'car', op: 'out' });
  assert.equal(car.driver, null, 'out of the seat at once');
  at(50);
  send('ann', ann, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, null, 'getting in still waits its 300 ms after the last try');
  at(300);
  send('ann', ann, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, 'ann', 'and then it is taken');
});

test('two at once: one at the wheel, one beside; a seat given back at once is empty on the server', () => {
  const { car, player, send, at, told } = setup();
  const ann = player('ann');
  const ben = player('ben', { x: car.x - 1.5, y: car.y, z: car.z });
  send('ann', ann, { t: 'car', op: 'in', id: 'tesla' });
  send('ben', ben, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, 'ann');
  assert.equal(car.passenger, 'ben');
  const news = told.filter((m) => m.t === 'car').map((m) => [m.car.driver, m.car.passenger]);
  assert.deepEqual(news, [['ann', null], ['ann', 'ben']], 'each page hears both, in that order');
  // A page that didn't want the seat (it gave up waiting) gives it back within the 300 ms: taken.
  at(40);
  send('ben', ben, { t: 'car', op: 'out' });
  assert.equal(car.passenger, null);
  assert.equal(car.driver, 'ann', 'the driver keeps the wheel');
});

test('an out from no seat does nothing', () => {
  const { car, player, send } = setup();
  const ann = player('ann');
  const before = structuredClone(ann.state);
  for (let i = 0; i < 20; i++) send('ann', ann, { t: 'car', op: 'out' });
  assert.equal(car.driver, null);
  assert.deepEqual(ann.state, before);
});

/** A state from `p` `ms` after its last at (x, y, z) (where the server has it, unless given). */
const stateOf = (send, at, name, p, to = {}, ms = 100) => {
  at(ms);
  const s = p.state;
  send(name, p, { t: 'state', x: s.x, y: s.y, z: s.z, yaw: 0, pitch: 0, armed: false, w: 'pistol', ...to });
};

test('a walker far under the relief is put back on it; a little under (a ditch, a pond) stays', () => {
  const { player, send, at, car } = setup();
  const x = car.x + 6, z = car.z + 6;
  const ground = relief(x, z);
  const ann = player('ann', { x, y: ground, z });
  stateOf(send, at, 'ann', ann, { y: ground - 1.2 });
  assert.ok(Math.abs(ann.state.y - (ground - 1.2)) < 1e-9, 'a pond floor or a ditch: as the page says');
  stateOf(send, at, 'ann', ann, { y: ground - 6 });
  assert.ok(Math.abs(ann.state.y - relief(ann.state.x, ann.state.z)) < 1e-9, `on the relief, not ${ann.state.y.toFixed(2)}`);
});

test('the server copy put out of a car far from its page walks over the ground, not under it', () => {
  const { player, send, at, car } = setup();
  // The page stands 60 m off and lower than the car (the copy's height follows it at once, its way across at a run).
  const ann = player('ann', { x: car.x, y: car.y, z: car.z });
  const far = { x: car.x + 60, z: car.z + 40 };
  let worst = Infinity;
  for (let i = 0; i < 40; i++) {
    stateOf(send, at, 'ann', ann, { x: far.x, y: relief(far.x, far.z) - 4, z: far.z });
    worst = Math.min(worst, ann.state.y - relief(ann.state.x, ann.state.z));
  }
  assert.ok(worst >= -UNDER_GROUND, `never more than ${UNDER_GROUND} m under the ground on the way (${worst.toFixed(2)})`);
});

test('a car driven under the ground comes up with its driver and passenger', () => {
  const { player, send, at, car, game } = setup();
  const ann = player('ann');
  const ben = player('ben', { x: car.x - 1.5, y: car.y, z: car.z });
  send('ann', ann, { t: 'car', op: 'in', id: 'tesla' });
  at(400);
  send('ben', ben, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(game.carOf('ben'), car);
  stateOf(send, at, 'ann', ann, { y: car.y - 8 });
  assert.ok(car.y >= relief(car.x, car.z) - UNDER_GROUND, `the car at ${car.y.toFixed(2)}`);
  assert.equal(ben.state.y, car.y, 'the passenger with it');
});

test('in a drop, flying or inside a home: left alone', () => {
  const { player, send, at, game } = setup();
  const home = HOMES[0].bands[0];
  // Inside the first home's ground floor band, low in it: the homes' own rules, not this one.
  const [hx, hz] = home.ring.reduce(([a, b], [x, z]) => [a + x / home.ring.length, b + z / home.ring.length], [0, 0]);
  const ann = player('ann', { x: hx, y: home.y0 + 0.1, z: hz });
  game.gate.mayBeIn = () => true; // she may be in
  stateOf(send, at, 'ann', ann, { y: home.y0 + 0.1 });
  if (home.y0 + 0.1 < relief(hx, hz) - UNDER_GROUND) assert.ok(Math.abs(ann.state.y - (home.y0 + 0.1)) < 1e-9, 'not lifted in a home');
  const ben = player('ben', { x: hx + 40, y: relief(hx + 40, hz), z: hz });
  game.rules.flying = true;
  for (let i = 0; i < 4; i++) stateOf(send, at, 'ben', ben, { y: relief(hx + 40, hz) - 4, flying: true }); // down at its budget
  assert.ok(ben.state.y < relief(ben.state.x, ben.state.z) - UNDER_GROUND, 'flying: as the page says');
});

test('no pond or ditch floor is as deep as UNDER_GROUND under the relief', () => {
  // The floors as the pages walk them (world/collision.ts baseAt): a pond's or ditch's banks as drawn (world/bankShape.ts),
  // else a dry dip's flat bottom.
  let deepest = 0;
  for (const file of ['house_shell.json', 'village.json']) {
    for (const d of data(file).dips ?? []) {
      const bank = d.water && d.name ? bankOf(d, HOUSE.ground, TERRAIN.height) : null;
      if (!bank) {
        const bottom = HOUSE.ground + (d.low ?? 0) - d.depth;
        for (const [x, z] of d.bottom) deepest = Math.max(deepest, relief(x, z) - bottom);
        continue;
      }
      const xs = d.rim.map((v) => v[0]), zs = d.rim.map((v) => v[1]);
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
        for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.5) {
          const p = bankAt(bank, x, z);
          if (p) deepest = Math.max(deepest, relief(x, z) - p.y);
        }
      }
    }
  }
  assert.ok(deepest > 0.3 && deepest < UNDER_GROUND - 0.5, `the deepest ${deepest.toFixed(2)} m`);
});
