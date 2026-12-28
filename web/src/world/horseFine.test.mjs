// The finer horse in the herd (world/horseFine.ts, world/horses.ts): only where it is asked for, the rider on it with a rein in
// each fist, its hooves on the ground, and drawn as fine as it is near.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    // (its pictures need a page and a graphics chip)
    if (specifier === './textureFiles') return { url: 'data:text/javascript,export const loadFile = (url) => (globalThis.asked.push(url), { texture: { image: {} }, ready: Promise.resolve(true) });', shortCircuit: true };
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${fs.readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(fs.readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
    return next(url, context);
  },
});
const nothing = () => new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4) : nothing()),
  set: () => true, apply: nothing, construct: nothing,
});
globalThis.asked = [];
Object.assign(globalThis, {
  window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
  requestAnimationFrame: (f) => setTimeout(f, 0), MessageChannel: undefined, // (an open channel would keep Node waiting)
  Image: class { addEventListener() {} },
  Request: class { constructor(url) { this.url = url; } },
  ProgressEvent: class {},
  fetch: async (r) => {
    asked.push(String(r.url ?? r));
    const file = new URL(`../../public${String(r.url ?? r)}`, import.meta.url);
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('', { status: 404 });
  },
});
const THREE = await import('three');
const { bodyReady, buildSwat } = await import('../net/swat.ts');
const { Horses } = await import('./horses.ts');
const { horseModel } = await import('./horseModel.ts');
const { sound } = await import('../sound.ts');
sound.context = () => null;
await horseModel();
await bodyReady(0);

const dt = 1 / 60, chip = {}; // (a renderer: here only a word for "Medium and up")
const world = { groundAt: () => ({ y: 0, mat: 'grass' }), boxInBounds: () => true, onRamp: () => false, boxFree: () => true, setMoving() {} };
const cm = (m) => `${(m * 100).toFixed(1)} cm`;
const mesh = (h, name) => h.fine.model.getObjectByName(`horse_${name}`);

/** The herd with its finer horses in (those near you), and the eye `far` from horse `one`: the meadow's three, or the jumping course's four. */
async function herd(far = 3, one = 0) {
  const horses = new Horses(world), eye = new THREE.Vector3(), h = horses.horses[one], near = one ? horses.horses.slice(3) : horses.horses.slice(0, 3);
  const step = (d = far) => (eye.set(h.x + d, 1.2, h.z), horses.update(dt, eye, chip));
  await new Promise((r) => setTimeout(r, 0));
  for (let i = 0; i < 400 && !near.every((q) => q.fine); i++) step(), await new Promise((r) => setTimeout(r, 5));
  assert.ok(near.every((q) => q.fine), 'they are in');
  horses.setClock(1000); // the meadow's go by the clock: grazing now, however long the tests have run
  step();
  /** Left where it is, its head down in the grass or up: the herd goes by the clock. */
  const stay = (grazes) => {
    Object.assign(h.state, { rider: null, parked: true, x: h.x, z: h.z, yaw: h.yaw });
    Object.defineProperty(horses, 'now', { value: ((grazes ? 1 : -1) * Math.PI) / 2 / 0.07, configurable: true });
    for (let i = 0; i < 150; i++) step();
    assert.ok(Math.abs(h.grazing - (grazes ? 1 : 0)) < 0.01 && h.speed === 0, `grazing ${h.grazing}`);
  };
  return { horses, h, near, step, eye, stay };
}

test('Low and phones keep the horse they have, and fetch nothing of the finer one', async () => {
  asked.length = 0;
  const horses = new Horses(world);
  await new Promise((r) => setTimeout(r, 0));
  for (let i = 0; i < 60; i++) horses.update(dt, new THREE.Vector3(horses.horses[0].x + 2, 1.7, horses.horses[0].z));
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(!asked.some((u) => /horse_fine|models\/horse\//.test(u)), String(asked));
  assert.ok(horses.horses.slice(0, 3).every((h) => h.plain.visible && !h.fine));
  assert.ok(horses.horses.slice(3).every((h) => !h.plain && !h.group.visible), 'those of the jumping course, far off: not made');
  const [a, b] = horses.horses.slice(0, 2).map((h) => h.plain.getObjectByProperty('isSkinnedMesh', true).geometry.attributes);
  assert.ok(a.position === b.position && a.normal === b.normal && a.color !== b.color, 'one shape, each its own colours');
});

test('from Medium on the finer one takes its place, no two in the same colours; down to Low and up again they change over', async () => {
  const { horses, h, near, step, eye } = await herd();
  assert.ok(near.every((q) => !q.plain.visible && q.fine.model.visible));
  assert.equal(new Set(near.map((q) => mesh(q, 'near').material.uuid)).size, 3);
  horses.update(dt, eye, null);
  assert.ok(h.plain.visible && !h.fine.model.visible);
  step();
  assert.ok(!h.plain.visible && h.fine.model.visible);
});

test('the jumping course\'s own stand in their bays, each in its own colours, and look about', async () => {
  const { h, near, step } = await herd(3, 3);
  assert.equal(new Set(near.map((q) => mesh(q, 'near').material.uuid)).size, 4);
  const at = near.map((q) => [q.x, q.z, q.yaw]), heads = [];
  for (let i = 0; i < 600; i++) {
    step();
    if (i % 60 === 0) heads.push(h.fine.model.getObjectByName('horse_Head').getWorldQuaternion(new THREE.Quaternion()).toArray().map((v) => v.toFixed(3)).join());
  }
  assert.deepEqual(near.map((q) => [q.x, q.z, q.yaw]), at);
  for (const q of near) assert.ok(q.speed === 0 && q.grazing === 0);
  assert.ok(new Set(heads).size > 3, `its head moves: ${heads}`);
});

test('as fine as it is near: its coat stands off it, then lies flat, then the coarser body; one of them throws the shadow', async () => {
  const { h, step } = await herd();
  const seen = (d) => (step(d), step(d), ['fur', 'near', 'mid'].filter((n) => mesh(h, n).visible && mesh(h, n).material.colorWrite).join());
  assert.equal(seen(2), 'fur');
  assert.equal(seen(7), 'fur');
  assert.equal(seen(11), 'near');
  assert.equal(seen(25), 'mid');
  for (const d of [2, 7, 11, 25]) {
    seen(d);
    assert.deepEqual(['fur', 'near', 'mid'].filter((n) => mesh(h, n).visible && mesh(h, n).castShadow), ['mid'], `${d} m`);
  }
  assert.ok(seen(3) === 'fur' && mesh(h, 'fur').geometry.instanceCount <= 6);
});

test('each part has a ball round it that holds it in every pose, for what is left out when it is out of sight', async () => {
  const { horses, h, step, stay } = await herd();
  const p = new THREE.Vector3();
  for (const pose of [() => stay(false), () => stay(true), () => { horses.mount(0, 'me'); for (let i = 0; i < 200; i++) horses.ride(dt, { throttle: 1, brake: 0, steer: 0, gallop: true, jump: i === 185 }), step(); assert.ok(h.speed > 8 && h.jump > 0.2); }]) {
    pose();
    h.group.updateMatrixWorld(true);
    for (const n of ['mid', 'tack', 'hair']) {
      const m = mesh(h, n), P = m.geometry.attributes.position, ball = m.boundingSphere;
      for (let i = 0; i < P.count; i += 7) assert.ok(m.getVertexPosition(i, p).distanceTo(ball.center) < ball.radius, `${n} sticks out`);
    }
  }
});

test('ridden: a rein in each fist from the bit on in every gait, the feet in the irons, the hooves that land say so', async () => {
  const { horses, h, step, eye } = await herd();
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), paint = new THREE.MeshBasicMaterial();
  const body = buildSwat('', '#888888', { main: '#444444', dark: '#222222' }, paint, box, box, null, undefined, 0);
  const holder = new THREE.Group().add(body.root), a = new THREE.Vector3(), b = new THREE.Vector3(), prints = [];
  horses.onHoof = (x, y, z) => prints.push([x, z]);
  horses.mount(0, 'me');
  const ride = (keys) => {
    horses.ride(dt, { throttle: 0, brake: 0, steer: 0, gallop: false, jump: false, ...keys });
    eye.set(h.x + 3, 1.7, h.z);
    step(3);
    const seat = horses.mySeat();
    holder.position.set(seat.x, seat.y - 0.8, seat.z);
    holder.rotation.set(0, seat.yaw + Math.PI, 0);
    body.animate(dt, { speed: Math.abs(seat.horse.speed), forward: 0, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: seat.yaw + Math.PI, air: 0, vy: 0, seat: seat.yaw + Math.PI, far: 3, horse: seat.horse, ride: 1 });
    holder.updateMatrixWorld(true);
  };
  const at = (n, out) => body.root.getObjectByName(n).getWorldPosition(out);
  for (const [gait, keys] of Object.entries({ halt: {}, walk: { throttle: 0.35 }, trot: { throttle: 1 }, gallop: { throttle: 1, gallop: true } })) {
    for (let i = 0; i < 150; i++) ride(keys);
    prints.length = 0;
    for (let i = 0; i < 60; i++) {
      ride(keys);
      if (i % 5) continue;
      h.group.updateMatrixWorld(true);
      const way = h.reins.way;
      ['L', 'R'].forEach((side, k) => {
        const rein = h.group.localToWorld(b.copy(way[k * 13 + 9]).lerp(way[k * 13 + 10], 0.5)), hand = at('Middle1' + side, a);
        assert.ok(rein.distanceTo(hand) < 0.06, `${gait}: the ${side} hand is ${cm(rein.distanceTo(hand))} from its rein`);
        const ring = h.group.localToWorld(b.copy(way[k * 13])), bit = h.fine.bit.getWorldPosition(a);
        assert.ok(Math.abs(ring.distanceTo(bit) - 0.07) < 0.012, `${gait}: from the bit's ring (${cm(ring.distanceTo(bit))})`);
        const iron = h.fine.model.getObjectByName(`horse_Iron${side}`).getWorldPosition(a), foot = at('Foot' + side, b);
        assert.ok(foot.distanceTo(iron) < 0.24, `${gait}: the ${side} foot is ${cm(foot.distanceTo(iron))} from where its iron hangs`);
      });
    }
    assert.ok(gait === 'halt' ? prints.length === 0 : prints.length >= 5, `${gait}: ${prints.length} hooves came down in a second`);
  }
});

// How deep a place (in the horse's frame) is in its skin as it is posed now, looked at from its left (1) or its right (-1), in m; `anew`: it has moved.
const solids = new WeakMap(), ray = new THREE.Raycaster();
function inSkin(h, q, sign, anew) {
  if (anew || !solids.has(h)) {
    const skin = mesh(h, 'mid'), P = skin.geometry.attributes.position, inside = h.group.matrixWorld.clone().invert(), p = new THREE.Vector3();
    const now = new THREE.BufferGeometry(), at = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld).applyMatrix4(inside).toArray(at, i * 3);
    now.setAttribute('position', new THREE.BufferAttribute(at, 3)).setIndex(skin.geometry.index);
    solids.set(h, new THREE.Mesh(now, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
  }
  ray.set(new THREE.Vector3(sign * 0.8, q.y, q.z), new THREE.Vector3(-sign, 0, 0));
  const hit = ray.intersectObject(solids.get(h))[0];
  return hit ? hit.point.x * sign - q.x * sign : -1;
}

test('ridden: the reins go round the neck and not through it, however it holds or turns it', async () => {
  const { horses, h, step, eye } = await herd();
  horses.mount(0, 'me');
  const worst = {};
  for (const [name, keys] of Object.entries({ halt: {}, walk: { throttle: 0.35 }, trot: { throttle: 1 }, 'a turn': { throttle: 0.6, steer: 1 }, 'the other way': { throttle: 0.6, steer: -1 }, gallop: { throttle: 1, gallop: true } })) {
    for (let i = 0; i < 170; i++) {
      // The fists as a rider at rest has them: over the withers, a hand's width apart.
      const hold = h.reins.hold;
      for (const s of [0, 1]) hold.at[s].set(s ? -0.055 : 0.055, 1.79, 0.34).applyMatrix4(h.group.matrixWorld), hold.up[s].set(0, 1, 0);
      hold.said = 3;
      horses.ride(dt, { throttle: 0, brake: 0, steer: 0, gallop: false, jump: false, ...keys });
      eye.set(h.x + 3, 1.7, h.z);
      step(3);
      if (i < 90 || i % 10) continue;
      h.group.updateMatrixWorld(true);
      for (const s of [0, 1]) for (let k = 1; k < 9; k++) {
        const deep = inSkin(h, h.reins.way[s * 13 + k], s ? -1 : 1, k === 1 && !s);
        if (deep > (worst[name]?.[0] ?? -Infinity)) worst[name] = [deep, `${s ? 'right' : 'left'} ${k}`];
      }
    }
  }
  // (a winter coat stands about a centimetre off the skin)
  for (const [name, [deep, where]] of Object.entries(worst)) assert.ok(deep < -0.006, `${name}: ${where} is ${cm(-deep)} off the skin`);
});

test('nobody on it: the reins lie over its neck in front of the saddle, the two joined, in the skin nowhere, grazing too', async () => {
  const { h, stay } = await herd();
  for (const grazing of [0, 1]) {
    stay(!!grazing);
    h.group.updateMatrixWorld(true);
    const way = h.reins.way;
    assert.ok(h.reins.mesh.visible);
    assert.ok(way[12].distanceTo(way[25]) < 0.004 && Math.abs(way[12].x) < 0.05, `the two are one (${cm(way[12].distanceTo(way[25]))})`);
    for (let s = 0; s < 2; s++) for (let k = 1; k < 12; k++) {
      const deep = inSkin(h, way[s * 13 + k], s ? -1 : 1, k === 1 && !s);
      assert.ok(deep < 0.012, `${grazing ? 'grazing' : 'standing'}: place ${k} is ${cm(deep)} in`);
    }
  }
});

test('in the cold it breathes out at its nose: now and then at rest, with every stride at a gallop, not from afar', async () => {
  const { horses, h, step, stay } = await herd();
  const out = [];
  horses.onBreath = (at, way, hard) => void (Math.hypot(at.x - h.x, at.z - h.z) < 2.2 && out.push([at, way, hard])); // (this one's; the others breathe too)
  const mine = () => out;
  stay(false);
  out.length = 0;
  for (let i = 0; i < 1200; i++) step();
  assert.ok(mine().length >= 3 && mine().length <= 7, `${mine().length} in twenty seconds at rest`);
  // Now and then it turns or shakes its head just as it breathes out: each from its nose, all but one ahead and down.
  const along = (x, z) => x * Math.sin(h.yaw) + z * Math.cos(h.yaw), said = mine().map(([at, way]) => [along(at.x - h.x, at.z - h.z), at.y, way.y, along(way.x, way.z)].map((v) => +v.toFixed(2)));
  assert.ok(said.every(([ahead, y]) => ahead > 0.9 && y > 0.9 && y < 1.9), `from its nose: ${JSON.stringify(said)}`);
  assert.ok(said.filter(([, , down, on]) => down < 0 && on > 0.4).length >= said.length - 1, `ahead and down: ${JSON.stringify(said)}`);
  horses.mount(0, 'me');
  for (let i = 0; i < 300; i++) horses.ride(dt, { throttle: 1, brake: 0, steer: 0, gallop: true, jump: false }), step();
  out.length = 0;
  for (let i = 0; i < 120; i++) horses.ride(dt, { throttle: 1, brake: 0, steer: 0, gallop: true, jump: false }), step();
  assert.ok(mine().length >= 3 && mine().length <= 5, `${mine().length} in two seconds at a gallop`);
  out.length = 0;
  for (let i = 0; i < 600; i++) step(40);
  assert.equal(mine().length, 0);
});
