// The band's evening at a party in the Sparrenhof's hall (toys/partyTune.ts): it fits the party, and can be played.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { PARTY_MS } from '../../shared/party.mjs';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { barsIn, EIGHTH, medley, starts } = await import('./partyTune.ts');

for (const winter of [true, false]) {
  const all = medley(winter);
  const when = winter ? 'in winter' : 'in summer';

  test(`the evening is over a moment before the party is, ${when}`, () => {
    assert.equal(barsIn(winter), 142);
    const last = all[all.length - 1].at;
    assert.ok(last < PARTY_MS / 1000 - 2 && last > PARTY_MS / 1000 - 5, `the last sound at ${last}`);
    assert.ok(all[0].at < 0.02 && all[0].who === 'drums');
  });

  test(`in turn, on the keys there are, ${when}`, () => {
    for (let i = 1; i < all.length; i++) assert.ok(all[i].at >= all[i - 1].at);
    for (const s of all) {
      assert.ok(s.hard > 0 && s.hard <= 1);
      if (s.voice) assert.ok(s.n >= 36 && s.n <= 96 && s.long > 0 && s.long < 3, `${s.voice} ${s.n} ${s.long}`);
      assert.ok(s.voice || s.part || s.who === 'claps');
    }
  });

  test(`the same on every page, ${when}`, () => assert.deepEqual(medley(winter), all));

  test(`never more at once than the band's sound takes, ${when}`, () => {
    // A blow on the drums rings for a second at most, a key as long as it is held.
    const ends = [];
    let most = 0;
    for (const s of all) {
      for (let i = ends.length - 1; i >= 0; i--) if (ends[i] <= s.at) ends.splice(i, 1);
      ends.push(s.at + (s.voice ? s.long : s.who === 'claps' ? 0.2 : 1));
      most = Math.max(most, ends.length);
    }
    assert.ok(most <= 34, `${most} at once`); // of 44 (toys/bandSound.ts MOST), so that somebody can play along
  });

  test(`the people clap on the second and the fourth beat, ${when}`, () => {
    const claps = all.filter((s) => s.who === 'claps');
    assert.ok(claps.length > 80);
    for (const s of claps) {
      const beat = (s.at / EIGHTH) % 4;
      assert.ok(Math.abs(beat - 2) < 0.1, `a clap ${beat} eighths into the half bar`);
    }
  });

  test(`no silence in it, and every stretch on a bar line, ${when}`, () => {
    for (let i = 1; i < all.length; i++) assert.ok(all[i].at - all[i - 1].at < 0.6, `nothing at ${all[i - 1].at}`);
    for (const s of starts(winter)) assert.ok(Math.abs(s / EIGHTH / 8 - Math.round(s / EIGHTH / 8)) < 1e-6);
  });
}
