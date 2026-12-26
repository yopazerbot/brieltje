// What the tests of the crews (beach.test.mjs, ward.test.mjs) read their files with: the shapes in a .glb file and the pictures in a
// stack of them, as they are on disk.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

export const here = (path) => new URL(path, import.meta.url);
export const bytes = (path) => readFileSync(here(`../../public/${path}`));

/** A .glb file's figures by name: what the file says of each, its points' numbers by attribute, its triangles. */
export function figures(path) {
  const file = bytes(path), json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))), start = 28 + file.readUInt32LE(12);
  const kinds = { 5120: ['readInt8', 1, 127], 5121: ['readUInt8', 1, 255], 5122: ['readInt16LE', 2, 32767], 5123: ['readUInt16LE', 2, 65535], 5125: ['readUInt32LE', 4, 1], 5126: ['readFloatLE', 4, 1] };
  const read = (n) => {
    const a = json.accessors[n], v = json.bufferViews[a.bufferView], wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], [get, size, most] = kinds[a.componentType];
    const at = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? wide * size;
    return Array.from({ length: a.count }, (_, i) => Array.from({ length: wide }, (_, c) => file[get](at + i * step + c * size) / (a.normalized ? most : 1)));
  };
  return new Map(json.nodes.filter((n) => n.mesh !== undefined).map((n) => {
    const p = json.meshes[n.mesh].primitives[0], idx = p.indices === undefined ? [] : read(p.indices).flat();
    return [n.name, { ...n.extras, at: Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, read(i)])), faces: Array.from({ length: idx.length / 3 }, (_, i) => idx.slice(i * 3, i * 3 + 3)) }];
  }));
}

/** Points spread over a triangle: its place (or its place in a picture) at each. */
export const SPREAD = [];
for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) SPREAD.push([a / 6, b / 6, 1 - (a + b) / 6]);
export const over = (f, t, key, w) => f.at[key][0].map((_, c) => f.faces[t].reduce((s, i, k) => s + f.at[key][i][c] * w[k], 0));
/** How far a triangle hangs on the arms (0 to 1). */
export function arms(f, t) {
  const arm = f.bones.map((b) => /^(UpperArm|LowerArm|Hand)/.test(b));
  return Math.max(...f.faces[t].map((i) => f.at.JOINTS_0[i].reduce((s, b, c) => s + (arm[b] ? f.at.WEIGHTS_0[i][c] : 0), 0)));
}

/** A stack of pictures: `picture(layer)` gives what lies at a place in that one (red, green, blue, alpha: 0 to 255). */
export async function pictures(path) {
  const module = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(here('../../public/basis/basis_transcoder.js'), 'utf8'))(module, module.exports, createRequire(import.meta.url), '', '');
  const basis = await module.exports({ wasmBinary: bytes('basis/basis_transcoder.wasm') });
  basis.initializeBasis();
  const file = new basis.KTX2File(new Uint8Array(bytes(path)));
  assert.ok(file.isValid() && file.startTranscoding(), `${path} reads`);
  const side = file.getWidth(), RGBA = 13;
  const picture = (layer) => {
    const out = new Uint8Array(file.getImageTranscodedSizeInBytes(0, layer, 0, RGBA));
    assert.ok(file.transcodeImage(out, 0, layer, 0, RGBA, 0, -1, -1), `picture ${layer}`);
    return (u, v) => { // a place in the picture, from its first row down as in every .glb file
      const x = Math.floor((((u % 1) + 1) % 1) * side), y = Math.floor((((v % 1) + 1) % 1) * side);
      return out.subarray((y * side + x) * 4, (y * side + x) * 4 + 4);
    };
  };
  return { side, picture, close: () => (file.close(), file.delete()) };
}
