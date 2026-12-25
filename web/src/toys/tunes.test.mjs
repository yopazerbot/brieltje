// The tunes on the Sparrenhof's keyboard (toys/tunes.ts): whole bars, on the ten keys of the number row, and playing along.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHORDS, Follow, read, ROW, TUNES } from './tunes.ts';

test('a tune as it is written', () => {
  const t = read('jakob', 8, '"C"C2D"G"Ez2c4|');
  assert.deepEqual(t.steps, [{ n: 60, at: 0, long: 2, chord: 'C' }, { n: 62, at: 2, long: 1 }, { n: 64, at: 3, long: 1, chord: 'G' }, { n: 72, at: 6, long: 4 }]);
  assert.equal(t.long, 10);
});

test('every tune: whole bars, only keys that the number row has, chords the left hand knows', () => {
  assert.equal(new Set(TUNES.map((t) => t.id)).size, TUNES.length);
  for (const t of TUNES) {
    assert.equal(t.long % t.bar, 0, `${t.id}: whole bars`);
    assert.ok(t.steps.length >= 24 && t.steps.length <= 70, `${t.id}: ${t.steps.length} notes`);
    for (const s of t.steps) {
      assert.ok(ROW.includes(s.n), `${t.id}: key ${s.n}`);
      if (s.chord) assert.ok(CHORDS[s.chord], `${t.id}: chord ${s.chord}`);
      // No note goes over the end of its bar.
      assert.ok((s.at % t.bar) + s.long <= t.bar, `${t.id}: at ${s.at}`);
    }
    const chords = t.steps.filter((s) => s.chord).length;
    assert.ok(chords >= t.long / t.bar - 4, `${t.id}: the left hand comes in ${chords} times`);
  }
  // Under the hand of the melody, and never on the same key.
  for (const keys of Object.values(CHORDS)) assert.ok(Math.max(...keys) < ROW[0] - 2 && Math.min(...keys) >= 36);
});

test('playing along: it waits for the right key, and stands aside for whoever plays something else', () => {
  const f = new Follow(false);
  assert.equal(f.next, f.tune.steps[0].n);
  assert.equal(f.played(61), null);
  assert.equal(f.at, 0);
  assert.equal(f.played(f.next).at, 0);
  assert.equal(f.at, 1);
  for (let i = 0; i < 7; i++) f.played(36);
  assert.equal(f.next, null, 'the light goes away');
  assert.equal(f.played(f.tune.steps[1].n), null);
  f.step(5.1);
  assert.equal(f.next, f.tune.steps[0].n, 'and comes back, from the start');
  // All the way to the end.
  let n = 0;
  while (f.left) {
    assert.ok(f.played(f.next));
    n++;
  }
  assert.equal(n, f.tune.steps.length);
  assert.equal(f.next, null);
});

test('one after the other; the Christmas one only in its season, and then first', () => {
  const f = new Follow(false);
  const seen = [];
  for (let i = 0; i < 5; i++) {
    seen.push(f.tune.id);
    f.begin(true);
  }
  assert.equal(new Set(seen).size, 5);
  assert.ok(!seen.includes('bells'));
  assert.equal(f.tune.id, seen[0]);
  const w = new Follow(true);
  assert.equal(w.tune.id, 'bells');
  assert.equal(w.list.length, TUNES.length);
});
