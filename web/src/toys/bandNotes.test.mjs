// What is played on the stage, there and back over an uneven line (toys/bandNotes.ts): the rhythm stays as it was played.
import assert from 'node:assert/strict';
import test from 'node:test';
import { playedOf, SOUNDS } from '../../shared/band.mjs';
import { Hears, Sends } from './bandNotes.ts';

/** Plays `times` (s) to someone `lag(k)` s away (message k); what they hear, and when. */
function over(times, lag) {
  const sends = new Sends(), hears = new Hears();
  const post = [], heard = [];
  let k = 0, i = 0, came = 0;
  for (let t = 0; t < times.at(-1) + 2; t += 1 / 60) {
    while (i < times.length && times[i] <= t) sends.add(i++ % 9, 0.8, t);
    const v = sends.take(t);
    if (v) {
      assert.ok(playedOf({ v }, 'drums'), 'the server takes it');
      const at = Math.max(t + lag(k++), post.at(-1)?.at ?? 0); // (in their order: one line)
      post.push({ at, v });
    }
    while (post.length && post[0].at <= t) assert.ok(hears.hear(post.shift().v, 'drums'));
    came += hears.come(t).length;
    for (const n of hears.due(t)) heard.push({ ...n, t });
  }
  assert.equal(heard.length, came, 'nothing waits for ever');
  return heard;
}
const gaps = (a) => a.slice(1).map((v, i) => v - a[i]);

test('over an even line: every sound, in its own time', () => {
  const times = Array.from({ length: 60 }, (_, i) => 0.5 + i * 0.15);
  const heard = over(times, () => 0.05);
  assert.equal(heard.length, 60);
  assert.deepEqual(heard.map((n) => n.which), times.map((_, i) => i % 9));
  // Each step is as it was played, but for the frame it was struck in.
  for (const g of gaps(heard.map((n) => n.at))) assert.ok(Math.abs(g - 0.15) < 0.019, String(g));
});

test('over an uneven one: at most a few steps are off, each time a message comes later than any before', () => {
  const times = Array.from({ length: 200 }, (_, i) => 0.5 + i * 0.125);
  const heard = over(times, (k) => 0.04 + 0.13 * Math.abs(Math.sin(k * 12.9898)));
  assert.equal(heard.length, 200);
  const off = gaps(heard.map((n) => n.at)).filter((g) => Math.abs(g - 0.125) > 0.02).length;
  assert.ok(off <= 6, `${off} of 199`);
});

test('the line hangs for a second: what is long past is left out, the rest goes on in time, soon as near as before', () => {
  const times = Array.from({ length: 120 }, (_, i) => 0.5 + i * 0.1);
  const heard = over(times, (k) => (k === 20 ? 1 : 0.05));
  assert.ok(heard.length > 110 && heard.length < 120, String(heard.length));
  assert.ok(gaps(heard.map((n) => n.at)).filter((g) => Math.abs(g - 0.1) > 0.025).length <= 2);
  // Each is heard in the frame it was due.
  for (const n of heard) assert.ok(n.at <= n.t && n.t - n.at < 1 / 60 + 1e-6, `${n.at} at ${n.t}`);
  assert.ok(heard.at(-1).at < times.at(-1) + 0.36, String(heard.at(-1).at - times.at(-1)));
});

test('a page never sends more than a message may hold, and a made-up one is nothing', () => {
  const s = new Sends();
  for (let i = 0; i < 100; i++) s.add(1, 0.5, 1 + i / 1000);
  const v = s.take(2);
  assert.equal(v.length, 3 * SOUNDS);
  assert.equal(s.take(2.01), null);
  const h = new Hears();
  assert.equal(h.hear([99, 1, 1], 'drums'), false);
  assert.equal(h.hear(undefined, 'keys'), false);
  assert.deepEqual(h.come(1), []);
});
