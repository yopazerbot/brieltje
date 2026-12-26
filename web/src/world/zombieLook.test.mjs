// What the zombies of a wave wear on this page (world/zombieLook.ts), and that nothing of it is fetched before its time.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { shareShape } from './beachShape.ts';
import { Clothes, crewOfKind, figuresOf, printOf, PRINTS } from './zombieLook.ts';

const all = () => true, none = () => false;
const brk = (wave, next = []) => ({ wave, on: false, crew: ['x'], next }), wave = (n, crew = [], next = []) => ({ wave: n, on: true, crew, next });

test('a crew comes on in the break before its wave, and off in the break after it; its files are asked for the wave before', () => {
  const c = new Clothes();
  assert.deepEqual(c.step(wave(3, [], ['beach']), none, true), ['beach'], 'fetched during wave 3');
  assert.deepEqual(c.worn, []);
  c.step(brk(3, ['beach']), all, true);
  assert.deepEqual(c.worn, [], 'the fallen ones of wave 3 still lie there');
  c.step(brk(3, ['beach']), all, false);
  assert.deepEqual(c.worn, ['beach']);
  assert.deepEqual(c.step(wave(4, ['beach']), all, false), [], 'nothing to fetch for a usual wave');
  c.step(wave(4, ['beach']), all, true);
  c.step(brk(4), all, true);
  assert.deepEqual(c.worn, ['beach'], 'not while one is to be seen');
  c.step(brk(4), all, false);
  assert.deepEqual(c.worn, []);
});

test('too late is too late: that wave stays the usual zombies\', however soon the files come after its beginning', () => {
  const c = new Clothes();
  c.step(brk(3, ['ward']), none, false);
  c.step(wave(4, ['ward']), none, false);
  for (const seen of [true, false, true]) {
    c.step(wave(4, ['ward']), all, seen); // a moment without one in the middle of a wave changes nothing
    assert.deepEqual(c.worn, []);
  }
});

test('they never change with one in sight, whatever is said in between', () => {
  const c = new Clothes(), says = [brk(1, ['beach']), wave(2, ['beach']), wave(2, ['ward']), brk(2, ['ward']), wave(3), wave(9, ['ward']), brk(9), brk(9, ['ward', 'beach'])];
  c.step(brk(3, ['beach']), all, false);
  for (const s of says) {
    c.step(s, all, true);
    assert.deepEqual(c.worn, ['beach']);
  }
});

test('a wave chosen at once (the admin) has its crew if that one is there', () => {
  const c = new Clothes();
  c.step(wave(2), all, true);
  c.step(wave(4, ['ward']), all, false);
  assert.deepEqual(c.worn, ['ward']);
});

test('a wave chosen in the middle of another: as soon as the old ones are gone, and only once', () => {
  const c = new Clothes();
  c.step(brk(3, ['beach']), all, false);
  c.step(wave(4, ['beach']), all, true);
  c.step(wave(9, ['ward']), all, true);
  assert.deepEqual(c.worn, ['beach']);
  c.step(wave(9, ['ward']), (x) => x === 'beach', false);
  assert.deepEqual(c.worn, [], 'nobody had fetched them');
  c.step(wave(9, ['ward']), all, false);
  assert.deepEqual(c.worn, []);
});

test('who comes in during a wave sees the usual ones till the next', () => {
  const c = new Clothes();
  assert.deepEqual(c.step(wave(6, ['ward'], []), none, false), [], 'and doesn\'t fetch what comes too late');
  c.step(wave(6, ['ward'], []), all, true);
  assert.deepEqual(c.worn, []);
});

test('two in one wave: with one of them missing the other comes alone; another preset without them: the usual ones for the rest of it', () => {
  const c = new Clothes();
  c.step(brk(17, ['ward', 'beach']), (x) => x === 'beach', false);
  assert.deepEqual(c.worn, ['beach']);
  c.step(brk(17, ['ward', 'beach']), all, false);
  assert.deepEqual(c.worn, ['ward', 'beach']);
  c.step(wave(18, ['ward', 'beach']), none, true);
  assert.deepEqual(c.worn, []);
  c.step(wave(18, ['ward', 'beach']), all, true);
  assert.deepEqual(c.worn, []);
});

test('the beach crew in other colours: by the wave they are dressed for, never changed while one is to be seen', () => {
  const c = new Clothes();
  c.step(brk(3, ['beach']), all, false);
  assert.equal(c.for, 4);
  c.step(wave(4, ['beach'], ['beach']), all, true);
  c.step(brk(4, ['beach']), all, true);
  assert.equal(c.for, 4);
  c.step(brk(4, ['beach']), all, false);
  assert.equal(c.for, 5);
  assert.deepEqual(new Set([4, 6, 8, 10].map(printOf)), new Set([0, 1, 2, 3]));
  const { prints, sets } = JSON.parse(readFileSync(new URL('./beachSets.json', import.meta.url), 'utf8'));
  assert.equal(prints.length + 1, PRINTS);
  for (const p of prints) for (const [kind, list] of Object.entries(p)) {
    assert.equal(list.length, sets[kind].length);
    for (const s of list) assert.ok(!('skin' in s) && !('hair' in s) && Object.values(s).every((v) => /^#[0-9a-f]{6}$/.test(v)), 'only cloth has other colours');
  }
});

test('the game over: as always at once', () => {
  const c = new Clothes();
  c.step(brk(3, ['beach']), all, false);
  assert.deepEqual(c.step(null, all, true), []);
  assert.deepEqual(c.worn, []);
});

test('whose a kind is, and which figures a preset has', () => {
  assert.deepEqual([0, 2, 3, 4].map((k) => crewOfKind([], k)), [null, null, null, null]);
  assert.deepEqual([0, 2, 3, 4].map((k) => crewOfKind(['ward'], k)), ['ward', 'ward', 'ward', 'ward']);
  assert.deepEqual(new Set([0, 2, 3, 4].map((k) => crewOfKind(['ward', 'beach'], k))), new Set(['ward', 'beach']));
  assert.deepEqual([figuresOf('ward', false), figuresOf('ward', true), figuresOf('beach', true)], ['ward', 'wardLow', 'beachLow']);
});

test('no page has them in what it loads at its start: their modules come with an import() of their own', () => {
  const text = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  for (const file of ['./zombies.ts', '../main.ts', './horde.ts', './zombieLook.ts']) {
    assert.doesNotMatch(text(file), /^import (?!type)[^\n]*'\.\/(world\/)?(beach|ward)(Low)?'/m, file);
  }
  for (const name of ['beach', 'beachLow', 'ward', 'wardLow']) assert.match(text('./zombies.ts'), new RegExp(`import\\('\\./${name}'\\)`), name);
});

test('two looks in one shape: each has its own triangles and those of both', () => {
  // Five triangles of three points each: both's, the first's, the second's, both's (a suit on the second), the first's.
  const whose = [0, 1, 2, 3, 1], geo = { index: { array: Uint16Array.from({ length: 15 }, (_, i) => i) }, userData: {} };
  shareShape(geo, (i) => whose[Math.floor(i / 3)]);
  const faces = geo.userData.looks.map((l) => [...new Set([...l].map((i) => Math.floor(i / 3)))]);
  assert.deepEqual(faces, [[0, 1, 3, 4], [0, 2, 3]]);
});
