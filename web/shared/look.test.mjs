// A look's code (shared/look.mjs): only the lists' own choices are read; anything else is no look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST, OUTFITS, SUITS, lookCode, parseLook } from './look.mjs';

test('a code and back', () => {
  const l = { body: 0, skin: 5, outfit: 0, suit: SUITS.length - 1, hair: 0 };
  assert.deepEqual(parseLook(lookCode(l)), l);
  assert.deepEqual(parseLook(lookCode(FIRST)), FIRST);
  assert.deepEqual(parseLook('c2o0s1b0'), { body: 0, skin: 1, outfit: 0, suit: 2, hair: 0 }, 'in any order');
  assert.deepEqual(parseLook('b1s3o0c0'), { body: 1, skin: 3, outfit: 0, suit: 0, hair: 0 }, 'the woman');
  assert.deepEqual(parseLook('b1s3o0c0h4'), { body: 1, skin: 3, outfit: 0, suit: 0, hair: 4 }, 'her hair');
  assert.equal(lookCode({ body: 1, skin: 3, outfit: 0, suit: 0, hair: 4 }), 'b1s3o0c0h4');
  assert.equal(lookCode({ body: 1, skin: 3, outfit: 0, suit: 0, hair: 0 }), 'b1s3o0c0', 'the first hair: the code of before');
  assert.equal(parseLook('b1s3o0c0h6'), null, 'no seventh hair');
  assert.equal(parseLook('b2s3o0c0'), null, 'no third body');
});

test('anything else is no look', () => {
  for (const bad of [null, 3, {}, '', 'b0s3o0', 'b0s3o0c99', 'b9s3o0c0', 'b0s3o0c0x1', 'b0b0s3o0c0', 'b0s03o0c0', 'b0s3o0c0 ', 'B0s3o0c0', 'b0s-1o0c0', 'b0s3o0c0'.repeat(4), '<script>']) {
    assert.equal(parseLook(bad), null, String(bad));
  }
});

test('the first outfit goes by the game, and every kept look still reads', () => {
  assert.deepEqual(OUTFITS, ['auto', 'everyday', 'combat']); // a code holds the place in the list: only add at the end
  assert.equal(parseLook('b0s3o0c2')?.outfit, 0);
  assert.equal(parseLook('b0s3o2c2')?.outfit, 2);
  assert.equal(parseLook('b0s3o3c2'), null, 'one that is not there');
});
