// A villager up against something (Santa's reindeer, a parked car) comes to a stand within a step, and sets off again when it
// is gone: node --test src/world/villagerHeldUp.test.mjs. (26 Dec 2026: they stood there in mid-stride, one foot in the air,
// for as long as they were held up: their walk goes by the ground they cover, and they still meant to walk.)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildVillagers } from '../../shared/villagers.mjs';

registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) {
    if (url.endsWith('.json')) return { format: 'json', shortCircuit: true, source: readFileSync(new URL(url), 'utf8') };
    return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }).replaceAll('import.meta.env', '({ BASE_URL: "/", DEV: false })') } : n(url, c);
  },
});
// The page, as far as the villagers' modules look at it while they load.
const thing = () => new Proxy(function () {}, { get: (t, k) => (k === 'style' || k === 'dataset' ? {} : k === 'getContext' ? () => null : k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : () => thing()), set: () => true });
globalThis.window ??= globalThis, globalThis.self ??= globalThis, globalThis.addEventListener ??= () => {}, globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }, globalThis.location ??= { search: '', hash: '', href: 'http://localhost/', pathname: '/' };
globalThis.document ??= { hidden: false, documentElement: { lang: '', style: {}, dataset: {}, classList: { add() {}, toggle() {}, remove() {} } }, body: thing(), createElement: thing, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
const { Villagers } = await import('./villagers.ts');

/** A model without its pictures, which Node can't open. */
function model(path) {
  const b = readFileSync(new URL(path, import.meta.url)), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete j[k];
  for (const m of j.meshes) for (const p of m.primitives) delete p.material;
  const head = Buffer.from(JSON.stringify(j)), pad = Buffer.concat([head, Buffer.alloc(-head.length & 3, 32)]), out = Buffer.concat([b.subarray(0, 20), pad, b.subarray(20 + n)]);
  out.writeUInt32LE(out.length, 8), out.writeUInt32LE(pad.length, 12);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), '');
}
/** Something across their way at x = `wall` (none: Infinity). */
let wall = Infinity;
const me = Object.assign(Object.create(Villagers.prototype), {
  kinds: [], fars: [], group: new THREE.Group(), downs: new Map(), paints: new Map(), crowdBase: null, palTex: new THREE.DataTexture(new Uint8Array(4), 1, 1),
  clock: 0, pictures: 0, carSpeed: [], active: new Map(), want: true, cheap: () => true, reach: () => 100, seen: () => true, out: () => true, floor: () => 0, ground: () => 0,
  world: { groundAt: () => 0, resolve: (p) => { p.x = Math.min(p.x, wall); } },
});
me.build(await model('../../public/models/villagers.glb'), await model('../../public/models/dogs.glb'));

test('a villager who is held up finishes the step and stands, and goes on when the way is free', () => {
  const set = buildVillagers(JSON.parse(readFileSync(new URL('../data/villagers.json', import.meta.url))));
  const dt = 1 / 60, eye = new THREE.Vector3(0, 1.6, 3), look = new THREE.Vector3(0, 0, -1), said = [];
  for (const near of [true, false]) for (const kind of [...new Set(set.list.map((d) => d.kind))]) {
    const def = set.list.find((d) => d.kind === kind && !d.jog && !d.lead && d.role !== 'follow'), clips = me.kinds[kind]?.clips;
    if (!def || !clips?.has('Walk')) continue;
    for (const pace of [0.8, 1.35]) {
      const v = {
        id: def.id, def, kind, x: 0, y: 0, z: 0, yaw: -Math.PI / 2, scale: 1, ground: 0, gx: 0, gz: 0, speed: pace, sit: false, talk: false, road: false, placed: true, still: 0, groundAt: 0, clip: 'Idle', time: 0, from: '', fromTime: 0,
        fromGo: 0, blend: 1, once: '', onceEnd: 0, fade: 1, pal: 0, flags: 0, waved: 1e9, holdUntil: 0, avoid: 0, roomX: 0, roomZ: 0, dodgeUntil: 0, dodgeX: 0, dodgeZ: 0, downAt: -1, fallX: 0, fallZ: 1, limp: null, rowA: 0, rowB: 0, rowMix: 0,
        away: false, fright: null, backAt: -1, cried: -1e9, hopAt: -1e9, topWas: null, stop: 0, since: 0, drawn: false, dist: 5, pk: false,
      };
      const goes = () => (clips.get(v.clip)?.dist ?? 0) > 0;
      let held = 0, wavers = 0, was = false, off = NaN;
      for (let i = 0; i < 60 * 9; i++) {
        const t = i * dt, on = t < 3 ? t : t < 6 ? 3 : t - 3;
        wall = t < 3 ? Infinity : t < 6 ? pace * 3 - 0.02 : Infinity;
        me.clock = t;
        me.pictures = i;
        me.step(v, { here: true, x: pace * (t < 3 ? t : Math.min(t, 3.4) + Math.max(0, t - 6)), z: 0, yaw: -Math.PI / 2, hx: 1, hz: 0, speed: pace, sit: false, talk: false, road: false, on }, dt, dt, t, eye, look, null, [], near);
        if (t > 1 && t < 3) assert.ok(goes(), `kind ${kind}: on their way they walk (${v.clip})`);
        if (t > 3 && t < 6) {
          if (goes()) held = t - 3;
          if (goes() && !was && t > 3.1) wavers++;
        }
        if (t > 6 && goes() && Number.isNaN(off)) off = t - 6;
        was = goes();
      }
      const all = `kind ${kind} at ${pace} m/s, ${near ? 'near' : 'further off'}: held up, still in their stride for ${held.toFixed(2)} s, walking again ${off.toFixed(2)} s after`;
      said.push(all);
      assert.ok(held < (near ? 0.45 : 1) && !wavers, all);
      assert.ok(off < 0.5, all);
    }
  }
  if (process.env.SAY) console.log(said.join('\n'));
  assert.ok(said.length >= 12, `${said.length} kinds and paces`);
});

test('further off everyone meets what stands in their way in every third picture, however many there are a second', () => {
  // (27 Dec 2026: whose turn it was went by the clock. At 20 pictures a second or fewer one in three never had a turn, and
  // walked on through a parked car.)
  const set = buildVillagers(JSON.parse(readFileSync(new URL('../data/villagers.json', import.meta.url))));
  const eye = new THREE.Vector3(1000, 1.6, 0), look = new THREE.Vector3(0, 0, -1);
  for (const rate of [20, 30, 60, 144]) {
    const people = set.list.slice(0, 12).map((def) => ({ id: def.id, def, kind: def.kind, x: 0, y: 0, z: 0 })), meets = new Map(people.map((v) => [v.id, 0]));
    const all = Object.assign(Object.create(me), {
      set, boneTex: {}, shown: 1, clock: 0, pictures: 0, scanAt: Infinity, lastT: 0, offset: 0, order: people, active: new Map(people.map((v) => [v.id, v])),
      makeRoom() {}, carSpeeds() {}, draw() {}, step(v, _p, _dt, _real, _t, _eye, _look, _me, _cars, near) { this.who = v, this.move(v, 0.02, 0, near); },
      world: { resolve: () => meets.set(all.who.id, meets.get(all.who.id) + 1) },
    });
    for (let i = 0; i < 90; i++) all.update(1 / rate, eye, look, null, []);
    const turns = [...meets.values()];
    assert.ok(turns.every((n) => n === 30), `${rate} pictures a second: ${turns} times in 90 pictures`);
  }
});

test('villagers whose model did not come are fetched again half a minute later, and not before', async (t) => {
  let at = 1e6, asked = 0;
  t.mock.method(performance, 'now', () => at);
  t.mock.method(console, 'warn', () => {});
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async (url) => {
    if (String(url).includes('villagers')) asked++;
    throw new Error('no connection');
  });
  const v = Object.assign(Object.create(Villagers.prototype), { want: false, ready: null, failedAt: -Infinity });
  assert.equal(await v.preload(), false, 'the start goes on without them');
  const pictures = async (n) => {
    for (let i = 0; i < n; i++) {
      v.setActive(true);
      await new Promise((r) => setImmediate(r));
    }
  };
  await pictures(20);
  assert.equal(asked, 1, 'not every picture again');
  at += 31_000;
  await pictures(20);
  assert.equal(asked, 2);
  at += 31_000;
  v.setActive(false);
  assert.equal(asked, 2, 'nor while they stay away');
});
