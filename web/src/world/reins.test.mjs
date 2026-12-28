// A rider holds the reins (world/reins.ts, net/swat.ts toReins): on the real horse with the real figure, in every gait, each
// rein goes from the bit's ring through its closed fist, round the neck and not through it. (25 Dec 2026: the reins lay on
// the horse's crest, 18 cm from the left hand and 35 cm from the right one.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

// As the bundler does: a module without its ending, json as a module, TypeScript's own short forms written out.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${fs.readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(fs.readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
    return next(url, context);
  },
});
// No page here: whatever it asks of one is there and does nothing; the models come from their files.
const nothing = () => new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4) : nothing()),
  set: () => true, apply: nothing, construct: nothing,
});
Object.assign(globalThis, {
  window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
  Image: class { addEventListener() {} },
  Request: class { constructor(url) { this.url = url; } },
  ProgressEvent: class {},
  fetch: async (r) => {
    const file = new URL(`../../public${String(r.url ?? r)}`, import.meta.url);
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('', { status: 404 });
  },
});
const THREE = await import('three');
const { bodyReady, buildSwat } = await import('../net/swat.ts');
const { Horses } = await import('./horses.ts');
const { horseModel } = await import('./horseModel.ts');
const { sound } = await import('../sound.ts');
sound.context = () => null; // no hooves to hear

const dt = 1 / 60;
const world = { groundAt: () => ({ y: 0, mat: 'grass' }), boxInBounds: () => true, onRamp: () => false, boxFree: () => true, setMoving() {} };
await horseModel();
assert.ok((await bodyReady(0)) && (await bodyReady(1)), 'the models are in');
const bare = (await horseModel()).getObjectByName('Reins');
const RINGS = [1, -1].map((s) => {
  // The bit's ring: the end of the model's own rein, its four corners' middle.
  const P = bare.geometry.attributes.position, ends = [];
  for (let i = 0; i < P.count; i++) if (P.getX(i) * s > 0.055 && P.getZ(i) > -0.03) ends.push(new THREE.Vector3().fromBufferAttribute(P, i));
  return new THREE.Box3().setFromPoints(ends).getCenter(new THREE.Vector3());
});

/** A horse, someone on it, and the two of them drawn frame after frame as the game does (world/horseCam.ts). */
async function rider(woman, herd = 0) {
  const horses = new Horses(world);
  await new Promise((r) => setTimeout(r, 0));
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), paint = new THREE.MeshBasicMaterial();
  const body = buildSwat('', '#888888', { main: '#444444', dark: '#222222' }, paint, box, box, null, undefined, woman ? 1 : 0);
  const holder = new THREE.Group().add(body.root), eye = new THREE.Vector3(), h = horses.horses[herd];
  for (let i = 0; i < 3; i++) horses.update(dt, eye); // (one a frame gets its model)
  await new Promise((r) => setTimeout(r, 0));
  horses.mount(herd, 'me');
  const step = ({ throttle = 0, gallop = false, steer = 0, jump = false, armed = false, aim = false, weapon = 'pistol' } = {}) => {
    horses.ride(dt, { throttle, brake: 0, steer, gallop, jump });
    eye.set(h.x + 3, 1.7, h.z);
    horses.update(dt, eye);
    const seat = horses.mySeat();
    holder.position.set(seat.x, seat.y - 0.8, seat.z);
    holder.rotation.set(0, seat.yaw + Math.PI, 0);
    body.animate(dt, { speed: Math.abs(seat.horse.speed), forward: 0, side: 0, armed, aim, alive: true, crouch: false, flying: false, pitch: 0, weapon, yaw: seat.yaw + Math.PI, air: 0, vy: 0, seat: seat.yaw + Math.PI, far: 3, horse: seat.horse, ride: 1 });
    holder.updateMatrixWorld(true);
  };
  return { horses, h, body, holder, step };
}
/** The middle of what a closed hand holds, and how far its fingers are bent (degrees), from its bones (the measures of net/grip.ts). */
function fist(root, side) {
  const at = (n) => root.getObjectByName(n + side).getWorldPosition(new THREE.Vector3());
  const w = at('Wrist'), m = at('Middle1'), x = m.clone().sub(w), long = x.length();
  x.normalize();
  const down = at('Pinky1').sub(at('Index1')), y = (side === 'L' ? down.clone().cross(x) : x.clone().cross(down)).normalize(), z = x.clone().cross(y);
  return { at: w.addScaledVector(x, long * 0.84).addScaledVector(y, 0.02).addScaledVector(z, side === 'L' ? 0.018 : -0.018), closed: (Math.acos(Math.min(1, at('Middle3').sub(m).normalize().dot(x))) * 180) / Math.PI };
}
/** The drawn reins' triangles in the world. */
function drawn(h) {
  const out = [];
  h.group.updateMatrixWorld(true);
  h.group.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry.attributes.position || !/^Reins/.test(o.name || o.parent.name)) return;
    const P = o.geometry.attributes.position, I = o.geometry.index, v = (i) => new THREE.Vector3().fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(o.matrixWorld);
    for (let i = 0; i < (I ? I.count : P.count); i += 3) out.push(new THREE.Triangle(v(i), v(i + 1), v(i + 2)));
  });
  return out;
}
const _p = new THREE.Vector3();
const away = (at, tris) => Math.min(...tris.map((t) => t.closestPointToPoint(at, _p).distanceTo(at)));
const cm = (m) => `${(m * 100).toFixed(1)} cm`;
const GAITS = { 'at a halt': {}, walking: { throttle: 0.35 }, trotting: { throttle: 1 }, 'at a gallop': { throttle: 1, gallop: true }, 'turning at a trot': { throttle: 1, steer: 0.8 } };

for (const woman of [false, true]) test(`a rein in each fist, from the bit to the hand, in every gait: ${woman ? 'the woman' : 'the man'}`, async () => {
  const r = await rider(woman);
  for (const [gait, keys] of Object.entries(GAITS)) {
    for (let i = 0; i < 150; i++) r.step(keys);
    for (let i = 0; i < 40; i++) {
      r.step(keys);
      if (i % 5) continue;
      const tris = drawn(r.h), joint = r.h.joints.Reins;
      assert.ok(tris.length > 0 && tris.length <= 208, `${tris.length} triangles`);
      ['L', 'R'].forEach((side, k) => {
        const f = fist(r.body.root, side), d = away(f.at, tris);
        assert.ok(d < 0.025, `${gait}: the ${side === 'L' ? 'left' : 'right'} hand holds a rein (it is ${cm(d)} from one)`);
        assert.ok(f.closed > 60, `${gait}: its fingers are closed (${f.closed.toFixed(0)} degrees)`);
        const bit = away(joint.localToWorld(RINGS[k].clone()), tris);
        assert.ok(bit < 0.012, `${gait}: the rein starts at the bit (${cm(bit)})`);
      });
    }
  }
});

test('no rein goes through the neck, the mane aside, nor through the withers', async () => {
  const { neckHalf, REST } = await import('./reins.ts');
  const r = await rider(false, 1);
  const flesh = [];
  for (const n of ['Neck', 'Body', 'Head']) for (const o of r.h.joints[n].children) if (o.isMesh) flesh.push(o);
  const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), ray = new THREE.Raycaster();
  for (const o of flesh) o.material = solid;
  assert.ok(neckHalf(1.72, 0.9, 0) > 0.1 && neckHalf(2.2, 0.9, 0) === 0, 'the neck is where the horse has it');
  assert.ok(new THREE.Vector3(...REST[0]).distanceTo(RINGS[0]) < 0.004, 'the reins start at the ring of the model as it is now');
  let deepest = 0, checked = 0;
  for (const keys of Object.values(GAITS)) {
    for (let i = 0; i < 120; i++) r.step(keys);
    for (let i = 0; i < 36; i++) {
      r.step(keys);
      if (i % 9) continue;
      r.h.group.updateMatrixWorld(true);
      const way = r.h.reins.way, back = r.h.group.matrixWorld;
      for (let s = 0; s < 2; s++) for (let k = 1; k < 9; k++) for (const t of [0, 0.5]) {
        const p = way[s * 13 + k].clone().lerp(way[s * 13 + k + 1], t), sign = s ? -1 : 1;
        const from = p.clone();
        from.x = sign * 0.6;
        ray.set(from.applyMatrix4(back), new THREE.Vector3(-sign, 0, 0).transformDirection(back));
        const hit = ray.intersectObjects(flesh, false)[0];
        checked++;
        if (!hit) continue;
        const out = r.h.group.worldToLocal(hit.point.clone()).x * sign;
        if (out > 0) deepest = Math.max(deepest, Math.min(out - p.x * sign, 0.3));
      }
    }
  }
  assert.ok(checked > 500);
  assert.ok(deepest < 0.025, `${cm(deepest)} deep`); // (the mane's locks stand 2 cm off the neck, and lie over the reins)
});

test('someone behind the rider has their hands at the rider\'s sides, not in the rider\'s back', async () => {
  const r = await rider(false), back = await rider(true);
  for (let i = 0; i < 60; i++) r.step({ throttle: 1 });
  r.h.state.pillion = 'you';
  const seat = r.horses.seat('you');
  back.holder.position.set(seat.x, seat.y - 0.8, seat.z);
  back.holder.rotation.set(0, seat.yaw + Math.PI, 0);
  for (let i = 0; i < 30; i++) back.body.animate(dt, { speed: 4, forward: 0, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: seat.yaw + Math.PI, air: 0, vy: 0, seat: seat.yaw + Math.PI, far: 3, horse: seat.horse, ride: 1 });
  back.holder.updateMatrixWorld(true);
  const spine = r.holder.worldToLocal(r.body.root.getObjectByName('Body').getWorldPosition(new THREE.Vector3()));
  for (const [side, s] of [['L', -1], ['R', 1]]) {
    const hand = r.holder.worldToLocal(back.body.root.getObjectByName('Middle1' + side).getWorldPosition(new THREE.Vector3()));
    assert.ok((hand.x - spine.x) * s > 0.14, `the ${side} hand is ${cm((hand.x - spine.x) * s)} beside the rider's middle`);
    assert.ok(Math.abs(hand.z - spine.z) < 0.25, `${cm(hand.z - spine.z)} behind the rider`);
  }
});

test('with a gun in the right hand both reins are in the left; off the horse they lie on its crest again', async () => {
  const r = await rider(false);
  for (let i = 0; i < 90; i++) r.step({ throttle: 1 });
  for (let i = 0; i < 90; i++) r.step({ throttle: 1, armed: true });
  const way = r.h.reins.way, left = fist(r.body.root, 'L');
  for (const s of [0, 1]) {
    const hand = r.h.group.localToWorld(way[s * 13 + 9].clone().lerp(way[s * 13 + 10], 0.5));
    assert.ok(hand.distanceTo(left.at) < 0.03, `the ${s ? 'right' : 'left'} rein goes through the left hand (${cm(hand.distanceTo(left.at))})`);
  }
  // From one hand to the other no leap, and none as they are put down.
  let was = way.map((p) => p.clone()), most = 0;
  const leap = () => { way.forEach((p, i) => (most = Math.max(most, p.distanceTo(was[i]) / dt))); was = way.map((p) => p.clone()); };
  for (let i = 0; i < 60; i++) r.step({ armed: false, throttle: 1 }), leap();
  assert.ok(most < 6, `${most.toFixed(1)} m/s`);
  r.horses.dismount();
  for (let i = 0; i < 120; i++) r.horses.update(dt, new THREE.Vector3(r.h.x + 3, 1.7, r.h.z));
  assert.equal(r.h.reins.mesh.visible, false);
  assert.equal(r.h.joints.Reins.visible, r.h.grazing * r.h.grazing * (3 - 2 * r.h.grazing) < 0.3, 'the model\'s own, until it grazes');
});
