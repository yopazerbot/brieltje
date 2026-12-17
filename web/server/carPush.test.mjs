import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { PUSH } from './carPush.mjs';
import { homeAt } from '../shared/homes.mjs';
import { boxesOverlap } from '../shared/parking.mjs';
import { onRoute, poseAt, scheduled, STREET } from '../shared/streetCars.mjs';

// Cars that push each other, decided by the server (server/carPush.mjs): what a real crash does, and what a changed page
// can't do with a forged one. A fake clock drives the wall clock and the server's own.

let T = 1_000_000;
const BASE = 1_950_000_000_000;
Date.now = () => BASE + T;
performance.now = () => T;
const TICK = 50;

function setup() {
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {}, clearCars: async () => {}, deleteCar: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const all = [], told = [];
  game.broadcast = (m) => all.push(structuredClone(m));
  game.broadcastHome = (m) => all.push(structuredClone(m));
  game.send = (ws, m) => told.push({ to: ws?.name, ...structuredClone(m) });
  game.stampState = () => {};
  const { streetCars: street, carPush: push } = game;
  const ground = (x, z) => street.env.ground(x, z);
  const player = (name, at) => {
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y ?? ground(at.x, at.z), z: at.z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: Date.now(), msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: Date.now(),
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2,
    };
    game.players.set(name, p);
    return p;
  };
  /** `name` at the wheel of `car`, driven for 700 ms in a straight line at `v` m/s to (x, z). */
  const drive = (name, car, x, z, yaw, v) => {
    const p = game.players.get(name) ?? player(name, { x, z });
    car.driver = name;
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
    for (let t = 700; t >= 0; t -= 35) {
      T += 35;
      Object.assign(car, { x: x - (fx * v * t) / 1000, z: z - (fz * v * t) / 1000, yaw, y: ground(x, z) });
      Object.assign(p.state, { x: car.x, y: car.y, z: car.z });
      game.carSmash.moved(name, car, Date.now());
    }
    game.carSmash.hits.clear(); // (the drive up to it is not what is asked here)
    return p;
  };
  const send = (name, m) => {
    const p = game.players.get(name);
    Object.assign(p, { window: Date.now(), msgs: 0, states: 0, others: 0 });
    game.handle(name, p, JSON.stringify(m));
  };
  /** The car's own word of a crash now. */
  const word = (car, id, v, more = {}) => ({ t: 'ram', id, x: car.x, z: car.z, yaw: car.yaw, vx: -Math.sin(car.yaw) * v, vz: -Math.cos(car.yaw) * v, w: 0, y: car.y, ...more });
  const ticks = (ms) => {
    for (let t = 0; t < ms; t += TICK) {
      T += TICK;
      push.tick(Date.now());
    }
  };
  /** Where a Tesla's nose touches box `c` ({ x, z, yaw }, half as long as `halfL`) coming along `yaw` from behind it. */
  const behind = (c, halfL, extra = 0.1) => ({ x: c.x + Math.sin(c.yaw) * (halfL + 2.395 + extra), z: c.z + Math.cos(c.yaw) * (halfL + 2.395 + extra) });
  push.tick(Date.now());
  return { game, street, push, all, told, player, drive, send, word, ticks, behind, ground, tesla: game.cars.tesla };
}

const ROAD = { x: 40, z: 22.5, yaw: Math.PI / 2 };
/** The Model 3 parked on the road, the Tesla come up behind it. */
function onRoad(v = 10) {
  const s = setup();
  const other = s.game.cars.model3;
  Object.assign(other, { ...ROAD, y: s.ground(ROAD.x, ROAD.z) });
  const at = s.behind(ROAD, 2.36);
  s.drive('ann', s.tesla, at.x, at.z, ROAD.yaw, v);
  s.told.length = s.all.length = 0;
  return { ...s, other };
}

test('a parked car hit from behind is pushed, slides on and rests; dented, and every tick carries its place', () => {
  const { game, push, send, word, ticks, tesla, other, all, told } = onRoad(10);
  send('ann', word(tesla, 'model3', 10));
  assert.equal(told.length, 0);
  assert.ok(push.bodies.has('model3'));
  game.carAt.model3 = 0;
  ticks(200);
  assert.ok(other.x < ROAD.x - 0.8 && game.carAt.model3 > 0, `${other.x}`);
  ticks(8000);
  assert.ok(!push.bodies.size && other.x < ROAD.x - 3 && other.x > ROAD.x - 14, `${other.x}`);
  assert.ok(Math.abs(other.y - push.env.ground(other.x, other.z)) < 0.02);
  assert.ok(other.dm?.some((d) => d > 0) && all.some((m) => m.t === 'car' && m.car.id === 'model3'));
});

test('light touch, hard knock; a big claim from a slow car counts only as fast as the server saw it', () => {
  const far = (v, claim) => {
    const { send, word, ticks, tesla, other } = onRoad(v);
    send('ann', word(tesla, 'model3', claim));
    ticks(9000);
    return Math.hypot(ROAD.x - other.x, ROAD.z - other.z);
  };
  const [touch, knock, lie, still] = [far(1.5, 1.5), far(10, 10), far(1.5, 50), far(0, 50)];
  assert.ok(touch > 0.02 && touch < 0.6, `${touch}`);
  assert.ok(knock > 4);
  assert.ok(lie < 1.5, `${lie}`);
  assert.ok(still < 0.8, `${still}`);
});

test('forged rams move nothing: far off, not driving, dead, in a match, bad numbers, odd ids, over and over', () => {
  const s = onRoad(10);
  const { game, push, send, word, tesla, other, told, player, ticks } = s;
  const good = word(tesla, 'model3', 10);
  const none = (what, m, name = 'ann') => {
    T += 2000;
    for (const p of s.game.carSmash.trails.get('tesla').points) p.t += 2000;
    send(name, m);
    assert.ok(!push.bodies.size && other.x === ROAD.x && other.z === ROAD.z, what);
  };
  for (const [k, v] of [['x', 'a'], ['z', null], ['yaw', {}], ['vx', [5]], ['vz', undefined], ['w', '1e9']]) none(`${k} = ${v}`, { ...good, [k]: v });
  for (const id of ['__proto__', 'constructor', 'tesla', 'nope', 7, null, 'sp9999', 'st9999', 'x'.repeat(5000)]) none(`id ${String(id).slice(0, 12)}`, { ...good, id });
  none('a place the car never was', { ...good, x: good.x + 6 });
  none('turned another way', { ...good, yaw: good.yaw + 1.5 });
  player('bob', { x: ROAD.x, z: ROAD.z + 3 });
  none('on foot', good, 'bob');
  tesla.passenger = 'bob';
  none('a passenger', good, 'bob');
  tesla.passenger = null;
  game.players.get('ann').alive = false;
  none('dead', good);
  game.players.get('ann').alive = true;
  other.x += 9;
  send('ann', good);
  assert.ok(!push.bodies.size, 'not touching it');
  other.x = ROAD.x;
  const flag = Object.getOwnPropertyDescriptor(game.modes, 'flag');
  Object.defineProperty(game.modes, 'flag', { value: {}, configurable: true });
  none('during Steal the flag', good);
  if (flag) Object.defineProperty(game.modes, 'flag', flag);
  else delete game.modes.flag;
  assert.ok(told.filter((m) => m.t === 'ram' && m.no).length > 5, 'and the page is told, so it puts its own picture right');
  // A flood: one in PUSH.again ms counts, and no more than PUSH.burst a second.
  T += 2000;
  for (const p of game.carSmash.trails.get('tesla').points) p.t += 2000;
  const n = told.length;
  for (let i = 0; i < 30; i++) send('ann', good);
  assert.equal(told.length - n, 29);
  ticks(9000);
  assert.ok(Math.abs(other.x - ROAD.x) < 14);
});

test('the village\'s parked car: into the game as it is hit, still to take after, home in the end; a late joiner is told', () => {
  const s = setup();
  const { game, street, push, send, word, ticks, drive, tesla, behind, all } = s;
  // One with room ahead.
  let n = -1;
  for (const [i, c] of street.parked.entries()) {
    if (homeAt(c.x, c.z, s.ground(c.x, c.z) + 0.5)) continue;
    const spec = street.env.carSpec(c);
    const at = behind(c, spec.length / 2);
    drive('ann', tesla, at.x, at.z, c.yaw, 9);
    send('ann', word(tesla, `sp${i}`, 9));
    if (push.bodies.size) ticks(3000);
    const car = game.cars[`sp${i}`];
    if (car && Math.hypot(car.x - c.x, car.z - c.z) > 2) {
      n = i;
      break;
    }
    if (car) street.back(car);
    T += 1000;
  }
  assert.ok(n >= 0);
  const id = `sp${n}`, car = game.cars[id];
  assert.ok(car.street === 1 && car.driver === null && all.some((m) => m.t === 'teslas' && m.list.some((c) => c.id === id)));
  assert.ok(!street.stands(n), 'no longer on its parking place');
  assert.ok(car.dm?.some((d) => d), 'dented');
  assert.ok(game.placedList().some((c) => c.id === id && c.x === car.x), 'in what a late joiner is sent');
  game.players.delete('ann');
  Object.assign(tesla, { driver: null, x: 0, z: 0 });
  // Somebody takes it where it ended up.
  const bob = s.player('bob', { x: car.x - Math.cos(car.yaw) * 1.5, z: car.z + Math.sin(car.yaw) * 1.5, y: car.y });
  send('bob', { t: 'car', op: 'in', id });
  assert.equal(car.driver, 'bob');
  game.releaseCar('bob');
  bob.state.x += 200;
  street.tick(Date.now());
  T += STREET.idle + 1000;
  street.tick(Date.now());
  assert.ok(!game.cars[id]);
});

test('every parked car rammed hard from four sides: never in a wall, a home, the water or a portal, and nearly all move', () => {
  const s = setup();
  const { game, street, push, ticks, send, word, drive, tesla } = s;
  const { solids, inside } = push.env;
  let moved = 0, stuck = 0, all = 0;
  for (const [i, c] of street.parked.entries()) {
    for (const side of [0, 1, 2, 3]) {
      const spec = street.env.carSpec(c);
      const yaw = c.yaw + (side * Math.PI) / 2 + 0.2;
      const half = side % 2 ? spec.width / 2 : spec.length / 2;
      const back = half + 2.395 + 0.35;
      const x = c.x + Math.sin(yaw) * back, z = c.z + Math.cos(yaw) * back;
      drive('ann', tesla, x, z, yaw, 18);
      send('ann', word(tesla, `sp${i}`, 18, { y: undefined }));
      const car = game.cars[`sp${i}`];
      if (!car) continue;
      all++;
      const b0 = push.bodies.get(car.id);
      Object.assign(tesla, { x: 0, z: 0 });
      game.players.get('ann').state.x = 0;
      ticks(9000);
      assert.ok(!push.bodies.size);
      const d = Math.hypot(car.x - c.x, car.z - c.z);
      if (d > 1) moved++;
      if (d < 0.05) stuck++;
      const h = spec.height, k = b0.fit.k;
      assert.ok(!k || solids.boxFree(car.x, car.z, car.yaw, (spec.length / 2) * k, (spec.width / 2) * k, car.y + 0.6, car.y + h), `sp${i} in a wall`);
      assert.ok(!homeAt(car.x, car.z, car.y + 0.5));
      assert.ok(d < 0.05 || inside.boxFree(car.x, car.z, car.yaw, spec.length / 2, spec.width / 2, 0, 1));
      if (!b0.fit.wet) assert.ok(!push.wet({ x: car.x, z: car.z, yaw: car.yaw, hl: spec.length / 2, hw: spec.width / 2 }, game.bikeHits.dips));
      for (const o of street.out()) street.back(o);
    }
  }
  assert.ok(all > 250 && moved > all * 0.6 && stuck < all * 0.1, JSON.stringify({ all, moved, stuck }));
});

test('one of the traffic: only where its timetable has it, only for a real knock; it skids to rest and never blocks the road for good', () => {
  const s = setup();
  const { game, street, push, send, word, ticks, drive, tesla } = s;
  const find = () => {
    for (const [k, t] of street.traffic.entries()) {
      const at = scheduled(t.route, t.phase, (Date.now() + 735) / 1000);
      if (!at || at.s < 20 || at.v < 4) continue;
      const pose = poseAt(t.route.legs[at.leg], at.s);
      if (homeAt(pose.x, pose.z, s.ground(pose.x, pose.z) + 0.5) || Math.hypot(pose.x, pose.z) < 100) continue;
      return { k, at, pose, spec: street.env.carSpec({ kind: t.kind }) };
    }
    return null;
  };
  const f = find();
  // Head on: the Tesla comes the other way.
  const yaw = f.pose.yaw + Math.PI;
  const d = f.spec.length / 2 + 2.395 + 0.1;
  drive('ann', tesla, f.pose.x - Math.sin(f.pose.yaw) * d, f.pose.z - Math.cos(f.pose.yaw) * d, yaw, 10);
  const m = word(tesla, `st${f.k}`, 10, { leg: f.at.leg, s: f.at.s, v: f.at.v });
  for (const [what, bad] of [['ahead of itself', { s: f.at.s + 60 }], ['another leg', { leg: 99 }], ['no leg', { leg: '0' }], ['no speed', { v: 'fast' }], ['backwards', { v: -5 }]]) {
    send('ann', { ...m, ...bad });
    assert.ok(!game.cars[m.id], what);
    game.players.get('ann').rams = [];
  }
  send('ann', m);
  const car = game.cars[m.id];
  assert.ok(car && car.driver === null && push.bodies.get(m.id).held);
  ticks(9000);
  assert.ok(!push.bodies.size);
  const lane = street.inLane(car);
  assert.equal(lane, onRoute(street.traffic.map((t) => t.route), car.x, car.z));
  // Left in the lane with somebody 30 m off: gone well inside the two minutes.
  Object.assign(car, { x: f.pose.x, z: f.pose.z });
  assert.ok(street.inLane(car));
  Object.assign(game.players.get('ann').state, { x: car.x + 30, z: car.z });
  street.tick(Date.now());
  T += STREET.lane - 5000;
  street.tick(Date.now());
  assert.ok(game.cars[m.id]);
  T += 6000;
  street.tick(Date.now());
  assert.ok(!game.cars[m.id]);
  // A mere brush: it stays the traffic's.
  T += 1000;
  const g = find();
  drive('ann', tesla, g.pose.x + Math.sin(g.pose.yaw) * (g.spec.length / 2 + 2.5), g.pose.z + Math.cos(g.pose.yaw) * (g.spec.length / 2 + 2.5), g.pose.yaw, g.at.v + 1);
  send('ann', word(tesla, `st${g.k}`, g.at.v + 1, { leg: g.at.leg, s: g.at.s, v: g.at.v }));
  assert.ok(!game.cars[`st${g.k}`]);
});

test('two players\' cars: the other one gets its half once, whoever tells it, and never more than the server saw', () => {
  const s = onRoad(12);
  const { game, send, word, tesla, other, told, drive } = s;
  const bob = s.player('bob', ROAD);
  drive('bob', other, ROAD.x, ROAD.z, ROAD.yaw, 0);
  T -= 735;
  const seen = { ox: other.x, oz: other.z, oyaw: other.yaw };
  send('ann', word(tesla, 'model3', 12, seen));
  const got = told.filter((m) => m.t === 'shove');
  assert.equal(got.length, 1);
  assert.equal(got[0].to, 'bob');
  assert.ok(got[0].dx < -5 && got[0].dx > -14 && Math.abs(got[0].dz) < 1 && got[0].by === 'tesla', JSON.stringify(got[0]));
  assert.equal(other.x, ROAD.x, 'his page moves his car, not the server');
  // His own page tells of the same crash a moment later: counted once. And hers again at once too.
  T += 120;
  send('bob', word(other, 'tesla', 0, { ox: tesla.x, oz: tesla.z, oyaw: tesla.yaw }));
  send('ann', word(tesla, 'model3', 12, seen));
  assert.equal(told.filter((m) => m.t === 'shove').length, 1);
  // Claims about where his car is are held to where it was.
  T += 1000;
  send('ann', word(tesla, 'model3', 12, { ox: other.x - 8, oz: other.z, oyaw: other.yaw }));
  send('ann', word(tesla, 'model3', 12));
  assert.equal(told.filter((m) => m.t === 'shove').length, 1);
  assert.ok(bob.hp === 100);
});

test('a row of parked cars: the first knocks on the second; somebody on foot stops it', () => {
  const { game, send, word, ticks, tesla, other, ground, player } = onRoad(14);
  const next = game.cars.churchY;
  Object.assign(next, { x: ROAD.x - 5.2, z: ROAD.z, yaw: ROAD.yaw, y: ground(ROAD.x - 5.2, ROAD.z) });
  send('ann', word(tesla, 'model3', 14));
  ticks(9000);
  assert.ok(next.x < ROAD.x - 6 && other.x < ROAD.x - 0.4, `${next.x} ${other.x}`);
  const box = (c, l, w) => ({ x: c.x, z: c.z, yaw: c.yaw, halfL: l - 0.03, halfW: w - 0.03 });
  assert.ok(!boxesOverlap(box(next, 2.395, 0.96), box(other, 2.36, 0.925)));

  const s = onRoad(14);
  s.player('cat', { x: ROAD.x - 3.6, z: ROAD.z });
  s.send('ann', s.word(s.tesla, 'model3', 14));
  s.ticks(5000);
  assert.ok(s.other.x > ROAD.x - 1.1, `${s.other.x}`);
  assert.equal(s.game.players.get('cat').hp, 100);
});

test('a car somebody gets into stops being pushed; the numbers stay sane', () => {
  const { send, word, ticks, tesla, other, push } = onRoad(10);
  send('ann', word(tesla, 'model3', 10));
  ticks(100);
  other.driver = 'bob';
  ticks(100);
  assert.ok(!push.bodies.size);
  for (const k of ['x', 'y', 'z', 'yaw']) assert.ok(Number.isFinite(other[k]));
  assert.ok(PUSH.burst * 2 < 40, 'the flood guard of every message stands over it');
});

test('a claimed place on the far side of a wall from where the server had the car moves nothing', () => {
  const run = (wall) => {
    const { send, word, ticks, tesla, other, push } = onRoad(10);
    // A thin wall along the road, between the Tesla and a place 1.5 m to its side, which still touches the parked car.
    const zw = tesla.z + 0.7;
    const solid = push.env.solids.boxFree;
    if (wall) {
      push.env.solids = {
        ...push.env.solids,
        boxFree(cx, cz, yaw, hl, hw, y0, y1) {
          const f = [-Math.sin(yaw), -Math.cos(yaw)], r = [f[1], -f[0]];
          const zs = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => cz + f[1] * hl * u + r[1] * hw * v);
          return Math.min(...zs) < zw && Math.max(...zs) > zw ? false : solid.call(this, cx, cz, yaw, hl, hw, y0, y1);
        },
      };
    }
    send('ann', word(tesla, 'model3', 10, { z: tesla.z + 1.5 }));
    ticks(6000);
    return Math.hypot(ROAD.x - other.x, ROAD.z - other.z);
  };
  assert.ok(run(false) > 2, 'the same claim without the wall pushes it');
  assert.equal(run(true), 0);
});
