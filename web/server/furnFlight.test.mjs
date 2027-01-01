import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from './game.mjs';

// Spawning a piece of furniture writes it to the database first, and the limits (the most pieces in all, SPAWN_EACH per
// player) only counted what was written. A burst of puts sent at once all passed the limits while the first writes were
// on their way. The pieces on their way count now, as the placed Teslas' do (`placing`).

function setup() {
  const pending = [];
  let rows = 0;
  const store = {
    addStats: async () => {},
    setMeta: async () => {},
    addFurniture: () => new Promise((done) => pending.push(() => done(++rows))), // a slow database: each write waits
  };
  const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  game.broadcastHome = () => {};
  const told = [];
  game.send = (ws, m) => told.push(m);
  game.spawnSpot = () => ({ x: 400, y: 0, z: 400 }); // outside every home; the place's own checks are not what this test is about
  game.rules.spawn = true;
  game.furniture.clear();
  game.owners.clear();
  const player = (name, role = 'player') => ({ ws: { readyState: 1, OPEN: 1, send() {} }, key: `k-${name}`, role });
  /** Lets every write on its way finish, and waits for the handlers after them. */
  const finish = async () => {
    while (pending.length) pending.shift()();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { game, told, player, pending, finish };
}

test("a burst of puts from one player: no more than SPAWN_EACH, even before any is written", async () => {
  const { game, told, player, pending, finish } = setup();
  const ann = player('ann');
  const all = Array.from({ length: 30 }, () => game.furnish('ann', ann, { op: 'put', item: 'chair' }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(pending.length, 20, 'twenty writes on their way, the rest refused at once');
  assert.equal(told.filter((m) => m.code === 'spawnMany').length, 10);
  await finish();
  await Promise.all(all);
  assert.equal(game.furniture.size, 20);
  assert.equal(game.furnishing, 0, 'nothing left on its way');
  assert.equal(game.furnishingBy.size, 0);
});

test('a burst from many players: never more than the most pieces in all', async () => {
  const { game, told, player, pending, finish } = setup();
  const all = [];
  for (let i = 0; i < 20; i++) {
    const p = player(`p${i}`);
    for (let k = 0; k < 20; k++) all.push(game.furnish(`p${i}`, p, { op: 'put', item: 'chair' }));
  }
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(pending.length, 300, 'the most (300) on their way, no more');
  assert.equal(told.filter((m) => m.code === 'furnFull').length, 100);
  await finish();
  await Promise.all(all);
  assert.equal(game.furniture.size, 300);
});

test('a write that fails gives its place back', async () => {
  const { game, player } = setup();
  game.auth.store.addFurniture = async () => {
    throw new Error('the database is away');
  };
  const ann = player('ann');
  await assert.rejects(game.furnish('ann', ann, { op: 'put', item: 'chair' }));
  assert.equal(game.furnishing, 0);
  assert.equal(game.furnishingBy.size, 0);
});
