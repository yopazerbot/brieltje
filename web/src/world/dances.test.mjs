// The recorded dances (tools/dances.py) as world/dances.ts lays them on the game's figures: villagers, children and your own.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) { return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) } : n(url, c); },
});
const { BODY, Body, Dances, Moment, PLAYER, Rig } = await import('./dances.ts');

const at = (path) => new URL(`../../public/models/${path}`, import.meta.url);
/** A model without its pictures, which Node can't open. */
async function model(path) {
  const b = readFileSync(at(path)), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete j[k];
  for (const m of j.meshes) for (const p of m.primitives) delete p.material;
  const head = Buffer.from(JSON.stringify(j)), pad = Buffer.concat([head, Buffer.alloc(-head.length & 3, 32)]), out = Buffer.concat([b.subarray(0, 20), pad, b.subarray(20 + n)]);
  out.writeUInt32LE(out.length, 8), out.writeUInt32LE(pad.length, 12);
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), '');
  return g.scene;
}
/** A figure's joints at rest, by `name` of BODY's bones. */
function rigOf(root, name, tall, tip) {
  let skin;
  root.traverse((o) => { if (o.isSkinnedMesh && !/_(mid|far)$/.test(o.name)) skin ??= o; });
  const { bones, boneInverses } = skin.skeleton, rest = new Float32Array(BODY.length * 3), v = new THREE.Vector3();
  const spot = (n) => v.setFromMatrixPosition(boneInverses[bones.findIndex((b) => b.name === n)].clone().invert());
  BODY.forEach((b, i) => spot(name(b)).toArray(rest, i * 3));
  return new Rig(rest, tall, tip && new Float32Array(['L', 'R'].flatMap((s) => spot(tip + s).toArray())));
}
const file = readFileSync(at('dances.bin')), dances = new Dances(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const village = await model('villagers.glb'), rigs = new Map();
for (const [k, tall] of [['man', 1.79], ['woman', 1.67], ['elder', 1.66], ['teen', 1.71], ['child', 1.18]]) rigs.set(k, rigOf(village.getObjectByName(`vil_${k}`), (b) => `${k}_${b}`, tall));
for (const [k, path] of [['you', 'player.glb'], ['you, a woman', 'player_woman.glb']]) rigs.set(k, rigOf(await model(path), (b) => PLAYER[b], 1.8, 'Middle1'));

const far = (b, i, j) => Math.hypot(b.at[i * 3] - b.at[j * 3], b.at[i * 3 + 1] - b.at[j * 3 + 1], b.at[i * 3 + 2] - b.at[j * 3 + 2]);
const I = Object.fromEntries(BODY.map((b, i) => [b, i]));
const rate = (c) => (c.kind === 'beat' ? (dances.per * 126) / 60 : c.kind === 'clap' ? (dances.clap * 126) / 120 : dances.rate);
const once = (c) => c.name === 'up' || c.name === 'down';
const pose = (rig, c, f, flip) => rig.fit(dances.sample(c, f, new Moment(), flip, once(c)), rig.stands(dances, c), new Body());

test('the file: whole bars, small enough to fetch in a moment', () => {
  assert.ok(statSync(at('dances.bin')).size < 520_000);
  for (const c of dances.clips.values()) {
    if (c.kind === 'beat') assert.equal(c.n % (dances.per * dances.bar), 0, c.name);
    if (c.kind === 'clap') assert.equal(c.n % dances.clap, 0, c.name);
    if (c.kind === 'beat') assert.ok(c.reach < 0.75, `${c.name} reaches ${c.reach} m: they have a place of about 1.2 m each`);
  }
});

for (const [kind, rig] of rigs) {
  test(`${kind}: on their own bones, soles on the floor, nothing jumps, in every dance`, () => {
    const floor = rig.rest[I.FootL * 3 + 1];
    for (const c of dances.clips.values()) {
      let was = null;
      const hz = rate(c) * 2;
      for (let f = 0; f <= c.n - (once(c) ? 1 : 0); f += 0.5) {
        const m = dances.sample(c, f, new Moment(), false, once(c)), b = rig.fit(m, rig.stands(dances, c), new Body());
        for (const v of [...b.turn, ...b.at]) assert.ok(Number.isFinite(v), `${c.name} at ${f}`);
        for (const [i, j] of [['UpperLegL', 'LowerLegL'], ['LowerLegL', 'FootL'], ['UpperArmR', 'LowerArmR'], ['LowerArmR', 'HandR'], ['Chest', 'Neck']]) {
          const rest = Math.hypot(...[0, 1, 2].map((k) => rig.rest[I[i] * 3 + k] - rig.rest[I[j] * 3 + k]));
          assert.ok(Math.abs(far(b, I[i], I[j]) - rest) < 0.004, `${c.name} at ${f}: ${i} to ${j} ${far(b, I[i], I[j]).toFixed(3)} for ${rest.toFixed(3)}`);
        }
        for (const s of ['L', 'R']) {
          assert.ok(b.at[I[`Foot${s}`] * 3 + 1] > floor - 0.012, `${c.name} at ${f}: a foot in the floor`);
          // A knee bends the way the dancer's did, never back.
          const [h, k, a] = [`UpperLeg${s}`, `LowerLeg${s}`, `Foot${s}`].map((n) => b.at.subarray(I[n] * 3, I[n] * 3 + 3)), way = m.knees.subarray(s === 'L' ? 0 : 3), long = far(b, I[`UpperLeg${s}`], I[`Foot${s}`]);
          const along = [0, 1, 2].reduce((sum, i) => sum + ((a[i] - h[i]) / long) * (k[i] - h[i]), 0);
          assert.ok([0, 1, 2].reduce((sum, i) => sum + (k[i] - h[i] - ((a[i] - h[i]) / long) * along) * way[i], 0) > -0.002, `${c.name} at ${f}: a knee the wrong way`);
        }
        if (was) {
          for (let i = 0; i < BODY.length; i++) {
            const v = Math.hypot(b.at[i * 3] - was.at[i * 3], b.at[i * 3 + 1] - was.at[i * 3 + 1], b.at[i * 3 + 2] - was.at[i * 3 + 2]) * hz;
            assert.ok(v < (/Hand/.test(BODY[i]) ? 9 : /LowerArm/.test(BODY[i]) ? 7 : 5), `${c.name} at ${f}: ${BODY[i]} at ${v.toFixed(1)} m/s`);
          }
        }
        was = b;
      }
    }
  });

  test(`${kind}: clapping, the hands meet on the beat and open between`, () => {
    for (const name of ['clapA', 'clapB']) {
      const c = dances.clip(name), wide = [];
      for (let f = 0; f < c.n; f += dances.clap) {
        const [on, off] = [far(pose(rig, c, f), I.HandL, I.HandR), far(pose(rig, c, f + dances.clap * 0.5), I.HandL, I.HandR)];
        assert.ok(on < 0.2 * (rig.leg / 0.85) + 0.02, `${name} at ${f}: wrists ${on.toFixed(2)} m apart`);
        wide.push(off - on);
      }
      assert.ok(Math.max(...wide) > 0.05, `${name} opens`);
    }
  });
}

test('left for right is the same dance in a mirror', () => {
  const c = dances.clip('swing'), rig = rigs.get('man'), swap = (n) => (n.endsWith('L') ? `${n.slice(0, -1)}R` : n.endsWith('R') ? `${n.slice(0, -1)}L` : n);
  for (let f = 0; f < c.n; f += 37) {
    const [a, b] = [pose(rig, c, f), pose(rig, c, f, true)];
    for (const n of BODY) for (let k = 0; k < 3; k++) assert.ok(Math.abs(a.at[I[n] * 3 + k] * (k ? 1 : -1) - b.at[I[swap(n)] * 3 + k]) < 0.02, `${n} at ${f}`);
  }
});

test('up from the chair ends standing beside it, and down on it ends as it began', () => {
  const rig = rigs.get('woman'), [up, down] = ['up', 'down'].map((n) => dances.clip(n));
  const [sit, stand, there, seat] = [pose(rig, up, 0), pose(rig, up, up.n), pose(rig, down, 0), pose(rig, down, down.n)];
  for (const [name, a, b] of [['sitting', sit, seat], ['standing', stand, there]]) assert.ok(Math.abs(a.at[1] - b.at[1]) < 0.06, `${name}: hips at ${a.at[1].toFixed(2)} and ${b.at[1].toFixed(2)}`);
  assert.ok(stand.at[1] - sit.at[1] > 0.2 && stand.at[0] > 0.4, 'to their left');
});
