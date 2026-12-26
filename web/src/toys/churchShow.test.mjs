// The running order of the hidden party in the church (toys/churchShow.ts), and what its light may do: never a flash
// (WCAG 2.3.1: no more than three a second), only slow fades for whoever chose less movement, and all as it was afterwards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { DROP_MS } from '../../shared/churchParty.mjs';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { nothing, OVER, showAt } = await import('./churchShow.ts');
const { CHURCH_FIRST, CHURCH_LAMPS, CHURCH_PARTY, CHURCH_PLACES, CHURCH_PLACES_LOW } = await import('./churchShade.ts');
const FPS = 60;

/** How light the church is, by the ordinary lamps along it and the party's own (0 to 1). */
const light = (s) => {
  let own = 0;
  for (let u = -17; u <= 13; u += 1) own += (u < s.edge ? s.doors : s.altar) / 31;
  return [own, s.party * 0.5 + s.spots * 0.2 + s.pin * 0.1 + s.priest * 0.05 + s.panes * 0.15];
};

/** The whole of a party that is stopped after `for_` s, a frame at a time. */
function run(for_, calm) {
  const out = [];
  for (let i = 0; i <= for_ * FPS; i++) out.push({ ...showAt(i / FPS, null, calm, nothing()) });
  for (let i = 0; i <= (OVER + 1) * FPS; i++) out.push({ ...showAt(for_, i / FPS, calm, nothing()) });
  return out;
}

for (const calm of [false, true]) {
  test(`no flash: it gets darker once, lighter once, and back${calm ? '; and slowly, with less movement' : ''}`, () => {
    for (const for_ of [0.4, 1.5, 3, 5, 6.2, 20, 270]) {
      const all = run(for_, calm).map(light);
      for (const k of [0, 1]) {
        // How often it turns round by a tenth of the whole or more: a flash is two of those.
        let turns = 0, way = 0, from = all[0][k];
        for (const l of all) {
          const d = l[k] - from;
          if (way >= 0 ? d > 0 : d < 0) from = l[k];
          else if (Math.abs(d) >= 0.1) (turns++), (way = Math.sign(d)), (from = l[k]);
          if (!way && Math.abs(d) >= 0.1) (way = Math.sign(d)), (from = l[k]);
        }
        assert.ok(turns <= 2, `${turns} turns of light ${k} in a party of ${for_} s`);
      }
      if (calm) for (let i = 1; i < all.length; i++) assert.ok(Math.abs(all[i][0] - all[i - 1][0]) < 0.03 && Math.abs(all[i][1] - all[i - 1][1]) < 0.05, `no jump in a party of ${for_} s`);
    }
  });
}

test('a clunk, dark, a second of silence, the organ, the ball, the beat', () => {
  const at = (t) => showAt(t, null, false, nothing());
  assert.ok(light(at(0))[0] > 0.98);
  assert.ok(light(at(1.1))[0] < 0.05, 'out within a second');
  for (const t of [1.2, 1.6, 2.1]) assert.equal(light(at(t))[1], 0, `nothing but candles at ${t}`);
  assert.equal(at(2.9).ball, 0);
  assert.ok(at(5.95).ball > 0.99 && at(5.6).party < 0.05);
  assert.ok(at(DROP_MS / 1000 + 0.5).party > 0.95 && at(DROP_MS / 1000 + 0.5).spots > 0.95);
  assert.ok(at(1.3).people < 0.01 && !at(1.5).decks, 'they come in the dark');
  assert.ok(light(at(1.35))[0] < 0.05);
});

test('back: held, dark, everybody gone before the lamps come up, and then nothing is left', () => {
  const at = (o) => showAt(60, o, false, nothing());
  assert.ok(at(0.2).party > 0.99, 'the record is held first');
  assert.ok(at(0.9).party < 0.02 && light(at(0.9))[0] < 0.05);
  assert.ok(at(1.15).people < 0.01 && light(at(1.15))[0] < 0.05, 'they go in the dark');
  assert.ok(!at(1.4).decks && light(at(1.6))[0] < 0.05, 'and so do the decks');
  assert.ok(light(at(3.2))[0] > 0.98);
  assert.deepEqual(at(OVER), nothing());
  assert.ok(at(OVER - 0.05).ball < 0.01, 'the ball is up');
});

test("the church's shaders have the places the party goes into, each once", () => {
  const look = readFileSync(new URL('../world/cafeRoomsLook.ts', import.meta.url), 'utf8') + readFileSync(new URL('../world/churchLook.ts', import.meta.url), 'utf8');
  for (const [there, ours] of [...CHURCH_PLACES, ...CHURCH_PLACES_LOW]) {
    if (!there.startsWith('#include')) assert.equal(look.split(there).length, 2, there); // (three's own text is left where it is)
    assert.notEqual(there, ours);
  }
  assert.doesNotMatch(CHURCH_FIRST + CHURCH_LAMPS + CHURCH_PARTY, /\b(PI|saturate|diffuse|emissive)\b\s*=/, "a name of three's own would not compile");
});
