// A party's guests as the page moves them, a whole evening of it on a clock of our own: node --test src/world/partyCrowd.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DanceFloor, DANCES } from '../../shared/danceFloor.mjs';
import { ALL, FLOOR, GUESTS, HOLD } from '../../shared/partyGuests.mjs';
import { PARTY_MS } from '../../shared/party.mjs';
import { buildVillagers, dice, villagerPose } from '../../shared/villagers.mjs';
registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) { return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) } : n(url, c); },
});
let T = 0;
performance.now = () => T;
const { partyPeople } = await import('./partyPeople.ts'), { PartyCrowd } = await import('./partyCrowd.ts'), { moveOf, partnerOf, YOURS } = await import('./partyMoves.ts');
const { Dances } = await import('./dances.ts'), { barsIn } = await import('../toys/partyTune.ts');

const KINDS = ['man', 'woman', 'elder', 'teen', 'child'], TALL = [1.79, 1.67, 1.66, 1.71, 1.18];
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
const file = read('../../public/models/dances.bin'), dances = new Dances(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const set = buildVillagers(JSON.parse(read('../data/villagers.json')));
partyPeople.know(set);

// The picture of bones as world/villagers.ts makes it, with how each kind sits and stands, then a row for each guest.
const village = await model('../../public/models/villagers.glb'), mixer = new THREE.AnimationMixer(village.scene), rows = [];
const skins = KINDS.map((k) => { let m; village.scene.getObjectByName(`vil_${k}`).traverse((o) => { if (o.isSkinnedMesh && !/_(mid|far)$/.test(o.name)) m ??= o; }); return m; });
const width = Math.max(...skins.map((s) => s.skeleton.bones.length)) * 12;
const own = KINDS.map((k, i) => Object.fromEntries(['Sit', 'Idle'].map((name) => {
  const action = mixer.clipAction(village.animations.find((c) => c.name === `${k}_${name}`)).reset().play(), line = new Float32Array(width), { bones, boneInverses } = skins[i].skeleton;
  mixer.setTime(0);
  village.scene.updateMatrixWorld(true);
  bones.forEach((b, j) => { const e = new THREE.Matrix4().multiplyMatrices(b.matrixWorld, boneInverses[j]).elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) line[j * 12 + r * 4 + c] = e[c * 4 + r]; });
  action.stop();
  return [name, rows.push(line) - 1];
})));
const data = new Uint16Array(width * (rows.length + GUESTS.length));
rows.forEach((l, r) => l.forEach((v, i) => (data[r * width + i] = THREE.DataUtils.toHalfFloat(v))));
const crowd = new PartyCrowd(dances, { tex: { image: { data }, userData: {} }, at: (r) => r * width }, GUESTS.map((_, i) => rows.length + i), own.map((o) => o.Sit), skins, KINDS, TALL);
const rests = skins.map((s) => s.skeleton.boneInverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m.clone().invert())));
const names = KINDS.map((k, i) => skins[i].skeleton.bones.map((b) => b.name.slice(k.length + 1)));

const people = set.list.flatMap((d) => {
  const g = d.role === 'sit' && d.cafe ? GUESTS.find((o) => o.seat[0] === d.pts[0] && o.seat[1] === d.pts[1]) : null;
  return g ? [{ d, g, kind: d.kind, scale: d.kind === 4 ? 0.9 + dice(d.seed)() * 0.18 : 0.95 + dice(d.seed)() * 0.1, x: 0, z: 0, yaw: 0, speed: 0, row: -1, a: null }] : [];
}).sort((a, b) => a.g.id - b.g.id);
const p = {}, f = THREE.DataUtils.fromHalfFloat;
/** What the server says of the switch. */
const says = (on, since = 0) => partyPeople.hear({ at: 'sparrenhof-party', s: { p: [], ms: on ? T - since : -1, g: [partyPeople.clock.at(T), on ? 0 : HOLD] } });
/** On to `ms`: everybody where they are and in the pose they have. */
function go(ms) {
  const dt = Math.max(0.001, (ms - T) / 1000);
  T = ms;
  partyPeople.step(FLOOR.x, FLOOR.z);
  crowd.begin(dt);
  for (const v of people) {
    villagerPose(set, v.d.id, 1.8e9 + ms / 1000, p);
    v.a = partyPeople.place(v.d.id, p);
    v.speed = v.x ? Math.hypot(p.x - v.x, p.z - v.z) / dt : 0;
    if (v.speed > 5) v.speed = 0; // called to somebody: put there at once here, in the village they walk
    v.yaw += Math.atan2(Math.sin(p.yaw - v.yaw), Math.cos(p.yaw - v.yaw)) * (v.a ? Math.min(1, dt * 6) : 1);
    Object.assign(v, { x: p.x, z: p.z, sit: p.sit });
    const o = own[v.kind][v.sit && !(v.a?.rise > 0.5) ? 'Sit' : 'Idle'];
    v.row = v.a ? crowd.person(v, v.a, o, o, 0, true) : -1;
  }
  crowd.end();
}
/** Somebody's joints in the world, by name; null while they walk or sit as any villager. */
function joints(v) {
  if (v.row < 0) return null;
  const out = {}, c = Math.cos(v.yaw) * v.scale, s = Math.sin(v.yaw) * v.scale;
  names[v.kind].forEach((b, i) => {
    const r = rests[v.kind][i], o = v.row * width + i * 12, [x, y, z] = [0, 4, 8].map((k) => f(data[o + k]) * r.x + f(data[o + k + 1]) * r.y + f(data[o + k + 2]) * r.z + f(data[o + k + 3]));
    out[b] = [v.x + x * c + z * s, y * v.scale, v.z - x * s + z * c];
  });
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (x) => Math.max(0, Math.min(1, x));
/** How far apart two lines are. */
function gap(a, b, c, d) {
  const u = sub(b, a), v = sub(d, c), r = sub(a, c), A = dot(u, u), E = dot(v, v), F = dot(v, r), C = dot(u, r), B = dot(u, v), den = A * E - B * B;
  let s = den > 1e-9 ? unit((B * F - C * E) / den) : 0, t = (B * s + F) / E;
  if (t < 0) (t = 0), (s = unit(-C / A));
  else if (t > 1) (t = 1), (s = unit((B - C) / A));
  return Math.hypot(...[0, 1, 2].map((i) => a[i] + u[i] * s - c[i] - v[i] * t));
}
const LIMBS = [['Hips', 'Neck', 0.15], ['Neck', 'Head', 0.1], ...['L', 'R'].flatMap((s) => [[`UpperArm${s}`, `LowerArm${s}`, 0.05], [`LowerArm${s}`, `Hand${s}`, 0.045], [`UpperLeg${s}`, `LowerLeg${s}`, 0.075], [`LowerLeg${s}`, `Foot${s}`, 0.06]])];
/** A body as thick lines, the forearms on over the hands. */
function thick(v, j) {
  const k = v.kind === 4 ? 0.66 : 1;
  return LIMBS.map(([a, b, r]) => {
    let to = j[b];
    if (b.startsWith('Hand')) { const d = sub(to, j[a]), l = Math.hypot(...d); to = to.map((x, i) => x + (d[i] / l) * 0.13 * k); }
    return [j[a], to, r * k];
  });
}

test('the switch goes over: up from table, dancing, applause and back, and no arm or leg ever jumps', () => {
  T = 1e6;
  says(true, T);
  const start = T, was = new Map(), seen = people.map(() => new Set()), DT = 1000 / 60, stop = 64_000;
  let off = false, close = 0;
  for (let ms = 0; ms < stop + HOLD + ALL + 500; ms += DT) {
    if (ms >= stop && !off) says(false), (off = true);
    go(start + ms);
    const at = people.map((v) => joints(v));
    people.forEach((v, i) => {
      const { a } = v, j = at[i];
      seen[i].add(!a ? 'table' : a.rise >= 0 ? (off ? 'down' : 'up') : !a.there ? 'walk' : a.dances ? 'dance' : a.thanks >= 0 ? 'thanks' : 'waits');
      if (a?.there && ms > ALL + 1500 && ms < stop + HOLD) assert.ok(j, `guest ${v.g.id} stands about at ${(ms / 1000).toFixed(1)} s`);
      const old = was.get(i);
      if (j && old) {
        for (const b in j) {
          const speed = Math.hypot(...sub(j[b], old[b])) / (DT / 1000), most = /Hand/.test(b) ? 9 : /LowerArm|Foot|Toe/.test(b) ? 7 : 4;
          assert.ok(speed < most, `guest ${v.g.id}: ${b} at ${speed.toFixed(1)} m/s, ${(ms / 1000).toFixed(2)} s into it`);
        }
        for (const s of ['L', 'R']) assert.ok(j[`Foot${s}`][1] > 0.03, `guest ${v.g.id}: a foot in the floor at ${(ms / 1000).toFixed(2)} s`);
      }
      was.set(i, j);
    });
    // Nobody's arm in another: looked at five times a second.
    if (Math.floor(ms / 200) === Math.floor((ms - DT) / 200)) continue;
    const bodies = at.map((j, i) => j && thick(people[i], j));
    for (let i = 0; i < 12; i++) for (let k = i + 1; k < 12; k++) {
      if (!bodies[i] || !bodies[k] || Math.hypot(people[i].x - people[k].x, people[i].z - people[k].z) > 2) continue;
      for (const [a, b, r] of bodies[i]) for (const [c, d, q] of bodies[k]) {
        const free = gap(a, b, c, d) - r - q;
        assert.ok(free > -0.02, `guests ${i} and ${k} touch at ${(ms / 1000).toFixed(1)} s`);
        if (free < 0.15) close++;
      }
    }
  }
  for (const s of seen) for (const what of ['up', 'walk', 'dance', 'thanks', 'down', 'table']) assert.ok(s.has(what), what);
  assert.ok(close < 40, `${close} near misses`);
  assert.equal(partyPeople.on, false);
});

test('on the chair their hips are where the villagers’ own way of sitting has them, and up beside it they stand at their side of it', () => {
  T = 3e6;
  says(true, T);
  for (const g of GUESTS) {
    for (const [ms, sits] of [[g.start * 1000 + 420, true], [g.start * 1000 + 3390, false]]) {
      const start = 3e6 + g.id * 1e5;
      T = start;
      partyPeople.clear();
      says(true, T);
      for (let t = g.start * 1000 - 100; t < ms; t += 1000 / 60) go(start + t);
      const v = people[g.id], j = joints(v), [x, z] = sits ? g.seat : g.side;
      assert.ok(Math.hypot(j.Hips[0] - x, j.Hips[2] - z) < 0.09, `guest ${g.id}, ${sits ? 'on' : 'beside'} the chair: ${Math.hypot(j.Hips[0] - x, j.Hips[2] - z).toFixed(2)} m off`);
      if (sits) assert.ok(j.Hips[1] / v.scale > 0.5 && j.Hips[1] / v.scale < 0.6, `guest ${g.id}: hips ${j.Hips[1].toFixed(2)} m high`);
    }
  }
  partyPeople.clear();
});

test('everybody dances in their own way: no two do the same at the same moment of it, all evening, by winter and by summer', () => {
  for (const winter of [false, true]) {
    let claps = 0;
    for (let bar = 0; bar < barsIn(winter); bar++) {
      const now = GUESTS.map((g) => moveOf(g.id, bar, winter)), seen = new Set();
      for (const m of now) {
        const clip = dances.clip(m.clip), at = `${m.clip} ${(bar + m.shift) % (clip.n / dances.per / dances.bar)} ${m.flip}`;
        assert.ok(clip.kind === 'beat' && (!m.hands || dances.clip(m.hands).kind === 'clap'));
        if (!m.hands) assert.ok(!seen.has(at), `two at once: ${at} in bar ${bar}`), seen.add(at);
        else claps++;
      }
    }
    assert.ok(claps > 12 * 6, 'they clap along now and then');
  }
});

test('the dances there are to choose from all exist, and whoever comes to dance with you does as you do, in a mirror', () => {
  assert.equal(YOURS.length, DANCES);
  for (let d = 0; d < DANCES; d++) for (const g of GUESTS) {
    const m = partnerOf(g.id, d);
    assert.equal(m.clip, YOURS[d][0]);
    assert.equal(dances.clip(m.clip).kind, 'beat');
    assert.ok(m.flip && m.shift % (dances.clip(m.clip).n / dances.per / dances.bar) !== 0);
  }
});

test('somebody dances themselves: a guest leaves the ring, comes to stand before them and faces them, until they stop', () => {
  T = 5e6;
  says(true, T);
  const start = T;
  for (let ms = 0; ms < ALL + 2000; ms += 100) go(start + ms);
  const floor = new DanceFloor(partyPeople.clock), at = { x: FLOOR.x + 1, z: FLOOR.z, yaw: 0.4 };
  assert.ok(floor.join('you', 2, at, T));
  const [, d, , , , , id, x, z] = floor.state().p[0];
  partyPeople.hear({ at: FLOOR.id, s: floor.state() });
  go(T + 100);
  const v = people[id];
  assert.equal(v.a.with.who, 'you');
  assert.ok(Math.hypot(v.x - x / 100, v.z - z / 100) < 1e-6);
  const to = Math.atan2(at.x - v.x, at.z - v.z);
  assert.ok(Math.cos(p.yaw = v.a.yaw - to) > 0.999);
  go(T + 100);
  assert.equal(crowd.doing[id].act.clip.name, YOURS[d][0]);
  partyPeople.hear({ at: FLOOR.id, s: { p: [] } });
  go(T + 100);
  assert.equal(v.a.with, null);
  assert.ok(Math.hypot(v.x - v.g.at[0], v.z - v.g.at[1]) < 1e-6);
  partyPeople.clear();
});

test('what is no message of a party changes nothing, and out of earshot all of them are at table', () => {
  T = 7e6;
  for (const s of [null, undefined, 5, {}, { ms: 'x', g: [1, 2] }, { ms: 5 }, { ms: 5, g: 'no' }]) partyPeople.hear({ at: 'sparrenhof-party', s });
  go(T + 50);
  assert.equal(partyPeople.on, false);
  for (const q of [null, 'x', [1], [['a', 1, 2, 3, 4, 5, 99, 1, 1]], [['a', 1, 'x', 3, 4, 5, 0, 1, 1]], [[5, 1, 2, 3, 4, 5, 0, 1, 1]]]) partyPeople.hear({ at: FLOOR.id, s: { p: q } });
  partyPeople.hear({ at: 'sparrenhof-party', s: { ms: 1e12, g: [Infinity, -5] } }); // numbers no party has: its own bounds hold
  go(T + 50);
  assert.ok(people.every((v) => Number.isFinite(v.x) && Number.isFinite(v.z)));
  partyPeople.clear();
  says(true, T);
  for (let i = 0; i < 100; i++) go(T + 100);
  assert.equal(partyPeople.on, true);
  partyPeople.step(FLOOR.x + 60, FLOOR.z);
  assert.equal(partyPeople.on, false);
  assert.ok(PARTY_MS > ALL * 3);
});
