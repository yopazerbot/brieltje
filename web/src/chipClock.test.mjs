// The graphics chip's clock (src/chipClock.ts) on a chip made of numbers: its times come in later, and in order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChipClock } from './chipClock.ts';

function chip({ there = true } = {}) {
  const log = [];
  const gl = {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2, disjoint: false, made: 0, open: null,
    getExtension: (name) => (there && name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 } : null),
    createQuery: () => ({ id: ++gl.made, ns: null }),
    beginQuery: (target, q) => { assert.equal(target, 10); assert.equal(gl.open, null, 'one at a time'); gl.open = q; q.ns = null; },
    endQuery: (target) => { assert.equal(target, 10); log.push(gl.open); gl.open = null; },
    getParameter: (what) => { assert.equal(what, 11); const was = gl.disjoint; gl.disjoint = false; return was; },
    getQueryParameter: (q, what) => (what === 1 ? q.ns !== null : q.ns),
  };
  return { gl, log, clock: new ChipClock(gl) };
}
const pictures = (clock, n) => { let drawn = 0; for (let i = 0; i < n; i++) clock.time(() => drawn++); return drawn; };

test('one picture in four is timed, every one is drawn, and the time comes once the chip is done', () => {
  const { gl, log, clock } = chip();
  assert.equal(pictures(clock, 9), 9);
  assert.equal(log.length, 2);
  assert.equal(clock.read(), null, 'not done yet');
  log[0].ns = 7.5e6;
  assert.equal(clock.read(), 7.5);
  assert.equal(clock.read(), null, 'told once');
  log[1].ns = 8e6;
  pictures(clock, 4);
  assert.equal(clock.read(), 8);
  assert.ok(gl.made <= 3, 'the queries are used again');
});

test('a chip far behind is not asked for more', () => {
  const { log, clock } = chip();
  pictures(clock, 100);
  assert.equal(log.length, 4);
});

test('what was drawn another way, or while the clock was stopped, does not count', () => {
  const { gl, log, clock } = chip();
  pictures(clock, 4);
  clock.forget();
  pictures(clock, 4);
  log[0].ns = 30e6;
  assert.equal(clock.read(), null);
  log[1].ns = 9e6;
  assert.equal(clock.read(), 9);
  pictures(clock, 4);
  log[2].ns = 5e6;
  gl.disjoint = true;
  assert.equal(clock.read(), null);
});

test('without the clock every picture is drawn and nothing is told; a clock that always says nothing the same', () => {
  const { log, clock } = chip({ there: false });
  assert.equal(pictures(clock, 12), 12);
  assert.equal(log.length, 0);
  assert.equal(clock.read(), null);
  const still = chip();
  pictures(still.clock, 4);
  still.log[0].ns = 0;
  assert.equal(still.clock.read(), null);
});

test('a drawing that fails closes its query', () => {
  const { gl, clock } = chip();
  pictures(clock, 3);
  assert.throws(() => clock.time(() => { throw new Error('no'); }), /no/);
  assert.equal(gl.open, null);
  assert.equal(pictures(clock, 8), 8);
});
