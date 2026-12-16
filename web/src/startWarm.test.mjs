import test from 'node:test';
import assert from 'node:assert/strict';
import { StartWarm } from './startWarm.ts';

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
