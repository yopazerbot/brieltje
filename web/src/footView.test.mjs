// The third-person view on foot (src/footView.ts): the framing, how walls bring it in, and which way your figure faces.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AsBody, backOff, facing, frameFor, Onto, turnOf, viewKey } from './footView.ts';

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

test('another player who turns round faces as their body turns, smoothly over to that and back, and never the other way about', () => {
  // What their states say comes up to half a radian ahead of the body or behind it; broken off, right behind them.
  const go = (t, from, rate) => Math.min(Math.PI, Math.max(0, t - from) * rate);
  for (const hz of [30, 60, 144]) for (const [name, says, body, from, to] of [
    ['their states ahead', (t) => go(t, 0.2, 12), (t) => go(t, 0.3, 8), 0.3, 1.2],
    ['round and back again', (t) => (t < 0.45 ? go(t, 0.2, 12) : Math.max(0, 3 - (t - 0.45) * 10)), (t) => go(t, 0.3, 8), 0.3, 0.6],
    ['the other way round than they say', (t) => go(t, 0.2, 6), (t) => -go(t, 0.25, 6), 0.25, 1.2],
  ]) {
    const as = new AsBody(), dt = 1 / hz, what = `${name}, ${hz}/s`;
    let was = 0, went = 0;
    for (let i = 1; i < 2 * hz; i++) {
      const t = i * dt, there = t > from && t < to, yaw = as.turn(turnOf(says(t)), there ? body(t) : null, dt), by = turnOf(yaw - was);
      if (there && t > from + 0.5) assert.ok(Math.abs(turnOf(yaw - body(t))) < 0.1, `${what}: ${turnOf(yaw - body(t)).toFixed(2)} rad off their body at ${t.toFixed(2)} s`);
      assert.ok(Math.abs(by) * hz < 20, `${what}: ${(by * hz).toFixed(0)} rad/s at ${t.toFixed(2)} s`);
      if (Math.abs(t - to) < 1.5 * dt) assert.ok(Math.abs(by - went) * hz < 3 + 250 * dt, `${what}: ${((by - went) * hz).toFixed(1)} rad/s at once as it is over`);
      (went = by), (was = yaw);
    }
    assert.ok(Math.abs(turnOf(was - says(2))) < 0.01, `${what}: as they say again in the end`);
  }
  const as = new AsBody();
  as.turn(0, null, 0.1), as.turn(0, 1, 0.1);
  assert.equal(as.turn(0.2, 1, 0), as.turn(0.2, null, 0), 'a picture without time changes nothing');
});
