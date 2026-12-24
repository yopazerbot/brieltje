import assert from 'node:assert/strict';
import test from 'node:test';
import { brakeFor, HARD, ROOM, sightFor, speedFor } from './driverSight.ts';

/** Drives at someone standing still `far` m before the car's middle; m left before the bumper at the end. */
function drive(v, far, length = 4.6, dt = 1 / 30) {
  let at = 0;
  let most = 0;
  for (let t = 0; t < 40; t += dt) {
    const gap = far - at - length / 2 - 0.35;
    const seen = far - at < sightFor(v, length);
    const want = seen ? Math.min(v, speedFor(gap)) : v;
    const next = Math.max(want, v - (seen ? brakeFor(v, gap) : 5) * dt);
    most = Math.max(most, (v - next) / dt);
    v = next;
    at += v * dt;
    if (v === 0) break;
  }
  return { left: far - at - length / 2 - 0.35, most };
}

test('at any speed of the village and its roads, someone standing in the way is left standing', () => {
  for (const v of [4, 8, 13.9, 17.4, 22]) {
    const { left, most } = drive(v, 150);
    assert.ok(left > ROOM - 1 && left < ROOM + 1.5, `${v} m/s: ${left.toFixed(2)} m left`);
    assert.ok(most < 5.01, `${v} m/s: braked ${most.toFixed(1)} m/s2`);
  }
});

test('someone who steps out at 25 m is spared by the pedal on the floor, not at 8 m', () => {
  const late = drive(13.9, 25);
  assert.ok(late.left > 0.3, `${late.left.toFixed(2)} m left`);
  assert.ok(late.most <= HARD + 0.01);
  assert.ok(drive(13.9, 8).left < 0);
});
