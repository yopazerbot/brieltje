// A passenger in a car or the helicopter (net/swat.ts LAP): the hands lie flat on the thighs, palms down, the fingers not
// curled, level or banked. (25 Dec 2026: they hung between the thighs, half closed on nothing.)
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
    const file = new URL(`../../public${String(r.url ?? r)}`, import.meta.url);
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('', { status: 404 });
  },
});
const THREE = await import('three');
const { bodyReady, buildSwat } = await import('../net/swat.ts');
assert.ok((await bodyReady(0)) && (await bodyReady(1)), 'the models are in');

/** A passenger's seat as world/heliPeople.ts and world/carPeople.ts give it, the machine turned by `frame`: the feet, and the hands before they lie down. */
function seated(frame) {
  const hip = new THREE.Vector3(3, 1.2, -2), at = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(frame).add(hip);
  const quat = frame.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, 0, 0)));
  const root = hip.clone().add(new THREE.Vector3(0, -0.8, 0).applyQuaternion(quat));
  return { root, quat, car: { feet: [at(-0.07, -0.378, -0.363), at(0.07, -0.378, -0.363)], hands: [at(-0.12, 0.13, -0.1), at(0.12, 0.13, -0.1)], head: 0, knees: 0.14, frame, lap: true } };
}
for (const woman of [false, true]) test(`the hands on the lap: ${woman ? 'the woman' : 'the man'}`, () => {
  const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), paint = new THREE.MeshBasicMaterial();
  const body = buildSwat('', '#888888', { main: '#444444', dark: '#222222' }, paint, box, box, null, undefined, woman ? 1 : 0);
  for (const [name, roll, pitch] of [['level', 0, 0], ['banked', 0.5, 0], ['nose down', 0.1, -0.3]]) {
    const { root, quat, car } = seated(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, roll, 'YXZ')));
    body.root.position.copy(root);
    body.root.quaternion.copy(quat);
    for (let i = 0; i < 90; i++) body.animate(1 / 60, { speed: 0, forward: 0, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: 0, air: 0, vy: 0, seat: 0, far: 3, car, bike: null });
    body.root.updateMatrixWorld(true);
    const bone = (n) => body.root.getObjectByName(n).getWorldPosition(new THREE.Vector3());
    for (const s of ['L', 'R']) {
      const knuckle = bone('Middle1' + s), wrist = bone('Wrist' + s), thigh = new THREE.Line3(bone('UpperLeg' + s), bone('LowerLeg' + s)).closestPointToPoint(knuckle, true, new THREE.Vector3());
      const x = knuckle.clone().sub(wrist).normalize(), across = bone('Pinky1' + s).sub(bone('Index1' + s)), palm = (s === 'L' ? across.clone().cross(x) : x.clone().cross(across)).normalize();
      const off = thigh.clone().sub(knuckle), far = off.length();
      assert.ok(far > 0.1 && far < 0.15, `${name}, ${s}: ${(far * 100).toFixed(1)} cm from the thigh's bone`);
      const faces = (Math.acos(Math.min(1, palm.dot(off.normalize()))) * 180) / Math.PI;
      assert.ok(faces < 35, `${name}, ${s}: the palm on the thigh (${faces.toFixed(0)} degrees off)`);
      const curl = (Math.acos(Math.min(1, bone('Middle3' + s).sub(knuckle).normalize().dot(x))) * 180) / Math.PI;
      assert.ok(curl < 40, `${name}, ${s}: the fingers lie, ${curl.toFixed(0)} degrees curled`);
    }
  }
});
