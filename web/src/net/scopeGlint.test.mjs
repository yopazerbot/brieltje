// node --test src/net/scopeGlint.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { GLINT_FROM, scopeOnYou } from './scopeGlint.ts';

const EYES = 1.65; // a player's own, standing
/** Someone `m` off with a rifle on `at`, `beside` degrees off it; whether it glints for `you`. */
const glints = (m, at, you = at, beside = 0, feet = 0) => {
  const [dx, dy, dz] = [at.x + m, at.y - feet - 1.55, at.z];
  const far = Math.hypot(dx, dy, dz), turn = (beside * Math.PI) / 180;
  const [x, z] = [dx * Math.cos(turn) - dz * Math.sin(turn), dx * Math.sin(turn) + dz * Math.cos(turn)];
  return scopeOnYou(-m, feet, 0, x / far, dy / far, z / far, you);
};
const eyes = { x: 0, y: EYES, z: 0 };

test('on level ground a scope on you glints from 12 m on (it was 18: measured from their feet)', () => {
  assert.ok(!glints(GLINT_FROM - 0.2, eyes));
  for (const m of [GLINT_FROM + 0.1, 14, 18, 40, 300]) assert.ok(glints(m, eyes), `${m} m`);
});

test('one that points beside you does not', () => {
  for (const m of [13, 30, 100]) {
    assert.ok(glints(m, eyes, eyes, 4), `4 degrees at ${m} m`);
    assert.ok(!glints(m, eyes, eyes, 6), `6 degrees at ${m} m`);
  }
});

test('from a roof, straight down at you', () => assert.ok(glints(14, eyes, eyes, 0, 10)));

test('filmed from behind it is you they aim at: the camera 3 m behind you saw no glint from the side nearer than 33 m', () => {
  const chest = { x: 0, y: 1.3, z: 0 }, camera = { x: 0, y: EYES + 0.34, z: 3 };
  assert.ok(glints(15, chest));
  assert.ok(!glints(30, chest, camera));
});
