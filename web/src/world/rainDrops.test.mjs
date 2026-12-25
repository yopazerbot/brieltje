// The sound of rain made in code (rainDrops.ts): loops without a seam, single drops that stand out of the rush, each surface
// its own tone, and as loud as it should be wherever you stand.
//   node --test src/world/rainDrops.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { LEVEL, make, mix, PARTS } from './rainDrops.ts';

const RATE = 24000, SECONDS = 2;
/** The same drops every run. */
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const run = (work) => {
  let steps = 0;
  for (;;) {
    const s = work.next();
    steps++;
    if (s.done) return { loop: s.value, steps };
  }
};
const rms = (d) => Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);
const peak = (d) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** How sharp it sounds: the size of its steps from sample to sample against its own size. */
const sharp = (d) => rms(d.map((v, i) => v - d[(i || d.length) - 1])) / rms(d);
const loops = Object.fromEntries(PARTS.map((part, i) => [part, run(make(part, RATE, SECONDS, true, random(i + 1)))]));

test('every loop is sound: whole, as loud as the others, never over the top, two different ears', () => {
  for (const part of PARTS) {
    const [l, r] = loops[part].loop;
    assert.equal(l.length, r.length);
    for (const d of [l, r]) {
      assert.ok(d.every(Number.isFinite), `${part}: a number everywhere`);
      assert.ok(peak(d) < 1, `${part}: ${peak(d)}`);
    }
    if (part === 'thunder') continue;
    assert.ok(Math.abs(rms(l) / LEVEL - 1) < 0.2 && Math.abs(rms(r) / LEVEL - 1) < 0.2, `${part}: ${rms(l)} and ${rms(r)}`);
    let same = 0;
    for (let i = 0; i < l.length; i++) same += l[i] * r[i];
    assert.ok(same / l.length / (rms(l) * rms(r)) < 0.75, `${part}: not the same in both ears`);
  }
});

test('no seam: from the last sample to the first is a step like any other', () => {
  for (const part of ['wash', 'hard', 'soft', 'roof']) {
    for (const d of loops[part].loop) {
      const steps = d.map((v, i) => Math.abs(v - d[(i || d.length) - 1])).sort();
      assert.ok(Math.abs(d[0] - d[d.length - 1]) <= steps[Math.floor(steps.length * 0.999)], `${part}: ${Math.abs(d[0] - d[d.length - 1])}`);
      // And as loud there as elsewhere: the wash's ends are laid over each other.
      if (part === 'wash') assert.ok(rms(d.slice(0, RATE * 0.2)) / rms(d) > 0.75, 'no dip at the beginning');
    }
  }
});

test('drops stand out of the rush, and each surface has its own tone', () => {
  const crest = (part) => peak(loops[part].loop[0]) / rms(loops[part].loop[0]);
  for (const part of ['hard', 'soft', 'roof']) assert.ok(crest(part) > crest('wash') * 1.4, `${part}: ${crest(part)} against ${crest('wash')}`);
  const tone = Object.fromEntries(['hard', 'soft', 'roof'].map((part) => [part, sharp(loops[part].loop[0])]));
  assert.ok(tone.hard > tone.soft * 1.3 && tone.soft > tone.roof * 1.3, JSON.stringify(tone));
});

test('made a little at a time, and one channel on a phone', () => {
  for (const part of PARTS) assert.ok(loops[part].steps > 15, `${part}: ${loops[part].steps} steps`);
  const [l, r] = run(make('hard', RATE, 1, false, random(9))).loop;
  assert.equal(l, r);
  assert.ok(Math.abs(rms(l) / LEVEL - 1) < 0.1);
});

test('where you stand: drops on what lies round you, drumming under a roof, dull and soft indoors, only the rush from the air', () => {
  const at = { indoors: false, covered: false, cab: false, hard: 1, high: 1.7 };
  const loud = (e) => { const m = mix({ ...at, ...e }); return Math.hypot(m.wash, m.hard, m.soft, m.roof); };
  const paving = mix(at), lawn = mix({ ...at, hard: 0 });
  assert.ok(paving.hard > 0 && paving.soft === 0 && lawn.soft > 0 && lawn.hard === 0 && paving.roof === 0 && lawn.roof === 0);
  const canopy = mix({ ...at, covered: true }), car = mix({ ...at, cab: true });
  assert.ok(canopy.roof > canopy.wash && car.roof > car.wash && car.roofRate > canopy.roofRate, 'a car roof rings higher');
  assert.ok(loud({ indoors: true }) < loud({}) * 0.5, 'softer indoors');
  const air = mix({ ...at, high: 60 });
  assert.ok(air.hard === 0 && air.soft === 0 && air.wash < paving.wash, 'from the air no drop lands near you');
  // Walking from paving onto grass the whole stays about as loud.
  for (let hard = 0; hard <= 1; hard += 0.1) assert.ok(Math.abs(loud({ hard }) / loud({ hard: 0.5 }) - 1) < 0.2, `${hard}`);
});
