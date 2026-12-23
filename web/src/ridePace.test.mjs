import test from 'node:test';
import assert from 'node:assert/strict';
import { RidePace, blurAmount } from './ridePace.ts';

const at = (x, z = 0, yaw = 0) => ({ x, y: 0, z, yaw });

test('a steady drive gives its speed, on even and on uneven frames', () => {
  const p = new RidePace();
  let x = 0;
  for (let i = 0; i < 120; i++) {
    const dt = i % 3 ? 1 / 60 : 1 / 30;
    x += 15 * dt;
    p.step(dt, at(x));
  }
  assert.ok(Math.abs(p.speed - 15) < 0.2, String(p.speed));
  assert.ok(Math.abs(p.turn) < 1e-6);
});

test('a trip to another place is no speed, and getting out ends it', () => {
  const p = new RidePace();
  for (let i = 0; i < 60; i++) p.step(1 / 60, at(i * 0.25));
  assert.ok(p.speed > 10);
  p.step(1 / 60, at(900));
  assert.equal(p.speed, 0);
  p.step(1 / 60, at(900.25));
  p.step(1 / 60, null);
  assert.equal(p.speed, 0);
  p.step(1 / 60, at(5)); // into another car: its first frame has no speed yet
  assert.equal(p.speed, 0);
});

test('a turn past half round goes the short way', () => {
  const p = new RidePace();
  let yaw = Math.PI - 0.2;
  for (let i = 0; i < 60; i++) p.step(1 / 60, at(0, 0, Math.atan2(Math.sin(yaw += 0.01), Math.cos(yaw))));
  assert.ok(Math.abs(p.turn - 0.6) < 0.02, String(p.turn));
});

test('a frame without time, or with a place that is no number, breaks nothing', () => {
  const p = new RidePace();
  p.step(1 / 60, at(0));
  p.step(0, at(1));
  p.step(1 / 60, at(NaN));
  p.step(1 / 60, at(1));
  assert.ok(Number.isFinite(p.speed) && Number.isFinite(p.turn));
});

test('no blur at a walking pace or in a car park, all of it on the open road', () => {
  assert.equal(blurAmount(0), 0);
  assert.equal(blurAmount(4.9), 0);
  assert.ok(blurAmount(9) > 0 && blurAmount(9) < 0.5);
  assert.equal(blurAmount(20), 1);
});
