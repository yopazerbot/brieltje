// A recorded dance on the players' own figure: node --test src/toys/danceBody.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) { return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) } : n(url, c); },
});
const { frameOf } = await import('./danceBody.ts');
const { BODY, Body, Dances, Moment, PLAYER } = await import('../world/dances.ts');
const read = (path) => readFileSync(new URL(`../../public/models/${path}`, import.meta.url));
/** A model without its pictures, which Node can't open. */
async function model(path) {
  const b = read(path), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete j[k];
  for (const m of j.meshes) for (const p of m.primitives) delete p.material;
  const head = Buffer.from(JSON.stringify(j)), pad = Buffer.concat([head, Buffer.alloc(-head.length & 3, 32)]), out = Buffer.concat([b.subarray(0, 20), pad, b.subarray(20 + n)]);
  out.writeUInt32LE(out.length, 8), out.writeUInt32LE(pad.length, 12);
  return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), '')).scene;
}
const file = read('dances.bin'), dances = new Dances(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));

for (const path of ['player.glb', 'player_woman.glb']) {
  test(`${path}: every joint comes where the recording has it, turned as it has it`, async () => {
    // As net/swat.ts puts it together: the model looks ahead (+z), the player to -z.
    const scene = await model(path), root = new THREE.Group();
    let skin;
    scene.traverse((o) => { if (o.isSkinnedMesh && !/_(mid|far)$/.test(o.name)) skin ??= o; });
    skin.name = 'SwatFigure';
    scene.rotation.y = Math.PI;
    root.add(scene);
    root.position.set(3, 1, -2);
    root.updateMatrixWorld(true);
    const frame = frameOf(root), bone = (n) => scene.getObjectByName(n), v = new THREE.Vector3(), q = new THREE.Quaternion(), inv = new THREE.Matrix4();
    assert.ok(frame);
    assert.equal(frameOf(root), frame);
    for (const name of ['step', 'wild', 'easy', 'swing', 'applaudA']) {
      const c = dances.clip(name);
      for (let f = 0; f < c.n; f += 7.5) {
        const b = frame.rig.fit(dances.sample(c, f, new Moment()), frame.rig.stands(dances, c), new Body());
        frame.lay(b, 1);
        inv.copy(scene.matrixWorld).invert();
        BODY.forEach((n, i) => {
          v.setFromMatrixPosition(bone(PLAYER[n]).matrixWorld).applyMatrix4(inv);
          const off = Math.hypot(v.x - b.at[i * 3], v.y - b.at[i * 3 + 1], v.z - b.at[i * 3 + 2]);
          // (their back has a joint more than the recording's: it bends a little rounder)
          assert.ok(off < (/Foot|Toe|Leg|Hips/.test(n) ? 0.003 : 0.03), `${name} at ${f}: ${n} is ${off.toFixed(3)} m off`);
        });
        // The hands are turned as the dancer's: from how they hang at rest.
        const i = BODY.indexOf('HandL'), at = skin.skeleton.bones.findIndex((o) => o.name === 'WristL');
        const want = new THREE.Quaternion().fromArray(b.turn, i * 4).multiply(new THREE.Quaternion().setFromRotationMatrix(skin.skeleton.boneInverses[at].clone().invert()));
        bone('WristL').getWorldQuaternion(q).premultiply(scene.getWorldQuaternion(new THREE.Quaternion()).invert());
        assert.ok(q.angleTo(want) < 0.01, `${name} at ${f}: a hand turned ${q.angleTo(want).toFixed(2)}`);
      }
    }
    // Half of it is between that and how they stood; nothing of it is nothing.
    const hand = bone('WristR').getWorldPosition(new THREE.Vector3());
    frame.lay(frame.rig.fit(dances.sample(dances.clip('wild'), 100, new Moment()), 0, new Body()), 0);
    assert.ok(bone('WristR').getWorldPosition(v).distanceTo(hand) < 1e-4);
  });
}

test('another kind of figure is left as it is', () => {
  assert.equal(frameOf(new THREE.Group()), null);
});
