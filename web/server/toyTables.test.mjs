// The dart boards and the pool table together (server/toyTables.mjs): who may play, from where, how often, and what the others hear.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FAR, PULL_MS, START } from '../shared/darts.mjs';
import { FULL, Pool, TOP, WAY } from '../shared/poolGame.mjs';
import { BOARDS, POOLS, throwSpot } from '../shared/toyPlaces.mjs';
import { ToyTables } from './toyTables.mjs';

const board = BOARDS[0];
const pool = POOLS[0];
/** A game with these players at the line of the first board. */
function setUp(...names) {
  const sent = [];
  const game = {
    players: new Map(), modes: { active: false }, driving: new Set(),
    onFoot(n) { return !this.driving.has(n); },
    send(ws, msg) { sent.push({ to: ws, ...msg }); },
  };
  for (const n of names) {
    const [x, z] = throwSpot(board);
    game.players.set(n, { ws: n, alive: true, state: { x, z, y: board.floor } });
  }
  const toys = new ToyTables(game);
  const say = (n, m, now) => toys.hear(n, game.players.get(n), { t: 'toy', at: board.id, ...m }, now);
  return { game, toys, sent, say, take: () => sent.splice(0) };
}

test('you join, you throw, the server counts and everyone near hears it', () => {
  const { say, take, game } = setUp('ann', 'ben');
  game.players.get('ben').state.x += 20;
  assert.ok(say('ann', { do: 'join' }, 1000));
  assert.deepEqual(take().map((m) => [m.to, m.t, m.at]), [['ann', 'toy', board.id], ['ben', 'toy', board.id]]);
  assert.ok(say('ann', { do: 'dart', x: 0, y: 103 }, 2000));
  const [msg] = take();
  assert.deepEqual(msg.e, ['ann', 0, 103]);
  assert.equal(msg.s.p[0][1], START - 60);
});

test('not from afar, not from a car, not in the air, not when down, not during a game mode', () => {
  const { say, game, take } = setUp('ann');
  const p = game.players.get('ann');
  const no = (why, now) => assert.equal(say('ann', { do: 'join' }, now), false, why);
  p.state.x += 6;
  no('afar', 1000);
  p.state.x -= 6;
  p.state.y += 3;
  no('on the roof', 2000);
  p.state.y -= 3;
  game.driving.add('ann');
  no('driving', 3000);
  game.driving.clear();
  p.state.flying = true;
  no('flying', 4000);
  p.state.flying = false;
  p.alive = false;
  no('down', 5000);
  p.alive = true;
  game.modes.active = true;
  no('a game mode', 6000);
  game.modes.active = false;
  assert.equal(take().length, 0);
  assert.ok(say('ann', { do: 'join' }, 7000));
});

test('a dart must be numbers near the board, on your turn, not too fast', () => {
  const { say, take } = setUp('ann', 'ben');
  assert.equal(say('ann', { do: 'dart', x: 0, y: 0 }, 900), false, 'not playing');
  say('ann', { do: 'join' }, 1000);
  say('ben', { do: 'join' }, 1000);
  take();
  let now = 2000;
  for (const [x, y] of [[NaN, 0], ['1', 2], [0.5, 0], [FAR + 1, 0], [0, -FAR - 1], [Infinity, 0], [null, 0], [[1], 0], [undefined, undefined]]) {
    assert.equal(say('ann', { do: 'dart', x, y }, (now += 500)), false, String([x, y]));
  }
  assert.equal(say('ben', { do: 'dart', x: 0, y: 0 }, now), false, 'not their turn');
  assert.ok(say('ann', { do: 'dart', x: 0, y: 0 }, (now += 500)));
  assert.equal(say('ann', { do: 'dart', x: 0, y: 0 }, now + 100), false, 'too fast');
  assert.ok(say('ann', { do: 'dart', x: 0, y: 0 }, now + 400));
  assert.equal(take().length, 4, 'two darts to two players, nothing for the refused ones');
});

test('messages come no faster than one in 80 ms each', () => {
  const { say } = setUp('ann');
  assert.ok(say('ann', { do: 'join' }, 1000));
  assert.equal(say('ann', { do: 'leave' }, 1040), false);
  assert.ok(say('ann', { do: 'leave' }, 1100));
});

test('a place that is none of ours, the prototype\'s names too', () => {
  const { toys, game } = setUp('ann');
  for (const at of ['nowhere', '__proto__', 'constructor', 'toString', 7, null, {}, undefined]) {
    assert.equal(toys.hear('ann', game.players.get('ann'), { t: 'toy', at, do: 'join' }, 1e6), false);
  }
});

test('the darts come out after a while; the turn goes round', () => {
  const { say, toys, take } = setUp('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  say('ben', { do: 'join' }, 1000);
  for (const t of [2000, 2400, 2800]) assert.ok(say('ann', { do: 'dart', x: 10, y: 60 }, t));
  take();
  toys.tick(2800 + PULL_MS - 1);
  assert.equal(take().filter((m) => m.s.d.length === 0).length, 0);
  toys.tick(2800 + PULL_MS);
  const [m] = take();
  assert.deepEqual([m.s.t, m.s.d, m.s.u], [1, [], 0]);
});

test('who walks off, drives off, sleeps or leaves is out; the other plays on', () => {
  const { say, toys, take, game } = setUp('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  say('ben', { do: 'join' }, 1000);
  take();
  game.players.get('ben').state.x += 8;
  toys.tick(1050);
  assert.deepEqual(take()[0].s.p.map((p) => p[0]), ['ann']);
  toys.tick(1000 + 61_000);
  assert.deepEqual(take()[0].s.p, [], 'a minute without a dart');
  assert.ok(say('ann', { do: 'join' }, 70_000));
  game.players.delete('ann');
  toys.tick(70_050);
  assert.equal(toys.tables.get(board.id).game.players.length, 0);
});

test('who comes near later hears how it stands, once', () => {
  const { say, toys, take, game } = setUp('ann', 'cas');
  const cas = game.players.get('cas');
  cas.state.x += 200;
  say('ann', { do: 'join' }, 1000);
  assert.equal(take().filter((m) => m.to === 'cas').length, 0);
  cas.state.x -= 190;
  for (let t = 1000; t < 4000; t += 50) toys.tick(t);
  assert.equal(take().filter((m) => m.to === 'cas').length, 1);
});

/** The same, round the pool table. */
function atPool(...names) {
  const g = setUp(...names);
  names.forEach((n, i) => Object.assign(g.game.players.get(n).state, { x: pool.x + (i ? 1.4 : -1.4), z: pool.z, y: pool.floor }));
  return { ...g, say: (n, m, now) => g.toys.hear(n, g.game.players.get(n), { t: 'toy', at: pool.id, ...m }, now) };
}
const straight = { do: 'shot', x: WAY, y: -400, v: 700, top: 0 };

test('pool: the server rolls the balls itself and tells everyone the shot and how they lie then', () => {
  const { say, take, toys } = atPool('ann', 'ben');
  assert.ok(say('ann', { do: 'join' }, 1000));
  take();
  const before = structuredClone(toys.tables.get(pool.id).game.balls);
  assert.equal(say('ann', { ...straight, b: [[1, 2]], s: { p: [['ann', 0, 15, 9]] } }, 2000), true, 'what else a page says is not looked at');
  const heard = take();
  assert.deepEqual(heard.map((m) => m.to), ['ann', 'ben']);
  assert.deepEqual(heard[0].e, ['ann', WAY, -400, 700, 0]);
  const g = Pool.read(heard[0].s);
  assert.equal(g.players[0].shots, 1 + (g.scratch ? 1 : 0));
  assert.ok(g.balls.some((b, i) => Math.hypot(b.x - before[i].x, b.y - before[i].y) > 0.1), 'the rack is broken');
});

test('pool: one shot at a time, by whose turn it is, from by the table', () => {
  const { say, take, toys, game } = atPool('ann', 'ben');
  assert.equal(say('ann', straight, 900), false, 'not playing');
  say('ann', { do: 'join' }, 1000);
  say('ben', { do: 'join' }, 1000);
  assert.equal(say('ben', straight, 2000), false, 'not their turn');
  game.players.get('ann').state.x -= 3;
  assert.equal(say('ann', straight, 3000), false, 'across the room');
  game.players.get('ann').state.x += 3;
  take();
  assert.ok(say('ann', { ...straight, v: 200 }, 4000));
  assert.equal(say('ann', straight, 4500), false, 'the balls still roll');
  assert.equal(say('ben', straight, 4500), false, 'for the other one too');
  assert.equal(take().length, 2);
  for (let t = 4500; t < 60_000; t += 50) toys.tick(t);
  const table = toys.tables.get(pool.id).game;
  assert.ok(table.shooter);
  assert.ok(say(table.shooter, straight, 60_000));
});

test('pool: made-up numbers are no shot', () => {
  const { say, take } = atPool('ann');
  say('ann', { do: 'join' }, 1000);
  take();
  let now = 2000;
  for (const m of [{ x: WAY + 1 }, { x: 0, y: 0 }, { x: 0.5 }, { x: '9000' }, { x: NaN }, { y: Infinity }, { v: 0 }, { v: -5 }, { v: FULL + 1 }, { v: 1e9 }, { v: null }, { top: TOP + 1 }, { top: 0.3 }, { top: undefined }, { x: [1], y: {} }]) {
    assert.equal(say('ann', { ...straight, ...m }, (now += 500)), false, JSON.stringify(m));
  }
  assert.equal(say('ann', { do: 'dart', x: 0, y: 0 }, (now += 500)), false, 'no dart at the pool table');
  assert.equal(take().length, 0);
  assert.ok(say('ann', straight, (now += 500)));
});

test('pool: with two, whoever thinks for a minute and a half is out; alone you may think', () => {
  const { say, toys } = atPool('ann', 'ben');
  const table = toys.tables.get(pool.id).game;
  say('ann', { do: 'join' }, 1000);
  toys.tick(200_000);
  assert.deepEqual(table.players.map((p) => p.name), ['ann']);
  say('ben', { do: 'join' }, 201_000);
  toys.tick(290_000);
  assert.equal(table.players.length, 2);
  toys.tick(292_000);
  assert.deepEqual(table.players.map((p) => p.name), ['ben'], 'it was ann\'s turn');
});
