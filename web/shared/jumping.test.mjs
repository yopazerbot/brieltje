import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as J from './jumping.mjs';
import { JumpRide, beside } from '../src/world/jumpRide.ts';
import { latePress, ride } from './testRide.mjs';

const course = J.makeCourse(JSON.parse(readFileSync(new URL('./jumping.json', import.meta.url), 'utf8')));
/** A test rider round the course (shared/testRide.mjs), with the rules counting what it does. */
function rideCourse({ size = 0, ...o } = {}) {
  const r = J.newRound(size, 0), events = [];
  let end = null;
  const tell = (was, now, secs, t) => {
    for (const e of J.stepRound(course, r, was, now, secs, t * 1000)) {
      events.push(e);
      if (e.type === 'end' || e.type === 'off') end = e;
    }
    return !end;
  };
  const top = ride(course, new JumpRide(course), { size, down: r.down, next: () => r.next, tell, saw: (e) => events.push(e), ...o });
  return { r, events, end, top };
}

const count = (o, type) => o.events.filter((e) => e.type === type).length;

test('the course: thirteen fences in the ring, room round each, real distances in a line', () => {
  assert.equal(course.fences.length, 13);
  assert.equal(new Set(course.fences.map((f) => f.no)).size, 10);
  for (const f of course.fences) {
    for (const s of [-2.75, 2.75]) assert.ok(course.inRing(f.x + f.rx * s, f.z + f.rz * s, -1), `fence ${f.no} stands in the ring`);
    for (const g of course.fences) if (g.no !== f.no) assert.ok(Math.hypot(f.x - g.x, f.z - g.z) > 5.5, `${f.no} and ${g.no} apart`);
    assert.ok(f.high[0] <= 0.8 && f.high[1] <= 1.3 && f.high[1] > f.high[0]);
  }
  const gap = (a, b) => Math.hypot(course.fences[a].x - course.fences[b].x, course.fences[a].z - course.fences[b].z);
  for (const [a, b, strides] of [[0, 1, 5], [2, 3, 4], [4, 5, 1], [7, 8, 4], [9, 10, 1], [10, 11, 2]]) assert.ok(Math.abs(gap(a, b) - (strides + 1) * 3.65) < 0.05, `${a}-${b}: ${strides} strides`);
  assert.ok(course.inRing(course.start.x, course.start.z, -1) && course.inRing(course.end.x, course.end.z, -1));
});

test('the jump that fits: high enough over both poles, 1.8 m or so before a small one, never higher than the server allows', () => {
  for (const f of course.fences) for (const size of [0, 1]) for (const v of [4.5, 5.5, 6.6, 8]) {
    const j = J.takeOff(f.high[size], f.deep[size], v);
    assert.ok(j.rise <= 1.45 && j.time < 1.1, `${f.no} ${size} ${v}`);
    for (const d of [0, f.deep[size]]) assert.ok(J.riseAt(j, (j.off + d) / v) + J.LEGS - f.high[size] > 0.04, `over ${f.no} at ${v}`);
    if (size === 0 && v === 6.6) assert.ok(j.off > 1.3 && j.off < 2);
  }
});

test('a late jump comes as low as it should: a touch rocks the pole, a fall knocks it down', () => {
  for (const f of course.fences) for (const size of [0, 1]) for (const v of [5, 6.6]) {
    const low = (how) => Math.min(...[0, f.deep[size]].map((d) => { const from = Math.max(1.25, J.latest(v)), j = J.takeOff(f.high[size], f.deep[size], v, how, from); return J.riseAt(j, (from + d) / v) + J.LEGS - f.high[size]; }));
    assert.ok(low('fall') < -J.ROCK - 0.02, `fall ${f.no} ${size} ${v}: ${low('fall')}`);
    assert.ok(low('touch') < 0 && low('touch') > -J.ROCK, `touch ${f.no} ${size} ${v}: ${low('touch')}`);
  }
});

for (const size of [0, 1]) for (const fps of [30, 60, 144]) for (const hz of [10, 20]) {
  test(`a tidy rider is clear, ${size ? 'big' : 'small'}, ${fps} frames and ${hz} states a second`, () => {
    const o = rideCourse({ size, fps, hz });
    assert.equal(o.end?.type, 'end', JSON.stringify(o.events.slice(-4)) + ` next ${o.r.next}`);
    assert.equal(o.r.points, 0, JSON.stringify(o.events.filter((e) => e.type === 'pole' || e.type === 'stop')));
    assert.ok(o.end.clear, `in time: ${o.end.ms}`);
    assert.equal(count(o, 'over'), 13);
    assert.ok(o.top <= 1.45);
    assert.ok(J.honest(course, o.r, o.end.ms), `pace ${(o.r.path / o.end.ms) * 1000}`);
  });
}

test('with a wide margin: the key anywhere from a second to a moment before the take-off is clear', () => {
  for (const size of [0, 1]) for (const s of [0.95, 0.6, 0.3, 0.05]) {
    const o = rideCourse({ size, press: (n) => n.s < s });
    assert.equal(o.end?.type, 'end');
    assert.equal(o.r.points, 0, `size ${size}, ${s} s before: ${JSON.stringify(o.events.filter((e) => e.type === 'pole' || e.type === 'stop'))}`);
  }
});

test('no key: small it hops over and every pole falls, big it stops before the first and nobody comes past it', () => {
  const small = rideCourse({ press: () => false });
  assert.equal(small.end?.type, 'end');
  assert.equal(count(small, 'stop'), 0);
  assert.equal(small.r.points, 13 * 4);
  const big = rideCourse({ size: 1, press: () => false, stopAt: 60 });
  assert.equal(big.r.next, 0);
  assert.ok(count(big, 'stop') >= 2);
  assert.equal(big.r.points, count(big, 'stop') * 4);
});

test('a key a moment too late before a big fence: over it goes and the pole is down; much too late: it stops', () => {
  const late = rideCourse({ size: 1, press: latePress(0.04) });
  assert.equal(late.end?.type, 'end', `next ${late.r.next} ${JSON.stringify(late.events.slice(-3))}`);
  assert.equal(count(late, 'stop'), 0);
  assert.equal(late.r.points, 13 * 4);
  assert.ok(late.top <= 1.45);
  const never = rideCourse({ size: 1, press: latePress(0.4), stopAt: 60 });
  assert.equal(never.r.next, 0);
  assert.ok(count(never, 'stop') >= 2);
});

test('a stop at any fence: there is room to turn and come again, and the round is ridden home', () => {
  for (const f of course.fences) {
    let stopped = false, tried = Infinity;
    const o = rideCourse({ size: 1, press: (n, t) => {
      if (stopped) tried = Math.min(tried, t);
      return n.f.i === f.i && t < tried + 1 ? false : n.s < 0.35; // (not in the moment it begins to stop: then it still goes)
    }, saw: (e) => (stopped ||= e.type === 'refuse') });
    assert.equal(o.end?.type, 'end', `fence ${f.i}: next ${o.r.next}`);
    assert.equal(o.r.stops, 1);
    assert.deepEqual([o.r.points, o.end.points], [4, 4 + o.end.time]);
    assert.ok(o.end.time <= 12, `fence ${f.i}: ${o.end.time} for the time`);
  }
});

test('against the rail or a wing a horse is never wedged: whichever way it turned, it gets away again', () => {
  // A rail along x = 0; the horse is a box of 2.2 x 0.7 m, as world/horses.ts has it.
  const reach = (yaw) => 1.1 * Math.abs(Math.sin(yaw)) + 0.35 * Math.abs(Math.cos(yaw));
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) for (let first = -3; first <= 3; first += 0.5) for (const way of [-1, 1]) {
    const h = { x: -reach(first) - 0.01, z: 0, yaw: first, speed: 0 }, free = (x) => x + reach(h.yaw) <= 0;
    for (let t = 0; t < 2.5; t += dt) {
      h.yaw += way * 1.9 * dt; // it turns on the spot, right by the rail
      if (free(h.x)) continue;
      const at = beside(free, h.x, h.z, h.yaw);
      assert.ok(at, `wedged at ${h.x} facing ${h.yaw}`);
      [h.x, h.z] = [at.x, at.z];
    }
  }
});

test('the gallop key: quicker round, still an honest pace', () => {
  const a = rideCourse(), b = rideCourse({ gallop: true });
  assert.equal(b.end?.type, 'end', `next ${b.r.next}`);
  assert.ok(b.end.ms < a.end.ms, `${a.end.ms} ${b.end.ms}`);
  assert.ok(J.honest(course, b.r, b.end.ms));
});

// ------------------------------------------------------------------ what counts, step by step

/** Rides straight over fence `i` from `from` m before it to `to` m past it, in steps of `step` m; `jump(along)`: its height there. */
function over(r, i, { from = -8, to = 2, side = 0, jump = () => 1.4, speed = 6.5, step = 0.4, now = 1000, back = false } = {}) {
  const f = course.fences[i], ev = [], at = (d) => ({ x: f.x + f.dx * d + f.rx * side, z: f.z + f.dz * d + f.rz * side, jump: jump(d), speed, yaw: f.yaw + (back ? Math.PI : 0) });
  const way = to > from ? step : -step;
  for (let d = from; way > 0 ? d < to : d > to; d += way) ev.push(...J.stepRound(course, r, at(d), at(d + way), step / speed, (now += (step / speed) * 1000)));
  return ev;
}
const near = (d) => (Math.abs(d) < 2.4 ? 1.2 * (1 - (d / 2.4) ** 2) : 0);
const started = (size = 1, next = 0) => Object.assign(J.newRound(size, 0), { t0: 0, next });

test('between the flags counts, past them is a run-out, and the next fence is the only one that counts', () => {
  const r = started();
  assert.deepEqual(over(r, 0, { jump: near }), [{ type: 'over', i: 0, touch: false }]);
  assert.deepEqual(over(r, 2, { jump: near, to: 0.5 }), [], 'not the next one: nothing, and no fault while its poles stay up');
  assert.equal(r.next, 1);
  assert.deepEqual(over(r, 1, { from: -5.5, jump: near, side: 2.8 }), [{ type: 'stop', i: 1, out: true, next: 1 }]);
  assert.deepEqual([r.points, r.stops, r.next], [4, 1, 1]);
  assert.deepEqual(over(r, 1, { jump: near, from: 2, to: -8, back: true }), [], 'from behind it does not count');
  assert.equal(r.next, 1);
});

test('a stop: 4 points once, and in the treble it begins again at its first fence with the poles up', () => {
  const r = started(1, 9);
  over(r, 9, { jump: () => 0.1 }); // both its poles fall: 4 points
  assert.equal(r.points, 4);
  const f = course.fences[10], stand = (d, speed) => ({ x: f.x + f.dx * d, z: f.z + f.dz * d, jump: 0, speed, yaw: f.yaw });
  J.stepRound(course, r, stand(-5, 6), stand(-4.5, 6), 0.1, 2000);
  const ev = [...J.stepRound(course, r, stand(-1.6, 3), stand(-1.4, 0.2), 0.1, 2200), ...J.stepRound(course, r, stand(-1.4, 0), stand(-1.4, 0), 0.1, 2300)];
  assert.deepEqual(ev, [{ type: 'stop', i: 10, out: false, next: 9 }]);
  assert.deepEqual([r.points, r.next, r.down.size], [8, 9, 0]);
});

test('one fence costs 4 points however many of its poles fall, and knocking poles down beforehand is no help', () => {
  const r = started(1, 0);
  assert.equal(over(r, 2, { jump: () => 0, to: 3 }).filter((e) => e.type === 'pole').length, 2);
  assert.equal(r.points, 4);
  r.next = 2;
  assert.deepEqual(over(r, 2, { jump: near }), [{ type: 'over', i: 2, touch: false }]);
  assert.equal(r.points, 4);
});

test('a forged height is no jump: a horse that stays up, or goes too far in one leap, takes the pole with it', () => {
  const r = started(1, 0);
  assert.equal(over(r, 0, { from: -12, jump: () => 1.5 }).some((e) => e.type === 'pole'), true);
  const slow = started(1, 0);
  assert.equal(over(slow, 0, { from: -5, jump: (d) => (d < -4.5 ? 0 : 1.5), speed: 2 }).some((e) => e.type === 'pole'), true);
});

test('leaving the ring or taking too long ends it; the start waits a while', () => {
  const out = (r, now, x = 200) => J.stepRound(course, r, { x: course.start.x, z: course.start.z, jump: 0, speed: 1, yaw: 0 }, { x: course.start.x + x, z: course.start.z, jump: 0, speed: 1, yaw: 0 }, 0.1, now);
  assert.deepEqual(out(started(), 100), [{ type: 'off', why: 'left' }]);
  assert.deepEqual(out(J.newRound(0, 0), 100, 1), []);
  assert.deepEqual(out(J.newRound(0, 0), J.WAIT_S * 1000 + 1, 1), [{ type: 'off', why: 'late' }]);
  assert.deepEqual(out(started(), J.MAX_S * 1000 + 1, 1), [{ type: 'off', why: 'late' }]);
});

test('points for the time, and one number that sorts as the boards do', () => {
  assert.deepEqual([J.timePoints(0, 75000), J.timePoints(0, 75001), J.timePoints(0, 76000), J.timePoints(0, 77500)], [0, 1, 1, 3]);
  const rows = [[4, 50000], [0, 74000], [0, 60000], [12, 40000]].map(([p, ms]) => J.packScore(p, ms)).sort((a, b) => a - b);
  assert.deepEqual(rows.map(J.readScore), [{ points: 0, ms: 60000 }, { points: 0, ms: 74000 }, { points: 4, ms: 50000 }, { points: 12, ms: 40000 }]);
  assert.ok(J.packScore(1e9, 1e9) < 2 ** 31, 'fits the boards\' whole number');
  assert.equal(J.scoreKey(course, 1), 'jumps1@1');
});

test('a round quicker than a horse can is none', () => {
  const r = Object.assign(started(), { path: 390 });
  assert.equal(J.honest(course, r, 50000), true);
  assert.equal(J.honest(course, r, 39000), false);
  assert.equal(J.honest(course, Object.assign(started(), { path: 600 }), 50000), false);
  assert.equal(J.honest(course, r, NaN), false);
});

test('too crooked or too slow it stops before the poles, and turning away frees it', () => {
  const horse = new JumpRide(course), f = course.fences[1], dt = 1 / 60;
  for (const [turned, speed] of [[0.8, 6], [0, 2]]) {
    horse.clear();
    let d = 7, v = speed, yaw = f.yaw + turned, x = f.x - Math.sin(yaw) * d, z = f.z - Math.cos(yaw) * d, refused = false, least = 9;
    for (let k = 0; k < 400; k++) {
      const s = horse.step(dt, x, z, yaw, v, { throttle: speed / 6.6 / 1.2, brake: 0, steer: 0.11, gallop: false, jump: k === 5 });
      refused ||= s.event === 'refuse';
      assert.notEqual(s.event, 'off');
      v += Math.sign(s.want - v) * Math.min(Math.abs(s.want - v), s.rate * dt);
      x += Math.sin(yaw) * v * dt;
      z += Math.cos(yaw) * v * dt;
      least = Math.min(least, -J.fromFence(f, x, z).along);
    }
    assert.ok(refused && Math.abs(v) < 0.05, `stopped: ${v}`);
    assert.ok(least > 0.6, `before the poles: ${least}`);
    horse.step(dt, x, z, yaw + 2.2, 1, { throttle: 1, brake: 0, steer: 0, gallop: false, jump: false });
    assert.equal(horse.halt, null);
  }
});
