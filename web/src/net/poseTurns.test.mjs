// When a player's figure is posed again (net/poseTurns.ts): for every picture it is in, less often for those it isn't.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAR, LEAST, PoseTurns, REST } from './poseTurns.ts';

/** `n` pictures at `fps`: how often it was posed, the time that made up for, and the longest between two. `draw(mesh, i)`: what each picture drew of it. */
function play(n, fps, draw, { far = 10, waits = true, now = () => false } = {}) {
  const turns = new PoseTurns(), mesh = {};
  turns.watch(mesh);
  let poses = 0, time = 0, since = 0, longest = 0;
  for (let i = 0; i < n; i++) {
    const t = turns.next(1 / fps, far, waits, now(i));
    since += 1 / fps;
    if (t >= 0) poses++, (time += t), (longest = Math.max(longest, since)), (since = 0);
    draw(mesh, i);
  }
  return { poses, time, longest };
}
const seen = (m) => m.onBeforeRender(), shadow = (m) => m.onBeforeShadow(), both = (m) => (shadow(m), seen(m), shadow(m)), nothing = () => {};

test('in the picture: posed for every one, at any speed, with or without its shadow', () => {
  for (const fps of [15, 30, 60, 144]) for (const draw of [seen, both]) assert.equal(play(300, fps, draw).poses, 300);
});

test('not in it: some eight times a second, and the time is made up for', () => {
  for (const fps of [30, 60, 144]) {
    const { poses, time, longest } = play(fps * 10, fps, nothing);
    assert.ok(poses <= 10 / REST.body + 1 && poses >= 60, `${poses} in 10 s at ${fps}`);
    assert.ok(longest <= REST.body + 1.01 / fps, `${longest}`);
    assert.ok(time > 10 - REST.body - 2 / fps && time <= 10 + 1e-9);
  }
  assert.equal(play(80, 8, nothing).poses, 80, 'a slow PC: no slower than its pictures come');
});

test('only its shadow: more often than that, not for every picture of a fast PC', () => {
  assert.equal(play(300, 60, shadow).longest.toFixed(3), '0.050');
  assert.equal(play(300, 20, shadow).poses, 300);
});

test('back in the picture it is posed for the next one and every one after', () => {
  const at = [];
  const turns = new PoseTurns(), mesh = {};
  turns.watch(mesh);
  for (let i = 0; i < 60; i++) {
    if (turns.next(1 / 60, 5, true, false) >= 0) at.push(i);
    if (i >= 41) seen(mesh);
  }
  assert.deepEqual(at.slice(-18), Array.from({ length: 18 }, (_, i) => 42 + i));
});

test('who goes down or fires doesn\'t wait; nor does a figure of yours', () => {
  assert.equal(play(100, 60, nothing, { now: (i) => i >= 50 && i < 60 }).poses >= 10, true);
  assert.equal(play(100, 60, nothing, { waits: false }).poses, 100);
});

test('two pictures at one moment are one: the second waits for the next, but never the first of all', () => {
  const turns = new PoseTurns();
  turns.watch({});
  assert.equal(turns.next(0, 5, false, false), 0, 'a new figure is posed at once');
  for (const dt of [0, 0.0004, LEAST * 0.99]) for (const now of [false, true]) {
    assert.equal(turns.next(dt, 5, false, now), -1, `${dt} s is no picture of its own`);
    assert.ok(Math.abs(turns.next(1 / 60, 5, false, false) - 1 / 60 - dt) < 1e-12, 'and its time goes to the next');
  }
  assert.ok(turns.next(1 / 500, 5, false, false) > 0, 'the fastest screens there are');
});

test('far away every second picture, further every fourth', () => {
  assert.equal(play(400, 60, seen, { far: FAR + 1 }).poses, 200);
  assert.equal(play(400, 60, seen, { far: FAR * 2 + 1 }).poses, 100);
});
