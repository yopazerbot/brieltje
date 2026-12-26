// Which wave of a Zombies game a crew has (shared/crews.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLOTHES, CREWS, CREW_FROM, crewsOf, MIX_FROM } from './crews.mjs';
import { waveKind } from './zombies.mjs';

const seeds = Array.from({ length: 4000 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0);
const run = (seed, upTo = 60) => Array.from({ length: upTo }, (_, i) => crewsOf(seed, i + 1));

test('the first three waves are the usual zombies, a rush too, and there are always usual ones between two crews', () => {
  for (const seed of seeds) {
    const all = run(seed);
    all.forEach((who, i) => {
      const wave = i + 1;
      if (wave < CREW_FROM || waveKind(wave) === 'rush') assert.deepEqual(who, [], `seed ${seed}, wave ${wave}`);
      if (who.length && i) assert.deepEqual(all[i - 1], [], `seed ${seed}: crews in waves ${wave - 1} and ${wave}`);
      assert.ok(who.every((c) => CREWS.includes(c)) && new Set(who).size === who.length && who.length <= 2);
      if (who.length === 2) assert.ok(wave >= MIX_FROM, `seed ${seed}: both crews already in wave ${wave}`);
    });
  }
});

test('never the same crew twice in a row, and who gets to wave 6 has met one, to wave 11 both, to wave 26 a mixed wave', () => {
  for (const seed of seeds) {
    const all = run(seed), came = all.filter((w) => w.length).map((w) => [...w].sort().join('+'));
    came.forEach((c, i) => assert.ok(!i || c !== came[i - 1], `seed ${seed}: ${came.join(' ')}`));
    assert.ok(all.slice(0, 6).some((w) => w.length), `seed ${seed}: none by wave 6`);
    assert.equal(new Set(all.slice(0, 11).flat()).size, 2, `seed ${seed}: not both by wave 11`);
    assert.ok(all.slice(0, 26).some((w) => w.length === 2), `seed ${seed}: no mixed wave by 26`);
  }
});

test('games differ: each crew comes first about as often, and in each wave from 4 to 6', () => {
  const first = seeds.map((s) => run(s, 6).findIndex((w) => w.length) + 1), who = seeds.map((s) => run(s, 6).flat()[0]);
  for (const c of CREWS) assert.ok(who.filter((w) => w === c).length > seeds.length * 0.4, c);
  for (const w of [4, 5]) assert.ok(first.filter((f) => f === w).length > seeds.length * 0.2, `first in wave ${w}`);
});

test('the same seed gives the same crews, also a bad one; a wave that is no wave has none', () => {
  for (const seed of [0, 1, 4294967295]) assert.deepEqual(run(seed), run(seed));
  for (const seed of [NaN, undefined, null, 'x', -1, 1e300]) assert.deepEqual(run(seed, 20), run(seed >>> 0, 20));
  for (const wave of [0, -1, 1.5, NaN, Infinity, '5', null, undefined, {}]) for (const c of CLOTHES) assert.deepEqual(crewsOf(7, wave, c), [], `${wave} ${c}`);
});

test('the host\'s choice: always the usual ones, or one crew in every wave but a rush; anything unknown is by wave', () => {
  for (let wave = 1; wave < 40; wave++) {
    assert.deepEqual(crewsOf(7, wave, 'usual'), []);
    for (const c of CREWS) assert.deepEqual(crewsOf(7, wave, c), waveKind(wave) === 'rush' ? [] : [c]);
    for (const odd of ['waves', undefined, '__proto__', 'constructor', 1, true]) assert.deepEqual(crewsOf(7, wave, odd ?? undefined), crewsOf(7, wave));
  }
});
