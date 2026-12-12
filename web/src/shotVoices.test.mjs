import test from 'node:test';
import assert from 'node:assert/strict';
import { loudness, MAX_VOICES, reachOf, Voices } from './shotVoices.ts';

test('reach: 120 m for the small guns, further for the loud ones', () => {
  assert.equal(reachOf(4), 120);
  assert.equal(reachOf(8), 200);
  assert.equal(reachOf(14), 200);
});

test('loudness follows the inverse distance model, full up to the reference distance', () => {
  assert.equal(loudness(1, 4), 1);
  assert.equal(loudness(4, 4), 1);
  assert.ok(loudness(20, 4) < loudness(10, 4));
  assert.equal(loudness(500, 4), loudness(120, 4)); // held at the panner's 120 m
  assert.equal(loudness(10, 4, 0.5), loudness(10, 4) / 2);
});

test('at most MAX_VOICES at once; a louder shot takes the quietest one\'s place', () => {
  const voices = new Voices();
  const stopped = [];
  for (let i = 0; i < MAX_VOICES; i++) {
    assert.ok(voices.admit(0.5, 0));
    voices.add({ loud: i === 3 ? 0.1 : 0.5, end: 2, stop: () => stopped.push(i) });
  }
  assert.equal(voices.size, MAX_VOICES);
  assert.equal(voices.admit(0.05, 0.1), false); // quieter than all: not played
  assert.deepEqual(stopped, []);
  assert.equal(voices.admit(0.3, 0.1), true); // louder than the quietest (3): it goes
  assert.deepEqual(stopped, [3]);
  assert.equal(voices.size, MAX_VOICES - 1);
});

test('of equal ones, the oldest goes', () => {
  const voices = new Voices(2);
  const stopped = [];
  voices.add({ loud: 0.2, end: 3, stop: () => stopped.push('newer') });
  voices.add({ loud: 0.2, end: 2, stop: () => stopped.push('older') });
  assert.ok(voices.admit(0.2, 0));
  assert.deepEqual(stopped, ['older']);
});

test('ended voices make room', () => {
  const voices = new Voices(2);
  voices.add({ loud: 1, end: 1, stop: () => assert.fail('ended already') });
  voices.add({ loud: 1, end: 1, stop: () => assert.fail('ended already') });
  assert.ok(voices.admit(0.01, 1.5));
  assert.equal(voices.size, 0);
});
