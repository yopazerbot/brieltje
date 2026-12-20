import test from 'node:test';
import assert from 'node:assert/strict';
import { chipDone, StartWarm } from './startWarm.ts';

globalThis.window ??= globalThis;
const gl = { readPixels() {} };

/** The frame loop on the start screen at about 100 frames a second; `slow(ms since the start)` holds a frame up. */
function loop(warm, slow = () => 0) {
  const t0 = performance.now();
  let on = true;
  const seen = [];
  const frame = async () => {
    while (on) {
      warm.place(() => seen.push('still'));
      warm.draw(() => {}, gl);
      await new Promise((r) => setTimeout(r, 10 + slow(performance.now() - t0)));
    }
  };
  void frame();
  return { seen, stop: () => (on = false) };
}

test('calm: ends after a calm spell, every view drawn', async () => {
  const warm = new StartWarm();
  const drawn = new Set();
  const l = loop(warm);
  const t0 = performance.now();
  await warm.calm(['a', 'b', 'c'].map((v) => () => drawn.add(v)), t0 + 20000);
  l.stop();
  const took = performance.now() - t0;
  assert.ok(took >= 1450 && took < 4000, `took ${took} ms`);
  assert.deepEqual([...drawn].sort(), ['a', 'b', 'c']);
  assert.equal(warm.on, false);
});

test('calm: a frozen frame starts the calm spell again', async () => {
  const warm = new StartWarm();
  let frozen = false;
  const l = loop(warm, (t) => (t > 800 && !frozen ? ((frozen = true), 400) : 0));
  const t0 = performance.now();
  await warm.calm([() => {}], t0 + 20000);
  l.stop();
  assert.ok(performance.now() - t0 >= 2600);
});

test('calm: stops at its time limit, with no frames drawn at all too (a hidden page)', async () => {
  const warm = new StartWarm();
  const t0 = performance.now();
  await warm.calm([() => {}], t0 + 300);
  assert.ok(performance.now() - t0 < 1500);
  assert.equal(warm.on, false);
});

/** A chip that is done after `looks` looks at its fence; what was called is counted. */
function chip(looks) {
  const c = { fences: 0, flushed: 0, looked: 0, deleted: 0, read: 0 };
  return {
    c,
    gl: {
      RGBA: 6408,
      UNSIGNED_BYTE: 5121,
      fenceSync: () => (c.fences++, {}),
      flush: () => c.flushed++,
      getSyncParameter: () => (++c.looked >= looks ? 0x9119 : 0x9118),
      deleteSync: () => c.deleted++,
      readPixels: () => c.read++,
    },
  };
}

test('chipDone: waits for the fence with a pause before each look, and reads no pixel back', async () => {
  const { c, gl } = chip(4);
  let pauses = 0;
  await chipDone(gl, async () => void pauses++);
  assert.deepEqual(c, { fences: 1, flushed: 1, looked: 4, deleted: 1, read: 0 });
  assert.equal(pauses, 4, 'a fence changes only between two tasks of the page');
});

test('chipDone: without fences (WebGL 1) the pixel is read back, as before', async () => {
  const c = { read: 0 };
  await chipDone({ RGBA: 6408, UNSIGNED_BYTE: 5121, flush() {}, readPixels: () => c.read++ });
  assert.equal(c.read, 1);
  // A lost context gives no fence either.
  const lost = chip(1);
  lost.gl.fenceSync = () => null;
  await chipDone(lost.gl);
  assert.equal(lost.c.read, 1);
  assert.equal(lost.c.looked, 0);
});

test('draw: no frame is drawn while the chip is at the last one, and the frame lasts until the chip is done', async () => {
  const warm = new StartWarm();
  const { c, gl } = chip(1e9); // not done until the test says so
  let renders = 0;
  const frame = warm.frames([() => {}], { programs: [], memory: { textures: 0 } }, () => false, performance.now() + 5000, () => {});
  const t0 = performance.now();
  warm.place(() => {});
  warm.draw(() => renders++, gl);
  warm.place(() => {});
  warm.draw(() => renders++, gl); // the loop's next frames: nothing drawn
  warm.draw(() => renders++, gl);
  assert.equal(renders, 1);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(renders, 1);
  gl.getSyncParameter = () => 0x9119; // the chip is done
  await new Promise((r) => setTimeout(r, 30));
  warm.place(() => {});
  warm.draw(() => renders++, gl);
  assert.equal(renders, 2, 'the next frame is drawn once the chip is done');
  assert.ok(performance.now() - t0 >= 120);
  assert.equal(c.read, 0);
  warm.cancel();
  await new Promise((r) => setTimeout(r, 30));
  await Promise.race([frame, new Promise((r) => setTimeout(r, 200))]);
});
