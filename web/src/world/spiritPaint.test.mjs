import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BufferAttribute, Matrix4, Quaternion, Ray, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { meetBody } from './spiritPaint.ts';

// Paint on the Brook Spirit: the spot on its body as modelled, wherever its bones stand now.
const bytes = readFileSync(new URL('../../public/models/brook-spirit-low.glb', import.meta.url));
const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
scene.updateMatrixWorld(true);
const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
const bones = json.scenes[0].extras.bones.map((b) => ({ name: b.name, at: new Vector3().fromArray(b.at) }));
const model = { bones, box: scene.children[0].matrixWorld.clone() };
/** The far model with its bones unpacked, as world/spiritModel.ts does. */
const body = ['stem_far', 'limb_far'].map((name) => {
  const g = scene.getObjectByName(name).geometry;
  const uv1 = g.getAttribute('uv1');
  const [on, weight] = [new Uint8Array(uv1.count * 4), new Uint8Array(uv1.count * 4)];
  for (let i = 0; i < uv1.count; i++) {
    on.set([uv1.getX(i) >> 8, uv1.getY(i)], i * 4);
    weight.set([255 - (uv1.getX(i) & 255), uv1.getX(i) & 255], i * 4);
  }
  g.setAttribute('skinIndex', new BufferAttribute(on, 4));
  g.setAttribute('skinWeight', new BufferAttribute(weight, 4, true));
  return g;
});
const at = () => bones.map((b) => b.at.clone());
const turn = () => bones.map(() => new Quaternion());
const all = bones.map(() => 1);
const from = (x, y, z, to) => new Ray(new Vector3(x, y, z), to.clone().sub(new Vector3(x, y, z)).normalize());
const stem = new Vector3(0, 1.6, 0);

test('a shot at its stem meets the near side, one past it nothing', () => {
  for (const [x, z] of [[0, 9], [0, -9], [9, 0], [-9, 0]]) {
    const p = meetBody(model, body, from(x, 1.6, z, stem), at(), turn(), all);
    assert.ok(p, `from ${x}, ${z}`);
    assert.ok(p.x * x + p.z * z > 0, `on the side it came from: ${p.toArray()}`);
    assert.ok(Math.hypot(p.x, p.z) < 2.4);
  }
  assert.equal(meetBody(model, body, new Ray(new Vector3(0, 9, 9), new Vector3(0, 0, -1)), at(), turn(), all), null);
});

test('it stays on the bark: the whole beast moved and turned gives the same spot', () => {
  const still = meetBody(model, body, from(3, 2, 9, stem), at(), turn(), all);
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7);
  const m = new Matrix4().compose(new Vector3(0.4, -0.3, 1.2), q, new Vector3(1, 1, 1));
  const ray = from(3, 2, 9, stem).applyMatrix4(m);
  const moved = meetBody(model, body, ray, at().map((p) => p.applyMatrix4(m)), turn().map(() => q.clone()), all);
  assert.ok(still.distanceTo(moved) < 0.01, `${still.toArray()} and ${moved.toArray()}`);
});

test('a raised hand is met where it is now, not where it was modelled', () => {
  const hand = bones.findIndex((b) => b.name === 'handR');
  const up = at();
  up[hand].y += 5;
  const p = meetBody(model, body, from(up[hand].x, up[hand].y, 12, up[hand]), up, turn(), all);
  assert.ok(p, 'the hand in the air is met');
  assert.ok(p.distanceTo(bones[hand].at) < 1.3, `on the hand as modelled: ${p.toArray()}`);
});
