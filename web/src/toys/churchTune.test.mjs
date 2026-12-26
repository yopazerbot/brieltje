// The organ that turns into disco (toys/churchTune.ts): it fits the hidden party in the church, and can be played.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { BAR_MS, CHURCH_BEATS, DROP_MS } from '../../shared/churchParty.mjs';
import { PARTY_MS } from '../../shared/party.mjs';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { BEATS, DROP, line, ORGAN, service, serviceBars, stretches } = await import('./churchTune.ts');
const all = service();

test('on the same beat as everybody who dances to it, and over just before the party is', () => {
  assert.equal(BEATS, CHURCH_BEATS);
  assert.equal(DROP * 1000, DROP_MS);
  const over = DROP + (serviceBars() * BAR_MS) / 1000;
  const last = all[all.length - 1];
  assert.ok(over < PARTY_MS / 1000 - 2.8 && over > PARTY_MS / 1000 - 5, `the beat ends at ${over}`);
  assert.ok(last.at + last.long < PARTY_MS / 1000 + 0.1, `the last chord ends at ${last.at + last.long}`);
});

test('silence before the organ, the organ alone until the beat, then no silence', () => {
  assert.equal(all[0].at, ORGAN);
  for (const s of all.filter((q) => q.at < DROP - 0.01)) assert.equal(s.voice, 'pipes');
  const held = all.filter((s) => s.at < DROP - 0.01);
  assert.ok(held.every((s) => s.at + s.long < DROP + 0.01), 'its last chord makes way for the beat');
  assert.ok(all.some((s) => s.part === 'bass' && Math.abs(s.at - DROP) < 0.01), 'a drum on the first beat');
  for (let i = 1; i < all.length; i++) assert.ok(all[i].at >= all[i - 1].at && all[i].at - all[i - 1].at < 1.45, `nothing at ${all[i - 1].at}`);
  for (const s of stretches()) assert.ok(Math.abs((s - DROP) * 1000 / BAR_MS - Math.round((s - DROP) * 1000 / BAR_MS)) < 1e-6);
});

test('on the keys there are, no louder than loud, the same on every page', () => {
  for (const s of all) {
    assert.ok(s.hard > 0 && s.hard <= 1);
    if (s.voice) assert.ok(s.n >= 36 && s.n <= 96 && s.long > 0 && s.long < 4, `${s.voice} ${s.n} ${s.long}`);
    assert.ok(s.voice || s.part || s.who === 'claps');
  }
  assert.deepEqual(service(), all);
});

test('never more at once than the sound takes', () => {
  const ends = [];
  let most = 0;
  for (const s of all) {
    for (let i = ends.length - 1; i >= 0; i--) if (ends[i] <= s.at) ends.splice(i, 1);
    ends.push(s.at + (s.voice ? s.long : s.who === 'claps' ? 0.2 : 1));
    most = Math.max(most, ends.length);
  }
  assert.ok(most <= 40, `${most} at once`); // of 44 (toys/bandSound.ts MOST)
});

test('each stretch of a melody is as long as its bars', () => {
  assert.deepEqual(line('A5:0.5 -:1.5 C#4 | Bb3:2'), [{ n: 81, at: 0, long: 0.5 }, { n: 61, at: 2, long: 1 }, { n: 58, at: 3, long: 2 }]);
  assert.throws(() => line('H4'));
});
