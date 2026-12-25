import test from 'node:test';
import assert from 'node:assert/strict';
import { CONGESTED_BYTES, Outbox, sendKind } from './outbox.ts';

const SLOW = CONGESTED_BYTES + 1;

test('the kinds: the state is the newest only, shot and hit reports may drop, the rest is kept', () => {
  assert.equal(sendKind('state'), 'latest');
  for (const t of ['shot', 'hit', 'vhit', 'zhit', 'zpop', 'sphit', 'clownhit']) assert.equal(sendKind(t), 'lossy', t);
  for (const t of ['chat', 'pong', 'mode', 'team', 'teamstart', 'door', 'glass', 'car', 'horse', 'bike', 'heli', 'nade', 'rocket', 'gl', 'boom', 'spawn', 'revive', 'pickup', 'furn', 'something-new', undefined, 3]) {
    assert.equal(sendKind(t), 'keep', String(t));
  }
});

test('a quick connection sends everything at once', () => {
  const box = new Outbox();
  assert.deepEqual(box.offer('state', 's1', 0), ['s1']);
  assert.deepEqual(box.offer('shot', 'b1', CONGESTED_BYTES), ['b1']);
  assert.deepEqual(box.offer('chat', 'c1', 100), ['c1']);
  assert.equal(box.held, null);
  assert.equal(box.dropped, 0);
});

test('slow: states are held, only the newest goes out once drained', () => {
  const box = new Outbox();
  assert.deepEqual(box.offer('state', 's1', SLOW), []);
  assert.deepEqual(box.offer('state', 's2', SLOW), []);
  assert.deepEqual(box.offer('state', 's3', SLOW), []);
  assert.equal(box.drain(SLOW), null);
  assert.equal(box.drain(0), 's3');
  assert.equal(box.drain(0), null);
  assert.equal(box.dropped, 2);
});

test('slow: shot and hit reports are dropped, the others kept', () => {
  const box = new Outbox();
  assert.deepEqual(box.offer('shot', 'b', SLOW), []);
  assert.deepEqual(box.offer('hit', 'h', SLOW), []);
  assert.deepEqual(box.offer('chat', 'c', SLOW), ['c']);
  assert.deepEqual(box.offer('mode', 'm', 1e6), ['m']);
  assert.equal(box.dropped, 2);
});

test('a kept message takes a held state along before it, in order', () => {
  const box = new Outbox();
  box.offer('state', 's-in-car', SLOW);
  assert.deepEqual(box.offer('car', 'out', SLOW), ['s-in-car', 'out']);
  assert.equal(box.held, null);
});

test('a quick state after a held one replaces it', () => {
  const box = new Outbox();
  box.offer('state', 'old', SLOW);
  assert.deepEqual(box.offer('state', 'new', 0), ['new']);
  assert.equal(box.drain(0), null);
});

test('a new connection sends nothing of the old one', () => {
  const box = new Outbox();
  box.offer('state', 'old', SLOW);
  box.clear();
  assert.equal(box.drain(0), null);
});
