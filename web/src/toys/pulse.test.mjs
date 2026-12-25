// The beat the café claps to, out of what someone drums (toys/pulse.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { Pulse } from './pulse.ts';

/** Plays `at(b)` -> [weight, ...] for beat numbers in steps of `every` beats at `bpm`, each up to `loose` s off (always the same way). */
function play(bpm, every, weigh, { loose = 0, long = 14 } = {}) {
  const p = new Pulse();
  const seen = { from: -1, off: [], on: 0, all: 0 };
  let k = 0;
  let next = 0;
  for (let t = 0; t < long; t += 1 / 60) {
    while (next * every * (60 / bpm) <= t) {
      const w = weigh(next);
      if (w) p.hit(next * every * (60 / bpm) + loose * Math.sin(++k * 7.3), w);
      next++;
    }
    p.step(t);
    seen.all++;
    if (!p.on) continue;
    seen.on++;
    if (seen.from < 0) seen.from = t;
    // Where the next clap falls beside the beat, in beats.
    const b = (p.next(t) * bpm) / 60;
    if (t > seen.from + 1) seen.off.push(b - Math.round(b));
  }
  return { ...seen, bpm: p.rate * 60, p };
}
const worst = (s) => Math.max(...s.off.map(Math.abs));

test('an even beat: they have it within a few seconds, at its speed, on the beat', () => {
  for (const bpm of [84, 100, 120, 138]) {
    const s = play(bpm, 1, () => 1);
    assert.ok(s.from > 1 && s.from < 6, `${bpm}: from ${s.from}`);
    assert.ok(Math.abs(s.bpm - bpm) < 2.5, `${bpm}: ${s.bpm}`);
    assert.ok(worst(s) < 0.1, `${bpm}: ${worst(s)} beats off`);
  }
});

test('a rock rhythm, played by hand: bass and snare in turn, the hat on every half', () => {
  const s = play(104, 0.5, (i) => 0.45 + (i % 4 === 0 ? 1.1 : i % 4 === 2 ? 0.95 : 0), { loose: 0.018 });
  assert.ok(s.from > 0 && s.from < 6, String(s.from));
  assert.ok(Math.abs(s.bpm - 104) < 3, String(s.bpm));
  assert.ok(worst(s) < 0.14, String(worst(s)));
});

test('blows without a beat get no clapping to speak of', () => {
  // Always the same chance.
  let seed = 7;
  const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let on = 0, all = 0;
  for (let go = 0; go < 12; go++) {
    const p = new Pulse();
    let next = 0;
    for (let t = 0; t < 20; t += 1 / 60) {
      if (t >= next) {
        p.hit(t, 0.4 + roll());
        next = t + 0.08 + roll() * 0.7;
      }
      p.step(t);
      all++;
      if (p.on) on++;
    }
  }
  assert.ok(on / all < 0.04, `${((100 * on) / all).toFixed(1)} %`);
});

test('it is over a moment after the last blow, and cleared', () => {
  const { p } = play(120, 1, (i) => (i < 20 ? 1 : 0), { long: 9.5 });
  assert.equal(p.on, true);
  for (let t = 9.5; t < 12; t += 1 / 60) p.step(t);
  assert.equal(p.on, false);
  play(120, 1, () => 1).p.clear();
});
