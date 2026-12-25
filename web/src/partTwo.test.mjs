// The evening's part for sixteen and older on a page (partTwo.ts): nothing of it is fetched before the server says that a
// game has it, each part once, and a game goes on when one doesn't come in.
// Run: node --test src/partTwo.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { PartTwo } from './partTwo.ts';

const settle = () => new Promise((r) => setImmediate(r));
function table({ fails = 0 } = {}) {
  const t = { fetched: [], added: [], came: 0, followed: [] };
  class HorrorNight { mesh = 'glints'; follow(view) { t.followed.push(view); return view.horror === true; } }
  class Blood { mesh = 'blood'; }
  const get = (what, module) => async () => { t.fetched.push(what); if (fails-- > 0) throw new Error('gone'); return module; };
  t.part = new PartTwo({ horror: {}, blood: {}, add: (mesh) => t.added.push(mesh), came: () => t.came++ }, { horror: get('horror', { HorrorNight }), blood: get('blood', { Blood }) });
  return t;
}

test('nothing is fetched for a game without them, nor for anything but a real true', async () => {
  const t = table();
  for (const view of [{ kind: 'free' }, { kind: 'zombies', phase: 'wave' }, { kind: 'teams', horror: false, blood: null }, { kind: 'zombies', horror: 1, blood: 'true' }]) assert.equal(t.part.follow(view), false);
  await settle();
  assert.deepEqual([t.fetched, t.added, t.part.horror, t.part.blood], [[], [], null, null]);
});

test('each is fetched once, goes into the world, and the state is asked for again when it is in', async () => {
  const t = table();
  const view = { kind: 'zombies', phase: 'break', horror: true };
  assert.equal(t.part.follow(view), false, 'not in yet');
  t.part.follow(view);
  await settle();
  assert.deepEqual([t.fetched, t.added, t.came], [['horror'], ['glints'], 1]);
  assert.equal(t.part.blood, null, 'only what this game has');
  assert.equal(t.part.follow(view), true, 'now it begins');
  t.part.follow({ kind: 'teams', blood: true });
  await settle();
  assert.deepEqual([t.fetched, t.added, t.came], [['horror', 'blood'], ['glints', 'blood'], 2]);
});

test("one that doesn't come in leaves the game as it is, and a later state asks once more", async (c) => {
  c.mock.timers.enable({ apis: ['setTimeout'] });
  c.mock.method(console, 'warn', () => {});
  const t = table({ fails: 1 });
  const view = { kind: 'zombies', blood: true };
  t.part.follow(view);
  await settle();
  t.part.follow(view);
  await settle();
  assert.deepEqual([t.fetched, t.part.blood, t.came], [['blood'], null, 0]);
  c.mock.timers.tick(5000);
  t.part.follow(view);
  await settle();
  assert.deepEqual([t.fetched, t.added, t.came], [['blood', 'blood'], ['blood'], 1]);
});

test('no other module brings them in with itself', () => {
  const src = new URL('./', import.meta.url);
  for (const f of readdirSync(src, { recursive: true })) {
    if (!/\.ts$/.test(f)) continue;
    const text = readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8');
    for (const [line] of text.matchAll(/^import (?!type\b).*from '[^']*\/(?:horror|horrorPlan|blood)';$/gm)) assert.equal(f.replaceAll('\\', '/'), 'world/horror.ts', line);
  }
});
