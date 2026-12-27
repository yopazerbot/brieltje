// What the server reads at its start (the house rules, the best waves, the homes' codes, the host's evening, the local
// store's file): damaged text counts as nothing there, but a store that can't be read stops the start, so the defaults
// never get written over what is stored (data loss by one failed read). Run: node --test server/startReads.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Game } from './game.mjs';
import { GameNight } from './gamenight.mjs';
import { Homes } from './homes.mjs';
import { EveningKeeper } from './hostKeep.mjs';
import { FileStore } from './store.mjs';

/** A store of `rows`; the keys that `fails` matches can't be read. */
function shop(rows, fails = /^$/) {
  const wrote = [];
  return {
    wrote, rows,
    getMeta: async (k) => {
      if (fails.test(k)) throw new Error('the connection was lost');
      return rows[k] ?? null;
    },
    setMeta: async (k, v) => void (wrote.push(k), (rows[k] = v)),
    listHomeGrants: async () => {
      if (fails.test('grants')) throw new Error('the connection was lost');
      return [];
    },
  };
}
const LOST = /the connection was lost/;
const quietly = async (t, fn) => {
  const said = [];
  t.mock.method(console, 'error', (...a) => said.push(a.join(' ')));
  await fn();
  return said.join('\n');
};
function game(store) {
  const g = new Game({ session: () => null, log() {}, store }, []);
  for (const x of g.timers) clearInterval(x);
  return g;
}

test('the house rules: a read that fails stops the start and writes nothing; damaged ones are the defaults', async (t) => {
  const flags = { rules_limit16: '1', rules_auto: '1' };
  const store = shop({ ...flags, rules: '{"flying":true,"maxPlayers":16}' }, /^rules$/);
  await assert.rejects(game(store).loadRules(), LOST);
  assert.deepEqual(store.wrote, [], 'the stored rules are as they were');
  assert.equal(store.rows.rules, '{"flying":true,"maxPlayers":16}');
  const said = await quietly(t, async () => {
    const g = game(shop({ rules: '{not json' }));
    await g.loadRules();
    assert.equal(g.rules.maxPlayers, 0, 'the default');
  });
  assert.match(said, /stored_damaged.*rules/);
});

test('the best waves: a read that fails stops the start (the next good wave would replace a better one)', async () => {
  await assert.rejects(game(shop({ rules: '{}' }, /best/i)).loadRules(), LOST);
});

test('the homes: a failed read of the codes, or of who has access, stops the start; damaged codes: every home shut', async (t) => {
  const homes = (store) => new Homes(store, { list: [{ id: 'huis', name: 'Huis' }], json() {}, readJson: async () => ({}), clientKey: () => 'x', account: () => false, pack() {}, rooms() {}, bytes() {}, who: () => null, keysOf: () => [] });
  await assert.rejects(homes(shop({}, /home/i)).load(), LOST);
  await assert.rejects(homes(shop({}, /^grants$/)).load(), LOST);
  await quietly(t, async () => {
    for (const text of ['{oops', '[]', '7']) {
      const store = shop({});
      store.getMeta = async () => text;
      assert.deepEqual(await homes(store).load(), {});
    }
  });
});

test('the host\'s evening: a failed read stops the start, before a clean evening is written over it', async () => {
  const g = game(shop({}));
  const store = shop({}, /./);
  const k = new EveningKeeper(g.host, store);
  await assert.rejects(k.load(), LOST);
  assert.equal(k.timer, null, 'nothing is written later either');
});

test('the game night page: a failed read fails that request alone, never the defaults until the next restart', async () => {
  const rows = { gamenight_event: JSON.stringify({ place: 'The hall', date: '2027-02-20', open: false, parts: [{}, {}] }) };
  const store = shop(rows, /gamenight/);
  const n = new GameNight(store, { json() {}, raw() {}, readJson: async () => ({}), clientKey: () => 'x', mailer: { on: false }, site: 'http://localhost' });
  await assert.rejects(n.event(), LOST);
  store.getMeta = async (k) => rows[k];
  assert.equal((await n.event()).place, 'The hall');
  assert.equal((await n.event()).open, false, 'closed stays closed');
});

/** A folder of its own for the local store's file. */
async function folder(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'briel-store-'));
  try {
    await fn(dir, join(dir, 'store.json'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('the local store: no file is an empty store; what is in one is read', () => folder(async (dir, file) => {
  const s = new FileStore(file);
  await s.init();
  await s.setMeta('rules', '{"flying":true}');
  const again = new FileStore(file);
  await again.init();
  assert.equal(await again.getMeta('rules'), '{"flying":true}');
  assert.deepEqual(await readdir(dir), ['store.json']);
}));

test('the local store: a file that can\'t be read stops the start in plain words, untouched', () => folder(async (dir, file) => {
  await mkdir(file); // no file can be read there, and it isn't missing either
  await assert.rejects(new FileStore(file).init(), (e) => {
    assert.match(e.message, /can't be read/);
    assert.ok(e.message.includes(file), 'and says which');
    return true;
  });
  assert.deepEqual(await readdir(dir), ['store.json']);
}));

test('the local store: a damaged file is kept under another name, and the server starts empty', (t) => folder(async (dir, file) => {
  for (const text of ['{"accounts":[{"username":"no', '', '[]']) {
    await writeFile(file, text);
    const s = new FileStore(file);
    const said = await quietly(t, () => s.init());
    t.mock.restoreAll();
    assert.match(said, /damaged: kept as/);
    assert.equal(await s.getMeta('rules'), null);
    await s.setMeta('rules', '{}'); // the first save
    const aside = (await readdir(dir)).filter((f) => f.includes('damaged'));
    assert.equal(aside.length, 1);
    assert.equal(await readFile(join(dir, aside[0]), 'utf8'), text, 'all of it, as it was');
    await rm(join(dir, aside[0]));
  }
}));
