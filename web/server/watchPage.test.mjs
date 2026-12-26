// The watch page's list of who plays (public/admin/watch/watch.js roster): what the views on automatic and "follow the
// action" go by. Taken out of the page's own file, with the few names round it. Run: node --test server/watchPage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../public/admin/watch/watch.js', import.meta.url), 'utf8');
const from = page.indexOf('  function roster(v) {');
const code = page.slice(from, page.indexOf('\n  }\n', from) + 4);
const roster = vm.runInNewContext(`(${code.trim()})`, {
  num: (v) => Number(v) || 0, colour: (c, d) => c ?? d ?? 'grey', sideName: (t) => t, COLOURS: {}, ROOM: 'grey', SIDES: ['blue', 'red'], TEAM_ORDER: ['blue', 'red'],
});
const players = [{ name: 'ann', kills: 7, assists: 1, deaths: 2 }, { name: 'bob', kills: 0, assists: 0, deaths: 0 }, { name: 'constructor', kills: 0 }];

test('Zombies in one group: the zombies beaten count, not the tags of the free play before it', () => {
  const l = roster({ mode: { kind: 'zombies', zombies: { beaten: { bob: 12 } } }, players });
  assert.deepEqual([...l].map((p) => [p.name, p.kills, p.beaten]), [['ann', 0, 0], ['bob', 0, 12], ['constructor', 0, 0]]);
});

test('every other game: the tags, as before', () => {
  const l = roster({ mode: { kind: 'free' }, players });
  assert.deepEqual([...l].map((p) => [p.name, p.kills, p.beaten]), [['ann', 7, 0], ['bob', 0, 0], ['constructor', 0, 0]]);
});
