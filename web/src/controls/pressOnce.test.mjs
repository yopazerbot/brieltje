// Press once instead of holding (src/controls/pressOnce.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Switch } from './pressOnce.ts';

const run = (once, frames) => { const s = new Switch(); return frames.map(([held, stop]) => (s.now(held, once, !!stop) ? 1 : 0)).join(''); };

test('off: as long as you hold it', () => assert.equal(run(false, [[0], [1], [1], [0], [1, 1]].map(([h, s]) => [!!h, s])), '01101'));
test('on: a press switches it on, the next one off', () => assert.equal(run(true, [[true], [true], [false], [false], [true], [false]]), '111100'));
test('standing still or another weapon ends it, and holding on does not start it again', () => assert.equal(run(true, [[true], [false], [false, true], [false], [true, true], [true], [false], [true]]), '11000001'));
