// The bikes without a page, for their tests (bikeRide.test.mjs, bikeLean.test.mjs): the real world/bike.ts on a plain field, or
// on the real ground of the track in the woods with the big ramp over it.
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
const nothing = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : nothing()), set: () => true, apply: nothing, construct: nothing });
Object.assign(globalThis, { window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: () => null, setItem() {} } });
export const { Bikes, pedalCap } = await import('./bike.ts');
const { sound } = await import('../sound.ts');
sound.context = () => null;
Object.assign(Bikes.prototype, { fetchModel() {} }); // (no page, no models)
const { makeTerrain } = await import('../../shared/terrain.mjs');
const { trailAt } = await import('../../shared/trail.mjs');
const { guided, raisedAt } = await import('../../shared/bigRamp.mjs');
export const terrain = makeTerrain(JSON.parse(fs.readFileSync(new URL('../../shared/terrain.json', import.meta.url), 'utf8')));

export const DT = 1 / 60, CITY = 'house', MOUNTAIN = 'track1';
/** Flat ground, or a hill rising `slope` a metre to -z, of one material. */
export const plain = (slope = 0, mat = 'road') => ({ groundAt: (x, z) => ({ y: -z * slope, mat }), boxFree: () => true, boxInBounds: () => true, setMoving() {}, bounds: null, touching: () => null, led: () => null, onRamp: () => false });
/** The track in the woods and the big ramp over it, as world/collision.ts has them. */
export const woods = {
  ...plain(),
  groundAt(x, z, feet = 1e9, up = 0) {
    const spot = trailAt(x, z), g = { y: terrain.height(x, z), mat: 'forest', name: 'Garden' };
    if (spot?.on) Object.assign(g, { name: 'Trail', mat: spot.on === 'planks' ? 'old_wood' : spot.on === 'mud' ? 'mud' : 'track_damp' });
    const wood = raisedAt(x, z);
    if (wood && wood.y <= feet + up && wood.y > g.y) Object.assign(g, { y: wood.y, name: 'Trail', mat: 'old_wood' });
    return g;
  },
  led: guided,
  onRamp: (x, z, y) => { const w = raisedAt(x, z); return !!w && y > w.y - 0.6 && y < w.y + 1.6; },
};
/** You on bike `id`, at the origin with its nose to -z; `ride(input)`: one frame. */
export function on(id, world = plain(), dt = DT) {
  const bikes = new Bikes(world, [], () => null);
  bikes.villageReady();
  const k = bikes.byId.get(id);
  Object.assign(k, { x: 0, z: 0, y: 0, yaw: 0, speed: 0, rider: 'me' });
  bikes.mounted = id;
  k.springs?.rest();
  return { bikes, k, ride: (input) => { const hit = bikes.ride(dt, { throttle: 0, brake: 0, steer: 0, sprint: false, ...input }, []); bikes.feel(k, dt, true); return hit; } };
}
