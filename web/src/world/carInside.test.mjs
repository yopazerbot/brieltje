// The car from the driver's seat, without a page: the five cabins' files hold what the page asks of them (world/carInside.ts),
// a mirror's camera sees what the glass shows (world/carMirrors.ts), the wipers clear the glass they pass (world/carRain.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';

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
const nothing = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : nothing()), set: () => true, apply: nothing, construct: nothing });
Object.assign(globalThis, { window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
const { insideOf } = await import('./carInside.ts');
const { aimed, behindMirror, order, Pace } = await import('./carMirrors.ts');
const { Bent, between, wiped } = await import('./carRain.ts');
const { eyeIn, without } = await import('./carCockpit.ts');
const { cabinOf, wheelAxes } = await import('./carPeople.ts');

const CARS = { hatch: 'proc:street-hatch', estate: 'proc:street-estate', van: 'proc:street-van', 'model-y': '/models/model-y.glb', 'model-3': '/models/model-3.glb' };
const DIR = new URL('../../public/models/cabins/', import.meta.url);
const inside = {};
for (const file of Object.keys(CARS)) {
  const bytes = fs.readFileSync(new URL(`${file}.glb`, DIR));
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  inside[file] = insideOf(gltf.scene);
}

for (const [file, model] of Object.entries(CARS)) {
  test(`${file}: the cabin has its wheel where the hands go, its screens, mirrors and panes`, () => {
    const c = inside[file];
    const seat = cabinOf({ spec: { model } });
    assert.ok(c.hub.distanceTo(seat.hub) < 0.004, `the wheel turns about ${c.hub.toArray()}, the hands about ${seat.hub.toArray()}`);
    const tris = (c.room.index.count + c.wheel.index.count) / 3;
    assert.ok(tris > 50_000 && tris < 130_000, `${tris} triangles`);
    for (const name of ['color', 'look', 'light', 'normal']) assert.equal(c.room.getAttribute(name).count, c.room.getAttribute('position').count, name);
    assert.ok(c.screens.Screen, 'the middle screen');
    assert.equal(!!c.screens.Cluster, !model.endsWith('.glb'), 'dials in the everyday cars');
    assert.deepEqual(c.mirrors.map((m) => m.name).sort(), file === 'van' ? ['MirrorL', 'MirrorR'] : ['MirrorL', 'MirrorM', 'MirrorR']);
    for (const name of ['Windscreen', 'SideL', 'SideR']) assert.ok(c.panes.some((p) => p.name === name), name);
    assert.equal(c.wipers.length, 2);
    assert.ok(c.front < -2 && c.front > -3, 'where the front bumper is');
  });

  test(`${file}: every mirror faces the driver's eye, and shows what is behind the car`, () => {
    const c = inside[file];
    const eye = eyeIn(cabinOf({ spec: { model } }), false, new THREE.Vector3());
    for (const m of c.mirrors) {
      const to = eye.clone().sub(m.at);
      const { n } = aimed(m, eye);
      assert.ok(to.clone().normalize().dot(n) > 0.4 && to.clone().normalize().dot(m.n) > 0.3, `${m.name} looks away from the eye`);
      assert.ok(n.dot(m.n) > 0.85, `${m.name}: its glass turned ${((Math.acos(n.dot(m.n)) * 180) / Math.PI).toFixed(0)} degrees in its shell`);
      const back = to.normalize().multiplyScalar(-1).reflect(n);
      assert.ok(back.z > 0.8 && back.x * m.at.x >= 0, `${m.name} shows ${back.toArray().map((v) => v.toFixed(2))}`);
      assert.ok(Math.abs(back.y) < 0.2, `${m.name}: the horizon is in it`);
    }
  });

  test(`${file}: every pane faces the seats`, () => {
    const eye = eyeIn(cabinOf({ spec: { model } }), false, new THREE.Vector3()).setX(0);
    for (const { name, geometry: g } of inside[file].panes) {
      const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
      let away = 0;
      for (let i = 0; i < p.count; i++) if (new THREE.Vector3().fromBufferAttribute(n, i).dot(eye.clone().sub(new THREE.Vector3().fromBufferAttribute(p, i))) < 0) away++;
      assert.ok(away < p.count * 0.12, `${name}: ${away} of ${p.count} corners look out`);
    }
  });

  test(`${file}: the blades stay on the windscreen, and don't cross`, () => {
    const c = inside[file];
    const bent = new Bent(c.panes.find((p) => p.name === 'Windscreen'));
    for (const [x, y, l, a0, a1] of c.wipers) {
      for (let k = 0; k <= 10; k++) {
        const a = ((a0 + ((a1 - a0) * k) / 10) * Math.PI) / 180;
        const [tx, ty] = [x + Math.cos(a) * l, y + Math.sin(a) * l];
        assert.ok(Math.abs(tx) < bent.half + 0.03 && ty > bent.low - 0.03 && ty < bent.high + 0.02, `a tip at ${tx.toFixed(2)}, ${ty.toFixed(2)} (glass ${bent.half.toFixed(2)}, ${bent.low.toFixed(2)} to ${bent.high.toFixed(2)})`);
      }
    }
    // Metres on the net are metres on the glass.
    const p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3();
    bent.point(0, bent.low + 0.2, p, n);
    bent.point(0.1, bent.low + 0.2, q);
    assert.ok(Math.abs(p.distanceTo(q) - 0.1) < 0.012, `10 cm is ${(p.distanceTo(q) * 100).toFixed(1)} cm`);
    assert.ok(n.z > 0.2, 'its net faces the seats');
  });
}

test("a mirror's camera: what the glass shows in a corner is what the eye sees there by reflection", () => {
  const cam = new THREE.PerspectiveCamera();
  const at = new THREE.Vector3(0.1, 1.3, -0.5);
  const n = new THREE.Vector3(-0.4, -0.1, 1).normalize();
  const right = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, n).normalize();
  const eye = new THREE.Vector3(-0.37, 1.15, 0.2);
  const [w, h] = [0.23, 0.06];
  assert.equal(behindMirror(cam, eye, at, n, up, w, h, 1, 200), true);
  for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0.2, -0.1]]) {
    // On the glass; then on along the reflected ray.
    const on = at.clone().addScaledVector(right, a * w).addScaledVector(up, b * h);
    const ray = on.clone().sub(eye).normalize().reflect(n);
    for (const far of [0.5, 40]) {
      const seen = on.clone().addScaledVector(ray, far).project(cam);
      assert.ok(Math.abs(seen.x - 2 * a) < 1e-3 && Math.abs(seen.y - 2 * b) < 1e-3, `${a}, ${b} at ${far} m comes out at ${seen.x.toFixed(3)}, ${seen.y.toFixed(3)}`);
      assert.ok(seen.z > -1 && seen.z < 1);
    }
  }
  assert.equal(behindMirror(cam, at.clone().addScaledVector(n, -0.3), at, n, up, w, h, 1, 200), false, 'from behind there is nothing in it');
});

test('of the mirrors in view the inside one is drawn every other time', () => {
  const m = (name) => ({ glass: { name } });
  const names = (l) => order(l).map((o) => o.glass.name);
  assert.deepEqual(names([m('MirrorL'), m('MirrorR'), m('MirrorM')]), ['MirrorM', 'MirrorL', 'MirrorM', 'MirrorR']);
  assert.deepEqual(names([m('MirrorL')]), ['MirrorL']);
  assert.deepEqual(names([m('MirrorM')]), ['MirrorM']);
});

test('the mirrors: sixty pictures a second where the game has room, half as many where it has not', () => {
  const drawn = (each, fine, s = 4) => {
    const pace = new Pace();
    let n = 0;
    for (let t = 1000; t < 1000 + s * 1000; t += each) if (pace.due(t, fine) && t > 2000) n++;
    return n / (s - 1);
  };
  const near = (n, to, why) => assert.ok(Math.abs(n - to) < 4, `${why}: ${n.toFixed(1)}`);
  near(drawn(1000 / 60, true), 60, 'High at 60');
  near(drawn(1000 / 144, true), 48, 'High at 144: every third');
  near(drawn(1000 / 40, true), 20, 'High at 40: every other');
  near(drawn(1000 / 60, false), 30, 'Medium at 60');
  near(drawn(1000 / 30, false), 15, 'Medium at 30: every other');
  near(drawn(1000 / 20, false), 10, 'Medium at 20: every other');
});

test('a computer that makes sixty only without the mirrors does not go to and fro', () => {
  const pace = new Pace();
  let [drew, was, turns] = [false, 0, 0];
  const full = []; // was it every picture, by the second
  let [n, all, second] = [0, 0, 1];
  for (let t = 1000; t < 121_000; t += drew ? 24 : 15) { // a mirror costs it 9 ms
    drew = pace.due(t, true);
    all++;
    if (drew) n++;
    if (t > (second + 1) * 1000) {
      full.push(n / all > 0.8);
      [n, all, second] = [0, 0, second + 1];
    }
  }
  for (const f of full.slice(1)) {
    if (f !== was) turns++;
    was = f;
  }
  assert.ok(turns < 14, `${turns} turns in two minutes`);
  assert.ok(full.filter(Boolean).length < 20, `${full.filter(Boolean).length} s with one every picture`);
});

test('a wiper goes up and comes back, and waits longer in light rain', () => {
  assert.equal(wiped(0), 0);
  assert.equal(wiped(99), 0);
  let [most, was] = [0, 0];
  for (let t = 0; t < 1.35; t += 0.01) {
    const s = wiped(t);
    assert.ok(Math.abs(s - was) < 0.04, 'no jump');
    [most, was] = [Math.max(most, s), s];
  }
  assert.ok(most > 0.999);
  assert.ok(between(1) < 1.36 && between(0.1) > 3.5 && between(0.4) < between(0.2));
});

test('the old door mirrors come off, the door they stand on stays', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0], 3));
  assert.deepEqual(without(g, new THREE.Matrix4(), (p) => p.x > 1.5), [0, 1, 2]);
  assert.deepEqual(without(g, new THREE.Matrix4(), (p) => p.x > 2.5), null, 'half in: it stays');
  const up = new THREE.Vector3(), axis = new THREE.Vector3();
  wheelAxes(cabinOf({ spec: { model: CARS.hatch } }), up, axis);
  assert.ok(Math.abs(up.dot(axis)) < 1e-3);
});
