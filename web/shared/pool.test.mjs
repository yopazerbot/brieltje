import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ahead, BALLS, DT, FASTEST, HALF, HOLES, play, R, rack, Shot, spot } from './pool.mjs';

const lone = (...at) => at.map(([x, y]) => ({ x, y, on: true }));
const deg = (y, x) => (Math.atan2(y, x) * 180) / Math.PI;
const energy = (s) => s.balls.reduce((e, b) => e + b.vx ** 2 + b.vy ** 2 + 0.4 * (b.rx ** 2 + b.ry ** 2), 0);

test('only what every machine works out alike', () => {
  const src = readFileSync(new URL('./pool.mjs', import.meta.url), 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
  const used = new Set([...src.matchAll(/Math\.(\w+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((f) => !['sqrt', 'min', 'max', 'abs', 'round', 'floor', 'ceil'].includes(f)), []);
  assert.ok(!/\*\*|random|Date|performance/.test(src));
});

test('the rack: sixteen balls, none touching, all on the table, never twice the same', () => {
  for (const seed of [0, 1, 7, 12345, 2 ** 31]) {
    const b = rack(seed);
    assert.equal(b.length, BALLS + 1);
    b.forEach((p, i) => {
      assert.ok(Math.abs(p.x) < HALF[0] - R && Math.abs(p.y) < HALF[1] - R);
      b.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 2 * R + 0.00001, `seed ${seed}`));
    });
  }
  assert.notDeepEqual(rack(3), rack(4));
  assert.deepEqual(rack(3), rack(3));
});

test('the same shot ends the same way, and a break spreads the balls', () => {
  let least = 99;
  for (let seed = 1; seed < 12; seed++) {
    const shot = { x: 1000, y: -44 - (seed % 5), v: FASTEST, top: 0.2 };
    const [a, b] = [play(rack(seed), shot), play(rack(seed), shot)];
    assert.deepEqual(a, b);
    least = Math.min(least, a.balls.filter((p, i) => i && (!p.on || Math.hypot(p.x - rack(seed)[i].x, p.y - rack(seed)[i].y) > 0.05)).length);
    assert.ok(a.t > 2 && a.t < 20, `${a.t} s`);
  }
  assert.ok(least >= 9, `only ${least} moved`);
});

test('nothing comes from nothing: no step has more energy than the one before', () => {
  const s = new Shot(rack(), { x: 1, y: -0.05, v: 5.5, top: 0.6 });
  for (let e = energy(s); s.step();) {
    const now = energy(s);
    assert.ok(now <= e + 1e-9, `${e} to ${now}`);
    e = now;
  }
});

test('no ball leaves the table but through a pocket, and none ends in another', () => {
  let n = 0;
  for (let i = 0; i < 60; i++) {
    const { balls, down } = play(rack(), { x: Math.cos(i * 0.105), y: Math.sin(i * 0.105), v: 1 + (i % 6) });
    balls.forEach((p, k) => {
      assert.equal(p.on, !down.includes(k));
      if (!p.on) return void n++;
      assert.ok(Math.abs(p.x) <= HALF[0] - R + 0.06 && Math.abs(p.y) <= HALF[1] - R + 0.06, `${i}: ball ${k} at ${p.x}, ${p.y}`);
      balls.slice(k + 1).forEach((q) => assert.ok(!q.on || Math.hypot(p.x - q.x, p.y - q.y) > 2 * R - 0.0012, `${i}: ${Math.hypot(p.x - q.x, p.y - q.y)}`));
    });
  }
  assert.ok(n > 5, `${n} went down`);
});

test('struck full: the white stands still where the other was, the other takes its speed', () => {
  const s = new Shot(lone([-0.1, 0], [-0.1 + 2 * R + 0.002, 0]), { x: 1, y: 0, v: 2 });
  for (let i = 0; i < 3; i++) s.step();
  assert.ok(s.balls[1].vx > 1.85 && s.balls[1].vy === 0);
  assert.ok(Math.abs(s.balls[0].vx) < 0.12);
});

test('struck low it comes back, struck high it runs on, in the middle it stays about there', () => {
  // Where the white is a moment after, before the other comes back off the cushion.
  const at = (top) => {
    const s = new Shot(lone([-0.4, 0], [0, 0]), { x: 1, y: 0, v: 2.6, top });
    while (s.t < 0.75) s.step();
    return s.balls[0].x;
  };
  const [low, mid, high] = [at(-1), at(0), at(1)];
  assert.ok(low < -0.2, `low ${low}`);
  assert.ok(mid > -0.12 && mid < 0.15, `middle ${mid}`);
  assert.ok(high > mid + 0.2, `high ${high}`);
});

test('a ball goes the way it is struck: along the line between the two, the white off at a right angle', () => {
  for (const a of [10, 25, 40, 55]) {
    const n = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
    // The white's middle, where it touches, at two radii against n from the ball.
    const [bx, by] = [0.2, 0];
    const s = new Shot(lone([bx - n[0] * 2 * R - 0.25, by - n[1] * 2 * R], [bx, by]), { x: 1, y: 0, v: 3 });
    while (!s.first) s.step();
    const [w, b] = s.balls;
    assert.ok(Math.abs(deg(b.vy, b.vx) - a) < 0.6, `${a}: ${deg(b.vy, b.vx)}`);
    // Nearly: the knock keeps a little of the speed ahead, which tells most when it is nearly full.
    assert.ok(Math.abs(deg(w.vy, w.vx) - (a - 90)) < (a < 20 ? 10 : 4), `${a}: the white at ${deg(w.vy, w.vx)}`);
  }
});

test('rolling out: from 1 m/s about as far as a pub table lets it', () => {
  const s = new Shot(lone([-0.9, 0]), { x: 1, y: 0, v: 1, top: 1 / 1.1 });
  let far = 0;
  let last = -0.9;
  while (s.step()) {
    far += Math.abs(s.balls[0].x - last);
    last = s.balls[0].x;
  }
  assert.ok(far > 1.9 && far < 4.2, `${far} m`);
});

test('straight at each pocket it goes in; just beside its mouth it does not', () => {
  for (const [x, y] of HOLES) {
    const from = x === 0 ? [0.12, y > 0 ? -0.1 : 0.1] : [x * 0.4, y * 0.1];
    const d = [x - from[0], y - from[1]];
    assert.deepEqual(play(lone(from), { x: d[0], y: d[1], v: 1.6 }).down, [0], `the pocket at ${x}, ${y}`);
  }
  assert.deepEqual(play(lone([0.3, 0]), { x: 0, y: 1, v: 0.8 }).down, []);
  assert.deepEqual(play(lone([-0.5, 0.2]), { x: -1, y: 0, v: 0.6 }).down, []);
});

test('off a cushion it comes away at about the angle it went in, slower', () => {
  const s = new Shot(lone([-0.5, 0]), { x: 1, y: 1.2, v: 2 });
  while (!s.heard.length) s.step();
  const b = s.balls[0];
  assert.ok(b.vy < 0 && b.vx > 0);
  assert.ok(Math.abs(deg(-b.vy, b.vx) - deg(1.2, 1)) < 12);
});

test('the line you aim along says what the shot will do first', () => {
  const balls = rack();
  for (const [dx, dy] of [[1, -0.045], [1, 0.02], [1, -0.1], [0.3, 1], [-1, 0.2]]) {
    const a = ahead(balls, dx, dy);
    const s = new Shot(balls, { x: dx, y: dy, v: 3 });
    let hit = null;
    while (!hit && s.step()) hit = s.heard.find((h) => (h.a === 0 || h.b === 0));
    if (a.ball >= 0) assert.equal(s.first, a.ball, `${dx}, ${dy}`);
    else assert.equal(hit.k, 'wall', `${dx}, ${dy}`);
  }
});

test('the white comes back to its spot, or beside it when a ball lies there', () => {
  assert.deepEqual(spot(rack()), [-0.55, 0]);
  const b = lone([9, 9], [-0.55, 0.01]);
  const [x, y] = spot(b);
  assert.ok(Math.hypot(x + 0.55, y - 0.01) > 2 * R);
});

test('a shot is quick to work out', () => {
  const t = performance.now();
  for (let i = 0; i < 5; i++) play(rack(), { x: 1, y: -0.05 + i * 0.01, v: FASTEST });
  const ms = (performance.now() - t) / 5;
  assert.ok(ms < 60, `${ms.toFixed(1)} ms`);
  assert.equal(DT, 1 / 240);
});
