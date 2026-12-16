import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Game } from './game.mjs';
import { mayBe, poseAt, scheduled, STREET, STREET_KINDS, streetOf, streetSpec } from '../shared/streetCars.mjs';

// The village's everyday cars as cars you can take (server/streetCars.mjs): the parked ones, the traffic's with its driver
// pulled out, and what a changed page can't do with them.

const realNow = Date.now;
test.after(() => (Date.now = realNow));

function setup() {
  let clock = 1_950_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {}, clearCars: async () => {}, deleteCar: async () => assert.fail('never in the database') }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const all = [];
  game.broadcast = (m) => all.push(structuredClone(m));
  game.broadcastHome = (m) => all.push(structuredClone(m));
  const told = [];
  game.send = (ws, m) => told.push(structuredClone(m));
  game.stampState = () => {};
  const street = game.streetCars;
  const player = (name, at) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    game.players.set(name, p);
    return p;
  };
  const send = (name, m) => {
    const p = game.players.get(name);
    Object.assign(p, { window: clock, msgs: 0, states: 0, others: 0, nextCar: 0 });
    game.handle(name, p, JSON.stringify(m));
  };
  const ground = (x, z) => street.env.ground(x, z);
  /** A parked car in the open (no home's gate there), and a spot beside its driver's door. */
  const n = street.parked.findIndex((c) => !game.homeOf('car', { ...c, y: ground(c.x, c.z) }) && game.gate.mayStand({ key: 'x', role: 'player' }, c.x, ground(c.x, c.z), c.z));
  const c = street.parked[n];
  const beside = (o, d = 1.6) => ({ x: o.x - Math.cos(o.yaw) * d, z: o.z + Math.sin(o.yaw) * d, y: ground(o.x, o.z) });
  /** A car of the traffic now, slow, and the ask to pull its driver out. */
  const ask = (more = {}) => {
    const k = street.traffic.findIndex((t) => scheduled(t.route, t.phase, clock / 1000));
    const t = street.traffic[k];
    const at = scheduled(t.route, t.phase, clock / 1000);
    const s = Math.max(5, at.s - 10); // held up a little
    return { m: { t: 'car', op: 'jack', id: `st${k}`, leg: at.leg, s, v: 3, ...more }, pose: poseAt(t.route.legs[at.leg], s) };
  };
  return { game, street, all, told, player, send, n, c, beside, ask, at: (ms) => (clock += ms), now: () => clock };
}

test('the sizes are the models\' own', () => {
  const glb = readFileSync(new URL('../public/models/traffic.glb', import.meta.url));
  const nodes = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')).nodes;
  for (const [name, k] of Object.entries(STREET_KINDS)) {
    const x = nodes.find((q) => q.name === name).extras;
    for (const d of ['length', 'width', 'height']) assert.ok(Math.abs(x[d] - k[d]) < 0.02, `${name} ${d}: ${x[d]}`);
  }
});

test('ids and kinds: only the village\'s own', () => {
  assert.deepEqual(streetOf('sp12'), { what: 'parked', n: 12 });
  assert.deepEqual(streetOf('st0'), { what: 'traffic', n: 0 });
  for (const bad of ['sp', 'sp-1', 'sp01', 'sx1', 'sp1e3', 'sp99999', '__proto__', 3, null, undefined]) assert.equal(streetOf(bad), null);
  assert.equal(streetSpec('van-eceeef').length, STREET_KINDS.van.length);
  for (const bad of ['van', 'van-xyz', 'tank-eceeef', 'constructor-eceeef', null]) assert.equal(streetSpec(bad), null);
});

test('a parked car: get in, drive, leave it, and it goes back', () => {
  const { game, street, all, player, send, n, c, beside, at, now } = setup();
  const id = `sp${n}`;
  const ann = player('ann', beside(c));
  assert.ok(game.parkedNow().some((p) => p.n === n));
  send('ann', { t: 'car', op: 'in', id });
  const car = game.cars[id];
  assert.equal(car.driver, 'ann');
  assert.ok(Math.hypot(car.x - c.x, car.z - c.z) < 0.01, 'where the village has it');
  assert.ok(!game.parkedNow().some((p) => p.n === n), 'its parking place is free now');
  const list = all.findIndex((m) => m.t === 'teslas');
  assert.ok(list >= 0 && list < all.findIndex((m) => m.t === 'car'), 'the car first, then who drives it');
  // Someone beside: a passenger, as in any car.
  player('bob', beside(c, -1.6));
  send('bob', { t: 'car', op: 'in', id });
  assert.equal(car.passenger, 'bob');
  send('bob', { t: 'car', op: 'out' });
  send('ann', { t: 'car', op: 'out' });
  assert.equal(car.driver, null);
  // Left elsewhere with somebody near: it stays; nobody near for a while: back.
  Object.assign(car, { x: c.x + 30 });
  street.tick(now());
  at(STREET.idle + 1000);
  street.tick(now());
  assert.ok(game.cars[id], 'somebody is near');
  for (const p of game.players.values()) p.state.x += 500;
  street.tick(now());
  assert.ok(!game.cars[id]);
  assert.ok(game.parkedNow().some((p) => p.n === n));
  assert.equal(ann.alive, true);
});

test('its own place taken: it waits', () => {
  const { game, street, player, send, n, c, beside, at, now } = setup();
  player('ann', beside(c));
  send('ann', { t: 'car', op: 'in', id: `sp${n}` });
  send('ann', { t: 'car', op: 'out' });
  const car = game.cars[`sp${n}`];
  car.x += 200;
  Object.assign(game.cars.tesla, { x: c.x, z: c.z, yaw: c.yaw });
  game.players.get('ann').state.x += 900;
  street.tick(now());
  at(STREET.late + 1000);
  street.tick(now());
  assert.ok(game.cars[car.id], 'a Tesla stands there');
  game.cars.tesla.x += 60;
  street.tick(now());
  assert.ok(!game.cars[car.id]);
});

test('too far, down, flying, in a car, just hit, a made-up car: refused, and nothing is made', () => {
  const { game, player, send, n, c, beside, now } = setup();
  const id = `sp${n}`;
  const p = player('ann', beside(c, 12));
  const none = (why) => assert.ok(!game.cars[id], why);
  send('ann', { t: 'car', op: 'in', id });
  none('far');
  Object.assign(p.state, beside(c));
  p.alive = false;
  send('ann', { t: 'car', op: 'in', id });
  none('down');
  p.alive = true;
  p.state.flying = true;
  send('ann', { t: 'car', op: 'in', id });
  none('flying');
  p.state.flying = false;
  p.state.y += 4;
  send('ann', { t: 'car', op: 'in', id });
  none('over it');
  p.state.y -= 4;
  p.hurtAt = now();
  send('ann', { t: 'car', op: 'in', id });
  none('just hit');
  p.hurtAt = -Infinity;
  for (const bad of ['sp9999', 'st0', 'sp', '__proto__', 'constructor', 7, null, { a: 1 }]) send('ann', { t: 'car', op: 'in', id: bad });
  send('ann', { t: 'car', op: 'jack', id });
  assert.equal(Object.values(game.cars).filter((x) => x.street).length, 0);
  // A forged height is not taken: the car stands on the ground.
  send('ann', { t: 'car', op: 'in', id, y: 60, x: 0, z: 0 });
  assert.ok(Math.abs(game.cars[id].y - p.state.y) < 0.01 && Math.abs(game.cars[id].x - c.x) < 0.01);
});

test('no more than the most at once; the longest left alone makes room', () => {
  const { game, street, player, send, beside, told, at, now } = setup();
  const p = player('ann', { x: 0, y: 0, z: 0 });
  const take = (i) => {
    const c = street.parked[i];
    Object.assign(p.state, beside(c));
    send('ann', { t: 'car', op: 'in', id: `sp${i}` });
    const got = !!game.cars[`sp${i}`];
    if (got) game.cars[`sp${i}`].driver = null;
    return got;
  };
  let i = 0;
  const mine = [];
  while (mine.length < STREET.max) {
    if (take(i)) mine.push(i);
    i++;
  }
  for (const k of mine) Object.assign(game.cars[`sp${k}`], { driver: `x${k}` }); // all in use
  while (i < street.parked.length && told.every((m) => m.code !== 'streetFull')) take(i++);
  assert.ok(told.some((m) => m.code === 'streetFull'));
  assert.equal(street.out().length, STREET.max);
  for (const k of mine) game.cars[`sp${k}`].driver = null;
  street.tick(now());
  at(1000);
  while (i < street.parked.length && !take(i)) i++;
  assert.equal(street.out().length, STREET.max);
});

test('the traffic: its driver out, you in, and it stands still until that is done', () => {
  const { game, all, player, send, ask, beside, at } = setup();
  const { m, pose } = ask();
  const ann = player('ann', beside(pose, 2));
  send('ann', m);
  const car = game.cars[m.id];
  assert.equal(car?.driver, 'ann');
  assert.ok(Math.hypot(car.x - pose.x, car.z - pose.z) < 2, 'it rolls to a stop');
  const order = all.map((x) => x.t).filter((t) => ['jack', 'teslas', 'car'].includes(t));
  assert.deepEqual(order.slice(0, 3), ['jack', 'teslas', 'car']);
  // A page that skips the scene: the car doesn't move yet.
  Object.assign(ann.state, { x: car.x, y: car.y, z: car.z });
  const was = { x: car.x, z: car.z };
  at(500);
  send('ann', { t: 'state', x: car.x + 5, y: car.y, z: car.z, yaw: 0, pitch: 0, armed: true, w: 'pistol' });
  assert.deepEqual({ x: car.x, z: car.z }, was);
  at(4000);
  send('ann', { t: 'state', x: car.x + 5, y: car.y, z: car.z, yaw: 0, pitch: 0, armed: true, w: 'pistol' });
  assert.ok(Math.hypot(car.x - was.x, car.z - was.z) > 4);
  assert.ok(game.police.heat.get('k-ann')?.h.pts > 0, 'the police hear of it');
});

test('a forged stop: off its timetable, too fast, far away, twice, in a match: nothing', () => {
  const { game, player, send, ask, beside, now, street } = setup();
  const { m, pose } = ask();
  const ann = player('ann', beside(pose, 2));
  const no = (change, why) => {
    send('ann', { ...m, ...change });
    assert.ok(!game.cars[m.id], why);
  };
  const t = street.traffic[streetOf(m.id).n];
  no({ v: 30 }, 'fast');
  no({ v: -1 }, 'backwards');
  no({ v: null }, 'no speed');
  no({ s: NaN }, 'no place');
  no({ s: '5' }, 'a word');
  no({ leg: 99 }, 'no such leg');
  no({ leg: '0' }, 'a word');
  no({ op: 'in' }, 'a moving car is not just got into');
  const l = t.route.legs[m.leg];
  if (!l.loop) assert.equal(mayBe(t.route, t.phase, now() / 1000, m.leg, Math.min(l.length, m.s + 200)), false, 'ahead of its timetable');
  ann.state.x += 40;
  no({}, 'far');
  ann.state.x -= 40;
  game.room = { id: 'r', arena: { id: 'x' } };
  no({}, 'in a room');
  game.room = null;
  send('ann', m);
  assert.equal(game.cars[m.id].driver, 'ann');
  player('bob', beside(pose, -2));
  send('bob', m);
  assert.equal(game.cars[m.id].driver, 'ann', 'a player is never pulled out');
  assert.equal(game.cars[m.id].passenger, null);
});

test('spawned Teslas, rooms and /remove leave them be', async () => {
  const { game, player, send, n, c, beside } = setup();
  const id = `sp${n}`;
  player('ann', beside(c)).role = 'admin';
  send('ann', { t: 'car', op: 'in', id });
  send('ann', { t: 'car', op: 'out' });
  await game.placeCar('ann', game.players.get('ann'), { op: 'del', id }, Date.now());
  assert.ok(game.cars[id], 'not one to take away');
  const room = { cars: {}, furniture: new Map(), room: { max: 4 } };
  Game.prototype.copyWorldFrom.call(room, game);
  assert.ok(!room.cars[id]);
  game.players.clear();
  game.streetCars.tick(Date.now());
  assert.ok(!game.cars[id], 'nobody left: the village as it was');
});
