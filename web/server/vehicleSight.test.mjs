import assert from 'node:assert/strict';
import test from 'node:test';
import { Game, SIGHT_PRISMS } from './game.mjs';
import { HitCheck, makeSight, note } from './hitCheck.mjs';
import { metrics } from './metrics.mjs';
import { aimFor } from './testAim.mjs';
import { VEHICLE } from './vehicleDamage.mjs';
import { noShoot } from '../shared/zones.mjs';

// A shot at a car or a helicopter, weighed against the walls (server/hitCheck.mjs vehicle, server/vehicleDamage.mjs):
// refused through a house, never refused when some part of it could be seen.

const box = (x0, z0, x1, z1, y1 = 3) => ({ m: 'brick', y0: 0, y1, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
const check = (walls) => new HitCheck({ sight: makeSight(walls, () => 0), maxRange: 120 });
const who = (x, z, trail = []) => {
  const p = { state: { x, y: 0, z, yaw: 0, pitch: 0 }, rttAvg: 60 };
  for (const [t, tx, tz] of trail) note({ get state() { return { x: tx, y: 0, z: tz, yaw: 0, pitch: 0 }; }, get trail() { return p.trail; }, set trail(v) { p.trail = v; } }, t);
  return p;
};
const CAR = [[0, 1, 0], [-0.9, 1, 0], [0.9, 1, 0], [0, 1, -2.2], [0, 1, 2.2]];

test('a wall between hides a car; its nose past the corner is enough', () => {
  const h = check([box(-20, 5, 20, 5.3)]);
  assert.equal(h.vehicle(who(0, 15), CAR, null, 'rifle', 1000), false);
  assert.equal(h.vehicle(who(0, 3), CAR, null, 'rifle', 1000), true, 'on its own side of the wall');
  assert.equal(check([box(-20, 5, 0.5, 5.3)]).vehicle(who(0.4, 15), CAR, null, 'rifle', 1000), true, 'one side of it past the wall\'s end');
  assert.equal(check([box(-20, 5, 20, 5.3, 0.6)]).vehicle(who(0, 15), CAR, null, 'rifle', 1000), true, 'over a low wall');
});

test('just come round the corner, or just gone behind it: believed; far behind it: not', () => {
  const h = check([box(-20, 5, 2, 5.3)]);
  assert.equal(h.vehicle(who(4.1, 15), CAR, null, 'rifle', 1000), false, 'standing just behind the corner');
  assert.equal(h.vehicle(who(4.1, 15, [[900, 3.6, 15], [950, 3.85, 15], [1000, 4.1, 15]]), CAR, null, 'rifle', 1000), true, 'running out from behind it');
  assert.equal(h.vehicle(who(-8, 15, [[900, -8.4, 15], [1000, -8, 15]]), CAR, null, 'rifle', 1000), false);
  assert.equal(h.vehicle(who(-8, 15, [[700, 9, 15], [1000, -8, 15]]), CAR, null, 'rifle', 1000), true, 'seen from where they stood 0.3 s ago');
});

test('a car that drove behind a house a moment ago is still met; one long gone is not', () => {
  const h = check([box(-20, 5, 2, 5.3)]);
  const at = (x) => CAR.map(([a, y, z]) => [a + x, y, z]);
  const shooter = who(6, 15);
  assert.equal(h.vehicle(shooter, at(-12), null, 'rifle', 1000), false, 'it stands there');
  assert.equal(h.vehicle(shooter, at(-12), who(-12, 0, [[800, 4, 0], [900, -4, 0], [1000, -12, 0]]), 'rifle', 1000), true, 'driven there just now');
  assert.equal(h.vehicle(shooter, at(-12), who(-12, 0, [[100, 4, 0], [900, -12, 0], [1000, -12, 0]]), 'rifle', 1000), false, 'driven there a second ago');
});

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  game.send = () => {};
  game.stampState = () => {};
  game.modes.state = { kind: 'teams', phase: 'playing', until: clock + 600_000, teams: Object.create(null), score: { house: 0, bungalow: 0 }, switched: Object.create(null), goal: 25 };
  const player = (name, at, team) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
      weapons: new Set(['rifle']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    game.players.set(name, p);
    game.modes.state.teams[name] = team;
    return p;
  };
  const shoot = (name, p, m) => {
    clock += 150;
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    aimFor(game, p, m);
    game.handle(name, p, JSON.stringify(m));
  };
  return { game, player, shoot };
}

test('in the game: the same shot counts in the open and is refused behind a wall, and is counted for the operator', () => {
  const s = setup();
  const car = s.game.cars.tesla;
  const p = s.player('ann', { x: car.x, y: car.y, z: car.z + 15 }, 'bungalow');
  const hp = () => s.game.vehicleDamage.recs.get('car:tesla')?.hp ?? null;
  const shot = { t: 'vhit', kind: 'car', id: 'tesla', w: 'rifle', n: 1 };
  const before = { ...metrics.hits.vehicle };
  s.game.hitCheck.sight = makeSight([{ ...box(car.x - 30, car.z + 8, car.x + 30, car.z + 8.3), y0: car.y - 1, y1: car.y + 5 }], () => 0);
  for (let i = 0; i < 5; i++) s.shoot('ann', p, shot);
  assert.equal(hp(), null, 'whole');
  assert.equal(metrics.hits.vehicle.wall - before.wall, 5);
  s.game.hitCheck.sight = makeSight([], () => 0);
  s.shoot('ann', p, shot);
  assert.ok(hp() > 0 && hp() < VEHICLE.health.car, 'hit in the open');
  assert.equal(metrics.hits.vehicle.ok - before.ok, 1);
});

test('forged shots through a wall wait for the gun too: a flood is one sum a shot', () => {
  const s = setup();
  const car = s.game.cars.tesla;
  const p = s.player('ann', { x: car.x, y: car.y, z: car.z + 15 }, 'bungalow');
  let asked = 0;
  s.game.hitCheck.vehicle = () => (asked++, false);
  aimFor(s.game, p, { t: 'vhit', kind: 'car', id: 'tesla', w: 'rifle', n: 1 });
  for (let i = 0; i < 200; i++) s.game.vehicleDamage.hit('ann', p, { t: 'vhit', kind: 'car', id: 'tesla', w: 'rifle', n: 1 }, Date.now());
  assert.ok(asked <= 5, String(asked));
});

test('on the real map: a car in plain sight is never refused, whichever way you stand to it', () => {
  const s = setup();
  const real = s.game.hitCheck.sight;
  assert.ok(real.walls > 1000 && SIGHT_PRISMS.length > 1000);
  let fair = 0;
  for (const car of Object.values(s.game.cars)) {
    if (noShoot(car.x, car.z)) continue;
    const points = s.game.vehicleDamage.points('car', car);
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const d = 6 + (i % 9) * 6;
      const p = { state: { x: car.x + Math.cos(a) * d, y: car.y, z: car.z + Math.sin(a) * d, yaw: 0, pitch: 0 } };
      if (!real.clear(p.state.x, p.state.y + 1.6, p.state.z, car.x, car.y + 0.8, car.z)) continue;
      fair++;
      assert.ok(s.game.hitCheck.vehicle(p, points, null, 'rifle', 1000), `${car.id} from ${i}`);
    }
  }
  assert.ok(fair > 50, String(fair));
});
