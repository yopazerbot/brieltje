import test from 'node:test';
import assert from 'node:assert/strict';
import { linkMode } from './linkMode.ts';

test('never joined: alone', () => {
  assert.equal(linkMode(false, false), 'alone');
});

test('joined and connected: live', () => {
  assert.equal(linkMode(true, true), 'live');
});

test('joined, connection lost while reconnecting: down, never alone', () => {
  assert.equal(linkMode(true, false), 'down');
});

test('an open socket is live even before the page counts as joined', () => {
  assert.equal(linkMode(false, true), 'live');
});
