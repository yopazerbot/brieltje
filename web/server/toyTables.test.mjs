// The dart boards, the pool table, the table football, the drums, the keyboard, the party's switch and its dance floor together (server/toyTables.mjs): who may play, from where, how often, and what the others hear.
import assert from 'node:assert/strict';
import test from 'node:test';
import { AGAIN_MS, FAR, OVER_MS, PULL_MS, START } from '../shared/darts.mjs';
import { Kicker, OWN, RODS, SLIDE, SPIN, WRAP } from '../shared/kicker.mjs';
import { DANCERS, DANCES } from '../shared/danceFloor.mjs';
import { PARTY_MS, PULL_MS as PULL } from '../shared/party.mjs';
import { ALL, FLOOR, GUESTS, HOLD, onFloor } from '../shared/partyGuests.mjs';
import { FULL, Pool, TOP, WAY } from '../shared/poolGame.mjs';
import { REGULAR } from '../shared/regular.mjs';
import { BOARDS, DRUMS, KEYBOARDS, KICKERS, POOLS, SWITCHES, throwSpot } from '../shared/toyPlaces.mjs';
import { ToyTables } from './toyTables.mjs';

const board = BOARDS[0];
const pool = POOLS[0];
const kicker = KICKERS[0];
const drums = DRUMS[0];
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

test('a game that is won: another one when a player asks for it, and half a minute later the place is free', () => {
  const { say, toys, take } = setUp('ann', 'ben', 'cas');
  const game = toys.tables.get(board.id).game;
  say('ann', { do: 'join' }, 1000);
  say('ben', { do: 'join' }, 1000);
  assert.ok(say('ann', { do: 'join' }, 1500));
  assert.deepEqual(take().at(-1).s.p.map((p) => p[1]), [START, START], 'joined twice: only how it stands');
  assert.ok(say('ann', { do: 'dart', x: 10, y: 60 }, 2000));
  say('ann', { do: 'join' }, 2100);
  assert.equal(game.stuck.length, 1, 'no new game in the middle of one');
  game.players[0].left = 20;
  assert.ok(say('ann', { do: 'dart', x: 0, y: 60 }, 3000));
  assert.equal(game.winner, 'ann');
  say('ann', { do: 'join' }, 3000 + AGAIN_MS - 100);
  assert.equal(game.winner, 'ann', 'not at once');
  assert.equal(say('cas', { do: 'join' }, 3000 + AGAIN_MS), false, 'nor by a third');
  assert.equal(game.winner, 'ann');
  take();
  assert.ok(say('ben', { do: 'join' }, 3000 + AGAIN_MS));
  assert.deepEqual([game.winner, game.thrower, game.players[0].left, game.players[0].won], ['', 'ben', START, 1]);
  assert.equal(take().length, 3, 'everyone near hears it');
  game.players[1].left = 20;
  assert.ok(say('ben', { do: 'dart', x: 0, y: 60 }, 9000));
  toys.tick(9000 + OVER_MS - 1);
  assert.equal(game.players.length, 2);
  toys.tick(9000 + OVER_MS);
  assert.equal(game.players.length, 0, 'nobody holds the board after a game');
});

/** The same, at the table football: the first on red's side, the second on blue's. */
function atKicker(...names) {
  const g = setUp(...names);
  const c = Math.cos(kicker.yaw), s = Math.sin(kicker.yaw);
  names.forEach((n, i) => {
    const across = [0.96, -0.96, 1.6][i];
    Object.assign(g.game.players.get(n).state, { x: kicker.x + across * s, z: kicker.z + across * c, y: kicker.floor });
  });
  const say = (n, m, now) => g.toys.hear(n, g.game.players.get(n), { t: 'toy', at: kicker.id, ...m }, now);
  const table = g.toys.tables.get(kicker.id).game;
  /** `ms` of the server's ticks from `from` on, `each` before every one of them */
  const run = (from, ms, each) => {
    for (let t = from; t < from + ms; t += 50) {
      each?.(t);
      g.toys.tick(t);
    }
    return from + ms;
  };
  return { ...g, say, table, run };
}
/** Hands that push `by` a frame and turn to `turn`, as a page sends them: six frames at a time, eight ahead. */
const hands = (table, by, turn, n = 6) => {
  const f = table.f + 8 + n;
  return { do: 'rods', f, v: Array.from({ length: n }, (_, i) => [(((f - n + 1 + i) * by) % WRAP + WRAP) % WRAP, turn, 0, 0]).flat() };
};

test('table football: the side you stand on, or the other one when it is taken; two play', () => {
  const { say, take, table } = atKicker('ann', 'ben', 'cas');
  assert.ok(say('ben', { do: 'join' }, 1000));
  assert.deepEqual(table.state().p, [['ben', 1]], 'blue, by where the server has them');
  assert.ok(say('cas', { do: 'join', side: 1 }, 1000));
  assert.deepEqual(table.state().p, [['ben', 1], ['cas', 0]]);
  assert.equal(say('ann', { do: 'join' }, 1000), false, 'full');
  assert.deepEqual(take().at(-1).s.p, [['ben', 1], ['cas', 0]]);
});

test('table football: what moves goes to whoever sees it, every tick, not to a page that is behind', () => {
  const { say, take, run, game } = atKicker('ann', 'ben', 'cas');
  run(500, 500);
  assert.equal(take().length, 0, 'nobody plays: not a word');
  game.players.get('ben').state.x += 20;
  game.players.get('cas').behind = true;
  say('ann', { do: 'join' }, 1000);
  take();
  run(1050, 1000);
  const heard = take().filter((m) => m.k);
  assert.ok(heard.length > 15 && heard.length <= 20);
  assert.ok(heard.every((m) => m.to === 'ann' && Kicker.read(m.k)));
});

test('table football: hands slide and turn no faster than a hand can, and only your own rods', () => {
  const { say, run, table } = atKicker('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  say('ben', { do: 'join' }, 1000);
  let was = [...table.w.s], turned = [...table.w.a];
  run(1100, 3000, () => {
    say('ann', hands(table, 9000, 1700), 5000);
    for (let i = 0; i < 8; i++) {
      assert.ok(Math.abs(table.w.s[i] - was[i]) <= 24 * SLIDE + 1e-9);
      assert.ok(Math.abs(table.w.a[i] - turned[i]) <= 24 * SPIN + 1e-9);
      assert.ok(Math.abs(table.w.s[i]) <= RODS[i].travel);
    }
    was = [...table.w.s];
    turned = [...table.w.a];
  });
  assert.ok(OWN[1].every((i) => table.w.s[i] === 0), "ben's rods stay where they are");
});

test('table football: made-up numbers move nothing; nor do moves of someone who does not play', () => {
  const { say, table, run } = atKicker('ann', 'ben');
  assert.equal(say('ann', hands(table, 5, 100), 900), false, 'not playing');
  say('ann', { do: 'join' }, 1000);
  assert.equal(say('ben', hands(table, 5, 100), 1000), false);
  run(1050, 200);
  const good = hands(table, 5, 100);
  let now = 2000;
  for (const m of [{ f: -1 }, { f: 1.5 }, { f: '60' }, { f: table.f + 9999 }, { v: [] }, { v: [1] }, { v: [1, 2, 3] }, { v: [1, 2, 3, 4, 5] }, { v: new Array(68).fill(0) }, { v: 'abcd' }, { v: null }, { v: [WRAP, 0, 0, 0] }, { v: [0, 0, -1, 0] }, { v: [0.5, 0, 0, 0] }, { v: [0, 1701, 0, 0] }, { v: [0, 0, 0, -1701] }, { v: [0, NaN, 0, 0] }, { v: [{}, [], 0, 0] }, { v: ['5', 0, 0, 0] }]) {
    assert.equal(say('ann', { ...good, ...m }, (now += 500)), false, JSON.stringify(m));
  }
  assert.equal(say('ann', { do: 'shot', x: WAY, y: 0, v: 100, top: 0 }, (now += 500)), false, 'no cue here');
  assert.equal(say('ann', { do: 'dart', x: 0, y: 0 }, (now += 500)), false, 'nor darts');
  assert.ok(say('ann', good, (now += 500)));
});

test('table football: moves come 24 a second at most, a dozen at once after a hitch', () => {
  const { say, table } = atKicker('ann');
  say('ann', { do: 'join' }, 1000);
  let took = 0;
  for (let i = 0; i < 60; i++) took += say('ann', hands(table, 1, 0), 2000) ? 1 : 0;
  assert.equal(took, 12);
  took = 0;
  for (let i = 0; i < 1000; i++) took += say('ann', hands(table, 1, 0), 2000 + i * 5) ? 1 : 0;
  assert.ok(took >= 118 && took <= 121, String(took));
  assert.equal(say('ann', hands(table, 1, 0), 1000), false, 'a clock set back gives none for free');
});

test('table football: who walks off or takes the hands off the rods is out', () => {
  const { say, table, run, game, take } = atKicker('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  say('ben', { do: 'join' }, 1000);
  let n = 0;
  const now = run(1050, 58_000, (t) => say('ann', hands(table, ++n % 2, 0), t));
  assert.equal(table.players.length, 2);
  take();
  const later = run(now, 4000, (t) => say('ann', hands(table, ++n % 2, 0), t));
  assert.deepEqual(table.state().p, [['ann', 0]], 'ben has not moved for a minute');
  assert.deepEqual(take().find((m) => m.s).s.p, [['ann', 0]]);
  game.players.get('ann').state.x += 4;
  run(later, 100);
  assert.equal(table.players.length, 0);
});

test('table football: alone the café plays, as well as asked', () => {
  const { say, table, run } = atKicker('ann');
  let now = 1000;
  for (const [l, level] of [[10, 1], [0, 0], [3, 0.3]]) {
    assert.ok(say('ann', { do: 'join', l }, (now += 100)));
    assert.ok(Math.abs(table.level - level) < 1e-9);
    assert.ok(say('ann', { do: 'leave' }, (now += 100)));
  }
  for (const l of [11, -1, 0.5, '9', null, 1e9, [3]]) {
    assert.ok(say('ann', { do: 'join', l }, (now += 100)));
    assert.equal(table.level, 0.3, 'what is no level changes nothing');
    assert.ok(say('ann', { do: 'leave' }, (now += 100)));
  }
  assert.ok(say('ann', { do: 'join', l: 8 }, (now += 100)));
  let [moved, rolled] = [0, 0];
  now = run(now, 60_000, () => {
    moved += OWN[1].some((i) => table.w.s[i] !== 0) ? 1 : 0;
    rolled += table.w.on ? 1 : 0;
  });
  assert.ok(moved > 1000 && rolled > 500, 'the café plays on by itself');
  assert.equal(table.players.length, 1, 'alone nobody waits for you');
  run(now, 125_000);
  assert.equal(table.players.length, 0, 'three minutes without a hand on the rods');
});

/** On the stool: behind the kit, `off` m further. */
function atDrums(...names) {
  const g = setUp(...names);
  const [s, c] = [Math.sin(drums.yaw), Math.cos(drums.yaw)];
  const put = (n, behind) => Object.assign(g.game.players.get(n).state, { x: drums.x + s * behind, z: drums.z + c * behind, y: drums.floor });
  for (const n of names) put(n, 0.5);
  return { ...g, put, say: (n, m, now) => g.toys.hear(n, g.game.players.get(n), { t: 'toy', at: drums.id, ...m }, now) };
}

test('drums: what you play goes to everyone near but you, not to a page that is behind', () => {
  const { say, take, game, put } = atDrums('ann', 'ben', 'cas', 'dee');
  put('ben', 8);
  put('cas', 60);
  game.players.get('dee').behind = true;
  assert.ok(say('ann', { do: 'join' }, 1000));
  assert.deepEqual(take().map((m) => [m.to, m.s.p]), [['ann', [['ann']]], ['ben', [['ann']]], ['dee', [['ann']]]]);
  assert.ok(say('ann', { do: 'notes', v: [0, 86, 0, 2, 60, 250] }, 1100));
  assert.deepEqual(take(), [{ to: 'ben', t: 'toy', at: drums.id, e: ['ann', [0, 86, 0, 2, 60, 250]] }]);
});

test('drums: one on the stool, and only they are heard, from there', () => {
  const { say, take, put, game } = atDrums('ann', 'ben');
  const v = [1, 80, 0];
  assert.equal(say('ann', { do: 'notes', v }, 1000), false, 'nobody there yet');
  assert.ok(say('ann', { do: 'join' }, 1100));
  assert.equal(say('ben', { do: 'join' }, 1200), false, 'taken');
  assert.equal(say('ben', { do: 'notes', v }, 1300), false, 'somebody else');
  put('ann', 2.2);
  assert.equal(say('ann', { do: 'notes', v }, 1400), false, 'still on the way there');
  put('ann', 0.5);
  assert.ok(say('ann', { do: 'notes', v }, 1500));
  assert.equal(say('ann', { do: 'dart', x: 0, y: 0 }, 1600), false, 'no darts here');
  take();
  assert.ok(say('ann', { do: 'leave' }, 1700));
  assert.deepEqual(take().map((m) => m.s.p), [[], []]);
  assert.equal(say('ann', { do: 'notes', v }, 1800), false, 'off the stool');
  assert.ok(say('ben', { do: 'join' }, 1900));
  game.modes.active = true;
  assert.equal(say('ann', { do: 'join' }, 2000), false, 'a game mode is on');
});

test('drums: made-up numbers are no music', () => {
  const { say, take } = atDrums('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  take();
  let now = 2000;
  for (const v of [undefined, null, 'x', {}, [], [1], [1, 80], [1, 80, 0, 2], [10, 80, 0], [-1, 80, 0], [1.5, 80, 0], [1, 0, 0], [1, 101, 0], [1, 80, -1], [1, 80, 60001], [1, 80, NaN],
    [1, 80, Infinity], ['1', 80, 0], [1, 80, 0, null, 1, 1], Array(39).fill(1), Object.assign([1, 80, 0], { length: 1e6 })]) {
    assert.equal(say('ann', { do: 'notes', v }, now += 200), false, String(v).slice(0, 40));
  }
  assert.equal(take().length, 0);
});

test('drums: about 26 sounds a second go on, in 14 messages at most', () => {
  const { say } = atDrums('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  const count = (n, every, long) => {
    let got = 0;
    for (let t = 0; t < long; t += every) if (say('ann', { do: 'notes', v: Array(n).fill([1, 80, 5]).flat() }, 100_000 + t)) got++;
    return got;
  };
  // As fast as a page may (two or three to a message, eleven messages a second): all of it.
  assert.equal(count(2, 90, 10_000), Math.ceil(10_000 / 90));
  // Twelve at once, again and again: what the bucket holds, then 26 a second.
  const { say: other } = atDrums('ann', 'ben');
  other('ann', { do: 'join' }, 1000);
  let sounds = 0;
  for (let t = 0; t < 10_000; t += 50) if (other('ann', { do: 'notes', v: Array(12).fill([1, 80, 5]).flat() }, 100_000 + t)) sounds += 12;
  assert.ok(sounds <= 36 + 260 && sounds > 200, String(sounds));
  // Single ones by the hundred.
  const { say: third } = atDrums('ann', 'ben');
  third('ann', { do: 'join' }, 1000);
  let words = 0;
  for (let t = 0; t < 10_000; t += 10) if (third('ann', { do: 'notes', v: [1, 80, 5] }, 100_000 + t)) words++;
  assert.ok(words <= 8 + 140 && words > 120, String(words));
});

test('drums: who walks off, drives off or sits there in silence for three minutes gives the stool up', () => {
  const { say, toys, take, put, game } = atDrums('ann', 'ben');
  put('ben', 6);
  const gone = (why, now) => {
    toys.tick(now);
    assert.deepEqual(take().filter((m) => m.to === 'ben' && m.s).at(-1)?.s.p, [], why);
  };
  say('ann', { do: 'join' }, 1000);
  toys.tick(1050);
  put('ann', 4);
  gone('walked off', 1100);
  put('ann', 0.5);
  say('ann', { do: 'join' }, 2000);
  game.driving.add('ann');
  gone('drove off', 2100);
  game.driving.clear();
  say('ann', { do: 'join' }, 3000);
  say('ann', { do: 'notes', v: [1, 80, 0] }, 100_000);
  take();
  toys.tick(279_000);
  assert.equal(take().filter((m) => m.s && !m.s.p.length).length, 0);
  gone('silent', 280_001);
});

/** With these players at the keyboard: the first behind it, the others before it. */
function atKeys(...names) {
  const g = setUp(...names);
  const at = KEYBOARDS[0];
  const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
  const put = (n, behind) => Object.assign(g.game.players.get(n).state, { x: at.x + s * behind, z: at.z + c * behind, y: at.floor });
  names.forEach((n, i) => put(n, i ? -1.5 : 0.56));
  return { ...g, put, say: (n, m, now) => g.toys.hear(n, g.game.players.get(n), { t: 'toy', at: at.id, ...m }, now) };
}

test('keyboard: keys down and up go to whoever is near, and who comes later hears which voice it has', () => {
  const { say, take, toys, game } = atKeys('ann', 'ben');
  assert.ok(say('ann', { do: 'join' }, 1000));
  assert.equal(say('ben', { do: 'join' }, 1000), false, 'one at a time');
  assert.deepEqual(take().map((m) => m.s), [{ p: [['ann']], v: 0 }, { p: [['ann']], v: 0 }]);
  const v = [2, 100, 0, 60, 72, 40, 64, 72, 0, 60, 0, 210, 64, 0, 3];
  assert.ok(say('ann', { do: 'notes', v }, 1200));
  assert.deepEqual(take(), [{ to: 'ben', t: 'toy', at: KEYBOARDS[0].id, e: ['ann', v] }]);
  assert.equal(say('ben', { do: 'notes', v }, 1300), false, 'who does not play is not heard');
  game.players.set('cis', { ws: 'cis', alive: true, state: { ...game.players.get('ben').state } });
  toys.tick(2000);
  assert.deepEqual(take().filter((m) => m.to === 'cis').map((m) => m.s), [{ p: [['ann']], v: 2 }]);
});

test('keyboard: no other keys than it has, and not from afar', () => {
  const { say, take, put } = atKeys('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  take();
  let now = 2000;
  for (const v of [[35, 50, 0], [97, 50, 0], [4, 50, 0], [0, 0, 0], [60, 101, 0], [60, 50, -1], [60.5, 50, 0], ['60', 50, 0]]) assert.equal(say('ann', { do: 'notes', v }, (now += 200)), false, String(v));
  put('ann', 2.2);
  assert.equal(say('ann', { do: 'notes', v: [60, 50, 0] }, (now += 200)), false, 'from across the stage');
  put('ann', 0.56);
  assert.ok(say('ann', { do: 'notes', v: [60, 50, 0] }, (now += 200)));
  assert.equal(take().length, 1);
});

test('keyboard: 34 sounds a second go on, 48 at once after a hitch', () => {
  const { say } = atKeys('ann', 'ben');
  say('ann', { do: 'join' }, 1000);
  const v = Array.from({ length: 6 }, (_, i) => [60 + i, 50, 0, 60 + i, 0, 1]).flat();
  let went = 0;
  for (let i = 0; i < 8; i++) went += say('ann', { do: 'notes', v }, 5000) ? 12 : 0;
  assert.equal(went, 48);
  // Ten times as fast as anyone plays, for ten seconds.
  went = 0;
  for (let t = 10_000; t < 20_000; t += 30) went += say('ann', { do: 'notes', v }, t) ? 12 : 0;
  assert.ok(went <= 48 + 340 && went > 300, `${went} in 10 s`);
});

test('drums and keyboard: two play together', () => {
  const g = atKeys('ann', 'ben');
  const [s, c] = [Math.sin(drums.yaw), Math.cos(drums.yaw)];
  Object.assign(g.game.players.get('ben').state, { x: drums.x + s * 0.5, z: drums.z + c * 0.5, y: drums.floor });
  assert.ok(g.say('ann', { do: 'join' }, 1000));
  assert.ok(g.toys.hear('ben', g.game.players.get('ben'), { t: 'toy', at: drums.id, do: 'join' }, 1000));
  g.take();
  assert.ok(g.say('ann', { do: 'notes', v: [60, 72, 0] }, 1200));
  assert.ok(g.toys.hear('ben', g.game.players.get('ben'), { t: 'toy', at: drums.id, do: 'notes', v: [0, 80, 0] }, 1200));
  assert.deepEqual(g.take().map((m) => [m.to, m.at, m.e]), [['ben', KEYBOARDS[0].id, ['ann', [60, 72, 0]]], ['ann', drums.id, ['ben', [0, 80, 0]]]]);
});

/** Players before the party's switch, 0.6 m from the wall; the others across the hall. */
function atSwitch(...names) {
  const g = setUp(...names);
  const at = SWITCHES[0];
  const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
  const put = (n, off) => Object.assign(g.game.players.get(n).state, { x: at.x + s * off, z: at.z + c * off, y: at.floor });
  names.forEach((n, i) => put(n, i ? 8 : 0.6));
  return { ...g, at, put, say: (n, m, now) => g.toys.hear(n, g.game.players.get(n), { t: 'toy', at: at.id, do: 'party', ...m }, now) };
}

test('party: the switch turns it on for everyone near, and off; who comes later hears how long it has been on', () => {
  const { say, take, toys, game, at } = atSwitch('ann', 'ben');
  assert.ok(say('ann', { on: 1 }, 10_000));
  assert.deepEqual(take(), ['ann', 'ben'].map((to) => ({ to, t: 'toy', at: at.id, s: { p: [], ms: 0, g: [0, 0] }, e: ['ann'] })));
  game.players.set('cis', { ws: 'cis', alive: true, state: { ...game.players.get('ben').state } });
  toys.tick(52_000);
  assert.deepEqual(take(), [{ to: 'cis', t: 'toy', at: at.id, s: { p: [], ms: 42_000, g: [ALL, 0] } }]);
  toys.tick(53_000);
  assert.equal(take().length, 0, 'once');
  assert.equal(say('ann', { on: 1 }, 60_000), false, 'on already');
  assert.ok(say('ann', { on: 0 }, 61_000));
  assert.deepEqual(take().map((m) => [m.to, m.s.ms]), [['ann', -1], ['ben', -1], ['cis', -1]]);
});

test('party: only from before the switch, on foot, and only on or off', () => {
  const { say, take, put, game } = atSwitch('ann', 'ben');
  assert.equal(say('ben', { on: 1 }, 1000), false, 'from across the hall');
  let now = 2000;
  for (const on of [true, false, 2, -1, '1', null, undefined, {}, 0]) assert.equal(say('ann', { on }, (now += 2000)), false, String(on));
  put('ann', 1.8);
  assert.equal(say('ann', { on: 1 }, (now += 2000)), false, 'two steps away');
  put('ann', 0.6);
  game.modes.active = true;
  assert.equal(say('ann', { on: 1 }, (now += 2000)), false, 'a game mode');
  game.modes.active = false;
  for (const m of [{ do: 'join' }, { do: 'leave' }, { do: 'notes', v: [60, 50, 0] }, { do: 'rods', f: 1, v: [0] }]) assert.equal(say('ann', m, (now += 2000)), false, m.do);
  assert.equal(take().length, 0);
  assert.ok(say('ann', { on: 1 }, (now += 2000)));
});

test('party: the switch turns once in three seconds, whoever pulls: no page can make it flash', () => {
  const { say, put } = atSwitch('ann', 'ben', 'cis');
  for (const n of ['ben', 'cis']) put(n, 0.7);
  let went = 0;
  for (let t = 10_000, i = 0; t < 40_000; t += 35, i++) went += say(['ann', 'ben', 'cis'][i % 3], { on: Math.floor(i / 2) % 2 }, t) ? 1 : 0;
  assert.ok(went >= 5 && went <= 30_000 / PULL + 1, `${went} times in 30 s`);
});

test('party: it ends by itself, and when a team game starts', () => {
  const { say, take, toys, game } = atSwitch('ann', 'ben');
  say('ann', { on: 1 }, 10_000);
  take();
  toys.tick(10_000 + PARTY_MS - 50);
  assert.deepEqual(take(), []);
  toys.tick(10_000 + PARTY_MS);
  assert.deepEqual(take().map((m) => [m.to, m.s.ms]), [['ann', -1], ['ben', -1]]);
  toys.tick(11_000 + PARTY_MS);
  assert.equal(take().length, 0);
  assert.ok(say('ann', { on: 1 }, 20_000 + PARTY_MS));
  take();
  game.modes.active = true;
  toys.tick(21_000 + PARTY_MS);
  assert.deepEqual(take().map((m) => m.s.ms), [-1, -1]);
});

test('party: the guests stay to applaud and walk back; who comes in meanwhile hears how far they are', () => {
  const { say, take, toys, game, at } = atSwitch('ann', 'ben');
  say('ann', { on: 1 }, 10_000);
  say('ann', { on: 0 }, 30_000);
  assert.deepEqual(take().at(-1).s, { p: [], ms: -1, g: [20_000, HOLD] });
  game.players.set('cis', { ws: 'cis', alive: true, state: { ...game.players.get('ben').state } });
  toys.tick(30_000 + HOLD + 5000);
  assert.deepEqual(take(), [{ to: 'cis', t: 'toy', at: at.id, s: { p: [], ms: -1, g: [15_000, 0] } }]);
  // All at table again: nothing more to say.
  game.players.set('dee', { ws: 'dee', alive: true, state: { ...game.players.get('ben').state } });
  toys.tick(30_000 + HOLD + 20_001);
  assert.equal(take().length, 0);
});

test('party: a shut hall door opens for the guests, only while they walk', () => {
  const { say, toys, game } = atSwitch('ann');
  const door = { open: false, times: 0 };
  Object.assign(game, { doorNow: () => door.open, zombieDoor: (id) => { assert.equal(id, 'spar-party'); door.open = true; door.times++; } });
  toys.tick(9000);
  assert.equal(door.times, 0, 'no party');
  say('ann', { on: 1 }, 10_000);
  toys.tick(11_000);
  assert.equal(door.times, 0, 'nobody is up yet');
  toys.tick(15_000);
  assert.equal(door.times, 1);
  door.open = false;
  toys.tick(15_100);
  assert.equal(door.times, 1, 'not every tick');
  toys.tick(16_000);
  assert.equal(door.times, 2);
  door.open = false;
  toys.tick(10_000 + ALL + 1000);
  assert.equal(door.times, 2, 'all of them are in the hall: it may be shut');
});

/** A party that began at 10 s with everyone named on the dance floor, a metre and a half apart. */
function onTheFloor(...names) {
  const g = atSwitch('host', ...names);
  assert.ok(g.say('host', { on: 1 }, 10_000));
  names.forEach((n, i) => Object.assign(g.game.players.get(n).state, { x: FLOOR.x - 1 + 1.6 * (i % 3), z: FLOOR.z - 2.4 + 1.5 * Math.floor(i / 3), y: FLOOR.floor, yaw: i }));
  g.take();
  return { ...g, dance: (n, m, now) => g.toys.hear(n, g.game.players.get(n), { t: 'toy', at: FLOOR.id, ...m }, now) };
}

test('dance: you dance where the server has you, and one of the guests comes to stand before you', () => {
  const { dance, take, toys, game } = onTheFloor('ann', 'ben');
  assert.ok(dance('ann', { do: 'join', d: 2, x: 0, z: 0, guest: 3 }, 12_000));
  const s = game.players.get('ann').state;
  let [name, d, x, z, yaw, ms, guest] = take().find((m) => m.to === 'ann').s.p[0];
  assert.deepEqual([name, d, x, z, yaw, ms, guest], ['ann', 2, Math.round(s.x * 100), Math.round(s.z * 100), 0, 0, -1], 'nobody has arrived yet: alone at first');
  toys.tick(10_000 + ALL);
  const got = take().find((m) => m.to === 'ann').s.p[0];
  guest = got[6];
  assert.ok(GUESTS[guest] && !GUESTS[guest].child, 'a grown-up');
  const to = [got[7] / 100, got[8] / 100];
  assert.ok(Math.abs(Math.hypot(to[0] - s.x, to[1] - s.z) - 1.3) < 0.02 && onFloor(...to, 0.4));
  // Ben gets somebody else, who stands clear of everyone.
  assert.ok(dance('ben', { do: 'join', d: 0 }, 60_000));
  const both = take().at(-1).s.p;
  assert.notEqual(both[1][6], guest);
  if (both[1][6] >= 0) assert.ok(Math.hypot(both[1][7] - both[0][7], both[1][8] - both[0][8]) > 90);
  assert.ok(dance('ann', { do: 'dance', d: 5 }, 61_000));
  assert.deepEqual(take().at(-1).s.p[0].slice(0, 7), ['ann', 5, Math.round(s.x * 100), Math.round(s.z * 100), 0, 0, guest], 'another dance, the same partner');
  assert.ok(dance('ann', { do: 'leave' }, 62_000));
  assert.deepEqual(take().at(-1).s.p.map((p) => p[0]), ['ben']);
});

test('dance: no party, no dance; not from off the floor, from a car, in the air, down or in a game mode; only a dance there is', () => {
  const { dance, game, toys, take, say } = onTheFloor('ann');
  const p = game.players.get('ann'), here = { ...p.state };
  let now = 60_000;
  const no = (why, m = {}) => assert.equal(dance('ann', { do: 'join', d: 1, ...m }, (now += 1000)), false, why);
  for (const d of [-1, DANCES, 1.5, '1', null, undefined, NaN, {}, [1]]) no(`dance ${String(d)}`, { d });
  Object.assign(p.state, { x: FLOOR.x + 9 });
  no('outside the hall');
  Object.assign(p.state, { ...here, x: FLOOR.tables[0][0] + 0.5, z: FLOOR.tables[0][1] });
  no('on a table');
  Object.assign(p.state, { ...here, y: FLOOR.floor + 3 });
  no('on the roof');
  Object.assign(p.state, here);
  game.driving.add('ann');
  no('in a car');
  game.driving.clear();
  p.state.flying = true;
  no('flying');
  p.state.flying = false;
  p.alive = false;
  no('down');
  p.alive = true;
  game.modes.active = true;
  no('a game mode');
  game.modes.active = false;
  assert.equal(dance('ann', { do: 'dance', d: 1 }, (now += 1000)), false, 'not dancing yet');
  assert.equal(take().length, 0, 'and nobody heard any of it');
  assert.ok(dance('ann', { do: 'join', d: 1 }, (now += 1000)));
  assert.equal(dance('ann', { do: 'dance', d: DANCES }, (now += 1000)), false);
  say('host', { on: 0 }, (now += 1000));
  toys.tick((now += 50));
  assert.equal(toys.tables.get(FLOOR.id).game.players.length, 0, 'the party is over');
  no('no party');
});

test('dance: who walks off, goes down or leaves is out of it; so many at once, and not a new dance every moment', () => {
  const names = Array.from({ length: DANCERS + 1 }, (_, i) => `p${i}`);
  const { dance, game, toys } = onTheFloor(...names);
  names.forEach((n, i) => Object.assign(game.players.get(n).state, { x: FLOOR.x - 1.4 + 0.7 * (i % 5), z: FLOOR.z - 3 + 0.9 * Math.floor(i / 5) }));
  let now = 50_000;
  names.forEach((n, i) => assert.equal(dance(n, { do: 'join', d: 0 }, (now += 10)), i < DANCERS, `${n}`));
  const floor = toys.tables.get(FLOOR.id).game;
  const spots = floor.players.filter((q) => q.to).map((q) => q.to);
  spots.forEach((a, i) => spots.forEach((b, j) => i < j && assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.94)));
  assert.equal(new Set(floor.players.map((q) => q.guest).filter((g) => g >= 0)).size, spots.length, 'each guest with one');
  let went = 0;
  for (let i = 0; i < 100; i++) went += dance('p0', { do: 'dance', d: (Math.floor(i / 4) % 2) + 1 }, (now += 20)) ? 1 : 0;
  assert.ok(went >= 3 && went <= 6, `${went} new dances in 2 s`);
  game.players.get('p1').state.x += 1.5;
  game.players.get('p2').alive = false;
  game.players.delete('p3');
  toys.tick((now += 50));
  assert.deepEqual(['p0', 'p1', 'p2', 'p3', 'p4'].filter((n) => floor.find(n)), ['p0', 'p4']);
});

// ---- The café's regular (shared/regular.mjs) -------------------------------------------------------------------------

/** Everything the server plays by itself in `ms` from `now` on, 20 looks a second; the messages to `who`. */
function goOn({ toys, take }, who, now, ms) {
  const heard = [];
  for (let t = now; t < now + ms; t += 50) {
    toys.tick(t);
    heard.push(...take().filter((m) => m.to === who).map((m) => ({ ...m, now: t })));
  }
  return heard;
}

test("the café's regular comes when a page asks for them, throws by the server's dice, and everyone near sees it", () => {
  const s = setUp('ann', 'ben');
  const { say, take } = s;
  assert.ok(say('ann', { do: 'join' }, 1000));
  assert.equal(take()[0].s.p.length, 1, 'not asked for: alone');
  say('ann', { do: 'leave' }, 1200);
  assert.ok(say('ann', { do: 'join', regular: 1 }, 1400));
  assert.deepEqual(take().at(-1).s.p.map(([name]) => name), ['ann', REGULAR]);
  let now = 2000;
  for (let i = 0; i < 3; i++) assert.ok(say('ann', { do: 'dart', x: 0, y: 0 }, (now += 500)));
  take();
  const theirs = goOn(s, 'ben', now, 17_000).filter((m) => m.e);
  assert.equal(theirs.length, 3, 'three darts, and then it is her throw again');
  assert.ok(theirs.every((m) => m.e[0] === REGULAR && Number.isInteger(m.e[1]) && Number.isInteger(m.e[2])));
  assert.ok(say('ann', { do: 'dart', x: 0, y: 0 }, now + 20_000));
});

test('nobody plays for them, takes their name or tells them how: what a page says of them is on or off, from the one who plays', () => {
  const s = setUp('ann', 'ben', REGULAR);
  const { say, take, game } = s;
  game.players.delete(REGULAR); // (nobody can be called that; a page can only write it into a message)
  say('ann', { do: 'join', regular: 1 }, 1000);
  let now = 2000;
  for (const on of [undefined, null, true, '1', 2, -1, [1], { on: 1 }]) assert.equal(say('ann', { do: 'regular', on }, (now += 600)), false, String(on));
  assert.equal(say('ben', { do: 'regular', on: 0 }, (now += 600)), false, 'ben only watches');
  assert.equal(say('ann', { do: 'regular', on: 1 }, (now += 600)), false, 'there already');
  for (let i = 0; i < 3; i++) say('ann', { do: 'dart', x: 0, y: 0 }, (now += 500));
  goOn(s, 'ann', now, 4200);
  take();
  for (const m of [{ do: 'dart', x: 0, y: 103, name: REGULAR }, { do: 'dart', x: 0, y: 103, e: [REGULAR, 0, 0] }]) {
    assert.equal(say('ann', m, now + 4300), false, 'it is not her throw');
    assert.equal(say('ben', m, now + 4400), false);
  }
  assert.equal(take().length, 0);
  assert.ok(say('ann', { do: 'regular', on: 0 }, (now += 5000)));
  assert.deepEqual(take()[0].s.p.map(([name]) => name), ['ann'], 'she plays on alone');
  assert.equal(say('ann', { do: 'regular', on: 1 }, now + 300), false, 'not twice within half a second');
  assert.ok(say('ann', { do: 'regular', on: 1 }, now + 600));
});

test('they keep no place: another player gets theirs, and with the last player they are gone', () => {
  const s = setUp('ann', 'ben', 'cas');
  const { say, take, toys, game } = s;
  say('ann', { do: 'join', regular: 1 }, 1000);
  take();
  assert.ok(say('ben', { do: 'join', regular: 1 }, 2000));
  assert.deepEqual(take().at(-1).s.p.map(([name]) => name), ['ann', 'ben']);
  assert.equal(say('cas', { do: 'join', regular: 1 }, 3000), false, 'full');
  assert.equal(say('ann', { do: 'regular', on: 1 }, 3100), false, 'the two of them play');
  say('ben', { do: 'leave' }, 4000);
  assert.ok(say('ann', { do: 'regular', on: 1 }, 5000));
  take();
  game.players.get('ann').state.x += 9; // she walks off
  toys.tick(6000);
  assert.deepEqual(take().at(-1).s.p, []);
  assert.equal(goOn(s, 'ben', 6000, 20_000).filter((m) => m.e).length, 0, 'they do not play on by themselves');
  say('ben', { do: 'join', regular: 1 }, 30_000);
  assert.ok(say('ben', { do: 'leave' }, 31_000));
  assert.deepEqual(take().at(-1).s.p, []);
});

test('pool: they strike once the balls lie still, one shot every few seconds at the most', () => {
  const s = setUp('ann');
  const { game, toys, take } = s;
  Object.assign(game.players.get('ann').state, { x: pool.x + 1.4, z: pool.z + 0.9, y: pool.floor });
  const say = (m, now) => toys.hear('ann', game.players.get('ann'), { t: 'toy', at: pool.id, ...m }, now);
  assert.ok(say({ do: 'join', regular: 1 }, 1000));
  assert.ok(say({ do: 'shot', x: 0, y: WAY, v: 60, top: 0 }, 2000), 'softly aside: nothing goes down');
  take();
  const shots = goOn(s, 'ann', 2000, 90_000).filter((m) => m.e);
  assert.ok(shots.length >= 1 && shots.every((m) => m.e[0] === REGULAR && m.e.length === 5));
  for (let i = 1; i < shots.length; i++) assert.ok(shots[i].now - shots[i - 1].now > 4000, 'a while between two');
});
