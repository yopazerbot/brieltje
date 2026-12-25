// The one thing the Use key does, and the line at the bottom of the screen that says so (src/useKey.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atHand, ORDER } from './useKey.ts';

/** All of `names` at hand; those in `mute` only have a line (a full car, a taken bike). Returns what the line names and what E did. */
function press(names, mute = []) {
  let did = null;
  const near = Object.fromEntries(names.map((k) => [k, { line: () => k, use: mute.includes(k) ? undefined : () => { did = k; } }]));
  const h = atHand(near);
  h?.use?.();
  return [h?.line() ?? '', did];
}

test('with any two things at hand E does what the line says, and only that', () => {
  for (const a of ORDER) {
    for (const b of ORDER) {
      if (a === b) continue;
      const first = ORDER.indexOf(a) < ORDER.indexOf(b) ? a : b;
      assert.deepEqual(press([b, a]), [first, first], `${a} + ${b}`);
      assert.deepEqual(press([a, b], [a]), [b, b], `${a} (only a line) + ${b}`);
      assert.deepEqual(press([a, b], [a, b]), [first, null], `${a} + ${b}, neither to be used`);
    }
  }
});

test('nothing at hand: no line and nothing to do', () => {
  assert.equal(atHand({}), null);
  assert.equal(atHand({ car: null, door: false, tag: '' }), null);
});

test('out of what you are in goes before all that stands beside it; the player you caught before both', () => {
  const beside = ['door', 'ball', 'stall', 'supply', 'street', 'car', 'horse', 'bike', 'heli', 'rider', 'sint', 'church', 'board', 'swing', 'game', 'bench'];
  for (const inIt of ['heliOut', 'carOut', 'riderOff', 'horseOff', 'bikeOff', 'seat']) for (const b of beside) assert.deepEqual(press([b, inIt]), [inIt, inIt]);
  for (const b of [...beside, 'seat', 'horseOff']) assert.deepEqual(press([b, 'tag']), ['tag', 'tag']);
  assert.deepEqual(press(['rider', 'heli']), ['heli', 'heli'], 'one riding by never takes the place of what you walked up to');
});

test('main.ts asks here and nowhere else: a new thing to use goes into ORDER and into its `hand`', () => {
  const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');
  const start = main.indexOf('const hand = atHand({'), hand = main.slice(start, main.indexOf('\n    });\n', start));
  assert.ok(start > 0);
  const names = [...hand.matchAll(/^ {6}([a-zA-Z]+): /gm)].map((m) => m[1]);
  assert.deepEqual([...names].sort(), [...ORDER].sort());
  // The portal's list takes the key before, a turret in your pocket what is left of it after (both read it themselves).
  const reads = main.split('\n').filter((l) => /\bframe\.usePressed\b/.test(l) && !/^\s*frame\.usePressed = false;$/.test(l)).map((l) => l.trim());
  assert.equal(reads.length, 3, `these read the use key:\n${reads.join('\n')}`);
});
