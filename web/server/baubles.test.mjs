import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';
import { BAUBLES } from '../shared/baubles.mjs';

// A shot or a blast shatters baubles on the Christmas tree (world/baubleBreak.ts) and the page says which with
// `bauble`. The server keeps them broken for everyone until their time is up, and a page that joins is told.
// Each forged message below must change nothing.

const T = BAUBLES.tree;

function setup() {
  const game = new Game({ session: () => null, store: { addStats: async () => {} } }, []);
  const told = [];
  game.broadcast = (m) => told.push(m);
  game.broadcastHome = (m) => told.push(m);
  game.send = () => {};
  game.stampState = () => {};
  const player = (name, at = { x: T.x + 20, z: T.z }) => {
    const now = Date.now();
    const p = {
      ws: { name }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: 0, z: at.z, yaw: 0, pitch: 0, armed: true, flying: false, w: 'pistol', c: false },
      weapons: new Set(['pistol']), nades: [0, 0], window: now, msgs: 0, states: 0, others: 0, budget: 0.5, vbudget: 0.5, movedAt: now,
      hp: 100, score: { kills: 0, deaths: 0, points: 0 }, thrown: [], nextShot: now + 70,
    };
    game.players.set(name, p);
    return p;
  };
  /** A message from `p`, its count of messages this second cleared; `wait`: let its recent bauble messages go first. */
  const send = (name, p, m, wait = true) => {
    if (wait) p.baubleTimes = [];
    p.msgs = p.others = 0;
    p.window = Date.now();
    game.handle(name, p, JSON.stringify(m));
  };
  return { game, told, player, send };
}

test('a shot bauble is broken for everyone, told once, and a page that joins hears of it', () => {
  const { game, told, player, send } = setup();
  const anna = player('anna');
  send('anna', anna, { t: 'bauble', i: [3, 7, 7] });
  assert.deepEqual(game.baubles.list().sort((a, b) => a - b), [3, 7]);
  assert.deepEqual(told.filter((m) => m.t === 'bauble'), [{ t: 'bauble', i: [3, 7] }], 'no name: it would say who stood where');
  send('anna', anna, { t: 'bauble', i: [3] });
  assert.equal(told.filter((m) => m.t === 'bauble').length, 1, 'one already broken is not told again');
  const ben = player('ben');
  assert.deepEqual(game.welcome(ben, 'ben', '#fff', Date.now()).baubles.sort((a, b) => a - b), [3, 7]);
});

test('numbers that are no bauble change nothing', () => {
  const { game, player, send } = setup();
  const anna = player('anna');
  for (const i of [[-1], [1.5], ['3'], [BAUBLES.count], [99999], [], 3, null, [3, 'x'], Array(BAUBLES.count + 1).fill(0)]) {
    send('anna', anna, { t: 'bauble', i });
    assert.equal(game.baubles.broken.size, 0, JSON.stringify(i));
  }
});

test('only from a player who could have broken it: alive, armed, near, firing, on foot, out of the school grounds', () => {
  const { game, player, send } = setup();
  const far = player('far', { x: T.x + BAUBLES.reach + 5, z: T.z });
  send('far', far, { t: 'bauble', i: [1] });
  const idle = player('idle');
  idle.nextShot = 0;
  send('idle', idle, { t: 'bauble', i: [1] });
  const dead = player('dead');
  dead.alive = false;
  send('dead', dead, { t: 'bauble', i: [1] });
  const unarmed = player('unarmed');
  unarmed.state.armed = false;
  send('unarmed', unarmed, { t: 'bauble', i: [1] });
  const driver = player('driver');
  game.inCar = (n) => n === 'driver';
  send('driver', driver, { t: 'bauble', i: [1] });
  const calm = player('calm');
  game.calm = (p) => p === calm;
  send('calm', calm, { t: 'bauble', i: [1] });
  assert.equal(game.baubles.broken.size, 0);
  // A grenade thrown a few seconds ago (its blast breaks what it caught before the page says `boom`) does count.
  idle.thrown.push({ at: Date.now() - 3000 });
  send('idle', idle, { t: 'bauble', i: [1] });
  assert.deepEqual(game.baubles.list(), [1]);
});

test('paintball breaks them too; none while the flag stands at the church', () => {
  const { game, player, send } = setup();
  const anna = player('anna');
  game.rules.paintball = true;
  send('anna', anna, { t: 'bauble', i: [2] });
  assert.deepEqual(game.baubles.list(), [2], 'a paintball breaks one as a bullet does');
  game.rules.paintball = false;
  game.modes.state = { kind: 'flag', phase: 'playing' };
  send('anna', anna, { t: 'bauble', i: [3] });
  assert.deepEqual(game.baubles.list(), [2], 'the tree is down in Steal the flag');
});

test('at most three messages in 300 ms: the breaks of a rifle, bunched by the network pass, a flood does not', () => {
  const { game, player, send } = setup();
  const anna = player('anna');
  for (const i of [4, 5, 6, 7]) send('anna', anna, { t: 'bauble', i: [i] }, false);
  assert.deepEqual(game.baubles.list().sort((a, b) => a - b), [4, 5, 6], 'the fourth came too soon');
  anna.baubleTimes = anna.baubleTimes.map((t) => t - BAUBLES.burstMs - 1);
  send('anna', anna, { t: 'bauble', i: [7] }, false);
  assert.deepEqual(game.baubles.list().sort((a, b) => a - b), [4, 5, 6, 7], 'later it is taken');
});

test('broken baubles come back when their time is up, and everyone is told', () => {
  const { game, told, player, send } = setup();
  const anna = player('anna');
  send('anna', anna, { t: 'bauble', i: [10, 11] });
  game.baubles.tick(game, Date.now() + BAUBLES.respawnMs - 1000);
  assert.equal(game.baubles.broken.size, 2, 'not yet');
  game.baubles.tick(game, Date.now() + BAUBLES.respawnMs + 10);
  assert.equal(game.baubles.broken.size, 0);
  assert.deepEqual(told.at(-1), { t: 'bauble', whole: [10, 11] });
  assert.deepEqual(game.welcome(anna, 'anna', '#fff', Date.now()).baubles, []);
});
