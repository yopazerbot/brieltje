// A throw, a kick or a flinch that is cut off (they fall, the gun goes away, you look out of your own eyes) is over: it
// doesn't go on where it was once they are back. (27 Dec 2026: thrown in the last moment before a fall, the left hand did
// the rest of the throw at the respawn, up to 0.77 m from where it belonged; thrown through your own eyes, all of it was
// played as soon as you were filmed from behind.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { version } from '../../../tools/dev/pose_compare.mjs';

const THREE = await import('three');
const swat = await version(fs.readFileSync(new URL('./swat.ts', import.meta.url), 'utf8'));
const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), dt = 1 / 60;
const ACTS = { throw: (b) => b.throwNade(), kick: (b) => b.kickBall(0.8), flinch: (b) => b.flinch(), 'flinch by a shot': (b) => b.flinch({ x: 2, z: 1, power: 1, at: { x: 0, y: 1.5, z: 0 } }) };
const BONES = ['WristL', 'WristR', 'FootL', 'FootR', 'Head', 'Body'];

/** Standing with a gun; `act` begins in frame `at`; from 100 to 280 they are `gone`: down, without a gun, or not posed at all. Where the bones are from then on. */
function life(act, at, gone) {
  const real = Math.random;
  let clock = 1e5, seed = 1;
  performance.now = () => clock;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  try {
    const body = swat.buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box);
    const holder = new THREE.Group().add(body.root), bones = BONES.map((n) => body.root.getObjectByName(n)), out = [];
    for (let f = 0; f < 340; f++, clock += dt * 1000) {
      const off = f >= 100 && f < 280;
      if (f === at) act?.(body);
      if (off && gone === 'own eyes') continue;
      if (f === 280 && gone === 'own eyes') body.afresh();
      holder.position.x = f < 280 ? 0 : 20;
      holder.updateMatrixWorld(true);
      body.animate(dt, { speed: 0, forward: 0, side: 0, armed: !off || gone !== 'no gun', aim: true, alive: !off || gone !== 'down', crouch: false, flying: false, pitch: 0, weapon: 'rifle', yaw: 0, air: 0, vy: 0, look: { yaw: 0, pitch: 0 }, rest: { x: holder.position.x, z: 0 }, seat: null, far: 3 });
      holder.updateMatrixWorld(true);
      if (f >= 280) out.push(bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)));
    }
    body.dispose();
    return out;
  } finally {
    Math.random = real;
    delete performance.now;
  }
}
/** The most any bone is from where it is in someone who did nothing (m), over the second after they are back. */
const off = (act, at, gone) => {
  const did = life(act, at, gone), not = life(null, 0, gone);
  return Math.max(...did.flatMap((bones, f) => bones.map((b, i) => b.distanceTo(not[f][i]))));
};

test('cut off by a fall, by the gun put away or by your own eyes, it is over when they are back', () => {
  for (const gone of ['down', 'no gun', 'own eyes']) for (const [name, act] of Object.entries(ACTS)) {
    const most = off(act, 94, gone);
    assert.ok(most < 0.01, `${name}, then ${gone}: ${(most * 100).toFixed(1)} cm from someone who did nothing`);
  }
});

test('done while you look out of your own eyes, it is not played once you are filmed', () => {
  for (const [name, act] of Object.entries(ACTS)) {
    const most = off(act, 150, 'own eyes');
    assert.ok(most < 0.01, `${name}: ${(most * 100).toFixed(1)} cm from someone who did nothing`);
  }
});

test('begun at that very moment it is played: hit for the last time, you are seen from outside', () => {
  for (const [name, act] of Object.entries(ACTS)) {
    const most = off(act, 278, 'own eyes');
    assert.ok(most > 0.03, `${name}: ${(most * 100).toFixed(1)} cm`);
  }
});
