// The villagers' steps: node --test src/world/villagerSteps.test.mjs (in web/)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evenAt, evenSteps, PASSING, toPassing } from './villagerSteps.ts';

const N = 36;
/** A walk of 1.4 m a loop whose body goes `swing` faster and slower within each step: the feet planted for 60 %, the recording even in time. */
function walk(swing) {
  const gone = (t) => 1.4 * (t + (swing / (4 * Math.PI)) * Math.sin(4 * Math.PI * t)); // the ground covered at time t
  const up = new Float32Array(N * 4), ahead = new Float32Array(N * 4);
  for (let f = 0; f < N; f++) for (const q of [0, 1]) {
    const t = f / N, own = (t + q * 0.5) % 1;
    const down = own < 0.6;
    const land = t - own; // when it came down
    const z = down ? 0.42 - (gone(t) - gone(land)) : -0.42 + 0.84 * ((own - 0.6) / 0.4);
    for (const p of [0, 1]) (ahead[(f * 2 + q) * 2 + p] = z + p * 0.12), (up[(f * 2 + q) * 2 + p] = 0.02 + (down ? 0 : 0.1 * Math.sin(((own - 0.6) / 0.4) * Math.PI)));
  }
  return { up, ahead };
}
/** How far the left foot moves over the ground while it is down, played at an even pace over `dist`. */
function slide(feet, dist, at) {
  let s = 0;
  const z = (i) => { const a = Math.floor(i) % N, b = (a + 1) % N, u = i - Math.floor(i); return feet.ahead[a * 4] * (1 - u) + feet.ahead[b * 4] * u; };
  for (let f = 1; f < N * 0.55; f++) s += Math.abs(z(at ? at[f + 1] : f + 1) - z(at ? at[f] : f) + dist / N);
  return s;
}

test('the planted foot stays put once the frames are spread over the ground', () => {
  const feet = walk(0.35);
  const even = evenSteps(feet, N, 1.4);
  assert.ok(Math.abs(even.dist - 1.4) < 0.04, `carries it ${even.dist}`);
  const before = slide(feet, 1.4), after = slide(feet, even.dist, even.at);
  assert.ok(before > 0.05 && after < before * 0.35, `${before} > ${after}`);
  for (let f = 1; f < N; f++) assert.ok(even.at[f] > even.at[f - 1], 'the frames keep their order');
});

test('a recording at an even pace stays as it is, and one without a planted foot too', () => {
  const even = evenSteps(walk(0), N, 1.4);
  for (let f = 0; f < N; f++) assert.ok(Math.abs(even.at[f] - f) < 0.35, `frame ${f} shows ${even.at[f]}`);
  const hang = { up: new Float32Array(N * 4), ahead: new Float32Array(N * 4) };
  assert.equal(evenSteps(hang, N, 1.4), null);
  assert.equal(evenAt(null, 0.4), 0.4);
});

test('evenAt goes round the loop without a jump', () => {
  const even = evenSteps(walk(0.35), N, 1.4);
  let was = evenAt(even, 0);
  for (let p = 0.005; p < 1; p += 0.005) {
    const now = evenAt(even, p);
    assert.ok(now > was && now - was < 0.012, `${p}: ${was} > ${now}`);
    was = now;
  }
  assert.ok(evenAt(even, 0.9999) > 0.99);
});

test('stopping, the walk goes on to where its feet pass, or a little back', () => {
  for (let p = 0; p < 3; p += 0.01) {
    const go = toPassing(p), u = (((p + go - PASSING) * 2) % 1 + 1) % 1;
    assert.ok(Math.min(u, 1 - u) < 1e-6, `${p} ends at ${p + go}`);
    assert.ok(go > -0.13 && go < 0.39, `${p} goes ${go}`);
  }
});
