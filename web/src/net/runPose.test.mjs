// node --test src/net/runPose.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { bendOf, bent, ELBOW, elbowMore, HEEL, heelMore, offThigh, THIGH, thumbAt, UPRIGHT } from './runPose.ts';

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
  // Measured on the man's clips: the upper back 21 (jog) and 24 (sprint) degrees over, 2 standing (the woman's 17, 20, -2).
  for (const [stands, jogs, runs] of [[2, 21, 24], [-2, 17, 20]]) {
    const jog = jogs - sum(UPRIGHT.Jog.back) - stands, run = runs - sum(UPRIGHT.Run.back) - stands;
    assert.ok(jog > 0 && jog < 7 && run > 5 && run < 12, `${jog.toFixed(1)} ${run.toFixed(1)}`);
  }
  for (const s of Object.values(UPRIGHT)) assert.ok(s.chin < s.back.reduce((x, y) => x + y, 0));
});

test('fingers bend more towards the little finger, more on the run, never to a tight fist', () => {
  const order = ['Index', 'Middle', 'Ring', 'Pinky'];
  const all = (f, run) => [0, 1, 2].reduce((sum, j) => sum + bent(f, j, run), 0) * D;
  for (const run of [0, 0.5, 1]) for (let i = 1; i < order.length; i++) assert.ok(all(order[i], run) > all(order[i - 1], run));
  for (const f of order) {
    for (const j of [0, 1, 2]) assert.ok(bent(f, j, 0) < bent(f, j, 1));
    // Hanging, the tips bend least and point down and in; on the run they come round towards the palm, 270 being a tight fist.
    assert.ok(bent(f, 2, 0) < bent(f, 0, 0) && bent(f, 2, 0) < bent(f, 1, 0));
    assert.ok(all(f, 0) > 75 && all(f, 0) < 120, `${f} hanging ${all(f, 0).toFixed(0)}`);
    assert.ok(all(f, 1) > 170 && all(f, 1) < 215, `${f} running ${all(f, 1).toFixed(0)}`);
  }
});

test('round a bar every finger goes at least a third of a turn, and bends as a finger can', () => {
  for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
    const [a, b, c] = [0, 1, 2].map((j) => bent(f, j, 'bar') * D);
    assert.ok(a + b + c > 120 && a + b + c < 200, `${f} ${(a + b + c).toFixed(0)}`);
    assert.ok(b > a && b <= 100 && c < b, f); // the middle joint does most
  }
});

test('the right thumb is the left one in a mirror, and every turn is a whole one', () => {
  const at = (body, joint, run, left) => { let q; thumbAt(body, joint, run, left, { set: (...v) => void (q = v) }); return q; };
  for (const body of [0, 1]) for (const run of [0, 0.3, 1, 'bar']) for (const j of [0, 1, 2]) {
    const [l, r] = [at(body, j, run, true), at(body, j, run, false)];
    assert.ok(Math.abs(Math.hypot(...l) - 1) < 1e-9);
    assert.deepEqual(r, [l[0], -l[1], -l[2], l[3]]);
  }
});

test('a fist that comes near the thigh at a sprint goes round it, without a jump', () => {
  assert.equal(offThigh(0.3, 0.8), 0);
  assert.ok(offThigh(THIGH.near - 1e-6, 0.8) < 1e-5, 'starts from nothing');
  for (const away of [1, 0.8, 0.4]) for (let d = 0.02; d < THIGH.near; d += 0.004) {
    const go = offThigh(d, away);
    const after = Math.hypot(d + go * away, go * Math.sqrt(1 - away * away));
    assert.ok(Math.abs(after - THIGH.near) < 1e-9, `${d.toFixed(3)} at ${away}: ${after.toFixed(3)}`);
  }
});

test('a joint tells how far it is bent, whichever way round its turn is written', () => {
  for (const deg of [-10, 0, 20, 84, 120]) {
    const [x, w] = [-Math.sin(deg / D / 2), Math.cos(deg / D / 2)];
    assert.ok(Math.abs(bendOf({ x, w }) * D - deg) < 1e-9);
    assert.ok(Math.abs(bendOf({ x: -x, w: -w }) * D - deg) < 1e-9);
  }
});
