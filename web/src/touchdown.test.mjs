// Down under a parachute with its brake held (back): that key steered the canopy, so it is no step back on the ground until it is
// let go of and pressed again (player.ts braking). The glide is run out ahead and comes to a stand. (28 Dec 2026: every braked
// landing ended in a turn on the spot and a walk back towards the camera.)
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
const { Player } = await import('./player.ts');
const { World } = await import('./world/collision.ts');
const { FootCam } = await import('./world/footCam.ts');

const NONE = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, jumpPressed: false, jumpHeld: false, downHeld: false };
const DT = 1 / 60, X = -351, Z = -1230; // an open field
/** Down from 60 m, canopy open at once, `keys(p, t)` held (t: s since the touchdown, or null in the air); how far on it went from there, a picture each. */
function land(keys, secs) {
  const p = new Player(new World([], 0), { x: X, z: Z, yaw: 0 }), camera = new THREE.PerspectiveCamera(), way = [];
  p.place(X, Z, p.ground.y + 60, 0, 0);
  p.startDrop();
  let from = null;
  for (let i = 0; i < 60 * 60 && way.length < secs * 60; i++) {
    const input = { ...NONE, jumpPressed: i === 5, ...keys(p, from === null ? null : way.length * DT) };
    p.braking(input);
    p.update(DT, input, camera);
    if (p.chute === null) way.push((from ??= p.z) - p.z);
  }
  assert.ok(from !== null, 'it came down');
  return way;
}

/** You as the page plays you from behind: a picture with these keys, in main.ts's order. */
function behind(world, x, z) {
  const p = new Player(world, { x, z, yaw: 0 }), camera = new THREE.PerspectiveCamera(), figure = { root: new THREE.Group(), animate() {}, hits: [] };
  const cam = new FootCam(() => figure, () => '', new THREE.Group(), world);
  Object.assign(cam, { third: true });
  Object.assign(p, { canFly: false });
  return { p, cam, camera, step(keys) {
    const input = { ...NONE, ...keys };
    Object.assign(p, { facing: cam.facing, ownWay: cam.facing !== null, filmed: cam.films });
    p.braking(input);
    p.update(DT, input, camera, 0);
    cam.wish = p.asked(input);
    const now = {
      x: p.x, z: p.z, feet: p.feet, eyeY: p.eyeY, yaw: p.yaw, pitch: p.pitch, crouching: false, flying: false, wants: { x: p.wantX, z: p.wantZ }, heavy: p.heavy, coils: p.coils, air: 0, alive: true, armed: false,
      aiming: false, firing: false, scope: false, weapon: 'pistol', touch: false, dropping: p.chute !== null,
    };
    cam.follow(DT, camera, now);
    cam.pose(DT, camera, now, p.chute !== null);
  } };
}

test('braked down to the ground, your figure keeps facing the way it glides', () => {
  // (28 Dec 2026: in the picture of the touchdown the brake still counted as a wish to go back: it whirled round, 171 degrees in
  // 0.3 s, and glided on backwards.)
  for (const keys of [{ moveY: -1 }, { moveY: 1 }, {}]) {
    const { p, cam, step } = behind(new World([], 0), X, Z);
    for (let i = 0; i < 30; i++) step({});
    p.place(X, Z, p.ground.y + 25, 0, 0);
    p.startDrop();
    let off = 0, after = 0;
    for (let i = 0; i < 60 * 60 && after < 90; i++) {
      step({ jumpPressed: i === 5, ...keys });
      if (p.chute === null) after++, (off = Math.max(off, Math.abs(cam.facing ?? p.yaw)));
    }
    assert.ok(after === 90 && off < 0.05, `${JSON.stringify(keys)}: ${((off * 180) / Math.PI).toFixed(0)} degrees round`);
  }
});

test('with a wall at your back the view is in your eyes, and you go and jump as from your own eyes', () => {
  // (28 Dec 2026: in a narrow passage you got the body's weight and the jump's bend of the knees, without seeing them.)
  const flat = behind(new World([], 0), 0, 14);
  for (let i = 0; i < 30; i++) flat.step({});
  const G = flat.p.feet, block = (x0, z0, x1, z1, y0, y1) => ({ m: 'concrete', y0, y1, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
  // A passage 0.8 m wide, you look across it.
  const narrow = [block(-20, 14.4, 20, 14.6, G - 1, G + 3), block(-20, 13.4, 20, 13.6, G - 1, G + 3), block(-20, 13.4, 20, 14.6, G + 2.3, G + 2.6)];
  const goes = (blocks) => {
    const { p, cam, step } = behind(new World(blocks, 0), 0, 14);
    p.place(0, 14, G, 0, 0);
    for (let i = 0; i < 90; i++) step({});
    const seen = cam.films;
    for (let i = 0; i < 6; i++) step({ moveX: 1 });
    const v = Math.hypot(p.vx, p.vz);
    for (let i = 0; i < 90; i++) step({});
    let frames = 1;
    step({ jumpPressed: true, jumpHeld: true });
    for (; !(p.vy > 0) && frames < 30; frames++) step({ jumpHeld: true });
    return { seen, v, frames };
  };
  const open = goes([]), shut = goes(narrow);
  assert.ok(open.seen && open.v < 0.7 && open.frames > 5, JSON.stringify(open));
  assert.ok(!shut.seen && shut.v > 0.8 && shut.frames === 1, JSON.stringify(shut));
});

test('braked down to the ground and held on: a few steps on, a stand, and not back', () => {
  const way = land(() => ({ moveY: -1 }), 4);
  assert.ok(way.every((d, i) => i === 0 || d >= way[i - 1] - 1e-6), 'never back');
  assert.ok(way.at(-1) > 0.5 && way.at(-1) < 3, `${way.at(-1).toFixed(2)} m on`);
  assert.ok(way.at(-1) - way.at(-60) < 0.01, 'and stands');
});

test('let go of and pressed again it is a step back as ever, and any other key works at once', () => {
  const back = land((p, t) => ({ moveY: t === null || t < 1.5 || t > 1.7 ? -1 : 0 }), 4);
  assert.ok(back.at(-1) < back[95] - 1, `back ${(back[95] - back.at(-1)).toFixed(2)} m`);
  const on = land((p, t) => ({ moveY: t === null ? -1 : 1 }), 2);
  assert.ok(on.at(-1) > 3, `on ${on.at(-1).toFixed(2)} m`);
  const walked = land((p, t) => (t === null ? {} : { moveY: -1 }), 2);
  assert.ok(walked.at(-1) < -2, 'not braking before: back at once');
});
