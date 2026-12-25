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
