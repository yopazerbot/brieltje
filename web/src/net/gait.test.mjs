// node --test src/net/gait.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOB, bobOf, CHANGE, FACE, Facing, Gait, legsTo, MATCH, phaseFor, STEP, strideAt } from './gait.ts';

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

/** A figure going `way` (rad to the right of where it looks) for `s` seconds. */
const going = (f, way, s, free = true) => {
  let most = 0;
  for (let i = 0; i < s * 60; i++) {
    const was = f.turn;
    f.step(1 / 60, way, free);
    most = Math.max(most, Math.abs(f.turn - was) * 60);
  }
  return most;
};

test('the legs turn towards the way they go, as far as the waist allows, and the feet go the rest', () => {
  for (const [way, back] of [[0, false], [Math.PI / 4, false], [Math.PI / 2, false], [-Math.PI / 2, false], [Math.PI * 0.75, true], [-Math.PI * 0.75, true], [Math.PI, true]]) {
    const f = new Facing();
    going(f, way, 2);
    assert.equal(f.back, back, `${way}`);
    assert.ok(Math.abs(f.turn) <= FACE.most);
    const goes = f.turn + f.path + (back ? Math.PI : 0);
    assert.ok(Math.abs(Math.sin(goes - way)) < 0.01 && Math.cos(goes - way) > 0, `${way}: ${goes}`);
  }
  assert.ok(Math.abs(legsTo(0.4) - 0.4) < 1e-9 && legsTo(Math.PI / 2) > 0.9 && legsTo(-0.4) === -0.4);
});

test('left, right, left: they step back rather than swing their hips round; going on they turn after all', () => {
  const f = new Facing();
  going(f, -Math.PI / 2, 1);
  const turned = f.turn;
  assert.ok(turned < -0.9 && !f.back);
  f.step(1 / 60, Math.PI / 2, true);
  assert.ok(f.anew, 'back the way they came');
  going(f, Math.PI / 2, 0.4);
  assert.ok(f.back && !f.anew && Math.abs(f.turn - turned) < 0.05);
  going(f, -Math.PI / 2, 0.4);
  assert.ok(!f.back && Math.abs(f.turn - turned) < 0.05);
  const most = going(f, Math.PI / 2, 1.5);
  assert.ok(!f.back && f.turn > 0.9);
  assert.ok(most <= FACE.rate + 1e-6, `${most}`);
});

test('ahead or backwards: no flicking about straight aside, no change while they swing round', () => {
  const f = new Facing();
  let flips = 0;
  let was = f.back;
  for (let i = 0; i < 600; i++) {
    f.step(1 / 60, Math.PI / 2 + 0.15 * Math.sin(i * 0.9), true);
    if (f.back !== was) flips++;
    was = f.back;
  }
  assert.equal(flips, 0);
  going(f, Math.PI, 0.3, false);
  assert.equal(f.back, false);
  going(f, Math.PI, 0.3);
  assert.equal(f.back, true);
});

test('shorter steps, a flatter way: walking by the step, running by its time, within limits', () => {
  assert.equal(bobOf(false, 1, 3), 1);
  assert.ok(Math.abs(bobOf(false, 0.8, 1) - 0.64) < 1e-9);
  assert.ok(Math.abs(bobOf(true, 1, 0.9) - 0.81) < 1e-9);
  assert.equal(bobOf(true, 1, 2), BOB.most);
  assert.equal(bobOf(false, 0.1, 1), BOB.least);
});

test('setting off and turning back, the stride begins where the feet are: the one behind goes first', () => {
  // A walk: each foot 35 cm ahead of the hips as it lands (the left at 0), back to 35 behind at 0,6, then through the air.
  const n = 40;
  const feet = new Float32Array(4 * n);
  const foot = (u) => (u < 0.6 ? [0.35 - (0.7 * u) / 0.6, 0] : [-0.35 + (0.7 * (u - 0.6)) / 0.4, 0.1 * Math.sin((Math.PI * (u - 0.6)) / 0.4)]);
  for (let i = 0; i < n; i++) {
    const [l, up] = foot(i / n);
    const [r, upR] = foot((i / n + 0.5) % 1);
    feet.set([l, r, up, upR], 4 * i);
  }
  const near = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
  assert.ok(near(phaseFor(feet, 1, -0.35, 0.23, 0), 0.6 + MATCH.later) < 0.03, 'the left behind: off it goes');
  assert.ok(near(phaseFor(feet, 1, 0.23, -0.35, 0), 0.1 + MATCH.later) < 0.03, 'the right behind');
  assert.ok(near(phaseFor(feet, 1, -0.6, 0.6, 0), 0.5 + MATCH.later) < 0.1, 'further apart than a stride: its ends');
  assert.ok(near(phaseFor(feet, 1, 0, 0, -1), 0.8 + MATCH.later) < 0.03, 'side by side, the left first');
  assert.ok(near(phaseFor(feet, 1, 0, 0, 1), 0.3 + MATCH.later) < 0.03, 'and the right');
  assert.ok(near(phaseFor(feet, 0.5, -0.17, 0.11, 0), 0.6 + MATCH.later) < 0.03, 'a short stride');
  // A foot known to stand on the ground stands in it (out of a recorded turn: net/moves.ts), also when the feet are a little nearer at another moment.
  assert.ok(near(phaseFor(feet, 1, 0, 0, 0, -1), 0.3 + MATCH.later) < 0.03 && near(phaseFor(feet, 1, 0, 0, 0, 1), 0.8 + MATCH.later) < 0.03, 'the one that stands');
  for (let l = -0.4; l <= 0.4; l += 0.05) for (let r = -0.4; r <= 0.4; r += 0.05) for (const stands of [-1, 1]) {
    const i = Math.round(((phaseFor(feet, 1, l, r, 0, stands) - MATCH.later + 1) % 1) * n) % n;
    assert.ok(feet[4 * i + (stands < 0 ? 2 : 3)] <= MATCH.up, `${l.toFixed(2)} and ${r.toFixed(2)}: it is ${feet[4 * i + (stands < 0 ? 2 : 3)].toFixed(2)} m up`);
  }
});
