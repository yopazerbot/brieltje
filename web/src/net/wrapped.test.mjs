// A finger that closes round what the hand holds (net/runPose.ts wrapped): its tip on it, never through it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { wrapped } from './runPose.ts';

const PALM = 0.02, FLESH = 0.0085;
/** m from the thing's middle to points along the finger's bones */
function along(long, bends, r) {
  let x = 0.0145, y = 0, way = 0;
  const out = [];
  long.forEach((l, i) => {
    way += bends[i];
    for (let k = 1; k <= 8; k++) out.push(Math.hypot(x + (l * k * Math.cos(way)) / 8, y + (l * k * Math.sin(way)) / 8 - r - PALM));
    x += l * Math.cos(way);
    y += l * Math.sin(way);
  });
  return out;
}

test('round a mug, a paper cone, a candle: the finger tip on it, the bones along it', () => {
  for (const r of [0.0415, 0.036, 0.031]) for (const long of [[0.045, 0.028, 0.021], [0.041, 0.024, 0.021], [0.034, 0.02, 0.021]]) {
    const bends = wrapped(long, r, PALM, FLESH), gap = along(long, bends, r).map((d) => d - r - FLESH);
    assert.ok(Math.abs(gap.at(-1)) < 0.0015, `tip ${gap.at(-1)} m off at ${r}`);
    assert.ok(Math.min(...gap) > -0.003, `${Math.min(...gap)} m into it at ${r}`);
    assert.ok(bends[0] > bends[1] && bends[1] > bends[2] && bends[2] > 0.2);
  }
});

test('the thicker, the more open; round something thin a fist and no further', () => {
  let last = 9;
  for (const r of [0.004, 0.012, 0.02, 0.03, 0.0415, 0.05]) {
    const [knuckle] = wrapped([0.045, 0.028, 0.021], r, PALM, FLESH);
    assert.ok(knuckle <= last && knuckle <= 1.46);
    last = knuckle;
  }
});
