// The way round a table (toys/round.ts): from anywhere at it to anywhere at it, walked in small steps as a figure does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offPlan, onPlan, wayRound } from './round.ts';

const table = { x: 540, z: -720, yaw: -0.131, half: [1.38, 0.895] };

test('whoever walks round a table gets there, slowly or fast, and never through it', () => {
  const rim = [];
  for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) for (const o of [0, 0.05]) rim.push([(1.38 * i) / 4, s * (0.895 + o)], [s * (1.38 + o), (0.895 * i) / 4]);
  for (const a of rim) for (const b of rim) for (const step of [0.012, 0.03, 0.06]) {
    let p = offPlan(table, ...a);
    const to = offPlan(table, ...b);
    let far = 0;
    while (Math.hypot(p[0] - to[0], p[1] - to[1]) > 0.02) {
      const q = wayRound(table, p, to);
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const go = Math.min(l, step) / (l || 1);
      p = [p[0] + (q[0] - p[0]) * go, p[1] + (q[1] - p[1]) * go];
      far += step;
      assert.ok(far < 6, `stuck on the way from ${a} to ${b}, ${step} m a step`);
      const [x, z] = onPlan(table, ...p);
      assert.ok(Math.abs(x) > 1.33 || Math.abs(z) > 0.845, `through the table from ${a} to ${b}`);
    }
  }
});
