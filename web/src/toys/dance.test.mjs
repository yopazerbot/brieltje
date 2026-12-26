// You dance at the party yourself, on a clock of our own: node --test src/toys/dance.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DanceFloor, DANCES } from '../../shared/danceFloor.mjs';
import { ALL, FLOOR, GUESTS, GuestClock, HOLD, onFloor } from '../../shared/partyGuests.mjs';
registerHooks({
  resolve(s, c, n) { try { return n(s, c); } catch (e) { if (s.startsWith('.')) return n(`${s}.ts`, c); throw e; } },
  load(url, c, n) { return url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) } : n(url, c); },
});
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window ??= globalThis, globalThis.addEventListener ??= () => {}, globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.document ??= { documentElement: { lang: 'en' }, querySelectorAll: () => [], dispatchEvent: () => true, addEventListener() {} };
let T = 1e6;
performance.now = () => T;
const read = (path) => readFileSync(new URL(`../../public/models/${path}`, import.meta.url));
globalThis.fetch = async (url) => ({ ok: url === '/models/dances.bin', arrayBuffer: async () => { const f = read('dances.bin'); return f.buffer.slice(f.byteOffset, f.byteOffset + f.length); } });
const { partyPeople } = await import('../world/partyPeople.ts'), { DanceSpot } = await import('./dance.ts');

/** A player's figure as net/swat.ts puts it together, without its pictures. */
async function figure() {
  const b = read('player.glb'), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n));
  for (const k of ['images', 'textures', 'samplers', 'materials']) delete j[k];
  for (const m of j.meshes) for (const p of m.primitives) delete p.material;
  const head = Buffer.from(JSON.stringify(j)), pad = Buffer.concat([head, Buffer.alloc(-head.length & 3, 32)]), out = Buffer.concat([b.subarray(0, 20), pad, b.subarray(20 + n)]);
  out.writeUInt32LE(out.length, 8), out.writeUInt32LE(pad.length, 12);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.length), ''), root = new THREE.Group();
  let skin;
  scene.traverse((o) => { if (o.isSkinnedMesh && !/_(mid|far)$/.test(o.name)) skin ??= o; });
  skin.name = 'SwatFigure';
  scene.rotation.y = Math.PI;
  root.add(scene);
  root.updateMatrixWorld(true);
  return root;
}
const NONE = { moveX: 0, moveY: 0, jumpPressed: false, jumpHeld: false, downHeld: false, sprint: false, fireHeld: false, aimHeld: false, digits: 0, digitsPressed: 0 };
const JUMP = { jumpPressed: true }, digit = (n) => ({ digitsPressed: 1 << n });
/** A hall with a party that began `ms` ago, and you on its floor. */
async function hall({ together = false, eyes = false, sway = 1, ms = ALL + 5000 } = {}) {
  T += 1e6;
  partyPeople.clear();
  partyPeople.hear({ at: 'sparrenhof-party', s: { p: [], ms, g: [Math.min(ms, ALL), 0] } }, together);
  const sent = [], how = { together, eyes, sway };
  const spot = new DanceSpot({ me: () => (together ? 'ann' : ''), together: () => how.together, send: (m) => sent.push(m), eyes: () => how.eyes, sway: () => how.sway });
  partyPeople.step(FLOOR.x, FLOOR.z);
  spot.update(0.01);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(spot.shut, false, 'the dances are in');
  const p = { x: FLOOR.x + 0.8, z: FLOOR.z - 0.6, feet: FLOOR.floor, yaw: 0.3, pitch: 0, vx: 0, vy: 0, vz: 0, floor: FLOOR.floor }, root = await figure();
  let held = null;
  /** One picture, as the game has it: you, your figure, the rest. */
  const go = (input = {}, dt = 1 / 60) => {
    T += dt * 1000;
    partyPeople.step(p.x, p.z);
    if (spot.on) held = spot.step(p, dt, { ...NONE, ...input });
    spot.mine?.body(root, 1);
    spot.update(dt);
    return held;
  };
  return { spot, sent, how, p, root, go, run: (s, input) => { for (let i = 0; i < s * 60; i++) go(input); return held; } };
}
const party = (on) => partyPeople.hear({ at: 'sparrenhof-party', s: { p: [], ms: on ? 40_000 : -1, g: [ALL, on ? 0 : HOLD] } }, false);

test('alone: a guest comes to face you, jump and the number keys give another dance, walking on ends it', async () => {
  const { spot, p, go, run, sent } = await hall();
  assert.equal(spot.shut, false);
  assert.equal(spot.offer(), 'play');
  spot.join(p);
  assert.ok(spot.on && spot.mine);
  run(2.5);
  const c = partyPeople.called.find((o) => o);
  assert.ok(c && Math.abs(Math.hypot(c.x - p.x, c.z - p.z) - 1.3) < 0.02);
  assert.ok(Math.cos(spot.mine.yaw - Math.atan2(p.x - c.x, p.z - c.z)) > 0.97, 'you turn to them');
  assert.equal(c.d, 0);
  go(JUMP);
  assert.equal(partyPeople.called.find((o) => o).d, 1);
  run(0.6);
  go(digit(8));
  assert.equal(partyPeople.called.find((o) => o).d, 7);
  run(0.6);
  go(digit(9)), go(digit(0));
  assert.equal(partyPeople.called.find((o) => o).d, 7, 'there are eight');
  go(JUMP);
  run(0.6);
  assert.equal(partyPeople.called.find((o) => o).d, 0, 'and round again');
  run(1, { moveY: 1 });
  assert.equal(spot.on, false);
  assert.equal(partyPeople.called.find((o) => o), undefined, 'the guest goes back to the ring');
  assert.equal(sent.length, 0, 'alone nothing leaves the page');
});

test('the key you came walking with doesn’t end it, nor does a touch of the stick', async () => {
  const { spot, p, run } = await hall();
  spot.join(p);
  run(1, { moveY: 1 });
  assert.ok(spot.on, 'still held from before');
  run(0.3);
  run(1, { moveX: 0.3 });
  run(0.08, { moveX: 1 });
  assert.ok(spot.on);
  run(0.2, { moveX: -1 });
  assert.equal(spot.on, false);
});

test('the band stops: you applaud, then you are free; no party, nothing to join', async () => {
  const { spot, p, go, run } = await hall();
  spot.join(p);
  run(2);
  party(false);
  assert.ok(spot.shut);
  run(HOLD / 1000 - 0.5);
  assert.ok(spot.on);
  assert.ok(spot.who.get('you').steps.act.clip.name.startsWith('applaud'));
  run(0.8);
  assert.equal(spot.on, false);
  assert.ok(go().done);
});

test('your figure: in any dance and from one to the next, however fast you choose, no joint jumps and the feet stay on the floor', async () => {
  const { spot, p, root, go } = await hall();
  spot.join(p);
  const names = ['Body', 'Chest', 'Head', 'LowerArmL', 'LowerArmR', 'WristL', 'WristR', 'FootL', 'FootR', 'LowerLegL', 'LowerLegR'], bones = names.map((n) => root.getObjectByName(n)), v = new THREE.Vector3();
  let was = null;
  for (let i = 0; i < 60 * 40; i++) {
    // At rest in between, then five in a second.
    go(i % 300 > 240 && i % 12 === 0 ? JUMP : {});
    const at = bones.map((b) => b.getWorldPosition(v).toArray());
    names.forEach((n, k) => {
      if (was && i > 2) { // (into the first one the pose they had goes over: net/swat.ts)
        const speed = Math.hypot(...at[k].map((x, a) => x - was[k][a])) * 60;
        assert.ok(speed < (/Wrist/.test(n) ? 9 : /Arm|Foot|Leg/.test(n) ? 7.5 : 4), `${n} at ${speed.toFixed(1)} m/s after ${(i / 60).toFixed(2)} s`);
      }
      if (n.startsWith('Foot')) assert.ok(at[k][1] > 0.05, `${n} in the floor`);
    });
    was = at;
  }
});

test('out of your own eyes they go along with your head, never far and never in a jerk; not at all without Camera movement', async () => {
  for (const sway of [1, 0]) {
    const { spot, p, go, how } = await hall({ eyes: true, sway });
    spot.join(p);
    go(digit(7));
    let was = null, most = 0;
    for (let i = 0; i < 60 * 12; i++) {
      p.yaw += 0.01; // looking round
      const { eye } = go();
      most = Math.max(most, Math.hypot(eye[0], eye[2]), Math.abs(eye[1] - 1.65));
      if (was) assert.ok(Math.hypot(...eye.map((x, k) => x - was[k])) * 60 < 1.5, `eyes at ${(Math.hypot(...eye.map((x, k) => x - was[k])) * 60).toFixed(2)} m/s`);
      if (i > 90) assert.ok(Math.abs(Math.atan2(Math.sin(spot.mine.yaw - p.yaw), Math.cos(spot.mine.yaw - p.yaw))) < 1.25, 'your shoulders come along');
      was = eye;
    }
    assert.ok(sway ? most > 0.03 && most < 0.36 : most < 1e-6, `${most}`);
    assert.equal(spot.mine.hidden, 'head');
    assert.equal(spot.film.w, sway ? 1 : 0, 'your own arms are there to see');
    how.eyes = false;
    for (let i = 0; i < 60; i++) go();
    assert.equal(spot.film.w, 0);
    assert.equal(spot.mine.hidden, false);
  }
});

test('together: the page asks and says no more than that, half a second between two dances; the last one you chose is the one they hear', async () => {
  const { spot, p, sent, go, run } = await hall({ together: true });
  const server = new DanceFloor(Object.assign(new GuestClock(), {})), tell = () => { const m = { at: FLOOR.id, s: server.state() }; partyPeople.hear(m), spot.hear(m); };
  server.guests.set(true, ALL, 0, T);
  spot.join(p);
  assert.deepEqual(sent, [{ t: 'toy', at: FLOOR.id, do: 'join', d: 0 }]);
  assert.ok(server.join('ann', 0, p, T) && server.join('ben', 3, { x: FLOOR.x - 2, z: FLOOR.z + 2, yaw: 0 }, T));
  tell();
  assert.equal(spot.offer(), 'play');
  for (let i = 0; i < 6; i++) go(JUMP), go();
  run(0.6);
  assert.deepEqual(sent.slice(1), [{ t: 'toy', at: FLOOR.id, do: 'dance', d: 1 }, { t: 'toy', at: FLOOR.id, do: 'dance', d: 6 }]);
  // Ben's figure dances where he is, and not when he has walked off or stands on the roof.
  const ben = spot.other('ben', FLOOR.x - 2, FLOOR.z + 2, FLOOR.floor);
  assert.equal(typeof ben.body, 'function');
  assert.equal(spot.other('ben', FLOOR.x + 2, FLOOR.z + 2, FLOOR.floor), null);
  assert.equal(spot.other('ben', FLOOR.x - 2, FLOOR.z + 2, FLOOR.floor + 4), null);
  assert.equal(spot.other('ann', p.x, p.z, FLOOR.floor), null, 'yours is not another’s');
  server.leave('ben');
  tell();
  assert.equal(spot.other('ben', FLOOR.x - 2, FLOOR.z + 2, FLOOR.floor), null);
  assert.ok(spot.on);
  // The server takes you off the floor: you are off it.
  server.leave('ann');
  tell();
  assert.equal(spot.on, false);
});

test('together: not let in, you are free again; a friend who danced applauds too', async () => {
  const a = await hall({ together: true });
  a.spot.join(a.p);
  a.run(1.2);
  assert.ok(a.spot.on);
  a.run(0.5);
  assert.equal(a.spot.on, false);
  const b = await hall({ together: true });
  b.spot.hear({ s: { p: [['ben', 2, 67700, 95800, 0, 0, -1, 0, 0]] } });
  b.go();
  party(false);
  b.spot.hear({ s: { p: [] } });
  b.run(1);
  assert.ok(b.spot.who.get('ben').steps.act.clip.name.startsWith('applaud'));
  b.run(4);
  assert.equal(b.spot.who.size, 0);
});

test('what is no list of dancers changes nothing', async () => {
  const { spot, go } = await hall({ together: true });
  for (const s of [null, undefined, 5, {}, { p: 'x' }, { p: [null, 5, 'x', [], [1, 2], ['a', 99, 1, 1, 0, 0, 0, 0, 0], ['a', 1, NaN, 1, 0, 0, 0, 0, 0], ['a', 1.5, 1, 1, 0, 0, 0, 0, 0], ['a', '1', 1, 1, 0, 0, 0, 0, 0]] }]) spot.hear({ s });
  go();
  assert.equal(spot.who.size, 0);
  spot.hear({ s: { p: Array.from({ length: 500 }, (_, i) => [`p${i}`, 1, 67700, 95800, 0, 0, -1, 0, 0]) } });
  assert.equal(spot.who.size, 12);
  assert.equal(spot.offer(), 'full');
  assert.ok(GUESTS.length === 12 && onFloor(FLOOR.x, FLOOR.z, 0.5) && DANCES === 8);
});
