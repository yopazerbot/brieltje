// The leg that kicks a football (net/kickPose.ts): at the ball at once, never through the ground or past its own length.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kickAt, kickTime } from './kickPose.ts';

const HIP = 0.92, REST = 0.09, LEG = 0.84; // m, as the figures are built (net/swat.ts)
const each = (hard, running, f) => {
  for (let t = 0; t < kickTime(running); t += 1 / 240) f(kickAt(t, hard, running, {}), t);
};

for (const [name, hard, running] of [['standing', 0, false], ['at a walk', 0.4, true], ['at a run', 1, true]]) {
  test(`a kick ${name}: the foot is at the ball within 70 ms and gone from the pose at the end`, () => {
    assert.equal(kickAt(0, hard, running, {}).w, 0, 'it starts from where the leg is');
    const at = kickAt(0.068, hard, running, {});
    assert.ok(at.w > 0.99 && at.ahead > 0.22, `after 68 ms ${JSON.stringify(at)}`);
    assert.ok(kickAt(kickTime(running) - 0.004, hard, running, {}).w < 0.01);
    assert.equal(kickAt(kickTime(running), hard, running, {}), null);
  });
  test(`a kick ${name}: over the ground, within the leg's reach, and smooth`, () => {
    let was = null;
    each(hard, running, (k, t) => {
      assert.ok(k.up >= 0, `${t}: ${k.up} m up`);
      assert.ok(Math.hypot(k.ahead, HIP - REST - k.up) <= LEG + 0.01 || k.w < 0.6, `${t}: ${Math.hypot(k.ahead, HIP - REST - k.up).toFixed(2)} m from the hip`);
      if (was) assert.ok(Math.hypot(k.ahead - was.ahead, k.up - was.up) * 240 < 16, `${t}: the foot at ${(Math.hypot(k.ahead - was.ahead, k.up - was.up) * 240).toFixed(1)} m/s`);
      was = { ...k };
    });
  });
}

test('a hard kick goes higher and further than a soft one, and leans back more', () => {
  const most = (hard, k) => {
    let m = 0;
    each(hard, true, (p) => (m = Math.max(m, p[k])));
    return m;
  };
  assert.ok(most(1, 'up') > 2 * most(0, 'up') && most(1, 'ahead') > most(0, 'ahead') + 0.1 && most(1, 'lean') > 2 * most(0, 'lean'));
});

test('no kick: null before and after, and for what is no time', () => {
  for (const t of [-0.1, Infinity, NaN]) assert.equal(kickAt(t, 1, false, {}), null);
});
