// Which mat or seat a point is on, and whether there is time for a turn in the air (toys/where.ts).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { FLIP, flipAngle, flipTime, matUnder, onSeat, overMat, PAD, padAhead, seatAt } = await import('./where.ts');
const { SEAT } = await import('./swingArc.ts');
const { BOUNCE, heightOf } = await import('./spring.ts');

test('a mat is found from over it, not from its pad', () => {
  const mats = [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 50, y: 3, z: -20, yaw: 1 }];
  assert.equal(matUnder(mats, 50.9, -20.9), 1);
  assert.equal(matUnder(mats, 51.4, -20), -1);
  assert.ok(Math.abs(overMat(mats[1], 3.5) + 0.4) < 1e-9);
});

test('a seat at any angle and any turn of its frame is found again from where it is', () => {
  for (const yaw of [0, 0.7, Math.PI / 2, -2.4])
    for (const a of [-1, -0.4, 0, 0.2, 1.05]) {
      const s = { x: 12, y: 2, z: -7, yaw };
      const [x, y, z] = seatAt(s, a);
      assert.ok(Math.abs(onSeat(s, x, y, z) - a) < 1e-9, `${yaw} ${a}`);
      assert.equal(onSeat(s, x + Math.cos(yaw) * 0.3, y, z - Math.sin(yaw) * 0.3), null, 'the seat beside it');
    }
});

test('how far the pad is ahead: to its edge the way you look, never when you look past it or away', () => {
  const m = { x: 10, y: 0, z: -5, yaw: 0 };
  assert.ok(Math.abs(padAhead(m, 10, -5 + PAD + 0.5, 0) - 0.5) < 1e-9, 'from its +z side, looking to -z');
  assert.ok(Math.abs(padAhead(m, 10 + PAD + 0.3, -5, Math.PI / 2) - 0.3) < 1e-9, 'from its +x side, looking to -x');
  assert.equal(padAhead(m, 10, -5 + PAD + 0.5, Math.PI), Infinity, 'turned away');
  assert.equal(padAhead(m, 10, -5 + PAD + 0.5, 1.2), Infinity, 'past it');
  assert.ok(padAhead(m, 10, -5 + PAD + 0.5, 0.5) > 0.5, 'at a slant it is further');
});

test('someone standing or walking by a swing is not on it', () => {
  const s = { x: 0, y: 0, z: 0, yaw: 0 };
  for (let z = -2; z <= 2; z += 0.05) assert.equal(onSeat(s, 0, 0, z), null, `${z}`);
  assert.ok(SEAT.top > 0.3, 'the seat hangs well over the ground');
});

test('a turn in the air: only with time for it, two from the highest bounces, never into the mat', () => {
  assert.equal(flipTime(0, 2), 0, 'a small hop');
  assert.ok(flipTime(0, 5) > 0.55);
  assert.equal(flipTime(0, BOUNCE.best), FLIP.quick, 'the best bounce leaves room for two');
  for (let vy = -3; vy < 7.1; vy += 0.25)
    for (let h = 0; h < heightOf(7); h += 0.1) {
      const len = flipTime(h, vy);
      const end = h + vy * len - 0.5 * 9.81 * len * len;
      assert.ok(len === 0 || end > 0, `${h} m, ${vy} m/s: ends ${end.toFixed(2)} m over the mat`);
    }
  assert.equal(flipAngle(0, 0.6), 0);
  assert.ok(Math.abs(flipAngle(0.6, 0.6) - Math.PI * 2) < 1e-9);
  let was = -1;
  for (let t = 0; t <= 0.6; t += 0.01) {
    const a = flipAngle(t, 0.6);
    assert.ok(a > was);
    was = a;
  }
});
