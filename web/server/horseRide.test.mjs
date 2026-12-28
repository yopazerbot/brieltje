import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CALL, callPos, callTime, STRAY } from '../shared/horseCall.mjs';
import { HOMES, homeAt } from '../shared/homes.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { horseFields, readHorse } from '../shared/wire.mjs';
import { Game } from './game.mjs';
import { aimFor } from './testAim.mjs';

// The horses' whistle and their second saddle (server/horseRide.mjs). The server decides which horse comes and who sits
// where; nothing a page says moves a horse to it or puts it on one.

const HERD = JSON.parse(readFileSync(new URL('../shared/horses.json', import.meta.url), 'utf8')).herd;
const TERRAIN = makeTerrain(JSON.parse(readFileSync(new URL('../shared/terrain.json', import.meta.url), 'utf8')));
const ground = (x, z) => TERRAIN.height(x, z); // the relief: near enough the ground for the seats' 1.5 m height check

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const sent = new Map();
  const heard = new Map();
  game.broadcast = () => {};
  game.broadcastThing = () => {};
  game.send = (ws, m) => sent.get(ws.name)?.push(structuredClone(m));
  game.stampState = () => {};
  const player = (name, x, z, extra = {}) => {
    const y = ground(x, z);
    const p = {
      ws: { name, OPEN: 1, readyState: 1, send: (s) => heard.get(name).push(JSON.parse(s)) }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0, nextHit: 0,
      state: { x, y, z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2, joinTime: clock, ...extra,
    };
    sent.set(name, []);
    heard.set(name, []);
    game.players.set(name, p);
    return p;
  };
  /** A message from `p`, with the flood guard's window let go (the 300 ms and the whistle's clock stay, unless `free`). */
  const send = (p, m, free = true) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    if (free) p.nextCar = p.nextWhistle = 0;
    aimFor(game, p, m);
    game.handle(p.ws.name, p, JSON.stringify(m));
  };
  const said = (p) => sent.get(p.ws.name).filter((m) => m.t === 'system').map((m) => m.code);
  const nos = (p) => sent.get(p.ws.name).filter((m) => m.t === 'horse' && m.no === 1).length;
  const where = (h) => game.horseRide.where(h, clock);
  /** A player standing `d` m from horse `h` (east of it), on the ground. */
  const beside = (name, h, d = 1.5) => {
    const at = where(h);
    return player(name, at.x + d, at.z);
  };
  return { game, player, send, said, nos, where, beside, heard, at: (ms) => (clock += ms), now: () => clock };
}

/** `p` on horse `h` (granted), at the horse. */
function ride(s, p, h) {
  s.send(p, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.rider, p.ws.name);
  const y = ground(h.x, h.z);
  p.state = { ...p.state, x: h.x, z: h.z, y: y + 1.64, c: true };
}

test('the run: speeds up, cruises at a canter, slows and stops two metres short of the caller', () => {
  const c = { x0: 0, z0: 0, x1: 0, z1: 100, at: 0 };
  const end = callTime(c);
  assert.ok(end > 100 / CALL.speed * 1000 && end < 100 / CALL.speed * 1000 + 3000, `${end} ms`);
  assert.equal(callPos(c, 0).speed, 0);
  assert.ok(Math.abs(callPos(c, end / 2).speed - CALL.speed) < 1e-9, 'a canter half way');
  const there = callPos(c, end + 1);
  assert.deepEqual([there.x, there.z, there.speed, there.done], [0, 100, 0, true]);
  let last = -1;
  for (let t = 0; t <= end; t += 100) {
    const p = callPos(c, t);
    assert.ok(p.z >= last - 1e-9, 'never back');
    last = p.z;
  }
  const short = { x0: 0, z0: 0, x1: 3, z1: 0, at: 0 };
  assert.ok(Math.abs(callPos(short, callTime(short) / 2).speed - Math.sqrt(CALL.accel * 3)) < 1e-6, 'a short way never reaches the canter');
});

test('a whistle in range: the nearest free horse comes, stops beside the caller and waits for them alone', () => {
  const s = setup();
  const h = s.game.horses[0];
  const at = s.where(h);
  const ann = s.player('ann', at.x + 40, at.z);
  s.send(ann, { t: 'whistle' });
  const nearest = s.game.horses.reduce((a, b) => (Math.hypot(s.where(a).x - ann.state.x, s.where(a).z - ann.state.z) <= Math.hypot(s.where(b).x - ann.state.x, s.where(b).z - ann.state.z) ? a : b));
  assert.equal(nearest.call?.by, 'ann');
  const called = nearest;
  assert.ok(Math.abs(Math.hypot(called.call.x1 - ann.state.x, called.call.z1 - ann.state.z) - CALL.stop) < 1e-6, 'two metres short');
  // On its way nobody else may have it; another's 'on' while it passes them is refused.
  s.at(1000);
  const mid = s.where(called);
  const bob = s.player('bob', mid.x + 1, mid.z);
  s.send(bob, { t: 'horse', op: 'on', i: called.i });
  assert.equal(called.rider, null);
  assert.equal(s.nos(bob), 1, 'told no at once');
  // There: it waits; its caller gets on.
  s.at(callTime(called.call));
  const end = s.where(called);
  assert.ok(Math.hypot(end.x - called.call.x1, end.z - called.call.z1) < 1e-6);
  s.send(ann, { t: 'horse', op: 'on', i: called.i });
  assert.equal(called.rider, 'ann');
  assert.equal(called.call, null, 'the call ends with its caller in the saddle');
});

test('a called horse is anyone\'s again after its wait', () => {
  const s = setup();
  const h = s.game.horses[1];
  const at = s.where(h);
  const ann = s.player('ann', at.x + 5, at.z);
  s.send(ann, { t: 'whistle' });
  const called = s.game.horses.find((x) => x.call?.by === 'ann');
  s.at(callTime(called.call) + CALL.waitMs + 10);
  const end = s.where(called);
  const bob = s.player('bob', end.x + 1, end.z);
  s.send(bob, { t: 'horse', op: 'on', i: called.i });
  assert.equal(called.rider, 'bob');
});

test('out of earshot: nothing comes, and the caller is told', () => {
  const s = setup();
  const far = s.player('far', 400, 400);
  const before = JSON.stringify(s.game.horses);
  s.send(far, { t: 'whistle' });
  assert.deepEqual(s.said(far), ['horseCallNone']);
  assert.equal(JSON.stringify(s.game.horses), before);
});

/** One of the jumping course's own (shared/horses.json, with a `yaw`), ridden by ann to `d` m west of its bay and left there. */
function strayed(d) {
  const s = setup(), told = [];
  s.game.broadcastThing = (m) => told.push(structuredClone(m));
  const h = s.game.horses.find((x) => HERD[x.i].yaw !== undefined), bay = s.where(h), ann = s.beside('ann', h);
  ride(s, ann, h);
  Object.assign(h, { x: bay.x - d, parked: false }); // ridden there, as its rider's steps take it
  ann.state = { ...ann.state, x: h.x };
  s.send(ann, { t: 'horse', op: 'off', x: h.x, z: h.z, yaw: 1 });
  assert.equal(h.rider, null);
  const away = () => Math.hypot(s.where(h).x - bay.x, s.where(h).z - bay.z);
  assert.ok(Math.abs(away() - d) < 3, `left ${away()} m off`);
  /** `seconds` on the server's clock, looked at every second. */
  const wait = (seconds) => {
    for (let i = 0; i < seconds; i++) s.game.horseRide.homeward(s.at(1000));
  };
  return { ...s, h, bay, ann, away, wait, told };
}

test('the jumping course\'s own horses stand each in its bay, and no two alike', () => {
  const s = setup(), own = s.game.horses.filter((h) => HERD[h.i].yaw !== undefined);
  assert.ok(own.length >= 3);
  for (const h of own) {
    const at = s.where(h);
    s.at(37_000);
    assert.deepEqual(s.where(h), at, 'it stays where it stands');
    assert.deepEqual([at.x, at.z, at.yaw], [...HERD[h.i].loop[0], HERD[h.i].yaw]);
  }
  assert.equal(new Set(own.map((h) => HERD[h.i].coat + HERD[h.i].pad)).size, own.length);
});

test('one of them called: it comes out of its bay first, and the server has it where the pages do', () => {
  const s = setup(), h = s.game.horses.find((x) => HERD[x.i].yaw !== undefined), bay = s.where(h);
  const ann = s.player('ann', bay.x + Math.sin(bay.yaw) * 12 + 6, bay.z + Math.cos(bay.yaw) * 12);
  for (const o of s.game.horses) if (o !== h && HERD[o.i].yaw !== undefined) o.rider = 'bob'; // (else a nearer one comes)
  s.send(ann, { t: 'whistle' });
  assert.equal(h.call?.by, 'ann');
  assert.ok(h.call.out > 2 && h.call.yaw === HERD[h.i].yaw);
  s.at(900);
  const out = s.where(h), along = (out.x - bay.x) * Math.sin(bay.yaw) + (out.z - bay.z) * Math.cos(bay.yaw);
  assert.ok(along > 1 && Math.abs(Math.hypot(out.x - bay.x, out.z - bay.z) - along) < 1e-6 && out.yaw === bay.yaw, 'straight ahead');
  s.at(callTime(h.call));
  assert.ok(Math.abs(Math.hypot(s.where(h).x - ann.state.x, s.where(h).z - ann.state.z) - CALL.stop) < 1e-6);
});

test('one of them left somewhere goes back to its bay: a minute with nobody in earshot, four with nobody near', () => {
  const { h, bay, ann, away, wait, told } = strayed(300);
  wait(100);
  assert.ok(away() > 290, 'its rider stands beside it');
  ann.state.x = h.x + STRAY.by + 5; // in earshot: they may still whistle
  wait(100);
  assert.ok(away() > 290);
  told.length = 0;
  wait(60);
  assert.equal(away(), 0, 'four minutes in all');
  assert.deepEqual(told.map((m) => [m.t, m.horse.i, m.horse.x, m.horse.z, m.horse.yaw, m.horse.parked]), [['horse', h.i, bay.x, bay.z, bay.yaw, false]], 'told once, to everyone');
  const far = strayed(300);
  far.ann.state.x = far.h.x + CALL.range + 5;
  far.wait(50);
  assert.ok(far.away() > 290);
  far.wait(15);
  assert.equal(far.away(), 0);
});

test('never from under a rider, off a call, onto somebody in the bay; one of the meadow stays where it was left', () => {
  const one = strayed(300);
  one.ann.state.x = one.bay.x; // she walked back and stands in the bay
  one.ann.state.z = one.bay.z;
  one.wait(400);
  assert.ok(one.away() > 290, 'not onto her');
  one.ann.state.z += STRAY.room + 1;
  one.wait(2);
  assert.equal(one.away(), 0);
  const two = strayed(300);
  two.wait(30);
  two.beside('bob', two.h);
  two.send(two.game.players.get('bob'), { t: 'horse', op: 'on', i: two.h.i });
  assert.equal(two.h.rider, 'bob');
  two.ann.state.x = two.game.players.get('bob').state.x = two.h.x + 400; // (as if the server had lost them both)
  two.wait(400);
  assert.ok(two.away() > 290, 'ridden');
  const three = strayed(100);
  three.send(three.ann, { t: 'whistle' });
  assert.equal(three.h.call?.by, 'ann');
  three.ann.state.x += 400;
  three.wait(10);
  assert.ok(three.away() > 50, 'called');
  const s = setup(), m = s.game.horses.find((x) => HERD[x.i].yaw === undefined), cas = s.beside('cas', m);
  ride(s, cas, m);
  s.send(cas, { t: 'horse', op: 'off', x: m.x, z: m.z, yaw: 1 });
  cas.state.x += 500;
  const left = s.where(m);
  for (let i = 0; i < 600; i++) s.game.horseRide.homeward(s.at(1000));
  assert.deepEqual(s.where(m), left);
});

test('one whistle per two seconds: a held key or a flood moves nothing more', () => {
  const s = setup();
  const at = s.where(s.game.horses[0]);
  const far = s.player('far', 400, 400);
  s.send(far, { t: 'whistle' }, false);
  for (let k = 0; k < 20; k++) s.send(far, { t: 'whistle' }, false);
  assert.equal(s.said(far).length, 1, 'only the first answered');
  s.at(CALL.everyMs);
  s.send(far, { t: 'whistle' }, false);
  assert.equal(s.said(far).length, 2);
  void at;
});

test('two whistles at once by one horse: each gets a different horse, and a ridden one never comes', () => {
  const s = setup();
  const h = s.game.horses[0];
  const at = s.where(h);
  const rider = s.player('rider', at.x + 1, at.z);
  ride(s, rider, h);
  const ann = s.player('ann', at.x + 3, at.z);
  const bob = s.player('bob', at.x + 3, at.z + 1);
  s.send(ann, { t: 'whistle' });
  s.send(bob, { t: 'whistle' });
  const a = s.game.horses.find((x) => x.call?.by === 'ann');
  const b = s.game.horses.find((x) => x.call?.by === 'bob');
  assert.ok(a && b && a !== b, 'one each');
  assert.ok(a !== h && b !== h && h.rider === 'rider' && !h.call, 'the ridden one stays with its rider');
  // A third whistler finds none free in range: both are held for their callers.
  const cat = s.player('cat', at.x + 4, at.z);
  s.send(cat, { t: 'whistle' });
  assert.deepEqual(s.said(cat), ['horseCallNone']);
  assert.equal(a.call.by, 'ann');
  assert.equal(b.call.by, 'bob');
});

test('whistling again sends the same horse to where you are now', () => {
  const s = setup();
  const at = s.where(s.game.horses[2]);
  const ann = s.player('ann', at.x + 10, at.z);
  s.send(ann, { t: 'whistle' });
  const first = s.game.horses.find((x) => x.call?.by === 'ann');
  s.at(3000);
  ann.state = { ...ann.state, x: ann.state.x + 30 };
  s.send(ann, { t: 'whistle' });
  assert.equal(s.game.horses.filter((x) => x.call?.by === 'ann').length, 1, 'one call per player');
  assert.equal(s.game.horses.find((x) => x.call?.by === 'ann'), first);
});

test('the whistle is heard by players near the whistler only, from where the server has them', () => {
  const s = setup();
  const at = s.where(s.game.horses[0]);
  const ann = s.player('ann', at.x + 10, at.z);
  const near = s.player('near', at.x + 60, at.z);
  const far = s.player('far', at.x + 10 + CALL.hear + 20, at.z);
  s.send(ann, { t: 'whistle', x: 9999, z: 9999 });
  const got = s.heard.get('near').filter((m) => m.t === 'whistle');
  assert.equal(got.length, 1);
  assert.ok(Math.abs(got[0].x - ann.state.x) < 0.11 && Math.abs(got[0].z - ann.state.z) < 0.11, 'the server\'s place, not the page\'s');
  assert.equal(s.heard.get('far').filter((m) => m.t === 'whistle').length, 0);
  assert.equal(s.heard.get('ann').filter((m) => m.t === 'whistle').length, 0, 'the whistler plays it on their own page');
  void near; void far;
});

test('no whistle from a seat, while dead, or inside a home', () => {
  const s = setup();
  const h = s.game.horses[0];
  const at = s.where(h);
  const rider = s.player('rider', at.x + 1, at.z);
  ride(s, rider, h);
  s.send(rider, { t: 'whistle' });
  const dead = s.player('dead', at.x + 3, at.z, { alive: false });
  s.send(dead, { t: 'whistle' });
  assert.ok(s.game.horses.every((x) => !x.call), 'none called');
  // Inside a home: a point of a home's ground band.
  const band = HOMES[0].bands[0];
  const [cx, cz] = band.ring.reduce(([a, b], [x, z]) => [a + x / band.ring.length, b + z / band.ring.length], [0, 0]);
  const y = band.y0 + 0.1;
  assert.ok(homeAt(cx, cz, y), 'the test point lies in the home');
  const inside = s.player('inside', cx, cz);
  inside.state.y = y;
  s.send(inside, { t: 'whistle' });
  assert.deepEqual(s.said(inside), ['horseCallInside']);
  assert.ok(s.game.horses.every((x) => !x.call));
});

test('a whistle out of the first horse\'s earshot: the first is let go, one horse held per player', () => {
  let first = null;
  let second = null;
  // Find a spot where a whistle calls a horse, then one 180 m on where another (not the first) comes.
  outer: for (const h of setup().game.horses) {
    const at = setup().where(h);
    for (const [dx, dz] of [[180, 0], [-180, 0], [0, 180], [0, -180]]) {
      const t = setup();
      const a = t.player('ann', at.x + 5, at.z);
      t.send(a, { t: 'whistle' });
      const f = t.game.horses.find((x) => x.call?.by === 'ann');
      if (!f) continue;
      t.at(3000);
      a.state = { ...a.state, x: a.state.x + dx, z: a.state.z + dz };
      t.send(a, { t: 'whistle' });
      const g = t.game.horses.find((x) => x.call?.by === 'ann');
      if (g && g !== f) [first, second] = [f, g];
      if (first) {
        assert.equal(t.game.horses.filter((x) => x.call?.by === 'ann').length, 1, 'one call per player');
        assert.equal(first.call, null, 'the first is anyone\'s again');
        const bob = t.player('bob', t.where(first).x + 1, t.where(first).z);
        t.send(bob, { t: 'horse', op: 'on', i: first.i });
        assert.equal(first.rider, 'bob');
        break outer;
      }
    }
  }
  assert.ok(first && second, 'a spot with two horses 180 m apart');
});

test('a horse\'s rider is refused a car seat', () => {
  const s = setup();
  const h = s.game.horses[0];
  const rider = s.beside('rider', h, 1);
  ride(s, rider, h);
  const car = s.game.cars.tesla;
  rider.state = { ...rider.state, x: car.x - 1.5, z: car.z, y: car.y };
  s.send(rider, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver ?? null, null);
  assert.equal(h.rider, 'rider');
});

test('a whistle beside a code-locked home never stops the horse inside it, at any height', () => {
  let tried = 0;
  for (const home of HOMES) {
    const b = home.bands[0];
    const q = b.box;
    // Stand on the home's roof height just outside its band box to the east; the target 2 m short lies inside.
    const t = setup();
    const ann = t.player('ann', q[2] + 0.5, (q[1] + q[3]) / 2);
    ann.state.y = home.bands.at(-1).y1 + 0.5;
    t.send(ann, { t: 'whistle' });
    const c = t.game.horses.find((x) => x.call?.by === 'ann')?.call;
    if (!c) continue;
    tried++;
    for (const band of home.bands) assert.equal(homeAt(c.x1, c.z1, (band.y0 + band.y1) / 2), null, `${home.id}: not inside`);
  }
  assert.ok(tried > 0, 'a horse came to at least one home');
});

test('behind the rider: pinned to the horse, carried along, and nothing shot or taken from there', () => {
  const s = setup();
  const h = s.game.horses[0];
  const rider = s.beside('rider', h, 1);
  ride(s, rider, h);
  const sue = s.beside('sue', h, 1.5);
  s.send(sue, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion, 'sue');
  assert.equal(h.rider, 'rider');
  assert.ok(s.game.carSeats.seated('sue'), 'counts as seated');
  // Their own state never moves them: they stay where the horse is.
  s.at(100);
  s.send(sue, { t: 'state', x: h.x + 40, y: sue.state.y, z: h.z, yaw: 1, pitch: 0, armed: true, c: true });
  assert.deepEqual([sue.state.x, sue.state.z], [h.x, h.z]);
  assert.equal(sue.state.yaw, 1, 'looking round stays theirs');
  // The rider's step takes them along.
  s.at(200);
  const x0 = h.x;
  s.send(rider, { t: 'state', x: h.x + 1, y: rider.state.y, z: h.z, yaw: 0, pitch: 0, armed: true, c: true, hy: 1.57, hs: 5, hj: 0 });
  assert.ok(Math.abs(h.x - (x0 + 1)) < 1e-9, 'the horse went a metre');
  assert.deepEqual([sue.state.x, sue.state.z], [h.x, h.z]);
  // A shot from behind the rider is dropped, as from a car's passenger seat.
  const vic = s.player('vic', h.x + 8, h.z + 3);
  sue.nextHit = 0;
  s.send(sue, { t: 'hit', target: 'vic', w: 'pistol', body: 1, head: 0 });
  assert.equal(vic.hp, 100);
  // The same shot from the rider counts (riding and shooting is allowed): the refusal is the seat's, not the place's.
  s.at(1000);
  rider.nextHit = 0;
  s.send(rider, { t: 'hit', target: 'vic', w: 'pistol', body: 1, head: 0 });
  assert.ok(vic.hp < 100, 'the rider\'s shot counted');
  // Nor another seat while there: not a whistle, not a second horse.
  s.send(sue, { t: 'whistle' });
  assert.ok(s.game.horses.every((x) => !x.call));
});

test('two asking to ride behind at once: one gets the seat, the other a no', () => {
  const s = setup();
  const h = s.game.horses[1];
  const rider = s.beside('rider', h, 1);
  ride(s, rider, h);
  const ann = s.beside('ann', h, 1.2);
  const bob = s.beside('bob', h, 1.4);
  s.send(ann, { t: 'horse', op: 'on', i: h.i });
  s.send(bob, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion, 'ann');
  assert.equal(s.nos(bob), 1);
  assert.equal(s.game.horseOf('bob'), null);
});

test('two at a free horse at once: the first in the saddle, the second behind them', () => {
  const s = setup();
  const h = s.game.horses[2];
  const ann = s.beside('ann', h, 1);
  const bob = s.beside('bob', h, 1.3);
  s.send(ann, { t: 'horse', op: 'on', i: h.i });
  bob.state.y = ann.state.y; // at the same ground
  ann.state = { ...ann.state, y: ann.state.y + 1.64 };
  s.send(bob, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.rider, 'ann');
  assert.equal(h.pillion, 'bob');
});

test('refused behind the rider: too far, the horse too fast, a fight in the last 10 s, from a car, and in 300 ms', () => {
  const s = setup();
  const h = s.game.horses[0];
  const rider = s.beside('rider', h, 1);
  ride(s, rider, h);
  const far = s.beside('far', h, 6);
  s.send(far, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion ?? null, null);
  h.speed = 4; // a trot
  const quick = s.beside('quick', h, 1.2);
  s.send(quick, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion ?? null, null);
  h.speed = 0;
  // In a fight: hit someone just now.
  const hot = s.beside('hot', h, 1.2);
  hot.hitAt = s.now() - 2000;
  s.send(hot, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion ?? null, null);
  assert.ok(s.said(hot).includes('heliFight'), 'told why');
  s.at(10_000);
  s.send(hot, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion, 'hot', 'after the 10 s');
  s.send(hot, { t: 'horse', op: 'off' });
  // From a car's seat.
  const car = s.game.cars.tesla;
  const driver = s.player('driver', car.x - 1.5, car.z);
  driver.state.y = car.y;
  s.send(driver, { t: 'car', op: 'in', id: 'tesla' });
  assert.equal(car.driver, 'driver');
  s.send(driver, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion ?? null, null);
  // The 300 ms between seat messages.
  const fast = s.beside('fast', h, 1.2);
  s.send(fast, { t: 'horse', op: 'off' }, false);
  fast.nextCar = s.now() + 300;
  s.send(fast, { t: 'horse', op: 'on', i: h.i }, false);
  assert.equal(h.pillion ?? null, null);
});

test('the rider gets off: the one behind gets off too, beside the horse; the one behind gets off alone', () => {
  const s = setup();
  const h = s.game.horses[0];
  const rider = s.beside('rider', h, 1);
  ride(s, rider, h);
  const sue = s.beside('sue', h, 1.2);
  s.send(sue, { t: 'horse', op: 'on', i: h.i });
  s.send(sue, { t: 'horse', op: 'off' });
  assert.equal(h.pillion, null);
  assert.equal(h.rider, 'rider', 'the rider rides on');
  assert.ok(Math.hypot(sue.state.x - h.x, sue.state.z - h.z) > 0.5, 'beside it, not in it');
  s.at(400);
  s.send(sue, { t: 'horse', op: 'on', i: h.i });
  assert.equal(h.pillion, 'sue');
  s.send(rider, { t: 'horse', op: 'off' });
  assert.equal(h.rider, null);
  assert.equal(h.pillion, null);
  assert.equal(s.game.horseOf('sue'), null);
  assert.ok(Math.hypot(sue.state.x - h.x, sue.state.z - h.z) > 0.5);
  assert.equal(sue.budget, 0.5, 'the budgets start again there');
});

test('the rider dies or leaves: the one behind is off as well', () => {
  const s = setup();
  const h = s.game.horses[0];
  const rider = s.beside('rider', h, 1);
  ride(s, rider, h);
  const sue = s.beside('sue', h, 1.2);
  s.send(sue, { t: 'horse', op: 'on', i: h.i });
  s.game.releaseHorse('rider'); // the path a death, a respawn and a leave all take
  assert.equal(h.pillion, null);
  assert.equal(s.game.horseOf('sue'), null);
});

test('the tick carries who sits behind; an entry from before reads as nobody', () => {
  const h = { i: 0, x: 1, z: 2, yaw: 0, speed: 0, jump: 0, rider: 'ann', parked: false, pillion: 'bob' };
  assert.equal(readHorse([0, 0, ...horseFields(h)]).pillion, 'bob');
  assert.equal(readHorse([0, 0, 1, 2, 0, 0, 0, 'ann', 0]).pillion, null);
  assert.equal(readHorse([0, 0, 1, 2, 0, 0, 0, 'ann', 0, { evil: 1 }]).pillion, null);
});
