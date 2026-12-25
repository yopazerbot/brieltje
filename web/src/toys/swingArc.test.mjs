import test from 'node:test';
import assert from 'node:assert/strict';
import { PUMP, SEAT, SwingArc, togo } from './swingArc.ts';

const run = (seconds, push, dt = 1 / 60, s = new SwingArc()) => {
  let most = 0;
  for (let t = 0; t < seconds; t += dt) {
    s.step(dt, typeof push === 'function' ? push(s) : push);
    most = Math.max(most, Math.abs(s.a));
  }
  return { s, most };
};
const inTime = (s) => (s.w >= 0 ? 1 : -1);

test('forward held gets you high in half a minute, in time with it sooner, never over its top', () => {
  const held = run(30, 1);
  const timed = run(12, inTime);
  assert.ok(held.most > 0.75, `held ${held.most}`);
  assert.ok(timed.most > 0.8, `in time ${timed.most}`);
  assert.ok(run(6, inTime).most > run(6, 1).most);
  assert.ok(run(120, inTime).most < PUMP.most + 0.03, `${run(120, inTime).most}`);
});

test('it swings as a pendulum that long: there and back in about 2.6 s', () => {
  const s = new SwingArc();
  s.a = 0.3;
  let turns = 0;
  let was = 0;
  let t = 0;
  while (turns < 10 && t < 60) {
    s.step(1 / 60, 0);
    t += 1 / 60;
    if (was < 0 && s.w >= 0) turns++;
    was = s.w;
  }
  assert.ok(t / turns > 2.4 && t / turns < 2.9, `${t / turns} s`);
});

test('nobody on it: it comes to rest; back against the way it goes stops it sooner', () => {
  const high = () => Object.assign(new SwingArc(), { a: 0.9 });
  assert.ok(run(75, 0, 1 / 60, high()).s.still);
  const braked = run(9, (s) => (s.w > 0 ? -1 : 0), 1 / 60, high()).s;
  const free = run(9, 0, 1 / 60, high()).s;
  assert.ok(braked.reach < free.reach * 0.5, `${braked.reach} against ${free.reach}`);
});

test('a leap goes the way it swings, further off a higher swing, and within the pace on foot', () => {
  const far = (reach, at) => {
    const s = new SwingArc();
    s.a = at;
    s.w = Math.sqrt((2 * 9.81 * (Math.cos(at) - Math.cos(reach))) / SEAT.L);
    const v = s.leap();
    assert.ok(v.f > 0 && v.f < 4.55 && v.y > 0 && v.y < 5, `${v.f} and ${v.y} m/s`);
    const y = s.seat.y - 0.1;
    const t = (v.y + Math.sqrt(v.y * v.y + 2 * 9.81 * y)) / 9.81;
    return s.seat.f + v.f * t;
  };
  assert.ok(far(1, 0.6) > far(0.6, 0.4) + 0.4);
  assert.ok(far(PUMP.most, 0.6) > 2.6 && far(PUMP.most, 0.6) < 4.5, `${far(PUMP.most, 0.6)} m`);
  // Letting go at the right moment counts: too early or at the very top is shorter.
  assert.ok(far(PUMP.most, 0.6) > far(PUMP.most, 0.05) && far(PUMP.most, 0.6) > far(PUMP.most, 1.0));
});

test('the same at any frame rate', () => {
  const a = run(10, inTime, 1 / 30).s;
  const b = run(10, inTime, 1 / 120).s;
  assert.ok(Math.abs(a.reach - b.reach) < 0.08, `${a.reach} and ${b.reach}`);
});

test('down onto the seat: off slowly, never fast, and there within a second', () => {
  const dt = 1 / 60;
  let was = 1, before = 0;
  assert.equal(togo(0), 1);
  for (let i = 1; i < 90; i++) {
    const v = (was - togo(i * dt)) / dt; // m/s for every metre you stood off
    assert.ok(v >= 0 && v < 3.2 && Math.abs(v - before) < 1, `${v.toFixed(2)} after ${before.toFixed(2)} at frame ${i}`);
    [was, before] = [togo(i * dt), v];
  }
  assert.ok(togo(0.5) < 0.1 && togo(1) < 0.01);
});
