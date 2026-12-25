// Who is drawn as a thin screen, for a camera behind you (src/net/seeThrough.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEE, signShare, solid } from './seeThrough.ts';

// The camera 2.4 m behind you and 1.9 m up, looking along -z; your chest at 1.3 m.
const eye = { x: 0, y: 1.9, z: 2.4 };
const you = { x: 0, y: 1.3, z: 0 };
const at = (x, z, y = 0) => solid(eye, you, { x, y, z });

test('one between the camera and you is a thin screen, one beside you or ahead of you is whole', () => {
  assert.ok(at(0, 1.2) < SEE.faint + 0.01);
  assert.ok(at(0.2, 0.9) < SEE.faint + 0.01);
  for (const [x, z] of [[0.75, 0], [-0.75, 0.2], [0, -1], [0.4, -0.6], [0, -8], [1.4, 1.2]]) assert.equal(at(x, z), 1, `${x}, ${z}`);
});

test('one right before the camera or in it too, a floor up or down not', () => {
  assert.ok(at(0.5, 2.2) < 0.25);
  assert.ok(at(-0.4, 2.8) < 0.25);
  assert.equal(at(0.8, 1.85), 1); // a metre off and beside the line, somebody at the next table: whole
  assert.equal(at(0, 1.2, 3.1), 1);
  assert.equal(at(0, 1.2, -2.8), 1);
});

test('in your own eyes only who stands in your face', () => {
  const own = (z) => solid({ x: 0, y: 1.65, z: 0 }, null, { x: 0, y: 0, z });
  assert.equal(own(-0.8), 1);
  assert.ok(own(-0.2) < 0.25);
});

test('walking through the line nobody pops: at most a tenth of them goes in 2 cm', () => {
  for (const path of [(s) => [s - 2, 1.2], (s) => [0.1, 3.6 - s], (s) => [s - 2, 0.5], (s) => [0.45, 3.6 - s]]) {
    let was = null;
    for (let s = 0; s < 4; s += 0.02) {
      const now = at(...path(s));
      assert.ok(now >= SEE.faint - 1e-9 && now <= 1);
      if (was !== null) assert.ok(Math.abs(now - was) < 0.1, `${was} to ${now} at ${path(s)}`);
      was = now;
    }
  }
});

test('a name over a head is gone by the camera and whole from 2.5 m, without a jump', () => {
  assert.equal(signShare(0.4), 0);
  assert.equal(signShare(1.5), 0);
  assert.equal(signShare(2.5), 1);
  assert.equal(signShare(40), 1);
  for (let m = 0; m < 4; m += 0.02) assert.ok(signShare(m + 0.02) - signShare(m) < 0.04, String(m));
});
