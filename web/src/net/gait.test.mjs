// node --test src/net/gait.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOB, bobOf, CHANGE, Gait, STEP, strideAt } from './gait.ts';

/** Steps a minute at `pace` m/s. */
const beat = (way, pace) => (60 * pace) / (strideAt(way, pace) / 2);

test('walking: the steps people take (treadmill studies: 101, 118 and 141 a minute at 1,0, 1,32 and 1,87 m/s)', () => {
  for (const [pace, steps] of [[1, 101], [1.32, 118], [1.87, 141]]) assert.ok(Math.abs(beat('walk', pace) - steps) < 11, `${pace}: ${beat('walk', pace)}`);
});

test('running: 150 to 175 a minute from the slowest jog to the sprint, more with the pace', () => {
  let was = 0;
  for (const pace of [1.96, 2.13, 2.3, 2.45, 2.8, 3.1, 3.5]) {
    const b = beat('run', pace);
    assert.ok(b >= 150 && b <= 175 && b > was, `${pace}: ${b}`);
    was = b;
  }
});

test('every way: longer steps and more of them as the pace grows, and never none', () => {
  for (const way of Object.keys(STEP)) {
    let len = 0;
    let steps = 0;
    for (let pace = 0.1; pace < 4; pace += 0.1) {
      assert.ok(strideAt(way, pace) > len && beat(way, pace) > steps, `${way} ${pace}`);
      len = strideAt(way, pace);
      steps = beat(way, pace);
    }
    assert.ok(strideAt(way, 0) > 0.1);
  }
});

test('a pace is a walk or a run: aiming (1,84 m/s at most) walks, a jog with the heaviest gun (1,96) runs', () => {
  const after = (pace, g = new Gait()) => {
    for (let i = 0; i < 60; i++) g.step(1 / 60, pace);
    return g.run;
  };
  assert.equal(after(1.84), false);
  assert.equal(after(1.96), true);
  const g = new Gait();
  after(2.45, g);
  assert.equal(after(1.84, g), false, 'raising the gun on the run');
  assert.equal(after(1.96, g), true, 'and lowering it');
});

test('the pace wavering about the change does not flick it over and back', () => {
  const g = new Gait();
  let flips = 0;
  let was = g.run;
  for (let i = 0; i < 600; i++) {
    const r = g.step(1 / 60, 1.88 + 0.06 * Math.sin(i * 1.7));
    if (r !== was) flips++;
    was = r;
  }
  assert.ok(flips <= 10 / CHANGE.hold && flips < 40, String(flips));
  const one = new Gait();
  one.step(1 / 60, 2.45);
  assert.equal(one.run, true);
  assert.equal(one.step(1 / 60, 1.5), true, 'held a moment');
});

test('sideways they keep side steps for longer', () => {
  const g = new Gait();
  for (let i = 0; i < 60; i++) g.step(1 / 60, 1.93, true);
  assert.equal(g.run, false);
  for (let i = 0; i < 60; i++) g.step(1 / 60, 2.45, true);
  assert.equal(g.run, true);
});

test('shorter steps, a flatter way: walking by the step, running by its time, within limits', () => {
  assert.equal(bobOf(false, 1, 3), 1);
  assert.ok(Math.abs(bobOf(false, 0.8, 1) - 0.64) < 1e-9);
  assert.ok(Math.abs(bobOf(true, 1, 0.9) - 0.81) < 1e-9);
  assert.equal(bobOf(true, 1, 2), BOB.most);
  assert.equal(bobOf(false, 0.1, 1), BOB.least);
});
