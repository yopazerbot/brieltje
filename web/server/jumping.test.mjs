import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readScore } from '../shared/jumping.mjs';
import { makeTerrain } from '../shared/terrain.mjs';
import { ride } from '../shared/testRide.mjs';
import { JumpRide } from '../src/world/jumpRide.ts';
import { Boards } from './boards.mjs';
import { Game } from './game.mjs';
import { jumpBoards, readCourse, UP_MS } from './jumping.mjs';

// Rounds over the jumping course (server/jumping.mjs): the server counts and times them from the horse's places it has;
// nothing a page says is a result, a pole or a time.

const TERRAIN = makeTerrain(JSON.parse(readFileSync(new URL('../shared/terrain.json', import.meta.url), 'utf8')));
const course = readCourse();

function setup() {
  let clock = 1_800_000_000_000;
  Date.now = () => clock;
  const saved = [];
  const store = { addStats: async () => {}, setMeta: async () => {}, saveRaceTime: async (name, key, v) => (saved.push({ name, key, v }), true), racePlace: async () => 1 };
  const game = new Game({ session: () => null, store, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  const all = [], own = new Map();
  game.broadcast = (m) => m.t === 'jumps' && all.push(structuredClone(m));
  game.broadcastThing = () => {};
  game.send = (ws, m) => m.t === 'jumps' && own.get(ws.name)?.push(structuredClone(m));
  game.jumping.clock = () => clock;
  const height = (x, z) => TERRAIN.height(x, z);
  /** A player on horse `i`, standing at (x, z). */
  const rider = (name, i, x, z, extra = {}) => {
    const y = height(x, z);
    const p = {
      ws: { name, OPEN: 1, readyState: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0,
      state: { x, y, z, yaw: 0, pitch: 0, armed: false, flying: false, w: 'pistol', c: true },
      weapons: new Set(['pistol']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: clock,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2, joinTime: clock, ...extra,
    };
    own.set(name, []);
    game.players.set(name, p);
    if (i >= 0) Object.assign(game.horses[i], { x, z, yaw: 0, speed: 0, jump: 0, rider: name, parked: false });
    return p;
  };
  const send = (p, m) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    game.handle(p.ws.name, p, JSON.stringify(m));
  };
  const state = (p, h) => send(p, { t: 'state', x: h.x, y: height(h.x, h.z) + h.jump + 1.64, z: h.z, yaw: 0, pitch: 0, flying: false, c: true, hy: h.yaw, hs: h.speed, hj: h.jump, armed: false, w: 'pistol' });
  return { game, saved, all, own, rider, send, state, at: (ms) => (clock += ms), now: () => clock };
}

/** `p` rides the course by their states only, in the game's own time; `mine`: the round as the server has it. */
function rides(s, p, { size = 0, ...o } = {}) {
  const name = p.ws.name, F = course.fences, start = { x: +(course.start.x - F[0].dx * 6).toFixed(2), z: +(course.start.z - F[0].dz * 6).toFixed(2), yaw: F[0].yaw, speed: 0, jump: 0 };
  s.at(1000);
  s.state(p, start);
  s.at(1000);
  s.send(p, { t: 'jumps', op: 'go', size });
  const r = s.game.jumping.rounds.get(name);
  assert.ok(r, 'a round');
  ride(course, new JumpRide(course), {
    size, down: r.down, next: () => r.next, ...o,
    tell: (was, now, secs) => (s.at(secs * 1000), s.state(p, now), s.game.jumping.rounds.has(name)),
  });
  return { r, end: s.all.findLast((m) => m.op === 'end' && m.by === name) };
}
const AT = [course.start.x - course.fences[0].dx * 6, course.start.z - course.fences[0].dz * 6];

test('a tidy round, ridden through the server\'s own checks: clear, timed by it, on the board', async () => {
  for (const size of [0, 1]) {
    const s = setup(), p = s.rider('ann', 0, ...AT), { end } = rides(s, p, { size });
    assert.ok(end, `an end: ${JSON.stringify(s.all.at(-1))}`);
    assert.deepEqual([end.points, end.clear, end.size], [0, true, size]);
    assert.ok(end.ms > 55_000 && end.ms < 63_000, `${end.ms}`);
    assert.deepEqual(s.all.filter((m) => m.op === 'pole' || m.op === 'stop'), []);
    assert.equal(s.own.get('ann').filter((m) => m.op === 'over').length, 13);
    assert.deepEqual(s.saved.map((v) => [v.name, v.key, readScore(v.v)]), [['ann', jumpBoards(course)[size].key, { points: 0, ms: end.ms }]]);
    await new Promise((ok) => setImmediate(ok));
    assert.deepEqual(s.own.get('ann').at(-1), { t: 'jumps', op: 'best', size, place: 1 });
  }
});

test('a bad rider: every pole and stop is told and counted, and the round still counts', () => {
  const s = setup(), p = s.rider('bob', 1, ...AT), { end } = rides(s, p, { press: () => false });
  assert.equal(end.points, 52 + end.time);
  assert.equal(end.clear, false);
  assert.equal(new Set(s.all.filter((m) => m.op === 'pole').map((m) => parseInt(m.pole, 10))).size, 13);
  assert.equal(readScore(s.saved[0].v).points, end.points);
});

test('a guest rides a round too, and is on no board', () => {
  const s = setup(), p = s.rider('Guest 12', 0, ...AT, { role: 'guest' }), { end } = rides(s, p);
  assert.equal(end.clear, true);
  assert.equal(s.saved.length, 0);
});

test('two at once: each has their own poles and points', () => {
  const s = setup(), a = s.rider('ann', 0, ...AT), b = s.rider('bob', 1, AT[0] - 3, AT[1] - 3);
  s.at(1000);
  s.send(a, { t: 'jumps', op: 'go', size: 1 });
  s.send(b, { t: 'jumps', op: 'go', size: 0 });
  const J = s.game.jumping, f = course.fences[2];
  const trot = (p, jump) => { for (let d = -3; d < 3; d += 0.5) (s.at(100), s.state(p, { x: +(f.x + f.dx * d).toFixed(2), z: +(f.z + f.dz * d).toFixed(2), yaw: f.yaw, speed: 5, jump })); };
  for (const [p, r] of [[a, J.rounds.get('ann')], [b, J.rounds.get('bob')]]) {
    r.t0 = s.now();
    Object.assign(s.game.horses[p === a ? 0 : 1], { x: f.x - f.dx * 3, z: f.z - f.dz * 3 });
    Object.assign(p.state, { x: f.x - f.dx * 3, z: f.z - f.dz * 3 });
    J.at.delete(p.ws.name);
  }
  trot(a, 0);
  assert.deepEqual([J.rounds.get('ann').points, J.rounds.get('ann').down.size, J.rounds.get('bob').points, J.rounds.get('bob').down.size], [4, 2, 0, 0]);
  trot(b, 0);
  assert.equal(J.rounds.get('bob').points, 4);
});

test('who joins in the middle is told of the rounds under way and of every pole that lies there', () => {
  const s = setup(), p = s.rider('ann', 0, ...AT), J = s.game.jumping;
  assert.deepEqual(J.view(), { size: 0, down: [], rounds: [] });
  s.at(1000);
  s.send(p, { t: 'jumps', op: 'go', size: 1 });
  J.rounds.get('ann').down.add('3f');
  J.free.set('1f', s.now() + UP_MS);
  const view = JSON.parse(JSON.stringify(J.view())); // as it goes out
  assert.deepEqual(view, { size: 1, down: ['1f'], rounds: [{ by: 'ann', size: 1, down: ['3f'] }] });
});

test('without a round a pole that is hit falls, and is back up after a while', () => {
  const s = setup(), p = s.rider('ann', 0, ...AT), f = course.fences[1];
  Object.assign(p.state, { x: f.x - f.dx * 3, z: f.z - f.dz * 3 });
  Object.assign(s.game.horses[0], { x: p.state.x, z: p.state.z });
  for (let d = -3; d < 3; d += 0.5) (s.at(100), s.state(p, { x: +(f.x + f.dx * d).toFixed(2), z: +(f.z + f.dz * d).toFixed(2), yaw: f.yaw, speed: 5, jump: 0 }));
  assert.deepEqual(s.all, [{ t: 'jumps', op: 'pole', by: 'ann', pole: '1f' }]);
  s.game.jumping.tick();
  assert.equal(s.game.jumping.free.size, 1);
  s.at(UP_MS);
  s.game.jumping.tick();
  assert.equal(s.game.jumping.free.size, 0);
});

test('who may ask: a rider at the gate or in the ring, nobody else, and nothing but the two words and sizes', () => {
  const s = setup(), J = s.game.jumping, ask = (p, m = { op: 'go', size: 0 }) => (s.at(2000), s.send(p, { t: 'jumps', ...m }), J.rounds.has(p.ws.name));
  const walker = s.rider('wim', -1, ...AT), far = s.rider('far', 0, 0, 100), ann = s.rider('ann', 1, course.gate.x, course.gate.z), behind = s.rider('bea', -1, course.gate.x, course.gate.z);
  s.game.horses[1].pillion = 'bea';
  assert.equal(ask(walker), false);
  assert.deepEqual(s.own.get('wim'), [{ t: 'jumps', op: 'no', code: 'jumpHorse' }]);
  assert.equal(ask(far), false);
  assert.deepEqual(s.own.get('far'), [{ t: 'jumps', op: 'no', code: 'jumpGate' }]);
  assert.equal(ask(behind), false);
  for (const m of [{ op: 'go' }, { op: 'go', size: 2 }, { op: 'go', size: '1' }, { op: 'go', size: null }, { op: 'end', ms: 1000, points: 0 }, { op: 'constructor' }, {}]) assert.equal(ask(ann, m), false, JSON.stringify(m));
  assert.equal(ask(ann, { op: 'go', size: 1, ms: 5, points: -4, next: 13 }), true);
  assert.deepEqual([J.rounds.get('ann').next, J.rounds.get('ann').points, J.rounds.get('ann').t0], [0, 0, null]);
  ann.alive = false;
  J.tick();
  assert.equal(J.rounds.size, 0);
  ann.alive = true;
  s.game.modes.state = { ...s.game.modes.state, kind: 'zombies', phase: 'play' };
  if (s.game.modes.active) assert.equal(ask(ann), false, 'not in a game');
});

test('a flood of asks: one in 400 ms, and refusals are answered now and then only', () => {
  const s = setup(), p = s.rider('ann', 0, course.gate.x, course.gate.z), w = s.rider('wim', -1, ...AT);
  s.at(2000);
  for (let k = 0; k < 30; k++) (s.send(p, { t: 'jumps', op: 'go', size: k % 2 }), s.send(w, { t: 'jumps', op: 'go', size: 0 }), s.at(20));
  assert.equal(s.all.filter((m) => m.op === 'go').length, 2);
  assert.equal(s.own.get('wim').length, 1);
});

test('a hop, another mount or leaving ends the round; a round in too little time is on no board', () => {
  const s = setup(), J = s.game.jumping, p = s.rider('ann', 0, ...AT), go = () => (s.at(1000), s.send(p, { t: 'jumps', op: 'go', size: 0 }), J.rounds.get('ann'));
  const still = () => (s.at(100), s.state(p, { x: +p.state.x.toFixed(2), z: +p.state.z.toFixed(2), yaw: 0, speed: 0, jump: 0 }));
  still();
  go();
  still();
  assert.ok(J.rounds.has('ann'));
  Object.assign(s.game.horses[0], { x: course.end.x, z: course.end.z }); // moved by something else than its rider
  Object.assign(p.state, { x: course.end.x, z: course.end.z });
  still();
  assert.deepEqual(s.all.at(-1), { t: 'jumps', op: 'off', by: 'ann', why: 'left' });
  go();
  s.game.releaseHorse('ann');
  J.tick();
  assert.equal(J.rounds.size, 0);
  Object.assign(s.game.horses[0], { rider: 'ann', x: course.gate.x, z: course.gate.z });
  const r = go();
  Object.assign(r, { t0: s.now(), next: 13, path: 380 });
  J.done('ann', p, r, { ms: 20_000, points: 0, time: 0, clear: true });
  assert.equal(s.saved.length, 0);
  go();
  J.left('ann');
  assert.equal(J.rounds.size, 0);
});

test('the boards show a round as points and a time, and a route as its time alone', async () => {
  const [small] = jumpBoards(course), rows = { [small.key]: [{ username: 'ann', ms: 4_061_250, at: '2026-12-26T10:00:00Z' }], 'foot@1': [{ username: 'bob', ms: 90_000, at: '2026-12-26T10:00:00Z' }] };
  const store = { raceBoard: async (key) => rows[key] ?? [], gnomeBoard: async () => [], gameBoard: async () => [], gnomesOf: async () => [], gamesOf: async () => ({ wins: 0 }), racesOf: async () => [{ route: small.key, ms: 4_061_250 }], racePlace: async () => 3 };
  const b = new Boards(store, { routes: [{ id: 'foot', key: 'foot@1' }, small], gnomeTotal: 0, json: () => {}, readJson: () => {}, known: () => true, log: () => {} });
  const { races } = await b.boards();
  assert.deepEqual(races, { foot: [{ username: 'bob', ms: 90_000, at: '2026-12-26' }], jumps0: [{ username: 'ann', points: 4, ms: 61_250, at: '2026-12-26' }] });
  assert.deepEqual((await b.mineOf('ann')).races, { jumps0: { points: 4, ms: 61_250, place: 3 } });
});
