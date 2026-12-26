// What the way to the village points out (ui/waitThings.ts), and the board of things to do (ui/thingsBoard.ts): every picture
// is there, the market only while it stands, never one thing twice, and "Show the way" ends out of doors.
// Run: node --test src/ui/waitThings.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (e) {
      if (!specifier.startsWith('.')) throw e;
      return next(`${specifier}.ts`, context);
    }
  },
});
const { two, waitPictureNames, waitThings } = await import('./waitThings.ts');
const { fakeDay } = await import('../world/season.ts');
const picture = (name) => existsSync(new URL(`../../public/things/${name}.webp`, import.meta.url));
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const AT = Array.from({ length: 200 }, (_, i) => i / 200);

test('two of a list, every pair comes up, never one thing twice', () => {
  const list = ['a', 'b', 'c', 'd'];
  const pairs = new Set(AT.map((at) => two(list, at).join('')));
  assert.equal(pairs.size, 12);
  for (const p of pairs) assert.notEqual(p[0], p[1]);
  assert.equal(two(list, 1).length, 2);
});

test('the way to the village: three things, the first what is on at the square, all their pictures there and fetched ahead', () => {
  for (const [day, first] of [['2026-12-26', 'market'], ['2027-01-05', 'square-christmas'], ['2027-06-01', 'square']]) {
    fakeDay(day);
    for (const at of AT) for (const casual of [true, false]) {
      const things = waitThings(false, casual, at);
      const names = things.map((x) => x.picture);
      assert.equal(names[0], first, day);
      assert.equal(new Set(names).size, 3);
      for (const name of names) assert.ok(picture(name) && waitPictureNames(at).includes(name), name);
    }
  }
  assert.deepEqual(waitThings(true, false).map((x) => x.picture), ['zombies']);
  assert.ok(waitPictureNames().includes('zombies'));
  fakeDay(null);
});

test('the board: a picture and the texts for every tile, in both languages', () => {
  const board = read('./thingsBoard.ts');
  const ids = [...board.matchAll(/^    id: '([a-z]+)', title: '([A-Za-z.]+)', where: '([A-Za-z.]+)'/gm)];
  assert.equal(ids.length, 18);
  const texts = read('../i18n.ts');
  for (const [, id, title, where] of ids) {
    assert.ok(picture(id), id);
    for (const key of [title, where]) assert.equal(texts.split(`'${key}':`).length - 1, 2, key);
  }
  for (const [, key] of board.matchAll(/'(todo\.[A-Za-z.]+)'/g)) assert.equal(texts.split(`'${key}':`).length - 1, 2, key);
});

test('"Show the way" to a room to walk into ends out of doors, a step before its door', async () => {
  const json = (file) => JSON.parse(read(`../../shared/${file}`));
  const [{ makeChurch }, { makeCornerCafe }, { makeCafe }, { makeKeet }, { makeLanHall }] = await Promise.all(['church', 'cornerCafe', 'sparrenhof', 'keet', 'lanHall'].map((m) => import(`../../shared/${m}.mjs`)));
  const inside = { church: makeChurch(json('church.json'), 0), cafe: makeCornerCafe(json('corner_cafe.json'), 0), sparrenhof: makeCafe(json('sparrenhof.json'), 0), lan: makeLanHall(json('lan_hall.json'), 0), pool: makeKeet(json('../src/data/keet_shell.json'), json('../src/data/keet_rooms.json')) };
  const board = read('./thingsBoard.ts');
  for (const [id, place] of Object.entries(inside)) {
    const [, x, z] = new RegExp(`id: '${id}',[\\s\\S]*?way: \\{ x: (-?[\\d.]+), z: (-?[\\d.]+) \\}`).exec(board).map(Number);
    assert.equal(place.contains(x, z), false, `${id}: the way ends inside it`);
    let near = false;
    for (let a = 0; a < 6.3; a += 0.1) near ||= place.contains(x + 2.2 * Math.cos(a), z + 2.2 * Math.sin(a));
    assert.ok(near, `${id}: the way ends far from it`);
  }
});
