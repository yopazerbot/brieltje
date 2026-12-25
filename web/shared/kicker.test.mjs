// The table football (shared/kicker.mjs): the ball and the men's feet, the game, and hands that come over a line.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALOFT, copy, cosine, dice, FPS, frame, GOAL, GOALS, HALF, Kicker, Mind, movesOf, Moves, OWN, PUSH, R, RODS, SAMPLES, sine, SLIDE, SPIN, steer, table, WRAP } from './kicker.mjs';

const zero = () => new Array(8).fill(0);
const up = () => RODS.map((r) => (r.side ? -ALOFT : ALOFT));
/** A table with its men out of the way and the ball at (x, y) going (vx, vy). */
function bare(x, y, vx, vy) {
  const w = table();
  w.a = up();
  w.b = [x, y, vx, vy];
  w.on = true;
  return w;
}
const run = (w, n, ts = [...w.s], ta = [...w.a], told) => {
  for (let i = 0; i < n; i++) {
    const g = frame(w, ts, ta, told);
    if (g) return g;
  }
  return 0;
};
const speed = (w) => Math.hypot(w.b[2], w.b[3]);

test('sine and cosine by hand are the real ones', () => {
  for (let a = -1.9; a <= 1.9; a += 0.05) {
    assert.ok(Math.abs(sine(a) - Math.sin(a)) < 2e-6, `sine ${a}`);
    assert.ok(Math.abs(cosine(a) - Math.cos(a)) < 2e-6, `cosine ${a}`);
  }
});

test('eleven men a side, and every rod reaches from board to board', () => {
  for (const side of [0, 1]) assert.equal(RODS.filter((r) => r.side === side).reduce((n, r) => n + r.men, 0), 11);
  for (const r of RODS) {
    const outer = ((r.men - 1) / 2) * r.gap;
    assert.ok(outer + r.travel < HALF[1], 'no man through the board');
    if (r.men > 1) assert.ok(2 * r.travel > r.gap, 'the next man takes over where one ends');
    else assert.ok(r.travel > GOAL, 'the keeper covers his goal');
  }
  // The table is the same from both sides.
  OWN[0].forEach((i, k) => assert.ok(Math.abs(RODS[i].x + RODS[OWN[1][k]].x) < 1e-9));
});

test('a free ball rolls out, bounces lower than it came and never leaves the field', () => {
  const w = bare(-0.3, 0.1, 0.4, 1.4);
  const heard = [];
  let last = speed(w);
  for (let i = 0; i < FPS * 12; i++) {
    run(w, 1, undefined, undefined, (k, v) => heard.push([k, v]));
    assert.ok(Math.abs(w.b[1]) <= HALF[1] - R + 1e-9);
    if (Math.abs(w.b[0]) < 0.5) assert.ok(speed(w) <= last + 0.004, 'nothing drives it');
    last = speed(w);
  }
  assert.ok(heard.length >= 2 && heard.every(([k]) => k === 'board'));
  assert.ok(heard[0][1] > heard.at(-1)[1]);
});

test('it comes to rest only where a foot can get at it', () => {
  const r = dice(4);
  for (let n = 0; n < 60; n++) {
    const w = bare((r() - 0.5) * 1.2, (r() - 0.5) * 0.6, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5);
    if (run(w, FPS * 14)) continue;
    assert.ok(speed(w) < 0.02, 'it lies still');
    const [x, y] = w.b;
    const near = RODS.some((rod) => {
      const outer = ((rod.men - 1) / 2) * rod.gap + rod.travel;
      return Math.abs(x - rod.x) < 0.071 && Math.abs(y) < outer + 0.028;
    });
    assert.ok(near, `at ${x.toFixed(3)}, ${y.toFixed(3)}`);
  }
});

test('a foot hanging still sends it back slower than it came', () => {
  const w = bare(0.45, 0, -1.2, 0);
  w.a[5] = 0; // red's front three hang down at x 0.255, one of them at y 0
  const heard = [];
  run(w, 40, undefined, undefined, (k, v) => heard.push([k, v]));
  assert.equal(heard[0][0], 'foot');
  assert.ok(w.b[2] > 0.2 && w.b[2] < 0.9);
});

test('a kick from the front sends it into the goal, unless the keeper stands there', () => {
  const kick = (keeper) => {
    const w = bare(0.255 + 0.032, 0, 0, 0);
    w.a[5] = -0.6;
    if (keeper) w.a[7] = 0;
    const ta = [...w.a];
    for (let i = 0; i < FPS; i++) {
      ta[5] = Math.min(ALOFT, ta[5] + 26 / FPS);
      const g = frame(w, [...w.s], ta);
      if (g) return g;
    }
    return 0;
  };
  assert.equal(kick(false), 1);
  assert.notEqual(kick(true), 1);
});

test('the edge of a foot sends it aside, to the side it was on', () => {
  for (const s of [-1, 1]) {
    const w = bare(0.255 + 0.03, s * 0.02, 0, 0);
    w.a[5] = -0.5;
    const ta = [...w.a];
    for (let i = 0; i < 12; i++) {
      ta[5] = Math.min(ALOFT, ta[5] + 20 / FPS);
      frame(w, [...w.s], ta);
    }
    assert.ok(w.b[2] > 0.5 && w.b[3] * s > 0.2, `${w.b}`);
  }
});

test('a hand holds the back two before its own goal and the front two otherwise; the others go up for their own ball', () => {
  const w = table();
  const [ts, ta] = [zero(), zero()];
  w.on = true;
  w.b[0] = -0.5;
  for (let i = 0; i < FPS; i++) {
    steer(w, 0, [-1, 0, 1, 0.8], ts, ta);
    frame(w, ts, ta);
  }
  assert.equal(w.h[0], 0);
  assert.ok(Math.abs(w.s[0] + RODS[0].travel) < 1e-9 && Math.abs(w.s[1] - RODS[1].travel) < 1e-9, 'the left hand away and the right one near, as far as they go');
  assert.ok(w.a[0] === 0 && Math.abs(w.a[1] - 0.8) < 1e-9, 'the left hand on the keeper, the right one on the two');
  assert.equal(w.s[3], 0);
  assert.ok(w.a[3] > 1.2 && w.a[5] > 1.2);
  // Blue holds its front two, and the same push goes the other way.
  steer(w, 1, [-SLIDE, 0, -SLIDE, 0.5], ts, ta);
  assert.equal(w.h[1], 1);
  assert.ok(ts[2] > 0 && ta[2] < 0);
});

test('nobody slides or turns a rod faster than a hand can', () => {
  const w = table();
  const [ts, ta] = [zero(), zero()];
  steer(w, 0, [5, 9, 5, 9], ts, ta);
  assert.ok(Math.abs(ts[5]) <= SLIDE + 1e-12 && Math.abs(ta[5]) <= SPIN + 1e-12);
});

test('two computers play on and on, and goals fall', () => {
  const g = new Kicker(11);
  let goals = 0, games = 0;
  g.told = (k) => {
    if (k === 'goal') goals++;
  };
  let was = 0;
  for (let i = 0; i < FPS * 60 * 12; i++) {
    g.play();
    if (g.won >= 0 && was < 0) games++;
    was = g.won;
    assert.ok(g.w.b.every(Number.isFinite) && Math.abs(g.w.b[1]) <= HALF[1]);
    assert.ok(g.score[0] <= GOALS && g.score[1] <= GOALS);
  }
  assert.ok(goals >= 12, `${goals} goals in twelve minutes`);
  assert.ok(games >= 1);
});

test('a better computer beats a beginner', () => {
  const w = table(), [ts, ta] = [zero(), zero()], a = new Mind(0.9, 3), b = new Mind(0.05, 4), r = dice(8), score = [0, 0];
  for (let i = 0; i < FPS * 60 * 15; i++) {
    if (!w.on) {
      w.b = [0, HALF[1] - R, (r() - 0.5) * 0.2, -0.6];
      w.on = true;
    }
    a.steer(w, 0, ts, ta);
    b.steer(w, 1, ts, ta);
    const g = frame(w, ts, ta);
    if (g) score[g - 1]++;
    if (w.q > 5 * FPS) w.b[2] = r() - 0.5;
  }
  assert.ok(score[0] > 2 * score[1], score.join(' to '));
});

test('a goal: counted, a moment later the ball rolls in to who let it in; at five the game is won and a new one starts', () => {
  const g = new Kicker(2);
  g.join('ann');
  for (let n = 1; n <= GOALS; n++) {
    while (!g.w.on) g.play();
    assert.equal(Math.abs(g.w.b[1]).toFixed(4), (HALF[1] - R).toFixed(4));
    g.w.b = [HALF[0] - R, 0, 3, 0];
    g.play();
    g.play();
    assert.deepEqual(g.score, [n, 0]);
    if (n < GOALS) {
      while (!g.w.on) g.play();
      assert.ok(g.w.b[2] > 0, 'towards blue, who let it in');
    }
  }
  assert.equal(g.won, 0);
  while (!g.w.on) g.play();
  assert.deepEqual([g.score, g.won], [[0, 0], -1]);
});

test('red and blue, a third has to wait; who comes or goes starts it from nothing', () => {
  const g = new Kicker(3);
  assert.ok(g.join('ann', 4));
  assert.ok(!g.join('ann'));
  g.score = [3, 1];
  assert.ok(g.join('ben'));
  assert.deepEqual(g.players.map((p) => p.side), [0, 1]);
  assert.deepEqual(g.score, [0, 0]);
  assert.ok(!g.join('cas'));
  assert.ok(g.leave('ann'));
  assert.ok(!g.leave('ann'));
  assert.ok(g.join('cas'));
  assert.deepEqual(g.find('cas').side, 0, 'the side that came free');
  const sides = (...want) => {
    const h = new Kicker(1);
    return want.map((w, i) => h.join('p' + i, 0, w) && h.find('p' + i).side);
  };
  assert.deepEqual([sides(1, 1), sides(1, 0), sides(0, 0), sides('x', 1)], [[1, 0], [1, 0], [0, 1], [0, 1]], 'where they stand, if it is free');
  for (const l of [-1, 99, 0.5, 'a', NaN]) {
    const h = new Kicker(1);
    h.join('ann', l);
    assert.equal(h.level, 0.3, 'no such skill: as it was');
  }
});

test('when the hands last moved: from joining on, and a game that starts by itself is no hand', () => {
  const k = new Kicker(7);
  k.f = 900;
  k.join('Alice');
  assert.deepEqual(k.stirred, [900, 900]);
  k.f = 5000;
  k.fresh();
  assert.deepEqual(k.stirred, [900, 900], 'whoever left the rods alone still has');
});

test('moves out of a message: only whole numbers a hand can make', () => {
  assert.ok(movesOf({ f: 10, v: [0, 0, 0, 1700, WRAP - 1, -1700, 9, 0] }));
  for (const m of [null, {}, { f: 1 }, { f: 1.5, v: [0, 0, 0, 0] }, { f: -1, v: [0, 0, 0, 0] }, { f: 1, v: [] }, { f: 1, v: [0] }, { f: 1, v: [0, 0] }, { f: 1, v: [0, 0, 0, 0, 0] }, { f: 1, v: [WRAP, 0, 0, 0] }, { f: 1, v: [0, 0, -1, 0] },
    { f: 1, v: [0, 1701, 0, 0] }, { f: 1, v: [0, 0, 0, -1701] }, { f: 1, v: [0.5, 0, 0, 0] }, { f: 1, v: ['1', 0, 0, 0] }, { f: 1, v: [0, NaN, 0, 0] }, { f: 1, v: '0000' }, { f: 1, v: new Array(4 * SAMPLES + 4).fill(0) }, { f: Infinity, v: [0, 0, 0, 0] }]) {
    assert.equal(movesOf(m), null, JSON.stringify(m));
  }
});

test('hands over a line: frame by frame, what is missing made up for, round the end of the count, never from far ahead', () => {
  const q = new Moves();
  q.put(5, [WRAP - 10, 100, 40, 0]);
  assert.deepEqual(q.take(4), [0, 0, 0, 0]);
  assert.deepEqual(q.take(5), [0, 0.1, 0, 0]);
  q.put(7, [9, 9, 20, -300, 35, 500], 2);
  assert.deepEqual(q.take(6), [0, 0.1, 0, 0], 'as it was');
  const [by, left, too, right] = q.take(7);
  assert.ok(Math.abs(by - 30 * PUSH) < 1e-12 && left === -0.3 && Math.abs(too + 5 * PUSH) < 1e-12 && right === 0.5);
  const g = new Kicker(4);
  g.join('ann');
  assert.equal(g.hear('ben', { f: 1, v: [0, 0, 0, 0] }), false);
  assert.equal(g.hear('ann', { f: g.f + 500, v: [0, 0, 0, 0] }), false);
  assert.equal(g.hear('ann', { f: g.f + 8, v: [0, 0, 0, 0, 10, 0, 10, 0] }), true);
  assert.equal(g.ahead(0), 8);
  for (let i = 0; i < 20; i++) g.play();
  assert.equal(g.ahead(0), -12);
  // Too late now: not played any more, and not in the way of what comes.
  g.hear('ann', { f: g.f - 3, v: [500, 1000, 500, 0] });
  assert.equal(g.moves[0].newest, 8);
});

test('a ball pinned against the board by a man who just stands there comes loose', () => {
  const g = new Kicker(2);
  g.join('ann', 0, 0);
  while (!g.w.on) g.play();
  g.minds[1].steer = () => {}; // the other's rods stay as they are, one of his men at the ball
  const rod = RODS[2];
  g.ts[2] = g.w.s[2] = HALF[1] - R - 0.0245 - rod.gap;
  Object.assign(g.w.b, [rod.x, HALF[1] - R, 0, 0]);
  let nudged = 0;
  g.told = (kind) => { if (kind === 'nudge') nudged++; };
  for (let i = 0; i < FPS * 11; i++) g.play();
  assert.ok(nudged > 0);
});

test('all of it in numbers and back', () => {
  const g = new Kicker(9);
  g.join('ann', 5);
  for (let i = 0; i < 2000; i++) g.play();
  const k = JSON.parse(JSON.stringify(g.shot()));
  const s = Kicker.read(k);
  assert.equal(s.f, g.f);
  assert.deepEqual(s.score, g.score);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(s.w.b[i] - g.w.b[i]) < 1e-4);
  for (let i = 0; i < 8; i++) assert.ok(Math.abs(s.w.s[i] - g.w.s[i]) < 1e-5 && Math.abs(s.w.a[i] - g.w.a[i]) < 1e-4);
  assert.deepEqual(s.w.h, g.w.h);
  assert.ok(JSON.stringify(k).length < 230, 'small enough for twenty a second');
  for (const bad of [null, [], k.slice(1), [...k, 1], k.map((v, i) => (i === 4 ? 'x' : v))]) assert.equal(Kicker.read(bad), null);
});

test('a page that works ahead with its own moves ends where the server does', () => {
  const server = new Kicker(21);
  server.join('ann');
  server.join('ben'); // someone who stands still
  const page = new Kicker(21);
  page.join('ann');
  page.join('ben');
  const r = dice(5);
  let m = 3000, t = 0;
  for (let i = 1; i <= FPS * 20; i++) {
    m = (m + Math.round((r() - 0.5) * 160) + WRAP) % WRAP;
    t = Math.max(-1700, Math.min(1700, t + Math.round((r() - 0.5) * 500)));
    const moves = { f: i, v: [m, t, (m * 3) % WRAP, -t] };
    server.hear('ann', moves);
    page.hear('ann', moves);
    page.play();
    server.play();
  }
  assert.deepEqual(page.w, server.w);
  assert.notDeepEqual(copy(page.w), table());
});

test('the clock: a table that was held up does not run after its time', () => {
  const g = new Kicker(1);
  assert.equal(g.step(1000), false, 'nobody plays');
  g.join('ann');
  assert.equal(g.step(2000), false, 'it starts now');
  assert.ok(g.step(2050));
  assert.equal(g.f, 6);
  g.step(9000);
  assert.equal(g.f, 30);
  g.step(9050);
  assert.equal(g.f, 36);
});
