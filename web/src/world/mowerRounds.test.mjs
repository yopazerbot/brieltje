// The robot mower's rounds: on the lawn and never faster than it drives, home when it may not be out, and back on the shared
// round when it may again. Run: node --test src/world/mowerRounds.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCK, onLawn, ROUND, Rounds, route, SPEED } from './mowerRounds.ts';

const T0 = 7e5 * ROUND; // some round of 2023
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
const inDock = ([x, z, yaw]) => Math.hypot(x - DOCK.x, z - DOCK.z) < 1e-6 && turn(yaw, DOCK.yaw) < 1e-6;
/** Runs it from `from` to `to` (s in the round) and checks that it never jumps, never hurries and never leaves the lawn. */
function run(m, from, to, may, each = () => {}) {
  let was = m.update(T0 + from, may);
  for (let t = from + 0.1; t <= to; t += 0.1) {
    const p = m.update(T0 + t, may);
    assert.ok(Math.hypot(p[0] - was[0], p[1] - was[1]) <= SPEED * 0.1 + 1e-6, `a jump of ${Math.hypot(p[0] - was[0], p[1] - was[1]).toFixed(3)} m at ${t.toFixed(1)} s`);
    assert.ok(turn(was[2], p[2]) <= 0.1 * 1.4 + 1e-6, `it turns ${turn(was[2], p[2]).toFixed(2)} rad at once at ${t.toFixed(1)} s`);
    assert.ok(onLawn(p[0], p[1]), `off the lawn at ${p[0].toFixed(2)}, ${p[1].toFixed(2)} (${t.toFixed(1)} s)`);
    each(p, t);
    was = p;
  }
  return was;
}

test('a round starts and ends in the station, on the lawn all the way', () => {
  const m = new Rounds();
  assert.ok(inDock(m.update(T0, true)));
  const last = run(m, 0, ROUND - 1, true);
  assert.ok(inDock(last));
  assert.equal(m.moving, false, 'it charges');
});

test('two players see it in the same place, whenever they came', () => {
  const [a, b] = [new Rounds(), new Rounds()];
  for (let t = 0; t < 900; t += 7) a.update(T0 + t, true);
  for (let t = 900; t < 1000; t += 7) assert.deepEqual(a.update(T0 + t, true), b.update(T0 + t, true));
});

test('a page that begins while it may not be out has it in its station', () => {
  for (const t of [3, 400, 1300, 2300]) {
    const m = new Rounds();
    assert.ok(inDock(m.update(T0 + t, false)));
    assert.equal(m.moving, false);
    assert.equal(m.out, false);
  }
});

test('caught out by the rain it drives straight home, from anywhere on the lawn, and waits there', () => {
  let longest = 0;
  for (let caught = 1; caught < 1700; caught += 23) {
    const m = new Rounds();
    m.update(T0 + caught - 1, true);
    let home = Infinity;
    run(m, caught, caught + 150, false, (p, t) => {
      if (!m.moving && home === Infinity) home = t;
    });
    assert.ok(home < Infinity, `not home 150 s after ${caught} s`);
    longest = Math.max(longest, home - caught);
    assert.ok(inDock(m.update(T0 + caught + 151, false)));
  }
  assert.ok(longest < 110, `home within ${longest.toFixed(0)} s`);
});

test('dry again, it drives to where the round is by then, and from there on it is on it as for everyone', () => {
  for (const dry of [120, 333, 700, 1100, 1390]) {
    const m = new Rounds();
    m.update(T0 + dry - 1, false);
    run(m, dry, dry + 400, true);
    const [a, b] = [m.update(T0 + dry + 400, true), new Rounds().update(T0 + dry + 400, true)];
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6 && turn(a[2], b[2]) < 1e-6, `not on its round again after ${dry} s`);
  }
});

test('caught by a shower on its way out it turns back; too late in the round it stays in', () => {
  const m = new Rounds();
  m.update(T0 + 100, false);
  let left = 0;
  for (let t = 100; t < 400 && !left; t += 0.1) {
    m.update(T0 + t, true);
    if (m.moving) left = t;
  }
  assert.ok(left > 0);
  run(m, left + 0.1, left + 9, true);
  run(m, left + 9.1, left + 100, false);
  assert.ok(inDock(m.update(T0 + left + 101, false)));
  const late = new Rounds();
  const charging = route(T0 / ROUND).at(-1).t0;
  late.update(T0 + charging - 8, false);
  run(late, charging - 7.9, ROUND - 1, true, (p) => assert.ok(inDock(p)));
  // And out again with the next round, as ever.
  assert.ok(late.update(T0 + ROUND + 30, true)[0] !== DOCK.x);
});

test('the clock set to the server\'s puts it where it belongs at once', () => {
  const m = new Rounds();
  m.update(T0 + 500, true);
  m.update(T0 + 501, false); // on its way home
  assert.ok(inDock(m.update(T0 + 90 * ROUND + 500, false)));
  assert.deepEqual(new Rounds().update(T0 + 3 * ROUND + 60, true), (m.update(T0 + 2 * ROUND + 700, true), m.update(T0 + 3 * ROUND + 60, true)));
});
