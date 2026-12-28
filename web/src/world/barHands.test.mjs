// Both hands stay on the bars, round the whole track in the wood at 6, 8 and 11 m/s (net/barReach.ts): the mountain bike and
// the city bike, you and another player on them; a quad's driver, you and another, and whoever sits behind. With the real
// bikes, the real quad, the real ground and the real figures, without a page. On film the inner hand hung 15 to 20 cm beside
// its grip in the banked bend at 153 m (26 Dec 2026); measured then: up to 45 cm on the mountain bike, 21 on the city bike,
// 40 for a quad's driver and 53 behind them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './textureFiles') return { url: 'data:text/javascript,export const loadFile = (url) => ({ texture: { image: {} }, ready: Promise.resolve(true) });', shortCircuit: true };
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${fs.readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
    if (url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(fs.readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
    return next(url, context);
  },
});
const nothing = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4) : nothing()), set: () => true, apply: nothing, construct: nothing });
Object.assign(globalThis, {
  window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} }, requestAnimationFrame: (f) => setTimeout(f, 0), MessageChannel: undefined, Image: class { addEventListener() {} },
  Request: class { constructor(url) { this.url = url; } }, ProgressEvent: class {},
  fetch: async (r) => { const f = new URL(`../../public${String(r.url ?? r)}`, import.meta.url); return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); },
});
const THREE = await import('three');
const { bodyReady, buildSwat } = await import('../net/swat.ts');
const { Bikes } = await import('./bike.ts');
const { Car } = await import('./car.ts');
const { QuadPeople } = await import('./quadPeople.ts');
const { sound } = await import('../sound.ts');
sound.context = () => null;
const { makeTerrain } = await import('../../shared/terrain.mjs');
const { trailLine } = await import('../../shared/trail.mjs');
const json = (name) => JSON.parse(fs.readFileSync(new URL(`../../shared/${name}.json`, import.meta.url), 'utf8'));
await bodyReady(0);

const terrain = makeTerrain(json('terrain')), loop = trailLine('loop'), DT = 1 / 60, PACES = [6, 8, 11];
const world = { groundAt: (x, z) => ({ y: terrain.height(x, z), mat: 'wood' }), boxFree: () => true, boxInBounds: () => true, setMoving() {}, bounds: null, touching: () => null, led: () => null, onRamp: () => false };
const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), paint = new THREE.MeshBasicMaterial();
const figure = () => {
  const b = buildSwat('', '#888888', { main: '#444444', dark: '#222222' }, paint, box, box, null, undefined, 0);
  for (const h of b.hits) h.removeFromParent();
  b.hits.length = 0;
  return b;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ready, frame) {
  for (let i = 0; i < 500 && !ready(); i++) frame(), await wait(5);
  assert.ok(ready(), 'its model came in');
}

/** Someone who rides round the track: steers for the line a little ahead, holds `top` m/s, brakes when a bend gets away from them. */
const pts = Array.from({ length: Math.round(loop.long * 2) }, (_, i) => [...loop.at(i / 2), loop.bank(i / 2)]);
const point = (d) => pts[((Math.round(d * 2) % pts.length) + pts.length) % pts.length];
function rides(k, s, top) {
  let best = Infinity, on = s;
  for (let d = -2; d <= 6; d += 0.5) {
    const p = point(s + d), e = Math.hypot(p[0] - k.x, p[1] - k.z);
    if (e < best) (best = e), (on = s + d);
  }
  const ahead = 1.6 + 0.42 * Math.max(1, k.speed), p = point(on + ahead), q = point(on + ahead + 0.5), w = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, out = p[2] * 0.6;
  const want = Math.atan2(-(p[0] - ((q[1] - p[1]) / w) * out - k.x), -(p[1] + ((q[0] - p[0]) / w) * out - k.z));
  const off = Math.atan2(Math.sin(want - k.yaw), Math.cos(want - k.yaw));
  return { on, input: { steer: Math.max(-1, Math.min(1, -off * 2.6)), throttle: k.speed < top ? 1 : 0, brake: k.speed > top + 1 || (Math.abs(off) > 0.35 && k.speed > 5) ? 0.7 : 0, handbrake: false, sprint: top > 8 } }; // (a bike gets to 11 at a sprint only)
}
const start = (k) => {
  const [x, z] = point(0), [a, b] = point(0.5);
  Object.assign(k, { x, z, y: terrain.height(x, z), yaw: Math.atan2(-(a - x), -(b - z)), speed: 0, fresh: true });
};

/** Another player's figure in a seat, as net/avatars.ts puts it there. */
class Other {
  body = figure();
  at = new THREE.Group().add(this.body.root);
  sits(s) {
    const yaw = s.yaw + Math.PI;
    this.at.position.set(s.root.x, s.root.y, s.root.z);
    this.at.rotation.set(s.pitch ?? 0, yaw, s.roll ?? 0, 'YXZ');
    this.body.animate(DT, { speed: 0, forward: 0, side: 0, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw, air: 0, vy: 0, seat: yaw, far: 3, bike: s.bike });
  }
}

/** Where a rider's hands lie on their grips once they have hold of them; from then on, how far (cm) a hand is from there. */
class Hands {
  most = [0, 0];
  where = [0, 0];
  quick = 0;
  constructor(root, grips) {
    this.wrists = ['L', 'R'].map((s) => root.getObjectByName(`Wrist${s}`));
    this.head = root.getObjectByName('Head');
    this.grips = grips;
    this.hold = this.wrists.map((w, i) => (w.updateWorldMatrix(true, false), w.worldToLocal(grips()[i].clone())));
    for (const h of this.hold) assert.ok(h.length() > 0.05 && h.length() < 0.11, `the grip lies in the palm (${h.length().toFixed(3)} m from the wrist)`);
  }
  look(s, frame) {
    this.wrists.forEach((w, i) => {
      w.updateWorldMatrix(true, false);
      const off = w.localToWorld(this.hold[i].clone()).distanceTo(this.grips()[i]) * 100;
      if (off > this.most[i]) (this.most[i] = off), (this.where[i] = Math.round(s));
    });
    // And the body gives way without a jolt: the head, as it moves on what they ride.
    const head = this.head.getWorldPosition(new THREE.Vector3()).applyMatrix4(frame.clone().invert());
    if (this.was) this.quick = Math.max(this.quick, head.distanceTo(this.was) / DT);
    this.was = head;
  }
  check(t, who) {
    t.diagnostic(`${who}: left ${this.most[0].toFixed(2)}, right ${this.most[1].toFixed(2)} cm off its grip at most; the head to ${this.quick.toFixed(1)} m/s on it`);
    for (const i of [0, 1]) assert.ok(this.most[i] <= 1, `${who}: the ${i ? 'right' : 'left'} hand ${this.most[i].toFixed(1)} cm off its grip at ${this.where[i]} m`);
    assert.ok(this.quick < 9, `${who}: the head jumps, ${this.quick.toFixed(1)} m/s`);
  }
}

async function onBike(id) {
  const bikes = new Bikes(world, [], figure), eye = new THREE.Vector3(), other = new Other();
  bikes.villageReady();
  const k = bikes.byId.get(id) ?? bikes.bikes.find((b) => !b.springs);
  start(k);
  bikes.mount(k.id, 'me');
  const frame = () => {
    eye.set(k.x + 3, k.y + 1.7, k.z);
    bikes.update(DT, eye);
    other.sits(bikes.seatOf(k));
  };
  await until(() => bikes.fleets.get(k.kind).rig, frame);
  for (let i = 0; i < 150; i++) frame();
  return { bikes, k, frame, other };
}

for (const [id, what] of [['track1', 'mountain bike'], ['bike1', 'city bike']]) {
  test(`${what}: both hands on their grips round the whole track, yours and another's`, async (t) => {
    const { bikes, k, frame, other } = await onBike(id);
    const grips = () => k.grips, riders = [['you', bikes.own.root], ['another', other.body.root]].map(([who, root]) => [who, root, new Hands(root, grips).hold]);
    for (const top of PACES) {
      start(k);
      k.springs?.rest();
      for (let i = 0; i < 40; i++) frame();
      const hands = riders.map(([who, root, hold]) => [who, Object.assign(new Hands(root, grips), { hold })]);
      let s = 0;
      for (let n = 0; s < loop.long && n < 9000; n++) {
        const { on, input } = rides(k, s, top);
        s = on;
        bikes.ride(DT, input, []);
        frame();
        for (const [, h] of hands) h.look(s, k.matrix);
      }
      assert.ok(s >= loop.long, 'it came round');
      for (const [who, h] of hands) h.check(t, `${what}, ${top} m/s, ${who}`);
    }
  });

  test(`${what}: and in every lean and steer, uphill and down, on the saddle and off it`, async () => {
    const { bikes, k, other } = await onBike(id);
    const { hold } = new Hands(other.body.root, () => k.grips);
    for (const stand of k.springs ? [0, 1] : [0]) for (const pitch of [-0.3, 0, 0.3]) for (const lean of [-1, -0.5, 0, 0.5, 1]) for (const steer of [-0.6, -0.3, 0, 0.3, 0.6]) {
      Object.assign(k, { lean: lean * k.kind.lean, steer, pitch });
      const down = stand && pitch < 0 ? 1 : 0;
      if (k.springs) Object.assign(k.springs, { stand, bow: 0.34 + 0.28 * stand + 0.3 * down, hipBack: 0.335 + 0.025 * stand + 0.1 * down });
      bikes.place(k);
      for (let i = 0; i < 12; i++) other.sits(bikes.seatOf(k));
      const h = Object.assign(new Hands(other.body.root, () => k.grips), { hold });
      h.look(0, k.matrix);
      assert.ok(Math.max(...h.most) <= 1, `leaning ${(lean * k.kind.lean).toFixed(2)}, bars ${steer}, nose ${pitch}, standing ${stand}: ${h.most.map((v) => v.toFixed(1))} cm`);
    }
    // And up over the bars at a sprint, the bike swinging under them, wherever the pedals are.
    const { stands } = k.kind;
    for (const pitch of [-0.1, 0, 0.12]) for (const steer of [-0.1, 0, 0.1]) for (const rock of [-0.23, 0, 0.23]) for (const crank of [0, 1.6, 3.1, 4.7]) {
      Object.assign(k, { lean: 0, steer, pitch, crank });
      Object.assign(k.effort, { up: 1, rock, side: -0.1 * rock, bob: -0.02 });
      if (k.springs) Object.assign(k.springs, { stand: 1, bow: stands.lean, hipBack: stands.back, hipY: stands.y });
      bikes.place(k);
      for (let i = 0; i < 12; i++) other.sits(bikes.seatOf(k));
      const h = Object.assign(new Hands(other.body.root, () => k.grips), { hold });
      h.look(0, k.matrix);
      assert.ok(Math.max(...h.most) <= 1, `a sprint, swung ${rock}, bars ${steer}, nose ${pitch}, cranks ${crank}: ${h.most.map((v) => v.toFixed(1))} cm`);
    }
  });

  test(`${what}: pulling away at a sprint, hands on the grips and feet on the pedals`, async (t) => {
    const { bikes, k, frame, other } = await onBike(id), was = world.groundAt;
    world.groundAt = () => ({ y: 0, mat: 'road' });
    try {
      Object.assign(k, { x: 0, z: 0, y: 0, yaw: 0, speed: 0, fresh: true });
      for (let i = 0; i < 40; i++) frame();
      const riders = [['you', bikes.own.root], ['another', other.body.root]].map(([who, root]) => [who, root, new Hands(root, () => k.grips)]);
      const feet = [0, 0], ball = new THREE.Vector3();
      for (let i = 0; i < 360; i++) {
        bikes.ride(DT, { throttle: 1, brake: 0, steer: 0, sprint: true }, []);
        frame();
        riders.forEach(([, root, h], r) => {
          h.look(i, k.matrix);
          if (i > 30) for (const s of [0, 1]) feet[r] = Math.max(feet[r], root.getObjectByName(s ? 'ToeR' : 'ToeL').getWorldPosition(ball).distanceTo(k.pedals[s]) * 100);
        });
      }
      assert.ok(k.effort.up > 0.99 && k.speed > 10.5, 'at a sprint');
      riders.forEach(([who, , h], r) => {
        h.check(t, `${what}, a sprint, ${who}`);
        assert.ok(feet[r] < 1.8, `${who}: a foot ${feet[r].toFixed(1)} cm off its pedal`); // (1.2: the ball of the foot over the pedal's top)
      });
    } finally {
      world.groundAt = was;
    }
  });
}

test("a quad: the driver's hands on the bars and the second rider's on the rail round the whole track", async (t) => {
  Car.inPlay = true;
  const car = new Car(world, [], 'quad1', json('car').cars.quad1), scene = new THREE.Scene().add(car.group), camera = new THREE.PerspectiveCamera();
  const people = new QuadPeople(figure), others = [new Other(), new Other()], frame3 = new THREE.Matrix4();
  scene.add(people.group);
  Object.assign(car, { driver: 'me', passenger: 'other', ready: true });
  const frame = () => {
    car.update(DT, true);
    scene.updateMatrixWorld(true);
    camera.position.set(car.x + 3, car.y + 2, car.z);
    people.update(DT, [car], { car, passenger: false }, '#888888', camera);
    if (car.rig) others.forEach((o, i) => o.sits(car.rig.seats[i]));
  };
  start(car);
  await until(() => car.rig, frame);
  for (let i = 0; i < 150; i++) frame();
  const riders = [['you, driving', people.mine, 0], ['another, driving', others[0].body.root, 0], ['the second rider', others[1].body.root, 1]];
  const grips = (i) => () => car.rig.seats[i].bike.grips, holds = riders.map(([, root, i]) => new Hands(root, grips(i)).hold);
  for (const top of PACES) {
    Object.assign(car, { vx: 0, vz: 0, vy: 0, air: false });
    start(car);
    for (let i = 0; i < 40; i++) frame();
    const hands = riders.map(([, root, i], o) => Object.assign(new Hands(root, grips(i)), { hold: holds[o] }));
    let s = 0;
    for (let n = 0; s < loop.long && n < 9000; n++) {
      const { on, input } = rides(car, s, top);
      s = on;
      car.drive(DT, input, []);
      frame();
      for (const h of hands) h.look(s, car.saddle(frame3));
    }
    assert.ok(s >= loop.long, 'it came round');
    hands.forEach((h, o) => h.check(t, `quad, ${top} m/s, ${riders[o][0]}`));
  }
});
