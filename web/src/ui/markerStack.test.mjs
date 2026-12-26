// The name markers of teammates (ui/markerStack.ts): how many show, and never one on top of another or on the health bar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stack } from './markerStack.ts';

const LINE = 24;
const FLOOR = 588; // a view 720 px high
/** 28 people who just came down together: all within a few metres before you, in the middle of the view. */
const crowd = (n, keep = false) => Array.from({ length: n }, (_, i) => ({ id: i, x: 560 + ((i * 37) % 160), y: 380 + ((i * 13) % 60), w: 110, d: 3 + i * 0.3, keep }));
const covers = (l) => l.some((a, i) => l.some((b, j) => j > i && Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < LINE));

test('of 28 people together the seven nearest get a name, none on another and none on the health bar', () => {
  const shown = stack(crowd(28), 7, LINE, FLOOR);
  assert.deepEqual(shown.map((m) => m.id), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(covers(shown), false);
  assert.ok(shown.every((m) => m.y <= FLOOR));
});

test('someone lying down always shows, however many stand nearer', () => {
  const down = { id: 'down', x: 600, y: 400, w: 150, d: 40, keep: true };
  const shown = stack([...crowd(28), down], 7, LINE, FLOOR);
  assert.equal(shown.length, 8);
  assert.ok(shown.some((m) => m.id === 'down'));
});

test('one that would step down onto the health bar is left out, and leaves its place to the next', () => {
  const low = Array.from({ length: 4 }, (_, i) => ({ id: i, x: 640, y: 570, w: 110, d: 3 + i, keep: false }));
  const aside = { id: 'aside', x: 200, y: 300, w: 110, d: 20, keep: false };
  assert.deepEqual(stack([...low, aside], 2, LINE, FLOOR).map((m) => m.id), [0, 'aside']);
});
