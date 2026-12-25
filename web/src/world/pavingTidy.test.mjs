import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Bare ground out in a meadow (world/yards.ts wearLonePatches, world/pavingTidy.ts wandering): which patches it is, and its edge.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, context);
  },
});
const { tidyPaving, wandering } = await import('./pavingTidy.ts');
const { wearLonePatches } = await import('./yards.ts');

const never = () => false;
const area = (r) => Math.abs(r.reduce((a, [x, z], i) => a + x * r[(i + 1) % r.length][1] - z * r[(i + 1) % r.length][0], 0)) / 2;
const box = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const cover = (m, ring) => ({ m, p: [ring], y0: -0.15, y1: -0.075, d: 8 });
const house = (x, z) => ({ m: 'nb_red', p: [box(x, z, 8, 8)], y0: 0, y1: 5 });

test('worn ground in a meadow: an edge without corners, about as big, the same every time', () => {
  const patch = [[0, 0], [9, 1], [8, 7], [1, 6]];
  const edge = wandering(patch, never);
  assert.deepEqual(wandering(patch, never), edge);
  assert.ok(area(edge) > 0.75 * area(patch) && area(edge) < 1.05 * area(patch), `${area(edge).toFixed(1)} of ${area(patch).toFixed(1)} m2`);
  edge.forEach((b, i) => {
    const [a, c] = [edge.at(i - 1), edge[(i + 1) % edge.length]], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    const bend = (Math.acos(Math.min(1, (u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v))) * 180) / Math.PI;
    assert.ok(bend < 62, `a corner of ${bend.toFixed(0)} degrees at (${b})`);
  });
  const atRoad = wandering(patch, (x) => x > 8.5);
  assert.ok(atRoad.some((q) => q[0] === 9 && q[1] === 1), 'what lies at a road stays there');
});

test('a yard beside a house of the other set stays a yard; only the lone patch wears, and not on a phone', () => {
  const make = () => ({ prisms: [house(0, 0), cover('pave_light', box(8, 0, 6, 6)), cover('pave_light', box(50, 0, 6, 6)), cover('gravel', box(100, 0, 6, 6)), cover('road', box(56, -20, 6, 60)), cover('road', box(106, -20, 6, 60))] });
  const data = make(), worn = wearLonePatches(data, [house(94, 8)]);
  assert.deepEqual(data.prisms.map((p) => p.m), ['nb_red', 'pave_light', 'track', 'gravel', 'road', 'road']);
  assert.deepEqual(worn, [data.prisms[2]]);
  assert.equal(wearLonePatches(make()).length, 2, 'without the other set its yard looks alone');
  tidyPaving(data, never, false, worn);
  assert.equal(worn[0].p[0].length, 4, 'a phone keeps the plain outline');
  tidyPaving(data, never, true, worn);
  const ring = worn[0].p[0];
  assert.ok(ring.length > 12 && area(ring) > 27, `${ring.length} corners, ${area(ring).toFixed(1)} m2`);
  assert.ok([[56, 0], [56, 6]].every((c) => ring.some((q) => q[0] === c[0] && q[1] === c[1])), 'its side along the road stays');
});
