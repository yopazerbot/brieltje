// The way on foot to a game (src/toys/ways.ts): round what stands there, never through it, and none through a wall.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Ways } from './ways.ts';

/** Walks from (x, z) as the games do: where it goes, and how far it was. */
function walk(ways, x, z, free) {
  let far = 0;
  for (let n = 0; n < 400; n++) {
    const to = ways.next(x, z);
    if (!to) return null;
    const d = Math.hypot(to[0] - x, to[1] - z);
    if (d < 0.02) return { x, z, far };
    const s = Math.min(d, 0.05);
    x += ((to[0] - x) / d) * s;
    z += ((to[1] - z) / d) * s;
    far += s;
    assert.ok(free(x, z), `walked into something at ${x.toFixed(2)}, ${z.toFixed(2)}`);
  }
  assert.fail('never there');
}
const know = (ways) => { while (!ways.work(50)); return ways; };

test('an open floor: straight there, to the very place', () => {
  const ways = know(new Ways(0, 0, 3.2, () => true, [[0.04, 0.03]]));
  assert.ok(Math.abs(ways.far(2, 1) - Math.hypot(2, 1)) < 0.35);
  const end = walk(ways, 2, 1, () => true);
  assert.ok(Math.hypot(end.x - 0.04, end.z - 0.03) < 0.03);
  assert.ok(end.far < Math.hypot(2, 1) * 1.05);
});

test('a table in between: round it', () => {
  const table = (x, z, by) => Math.abs(x) < 1 + by && Math.abs(z - 1.2) < 0.3 + by;
  const ways = know(new Ways(0, 0, 3.2, (x, z) => !table(x, z, 0.15), [[0, 0]]));
  const end = walk(ways, 0.1, 2.4, (x, z) => !table(x, z, 0));
  assert.ok(Math.hypot(end.x, end.z) < 0.03);
  assert.ok(end.far > 2.6 && end.far < 4);
});

test('a wall in between: no way, however near', () => {
  const ways = know(new Ways(0, 0, 3.2, (x, z) => Math.abs(z - 1) > 0.25, [[0, 0]]));
  assert.equal(ways.far(0, 1.6), Infinity);
  assert.equal(ways.next(0, 1.6), null);
  assert.ok(ways.far(0, 0.5) < 0.7);
});

test('close to a chair one still finds the way; beyond its reach there is none', () => {
  const ways = know(new Ways(0, 0, 2, (x, z) => Math.hypot(x - 1, z) > 0.4, [[0, 0]]));
  assert.ok(ways.far(1.3, 0.2) < 2.2, 'right against it');
  assert.equal(ways.far(3, 0), Infinity);
});

test('what is moved or comes later is seen a few seconds on', () => {
  let shut = true;
  const ways = new Ways(0, 0, 2, () => !shut, [[0, 0]]);
  for (let t = 0; t < 2; t += 0.1) ways.update(0.1);
  assert.equal(ways.far(1, 0), Infinity, 'the room is not there yet');
  shut = false;
  for (let t = 0; t < 4; t += 0.1) ways.update(0.1);
  assert.ok(ways.far(1, 0) < 1.1);
  shut = true;
  ways.update(3.1);
  assert.ok(ways.far(1, 0) < 1.1, 'as it was until all is known anew');
});

test('more than one end: the nearest, and a little work at a time', () => {
  const ways = new Ways(0, 0, 3.2, () => true, [[-1, 0], [1, 0]]);
  let n = 0;
  while (!ways.work(60)) n++;
  assert.ok(n > 10, 'not all in one frame');
  assert.ok(ways.far(1.5, 0) < 0.6 && ways.far(-1.5, 0) < 0.6);
  const end = walk(ways, 2, 0.3, () => true);
  assert.ok(Math.hypot(end.x - 1, end.z) < 0.03);
});
