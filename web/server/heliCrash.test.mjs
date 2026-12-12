import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { CRASH } from './heliCrash.mjs';
import { STAGE, VEHICLE } from './vehicleDamage.mjs';
import { DROP } from '../shared/parachute.mjs';

// A helicopter left without a pilot high in the air (server/heliCrash.mjs): after CRASH.graceMs it comes down, spinning,
// and explodes where it lands; who is still aboard dies, the kill the last attacker's or nobody's ("a crash"); a
// passenger who takes the stick in time saves it; low down, on its pad or at rest it stays; the freeze and a game hold
// it; the wreck is back on its pad after the usual time.

function setup() {
  let clock = 1_960_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const told = [];
  game.broadcast = (m) => told.push(structuredClone(m));
  game.send = () => {};
  game.stampState = () => {};
  const player = (name, at) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: (d) => told.push({ ...JSON.parse(d), to: name }) }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'rifle', c: false },
      weapons: new Set(['pistol', 'rifle']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    game.players.set(name, p);
    return p;
  };
  const send = (name, p, m) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    p.nextCar = 0;
    game.handle(name, p, JSON.stringify(m));
  };
  const h = [...game.helis.machines.values()][0];
  const park = { x: h.x, y: h.y, z: h.z };
  const floor = game.helis.floor(h.x + 20, h.z);
  /** pia at the stick and bo behind her, `up` m over the floor 20 m off the pad. */
  const aloft = (up = 40) => {
    const pia = player('pia', { x: h.x, y: h.y, z: h.z });
    const bo = player('bo', { x: h.x, y: h.y, z: h.z });
    h.seats[0] = 'pia';
    h.seats[1] = 'bo';
    Object.assign(h, { x: park.x + 20, y: floor + up, z: park.z, g: 0, n: 1 });
    for (const p of [pia, bo]) Object.assign(p.state, { x: h.x, y: h.y, z: h.z, d: true });
    game.helis.inner.get(h.id).noPilotAt = null;
    return [pia, bo];
  };
  const ticks = (ms, step = 50) => {
    for (let t = 0; t < ms; t += step) {
      clock += step;
      game.heliCrash.tick(clock);
      game.vehicleDamage.tick(clock);
    }
  };
  const rec = () => game.vehicleDamage.recs.get(`heli:${h.id}`);
  return { game, told, player, send, h, park, floor, aloft, ticks, rec, at: (ms) => (clock += ms), now: () => clock };
}

test('the pilot jumps high up: after the grace it comes down, explodes where it lands; the passenger dies, nobody\'s kill', () => {
  const s = setup();
  assert.ok(40 > DROP.jumpMin, 'high enough for a parachute');
  const [pia, bo] = s.aloft();
  const near = s.player('kim', { x: s.h.x + 2.5, y: s.floor, z: s.h.z });
  const far = s.player('lou', { x: s.h.x + 40, y: s.floor, z: s.h.z });
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  assert.equal(s.h.seats[0], null);
  assert.ok(pia.drop, 'pia under her parachute');
  s.ticks(CRASH.graceMs - 200);
  assert.equal(s.rec(), undefined, 'not yet: a passenger may still take the stick');
  s.ticks(400);
  assert.equal(s.rec()?.st, STAGE.wreck, 'coming down');
  assert.ok(s.h.y > s.floor + 30);
  assert.equal(s.told.filter((m) => m.t === 'blast').length, 0, 'no explosion in the air');
  s.ticks(4000);
  assert.ok(Math.abs(s.h.y - s.floor) < 1e-6, 'on the ground');
  assert.equal(bo.alive, false, 'bo, still aboard, died in the crash');
  const kill = s.told.find((m) => m.t === 'kill' && m.victim === 'bo');
  assert.deepEqual([kill?.killer, kill?.w], ['a crash', 'wreck'], 'nobody\'s kill');
  assert.equal(bo.score.deaths, 1);
  assert.ok(s.told.some((m) => m.t === 'blast' && m.w === 'wreck' && m.by === ''), 'the explosion where it landed');
  assert.equal(near.hp, 100, 'kim beside it unhurt: pia, under her canopy, is out of reach (a drop\'s protection), so is her crash');
  assert.equal(far.hp, 100);
  assert.equal(pia.alive, true, 'pia floats down, spared');
  assert.ok([...s.game.players.values()].every((p) => p.score.kills === 0), 'no player credited');
  // Back on its pad after the usual time.
  for (const p of s.game.players.values()) p.state.x += 80;
  s.ticks(VEHICLE.wreckMs + VEHICLE.goneMs + 2000, 500);
  assert.equal(s.rec(), undefined, 'whole again');
  assert.deepEqual([s.h.x, s.h.y, s.h.z], [s.park.x, s.park.y, s.park.z], 'on its pad');
});

test('damaged by someone first: the passenger\'s death is their kill', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  const ann = s.player('ann', { x: s.h.x, y: s.floor, z: s.h.z + 30 });
  const mid = s.game.vehicleDamage.middle('heli', s.h);
  ann.state.pitch = Math.atan2(mid.y - (s.floor + 1.6), Math.hypot(mid.x - ann.state.x, mid.z - ann.state.z));
  for (let i = 0; i < 3; i++) {
    s.at(110);
    s.send('ann', ann, { t: 'vhit', kind: 'heli', id: s.h.id, w: 'rifle', n: 1 });
  }
  assert.ok(s.rec()?.hp < VEHICLE.health.heli);
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  s.ticks(CRASH.graceMs + 5000);
  assert.equal(bo.alive, false);
  assert.equal(ann.score.kills, 1, 'ann\'s kill');
  assert.ok(s.told.some((m) => m.t === 'kill' && m.victim === 'bo' && m.killer === 'ann' && m.w === 'wreck'));
});

test('a passenger who takes the stick in time saves it', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  s.ticks(CRASH.graceMs / 2);
  s.send('bo', bo, { t: 'heli', op: 'fly' });
  assert.equal(s.h.seats[0], 'bo');
  s.ticks(CRASH.graceMs * 3);
  assert.equal(s.rec(), undefined, 'no crash');
  assert.equal(bo.alive, true);
});

test('low down or at rest it stays; the freeze holds it', () => {
  const s = setup();
  const [pia] = s.aloft(DROP.jumpMin - 2);
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'out' });
  s.ticks(CRASH.graceMs * 3);
  assert.equal(s.rec(), undefined, 'under the parachute\'s height: it stays');
  // At rest high up (a roof the server doesn't know): it stays.
  s.h.seats[0] = 'pia';
  Object.assign(s.h, { y: s.floor + 40, g: 1 });
  s.game.helis.release('pia', s.now());
  s.ticks(CRASH.graceMs * 3);
  assert.equal(s.rec(), undefined, 'at rest: it stays');
  // In the air, frozen: nothing until the freeze is let go.
  s.h.seats[0] = 'pia';
  Object.assign(s.h, { g: 0 });
  s.game.helis.release('pia', s.now());
  s.game.host.frozen = { text: '' };
  s.ticks(CRASH.graceMs * 3);
  assert.equal(s.rec(), undefined, 'frozen: held');
  s.game.host.frozen = null;
  s.ticks(200);
  assert.equal(s.rec()?.st, STAGE.wreck, 'let go: it comes down');
});

/** `ann` on the ground 30 m off, aiming at the machine's middle; `n` rifle hits on it, one every 110 ms. */
function shoot(s, n = 1) {
  const ann = s.game.players.get('ann') ?? s.player('ann', { x: s.h.x, y: s.floor, z: s.h.z + 30 });
  const mid = s.game.vehicleDamage.middle('heli', s.h);
  ann.state.pitch = Math.atan2(mid.y - (s.floor + 1.6), Math.hypot(mid.x - ann.state.x, mid.z - ann.state.z));
  for (let i = 0; i < n; i++) {
    s.at(110);
    s.send('ann', ann, { t: 'vhit', kind: 'heli', id: s.h.id, w: 'rifle', n: 1 });
  }
  assert.ok(s.rec()?.hp < VEHICLE.health.heli, 'hit');
  return ann;
}

test('the credit is short: a hit more than CRASH.creditMs before, or by the pilot who left it, earns nothing', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  const ann = shoot(s);
  s.at(CRASH.creditMs + 1000);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  s.ticks(CRASH.graceMs + 5000);
  assert.equal(bo.alive, false);
  assert.equal(ann.score.kills, 0, 'an old hit: nobody\'s');
  assert.equal(s.told.find((m) => m.t === 'kill' && m.victim === 'bo')?.killer, 'a crash');
});

test('the tagger who flies it and steps out gets nothing: the pilot who abandons it never profits', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  const ann = shoot(s);
  // ann takes the stick herself (pia leaves to her at once, as by a seat change) and steps out with a plain out.
  s.h.seats[0] = 'ann';
  Object.assign(ann.state, { x: s.h.x, y: s.h.y, z: s.h.z });
  pia.alive = false; // out of the way
  s.at(400);
  s.send('ann', ann, { t: 'heli', op: 'out' });
  assert.equal(s.h.seats[0], null);
  s.ticks(CRASH.graceMs + 5000);
  assert.equal(bo.alive, false);
  assert.equal(ann.score.kills, 0, 'not hers');
  assert.equal(s.told.find((m) => m.t === 'kill' && m.victim === 'bo')?.killer, 'a crash');
});

test('passengers who can\'t be hit (Explore, just back, the school grounds) are set down beside the wreck, unhurt', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  bo.state.armed = false; // Explore
  const cy = s.player('cy', { x: s.h.x, y: s.h.y, z: s.h.z });
  s.h.seats[2] = 'cy';
  cy.protectedUntil = s.now() + 60_000; // just back
  const di = s.player('di', { x: s.h.x, y: s.h.y, z: s.h.z });
  s.h.seats[3] = 'di'; // a fighter: dies
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  s.ticks(CRASH.graceMs + 5000);
  assert.deepEqual([bo.alive, bo.hp, cy.alive, cy.hp], [true, 100, true, 100], 'spared');
  assert.ok(Math.abs(bo.state.y - s.game.helis.floor(s.h.x, s.h.z)) < 1e-6 && !s.game.helis.of('bo'), 'bo on the ground beside it');
  assert.equal(di.alive, false, 'di, who fights, died in the crash');
});

test('a pilot who can\'t be hit steps out: the crash hurts nobody, its explosion only seen', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  pia.state.armed = false; // Explore
  const kim = s.player('kim', { x: s.h.x + 2.5, y: s.floor, z: s.h.z });
  s.at(400);
  s.game.helis.release('pia', s.now());
  s.ticks(CRASH.graceMs + 5000);
  assert.ok(s.told.some((m) => m.t === 'blast' && m.by === ''), 'the explosion is shown');
  assert.equal(kim.hp, 100, 'kim beside it unhurt');
  assert.equal(bo.alive, false, 'bo, a fighter aboard, still dies in the crash');
});

test('once it falls nobody takes its stick', () => {
  const s = setup();
  const [pia, bo] = s.aloft(80);
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  s.ticks(CRASH.graceMs + 300);
  assert.equal(s.rec()?.st, STAGE.wreck, 'falling');
  s.send('bo', bo, { t: 'heli', op: 'fly' });
  assert.equal(s.h.seats[0], null, 'refused');
  s.ticks(8000);
  assert.ok(Math.abs(s.h.y - s.floor) < 1e-6, 'on the ground');
  assert.equal(bo.alive, false);
});

test('damage closed (a result screen): nothing starts; a fall cut short sets those aboard down, no flapping', () => {
  const s = setup();
  const [, bo] = s.aloft(60);
  s.game.modes.state = { kind: 'teams', phase: 'done' };
  assert.equal(s.game.vehicleDamage.open(), false);
  s.at(400);
  s.game.helis.release('pia', s.now());
  s.told.length = 0;
  s.ticks(CRASH.graceMs + 2000);
  assert.equal(s.told.filter((m) => m.t === 'vdmg').length, 0, 'no crash, nothing told');
  assert.equal(s.rec(), undefined);
  // In free play it starts to fall; then the result screen comes mid-fall.
  s.game.modes.state = { kind: 'free' };
  s.ticks(100);
  assert.equal(s.rec()?.st, STAGE.wreck, 'falling');
  s.ticks(300);
  assert.ok(s.h.y > s.floor + 40, 'still high');
  s.game.modes.state = { kind: 'teams', phase: 'done' };
  s.told.length = 0;
  s.ticks(4000);
  const vd = s.told.filter((m) => m.t === 'vdmg');
  assert.ok(vd.length <= 1, `told once at most (${vd.length})`);
  assert.equal(s.rec(), undefined, 'cancelled');
  assert.equal(bo.alive, true, 'bo unhurt');
  assert.ok(!s.game.helis.of('bo') && Math.abs(bo.state.y - s.game.helis.floor(bo.state.x, bo.state.z)) < 1e-6, 'bo set down on the ground');
  assert.ok(s.h.y - s.game.helis.floor(s.h.x, s.h.z) < 0.01 || s.game.helis.atPad(s.h), 'the machine down, or home');
});

test('over a code-locked home the wreck drifts out on its way down: it never lies inside', () => {
  const s = setup();
  const H = s.game.helis;
  let spot = null;
  for (let x = -300; x <= 300 && !spot; x += 3) for (let z = -300; z <= 300 && !spot; z += 3) {
    const f = H.floor(x, z);
    if (H.inHome(x, f, z, 0) && !H.inHome(x, f + 40, z, 0)) spot = { x, z, f };
  }
  assert.ok(spot, 'a home somewhere');
  const pia = s.player('pia', { x: spot.x, y: spot.f + 40, z: spot.z });
  s.h.seats[0] = 'pia';
  Object.assign(s.h, { x: spot.x, y: spot.f + 40, z: spot.z, yaw: 0, g: 0, n: 1 });
  s.game.helis.inner.get(s.h.id).noPilotAt = null;
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  s.ticks(CRASH.graceMs + 8000);
  assert.equal(s.h.g, 1, 'down');
  assert.ok(!H.inHome(s.h.x, s.h.y, s.h.z, s.h.yaw), 'outside every home');
  assert.ok(Math.abs(s.h.y - H.floor(s.h.x, s.h.z)) < 1e-6, 'on the ground there');
});

test('a credited crash kill in the round break does not start the round over again', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  const ann = shoot(s);
  ann.score.kills = 9; // one short of the round
  s.game.roundOver = { winner: 'zed', until: s.now() + 60_000 };
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' });
  s.ticks(CRASH.graceMs + 5000);
  assert.equal(bo.alive, false);
  assert.equal(s.game.roundOver.winner, 'zed', 'the break as it was');
});

test('the pilot who left makes themselves unhittable before it lands (holsters): the blast hurts nobody', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  const kim = s.player('kim', { x: s.h.x + 2.5, y: s.floor, z: s.h.z });
  s.at(400);
  s.send('pia', pia, { t: 'heli', op: 'jump' }); // armed when she leaves: fair then
  s.ticks(CRASH.graceMs + 300);
  assert.equal(s.rec()?.st, STAGE.wreck, 'falling');
  pia.state.armed = false; // Explore under her parachute
  s.ticks(5000);
  assert.ok(s.told.some((m) => m.t === 'blast' && m.by === ''), 'the explosion is shown');
  assert.equal(kim.hp, 100, 'kim beside it unhurt');
  assert.equal(bo.alive, false, 'bo, a fighter aboard, still dies in the crash');
});

test('the pilot killed aboard: the crash\'s blast hurts fighters near where it lands', () => {
  const s = setup();
  const [pia, bo] = s.aloft();
  const near = s.player('kim', { x: s.h.x + 2.5, y: s.floor, z: s.h.z });
  const far = s.player('lou', { x: s.h.x + 40, y: s.floor, z: s.h.z });
  s.at(400);
  s.game.npcDamage('pia', pia, pia.hp, s.now(), 'a strongman'); // down at the stick
  assert.equal(s.h.seats[0], null);
  s.ticks(CRASH.graceMs + 5000);
  assert.equal(bo.alive, false);
  assert.ok(near.hp < 100, `kim beside it hurt (${near.hp})`);
  assert.equal(far.hp, 100);
});

test('in a team match the crash\'s blast spares the team-mates of the pilot who left', () => {
  const s = setup();
  const [pia] = s.aloft();
  const mate = s.player('kim', { x: s.h.x + 2.5, y: s.floor, z: s.h.z });
  const foe = s.player('lou', { x: s.h.x - 2.5, y: s.floor, z: s.h.z });
  s.game.modes.friends = (a, b) => (a === 'pia' && b === 'kim') || (a === 'kim' && b === 'pia');
  s.at(400);
  s.game.npcDamage('pia', pia, pia.hp, s.now(), 'a strongman'); // down at the stick: the blast is fair
  s.ticks(CRASH.graceMs + 5000);
  assert.equal(mate.hp, 100, 'the team-mate beside it is not hurt');
  assert.ok(foe.hp < 100, `the other side is (${foe.hp})`);
});
