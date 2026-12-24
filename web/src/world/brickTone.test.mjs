import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { toneBrick } from './brickTone.ts';

const hsl = (c) => c.getHSL({}, THREE.SRGBColorSpace);
const toned = (hex) => hsl(toneBrick(new THREE.Color(hex)));

test('a light, strong red loses strength and goes darker: brick, no salmon', () => {
  for (const hex of ['#c79583', '#c2775c', '#cf9268']) {
    const [a, b] = [hsl(new THREE.Color(hex)), toned(hex)];
    assert.ok(b.s < a.s, hex);
    assert.ok(b.l < a.l - 0.03 && b.l < 0.56, `${hex}: ${b.l}`);
  }
});

test('the lighter of two reds stays the lighter one', () => {
  let last = 0;
  for (let l = 0.3; l < 0.85; l += 0.05) {
    const now = hsl(toneBrick(new THREE.Color().setHSL(0.045, 0.4, l, THREE.SRGBColorSpace))).l;
    assert.ok(now > last, String(l));
    last = now;
  }
});

test('buff, white and grey walls keep their lightness, dark reds too', () => {
  for (const hex of ['#c9b594', '#ece8df', '#a39c93', '#6b4034']) assert.ok(Math.abs(toned(hex).l - hsl(new THREE.Color(hex)).l) < 0.03, hex);
});
