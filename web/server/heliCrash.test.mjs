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
  assert.ok(near.hp < 100, `kim beside it hurt (${near.hp})`);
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
