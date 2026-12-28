// A place of the portals' list by its number (src/ui/typedNumber.ts), also where that has two digits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PORTALS } from '../../shared/portals.mjs';
import { TypedNumber } from './typedNumber.ts';

/** What the keys of `typed` ask for, `gap` ms between them, looked at 60 times a second for three seconds. */
function go(typed, gap, max = 13) {
  const n = new TypedNumber(max), out = [];
  for (let i = 0; i < 180; i++) {
    const at = (i * 1000) / 60, before = ((i - 1) * 1000) / 60;
    let bits = 0;
    [...typed].forEach((c, k) => k * gap > before && k * gap <= at && (bits |= bits & (1 << Number(c)) ? 1024 << Number(c) : 1 << Number(c))); // (as controls/input.ts)
    const got = n.take(bits, at);
    if (got) out.push(got);
  }
  return out;
}

test('a place under ten goes at once, a 1 only once no second digit came', () => {
  const n = new TypedNumber(13);
  assert.equal(n.take(1 << 7, 0), 7);
  assert.equal(n.take(1 << 1, 10), 0);
  assert.equal(n.first, 1, 'its row is marked meanwhile');
  assert.equal(n.take(0, 400), 0);
  assert.equal(n.take(0, 700), 1);
  assert.equal(n.take(0, 1500), 0, 'and only once');
});

test('every place there is can be typed, slowly, quickly, or all in one slow picture', () => {
  for (let place = 1; place <= PORTALS.length; place++) {
    for (const gap of [0, 5, 30, 200, 500]) assert.deepEqual(go(String(place), gap, PORTALS.length), [place], `${place} at ${gap} ms`);
  }
});

test('a number that is no place: its last digit counts', () => {
  assert.deepEqual(go('15', 200), [5]);
  assert.deepEqual(go('0', 200), []);
  assert.deepEqual(go('9', 200, 8), []);
  assert.deepEqual(go('1', 200, 8), [1], 'with fewer than ten a 1 goes at once');
  assert.equal(new TypedNumber(8).take(1 << 1, 0), 1);
});

test('walking off forgets what was typed', () => {
  const n = new TypedNumber(13);
  n.take(1 << 1, 0);
  n.done();
  assert.equal(n.take(1 << 2, 100), 2);
});
