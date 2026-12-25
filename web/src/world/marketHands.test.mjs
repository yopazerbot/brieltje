// What the Christmas market's people hold lies in their hands, as those are drawn: node --test src/world/marketHands.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MARKET_PEOPLE } from '../../shared/marketPeople.mjs';
import { buildVillagers, villagerPose } from '../../shared/villagers.mjs';
registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) { return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) } : n(url, c); },
});
const { MarketPeople } = await import('./marketPeople.ts'), { stickInHand } = await import('./crowdStick.ts');

const KINDS = ['man', 'woman', 'elder', 'teen', 'child'], TALL = [1.79, 1.67, 1.66, 1.71, 1.18], LINES = 16;
const read = (path) => readFileSync(new URL(path, import.meta.url));
/** A model without its pictures, which Node can't open. */
function model(path) {
  const b = read(path), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete j[k];
  for (const m of j.meshes) for (const p of m.primitives) delete p.material;
  const head = Buffer.from(JSON.stringify(j)), pad = Buffer.concat([head, Buffer.alloc(-head.length & 3, 32)]), out = Buffer.concat([b.subarray(0, 20), pad, b.subarray(20 + n)]);
  out.writeUInt32LE(out.length, 8), out.writeUInt32LE(pad.length, 12);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), '');
}
const village = await model('../../public/models/villagers.glb'), crowd = await model('../../public/models/crowd.glb');
const set = buildVillagers(JSON.parse(read('../data/villagers.json')));

// The picture of bones as world/villagers.ts makes it, with ten moments of every clip they stand, talk or walk with.
village.scene.updateMatrixWorld(true);
const mixer = new THREE.AnimationMixer(village.scene), rows = [], clips = KINDS.map(() => new Map());
const skins = KINDS.map((k) => { let m; village.scene.getObjectByName(`vil_${k}`).traverse((o) => { if (o.isSkinnedMesh && !o.name.endsWith('_far')) m ??= o; }); return m; });
const width = Math.max(...skins.map((s) => s.skeleton.bones.length)) * 12;
KINDS.forEach((k, i) => {
  const { bones, boneInverses } = skins[i].skeleton;
  for (const clip of village.animations) {
    const name = clip.name.slice(k.length + 1);
    if (!clip.name.startsWith(`${k}_`) || !/^(Idle|Talk|Walk|Stroll)\d?$/.test(name)) continue;
    const action = mixer.clipAction(clip).reset().play();
    clips[i].set(name, rows.length);
    for (let f = 0; f < 10; f++) {
      mixer.setTime((f * clip.duration) / 10);
      village.scene.updateMatrixWorld(true);
      const line = new Float32Array(width);
      bones.forEach((b, j) => { const e = _m().multiplyMatrices(b.matrixWorld, boneInverses[j]).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) line[j * 12 + r * 4 + c] = e[c * 4 + r]; });
      rows.push(line);
    }
    action.stop();
  }
});
function _m() { return new THREE.Matrix4(); }
const data = new Uint16Array(width * (rows.length + LINES));
rows.forEach((l, r) => l.forEach((v, i) => (data[r * width + i] = THREE.DataUtils.toHalfFloat(v))));
const lines = Array.from({ length: LINES }, (_, i) => rows.length + i);

/** A hand's own skin in a figure, at rest: a spot in every triangle and how much it counts for, the middle of it all, the way across it, and the finger tips. `bare`: whether point `i` is skin and nothing it carries. */
function handOf(geo, move, bone, wrist, bare) {
  const at = geo.attributes, joint = at.skinIndex ?? at.joints_0, ix = geo.index, spots = [], tips = [], good = [];
  const point = (i) => new THREE.Vector3().fromBufferAttribute(at.position, i).applyMatrix4(move);
  for (let i = 0; i < at.position.count; i++) {
    let w = 0;
    for (let c = 0; c < 4; c++) if (joint.getComponent(i, c) === bone) w += at.skinWeight.getComponent(i, c);
    good.push(w > 0.6 && bare(i));
    if (good[i]) tips.push(point(i));
  }
  const total = new THREE.Vector3(), way = new THREE.Vector3(1, 1, 1);
  let area = 0;
  for (let t = 0; t < ix.count; t += 3) {
    const [i, j, k] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
    if (!good[i] || !good[j] || !good[k]) continue;
    const [a, b, c] = [point(i), point(j), point(k)], much = new THREE.Triangle(a, b, c).getArea();
    for (const [u, v] of [[1, 0], [0, 1], [0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5], [1 / 3, 1 / 3]]) spots.push(a.clone().multiplyScalar(u).addScaledVector(b, v).addScaledVector(c, 1 - u - v));
    total.addScaledVector(spots.at(-1), much), (area += much), (spots.at(-1).much = much);
  }
  const mid = total.multiplyScalar(1 / area), d = new THREE.Vector3(), next = new THREE.Vector3();
  for (let n = 0; n < 60; n++) { // what lies least far to either side of the middle: across the hand
    next.copy(way).multiplyScalar(0.004 * area);
    for (const q of spots) if (q.much) next.addScaledVector(d.subVectors(q, mid), -q.much * d.dot(way));
    way.copy(next).normalize();
  }
  const long = Math.max(...tips.map((q) => q.distanceTo(wrist)));
  return { bone, mid, way, spots, tips: tips.filter((q) => q.distanceTo(wrist) > long * 0.82) };
}
/** Every figure somebody of a kind can be drawn as: the light one, and each photoreal one near by and further off. */
const figures = KINDS.map((k, i) => {
  const { bones, boneInverses } = skins[i].skeleton, of = ['L', 'R'].map((s) => bones.findIndex((b) => b.name === `${k}_Hand${s}`));
  const wrist = of.map((b) => new THREE.Vector3().setFromMatrixPosition(boneInverses[b].clone().invert())), all = [];
  const uv = skins[i].geometry.attributes.uv;
  all.push({ name: `light ${k}`, real: false, hands: of.map((b, s) => handOf(skins[i].geometry, _m(), b, wrist[s], (q) => uv.getX(q) < 16)) });
  crowd.scene.updateMatrixWorld(true);
  crowd.scene.traverse((o) => {
    if (!o.isMesh || o.userData.kind !== k) return;
    const what = o.geometry.attributes.uv1;
    all.push({ name: o.name, real: true, hands: ['L', 'R'].map((s, h) => ({ ...handOf(o.geometry, o.matrixWorld, o.userData.bones.indexOf(`Hand${s}`), wrist[h], (q) => Math.round(what.getY(q)) === 21), bone: of[h] })) });
  });
  return all;
});

const people = set.list.filter((d) => d.what === 'market'), pose = { x: 0, z: 0, yaw: 0, hx: 0, hz: 1, speed: 0, here: true, road: false, sit: false, talk: false };
/** Somebody drawn as `figure`, `f` tenths into `clip`, at `T` by the shared clock: what they hold, and how the hand nearest to it is drawn. */
function held(market, d, figure, row, T) {
  const kind = MARKET_PEOPLE[d.market].kind, p = villagerPose(set, d.id, T, { ...pose });
  const inst = _m().compose(new THREE.Vector3(p.x, 5, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw), new THREE.Vector3(1, 1, 1));
  market.begin(T, 1, null); // a second later: whatever they do, they are at it
  const line = market.person({ id: d.id, def: d, kind, x: p.x, y: 5, z: p.z, yaw: p.yaw, scale: 1, speed: p.speed, stop: p.stop, since: p.since }, false, true, row, row, 0, inst, 5, figure.real);
  market.end();
  const out = [], { bones, mesh } = market.pool;
  for (const [thing, s] of market.pool.slots) for (let i = 0; i < s.used; i++) {
    const at = bones[s.firsts[i]].matrixWorld.clone(), mid = new THREE.Vector3().setFromMatrixPosition(at).add(mesh.position);
    const hands = figure.hands.map((h) => {
      const o = line * width + h.bone * 12, M = _m().set(...[...data.subarray(o, o + 12)].map(THREE.DataUtils.fromHalfFloat), 0, 0, 0, 1).premultiply(inst), now = (q) => q.clone().applyMatrix4(M);
      return { mid: now(h.mid), way: h.way.clone().transformDirection(M), spots: h.spots.map(now), tips: h.tips.map(now) };
    });
    out.push({ thing, at, mid, hands });
  }
  return out;
}
const least = (list, of) => list.reduce((m, q) => Math.min(m, of(q)), Infinity);
/** What a hand goes round (half as thick, and so far up and down from its middle; m), what lies flat against it, and what is held between the finger tips. */
const SIZE = {
  mug: { round: 0.0415, tall: 0.044 }, cone: { round: 0.031, tall: 0.05 }, candle: { round: 0.036, tall: 0.04 }, waffle: { flat: 0.0105, tall: 0.045, wide: 0.048 },
  ladle: { round: 0.006, tall: 0.05 }, skimmer: { round: 0.009, tall: 0.05 }, fork: { round: 0.01, tall: 0.05 }, shaker: { round: 0.032, tall: 0.05 },
  ball: { tips: 0.018 }, bauble: { tips: 0.004 },
};

for (const [who, all] of [['the guests', people.filter((d) => MARKET_PEOPLE[d.market].sells === undefined)], ['the sellers', people.filter((d) => MARKET_PEOPLE[d.market].sells !== undefined)]]) {
  test(`what ${who} hold is in their hands, whatever they do and whatever figure they are drawn as`, () => {
    const market = new MarketPeople(set, { tex: { image: { data }, userData: {} }, at: (r) => r * width }, lines, skins, KINDS, TALL);
    const seen = new Set(), v = new THREE.Vector3(), [x, y, z] = [0, 1, 2].map(() => new THREE.Vector3()), cm = (m) => (m * 100).toFixed(1);
    for (const d of all) {
      const kind = MARKET_PEOPLE[d.market].kind;
      let T = 100600 + d.market * 7;
      for (const [clip, from] of clips[kind]) for (let f = 0; f < 10; f++) for (const figure of figures[kind]) {
        T += 1.7; // each at another moment of eating, drinking and working
        for (const { thing, at, mid, hands } of held(market, d, figure, from + f, T)) {
          const what = `${thing}: person ${d.market} as ${figure.name}, ${clip} ${f}/10, ${T.toFixed(1)} s`, size = SIZE[thing];
          seen.add(`${figure.real} ${thing}`).add(d.id);
          if (size.tips) {
            const off = least(hands.flatMap((h) => h.tips), (q) => q.distanceTo(mid)) - size.tips;
            assert.ok(off < 0.01, `${cm(off)} cm from the finger tips, ${what}`);
            continue;
          }
          // The middle of the hand is behind the middle of the thing: seen along the way across the hand, within 2 cm.
          const hand = hands.sort((a, b) => a.mid.distanceTo(mid) - b.mid.distanceTo(mid))[0];
          v.subVectors(mid, hand.mid);
          const aside = Math.sqrt(v.lengthSq() - v.dot(hand.way) ** 2);
          assert.ok(aside < 0.02, `${cm(aside)} cm beside the hand, ${what}`);
          // And its skin is on it: no gap, and not in it either; the light ones' hands have few corners.
          at.extractBasis(x, y, z);
          const gap = least(hand.spots, (q) => {
            const up = v.subVectors(q, mid).dot(y);
            return Math.abs(up) > size.tall || Math.abs(v.dot(z)) > (size.wide ?? 1) ? 9 : size.flat ? Math.abs(v.dot(x)) - size.flat : Math.sqrt(Math.max(0, v.lengthSq() - up * up)) - size.round;
          });
          assert.ok(Math.abs(gap) < (figure.real ? 0.012 : 0.015), `the skin ${cm(gap)} cm off it, ${what}`);
        }
      }
    }
    for (const d of all) assert.ok(seen.has(d.id), `person ${d.market} never had anything`);
    for (const thing of who === 'the guests' ? ['mug', 'waffle', 'cone', 'ball'] : ['mug', 'waffle', 'cone', 'candle', 'ladle', 'skimmer', 'fork', 'shaker']) for (const real of [true, false]) assert.ok(seen.has(`${real} ${thing}`), `no ${thing} seen`);
  });
}

test('an elder’s stick: its handle in the right hand, its end on the ground where it was', () => {
  for (const [i, all] of figures.entries()) for (const figure of all) {
    if (KINDS[i] !== 'elder' || !figure.real) continue;
    const { index, attributes: { position, normal, uv1 } } = crowd.scene.getObjectByName(figure.name).geometry, foot = () => { let y = 9; for (let k = 0; k < position.count; k++) if (Math.round(uv1.getX(k)) === 13) y = Math.min(y, position.getY(k)); return y; };
    const was = foot(), before = position.array.slice();
    stickInHand(position, normal, uv1, index);
    assert.ok(Math.abs(foot() - was) < 0.002, `${figure.name}: the end on the ground`);
    const hand = figure.hands[1], moved = [], v = new THREE.Vector3();
    for (let k = 0; k < position.count; k++) {
      v.fromBufferAttribute(position, k);
      assert.ok([v.x, v.y, v.z].every(Number.isFinite));
      if (Math.hypot(v.x - before[k * 3], v.y - before[k * 3 + 1], v.z - before[k * 3 + 2]) > 1e-4) assert.equal(Math.round(uv1.getX(k)), 13, `${figure.name}: only the stick moves`);
      if (Math.round(uv1.getX(k)) === 13 && v.y > was + 0.6) moved.push(v.clone());
    }
    // The handle reaches past the hand on both sides, across the palm.
    const from = moved.map((q) => q.sub(hand.mid)), side = from.map((q) => q.dot(new THREE.Vector3(0.57, -0.04, 0.82)));
    assert.ok(Math.min(...side) < -0.03 && Math.max(...side) > 0.03, `${figure.name}: through the hand, ${side.map((q) => q.toFixed(3))}`);
    assert.ok(from.every((q) => Math.abs(q.dot(hand.way)) < 0.055), `${figure.name}: at the palm`);
  }
});
