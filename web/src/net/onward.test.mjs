// What is told to go elsewhere goes on from where it is drawn (net/onward.ts): no leap, and it ends where it is told to be.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Onward } from './onward.ts';

/** Drawn picture by picture, `hz` a second: it goes by `way(t)`, and at each time in `cuts` the way is another one. */
function drawn(way, cuts, hz = 60, secs = 1, by = new Onward(1, 20)) {
  const dt = 1 / hz, out = [];
  let at = [way(0)], went = [0];
  for (let i = 0; i < Math.round(secs * hz); i++) {
    const t = i * dt, to = [way(t)];
    if (cuts.some((c) => t >= c - 1e-9 && t - dt < c - 1e-9) && i) by.cut(dt, to, at, went);
    else by.step(dt, to);
    const now = [to[0] + by.off[0]];
    went = [(now[0] - at[0]) / dt];
    at = now;
    out.push({ t, y: now[0], off: by.off[0] });
  }
  return out;
}
const leap = (rows) => Math.max(...rows.slice(2).map((r, i) => Math.abs(r.y - 2 * rows[i + 1].y + rows[i].y)));
const at = (rows, t) => rows.findLast((r) => r.t <= t + 1e-9);

test('a way that ends 30 cm further off: it goes on as it went, bends over to the new way and stays on that', () => {
  const way = (t) => (t < 0.4 ? 2 * t : 1.1 - t); // on at 2 m/s, then from 30 cm higher down again at 1
  for (const hz of [30, 60, 144]) {
    const rows = drawn(way, [0.4], hz);
    assert.ok(leap(rows) < 0.055 * (60 / hz) ** 1.2, `${hz}/s: a leap of ${(leap(rows) * 100).toFixed(1)} cm`); // (31 cm as it was told)
    assert.ok(Math.abs(at(rows, 0.4).y - 0.8) < 2 / hz + 0.01, 'the first picture is where it was going');
    assert.ok(Math.abs(at(rows, 0.65).off) < 0.03 && Math.abs(rows.at(-1).off) < 1e-3, `${hz}/s: still ${rows.at(-1).off} off at the end`);
  }
  const [a, b, c] = [30, 60, 144].map((hz) => at(drawn(way, [0.4], hz), 0.5).off);
  assert.ok(Math.abs(a - b) < 0.02 && Math.abs(b - c) < 0.012, `0.1 s on, ${[a, b, c].map((v) => (v * 100).toFixed(1))} cm at 30, 60 and 144 pictures a second`);
});

test('a way nobody cuts is drawn as it is told, to the last digit; and so is one cut where it does not change', () => {
  const way = (t) => Math.sin(5 * t);
  for (const r of drawn(way, [])) assert.equal(r.off, 0);
  for (const r of drawn(way, [0.2, 0.5], 60, 1, new Onward(1, 20, 1.2))) assert.equal(r.off, 0); // (less than `sudden`)
  assert.ok(leap(drawn(way, [0.2, 0.5])) < 0.012);
});

test('followed, a way that leaps now and then loses its leaps and nothing else', () => {
  const steady = (t) => 0.4 * Math.sin(4 * t), way = (t) => steady(t) - (t > 0.5 ? 0.18 : 0);
  const by = new Onward(1, 12, 2.5), dt = 1 / 60, to = [0], was = [0], went = [0], rows = [];
  for (let i = 0; i < 90; i++) {
    to[0] = way(i * dt);
    by.follow(dt, to, was, went);
    const y = to[0] + by.off[0];
    went[0] = (y - was[0]) / dt;
    was[0] = y;
    rows.push({ t: i * dt, y, off: by.off[0] });
  }
  for (const r of rows) if (r.t < 0.49) assert.equal(r.off, 0);
  assert.ok(leap(rows) < 0.045, `a leap of ${(leap(rows) * 100).toFixed(1)} cm`); // (18 cm as it was told)
  assert.ok(Math.abs(rows.at(-1).off) < 0.004);
});

test('what it is off can be made a part of the way or left behind, or held up over a floor, no faster than asked', () => {
  const by = new Onward(3, 20);
  by.step(0.016, [0, 0, 0]);
  by.step(0.016, [0, 0, 0]);
  by.cut(0.016, [1, 1, 1], [0, 0, 0], [0, 0, 0]);
  assert.deepEqual([...by.off], [-1, -1, -1]);
  assert.equal(by.take(0), -1);
  assert.equal(by.off[0], 0);
  assert.equal(by.take(2, false), -1);
  by.atLeast(1, -0.2, 0.1);
  assert.ok(Math.abs(by.off[1] + 0.9) < 1e-9, 'up by 10 cm at once and no more');
  by.atLeast(1, -0.2);
  assert.ok(Math.abs(by.off[1] + 0.2) < 1e-9);
  by.atLeast(1, -0.5);
  assert.ok(Math.abs(by.off[1] + 0.2) < 1e-9, 'never down to it');
  by.step(0.016, [0, 1, 1]); // (the first is told where it is drawn from now on; the third goes where it was told all along)
  assert.equal(by.off[0], 0, 'what was taken does not come back');
  assert.equal(by.off[2], 0, 'nor what was left behind');
  assert.ok(by.off[1] > -0.21 && by.off[1] < 0);
  by.clear();
  assert.deepEqual([...by.off], [0, 0, 0]);
});

test('held up over a floor with nothing else left of it, it goes back to its way once the floor is gone', () => {
  // (29 Dec 2026: it stayed up for good: a foot hung 5 cm over its tread for as long as somebody stood on the stairs.)
  for (const hz of [30, 60, 144]) {
    const by = new Onward(1, 20), dt = 1 / hz;
    for (let i = 0; i < 3; i++) by.step(dt, [0]);
    by.atLeast(0, 0.05);
    assert.equal(by.off[0], 0.05);
    for (let i = 0; i < hz; i++) by.step(dt, [0]);
    assert.ok(Math.abs(by.off[0]) < 1e-3, `${hz}/s: still ${(by.off[0] * 100).toFixed(1)} cm up a second later`);
  }
});

test('a foot put down in the picture right after it was told to go elsewhere stays where it is put', () => {
  // (29 Dec 2026: the way seemed to have leapt as far as it was off, which counted as its speed: the foot was thrown on 20 to 40 cm)
  for (const hz of [30, 60, 144]) {
    const dt = 1 / hz, by = new Onward(1, 20), rows = [];
    by.step(dt, [0]);
    by.step(dt, [0]);
    by.cut(dt, [0.3], [0], [0]); // told 30 cm further on; drawn where it was
    assert.ok(Math.abs(0.3 + by.off[0]) < 1e-9);
    const put = 0.3 + by.take(0); // set down where it is drawn: that is its place from now on
    for (let i = 0; i < hz; i++) by.step(dt, [put]), rows.push(put + by.off[0]);
    const most = Math.max(...rows.map((y) => Math.abs(y - put)));
    assert.ok(most < 1e-6, `${hz}/s: it goes ${(most * 100).toFixed(1)} cm from where it was put`);
  }
});

test('left behind, it is where it goes at once: put elsewhere, or with nothing known of its way', () => {
  const by = new Onward(3, 20, 1.2, 0.6);
  by.cut(0.016, [4, 0, 0], [0, 0, 0], [0, 0, 0]);
  assert.deepEqual([...by.off], [0, 0, 0], 'the first that is heard of it');
  by.step(0.016, [4, 0, 0]);
  by.cut(0.016, [4.5, 0.2, 0], [4, 0, 0], [0, 0, 0]);
  assert.ok(Math.abs(by.off[0] + 0.5) < 1e-9 && Math.abs(by.off[1] + 0.2) < 1e-9, 'half a metre off: it goes on from there');
  by.step(0.016, [4.5, 0.2, 0]);
  assert.ok(by.off[0] < -0.4);
  by.cut(0.016, [4.5, 3.2, 0], [4.05, 0, 0], [0, 0, 0]); // (a floor up)
  assert.deepEqual([...by.off], [0, 0, 0]);
  by.step(0.016, [4.6, 3.2, 0]);
  assert.deepEqual([...by.off], [0, 0, 0], 'and stays there');
});

test('gone over to other things to go by, it is drawn on from where it was, and nothing it was told before counts', () => {
  const by = new Onward(1, 12, 2.5, 1);
  by.step(0.016, [0]);
  by.step(0.016, [0.1]);
  by.from([5], [-0.3]);
  assert.equal(by.off[0], -0.3, 'told 5, drawn 30 cm under it');
  const seen = [];
  for (let i = 0; i < 60; i++) by.step(1 / 60, [5 + i / 60]), seen.push(by.off[0]);
  assert.ok(seen.every((v, i) => v <= 0 && v >= (seen[i - 1] ?? -0.3)), 'nearer every picture, not past it');
  assert.ok(seen[0] > -0.3 && seen[0] < -0.27 && seen.at(-1) > -0.001, `${seen[0]} after one picture, ${seen.at(-1)} after a second`);
  by.from([5], [1.4]);
  assert.equal(by.off[0], 0, 'too far off to go on from');
});

test('a picture without a time step changes nothing', () => {
  const by = new Onward(1, 20);
  by.step(0.016, [0]);
  by.step(0.016, [0]);
  by.cut(0.016, [0.3], [0], [0]);
  const was = by.off[0];
  by.step(0, [0.5]);
  by.cut(0, [0.9], [0], [0]);
  by.follow(0, [0.9], [0], [0]);
  assert.equal(by.off[0], was);
  assert.ok(Number.isFinite(by.off[0]));
});
