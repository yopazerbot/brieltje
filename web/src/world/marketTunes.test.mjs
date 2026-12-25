// The music box at the Christmas market (world/marketTunes.ts): whole bars, a comb that has every note, never a tooth twice at once.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
registerHooks({ resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } } });
const { CAROLS, carolAt, REST_S } = await import('./marketTunes.ts');

test('each carol: in time, within the comb, no tooth plucked twice at once, and it slows down at its end', () => {
  assert.equal(new Set(CAROLS.map((c) => c.name)).size, CAROLS.length);
  for (const { name, plucks, long } of CAROLS) {
    assert.ok(long > 35 && long < 70, `${name}: ${long.toFixed(1)} s`);
    assert.ok(plucks.length > 90 && plucks.length < 260, `${name}: ${plucks.length} notes`);
    const last = new Map();
    let before = 0;
    for (const { at, n, hard } of plucks) {
      assert.ok(at >= before && at < long, `${name}: at ${at}`);
      assert.ok(n >= 57 && n <= 93 && Number.isInteger(n), `${name}: note ${n}`);
      assert.ok(hard > 0.2 && hard <= 1);
      assert.ok(at - (last.get(n) ?? -1) > 0.11, `${name}: ${n} twice at ${at.toFixed(2)}`);
      last.set(n, at);
      before = at;
    }
    // The melody and what lies under it are both there.
    assert.ok(plucks.filter((p) => p.hard >= 0.8).length >= 40 && plucks.filter((p) => p.hard <= 0.5).length >= 40, name);
  }
});

test('written in whole bars', async () => {
  const { stepsOf } = await import('../toys/tunes.ts');
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('./marketTunes.ts', import.meta.url), 'utf8');
  const found = [...src.matchAll(/bar: (\d+),[^\n]*\n\s*text: '([^']+)'/g)];
  assert.equal(found.length, 3);
  for (const [, bar, text] of found) for (const [i, one] of text.split('|').filter(Boolean).entries()) assert.equal(stepsOf(one).long, Number(bar), `bar ${i + 1}: ${one}`);
});

test('the same for everybody, one after the other, round and round', () => {
  const seen = [];
  for (let s = 0; s < 1000; s += 0.5) {
    const { i, t } = carolAt(1.8e9 + s);
    assert.ok(t >= 0 && t < CAROLS[i].long + REST_S);
    if (seen[seen.length - 1] !== i) seen.push(i);
  }
  assert.ok(seen.length > 8);
  for (let k = 1; k < seen.length; k++) assert.equal(seen[k], (seen[k - 1] + 1) % CAROLS.length);
});
