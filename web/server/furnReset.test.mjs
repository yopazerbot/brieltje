import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Game } from './game.mjs';
import { defaultLayout } from './insides.mjs';
import { FileStore } from './store.mjs';

// The admin clears the house or puts the starting layout back: the game, the store and every page have the same pieces after
// it, or, when the store fails, the same as before (all of it is one change: server/store.mjs replaceFurniture).

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'briel-furn-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new FileStore(join(dir, 'store.json'));
  await store.init();
  const make = async () => {
    const game = new Game({ session: () => null, store, log: () => {}, addressOf: () => '127.0.0.1' }, [], null);
    for (const x of game.timers) clearInterval(x);
    await game.loadFurniture();
    return game;
  };
  const game = await make();
  const sent = [];
  const boss = { ws: { readyState: 1, OPEN: 1, send: (s) => sent.push(JSON.parse(s)) }, key: 'k', role: 'admin' };
  game.players.set('boss', boss);
  const put = () => game.furnish('boss', boss, { op: 'put', item: 'chair' });
  game.spawnSpot = () => ({ x: 400, y: 0, z: 400 }); // outside every home; the place's own checks are not what this test is about
  game.broadcastHome = () => {};
  const inStore = async () => (await store.listFurniture()).map((f) => f.id).sort((a, b) => a - b);
  const inGame = () => [...game.furniture.keys()].sort((a, b) => a - b);
  return { game, store, boss, sent, put, inStore, inGame, make };
}

test('cleared: nothing left, in the store and on the pages, also after a restart', async (t) => {
  const { game, store, boss, sent, put, inStore, inGame, make } = await setup(t);
  await put();
  await put();
  assert.ok(inGame().length >= 2);
  assert.deepEqual(await inStore(), inGame());
  await game.furnish('boss', boss, { op: 'clear' });
  assert.deepEqual([inGame(), await inStore(), await store.getMeta('furniture_edited'), game.furnitureEdited], [[], [], '1', true]);
  assert.deepEqual(sent.find((m) => m.op === 'all')?.list, []);
  assert.equal((await make()).furniture.size, 0, 'the layout does not come back by itself');
});

test('the starting layout back: the same pieces everywhere, each with its number', { skip: defaultLayout ? false : 'needs the private layout' }, async (t) => {
  const { game, store, boss, put, inStore, inGame } = await setup(t);
  const n = game.furniture.size;
  assert.equal(n, defaultLayout.pieces.length);
  await put();
  await game.furnish('boss', boss, { op: 'reset' });
  assert.equal(inGame().length, n);
  assert.deepEqual(await inStore(), inGame());
  assert.deepEqual([await store.getMeta('furniture_edited'), game.furnitureEdited], ['0', false]);
});

test('a store that fails: the pieces stay', async (t) => {
  const { game, store, boss, put, inGame } = await setup(t);
  await put();
  const before = inGame();
  store.replaceFurniture = async () => { throw new Error('no database'); };
  await assert.rejects(game.furnish('boss', boss, { op: 'clear' }));
  assert.deepEqual(inGame(), before);
});
