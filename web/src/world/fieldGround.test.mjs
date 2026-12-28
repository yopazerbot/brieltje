// The fields near you, without a page: what stands on a field follows the shader's own sums (world/fields.ts), the earth
// stands up over the level sheet and never higher than a boot (world/fieldGround.ts), the plants stay few (world/fieldPlants.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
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
const nothing = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === 'width' || k === 'height' ? 1 : nothing()), set: () => true, apply: () => nothing(), construct: () => nothing() });
Object.assign(globalThis, { window: globalThis, self: globalThis, document: nothing(), location: { search: '', pathname: '/', href: 'http://game/' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
const { fieldToday, FIELD_STATE_GLSL } = await import('./fields.ts');
const { earth, roughness } = await import('./fieldGround.ts');
const { SORTS } = await import('./fieldPlants.ts');
const { wind } = await import('./wind.ts');

const FIELD = [[[0, 0], [100, 0], [100, 60], [0, 60]]];
const field = (c, n) => ({ m: 'field_soil', y0: 0, y1: 0.03, d: 4, p: FIELD, c, r: [90, n * 100] });

test('a field today: the page works out what the shader works out', () => {
  // fieldToday() is written after this shader text, line by line. Changed the one? Change the other, then this number.
  assert.equal(createHash('sha256').update(FIELD_STATE_GLSL.replace(/\s+/g, ' ')).digest('hex').slice(0, 12), 'c124e944fbda');
  // Maize through a year: standing, then stubble, then ploughed.
  const maize = Array.from({ length: 60 }, (_, n) => field('maize', n * 0.37));
  const kinds = () => new Set(maize.map((p) => fieldToday(p).kind));
  wind.yearB.value.set(1, 0, 0, 1); // nothing cut yet
  assert.deepEqual([...kinds()], [10]);
  wind.yearB.value.set(1, 1, 1, 1); // all cut, a fifth of it ploughed
  wind.yearA.value.set(0.2, 0, 0, 0.2);
  const cut = maize.map((p) => fieldToday(p));
  assert.deepEqual([...new Set(cut.map((f) => f.kind))].sort(), [1, 2]);
  const share = cut.filter((f) => f.kind === 1).length / cut.length;
  assert.ok(share > 0.05 && share < 0.45, `${share} of the stubble ploughed`);
  for (const f of cut) {
    assert.equal(f.spacing, f.kind === 1 ? 0.34 : 0.75);
    assert.ok(Math.abs(Math.hypot(...f.dir) - 1) < 1e-6 && Math.abs(f.dir[0] * f.perp[0] + f.dir[1] * f.perp[1]) < 1e-9, 'its rows run straight');
  }
  assert.equal(fieldToday({ m: 'road', y0: 0, y1: 0.02, p: FIELD }), null);
});

test('the earth stands over the level sheet, and never higher than a boot goes', () => {
  wind.yearA.value.set(0.2, 0, 0, 1);
  const f = fieldToday(field('maize', 0.4)), rough = roughness(f), at = [0, 0];
  assert.equal(f.kind, 1);
  let [low, high, top, foot, n] = [Infinity, 0, 0, 0, 0];
  for (let a = 0; a < 12; a += 0.043) for (let k = 0; k < 24; k++) {
    earth(f, rough, a, (k + 0.5) * f.spacing, at);
    top += at[0];
    const h = at[0] + at[1];
    [low, high] = [Math.min(low, h), Math.max(high, h)];
    earth(f, rough, a, k * f.spacing, at);
    foot += at[0];
    [low, high] = [Math.min(low, at[0]), Math.max(high, at[0] + at[1])];
    n++;
  }
  assert.ok(low >= 0.02, `the lowest ${low} m`);
  assert.ok(high < 0.2, `the highest ${high} m`);
  assert.ok(top / n - foot / n > 0.045, `its ridges ${(top - foot) / n} m over its furrows`);
});

test('stubble, grain, leeks: three finenesses each, lighter with distance', () => {
  for (const [kind, sort] of Object.entries(SORTS)) {
    const triangles = [0, 1, 2].map((level) => sort.make(level, 77).getAttribute('position').count / 3);
    assert.ok(triangles[0] > triangles[1] && triangles[1] > triangles[2], `${kind}: ${triangles}`);
    const patch = sort.long * sort.rows * (kind === '3' ? 0.14 : 0.75);
    const all = triangles.reduce((sum, t, l) => sum + ((Math.PI * (sort.to[l] ** 2 - (sort.to[l - 1] ?? 0) ** 2)) / patch) * t, 0);
    assert.ok(all < 520e3, `${kind}: ${Math.round(all / 1e3)} thousand triangles all round you on High (${triangles})`);
    for (const level of [0, 1, 2]) {
      const p = sort.make(level, 77).getAttribute('position');
      let [low, high] = [Infinity, -Infinity];
      for (let i = 0; i < p.count; i++) [low, high] = [Math.min(low, p.getY(i)), Math.max(high, p.getY(i))];
      assert.ok(low > -0.12 && high < 1.2 && high > 0.07, `${kind} ${level}: ${low} to ${high}`);
      for (const name of ['position', 'normal', 'color']) assert.ok(sort.make(level, 77).getAttribute(name).array.every(Number.isFinite), `${kind} ${level} ${name}`);
    }
  }
});

test('among many small fields every square is laid, and stays', async () => {
  const THREE = await import('three');
  const { FieldPlants } = await import('./fieldPlants.ts');
  const { areaOf } = await import('./pasturePlan.ts');
  const { terrain } = await import('./terrain.ts');
  wind.yearC.value.set(1, 1, 1, 0); // the leeks stand
  // Forty strips of leeks side by side, each 6 m wide.
  const plots = Array.from({ length: 40 }, (_, n) => {
    const p = { m: 'field_crop', y0: -0.15, y1: -0.07, d: 16, c: 'leek', r: [90, n], p: [[[n * 6.2 - 124, -80], [n * 6.2 - 118, -80], [n * 6.2 - 118, 80], [n * 6.2 - 124, 80]]] };
    return { area: areaOf(p.p, 0), today: fieldToday(p), y: p.y1, id: n };
  });
  assert.ok(plots.every((p) => p.today.kind === 6));
  const plants = new FieldPlants({}, () => plots, () => []);
  plants.setQuality('high');
  const eye = new THREE.Vector3(0, terrain.height(0, 0) + 1.7, 0);
  let frames = 0;
  for (; frames < 3000 && (frames < 2 || plants.waiting); frames++) plants.update(eye);
  assert.ok(!plants.waiting, `still busy after ${frames} frames`);
  const all = plants.stats()[6].reduce((a, b) => a + b, 0), room = (Math.PI * 40 ** 2) / 0.75;
  assert.ok(all > room * 0.75 && all < room * 1.2, `${all} patches where ${Math.round(room)} fit`);
});
