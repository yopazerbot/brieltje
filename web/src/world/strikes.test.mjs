// How a zombie strikes, on the real skeletons of the game's own file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { along, LANDS, REACH_S, SWIPE_S, Striker, strikeOf, STRIKES } from './strikes.ts';

globalThis.self ??= globalThis;
const file = readFileSync(new URL('../../public/models/zombies.glb', import.meta.url));
const gltf = await new Promise((ok, no) => new GLTFLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '', ok, no));
const mixer = new THREE.AnimationMixer(gltf.scene);

/** A kind in the stance its walk begins with, and where its bones are. */
function stand(kind) {
  let mesh;
  gltf.scene.getObjectByName(`zombie_${kind}`).traverse((o) => { if (o.isSkinnedMesh) mesh ??= o; });
  const action = mixer.clipAction(gltf.animations.find((a) => a.name === `${kind}_Attack`)).reset().play();
  mixer.setTime(0);
  gltf.scene.updateMatrixWorld(true);
  const bones = mesh.skeleton.bones, s = Striker.of(bones, mesh.skeleton.boneInverses);
  action.stop();
  const bone = (n) => bones.find((b) => b.name.replace(/_\d+$/, '').replace(/[._\s]/g, '') === n);
  const level = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(mesh.skeleton.boneInverses[bones.indexOf(bone('Head'))]));
  /** Which way its face looks. */
  const face = () => new THREE.Vector3(0, 0, 1).applyQuaternion(bone('Head').getWorldQuaternion(new THREE.Quaternion()).multiply(level));
  return { s, face, at: (n) => bone(n).getWorldPosition(new THREE.Vector3()) };
}
const KINDS = ['shirt', 'hoodie', 'overall', 'farmer'];

test('each zombie strikes in its own order, with either hand or both, never one of them three times running', () => {
  const count = { SwipeR: 0, SwipeL: 0, Grab: 0 };
  for (let id = 1; id <= 30; id++) {
    const row = Array.from({ length: 12 }, (_, n) => strikeOf(id, n));
    row.forEach((k) => count[k]++);
    for (let n = 2; n < row.length; n++) assert.ok(!(row[n] === row[n - 1] && row[n] === row[n - 2]), `zombie ${id}: ${row}`);
  }
  for (const k of STRIKES) assert.ok(count[k] > 100, `${k}: ${count[k]} of 360`);
  assert.notDeepEqual([1, 2, 3].map((id) => strikeOf(id, 0)), ['SwipeR', 'SwipeR', 'SwipeR']);
});

test('keys: through each of them, never past the furthest', () => {
  const keys = [[0, [0]], [0.3, [-0.4]], [0.45, [1]], [0.9, [0.2]]];
  for (const [t, v] of keys) assert.ok(Math.abs(along(keys, t)[0] - v[0]) < 1e-9);
  for (let t = 0; t < 1; t += 0.01) assert.ok(along(keys, t)[0] >= -0.4 - 1e-9 && along(keys, t)[0] <= 1 + 1e-9);
});

for (const kind of KINDS) {
  test(`${kind}: the hand goes back where you see it, and is furthest at you when the swipe lands`, () => {
    const { s, at } = stand(kind);
    for (const what of STRIKES) {
      const hand = what === 'SwipeR' ? 'HandR' : 'HandL';
      const ahead = [];
      for (let t = 0; t <= SWIPE_S + 1e-9; t += 1 / 60) {
        s.strike(what, t);
        ahead.push([t, at(hand).z - at('Hips').z, at(hand).z]);
      }
      const far = ahead.reduce((a, b) => (b[2] > a[2] ? b : a)), back = ahead.reduce((a, b) => (b[2] < a[2] ? b : a));
      assert.ok(Math.abs(far[0] - LANDS) < 0.05, `${what}: furthest at ${far[0].toFixed(2)} s`);
      assert.ok(far[2] > 0.6, `${what}: ${far[2].toFixed(2)} m ahead`);
      assert.ok(back[0] > 0.15 && back[0] < 0.3 || what === 'Grab', `${what}: furthest back at ${back[0].toFixed(2)} s`);
      assert.ok(far[2] - ahead[Math.round(0.3 * 60)][2] > 0.55, `${what}: it comes ${(far[2] - ahead[18][2]).toFixed(2)} m in the last 0.15 s`);
    }
  });

  test(`${kind}: it looks at your face as it comes at you, never at your feet`, () => {
    const { s, at, face } = stand(kind);
    const off = () => {
      const foot = at('FootL').add(at('FootR')).multiplyScalar(0.5), eyes = new THREE.Vector3(foot.x, 1.65, foot.z + 0.95);
      return (face().angleTo(eyes.sub(at('Head'))) * 180) / Math.PI;
    };
    for (const what of STRIKES) for (let t = 0; t <= SWIPE_S + 1e-9; t += 1 / 30) {
      s.strike(what, t);
      const up = (Math.asin(face().y) * 180) / Math.PI;
      assert.ok(up > -20, `${what} ${t.toFixed(2)}: it looks ${(-up).toFixed(0)} degrees down`);
      if (t > LANDS - 0.02 && t < 0.6) assert.ok(off() < 45, `${what} ${t.toFixed(2)}: ${off().toFixed(0)} degrees off your eyes`);
    }
  });

  test(`${kind}: it stands on its feet, nothing jumps, and it ends as it stands at you`, () => {
    const { s, at } = stand(kind);
    s.reach(0);
    const stood = { l: at('FootL'), r: at('FootR') }, rear = stood.l.z < stood.r.z ? 'FootL' : 'FootR';
    for (const what of STRIKES) {
      let was = null;
      for (let t = 0; t <= SWIPE_S + 1e-9; t += 1 / 60) {
        s.strike(what, t);
        const now = Object.fromEntries(['Head', 'HandL', 'HandR', 'FootL', 'FootR', 'Hips'].map((n) => [n, at(n)]));
        // The foot behind stays on its toes there; none of them goes under the ground.
        const r = rear === 'FootL' ? stood.l : stood.r;
        assert.ok(now[rear].distanceTo(r) < 0.13 && now[rear].y > r.y - 0.005, `${what} ${t.toFixed(2)}: the foot behind went ${now[rear].distanceTo(r).toFixed(2)} m`);
        assert.ok(Math.min(now.FootL.y, now.FootR.y) > Math.min(stood.l.y, stood.r.y) - 0.005, `${what} ${t.toFixed(2)}: a foot under the ground`);
        if (was) {
          for (const n of ['HandL', 'HandR']) assert.ok(now[n].distanceTo(was[n]) * 60 < 13, `${what} ${t.toFixed(2)}: ${n} at ${(now[n].distanceTo(was[n]) * 60).toFixed(1)} m/s`);
          for (const n of ['Head', 'Hips']) assert.ok(now[n].distanceTo(was[n]) * 60 < 6, `${what} ${t.toFixed(2)}: ${n} at ${(now[n].distanceTo(was[n]) * 60).toFixed(1)} m/s`);
        }
        was = now;
      }
      s.reach(0);
      for (const n of ['HandL', 'HandR', 'Head', 'FootL', 'FootR']) assert.ok(at(n).distanceTo(was[n]) < 0.12, `${what}: ${n} ends ${at(n).distanceTo(was[n]).toFixed(2)} m off`);
    }
    s.reach(REACH_S);
    const end = at('HandL');
    s.reach(0);
    assert.ok(end.distanceTo(at('HandL')) < 1e-3);
  });
}
