// The other players' footsteps (net/heardSteps.ts): the ones close by always, the loudest few of a crowd, none from a street away.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HeardSteps, loudAt, STEPS } from './heardSteps.ts';

test('one player: every step up to 40 m, close by with the ears\' own filtering', () => {
  const s = new HeardSteps();
  for (let i = 0; i < 40; i++) assert.equal(s.take(i * 0.35, 5, 1), 'near');
  for (let i = 0; i < 40; i++) assert.equal(s.take(20 + i * 0.35, 30, 0.6), 'far');
  assert.equal(s.take(50, STEPS.far + 0.1, 1), null);
  assert.ok(20 * Math.log10(loudAt(1, STEPS.far)) < -28);
});

test('thirty running about you: not half of their steps, and whoever is close by is never left out', () => {
  const s = new HeardSteps();
  let seed = 9;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const people = Array.from({ length: 29 }, (_, i) => ({ d: i < 2 ? 4 : 10 + rnd() * 28, at: rnd() * 0.33 }));
  let all = 0, played = 0, close = 0, closePlayed = 0;
  for (let t = 0; t < 20; t += 1 / 60) for (const p of people) {
    if (t < p.at) continue;
    p.at += 0.31 + rnd() * 0.04;
    all++;
    const how = s.take(t, p.d, 1);
    if (how) played++;
    if (p.d < 5) close++, how && closePlayed++;
  }
  assert.ok(all / 20 > 80, `${all / 20} a second`);
  assert.ok(played / 20 < 45, `${played / 20} of them played`);
  assert.equal(closePlayed, close);
});

test('a soft step among many louder ones isn\'t played, a loud one among many soft ones is', () => {
  const s = new HeardSteps();
  for (let i = 0; i < STEPS.most; i++) assert.ok(s.take(1 + i / 100, 3, 1));
  assert.equal(s.take(1.1, 20, 0.5), null);
  assert.equal(s.take(1.1, 2, 1), 'near');
  assert.equal(s.take(1.1 + STEPS.over + 0.1, 20, 0.5), 'far', 'and a moment later it is again');
});
