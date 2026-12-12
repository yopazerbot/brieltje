import assert from 'node:assert/strict';
import test from 'node:test';
import { BAIL } from './carBail.mjs';
import { STAGE } from './vehicleDamage.mjs';
import { Game } from './game.mjs';
import { homeAt } from '../shared/homes.mjs';

// Jumping out of a car (server/carBail.mjs): never refused, under fire, burning or in a fight's ten seconds (that clock
// only stops getting in); at the server's own speed a tumble that hurts a little and never kills; the driver's car rolls
// on, slows and stops, and stops at once before someone on foot or when someone takes the wheel.

function setup() {
  let clock = 1_950_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const sent = new Map();
  game.broadcast = () => {};
  game.send = (ws, m) => sent.get(ws.name)?.push(structuredClone(m));
  game.stampState = () => {};
  const car = game.cars.tesla;
  const env = game.bikeHits.env;
  // An open stretch of 90 m along +x for the car (no wall the server knows, no home, inside the edge).
  const spec = game.carBail.env.carSpec(car);
  const open = (x, z) => {
    for (let d = 0; d <= 90; d += 1) {
      const y = env.ground(x + d, z);
      if (!env.map.inside(x + d, z) || homeAt(x + d, z, y + 0.5) || !env.solids.boxFree(x + d, z, Math.PI / 2, spec.length / 2 + 0.5, spec.width / 2 + 0.5, y + 0.3, y + 3)) return false;
      if (Math.abs(y - env.ground(x, z)) > 0.3) return false;
    }
    return true;
  };
  let road = null;
  for (let x = env.area.x0 + 20; x < env.area.x1 - 100 && !road; x += 20) for (let z = env.area.z0 + 20; z < env.area.z1 - 20 && !road; z += 20) if (open(x, z)) road = { x, z };
  assert.ok(road, 'an open stretch somewhere');
  const player = (name, at) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
      weapons: new Set(['pistol', 'rifle', 'bazooka']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    sent.set(name, []);
    game.players.set(name, p);
    return p;
  };
  const send = (name, p, m) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    p.nextCar = 0;
    game.handle(name, p, JSON.stringify(m));
  };
  const at = (ms) => (clock += ms);
  /** dan at the wheel (pam beside him) of the Tesla on the open stretch, facing +x. */
  const crew = () => {
    Object.assign(car, { x: road.x, z: road.z, y: env.ground(road.x, road.z), yaw: Math.PI / 2 });
    const dan = player('dan', { x: car.x, y: car.y, z: car.z - 1.5 });
    const pam = player('pam', { x: car.x, y: car.y, z: car.z + 1.5 });
    send('dan', dan, { t: 'car', op: 'in', id: 'tesla' });
    send('pam', pam, { t: 'car', op: 'in', id: 'tesla' });
    assert.deepEqual([car.driver, car.passenger], ['dan', 'pam']);
    Object.assign(dan.state, { x: car.x, y: car.y, z: car.z, yaw: car.yaw });
    return [dan, pam];
  };
  /** `name` (`dan`) drives along +x at `v` m/s for `ms`, one state every 50 ms (as a page does). */
  const drive = (dan, v, ms, name = 'dan') => {
    for (let t = 0; t < ms; t += 50) {
      clock += 50;
      const x = dan.state.x + v * 0.05;
      send(name, dan, { t: 'state', x, y: env.ground(x, dan.state.z), z: dan.state.z, yaw: Math.PI / 2, pitch: 0, armed: true, w: 'rifle', s: 1 });
    }
  };
  const ticks = (ms, step = 50) => {
    for (let t = 0; t < ms; t += step) {
      clock += step;
      game.carBail.tick(clock);
      game.vehicleDamage.tick(clock);
    }
  };
  return { game, sent, car, env, spec, player, send, at, crew, drive, ticks, now: () => clock };
}

test('getting out is never refused: under fire, burning, in a fight\'s ten seconds; getting in is', () => {
  const s = setup();
  const [dan, pam] = s.crew();
  const ann = s.player('ann', { x: s.car.x - 15, y: s.car.y, z: s.car.z, yaw: -Math.PI / 2 });
  ann.state.yaw = -Math.PI / 2; // looking along +x at the car's back
  while ((s.game.vehicleDamage.recs.get('car:tesla')?.st ?? 0) !== STAGE.fire) {
    s.at(110);
    s.send('ann', ann, { t: 'vhit', kind: 'car', id: 'tesla', w: 'rifle', n: 1 });
    s.game.vehicleDamage.tick(s.now());
  }
  s.send('pam', pam, { t: 'car', op: 'out' });
  s.send('dan', dan, { t: 'car', op: 'out' });
  assert.deepEqual([s.car.driver, s.car.passenger], [null, null], 'both out of a burning car under fire');
  assert.deepEqual([dan.hp, pam.hp], [100, 100], 'standing still: no tumble');
  s.at(500);
  s.send('dan', dan, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(s.car.driver, null, 'back in at once: refused (the fight\'s clock), and a burning car is no way out');
});

test('out at speed: a tumble by the server\'s own speed, never a kill; the car rolls on, slows and stops', () => {
  const s = setup();
  const [dan, pam] = s.crew();
  s.drive(dan, 16, 1500);
  const x0 = s.car.x;
  s.send('dan', dan, { t: 'car', op: 'out', v: 0, hp: 100 }); // a page's numbers count for nothing
  assert.equal(s.car.driver, null);
  const want = Math.min(BAIL.most, Math.round((16 - BAIL.from) * BAIL.per));
  assert.ok(Math.abs(100 - dan.hp - want) <= 2, `tumbled: ${100 - dan.hp} hp (about ${want})`);
  assert.ok(s.sent.get('dan').some((m) => m.t === 'hurt' && m.hp === dan.hp), 'told');
  assert.equal(dan.hurtAt, undefined, 'no fight\'s clock from a tumble');
  s.ticks(1000);
  assert.ok(s.car.x - x0 > 8, `rolling on with pam inside: ${(s.car.x - x0).toFixed(1)} m in 1 s`);
  assert.ok(Math.abs(pam.state.x - s.car.x) < 0.01 || s.car.passenger === 'pam');
  s.ticks(BAIL.ms);
  const rolled = s.car.x - x0;
  const most = (16 * 16) / (2 * BAIL.decel);
  assert.ok(rolled > most * 0.8 && rolled < most + 1, `slowed to a stop after ${rolled.toFixed(1)} m (${most.toFixed(1)} m at ${BAIL.decel} m/s²)`);
  const x1 = s.car.x;
  s.ticks(1000);
  assert.equal(s.car.x, x1, 'and stands');
});

test('a tumble never kills; the rolling car stops before someone on foot and when someone takes the wheel', () => {
  const s = setup();
  const [dan, pam] = s.crew();
  dan.hp = 3;
  s.drive(dan, 20, 1500);
  const walker = s.player('wal', { x: s.car.x + 12, y: s.car.y, z: s.car.z });
  s.send('dan', dan, { t: 'car', op: 'out' });
  assert.equal(dan.hp, 1, 'hurt, not killed');
  assert.equal(dan.alive, true);
  s.ticks(3000);
  assert.ok(walker.state.x - s.car.x > 2, `stopped short of the walker (${(walker.state.x - s.car.x).toFixed(1)} m)`);
  assert.equal(walker.hp, 100);
  // Again with zoe at the wheel, and pam (still riding along) takes it while it rolls: a driver stops the roll.
  walker.state.x += 200;
  const zoe = s.player('zoe', { x: s.car.x, y: s.car.y, z: s.car.z - 1.5 });
  s.send('zoe', zoe, { t: 'car', op: 'in', id: 'tesla' });
  assert.deepEqual([s.car.driver, s.car.passenger], ['zoe', 'pam']);
  Object.assign(zoe.state, { x: s.car.x, y: s.car.y, z: s.car.z, yaw: Math.PI / 2 });
  s.drive(zoe, 16, 1000, 'zoe');
  s.send('zoe', zoe, { t: 'car', op: 'out' });
  s.ticks(200);
  assert.ok(s.game.carBail.rolls.has('tesla'), 'rolling');
  s.game.cars.tesla.driver = 'pam'; // as the seat swap would (no message moves a passenger to the wheel today)
  s.game.cars.tesla.passenger = null;
  const x0 = s.car.x;
  s.ticks(1000);
  assert.equal(s.car.x, x0, 'someone at the wheel: no more rolling');
  assert.equal(s.game.carBail.rolls.has('tesla'), false);
});

test('out at a standstill: no tumble, no roll', () => {
  const s = setup();
  const [dan] = s.crew();
  s.drive(dan, 0, 600);
  const x0 = s.car.x;
  s.send('dan', dan, { t: 'car', op: 'out' });
  s.ticks(1000);
  assert.equal(dan.hp, 100);
  assert.equal(s.car.x, x0);
});

test('out of a helicopter under fire: a jump in the air gives a parachute, low down a plain out (a fall); never refused', () => {
  const s = setup();
  const h = [...s.game.helis.machines.values()][0];
  const pia = s.player('pia', { x: h.x, y: h.y, z: h.z });
  const bo = s.player('bo', { x: h.x, y: h.y, z: h.z });
  h.seats[0] = 'pia';
  h.seats[1] = 'bo';
  const floor = s.game.helis.floor(h.x + 20, h.z);
  Object.assign(h, { x: h.x + 20, y: floor + 40, g: 0, n: 1 });
  for (const p of [pia, bo]) Object.assign(p.state, { x: h.x, y: h.y, z: h.z });
  const ann = s.player('ann', { x: h.x, y: floor, z: h.z + 30 });
  const mid = s.game.vehicleDamage.middle('heli', h);
  ann.state.pitch = Math.atan2(mid.y - (floor + 1.6), Math.hypot(mid.x - ann.state.x, mid.z - ann.state.z));
  for (let i = 0; i < 5; i++) {
    s.at(110);
    s.send('ann', ann, { t: 'vhit', kind: 'heli', id: h.id, w: 'rifle', n: 1 });
  }
  assert.ok(s.game.vehicleDamage.recs.get(`heli:${h.id}`)?.hp < 700, 'under fire');
  assert.ok(s.now() - pia.hurtAt < 1000, 'in the fight');
  s.at(400);
  s.send('bo', bo, { t: 'heli', op: 'jump' });
  assert.equal(h.seats[1], null, 'bo jumped');
  assert.ok(bo.drop, 'with a parachute');
  Object.assign(h, { y: floor + 2 });
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'out' });
  assert.equal(h.seats[0], null, 'pia out low down: a plain out, she falls');
  assert.ok(!pia.drop);
});

test('the car rolls on along the relief: up or down a slope it keeps to the ground, a steep bank stops it', () => {
  const s = setup();
  const { env, spec, car } = s;
  // A stretch of 40 m along +x with no wall, no home, inside the edge, that drops or climbs at least 1 m on the way.
  const clear = (x, z) => {
    for (let d = 0; d <= 40; d += 0.5) {
      const y = env.ground(x + d, z);
      if (!env.map.inside(x + d, z) || homeAt(x + d, z, y + 0.5) || !env.solids.boxFree(x + d, z, Math.PI / 2, spec.length / 2 + 0.5, spec.width / 2 + 0.5, y + 0.3, y + 3)) return false;
      if (Math.abs(env.ground(x + d + 0.25, z) - y) > BAIL.climb / 2) return false;
    }
    return Math.abs(env.ground(x + 40, z) - env.ground(x, z)) >= 1;
  };
  let slope = null;
  for (let x = env.area.x0 + 20; x < env.area.x1 - 60 && !slope; x += 10) for (let z = env.area.z0 + 20; z < env.area.z1 - 20 && !slope; z += 10) if (clear(x, z)) slope = { x, z };
  assert.ok(slope, 'a sloped stretch somewhere');
  Object.assign(car, { x: slope.x, z: slope.z, y: env.ground(slope.x, slope.z), yaw: Math.PI / 2 });
  const dan = s.player('dan', { x: car.x, y: car.y, z: car.z - 1.5 });
  s.send('dan', dan, { t: 'car', op: 'in', id: 'tesla' });
  Object.assign(dan.state, { x: car.x, y: car.y, z: car.z, yaw: car.yaw });
  s.drive(dan, 12, 1500);
  const y0 = car.y, gap = car.y - env.ground(car.x, car.z);
  s.send('dan', dan, { t: 'car', op: 'out' });
  s.ticks(BAIL.ms + 500);
  assert.ok(Math.abs(car.y - y0) > 0.3, `its height followed the slope: ${y0.toFixed(2)} -> ${car.y.toFixed(2)} m`);
  assert.ok(Math.abs(car.y - env.ground(car.x, car.z) - gap) < 0.01, 'on the ground where it stopped');
  // A bank steeper than BAIL.climb in one step stops it.
  const benv = s.game.carBail.env;
  const real = benv.ground;
  const eve = s.player('eve', { x: car.x - 1, y: car.y, z: car.z - 3 });
  s.send('eve', eve, { t: 'car', op: 'in', id: 'tesla' });
  Object.assign(eve.state, { x: car.x, y: car.y, z: car.z, yaw: car.yaw });
  s.drive(eve, 12, 1000, 'eve');
  const bank = car.x + 3;
  benv.ground = (x, z) => real(x, z) + (x > bank ? 2 : 0);
  try {
    s.send('eve', eve, { t: 'car', op: 'out' });
    s.ticks(3000);
    assert.ok(car.x <= bank + 0.01, `stopped at the bank: ${car.x.toFixed(2)} (bank at ${bank.toFixed(2)})`);
    assert.ok(car.x > bank - 1, `it rolled up to it: ${car.x.toFixed(2)}`);
  } finally {
    benv.ground = real;
  }
});
