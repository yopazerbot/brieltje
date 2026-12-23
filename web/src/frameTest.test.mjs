// Auto's frame test (src/frameTest.ts): a busy start must not read as a slow computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUN, timeFrames } from './frameTest.ts';

/**
 * A page with a chip: `first` (each frame's ms, and whether it makes a shader) before the timing, then `times`, the last
 * one going on. `beat`: waiting for the chip ends only on the screen's refresh.
 */
async function play(times, { limit = 14, first = [], beat = 0 } = {}) {
  let clock = 0, made = 0, frames = 0, timed = 0, settled = 0, timing = false;
  const ms = await timeFrames({
    limit, now: () => clock, news: () => made,
    settled: async () => { settled++; timing = frames >= first.length + RUN; },
    drawn: () => { if (beat) clock = Math.ceil(clock / beat - 1e-9) * beat; },
    frame: () => {
      if (timing) clock += times[timed++] ?? times.at(-1);
      else { const [t, fresh] = first[frames] ?? [5, false]; clock += t; if (fresh) made++; }
      frames++;
    },
  });
  return { ms, frames: timed, settled };
}

test('stops in the middle do not count', async () => {
  // As on 23 Dec 2026 on an RTX 5070 (one of the frames took 2.7 s): read as 560 ms a frame then, and Ultra refused.
  assert.ok((await play([12, 11, 2712, 10, 9, 9, 8])).ms < 9);
  assert.ok((await play([9, 9, 2712, 9, 9, 9, 9, 9, 1300, 9, 9, 9, 9])).ms < 10);
});

test('the screen\'s beat is not taken for the computer\'s pace', async () => {
  for (const work of [3, 6, 9]) {
    const { ms } = await play([work], { beat: 1000 / 60 });
    assert.ok(ms >= work && ms < work + 3, `${work} ms read as ${ms}`);
  }
});

test('a computer that is too slow stays too slow, and soon', async () => {
  for (const slow of [18, 25, 60, 200]) {
    const { ms, frames } = await play([slow]);
    assert.equal(ms, slow);
    assert.equal(frames, 2 * RUN);
  }
});

test('a fast one is done after one run', async () => assert.deepEqual(await play([5]), { ms: 5, frames: RUN, settled: 2 }));

test('new shaders are waited for before the timing', async () => {
  const { ms, settled } = await play([8], { first: [[1300, true], [9, false], [2200, true], [9, false], [9, false], [2800, true]] });
  assert.equal(ms, 8);
  assert.equal(settled, 5); // at first, after each of the three, and before the timing
});

test('shaders that keep coming do not hold the start up for ever', async () => {
  let made = 0, clock = 0;
  assert.equal(await timeFrames({ limit: 14, now: () => clock, news: () => made++, settled: async () => {}, drawn: () => {}, frame: () => { clock += 10; } }), 10);
});
