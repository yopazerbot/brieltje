// A figure that was just made and takes its first steps beside a kerb, on a flight of steps or on the church's winding
// stair, by chance: every bone has a place in every frame. (25 Dec 2026: a value set after it had been divided by made a
// foot's place NaN, and that leg was gone for as long as the figure was there. Figures that had walked on the flat first,
// as in every other check, never showed it.)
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
  Image: class { addEventListener() {} },
  Request: class { constructor(url) { this.url = url; } },
  ProgressEvent: class {},
  fetch: async (r) => {
    const file = new URL(`../../public${String(r.url ?? r)}`, import.meta.url);
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('', { status: 404 });
  },
});
const THREE = await import('three');
const { bodyReady, buildSwat } = await import('./swat.ts');

/** Steps of `rise` m every `going` m from z = -1 on, `n` of them. */
const steps = (rise, going, n) => (x, z) => rise * Math.min(n, Math.max(0, Math.floor((-z - 1) / going) + 1));
const dt = 1 / 60;
/** A winding stair as the church's, walked at 1.17 m from its middle: treads of 0.245 rad, round to the left from z = -1 on. */
const winding = (rise) => (x, z) => {
  const a = Math.atan2(-(z + 1), x + 1.17);
  return rise * Math.min(18, Math.max(0, Math.floor((a < -1.4 ? a + 2 * Math.PI : a) / 0.245) + 1));
};
const GROUNDS = { kerb: steps(0.12, 9, 1), 'kerb down': steps(-0.12, 9, 1), stair: steps(0.175, 0.28, 14), 'stair down': steps(-0.175, 0.28, 14), winding: winding(0.148), 'winding down': winding(-0.148) };

test('a figure just made, its first steps beside a kerb or a stair: every bone has a place', async () => {
  assert.ok((await bodyReady(0)) && (await bodyReady(1)), 'the models are in');
  let seed = 1;
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const paint = new THREE.MeshBasicMaterial();
  for (let n = 0; n < 72; n++) {
    const [name, height] = Object.entries(GROUNDS)[n % 6];
    const body = buildSwat('', '#888888', { main: '#444444', dark: '#222222' }, paint, box, box, null, undefined, n % 2);
    const holder = new THREE.Group().add(body.root);
    const bones = [];
    body.root.traverse((o) => o.isBone && bones.push(o));
    assert.ok(bones.length > 40);
    const at = { x: chance() * 0.4 - 0.2, z: 0.3 - chance() * 2.2, vx: 0, vz: 0, yaw: chance() * 6.28 };
    at.y = height(at.x, at.z);
    let keys = null;
    for (let f = 0; f < 110; f++) {
      if (f % 22 === 0) keys = { way: Math.floor(chance() * 8) * (Math.PI / 4), pace: [0, 0.63, 1.4, 2.45, 2.45, 3.5][Math.floor(chance() * 6)], aim: chance() < 0.25, crouch: chance() < 0.12, turn: (chance() - 0.5) * 3 };
      at.yaw += keys.turn * dt;
      const sin = Math.sin(at.yaw), cos = Math.cos(at.yaw), ahead = Math.cos(keys.way) * keys.pace, right = Math.sin(keys.way) * keys.pace;
      at.vx += (-sin * ahead + cos * right - at.vx) * 0.15;
      at.vz += (-cos * ahead - sin * right - at.vz) * 0.15;
      at.x += at.vx * dt;
      at.z += at.vz * dt;
      at.y += (height(at.x, at.z) - at.y) * 0.3;
      holder.position.set(at.x, at.y, at.z);
      holder.rotation.set(0, at.yaw, 0);
      holder.updateMatrixWorld(true);
      body.animate(dt, {
        speed: Math.hypot(at.vx, at.vz), forward: -at.vx * sin - at.vz * cos, side: at.vx * cos - at.vz * sin, armed: n % 3 > 0, aim: keys.aim, alive: true, crouch: keys.crouch,
        flying: false, pitch: 0, weapon: 'rifle', yaw: at.yaw, air: 0, vy: 0, look: null, ground: height, rest: null, seat: null, far: 3,
      });
      holder.updateMatrixWorld(true);
      const gone = bones.find((b) => !b.matrixWorld.elements.every(Number.isFinite));
      assert.equal(gone?.name, undefined, `passage ${n}, ${name}: this bone has no place in frame ${f}`);
    }
    body.dispose?.();
  }
});

test('a picture without a time step, on a stair or on the flat: every bone keeps its place', () => {
  // (27 Dec 2026: two pictures at one moment and 0 / 0 stayed in the pose. On a stair 49 of the 54 bones had no place from then on.)
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (const [name, height] of [['flat', () => 0], ['stair', GROUNDS.stair]]) for (const still of [0, 60, 70, 75, 80, 90, 100]) {
    const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, still % 4 ? 1 : 0);
    const holder = new THREE.Group().add(body.root), bones = [];
    body.root.traverse((o) => o.isBone && bones.push(o));
    for (let f = 0, z = 0.5, y = 0; f < 200; f++) {
      const step = f === still ? 0 : dt, pace = f < 160 ? 2.45 : 0; // up it, and then they stand
      z -= pace * step;
      y += (height(0, z) - y) * (step ? 0.3 : 0);
      holder.position.set(0, y, z);
      holder.updateMatrixWorld(true);
      body.animate(step, { speed: pace, forward: pace, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: 0, air: 0, vy: 0, look: { yaw: 0, pitch: 0 }, ground: height, rest: pace ? null : { x: 0, z }, seat: null, far: 3 });
      holder.updateMatrixWorld(true);
      const gone = bones.filter((b) => !b.matrixWorld.elements.every(Number.isFinite));
      assert.equal(gone.length, 0, `${name}, no time in frame ${still}: ${gone.length} bones have no place in frame ${f} (${gone[0]?.name} ...)`);
    }
    body.dispose?.();
  }
});

test('up and down the winding stair no foot leaps, walking or jogging', () => {
  for (const kind of [0, 1]) for (const [way, pace, most] of [[1, 1.4, 10.5], [-1, 1.4, 8.5], [1, 2.45, 11.5], [-1, 2.45, 11.5]]) {
    const height = winding(0.148 * way);
    const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, kind);
    const holder = new THREE.Group().add(body.root);
    const feet = ['FootL', 'FootR'].map((n) => body.root.getObjectByName(n)), was = [new THREE.Vector3(), new THREE.Vector3()], now = new THREE.Vector3();
    let y = 0, vx = 0, vz = 0;
    for (let f = 0, gone = 0; gone < 5.2; f++) {
      // Straight to its foot, then round the middle, as one walks it: their speed told a moment late, as the figure hears it.
      gone += pace * dt;
      const a = Math.max(0, gone - 1.4) / 1.17, yaw = a;
      const x = 1.17 * Math.cos(a) - 1.17, z = -1 + Math.max(0, 1.4 - gone) - 1.17 * Math.sin(a);
      vx += (-Math.sin(yaw) * pace - vx) * 0.18;
      vz += (-Math.cos(yaw) * pace - vz) * 0.18;
      y += (height(x, z) - y) * 0.3;
      holder.position.set(x, y, z);
      holder.rotation.set(0, yaw, 0);
      holder.updateMatrixWorld(true);
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      body.animate(dt, { speed: Math.hypot(vx, vz), forward: -vx * sin - vz * cos, side: vx * cos - vz * sin, armed: true, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'rifle', yaw, air: 0, vy: 0, look: null, ground: height, rest: null, seat: null, far: 3 });
      holder.updateMatrixWorld(true);
      feet.forEach((b, i) => {
        now.setFromMatrixPosition(b.matrixWorld);
        const fast = now.distanceTo(was[i]) / dt;
        if (f > 20) assert.ok(fast < most, `${kind ? 'woman' : 'man'} ${way > 0 ? 'up' : 'down'} at ${pace} m/s: foot ${i} at ${fast.toFixed(1)} m/s, ${gone.toFixed(2)} m on`);
        was[i].copy(now);
      });
    }
    body.dispose?.();
  }
});

test('jogging and sprinting on the winding stair the foot lies on its tread: no heel in the step behind it, no toes in the one ahead', (t) => {
  let seed = 7;
  t.mock.method(Math, 'random', () => (seed = (seed * 48271) % 2147483647) / 2147483647); // (how they sway, the same each time)
  // (25 Dec 2026: some 45 of these 280 landings were over 3 cm in a step, up to 25 cm. A foot goes on for some 10 cm after it is
  // down, and it took the next tread for its own; and the line the treads are looked for along bent half a second late.)
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), p = new THREE.Vector3();
  for (const [way, pace] of [[-1, 2.45], [-1, 3.5], [1, 2.45], [1, 3.5]]) {
    const height = winding(0.148 * way);
    /** How far a point is in a step: straight up out of it, or back over its edge, whichever is shorter (m). */
    const into = (x, y, z) => {
      const deep = height(x, z) - y, turn = Math.atan2(-(z + 1), x + 1.17), at = (turn < -1.4 ? turn + 2 * Math.PI : turn) / 0.245, edge = way > 0 ? Math.floor(at) : Math.ceil(at);
      if (deep <= 0) return 0;
      const past = (edge - Math.sign(way) * 0.01) * 0.245, r = Math.hypot(x + 1.17, z + 1);
      return height(r * Math.cos(past) - 1.17, -1 - r * Math.sin(past)) <= y ? Math.min(deep, r * Math.abs(at - edge) * 0.245) : deep;
    };
    let landings = 0, bad = 0, worst = 0;
    for (const kind of [0, 1]) for (let start = 0; start < 5; start++) {
      const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, kind);
      const holder = new THREE.Group().add(body.root);
      const legs = ['L', 'R'].map((q) => ({ foot: body.root.getObjectByName('Foot' + q), toe: body.root.getObjectByName('Toe' + q), in: 0, down: false }));
      let y = 0, vx = 0, vz = 0;
      const go = (gone, pace, ground) => {
        const a = Math.max(0, gone - 1.4) / 1.17, x = 1.17 * Math.cos(a) - 1.17, z = -1 + Math.max(0, 1.4 - gone) - 1.17 * Math.sin(a), sin = Math.sin(a), cos = Math.cos(a);
        vx += (-sin * pace - vx) * 0.18;
        vz += (-cos * pace - vz) * 0.18;
        y += (ground(x, z) - y) * 0.3;
        holder.position.set(x, y, z);
        holder.rotation.set(0, a, 0);
        holder.updateMatrixWorld(true);
        body.animate(dt, { speed: Math.hypot(vx, vz), forward: -vx * sin - vz * cos, side: vx * cos - vz * sin, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'rifle', yaw: a, air: 0, vy: 0, look: null, ground, rest: null, seat: null, far: 3 });
        holder.updateMatrixWorld(true);
      };
      for (let f = 0; f < 60; f++) go(0, 0, () => 0);
      // Two points of each sole, as they are standing: the heel's back 6 cm behind the ankle, the toes' 17 cm ahead of it.
      for (const l of legs) {
        p.setFromMatrixPosition(l.foot.matrixWorld);
        l.heel = l.foot.worldToLocal(new THREE.Vector3(p.x, 0.005, p.z + 0.06));
        l.tip = (l.toe ?? l.foot).worldToLocal(new THREE.Vector3(p.x, 0.005, p.z - 0.17));
      }
      for (let gone = start * 0.09; gone < 5.4; gone += pace * dt) {
        go(gone, pace, height);
        if (gone < 1.8) continue;
        for (const l of legs) {
          l.foot.localToWorld(p.copy(l.heel));
          const heel = p.y - height(p.x, p.z), a = into(p.x, p.y, p.z);
          (l.toe ?? l.foot).localToWorld(p.copy(l.tip));
          const tip = p.y - height(p.x, p.z), b = into(p.x, p.y, p.z), down = Math.min(heel, tip) < 0.03;
          if (down && !l.down) landings++, (l.in = 0);
          if (down) {
            const was = l.in;
            l.in = Math.max(l.in, a, b);
            worst = Math.max(worst, l.in);
            if (was <= 0.03 && l.in > 0.03) bad++;
          }
          l.down = down;
        }
      }
      body.dispose?.();
    }
    const said = `${way > 0 ? 'up' : 'down'} at ${pace} m/s: ${bad} of ${landings} landings with the foot over 3 cm in a step, ${(worst * 100).toFixed(1)} cm at most`;
    if (process.env.SAY) console.log(said);
    assert.ok(landings > 25 && bad === 0 && worst < 0.02, said);
  }
});

test('turning back on a flight of stairs, a foot stopped in mid-air is not put down at the height of the tread it was on its way to', (t) => {
  let seed = 7;
  t.mock.method(Math, 'random', () => (seed = (seed * 48271) % 2147483647) / 2147483647); // (how they sway, the same each time)
  // (26 Dec 2026: jogging down a flight and turning back, a foot went up to 57 cm down through its tread and up again within ten frames.)
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), p = new THREE.Vector3(), height = GROUNDS['stair down'];
  /** How far a point is in a step: straight up out of it, or ahead over its edge, whichever is shorter (m). */
  const into = (x, y, z) => {
    const deep = height(x, z) - y, k = (-z - 1) / 0.28;
    return deep <= 0 ? 0 : height(x, -1 - (Math.ceil(k) + 0.01) * 0.28) <= y ? Math.min(deep, (Math.ceil(k) - k) * 0.28) : deep;
  };
  for (const pace of [1.4, 2.45]) {
    let worst = 0;
    for (const kind of [0, 1]) for (let start = 0; start < 6; start++) {
      const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, kind);
      const holder = new THREE.Group().add(body.root);
      const feet = ['L', 'R'].map((q) => [body.root.getObjectByName('Foot' + q), 0.06]);
      let y = 0, v = 0, z = -start * 0.09;
      const go = (want, ground) => {
        v += Math.max(-14 * dt, Math.min(14 * dt, want - v)); // as the player's own pace changes
        z -= v * dt;
        y += (ground(0, z) - y) * 0.3;
        holder.position.set(0, y, z);
        holder.updateMatrixWorld(true);
        body.animate(dt, { speed: Math.abs(v), forward: v, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'rifle', yaw: 0, air: 0, vy: 0, look: null, ground, rest: null, seat: null });
        holder.updateMatrixWorld(true);
      };
      for (let f = 0; f < 60; f++) go(0, () => 0);
      const heels = feet.map(([foot]) => (p.setFromMatrixPosition(foot.matrixWorld), foot.worldToLocal(new THREE.Vector3(p.x, 0.005, p.z + 0.06))));
      const turn = Math.round((2.1 / pace + start * 0.05) * 60);
      for (let f = 0; f < turn + 60; f++) {
        go(f < turn || f > turn + 24 ? pace : -pace, height);
        if (f > turn - 2) feet.forEach(([foot], i) => (foot.localToWorld(p.copy(heels[i])), (worst = Math.max(worst, into(p.x, p.y, p.z)))));
      }
      body.dispose?.();
    }
    const said = `turning back at ${pace} m/s: a heel ${(worst * 100).toFixed(1)} cm in a step at most`;
    if (process.env.SAY) console.log(said);
    assert.ok(worst < 0.1, said);
  }
});
