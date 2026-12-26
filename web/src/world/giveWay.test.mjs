// The villagers at the church's party keep clear of the players (world/giveWay.ts), wherever those stand or are put.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { CHURCH_GUESTS, floorAt } from '../../shared/churchParty.mjs';

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { givesWay, inAisle, inTheWay } = await import('./giveWay.ts');
const DANCERS = CHURCH_GUESTS.filter((g) => !inAisle(g.u, g.n));
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('0.9 m from a player who stands anywhere near, and not far from where they danced', () => {
  for (const g of DANCERS)
    for (let du = -1.2; du <= 1.2; du += 0.1)
      for (let dn = -1.2; dn <= 1.2; dn += 0.1) {
        const p = [g.u + du, g.n + dn], q = givesWay(g.u, g.n, [p], [0, 0]);
        const said = `guest ${g.id} with a player at ${p.map((v) => v.toFixed(2))}: ${q.map((v) => v.toFixed(2))}`;
        assert.ok(apart(q, p) >= 0.9, said);
        assert.ok(apart(q, [g.u, g.n]) < 1.6, said);
        assert.equal(floorAt(q[0]), floorAt(g.u), said + ': over the steps');
      }
});

test('two of them, and one and who looks over their shoulder', () => {
  let close = 0, all = 0;
  for (const g of DANCERS)
    for (let a = 0; a < 6.28; a += 0.3)
      for (const r of [0.2, 0.6, 1]) {
        const p = [g.u + r * Math.cos(a), g.n + r * Math.sin(a)];
        for (const o of [[p[0] - 1.8, p[1] + 0.4], [p[0] + 0.7, p[1] - 0.7]]) {
          const q = givesWay(g.u, g.n, [p, o], [0, 0]);
          all++;
          if (Math.min(apart(q, p), apart(q, o)) < 0.9) close++;
        }
      }
  assert.ok(close / all < 0.02, `${close} of ${all}`);
});

test('nobody near: they stay where they are', () => {
  for (const g of CHURCH_GUESTS) assert.deepEqual(givesWay(g.u, g.n, [[g.u + 2, g.n], [g.u, g.n - 1.1]], [0, 0]), [g.u, g.n]);
});

test('in the aisle: gone while somebody passes, or while they would stand between you and the eye behind you', () => {
  const aisle = CHURCH_GUESTS.filter((g) => inAisle(g.u, g.n));
  assert.equal(aisle.length, 2);
  for (const { u, n } of aisle) {
    for (let a = 0; a < 6.28; a += 0.2) assert.ok(inTheWay(u, n, [[u + 0.9 * Math.cos(a), n + 0.9 * Math.sin(a)]]));
    assert.ok(!inTheWay(u, n, [[u + 1.2, n]]));
    assert.ok(inTheWay(u, n, [[u + 1.5, n]], [u + 1.5, n], [u - 1.5, n + 0.3]), 'between');
    assert.ok(!inTheWay(u, n, [[u - 1.5, n]], [u - 1.5, n], [u - 4.5, n]), 'ahead of you');
    assert.ok(!inTheWay(u, n, [[u + 20, n]], [u + 20, n], [u - 9, n]), 'an eye that flies about');
  }
});
