// The party's light in the Sparrenhof's hall (toys/partyShade.ts): nothing in it flashes, however often the switch is pulled.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { PULL_MS } from '../../shared/party.mjs';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { inRow, PartyShade, ROUND, ROWS } = await import('./partyShade.ts');
const bright = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const DT = 1 / 60;

test("a mirror's spot comes past any place less than once a second", () => {
  const most = Math.max(...Array.from({ length: ROWS }, (_, i) => inRow(i)));
  assert.ok(most / ROUND < 1, `${most} mirrors in ${ROUND} s`);
});

test('the colours change slowly, each as bright as the next, none a deep red', () => {
  const s = new PartyShade();
  let was = null;
  for (let t = 0; t < 60; t += DT) {
    s.step(t, DT);
    s.inks.forEach((c, i) => {
      assert.ok(Math.abs(bright(c) - 0.5) < 0.001);
      assert.ok(c.r / (c.r + c.g + c.b) < 0.8, 'red'); // WCAG 2.2 calls it a saturated red from there
      if (was) assert.ok(Math.abs(c.r - was[i].r) + Math.abs(c.g - was[i].g) + Math.abs(c.b - was[i].b) < 3 * DT, `a jump at ${t.toFixed(2)}`);
    });
    was = s.inks.map((c) => c.clone());
  }
});

test('pulled as often as the server lets it, the hall still comes and goes in seconds', () => {
  const s = new PartyShade();
  let was = 0, up = 0, turns = 0;
  for (let t = 0; t < 60; t += DT) {
    const on = Math.floor(t / (PULL_MS / 1000)) % 2 === 0;
    s.step(on ? t % (PULL_MS / 1000) : null, DT);
    assert.ok(Math.abs(s.k - was) < DT * 0.8, `${s.k - was} in a frame`);
    const way = Math.sign(s.k - was);
    if (way && way !== up) {
      turns++;
      up = way;
    }
    was = s.k;
  }
  assert.ok(turns / 60 <= 0.4, `${turns} turns in a minute`); // one light and one dark in six seconds
});

test('it goes out as it was, still turning', () => {
  const s = new PartyShade();
  for (let t = 0; t < 10; t += DT) s.step(t, DT);
  const turn = s.turn;
  s.step(null, DT);
  assert.ok(s.turn > turn && s.turn - turn < 0.01);
  for (let i = 0; i < 300; i++) s.step(null, DT);
  assert.equal(s.k, 0);
});
