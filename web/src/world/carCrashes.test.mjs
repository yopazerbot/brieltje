// A parked car of the village that you run into (world/carCrashes.ts), on your own page before the server's word is there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (s, ctx, next) => next(/^\.\.?\//.test(s) && !/\.\w+$/.test(s) ? `${s}.ts` : s, ctx),
  load: (url, ctx, next) => {
    if (url.endsWith('/world/water.ts')) return { format: 'module', shortCircuit: true, source: 'export const waterLevel = () => null;' }; // dry here; the real one draws
    if (!url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) };
  },
});
const { CarCrashes } = await import('./carCrashes.ts');
const { streetSpec } = await import('../../shared/streetCars.mjs');

const AT = { x: 500, y: 0, z: 500, yaw: 0 }; // where it is parked: open ground, no portal, no home
const KIND = 'hatch-aa2222';

/** A street with one parked car, `wall` m behind it (seen from you) something solid; you come from the east at `v` m/s. */
function street({ v, wall = Infinity, frames = 60, dt = 1 / 60 }) {
  const cars = [];
  const stub = (id, spec, at) => ({ id, spec, ...at, ready: true, away: false, taken: false, driver: null, passenger: null, speed: 0, loose: null, struck() {}, clash() {}, serverPose: () => null });
  const me = stub('mine', { length: 4.7, width: 1.85, height: 1.45, mass: 1800, maxSpeed: 60, reverseSpeed: 6 }, { x: AT.x + 3.6, y: 0, z: AT.z, yaw: Math.PI / 2 });
  me.driver = 'me';
  cars.push(me);
  const world = {
    boxFree: (x, z, yaw, hl, hw) => x - (Math.abs(Math.sin(yaw)) * hl + Math.abs(Math.cos(yaw)) * hw) > AT.x - streetSpec(KIND).width / 2 - wall,
    boxInBounds: () => true, groundAt: () => ({ y: 0 }),
  };
  const crashes = new CarCrashes({
    world, cars: () => cars, mine: () => me, open: () => true, room: () => true, together: () => true, send() {}, people: () => [], trees: [],
    traffic: () => ({ around: () => [{ id: 'sp7', kind: KIND, d: 0, ...AT, move: null }] }), // still drawn as parked: its own model isn't there yet
    add: (st) => { const c = stub(st.id, streetSpec(st.kind), { x: st.x, y: st.y, z: st.z, yaw: st.yaw }); cars.push(c); return c; },
    remove: (c) => cars.splice(cars.indexOf(c), 1),
  });
  const places = [];
  let [vx, vz] = [-v, 0];
  for (let i = 0; i < frames; i++) {
    const b = crashes.begin(me, vx, vz, dt);
    Object.assign(b, { x: me.x + vx * dt, z: me.z + vz * dt, yaw: me.yaw, vx, vz, w: 0 });
    crashes.meet(me, dt, () => true);
    Object.assign(me, { x: b.x, z: b.z });
    [vx, vz] = [b.vx, b.vz];
    crashes.update(dt);
    const c = cars.find((q) => q.id === 'sp7');
    if (c?.loose) places.push({ x: c.loose.x - AT.x, z: c.loose.z - AT.z });
  }
  return { places, cars };
}
/** The furthest it went in one picture (m), and the furthest towards you. */
const worst = (places) => {
  let most = 0, was = { x: 0, z: 0 };
  for (const p of places) (most = Math.max(most, Math.hypot(p.x - was.x, p.z - was.z))), (was = p);
  return { most, back: Math.max(...places.map((p) => p.x)) };
};

test('a parked car you hit slides away from you, picture by picture, while its parked self is still drawn', () => {
  const { places } = street({ v: 10 });
  const { most, back } = worst(places);
  assert.ok(places.at(-1).x < -0.5, `pushed ${places.at(-1).x.toFixed(2)} m`);
  assert.ok(most < 0.25, `${most.toFixed(2)} m in one picture`);
  assert.ok(back <= 0.001, `${back.toFixed(2)} m towards you`);
});

test('with something solid close behind it, it stops there and never hops to your side', () => {
  for (const wall of [0.1, 0.3, 0.5, 0.8, 1.2]) {
    const { places } = street({ v: 10, wall });
    const { most, back } = worst(places);
    assert.ok(back <= 0.05, `wall at ${wall} m: ${back.toFixed(2)} m towards you`);
    assert.ok(most < 0.25, `wall at ${wall} m: ${most.toFixed(2)} m in one picture`);
  }
});

test('it is put into the game once', () => {
  assert.equal(street({ v: 10, wall: 0.3 }).cars.length, 2);
});
