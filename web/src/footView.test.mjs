// The third-person view on foot (src/footView.ts): the framing, how walls bring it in, and which way your figure faces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { backOff, facing, frameFor, Onto, turnOf, viewKey } from './footView.ts';

const DO = { alive: true, armed: false, aiming: false, flying: false, speed: 0, touch: false };

test('closer with a gun, closest when aiming, further off on the run', () => {
  const free = frameFor(DO), armed = frameFor({ ...DO, armed: true }), aim = frameFor({ ...DO, armed: true, aiming: true });
  assert.ok(free.dist > armed.dist && armed.dist > aim.dist);
  assert.ok(free.side === 0 && armed.side === 0, 'in the middle of the picture, with a gun too');
  assert.ok(aim.side > 0.3, 'over the shoulder only when aiming');
  assert.ok(1.65 + armed.lift > 1.85, 'the crosshair passes over your head');
  assert.ok(frameFor({ ...DO, speed: 5 }).dist > free.dist);
  assert.equal(frameFor({ ...DO, armed: true, aiming: true, speed: 5 }).dist, aim.dist, 'aiming on the move keeps its place');
  assert.ok(frameFor({ ...DO, touch: true }).dist < free.dist);
});

test('empty-handed the figure turns to where it walks, the short way, and keeps its way standing still', () => {
  let a = 3;
  for (let i = 0; i < 60; i++) a = facing(a, 0, 1.4 * -Math.sin(-3), 1.4 * -Math.cos(-3), false, 1 / 60);
  assert.ok(Math.abs(turnOf(a - -3)) < 0.01, `${a}`);
  let far = 0;
  let b = 3;
  for (let i = 0; i < 60; i++) {
    b = facing(b, 0, 1.4 * -Math.sin(-3), 1.4 * -Math.cos(-3), false, 1 / 60);
    far = Math.max(far, Math.abs(turnOf(b - Math.PI)));
  }
  assert.ok(far < 0.2, 'over the back, not all the way round');
  assert.equal(facing(1, 2, 0, 0, false, 1 / 60), 1);
});

test('turning round on the run it speeds up into the turn and out of it', () => {
  const spin = { v: 0, to: NaN };
  let a = 0;
  let fastest = 0;
  const first = [];
  for (let i = 0; i < 30; i++) {
    const b = facing(a, 0, 3 * -Math.sin(3.1), 3 * -Math.cos(3.1), false, 1 / 60, spin);
    const turn = Math.abs(turnOf(b - a));
    if (i < 3) first.push(turn);
    fastest = Math.max(fastest, turn * 60);
    a = b;
  }
  assert.ok(first[0] < 0.2 && first[0] < first[1] && first[1] < first[2], `eases in (was 0,52 rad in the first frame): ${first}`);
  assert.ok(fastest < 20, `at most about 18 rad/s: ${fastest}`);
  assert.ok(Math.abs(turnOf(a - 3.1)) < 0.1, `turned round in half a second: ${a}`);
  const stop = facing(a, 0, 0, 0, false, 1 / 60, spin);
  for (let i = 0, b = stop; i < 60; i++) b = facing(b, 0, 0, 0, false, 1 / 60, spin), (a = b);
  assert.ok(Math.abs(turnOf(a - 3.1)) < 0.01, 'stopped, it finishes the turn and stays');
});

test('the keys let go, it keeps the way they asked for while it glides aside, along a wall or round a trampoline', () => {
  const spin = { v: 0, to: NaN };
  let a = 0;
  for (let i = 0; i < 60; i++) a = facing(a, 0, 0.8, 0, false, 1 / 60, spin, 0); // pushing against it, sliding along it
  let most = 0;
  for (let i = 0; i < 24; i++) (a = facing(a, 0, 0.8, 0, false, 1 / 60, spin)), (most = Math.max(most, Math.abs(turnOf(a))));
  assert.ok(most < 0.02, `it stays turned to what you walked up to: ${most}`);
  for (let i = 0; i < 90; i++) a = facing(a, 0, 0.8, 0, false, 1 / 60, spin);
  assert.ok(Math.abs(turnOf(a + Math.PI / 2)) < 0.05, `carried on for longer it turns the way it goes: ${a}`);
});

test('with a gun up it faces where you look, also walking backwards', () => {
  let a = 0;
  for (let i = 0; i < 60; i++) a = facing(a, 1, 0, 2, true, 1 / 60);
  assert.ok(Math.abs(a - 1) < 0.01);
});

test('a wall brings the camera in front of it, never through', () => {
  assert.equal(backOff(() => true), 1);
  const k = backOff((v) => v < 0.4);
  assert.ok(k < 0.4 && k > 0.37, `${k}`);
  assert.equal(backOff(() => false), 0);
});

test('the view key: the other view, or the other shoulder while aiming', () => {
  assert.deepEqual(viewKey(false, false, 1), { third: true, side: 1 });
  assert.deepEqual(viewKey(false, true, 1), { third: true, side: 1 });
  assert.deepEqual(viewKey(true, true, 1), { third: true, side: -1 });
  assert.deepEqual(viewKey(true, false, -1), { third: false, side: -1 });
});

test('your figure turns to the way the keys ask for while it still moves the old way, without a jump', () => {
  const spin = { v: 0, to: NaN };
  let a = 0;
  let most = 0;
  // Running to yaw 0, the keys now ask for the way back: it turns before the run has changed.
  for (let i = 0; i < 30; i++) {
    const b = facing(a, 0, 0, -3, false, 1 / 60, spin, 3);
    most = Math.max(most, Math.abs(turnOf(b - a)));
    a = b;
  }
  assert.ok(Math.abs(turnOf(a - 3)) < 0.1, `half a second on it faces there: ${a}`);
  assert.ok(most < 0.3, `no frame turns it more than 17 degrees: ${most}`);
});

test('onto a swing or a ladder and off it, a figure turns there in steps, not in one picture', () => {
  const onto = new Onto(), dt = 1 / 60;
  let yaw = onto.turn(3, false, NaN, dt);
  assert.equal(yaw, 3); // walking, its own way
  for (const [to, there] of [[-1.6, true], [0.4, false]]) {
    let fastest = 0;
    for (let i = 0; i < 30; i++) {
      const next = onto.turn(to, there, yaw, dt);
      fastest = Math.max(fastest, Math.abs(turnOf(next - yaw)));
      yaw = next;
    }
    assert.ok(Math.abs(turnOf(yaw - to)) < 0.03, `there: ${yaw.toFixed(2)}`);
    assert.ok(fastest > 0.05 && fastest < 0.18, `${fastest.toFixed(3)} rad in a frame`);
  }
  assert.equal(new Onto().turn(1, true, NaN, dt), 1); // seen there for the first time: at once
});
