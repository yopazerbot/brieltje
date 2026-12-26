// The gun in your own hands, from your own eyes (ownArms.ts, weapon.ts update): the game's own weapon through a walk, a sprint, a
// jump at a sprint, a stop and a jump from standing. (25 Dec 2026: every jump at a sprint swung the gun 26 degrees up and down
// again, a jump from standing left it dead still, its sway began and ended in one frame and didn't know of the setting.)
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
    const file = new URL(`../public${String(r.url ?? r)}`, import.meta.url);
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('', { status: 404 });
  },
});
const THREE = await import('three');
const { sound } = await import('./sound.ts');
sound.context = () => null;
const { Weapon } = await import('./weapon.ts');

const JUMP = 230, STOP = 330, UP = 420;
/** Where the gun is in the view in each frame (cm, degrees): walks from 60, sprints from 160, jumps at JUMP, stops at STOP, jumps again at UP. */
function played({ gun = 'rifle', still = false, aiming = false, fps = 60 } = {}) {
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 1000), w = new Weapon(camera, new THREE.Scene());
  w.setEnabled(true);
  w.give('rifle');
  w.select(gun);
  const rows = [], dt = 1 / fps;
  let stride = 0, vy = 0, h = 0, v = 0;
  for (let t = -120; t < 560; t += 60 / fps) {
    const go = t >= 60 && t < STOP, sprint = t >= 160 && t < STOP, at = (n) => t >= n && t < n + 60 / fps;
    if (at(JUMP) || at(UP)) vy = 4.4;
    v += ((go ? (sprint ? 3.5 : 1.4) : 0) - v) * (1 - Math.exp(-dt * 10));
    if (vy || h > 0) {
      vy -= 9.81 * dt;
      h += vy * dt;
      if (h <= 0) {
        w.land(-vy);
        h = vy = 0;
      }
    } else stride += (v * dt) / (sprint ? 1.25 : 0.72);
    w.update(dt, go ? 1 : 0, aiming, { yaw: 0, pitch: 0, side: 0, sprint, air: h > 0.05, steady: false, stride, speed: { x: 0, z: -v }, vy, still });
    const { position: p, rotation: r } = w.models[w.shown].root;
    if (t >= 0) rows.push({ t, air: h > 0.05, p: p.toArray().map((x) => x * 100), r: [r.x, r.y, r.z].map((x) => (x * 180) / Math.PI) });
  }
  return rows;
}
const range = (rows, from, to, get) => {
  const q = rows.filter((r) => r.t >= from && r.t < to).map(get);
  return Math.max(...q) - Math.min(...q);
};
/** The most its speed changes by from one frame to the next (m/s) */
const jerk = (rows, from, to) => {
  let most = 0;
  for (let i = 2; i < rows.length; i++) if (rows[i].t >= from && rows[i].t < to) most = Math.max(most, Math.hypot(...[0, 1, 2].map((k) => rows[i].p[k] - 2 * rows[i - 1].p[k] + rows[i - 2].p[k])) * 0.6);
  return most;
};

for (const gun of ['rifle', 'pistol']) {
  const rows = played({ gun });
  test(`${gun}: a jump at a sprint keeps it low`, () => {
    for (const [k, most] of [[0, 6], [1, 9], [2, 6]]) {
      const turns = range(rows, JUMP, JUMP + 52, (r) => r.r[k]);
      assert.ok(turns < most, `turns ${turns.toFixed(1)} degrees about ${'xyz'[k]} in the jump`);
    }
  });
  test(`${gun}: a jump from standing: the hands stay behind, then come up in the fall`, () => {
    const high = (t) => rows.find((r) => r.t === t).p[1], from = high(UP - 1), air = rows.filter((r) => r.t >= UP && r.t < UP + 50).map((r) => r.p[1]);
    const low = Math.min(...air), last = air.at(-1);
    assert.ok(from - low > 0.5 && from - low < 1.5, `sinks ${(from - low).toFixed(2)} cm as you go up`);
    assert.ok(last - from > 0.2 && last - from < 1.3, `is ${(last - from).toFixed(2)} cm higher just before the landing`);
  });
  test(`${gun}: the sway comes with the first steps and goes with the last, not in one frame`, () => {
    assert.ok(jerk(rows, 58, 80) < 0.06, `a start: ${jerk(rows, 58, 80).toFixed(2)} m/s in one frame`);
    assert.ok(jerk(rows, STOP - 2, STOP + 30) < 0.2, `a stop out of a sprint: ${jerk(rows, STOP - 2, STOP + 30).toFixed(2)} m/s in one frame`);
    assert.ok(range(rows, 100, 160, (r) => r.p[0]) > 0.6, 'walking it still sways');
  });
}

test('with Camera movement on Off the gun does not sway with the steps, nor with a start, a stop or a jump', () => {
  const rows = played({ still: true });
  assert.ok(range(rows, 60, 160, (r) => r.p[0]) < 0.01, `walking: ${range(rows, 60, 160, (r) => r.p[0]).toFixed(2)} cm across`);
  assert.ok(range(rows, 60, 160, (r) => r.p[2]) < 0.01 && range(rows, UP, UP + 48, (r) => r.p[1]) < 0.4, 'only its breath');
});

test('aimed it stays on the sights, and at 25 frames a second it goes the same way', () => {
  const aimed = played({ aiming: true });
  assert.ok(range(aimed, UP, UP + 48, (r) => r.p[1]) < 0.45, `aimed: ${range(aimed, UP, UP + 48, (r) => r.p[1]).toFixed(2)} cm in a jump`);
  const slow = played({ fps: 25 });
  for (let k = 0; k < 3; k++) assert.ok(slow.every((r) => Number.isFinite(r.p[k])));
  assert.ok(range(slow, UP, UP + 48, (r) => r.p[1]) < 2.6, `slow: ${range(slow, UP, UP + 48, (r) => r.p[1]).toFixed(2)} cm`);
});

// A grenade out of your own eyes (ownThrow.ts). (26 Dec 2026: the gun dropped out of the view and a grenade came out of nowhere.)
const { Grenades } = await import('./world/grenades.ts');
const GOES = 0.23, BACK = 0.66; // s: the others' arm lets go, and is back at the gun (net/swat.ts THROW)
const GUNS = ['pistol', 'rifle', 'shotgun', 'sniper', 'bazooka', 'launcher', 'laser'];
/** A throw in every frame: `before(w, t)` does something else with the gun meanwhile; `again`: s after which you throw another. */
async function thrown({ gun = 'rifle', fps = 60, aspect = 16 / 9, aiming = false, again = 0, before = () => {} } = {}) {
  const camera = new THREE.PerspectiveCamera(72, aspect, 0.05, 1000), scene = new THREE.Scene().add(camera), w = new Weapon(camera, scene);
  for (let i = 0; i < 1500 && !GUNS.every((g) => w.models[g].handL); i++) await new Promise((r) => setTimeout(r, 10)); // the models are in
  camera.position.set(3, 1.7, -2), camera.rotation.set(-0.1, 0.7, 0, 'YXZ');
  w.setEnabled(true);
  for (const g of GUNS) w.give(g);
  w.select(gun);
  const world = { blocked: () => false, collide: () => null }, seen = new Grenades(world), alone = new Grenades(world), dt = 1 / fps;
  scene.add(seen.group), (seen.mine = (one) => w.inHand?.(one) ?? false);
  const at = (o, x = 0, y = 0, z = 0) => o.localToWorld(new THREE.Vector3(x, y, z)), inView = (v) => camera.worldToLocal(v.clone());
  const screen = (v) => ((v = v.clone().project(camera)), [v.x * aspect, v.y]);
  let end = null; // the far end of the sleeve, on the hand's own axes
  const rows = [];
  for (let i = -120, t = -121 * dt; i < fps; i++) {
    t += dt;
    if (i === 0 || (again && Math.abs(t - again) < dt / 2)) {
      const eye = camera.getWorldPosition(new THREE.Vector3()), ahead = camera.getWorldDirection(new THREE.Vector3());
      const from = eye.addScaledVector(ahead, 0.35).add(new THREE.Vector3(0.1, -0.12, 0)), vel = ahead.clone().multiplyScalar(14).add(new THREE.Vector3(0, 2.2, 0));
      seen.throw(from, vel), alone.throw(from, vel), w.throwing(seen.last ?? null);
    }
    before(w, t);
    w.update(dt, 0, aiming, { yaw: 0, pitch: 0, side: 0, sprint: false, air: false, stride: 0, speed: { x: 0, z: 0 }, vy: 0 });
    seen.update(dt), alone.update(dt), scene.updateMatrixWorld(true), seen.inHands(), scene.updateMatrixWorld(true);
    if (i < -2) continue;
    const m = w.models[w.shown], hand = m.handL, one = seen.live[0], held = hand.children.find((c) => c.isGroup && c.visible && !/shell/.test(c.name) && c.children.length > 1 && c.children[0].geometry?.type === 'SphereGeometry');
    if (!end || end.hand !== hand) {
      end = Object.assign(new THREE.Vector3(), { hand });
      hand.traverseVisible((o) => { const p = o.geometry?.attributes.position; if (p) for (let k = 0; k < p.count; k++) { const v = hand.worldToLocal(at(o, p.getX(k), p.getY(k), p.getZ(k))); if (v.length() > end.length()) end.copy(v); } });
    }
    const wrist = inView(at(hand)).multiplyScalar(4), z = w.root.scale.z; // at the size of life, the view not squeezed
    rows.push({
      t: t + dt, hand: wrist.setZ(wrist.z / z), off: hand.position.distanceTo(hand.userData.rest) + hand.quaternion.angleTo(hand.userData.restQ), sleeve: screen(at(hand, ...end.toArray())), behind: inView(at(hand, ...end.toArray())).z > 0,
      muzzle: screen(at(m.muzzle)), held: held && { at: screen(at(held)), near: -inView(at(held)).z, big: held.getWorldScale(new THREE.Vector3()).x / -inView(at(held)).z },
      flies: one && { drawn: one.mesh.visible, at: screen(one.mesh.position), big: one.mesh.scale.x / -inView(one.mesh.position).z, true: one.pos.distanceTo(alone.live[0].pos) },
    });
  }
  return rows;
}
const steps = (rows) => rows.slice(1).map((r, i) => r.hand.distanceTo(rows[i].hand) / (r.t - rows[i].t));
const seenIn = ([x, y], aspect = 16 / 9) => Math.abs(x) < aspect && Math.abs(y) < 1;

test('you throw a grenade with your own left hand: it leaves the gun, has the grenade in it, lets go when the others do and holds the gun again', async () => {
  for (const gun of GUNS) for (const fps of [60, 30]) {
    const rows = await thrown({ gun, fps }), say = `${gun} at ${fps} a second`, dt = 1 / fps;
    const had = rows.filter((r) => r.held && seenIn(r.held.at)), let_go = rows.findIndex((r) => r.flies?.drawn), go = rows[let_go], was = rows[let_go - 1];
    assert.ok(had.length * dt > 0.07, `${say}: the grenade is seen in the hand for ${(had.length * dt).toFixed(2)} s`);
    assert.ok(had.every((r) => r.held.near > 0.056), `${say}: and never cut open by the camera's near edge`);
    assert.ok(go.t >= GOES - 1e-6 && go.t < GOES + dt + 1e-6, `${say}: it goes at ${go.t.toFixed(3)} s`);
    assert.ok(rows.slice(let_go).every((r) => !r.held && r.flies.drawn), `${say}: one grenade at a time`);
    const jump = Math.hypot(go.flies.at[0] - was.held.at[0], go.flies.at[1] - was.held.at[1]), grown = go.flies.big / was.held.big;
    assert.ok(jump < 25 * dt && grown > 0.35 && grown < 1.05, `${say}: from the hand on: ${jump.toFixed(2)} of half the view's height further, ${grown.toFixed(2)} times as large`);
    assert.ok(rows.every((r) => !(r.flies?.true > 0)), `${say}: it flies as ever`);
    assert.ok(Math.max(...steps(rows)) < 13, `${say}: the hand at most ${Math.max(...steps(rows)).toFixed(1)} m/s`);
    const back = rows.filter((r) => r.t > BACK + dt || r.t < dt / 2);
    assert.ok(back.every((r) => r.off < 1e-3), `${say}: at the gun before and after`);
    assert.ok(rows.every((r) => seenIn(r.muzzle)), `${say}: the gun stays in the picture`);
  }
});

test('the open end of the throwing sleeve stays out of the picture, on a wide screen too', async () => {
  for (const gun of GUNS) for (const aspect of [16 / 9, 21 / 9]) for (const aiming of [false, true]) {
    const bad = (await thrown({ gun, aspect, aiming })).find((r) => r.t >= 0 && r.t < BACK && !r.behind && seenIn(r.sleeve, aspect));
    assert.ok(!bad, `${gun}, ${aspect.toFixed(2)}, ${aiming ? 'aimed' : 'from the hip'}: at ${bad?.t.toFixed(2)} s at ${bad?.sleeve.map((v) => v.toFixed(2))}`);
  }
});

test('a throw while you load, change guns or have just thrown another: the hand never jumps', async () => {
  const load = (w, t) => Math.abs(t + 0.6) < 1e-3 && ((w.ammo[w.current] = 0), w.reload()), change = (w, t) => Math.abs(t - 0.1) < 1e-3 && w.select('laser');
  for (const [name, o] of [['loading', { before: load }], ['changing', { before: change }], ['again', { again: 0.3 }], ['at once again', { again: 0.1 }]]) {
    const rows = await thrown(o), v = steps(rows), most = Math.max(...v);
    assert.ok(rows.some((r) => r.held && seenIn(r.held.at)), `${name}: a grenade in the hand`);
    assert.ok(most < 16, `${name}: ${most.toFixed(1)} m/s at ${rows[v.indexOf(most) + 1].t.toFixed(2)} s`);
  }
});
