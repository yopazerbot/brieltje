// node --test src/net/runPose.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { curl, ELBOW, elbowMore, HANDS, HEEL, heelMore, UPRIGHT } from './runPose.ts';

const D = 180 / Math.PI;
test('on the run the elbows stay about square, and still swing', () => {
  const at = (deg) => deg + elbowMore(deg / D) * D;
  const [low, high] = [at(33), at(117)]; // the straightest and the most bent of the sprint's clip
  assert.ok(low > 65 && low < 80, `straightest ${low.toFixed(0)}`);
  assert.ok(high > 100 && high < 120, `most bent ${high.toFixed(0)}`);
  assert.ok(Math.abs(at(ELBOW.mean) - ELBOW.about) < 1e-6);
  for (let d = 10; d < 140; d++) assert.ok(at(d + 1) > at(d), 'never the other way round');
});

test('the heel comes up behind only once it is off the ground, and not above the knee', () => {
  assert.equal(heelMore(0), 0);
  assert.equal(heelMore(HEEL.from), 0);
  assert.ok(Math.abs(heelMore(0.45) - HEEL.most) < 1e-9);
  let last = 0;
  for (let h = 0; h < 0.6; h += 0.01) { assert.ok(heelMore(h) >= last); assert.ok(heelMore(h) - last < 0.012, 'no jump'); last = heelMore(h); }
});

test('the back comes up by what the strides stoop too much, the chin with less', () => {
  const sum = (a) => a.reduce((x, y) => x + y, 0) * D;
  // Measured on the clips: the upper back 27 (jog) and 30 (sprint) degrees over, 9 standing.
  assert.ok(27 - sum(UPRIGHT.Jog.back) > 9 && 27 - sum(UPRIGHT.Jog.back) < 16);
  assert.ok(30 - sum(UPRIGHT.Run.back) > 14 && 30 - sum(UPRIGHT.Run.back) < 21);
  for (const s of Object.values(UPRIGHT)) assert.ok(s.chin < s.back.reduce((x, y) => x + y, 0));
});

test('fingers curl more towards the little finger, more on the run, never to a tight fist', () => {
  const order = ['Index', 'Middle', 'Ring', 'Pinky'];
  for (const run of [0, 0.5, 1]) for (let i = 1; i < order.length; i++) assert.ok(curl(order[i], run) > curl(order[i - 1], run));
  for (const f of Object.keys(HANDS.rest)) assert.ok(curl(f, 0) < curl(f, 1) && curl(f, 1) < 0.75);
});
