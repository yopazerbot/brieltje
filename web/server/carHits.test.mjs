import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Game } from './game.mjs';
import { STAGE, VEHICLE } from './vehicleDamage.mjs';
import { aimFor, openSight } from './testAim.mjs';
import { BURST_MS, RATE } from './hitCheck.mjs';

// A car is no hiding place in free play (server/carHits.mjs): a car with someone in it the attacker could hit takes the
// shots and blasts, its riders never; it smokes, burns and explodes, those in it killed, the kill the last attacker's;
// its blast hurts players round it. Never a parked car, a car of someone in Explore or under protection, never during a
// party game, the host's freeze, Zombies, on the school grounds or in a helicopter. A bike's rider is hit as on foot.

const WEAPONS = JSON.parse(readFileSync(new URL('../shared/weapons.json', import.meta.url), 'utf8'));
const CAR_HP = VEHICLE.health.car;

function setup() {
  let clock = 1_900_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  openSight(game); // players placed at will on the house's blocks (the walls' own checks: hitCheck.test.mjs)
  const told = [];
  const sent = new Map();
  game.broadcast = (m, except) => told.push(structuredClone({ ...m, except }));
  game.send = (ws, m) => sent.get(ws.name)?.push(structuredClone(m));
  game.stampState = () => {};
  const car = game.cars.tesla;
  const player = (name, at) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: (d) => told.push({ ...JSON.parse(d), to: name }) }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: at.yaw ?? 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
      weapons: new Set(['pistol', 'rifle', 'shotgun', 'sniper', 'bazooka']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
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
    aimFor(game, p, m); // an honest page looks at whom it shoots (server/hitCheck.mjs)
    game.handle(name, p, JSON.stringify(m));
  };
  const at = (ms) => (clock += ms);
  /** A shooter 15 m behind the Tesla's back, looking along -z at it. */
  const shooter = (name) => player(name, { x: car.x, y: car.y, z: car.z + 15 });
  const vhit = (name, p, m = {}) => send(name, p, { t: 'vhit', kind: 'car', id: 'tesla', w: 'rifle', n: 1, ...m });
  const volley = (name, p, k) => {
    for (let i = 0; i < k; i++) {
      at(110);
      vhit(name, p);
      game.vehicleDamage.tick(clock);
    }
  };
  const hp = (kind = 'car', id = 'tesla') => game.vehicleDamage.recs.get(`${kind}:${id}`)?.hp ?? VEHICLE.health[kind];
  const stage = () => game.vehicleDamage.recs.get('car:tesla')?.st ?? STAGE.whole;
  const ticks = (ms, step = 250) => {
    for (let t = 0; t < ms; t += step) {
      at(step);
      game.vehicleDamage.tick(clock);
    }
  };
  /** Two in the Tesla: dan drives, pam rides along. */
  const crew = () => {
    const dan = player('dan', { x: car.x - 1.5, y: car.y, z: car.z });
    const pam = player('pam', { x: car.x + 1.5, y: car.y, z: car.z });
    send('dan', dan, { t: 'car', op: 'in', id: 'tesla' });
    send('pam', pam, { t: 'car', op: 'in', id: 'tesla' });
    assert.deepEqual([car.driver, car.passenger], ['dan', 'pam']);
    return [dan, pam];
  };
  game.vehicleDamage.tick(clock);
  return { game, told, sent, car, player, shooter, send, vhit, volley, hp, stage, ticks, at, crew, now: () => clock };
}

test('free play: the car takes the bullets, its riders never; nobody shoots from it', () => {
  const s = setup();
  assert.equal(s.game.modes.state.kind, 'free');
  const [dan, pam] = s.crew();
  const ann = s.shooter('ann');
  s.volley('ann', ann, 3);
  assert.equal(s.hp(), CAR_HP - 3 * WEAPONS.rifle.body, 'the gun\'s own damage, three times');
  for (const target of ['dan', 'pam']) {
    s.at(200);
    s.send('ann', ann, { t: 'hit', target, w: 'rifle', body: 1, head: 0 });
  }
  assert.deepEqual([dan.hp, pam.hp], [100, 100], 'no bullet through to those inside');
  s.at(500);
  s.send('dan', dan, { t: 'hit', target: 'ann', w: 'pistol', body: 1, head: 0 });
  assert.equal(ann.hp, 100, 'no shooting from the seat');
  assert.ok(s.told.some((m) => m.t === 'vdmg' && m.id === 'tesla'), 'its health is told');
});

test('broken: it explodes, everyone inside killed, the kills the last attacker\'s; its blast hurts those round it', () => {
  const s = setup();
  const [dan, pam] = s.crew();
  const near = s.player('kim', { x: s.car.x + 3.2, y: s.car.y, z: s.car.z });
  const far = s.player('lou', { x: s.car.x + 30, y: s.car.y, z: s.car.z });
  const ann = s.shooter('ann');
  const bob = s.shooter('bob');
  bob.state.x += 2;
  s.volley('ann', ann, 20);
  while (s.stage() !== STAGE.wreck) s.volley('bob', bob, 1);
  assert.deepEqual([dan.alive, pam.alive], [false, false], 'both inside are killed');
  assert.deepEqual([s.car.driver, s.car.passenger], [null, null]);
  assert.equal(bob.score.kills, 2, 'the kills are the attacker\'s whose shot broke it');
  assert.equal(ann.score.kills, 0);
  const kills = s.told.filter((m) => m.t === 'kill').map((k) => [k.killer, k.victim, k.w]);
  assert.deepEqual(kills.slice(0, 2), [['bob', 'dan', 'wreck'], ['bob', 'pam', 'wreck']], 'in the kill feed');
  assert.ok(s.told.some((m) => m.t === 'blast' && m.w === 'wreck' && m.by === 'bob'), 'the explosion is everyone\'s to see');
  assert.ok(near.hp < 100, `kim, 2 m from its side, is hurt by the blast (${near.hp})`);
  assert.equal(far.hp, 100, 'lou, 30 m off, is not');
  // A wreck: nobody drives it.
  s.send('kim', near, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(s.car.driver, null);
  // It goes and comes back whole after its time, as wrecks do (once nobody stands on its parking place).
  for (const q of s.game.players.values()) q.state.x += 60;
  s.ticks(VEHICLE.wreckMs + VEHICLE.goneMs + 2000, 1000);
  assert.equal(s.game.vehicleDamage.recs.has('car:tesla'), false, 'back whole');
});

test('the warning: burning, it gives out by itself after a while; who bailed out lives, who stayed is the attacker\'s kill', () => {
  const s = setup();
  const [dan, pam] = s.crew();
  const ann = s.shooter('ann');
  while (s.stage() !== STAGE.smoke) s.volley('ann', ann, 1);
  while (s.stage() !== STAGE.fire) s.volley('ann', ann, 1);
  const left = s.hp() / (CAR_HP * VEHICLE.burn);
  assert.ok(left > 5, `a few seconds to get out (${left.toFixed(1)} s)`);
  s.send('pam', pam, { t: 'car', op: 'out' });
  assert.equal(s.car.passenger, null, 'pam bails out');
  pam.state.x += 20; // and runs off
  s.ticks(Math.ceil(left) * 1000 + 1000);
  assert.equal(s.stage(), STAGE.wreck);
  assert.equal(dan.alive, false, 'dan stayed in');
  assert.equal(pam.alive, true);
  assert.equal(ann.score.kills, 1);
});

test('holstering in a car being shot keeps you in the fight (no Explore escape)', () => {
  const s = setup();
  const [dan] = s.crew();
  const ann = s.shooter('ann');
  s.volley('ann', ann, 1);
  s.send('dan', dan, { t: 'state', x: s.car.x, y: s.car.y, z: s.car.z, yaw: 0, pitch: 0, armed: false, w: 'rifle' });
  assert.equal(dan.state.armed, true, 'kept armed for a few seconds');
  const hp = s.hp();
  s.volley('ann', ann, 1);
  assert.ok(s.hp() < hp, 'the car still takes it');
  // And no hopping into a seat right after hitting someone's car.
  assert.ok(s.now() - ann.hitAt < 1000);
});

test('no damage to a parked car, a car of someone in Explore or under spawn protection, nor from inside one', () => {
  const s = setup();
  const ann = s.shooter('ann');
  s.volley('ann', ann, 3);
  assert.equal(s.hp(), CAR_HP, 'empty: nothing');
  const [dan, pam] = s.crew();
  dan.state.armed = pam.state.armed = false;
  s.volley('ann', ann, 3);
  assert.equal(s.hp(), CAR_HP, 'both in Explore: nothing');
  dan.state.armed = true;
  dan.protectedUntil = s.now() + 10_000;
  s.volley('ann', ann, 3);
  assert.equal(s.hp(), CAR_HP, 'just respawned: nothing');
  s.game.blast('ann', { x: s.car.x, y: s.car.y + 1, z: s.car.z }, 'bazooka');
  assert.equal(s.hp(), CAR_HP, 'nor by a blast');
  dan.protectedUntil = 0;
  s.volley('ann', ann, 1);
  assert.ok(s.hp() < CAR_HP, 'control: then it counts');
});

test('the attack: forged hits on a car are refused (hit and kill forgery)', () => {
  const s = setup();
  s.crew();
  const ann = s.shooter('ann');
  s.at(200);
  s.vhit('ann', ann, { n: 99 });
  s.vhit('ann', ann, { w: 'bazooka' });
  ann.state.yaw = Math.PI; // looking away
  s.at(200);
  s.vhit('ann', ann);
  ann.state.yaw = 0;
  Object.assign(ann.state, { z: s.car.z + 500 });
  s.at(200);
  s.vhit('ann', ann);
  assert.equal(s.hp(), CAR_HP, 'too many pellets, a rocket claimed as a bullet, looking away, out of range');
  Object.assign(ann.state, { z: s.car.z + 15 });
  s.at(200);
  s.vhit('ann', ann, { damage: 9999, hp: 0 });
  assert.equal(s.hp(), CAR_HP - WEAPONS.rifle.body, 'one honest hit, the gun\'s own number');
  for (let i = 0; i < 20; i++) s.vhit('ann', ann); // the same instant: the one clock of all hits, a short burst at most
  assert.equal(s.hp(), CAR_HP - (1 + Math.floor(BURST_MS / (WEAPONS.rifle.delay * 1000 * RATE))) * WEAPONS.rifle.body, 'no more than the gun\'s burst');
  s.send('ann', ann, { t: 'kill', victim: 'dan' });
  s.send('ann', ann, { t: 'vdmg', k: 'car', id: 'tesla', hp: 0, st: STAGE.wreck });
  assert.notEqual(s.stage(), STAGE.wreck, 'no page says a car broke or someone died');
});

test('a party game (no shooting), the host\'s freeze, Zombies: no damage; a fire held while frozen', () => {
  const s = setup();
  s.crew();
  const ann = s.shooter('ann');
  s.game.modes.state = { kind: 'hide', phase: 'playing', until: s.now() + 600_000 };
  s.volley('ann', ann, 2);
  s.game.blast('ann', { x: s.car.x, y: s.car.y + 1, z: s.car.z }, 'bazooka');
  assert.equal(s.hp(), CAR_HP, 'hide and seek: nothing');
  s.game.modes.state = { kind: 'zombies', phase: 'playing', z: null };
  s.game.blast('ann', { x: s.car.x, y: s.car.y + 1, z: s.car.z }, 'bazooka');
  assert.equal(s.hp(), CAR_HP, 'Zombies: nothing');
  s.game.modes.state = { kind: 'free' };
  s.game.host.frozen = { text: '' };
  s.volley('ann', ann, 2);
  assert.equal(s.hp(), CAR_HP, 'frozen: nothing');
  s.game.host.frozen = null;
  while (s.stage() !== STAGE.fire) s.volley('ann', ann, 1);
  const hp = s.hp();
  s.game.host.frozen = { text: '' };
  s.ticks(3000);
  assert.equal(s.hp(), hp, 'frozen: the fire waits too (nobody can bail out)');
  s.game.host.frozen = null;
  s.ticks(1000);
  assert.ok(s.hp() < hp, 'let go: it burns on');
});

test('the school grounds stay free of it outside a team match', () => {
  const s = setup();
  s.crew();
  Object.assign(s.car, { x: 470, z: -815, yaw: 0 }); // in the middle of the school grounds
  for (const n of ['dan', 'pam']) Object.assign(s.game.players.get(n).state, { x: 470, z: -815 });
  const ann = s.player('ann', { x: 470, y: s.car.y, z: -770 }); // outside them, looking along -z at it
  s.volley('ann', ann, 2);
  s.game.blast('ann', { x: 470, y: s.car.y + 1, z: -815 }, 'bazooka');
  assert.equal(s.hp(), CAR_HP, 'on the school grounds: nothing');
});

/** A helicopter 40 m up with pia at the stick and bo behind her, ann below 30 m off looking up at it. */
function aloft(s) {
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
  const shoot = () => {
    s.at(110);
    s.send('ann', ann, { t: 'vhit', kind: 'heli', id: h.id, w: 'rifle', n: 1 });
    s.game.vehicleDamage.tick(s.now());
  };
  return { h, pia, bo, ann, floor, shoot };
}

test('a helicopter in free play: the machine takes the bullets, those aboard never, nor do they shoot', () => {
  const s = setup();
  const { h, pia, bo, ann, shoot } = aloft(s);
  shoot();
  assert.equal(s.hp('heli', h.id), VEHICLE.health.heli - WEAPONS.rifle.body);
  s.at(300);
  s.send('ann', ann, { t: 'hit', target: 'pia', w: 'rifle', body: 1, head: 0 });
  s.game.blast('ann', { x: h.x, y: h.y + 1, z: h.z }, 'grenade');
  assert.deepEqual([pia.hp, bo.hp], [100, 100], 'never through the machine');
  s.at(300);
  s.send('bo', bo, { t: 'hit', target: 'ann', w: 'pistol', body: 1, head: 0 });
  assert.equal(ann.hp, 100, 'no shooting from a seat');
});

test('a helicopter broken in the air: those aboard killed, the kills the attacker\'s; it falls burning and explodes where it lands; back on its pad', () => {
  const s = setup();
  const { h, pia, bo, ann, floor, shoot } = aloft(s);
  while ((s.game.vehicleDamage.recs.get(`heli:${h.id}`)?.st ?? 0) !== STAGE.smoke) shoot();
  while ((s.game.vehicleDamage.recs.get(`heli:${h.id}`)?.st ?? 0) !== STAGE.fire) shoot();
  while ((s.game.vehicleDamage.recs.get(`heli:${h.id}`)?.st ?? 0) !== STAGE.wreck) shoot();
  assert.deepEqual([pia.alive, bo.alive], [false, false], 'both aboard are killed');
  assert.equal(ann.score.kills, 2);
  assert.deepEqual(s.told.filter((m) => m.t === 'kill').map((k) => [k.killer, k.w]), [['ann', 'wreck'], ['ann', 'wreck']]);
  assert.ok(h.y > floor + 30, 'still up there');
  assert.equal(s.told.filter((m) => m.t === 'blast').length, 0, 'no explosion in the air');
  const near = s.player('kim', { x: h.x + 2.5, y: floor, z: h.z });
  s.ticks(4000, 50);
  assert.ok(Math.abs(h.y - floor) < 1e-6, 'come down');
  const boom = s.told.find((m) => m.t === 'blast' && m.w === 'wreck');
  assert.ok(boom && Math.abs(boom.y - floor) < 4, `it explodes where it lands (${boom?.y?.toFixed(1)})`);
  assert.ok(near.hp < 100, 'kim beside where it came down is hurt');
  s.ticks(VEHICLE.wreckMs + VEHICLE.goneMs + 2000, 1000);
  assert.equal(s.game.vehicleDamage.recs.has(`heli:${h.id}`), false, 'back whole');
});

test('a helicopter: no damage when empty on its pad, nor with only someone in Explore aboard', () => {
  const s = setup();
  const h = [...s.game.helis.machines.values()][0];
  const ann = s.player('ann', { x: h.x, y: h.y, z: h.z + 12 });
  const send = () => {
    s.at(500);
    s.send('ann', ann, { t: 'vhit', kind: 'heli', id: h.id, w: 'rifle', n: 1 });
  };
  send();
  assert.equal(s.hp('heli', h.id), VEHICLE.health.heli, 'empty: nothing');
  const pia = s.player('pia', { x: h.x, y: h.y, z: h.z });
  h.seats[0] = 'pia';
  pia.state.armed = false;
  send();
  assert.equal(s.hp('heli', h.id), VEHICLE.health.heli, 'in Explore: nothing');
  pia.state.armed = true;
  send();
  assert.ok(s.hp('heli', h.id) < VEHICLE.health.heli, 'control: then it counts');
});

test('a bike gives no cover: its rider is hit by a bullet and a blast as on foot', () => {
  const s = setup();
  const ann = s.shooter('ann');
  const kid = s.player('kid', { x: s.car.x - 6, y: s.car.y, z: s.car.z + 10 });
  const bike = Object.values(s.game.bikes)[0];
  Object.assign(bike, { x: kid.state.x, y: kid.state.y, z: kid.state.z, rider: 'kid' });
  s.at(500);
  s.send('ann', ann, { t: 'hit', target: 'kid', w: 'rifle', body: 1, head: 0 });
  assert.equal(kid.hp, 100 - WEAPONS.rifle.body);
  s.game.blast('ann', { x: kid.state.x, y: kid.state.y + 1, z: kid.state.z }, 'grenade');
  assert.ok(kid.hp < 100 - WEAPONS.rifle.body || !kid.alive);
});
