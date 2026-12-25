// Horror night's numbers (world/horrorPlan.ts): the street lamps round every Zombies place go out one by one, a few every
// wave and all of them by the sixth, the same ones on every page; how thick the fog gets; what is left without a torch.
// Run: node --test src/world/horrorPlan.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ARENAS } from '../../shared/arenas.mjs';
import { fogOf, powerOf, shareOut, SPREAD_S, turns } from './horrorPlan.ts';

/** The street lamps as the page has them: the house's own street first, then the village's. */
const poles = ['house_shell', 'village'].flatMap((f) => {
  const find = (o) => (Array.isArray(o?.poles) ? o.poles : Object.values(o ?? {}).flatMap((v) => (v && typeof v === 'object' && !Array.isArray(v) ? find(v) : [])));
  return find(JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8')));
}).map((p) => ({ x: p.x, y: 6, z: p.z }));

test('the share that is out: none before the first wave, never back in a game that goes on, all by the end of the sixth', () => {
  let last = 0;
  for (let wave = 0; wave <= 12; wave++) {
    for (let s = 0; s <= 90; s += 0.5) {
      const p = shareOut(wave, s);
      assert.ok(p >= last - 1e-12 && p <= 1, `wave ${wave}, ${s} s: ${p}`);
      last = p;
    }
    assert.equal(shareOut(wave, Infinity), last, 'the break after it, and a page that came in late, have what the wave ended with');
  }
  assert.equal(shareOut(0, Infinity), 0);
  assert.ok(shareOut(1, SPREAD_S) > 0.1 && shareOut(1, SPREAD_S) < 0.25, 'the first wave only begins with it');
  assert.ok(shareOut(5, Infinity) < 1);
  assert.equal(shareOut(6, SPREAD_S), 1);
});

test('round every Zombies place some lamps go out in every wave, one by one: at most one in two seconds', () => {
  assert.ok(poles.length > 300);
  for (const a of ARENAS) {
    const [x, z] = a.center ?? a.home;
    const list = turns(poles, x, z, 220);
    assert.ok(list.length >= 10, `${a.id}: ${list.length} lamps`);
    assert.ok(list.every((l) => poles[l.i].x === l.x && poles[l.i].z === l.z));
    const out = (wave, s) => list.filter((l) => l.n < shareOut(wave, s)).length;
    for (let wave = 1; wave <= 6; wave++) {
      assert.ok(out(wave, Infinity) > out(wave - 1, Infinity), `${a.id}, wave ${wave}: a lamp goes out`);
      for (let s = 0; s < SPREAD_S; s += 2) assert.ok(out(wave, s + 2) - out(wave, s) <= 1, `${a.id}, wave ${wave} at ${s} s: one at a time`);
    }
    assert.equal(out(6, Infinity), list.length, `${a.id}: only the torches are left`);
  }
});

test('the same lamps on every page: from where they stand, not from the order the page has them in', () => {
  const [x, z] = [548, -768];
  const first = turns(poles, x, z, 220).map((l) => `${l.x} ${l.z}`);
  assert.deepEqual(turns([...poles].reverse(), x, z, 220).map((l) => `${l.x} ${l.z}`), first);
  // From no side in particular: the first half lies on both sides of the place.
  const half = first.slice(0, first.length / 2).map((s) => s.split(' ').map(Number));
  for (const side of [half.filter((p) => p[0] < x), half.filter((p) => p[0] >= x), half.filter((p) => p[1] < z), half.filter((p) => p[1] >= z)]) assert.ok(side.length >= half.length * 0.15);
});

test('the fog thickens with the waves, under a fog wave of its own; the power goes after the lamps', () => {
  for (let w = 1; w < 12; w++) assert.ok(fogOf(w + 1) >= fogOf(w));
  assert.ok(fogOf(0) > 0.2 && fogOf(30) < 0.7);
  assert.equal(powerOf(0), 1);
  assert.equal(powerOf(1), 0);
  for (let s = 0; s < 1; s += 0.05) assert.ok(powerOf(s + 0.05) <= powerOf(s));
  assert.equal(powerOf(shareOut(2, Infinity)), 1, 'the houses are lit in the first two waves');
});

test('without a torch of your own (a phone) half of the lamps stay on, and the fog thinner', () => {
  for (let w = 0; w < 12; w++) {
    assert.ok(shareOut(w, Infinity, false) <= 0.5);
    assert.ok(fogOf(w, false) <= 0.4);
  }
  assert.ok(powerOf(shareOut(9, Infinity, false)) > 0.8);
});
