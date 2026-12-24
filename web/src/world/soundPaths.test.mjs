// node --test src/world/soundPaths.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Around, echoes, ECHO, hidden, LOOK, muffled } from './soundPaths.ts';

/** Walls made of boxes: [x0, x1, z0, z1, height, mat?, thick?]. */
const town = (...boxes) => ({
  clearance(a, b, _skip, give) {
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    for (let t = 0.1; t < len; t += 0.1) {
      const k = t / len, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
      for (const [x0, x1, z0, z1, h, mat, thick = 1] of boxes) if (x > x0 && x < x1 && z > z0 && z < z1 && y < h && !give?.({ mat, thick })) return Math.max(0, t - 0.1) / len;
    }
    return 1;
  },
});
const at = (x, z, y = 1.6) => ({ x, y, z });
const HOUSE = [-6, 6, -15, -5, 8];

test('in the open nothing is in the way; behind a house nearly all of the bright part goes', () => {
  assert.equal(hidden(town(), at(0, 0), at(0, -40)), 0);
  assert.equal(hidden(town(HOUSE), at(0, 0), at(0, -20)), 1);
  assert.ok(muffled(1).cut < 1000 && muffled(1).gain < 0.6);
  assert.deepEqual(muffled(0), { cut: 20000, gain: 1 });
});

test('round a corner it is between the two', () => {
  const h = hidden(town(HOUSE), at(5, 0), at(5, -20));
  assert.ok(h > 0.3 && h < 0.7, `${h}`);
});

test('a post, a hedge, wire and a garden wall take little', () => {
  assert.ok(hidden(town([-0.1, 0.1, -10.1, -9.9, 6]), at(0, 0), at(0, -20)) <= 0.3, 'a post');
  assert.equal(hidden(town([-30, 30, -11, -10, 3, 'hedge']), at(0, 0), at(0, -20)), 0, 'a hedge');
  assert.equal(hidden(town([-30, 30, -10.2, -10, 3, undefined, 0.03]), at(0, 0), at(0, -20)), 0, 'wire');
  assert.ok(hidden(town([-30, 30, -10.2, -10, 2]), at(0, 0), at(0, -20)) <= 0.6, 'a wall you hear over');
});

test('beside you nothing is in the way', () => assert.equal(hidden(town([-1, 1, -1, -0.5, 9]), at(0, 0), at(0, -2)), 0));

const look = (t, ear = at(0, 0, 3)) => { const a = new Around(); let n = 1; while (!a.look(t, ear)) n++; assert.equal(n, LOOK.ways); return a.d; };

test('in a field no echo; between two rows of houses one from each side, as late as sound needs', () => {
  assert.deepEqual(echoes(look(town())), []);
  const e = echoes(look(town([-40, -9, -80, 80, 7], [12, 40, -80, 80, 7])));
  assert.equal(e.length, 2);
  const [near, far] = e;
  assert.ok(Math.abs(near.delay - 18 / 343) < 0.003 && Math.abs(near.way - Math.PI / 2) < 1e-9, 'the near row, to the left');
  assert.ok(Math.abs(far.delay - 24 / 343) < 0.003 && Math.abs(far.way - (3 * Math.PI) / 2) < 1e-9, 'the far row, to the right');
  assert.ok(near.gain > far.gain && near.cut > far.cut);
});

test('a front across a square answers later and softer; a lone chimney hardly', () => {
  const front = echoes(look(town([-60, 60, -60, -30, 9])))[0], pole = echoes(look(town([-0.5, 0.5, -31, -30, 9])))[0];
  assert.ok(front.delay > 0.17 && front.delay < 0.18);
  assert.ok(front.gain > 0.05 && front.gain < 0.15, `${front.gain}`);
  assert.ok(pole.gain < front.gain * 0.5);
});

test('never more than a few, never louder than the sound itself', () => {
  const e = echoes([5, 9, 5, 9, 5, 9, 5, 9]);
  assert.equal(e.length, ECHO.most);
  for (const q of e) assert.ok(q.gain > 0 && q.gain <= ECHO.level && q.delay > 0);
  assert.deepEqual(echoes(new Array(8).fill(1)), [], 'in a cupboard it is part of the shot');
});
