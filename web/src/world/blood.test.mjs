// Blood in the evening's part for sixteen and older (world/blood.ts): only with the game's own word for it, never with the
// paint look, never on the school's grounds; a fixed most of spatters, all gone after a while, and at once when it is off.
// Run: node --test src/world/blood.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { NO_SHOOT, noShoot } from '../../shared/zones.mjs';

// The sheet of drops is drawn on a canvas: here one that takes everything and draws nothing.
const pen = new Proxy({}, { get: () => () => {}, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => pen }) };
const { bleeds, Blood, FADE, MOST, STAY } = await import('./blood.ts');

const at = (x, y, z) => new THREE.Vector3(x, y, z);
const WAY = at(0, 0, -1);
const wall = (z = -1.5) => ({ point: at(0, 1.3, z), normal: at(0, 0, 1) });
function table() {
  let splashes = 0;
  const blood = new Blood({ splash: () => splashes++, groundAt: () => 0 });
  return { blood, get splashes() { return splashes; } };
}

test('only when the game says so with a real true, never with paint, never for who has it off', () => {
  assert.equal(bleeds(true, false, true), true);
  assert.equal(bleeds(true, true, true), false, 'paint wins');
  assert.equal(bleeds(true, false, false), false, 'switched off in the settings');
  for (const flag of [undefined, null, false, 1, 'true', {}]) assert.equal(bleeds(flag, false, true), false, String(flag));
});

test('off: nothing at all; on: a splash, a spatter on the wall behind and one on the ground; off again: gone at once', () => {
  const t = table();
  t.blood.shot(at(0, 1.3, 0), WAY, wall());
  t.blood.struck(at(0, 1.3, 0), WAY);
  assert.equal(t.blood.stains(7), false);
  assert.deepEqual([t.splashes, t.blood.mesh.count], [0, 0]);
  t.blood.on = true;
  t.blood.shot(at(0, 1.3, 0), WAY, wall());
  assert.deepEqual([t.splashes, t.blood.mesh.count], [1, 2]);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  t.blood.mesh.getMatrixAt(0, m);
  m.decompose(p, q, s);
  assert.ok(Math.abs(p.z + 1.496) < 1e-6 && s.x > 0.3 && s.x < 0.9, `on the wall, not in it: ${p.z}, ${s.x} m`);
  assert.ok(at(0, 0, 1).applyQuaternion(q).distanceTo(at(0, 0, 1)) < 1e-6, 'flat against it');
  t.blood.on = false;
  assert.equal(t.blood.mesh.count, 0);
});

test('a wall further off, or none: only the ground; over an edge not even that', () => {
  const t = table();
  t.blood.on = true;
  t.blood.shot(at(0, 1.3, 0), WAY, wall(-4));
  assert.equal(t.blood.mesh.count, 1);
  t.blood.update(0.02);
  const roof = new Blood({ splash: () => {}, groundAt: () => -6 });
  roof.on = true;
  roof.struck(at(0, 1.3, 0), WAY);
  assert.equal(roof.mesh.count, 0);
});

test('a shotgun\'s eight pellets are one splash of three and two spatters, not eight', () => {
  const t = table();
  t.blood.on = true;
  for (let i = 0; i < 8; i++) t.blood.shot(at(0, 1.3, 0), WAY, wall());
  assert.deepEqual([t.splashes, t.blood.mesh.count], [3, 3]);
});

test('never more than the most, and nothing left drawn once the last one faded', () => {
  const t = table();
  t.blood.on = true;
  for (let i = 0; i < 300; i++) {
    t.blood.shot(at(0, 1.3, 0), WAY, wall());
    t.blood.update(0.05);
  }
  assert.equal(t.blood.mesh.count, MOST);
  t.blood.update(STAY);
  assert.equal(t.blood.mesh.count, MOST, 'still fading');
  t.blood.update(FADE + 0.1);
  assert.equal(t.blood.mesh.count, 0);
});

test('nothing on the school\'s grounds, and nothing that lands there', () => {
  const [zone] = NO_SHOOT;
  const cx = zone.poly.reduce((s, p) => s + p[0], 0) / zone.poly.length, cz = zone.poly.reduce((s, p) => s + p[1], 0) / zone.poly.length;
  assert.ok(noShoot(cx, cz));
  const t = table();
  t.blood.on = true;
  t.blood.shot(at(cx, 1.3, cz), WAY, wall());
  t.blood.struck(at(cx, 1.3, cz), WAY);
  assert.deepEqual([t.splashes, t.blood.mesh.count], [0, 0]);
  // From the street beside it a spatter that would land inside is not drawn either.
  let edge = null;
  for (let x = cx; !edge && x > cx - 300; x -= 0.25) if (!noShoot(x, cz)) edge = x;
  t.blood.struck(at(edge - 0.05, 1.3, cz), at(1, 0, 0));
  assert.equal(t.blood.mesh.count, 0);
});

test('a few drops on one zombie\'s clothes, not one a hit', () => {
  const t = table();
  t.blood.on = true;
  assert.equal(Array.from({ length: 12 }, () => t.blood.stains(3)).filter(Boolean).length, 4);
  assert.equal(t.blood.stains(4), true);
});

test('its words in both languages; the box in the settings is hidden until a game has it', () => {
  const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  for (const key of ['set.blood', 'blood.on']) assert.equal(read('src/i18n.ts').split(`'${key}': `).length, 3, key);
  assert.match(read('index.html'), /<label class="check hidden" id="set-blood-row">/);
  // Whatever is no zombie and no player never gets any: a villager, a cat, a clown and the Brook Spirit have callbacks of their own.
  const weapon = read('src/weapon.ts');
  assert.equal(weapon.split('this.onFlesh?.(').length, 3, 'asked for a zombie and for a player only');
});
