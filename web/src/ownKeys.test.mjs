// Your own keys (src/ownKeys.ts): two keys swap, so no action loses its key and no two share one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVABLE, allowed, keyOf, read, swap } from './ownKeys.ts';

const does = (s, k) => s.get(k) ?? k;

test('a key put on another action swaps with it', () => {
  const s = swap(new Map(), 'Space', 'KeyF');
  assert.equal(does(s, 'KeyF'), 'Space');
  assert.equal(does(s, 'Space'), 'KeyF');
  assert.equal(keyOf(s, 'Space'), 'KeyF');
  assert.equal(keyOf(s, 'KeyE'), 'KeyE');
});

test('putting it back leaves nothing', () => {
  assert.equal(swap(swap(new Map(), 'Space', 'KeyF'), 'Space', 'Space').size, 0);
  assert.equal(swap(new Map(), 'KeyE', 'KeyE').size, 0);
});

test('whatever you choose, every action has one key of its own', () => {
  const codes = [...MOVABLE.map(([c]) => c), 'KeyF', 'KeyX', 'ArrowUp', 'ArrowDown', 'Slash'];
  let s = new Map(), seed = 7;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 400; i++) {
    const [code] = MOVABLE[next(MOVABLE.length)], key = codes[next(codes.length)];
    s = swap(s, code, key);
    assert.equal(keyOf(s, code), key);
    assert.equal(new Set(codes.map((k) => does(s, k))).size, codes.length);
    assert.deepEqual(read(JSON.stringify(Object.fromEntries(s))), s);
  }
});

test('the keys that must stay are refused', () => {
  for (const c of ['Escape', 'Enter', 'Tab', 'Digit1', 'Numpad4', 'F1', 'F5', 'ControlLeft', 'AltLeft', 'MetaLeft', '']) assert.equal(allowed(c), false, c);
  assert.equal(allowed('KeyM', 'm'), false); // QWERTY
  assert.equal(allowed('Semicolon', 'm'), false); // AZERTY: its M
  assert.equal(allowed('KeyM', ','), true);
  for (const [c] of MOVABLE) assert.equal(allowed(c), true, c);
});

test('what is stored is only taken when it is whole', () => {
  for (const bad of [null, '', 'x', '[]', '{"KeyF":"Space"}', '{"KeyF":"Escape","Escape":"KeyF"}', '{"KeyF":1}', '{"KeyF":"KeyF"}', '{"KeyF":"Space","Space":"KeyG","KeyG":"Space"}']) assert.equal(read(bad).size, 0, String(bad));
  assert.equal(read('{"KeyF":"Space","Space":"KeyF"}').size, 2);
});
