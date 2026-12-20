// The loading's pauses go on in a hidden tab (src/pause.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { inViewTimer, makePauses } from './pause.ts';

/** A page whose timers, frames and channel messages run only when the test says so. */
function page() {
  const p = { hidden: false, timers: [], frames: [], posts: [], changes: [] };
  const env = {
    hidden: () => p.hidden,
    timer: (fn) => p.timers.push(fn),
    frame: (fn) => p.frames.push(fn),
    post: (fn) => p.posts.push(fn),
    onChange: (fn) => p.changes.push(fn),
  };
  const run = (list) => list.splice(0).forEach((fn) => fn());
  return {
    p,
    ...makePauses(env),
    timers: () => run(p.timers),
    frames: () => run(p.frames),
    posts: () => run(p.posts),
    hide: (on) => {
      p.hidden = on;
      for (const fn of p.changes) fn();
    },
  };
}
/** Whether a promise has resolved by now (after the waiting microtasks). */
async function done(promise) {
  let over = false;
  void promise.then(() => (over = true));
  await new Promise((r) => setImmediate(r));
  return over;
}

test('in view: soon is a zero timer, and a frame is waited for with a timer after it, as before', async () => {
  const g = page();
  const a = g.soon();
  assert.equal(g.p.timers.length, 1);
  assert.equal(g.p.posts.length, 0, 'no channel message in view');
  assert.equal(await done(a), false);
  g.timers();
  assert.equal(await done(a), true);

  const f = g.nextFrame();
  assert.equal(g.p.frames.length, 1);
  g.frames();
  assert.equal(await done(f), false, 'the frame is drawn: done with only after the timer');
  g.timers();
  assert.equal(await done(f), true);
});

test('hidden: no timer and no frame is waited for (a browser fires a row of timers once a second there, and draws nothing)', async () => {
  const g = page();
  g.hide(true);
  const a = g.soon();
  const f = g.nextFrame();
  assert.equal(g.p.timers.length, 0);
  assert.equal(g.p.frames.length, 0);
  assert.equal(g.p.posts.length, 2);
  g.posts();
  assert.equal(await done(a), true);
  assert.equal(await done(f), true);
});

test('a wait for a frame begun in view ends as the tab is hidden, once', async () => {
  const g = page();
  const f = g.nextFrame();
  const h = g.nextFrame();
  g.hide(true);
  assert.equal(await done(f), false, 'by a message, not inside the event');
  g.posts();
  assert.equal(await done(f), true);
  assert.equal(await done(h), true);
  // The frame it had asked for comes when the tab is back: nothing more happens.
  let again = 0;
  void f.then(() => again++);
  g.hide(false);
  g.frames();
  g.timers();
  await new Promise((r) => setImmediate(r));
  assert.equal(again, 1);
});

test('back in view the pauses are timers and frames again', async () => {
  const g = page();
  g.hide(true);
  g.hide(false);
  const a = g.soon();
  assert.equal(g.p.posts.length, 0);
  assert.equal(g.p.timers.length, 1);
  g.timers();
  assert.equal(await done(a), true);
  const f = g.nextFrame();
  g.hide(true);
  g.posts();
  assert.equal(await done(f), true);
  g.hide(false);
  const k = g.nextFrame();
  assert.equal(await done(k), false);
  g.frames();
  g.timers();
  assert.equal(await done(k), true, 'a wait after the tab came back takes its own frame');
});

test('many pauses in a row in a hidden tab: one message each, none lost', async () => {
  const g = page();
  g.hide(true);
  let n = 0;
  const loop = (async () => {
    for (let i = 0; i < 50; i++) {
      await g.soon();
      n++;
    }
  })();
  for (let i = 0; i < 60; i++) {
    g.posts();
    await new Promise((r) => setImmediate(r));
  }
  await loop;
  assert.equal(n, 50);
  assert.equal(g.p.timers.length, 0);
});

test('inView: at once in view; hidden, only once the tab is shown and a frame is drawn again', async () => {
  const g = page();
  assert.equal(await done(g.inView()), true, 'in view: no wait, no frame asked for');
  assert.equal(g.p.frames.length, 0);

  g.hide(true);
  const v = g.inView();
  g.posts();
  g.timers();
  assert.equal(await done(v), false, 'hidden: nothing ends it');
  g.hide(false);
  g.posts();
  assert.equal(await done(v), false, 'shown: a frame first');
  assert.equal(g.p.frames.length, 1);
  g.frames();
  g.timers();
  assert.equal(await done(v), true);
});

test('inView: shown and hidden again before a frame came: it waits for the next time', async () => {
  const g = page();
  g.hide(true);
  const v = g.inView();
  g.hide(false);
  g.posts();
  await new Promise((r) => setImmediate(r));
  g.hide(true); // before the frame
  g.posts();
  assert.equal(await done(v), false);
  g.hide(false);
  g.posts();
  await new Promise((r) => setImmediate(r));
  g.frames();
  g.timers();
  assert.equal(await done(v), true);
});

/** A clock that the test moves, with one list of waits. */
function clock(hidden = false) {
  const c = { hidden, t: 0, waits: [], changes: [] };
  const env = {
    hidden: () => c.hidden,
    now: () => c.t,
    wait: (fn, ms) => {
      const w = { fn, at: c.t + ms };
      c.waits.push(w);
      return () => void c.waits.splice(c.waits.indexOf(w), 1);
    },
    onChange: (fn) => c.changes.push(fn),
  };
  return {
    env,
    c,
    pass: (ms) => {
      c.t += ms;
      for (const w of c.waits.filter((x) => x.at <= c.t)) {
        c.waits.splice(c.waits.indexOf(w), 1);
        w.fn();
      }
    },
    hide: (on) => {
      c.hidden = on;
      for (const fn of c.changes) fn();
    },
  };
}

test('inViewTimer: in view all the time, it goes off after its time, once', () => {
  const k = clock();
  let n = 0;
  inViewTimer(k.env, 25000, () => n++);
  k.pass(24999);
  assert.equal(n, 0);
  k.pass(1);
  assert.equal(n, 1);
  k.hide(true);
  k.hide(false);
  k.pass(60000);
  assert.equal(n, 1);
});

test('inViewTimer: the time hidden does not count', () => {
  const k = clock();
  let n = 0;
  inViewTimer(k.env, 25000, () => n++);
  k.pass(10000);
  k.hide(true);
  k.pass(120000); // two minutes behind another window
  assert.equal(n, 0);
  k.hide(false);
  k.pass(14999);
  assert.equal(n, 0);
  k.pass(1);
  assert.equal(n, 1);
});

test('inViewTimer: begun hidden, it starts when the tab is shown; shown twice in a row starts it once', () => {
  const k = clock(true);
  let n = 0;
  inViewTimer(k.env, 1000, () => n++);
  k.pass(5000);
  assert.equal(n, 0);
  k.hide(false);
  k.hide(false);
  assert.equal(k.c.waits.length, 1);
  k.pass(1000);
  assert.equal(n, 1);
});
