// A landing roll and a turn over on the trampoline, frame by frame: the body rolls on without a jolt, what is lowest lies on the
// ground, and no elbow whips round as the hands let go of the shins. (26 Dec 2026: where another part became the lowest, the
// hips' rise or fall changed by up to 8 m/s in one picture; and an elbow went 13 to 29 m/s, as it bent towards a point that
// came to lie in line with the hand.)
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
const { rollOver, turned, ROLL_TIME } = await import('./landRoll.ts');

const dt = 1 / 60;
const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
const PARTS = { hips: 'Body', head: 'Head', elbowL: 'LowerArmL', elbowR: 'LowerArmR' };
/** Thickness round what can be lowest (m), as in landRoll.ts. */
const ROUND = { Head: 0.17, Neck: 0.1, Chest: 0.17, Torso: 0.16, Body: 0.16, UpperArmL: 0.09, UpperArmR: 0.09, LowerArmL: 0.06, LowerArmR: 0.06, WristL: 0.05, WristR: 0.05, LowerLegL: 0.08, LowerLegR: 0.08, LowerLegL_end: 0.09, LowerLegR_end: 0.09 };

/** A figure and how to pose it; `look` gives each part's fastest change of pace in one frame since it was last asked (m/s). */
const figure = (kind) => {
  const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, kind);
  const holder = new THREE.Group().add(body.root), bones = {};
  body.root.traverse((o) => (bones[o.name] ??= o));
  let was = null, pace = null, top = {};
  return {
    holder, bones,
    pose: (more) => body.animate(dt, { speed: 0, forward: 0, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: 0, air: 0, vy: 0, look: null, ground: () => 0, rest: null, seat: null, flip: 0, ...more }),
    seen: () => {
      holder.updateMatrixWorld(true);
      const at = Object.fromEntries(Object.entries(PARTS).map(([n, b]) => [n, new THREE.Vector3().setFromMatrixPosition(bones[b].matrixWorld)]));
      const now = was && Object.fromEntries(Object.keys(PARTS).map((n) => [n, at[n].clone().sub(was[n]).divideScalar(dt)]));
      if (now && pace) for (const n of Object.keys(PARTS)) top[n] = Math.max(top[n] ?? 0, now[n].distanceTo(pace[n]));
      was = at;
      pace = now;
    },
    look: () => { const t = top; top = {}; return t; },
    dispose: () => body.dispose?.(),
  };
};
const said = (t) => Object.entries(t).map(([n, v]) => `${n} ${v.toFixed(1)}`).join(', ');

test('a landing roll goes on without a jolt, and the lowest of it lies on the ground', async (t) => {
  assert.ok((await bodyReady(0)) && (await bodyReady(1)), 'the models are in');
  let seed = 7;
  t.mock.method(Math, 'random', () => (seed = (seed * 48271) % 2147483647) / 2147483647); // (how they sway, the same each time)
  for (const kind of [0, 1]) for (const [high, pace, crouched] of [[4.5, 2.45, 12], [4.5, 3.5, 43], [3, 1.4, 12], [3, 1.4, 43]]) {
    const f = figure(kind);
    let y = high, vy = 0, z = 0, air = 0, on = -1, low = 0, over = 0;
    for (let i = 0; on < 0 || i < on + 50; i++) {
      if (i >= 60 && on < 0) (vy -= 13 * dt), (y += vy * dt), (air += dt);
      if (y <= 0 && on < 0) (y = vy = air = 0), (on = i);
      const speed = i >= 60 ? pace : 0, k = on < 0 ? 0 : ((i - on) * dt) / ROLL_TIME, rolls = k > 0 && k < 1;
      z -= speed * dt;
      const gap = y - f.holder.position.y;
      f.holder.rotation.set(0, 0, 0, 'YXZ');
      f.holder.position.set(0, on < 0 || Math.abs(gap) > 0.6 ? y : f.holder.position.y + gap * (1 - Math.exp(-dt * 20)), z);
      f.holder.updateMatrixWorld(true);
      f.pose({ speed, forward: speed, crouch: on >= 0 && i < on + crouched, air, vy, flip: rolls ? turned(k) : 0, ground: () => (i < 60 ? high : 0) });
      if (rolls) rollOver(f.holder, 0, { k, yaw: 0 }, 0);
      f.seen();
      if (on >= 0 && i === on + 5) f.look(); // (the landing itself is a blow)
      if (k > 0.12 && k < 0.88) {
        const h = Math.min(...Object.entries(ROUND).filter(([n]) => f.bones[n]).map(([n, r]) => new THREE.Vector3().setFromMatrixPosition(f.bones[n].matrixWorld).y - r));
        (low = Math.min(low, h)), (over = Math.max(over, h));
      }
    }
    const top = f.look();
    const all = `figure ${kind}, from ${high} m at ${pace} m/s: ${said(top)} m/s in one frame; ${(low * 100).toFixed(1)} cm in the ground and ${(over * 100).toFixed(1)} over it at most`;
    if (process.env.SAY) console.log(all);
    assert.ok(top.hips < 5 && top.head < 6.5 && top.elbowL < 8 && top.elbowR < 8, all);
    assert.ok(low > -0.03 && over < 0.07, all);
    f.dispose();
  }
});

test('turning over in the air, forwards or backwards, no elbow whips round as they tuck in and open out', (t) => {
  let seed = 7;
  t.mock.method(Math, 'random', () => (seed = (seed * 48271) % 2147483647) / 2147483647);
  for (const kind of [0, 1]) for (const way of [1, -1]) for (const secs of [0.8, 1.1]) {
    const f = figure(kind);
    for (let i = 0; i < 60; i++) f.pose({}), f.seen();
    f.look();
    for (let i = 0; i < secs * 60; i++) f.pose({ air: 1.2, vy: (13 * secs) / 2 - 13 * i * dt, flip: (way * Math.PI * 2 * i * dt) / secs, ground: () => -1.2 }), f.seen();
    const top = f.look(), all = `figure ${kind}, ${way > 0 ? 'over forwards' : 'over backwards'} in ${secs} s: ${said(top)} m/s in one frame`;
    if (process.env.SAY) console.log(all);
    assert.ok(top.elbowL < 7 && top.elbowR < 7, all);
    f.dispose();
  }
});
