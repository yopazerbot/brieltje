import test from 'node:test';
import assert from 'node:assert/strict';
import { BOUNCE, MAT, REST, Spring, heightOf, sagAt } from './spring.ts';

// Tests for a trampoline's mat with one jumper on it (toys/spring.ts).

/** One bounce: in at `speed`, jump held or not, pressed at `press` s after touching it; out at, after, how deep. */
const bounce = (speed, { held = false, press = null, dt = 1 / 60 } = {}) => {
  const s = new Spring();
  s.land(speed);
  let deep = 0;
  for (let t = 0; t < 3; t += dt) {
    const out = s.step(dt, held, press !== null && t <= press && press < t + dt);
    deep = Math.max(deep, s.y);
    if (out) return { out, t, deep, timed: s.timed };
  }
  return { out: 0, t: 3, deep, timed: s.timed, rest: s.y, v: s.v };
};

test('holding jump goes higher each time, up to a ceiling', () => {
  let v = bounce(0, { held: true }).out;
  assert.ok(v > 2.5 && v < 3.6, `the first jump at ${v}`);
  const tops = [];
  for (let k = 0; k < 8; k++) tops.push(heightOf((v = bounce(v, { held: true }).out)));
  for (let k = 1; k < 3; k++) assert.ok(tops[k] > tops[k - 1]);
  assert.ok(Math.abs(tops[7] - heightOf(BOUNCE.most)) < 1e-6 && tops[7] > 2 && tops[7] < 2.2, `${tops[7]} m`);
});

test('a press as the mat is at its lowest beats holding; one too early is lost', () => {
  const held = bounce(6.4, { held: true });
  // The lowest point of a bounce at 6.4 m/s: about 0.15 s after touching the mat.
  const best = bounce(6.4, { press: 0.12 });
  assert.ok(best.timed && best.out > held.out, `${best.out} against ${held.out}`);
  assert.ok(best.out <= BOUNCE.best && heightOf(best.out) < 2.6);
  assert.ok(bounce(6.4, { press: 0 }).out < held.out);
});

test('without jump it dies out and you stand on it, a little deep', () => {
  let v = 6;
  let n = 0;
  while ((v = bounce(v).out) > 0) assert.ok(++n < 8);
  assert.ok(n >= 2, `${n} bounces`);
  const s = bounce(1);
  assert.equal(s.out, 0);
  assert.ok(Math.abs(s.rest - REST) < 0.005 && Math.abs(s.v) < 0.02);
});

test('the same bounce at any frame rate, in a time a trampoline takes, never through to the ground', () => {
  for (const speed of [2, 4, 6.4, 7, 12, 16]) {
    const a = bounce(speed, { held: true, dt: 1 / 30 });
    const b = bounce(speed, { held: true, dt: 1 / 144 });
    assert.ok(Math.abs(a.out - b.out) < 1e-9, `${a.out} and ${b.out}`);
    assert.ok(b.t > 0.2 && b.t < 0.45, `${b.t} s on the mat`);
    assert.ok(b.deep <= MAT.deepest + 1e-9 && b.deep < MAT.top - 0.1);
  }
});

test('the mat hangs from its rim to the feet', () => {
  assert.ok(sagAt(0.4, 0.2, 0.4, 0.2, 0.5) > 0.42);
  for (let a = 0; a < 6.28; a += 0.4) {
    assert.ok(Math.abs(sagAt(Math.cos(a) * MAT.r * 0.999, Math.sin(a) * MAT.r * 0.999, 0.4, 0.2, 0.5)) < 0.01);
    // Down all the way from the rim to the feet.
    let was = -1;
    for (let t = 1; t >= 0; t -= 0.05) {
      const q = sagAt(0.4 + (Math.cos(a) * MAT.r * 0.99 - 0.4) * t, 0.2 + (Math.sin(a) * MAT.r * 0.99 - 0.2) * t, 0.4, 0.2, 0.5);
      if (t > 0.12) assert.ok(q >= was - 1e-9);
      was = q;
    }
  }
});
