import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { addLimbs, FOLD_ANGLES, FOLD_LAYERS, FOLD_LEAN, foldsFrom, limbWays } from './clothFolds.ts';

/** The file as tools/crowd_folds.py writes it: each number beside what its neighbours let expect. */
function pack(size, steep, soft) {
  const packed = (a, n) => a.map((v, i) => (v - (i % n ? a[i - 1] : 0) - (i >= n ? a[i - n] : 0) + (i % n && i >= n ? a[i - n - 1] : 0)) & 255);
  const data = [...steep.flatMap((a) => packed(a, size)), ...soft.flatMap((a) => packed(a, size / 2))];
  let head = JSON.stringify({ extras: { size } });
  head += ' '.repeat((4 - (head.length % 4)) % 4);
  const out = Buffer.alloc(28 + head.length + data.length);
  out.writeUInt32LE(head.length, 12);
  out.write(head, 20, 'latin1');
  out.set(data, 28 + head.length);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}

test('the folds come out of the file as they went in', () => {
  const size = 8, some = (n, seed) => Array.from({ length: n }, (_, i) => (i * 73 + seed * 41 + ((i * i) % 17) * 9) & 255);
  const steep = Array.from({ length: FOLD_LAYERS * 2 }, (_, l) => some(64, l)), soft = Array.from({ length: FOLD_LAYERS * 2 }, (_, l) => new Array(16).fill(l * 7));
  const got = foldsFrom(pack(size, steep, soft));
  assert.equal(got.size, size);
  assert.equal(got.pixels.length, size * size * 4 * FOLD_LAYERS);
  for (let l = 0; l < FOLD_LAYERS; l++) {
    for (let i = 0; i < 64; i++) {
      const at = (l * 64 + i) * 4;
      assert.deepEqual([...got.pixels.slice(at, at + 4)], [steep[l * 2][i], steep[l * 2 + 1][i], l * 14, l * 14 + 7]);
    }
  }
});

test("the game's file has the pictures this module counts on", () => {
  const b = readFileSync(new URL('../../public/models/crowd/folds.glb', import.meta.url));
  const file = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const { extras } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  assert.deepEqual([extras.arm, extras.leg, extras.trunk, extras.lean], [FOLD_ANGLES.arm, FOLD_ANGLES.leg, FOLD_ANGLES.trunk, FOLD_LEAN]);
  const { size, pixels } = foldsFrom(file);
  // Everywhere light gets in, and a fold leans one way as much as the other.
  for (let l = 0; l < FOLD_LAYERS; l++) {
    const sum = [0, 0, 0, 0];
    for (let i = 0; i < size * size; i++) for (let c = 0; c < 4; c++) sum[c] += pixels[(l * size * size + i) * 4 + c] / (size * size);
    assert.ok(Math.abs(sum[0] - 127.5) < 8 && Math.abs(sum[1] - 127.5) < 8, `picture ${l} leans ${sum[0]}, ${sum[1]}`);
    assert.ok(sum[3] > 170, `picture ${l}: light ${sum[3]}`);
  }
});

const NAMES = ['UpperArmL', 'LowerArmL', 'UpperArmR', 'LowerArmR', 'UpperLegL', 'LowerLegL', 'UpperLegR', 'LowerLegR', 'Chest', 'Body', 'Hand'];
// A left arm bent by 40 degrees at the elbow, the rest straight down.
const turn = (deg) => [0, -Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
const JOINTS = [
  [0.2, 1.4, 0], [0.2, 1.1, 0], [0.2, 1.1 + 0.25 * turn(40)[1], 0.25 * turn(40)[2]], [-0.2, 1.4, 0], [-0.2, 1.1, 0], [-0.2, 0.85, 0],
  [0.1, 0.95, 0], [0.1, 0.5, 0], [0.1, 0.08, 0], [-0.1, 0.95, 0], [-0.1, 0.5, 0], [-0.1, 0.08, 0], [0, 1.35, 0], [0, 1.05, 0], [0, 0.85, 0],
];
function cloth(points) {
  const geo = new THREE.BufferGeometry(), four = (f) => new Float32Array(points.flatMap(f));
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.flatMap((p) => p.at)), 3));
  geo.setAttribute('cWhat', new THREE.BufferAttribute(new Float32Array(points.flatMap((p) => [p.slot ?? 2, p.layer ?? 3])), 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(four((p) => [NAMES.indexOf(p.bone), 0, 0, 0]), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(four(() => [1, 0, 0, 0]), 4));
  geo.setIndex(points.flatMap((_, i) => (i % 3 === 0 ? [i, i + 1, i + 2] : [])));
  addLimbs(geo, JOINTS, (n) => NAMES.indexOf(n));
  const { cLimb, cJoint } = geo.attributes;
  return points.map((_, i) => ({ along: cLimb.getX(i) * 2 - 1, round: cLimb.getY(i) * (255 / 256), loose: cLimb.getZ(i), bones: [cJoint.getX(i), cJoint.getY(i)], limb: cJoint.getZ(i) }));
}
const three = (p) => [p, p, p];

test('a point of a sleeve knows how far down and how far round it lies, past a bent elbow too', () => {
  const way = turn(40), front = [0, Math.sin((40 * Math.PI) / 180), Math.cos((40 * Math.PI) / 180)];
  const low = (t, r) => [0.2, 1.1 + 0.25 * t * way[1] + r * front[1], 0.25 * t * way[2] + r * front[2]];
  const got = cloth([
    ...three({ at: [0.2, 1.25, 0.06], bone: 'UpperArmL' }), ...three({ at: [0.14, 1.25, 0], bone: 'UpperArmL' }),
    ...three({ at: low(0.6, 0.05), bone: 'LowerArmL' }), ...three({ at: low(0.6, -0.05), bone: 'LowerArmL' }),
  ]);
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.012, `${what}: ${a}, not ${b}`);
  near(got[0].along, -0.5, 'the upper arm');
  near(got[0].round, 0, 'in front');
  near(got[3].round, 0.25, 'to its right'); // way x front, as in the tool
  near(got[6].along, 0.6, 'the forearm');
  near(got[6].round, 0, "the forearm's front");
  near(got[9].round, 0.5, "the forearm's back");
  assert.deepEqual([got[0].limb, got[0].bones, got[0].loose], [1, [0, 1], 1]);
});

test('round the elbow the places go on without a jump', () => {
  // Down the outside of the bent elbow, in steps of 5 mm.
  const back = [];
  for (let s = -0.12; s <= 0.12; s += 0.005) {
    const a = (THREE.MathUtils.smoothstep(s, -0.06, 0.06) * 40 * Math.PI) / 180;
    back.push({ at: [0.2, 1.1 - s * Math.cos(a) - 0.06 * Math.sin(a), s * Math.sin(a) - 0.06 * Math.cos(a)], bone: s < 0 ? 'UpperArmL' : 'LowerArmL' });
  }
  const got = cloth(back.flatMap(three)).filter((_, i) => i % 3 === 0);
  for (let i = 1; i < got.length; i++) {
    const step = got[i].along - got[i - 1].along;
    assert.ok(step >= 0 && step < 0.06, `step ${i}: ${step}`);
    assert.ok(Math.abs(got[i].round - 0.5) < 0.02, `round ${got[i].round}`);
  }
});

test('the trunk has folds of its own, a skirt and what lies between two limbs have none', () => {
  const chest = { at: [0.1, 1.2, 0.1], bone: 'Chest' }, sleeve = { at: [0.2, 1.3, 0.06], bone: 'UpperArmL' };
  const got = cloth([...three(chest), chest, chest, sleeve, ...three({ at: [0.1, 0.8, 0.1], bone: 'UpperLegL', slot: 3, layer: 5 }), ...three({ at: [0.12, 0.88, 0.1], bone: 'UpperLegL' }), ...three({ at: [0.1, 0.7, 0.1], bone: 'UpperLegL', slot: 3 })]);
  assert.deepEqual([got[0].limb, got[0].bones, got[0].loose], [5, [8, 9], 1], "a player's hips are its Body");
  assert.deepEqual(got.slice(3, 6).map((g) => g.loose), [0, 0, 0], 'where a sleeve begins');
  assert.equal(got[6].loose, 0, 'a skirt');
  assert.deepEqual([got[9].limb, got[9].loose], [5, 1], "a jacket's end is the trunk's, though the legs move it");
  assert.deepEqual([got[12].limb, got[12].loose], [3, 1], 'a trouser leg');
});

test('a figure whose file says nothing of its joints stands straight', () => {
  const ways = limbWays(undefined);
  assert.equal(ways.length, 20);
  for (let i = 0; i < 20; i += 2) assert.deepEqual([ways[i].toArray(), ways[i + 1].toArray()], [[0, -1, 0], [0, 0, 1]]);
});
