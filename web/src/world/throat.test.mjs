import assert from 'node:assert/strict';
import test from 'node:test';
import { among, RATE, said, saying, TAKES, THROATS } from './throat.ts';

/** The pitch (Hz) of the middle third of a second: the shortest way on that it nearly repeats itself. */
function pitch(x) {
  const n = Math.min(x.length, Math.round(RATE / 3)), from = Math.floor((x.length - n) / 2);
  const fit = [];
  for (let lag = Math.floor(RATE / 260); lag < RATE / 35; lag++) {
    let s = 0, a = 0, b = 0;
    for (let i = from; i < from + n - lag; i++) (s += x[i] * x[i + lag]), (a += x[i] ** 2), (b += x[i + lag] ** 2);
    fit.push([lag, s / Math.sqrt(a * b)]);
  }
  const best = Math.max(...fit.map(([, v]) => v));
  const i = fit.findIndex(([, v], k) => k > 0 && k < fit.length - 1 && v > 0.8 * best && v >= fit[k - 1][1] && v >= fit[k + 1][1]);
  return RATE / fit[i][0];
}
const loud = (x) => 10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length);

test('every take of every kind: as loud as the others, within bounds, silent at both ends', () => {
  for (const [k, who] of THROATS.entries()) for (const [name, take] of Object.entries(TAKES)) {
    const x = said(who, take, 3);
    assert.equal(x.length, Math.ceil(take.len * RATE));
    assert.ok(Math.abs(loud(x) + 17.8) < 1, `${k} ${name} ${loud(x).toFixed(1)} dB`);
    assert.ok(x.every((v) => Number.isFinite(v) && Math.abs(v) < 1));
    assert.ok(Math.abs(x[0]) < 0.01 && Math.abs(x[x.length - 1]) < 0.01, 'no click');
  }
});

test('never a scream: nobody goes above 160 Hz, and little of it is shrill', () => {
  for (const who of THROATS) for (const take of Object.values(TAKES)) {
    assert.ok(who.f0 * Math.max(...take.pitch.map(([, v]) => v)) <= 160);
    const x = said(who, take, 9);
    let rough = 0, all = 0; // what changes from one sample to the next is the high part
    for (let i = 1; i < x.length; i++) (rough += (x[i] - x[i - 1]) ** 2), (all += x[i] ** 2);
    assert.ok(rough / all < 0.25, `${(rough / all).toFixed(3)}`); // 1 kHz alone gives 0.08, 2 kHz 0.32
  }
});

test('the kinds sound like different people, the big one the lowest', () => {
  const f = THROATS.map((who) => pitch(said({ ...who, creak: 0, rasp: 0, breath: 0.05, uneven: 0 }, TAKES.moan, 4)));
  const sorted = [...f].sort((a, b) => a - b);
  assert.equal(sorted[0], f[4]);
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i] / sorted[i - 1] > 1.06, f.map((v) => v.toFixed(0)).join(' '));
});

test('made a slice at a time it is the same as made at once', () => {
  const g = saying(THROATS[0], TAKES.hit, 7, 300);
  let r = g.next(), slices = 1;
  while (!r.done) (r = g.next()), slices++;
  assert.ok(slices > 20);
  assert.deepEqual(r.value, said(THROATS[0], TAKES.hit, 7));
});

test('a crowd is not a wall of noise: four voices together are at most 4 dB over one alone', () => {
  assert.equal(among(1), 1);
  for (let n = 2; n <= 7; n++) assert.ok(among(n) < among(n - 1));
  const together = 10 * Math.log10(4 * among(4) ** 2); // voices apart add up by their energy
  assert.ok(together < 4 && together > 0, `${together.toFixed(1)} dB`);
});
