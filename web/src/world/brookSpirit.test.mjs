import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The Brook Spirit's models and maps (tools/brook_spirit.py) as world/spiritModel.ts and world/spiritSkin.ts read them.
const load = async (name) => {
  const url = new URL(`../../public/models/${name}`, import.meta.url);
  const bytes = readFileSync(url);
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  /** The GLB's own JSON chunk (after the 12-byte header and the chunk's 8). */
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  return { scene, json, size: statSync(url).size, bones: json.scenes[0].extras.bones };
};
const near = await load('brook-spirit.glb');
const low = await load('brook-spirit-low.glb');
const triangles = (o) => (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
const PARTS = [[near, 'stem_near'], [near, 'limb_near'], [low, 'stem_mid'], [low, 'limb_mid'], [low, 'stem_far'], [low, 'limb_far'], [low, 'hair'], [low, 'heart']];

test('the brook spirit: near, middle and far, the maps outside it, in its budget', () => {
  for (const [f, name] of PARTS) assert.ok(f.scene.getObjectByName(name)?.isMesh, name);
  const sum = (...names) => names.reduce((n, k) => n + triangles((k.endsWith('near') ? near : low).scene.getObjectByName(k)), 0);
  assert.ok(sum('stem_near', 'limb_near') <= 60000, `near: ${sum('stem_near', 'limb_near')} triangles`);
  assert.ok(sum('stem_mid', 'limb_mid') <= 14000, `middle: ${sum('stem_mid', 'limb_mid')} triangles`);
  assert.ok(sum('stem_far', 'limb_far') <= 3000, `far: ${sum('stem_far', 'limb_far')} triangles`);
  for (const f of [near, low]) assert.ok(!f.json.images?.length && !f.json.textures?.length, 'no image in a model: the maps are files of their own');
  // A phone fetches the low file alone.
  assert.ok(near.size < 1.3 * 1024 * 1024 && low.size < 0.7 * 1024 * 1024, `${near.size} and ${low.size} bytes`);
});

test('its corners: inside its maps, on bones that are there, the same bones in both files', () => {
  assert.deepEqual(near.bones, low.bones);
  const names = near.bones.map((b) => b.name);
  for (const b of ['hips', 'spine', 'chest', 'head', 'upperL', 'foreL', 'handL', 'upperR', 'foreR', 'handR', 'gripR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'plate0', 'plate5']) assert.ok(names.includes(b), b);
  for (const [f, name] of PARTS.slice(0, 6)) {
    const { uv, uv1 } = f.scene.getObjectByName(name).geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      const [u, v] = [uv.getX(i), uv.getY(i)];
      if (!(u >= -0.001 && u <= 1.001 && v >= -0.001 && v <= 1.001)) assert.fail(`${name}: uv ${u}, ${v}`);
      // Two bones and a weight, packed (world/spiritModel.ts): the first bone times 256 plus the weight, and the second.
      const [a, b] = [uv1.getX(i), uv1.getY(i)];
      if (!(Number.isInteger(a) && a >= 0 && a >> 8 < names.length && Number.isInteger(b) && b >= 0 && b < names.length)) assert.fail(`${name}: bones ${a}, ${b}`);
    }
  }
});

test('it stands on the ground, about four metres high, its lantern inside its stem', () => {
  // (its corners are stored small: the mesh's own scale makes them metres)
  const box = (name) => new Box3().setFromObject(low.scene.getObjectByName(name), true);
  const bottom = Math.min(box('stem_mid').min.y, box('limb_mid').min.y);
  const top = Math.max(box('stem_mid').max.y, box('limb_mid').max.y);
  assert.ok(bottom > -0.6 && bottom < 0.1, `its lowest root at ${bottom.toFixed(2)} m`);
  assert.ok(top > 3.8 && top < 5.4, `its top at ${top.toFixed(2)} m`);
  const h = box('heart');
  const up = (h.min.y + h.max.y) / 2;
  assert.ok(up > 1.9 && up < 3, `its lantern at ${up.toFixed(2)} m`);
});

/** A WebP file's size in pixels (lossy, lossless or extended). */
function webpSize(b) {
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WEBP');
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8L') {
    const n = b.readUInt32LE(21);
    return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)];
  }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

test('the maps: KTX2 full size and half, one WebP each (the fallback), in their sizes, nothing else', () => {
  const names = ['stem_color', 'stem_normal', 'stem_orm', 'limb_color', 'limb_normal', 'limb_orm'];
  const dir = (sub) => new URL(`../../public/models/brook-spirit/${sub}`, import.meta.url);
  let total = 0;
  let phone = 0;
  for (const name of names) {
    const w = readFileSync(new URL(`${name}.webp`, dir('')));
    assert.deepEqual(webpSize(w), [1024, 1024], `${name}.webp: 1024 pixels`);
    total += w.length;
    for (const [sub, side] of [['ktx2/', 2048], ['ktx2/half/', 1024]]) {
      const k = readFileSync(new URL(`${name}.ktx2`, dir(sub)));
      assert.deepEqual([...k.subarray(0, 12)], [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a], `${sub}${name}.ktx2: a KTX2 file`);
      assert.deepEqual([k.readUInt32LE(20), k.readUInt32LE(24)], [side, side], `${sub}${name}.ktx2: ${side} pixels`);
      assert.ok(k.readUInt32LE(40) > 1, `${sub}${name}.ktx2: with its mipmaps`);
      assert.ok(k.length < 4 * 1024 * 1024, `${sub}${name}.ktx2: ${k.length} bytes`);
      total += k.length;
      if (sub === 'ktx2/half/') phone += k.length;
    }
  }
  for (const sub of ['', 'ktx2/', 'ktx2/half/']) {
    const files = readdirSync(dir(sub)).filter((f) => !f.startsWith('.') && f !== 'half' && f !== 'ktx2');
    assert.equal(files.length, names.length, `${sub || 'the folder'}: only the maps (${files.join(', ')})`);
  }
  assert.ok(total < 15 * 1024 * 1024, `all the maps: ${(total / 1048576).toFixed(1)} MB`);
  assert.ok(phone < 1.8 * 1024 * 1024, `what a phone fetches: ${(phone / 1048576).toFixed(1)} MB`);
});
