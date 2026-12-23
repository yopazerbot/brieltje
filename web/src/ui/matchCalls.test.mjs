import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchCalls } from './matchCalls.ts';

const at = (left, mine, theirs, more = {}) => ({ kind: 'teams', round: '', playing: true, left, mine, theirs, goal: 25, ...more });

test('the lead: not in the first tags, then when it changes, at most every eight seconds', () => {
  const c = new MatchCalls();
  assert.deepEqual(c.step(at(600_000, 0, 0)), []);
  assert.deepEqual(c.step(at(590_000, 1, 0)), [], 'the first tag is no news');
  assert.deepEqual(c.step(at(580_000, 1, 2)), []);
  assert.deepEqual(c.step(at(570_000, 2, 2)), ['level']);
  assert.deepEqual(c.step(at(569_000, 3, 2)), [], 'too soon after the last');
  assert.deepEqual(c.step(at(560_000, 3, 3)), ['level']);
  assert.deepEqual(c.step(at(550_000, 3, 4)), ['lost']);
  assert.deepEqual(c.step(at(540_000, 3, 5)), [], 'still behind: nothing new');
  assert.deepEqual(c.step(at(530_000, 4, 5)), []);
  assert.deepEqual(c.step(at(520_000, 5, 5)), ['level']);
  assert.deepEqual(c.step(at(510_000, 6, 5)), ['lead']);
});

test('three short of the goal, once for each side; fewer in a short match', () => {
  const c = new MatchCalls();
  c.step(at(400_000, 21, 20));
  assert.deepEqual(c.step(at(390_000, 22, 20)), ['nearly']);
  assert.deepEqual(c.step(at(380_000, 23, 20)), []);
  assert.deepEqual(c.step(at(370_000, 23, 22)), ['nearlyThem']);
  const short = new MatchCalls();
  short.step(at(400_000, 2, 0, { goal: 5 }));
  assert.deepEqual(short.step(at(390_000, 3, 0, { goal: 5 })), []);
  assert.deepEqual(short.step(at(380_000, 4, 0, { goal: 5 })), ['nearly']);
});

test('the last minute once, the last ten seconds one tick each', () => {
  const c = new MatchCalls();
  c.step(at(61_000, 5, 5));
  const heard = [];
  for (let left = 60_950; left > -500; left -= 50) heard.push(...c.step(at(left, 5, 5)));
  assert.equal(heard.filter((x) => x === 'minute').length, 1);
  assert.equal(heard.filter((x) => x === 'tick').length, 10);
  assert.equal(heard.length, 11);
});

test('joined late, a new round, no game: what already happened is not called', () => {
  const c = new MatchCalls();
  assert.deepEqual(c.step(at(30_000, 23, 24)), []);
  assert.deepEqual(c.step(at(29_000, 23, 24)), []);
  const f = new MatchCalls();
  f.step(at(300_000, 0, 0, { kind: 'flag', goal: null, round: '1' }));
  assert.deepEqual(f.step(at(200_000, 1, 0, { kind: 'flag', goal: null, round: '1' })), [], 'a capture has its own line');
  assert.deepEqual(f.step(at(59_900, 1, 0, { kind: 'flag', goal: null, round: '1' })), ['minute']);
  f.step(at(300_000, 1, 0, { kind: 'flag', goal: null, round: '2' }));
  assert.deepEqual(f.step(at(59_900, 1, 0, { kind: 'flag', goal: null, round: '2' })), ['minute'], 'once a round');
  assert.deepEqual(f.step(null), []);
});
