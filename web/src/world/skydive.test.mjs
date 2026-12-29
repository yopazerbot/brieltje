// A whole drop on each of the four figures a player wears, in everyday clothes and in combat gear (world/skydive.ts on world/
// bodyPose.ts, the harness of world/harness.ts, flown by world/parachutes.ts), measured on the bones as they are drawn. (28 Dec
// 2026: hands bent back at the wrist, thighs crossed and feet turned out sideways, the head a quarter turn aside, the pack off
// the back like a box and a strap loose under the hips.)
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
// The same gusts and the same first turn every time.
let seed = 11;
Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const THREE = await import('three');
const { bodyReady, buildSwat, restSkeleton } = await import('../net/swat.ts');
const { shapeOf } = await import('../net/everyday.ts');
const { ARM_AT, ANGLES, AT, LIMITS, Person, nameOf } = await import('./bodyPose.ts');
const { fitted, fitting, whole } = await import('./harness.ts');
const { Parachutes } = await import('./parachutes.ts');
const { Skydive } = await import('./skydive.ts');
const { DropView } = await import('./dropView.ts');
const { Torch } = await import('./torch.ts');
const { DROP, dropStep } = await import('../../shared/parachute.mjs');

const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), paint = new THREE.MeshBasicMaterial(), dt = 1 / 60, DEG = 180 / Math.PI;
const FIGURES = [['man', 0, true], ['woman', 1, true], ['armoured man', 0, false], ['armoured woman', 1, false]];
/** One of them, on their feet in the air. */
async function figure([, shape, dressed]) {
  assert.ok(await bodyReady(shape));
  const dress = dressed ? { of: await shapeOf(shape, restSkeleton(shape)), cloth: () => new THREE.MeshStandardMaterial() } : null;
  const body = buildSwat('', '#888888', { main: '#444444', dark: '#222222' }, paint, box, box, null, undefined, shape, undefined, dress);
  const holder = new THREE.Group().add(body.root), scene = new THREE.Group().add(holder);
  let cloth = null;
  body.root.traverse((o) => void (o.isSkinnedMesh && o.name === (dressed ? 'EverydayFigure' : 'SwatFigure') && (cloth = o)));
  const animate = (more = {}) => body.animate(dt, { speed: 0, forward: 0, side: 0, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: 0, air: 0, vy: 0, seat: null, far: 3, chute: true, ...more });
  for (let i = 0; i < 6; i++) animate();
  return { body, holder, scene, cloth, animate, person: new Person(body.root, holder) };
}
const CALM = { ahead: 0, side: 0, dive: 0, gaze: -0.6, turned: 0, wind: DROP.fallDown, openT: null, steer: 0, brake: 0, fast: 0, air: 90, landed: null };

/** The joints as a doctor measures them, from the bones as they stand (degrees); the figure looks to -z when its heading is 0. */
function measure({ person }) {
  const bones = new Map(person.skeleton.bones.map((b, i) => [b.name, { b, i }]));
  const at = (n) => new THREE.Vector3().setFromMatrixPosition(bones.get(n).b.matrixWorld);
  const m = new THREE.Matrix4();
  /** A direction on the standing body (x left, y up, z ahead) as the bone carries it now. */
  const on = (n, x, y, z) => new THREE.Vector3(x, y, z).transformDirection(m.multiplyMatrices(bones.get(n).b.matrixWorld, person.skeleton.boneInverses[bones.get(n).i]));
  const way = (a, b) => at(b).sub(at(a)).normalize();
  const rest = (a, b) => person.restOf(b).clone().sub(person.restOf(a)).normalize();
  const angle = (s, c) => Math.atan2(s, c) * DEG;
  const out = {};
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const thigh = way(`UpperLeg${s}`, `LowerLeg${s}`), shin = way(`LowerLeg${s}`, `Foot${s}`);
    // The knee's hinge lies square to the thigh, from side to side; its front square to both.
    const long = rest(`UpperLeg${s}`, `LowerLeg${s}`), hinge = new THREE.Vector3(1, 0, 0).addScaledVector(long, -long.x).normalize();
    const across = on(`UpperLeg${s}`, ...hinge), side = across.clone().multiplyScalar(sx), front = across.clone().cross(thigh).negate();
    out[`knee ${s}`] = angle(-shin.dot(front), shin.dot(thigh));
    out[`knee aside ${s}`] = Math.asin(shin.dot(side)) * DEG;
    // The foot, seen along the shin: turned out from where the knee points.
    const r = rest(`Foot${s}`, `Toe${s}`).setY(0).normalize(), toes = on(`Foot${s}`, r.x, 0, r.z);
    const ahead = shin.clone().cross(across); // where the knee points, square to the shin
    out[`foot out ${s}`] = angle(toes.dot(side), toes.dot(ahead));
    out[`toes ${s}`] = Math.asin(Math.max(-1, Math.min(1, toes.dot(shin)))) * DEG;
    out[`sole ${s}`] = on(`Foot${s}`, 0, -1, 0);
    const upper = way(`UpperArm${s}`, `LowerArm${s}`), fore = way(`LowerArm${s}`, `Wrist${s}`), hand = way(`Wrist${s}`, `Middle1${s}`);
    out[`elbow ${s}`] = upper.angleTo(fore) * DEG;
    out[`wrist ${s}`] = fore.angleTo(hand) * DEG;
  }
  const look = on('Head', 0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(m.multiplyMatrices(bones.get('Chest').b.matrixWorld, person.skeleton.boneInverses[bones.get('Chest').i])).invert());
  out.look = angle(look.x, look.z);
  out.nod = Math.asin(look.y) * DEG;
  return out;
}
const joints = (m, where) => {
  for (const s of ['L', 'R']) {
    const inside = (n, a, b) => assert.ok(m[`${n} ${s}`] >= a && m[`${n} ${s}`] <= b, `${where}: ${n} ${s} ${m[`${n} ${s}`].toFixed(0)} degrees`);
    inside('knee', -2, 130);
    inside('knee aside', -4, 4);
    inside('foot out', -5, 5);
    inside('toes', -20, 54);
    inside('elbow', 2, 144);
    inside('wrist', 0, 60);
  }
  assert.ok(Math.abs(m.look) <= 63 && Math.abs(m.nod) < 62, `${where}: the head ${m.look.toFixed(0)} aside, ${m.nod.toFixed(0)} up`);
};

/** The whole of a drop: what is asked, from `from` s on; the figure's place by the game's own rules (shared/parachute.mjs). */
const KEYS = [
  [0, {}], [1.2, { moveY: 1 }], [2.4, { moveY: -1 }], [3.4, { moveX: -1 }], [4.2, { moveX: 1 }], [5, { dive: true }], [6.2, { turn: 3.5 }], [6.6, { turn: -3.5 }], [7.2, {}],
  [7.6, { open: true }], [7.7, {}], [11, { moveX: -1 }], [12.2, { moveX: 1 }], [13.4, { moveY: 1 }], [14.4, { moveY: -1 }], [15.4, {}],
];
/** Flies it with the game's own Parachutes; `each(t, state)` after every picture. */
function fly(f, chutes, { per = 60, end = 4.8, keys = KEYS, own = true, eyes = false, each }) {
  const s = { t: 0, open: null, vx: 0, vz: 0, vy: 0, air: 150 }, eye = new THREE.Vector3(), step = 1 / per;
  let x = 0, z = 0, yaw = 0, down = null, held = {};
  for (let t = 0; down === null || t - down < end; t += step) {
    for (const [from, k] of keys) if (from <= t + 1e-6) held = k;
    if (down === null) {
      if (s.t > 16 && s.air > 9) s.air = 9; // the long glide in the middle left out
      yaw += ((held.turn ?? 0) - (s.open === null ? 0 : (held.moveX ?? 0) * DROP.turn)) * step;
      s.t += step;
      dropStep(s, { moveX: held.moveX ?? 0, moveY: held.moveY ?? 0, dive: !!held.dive, open: !!held.open }, yaw, step);
      s.air = Math.max(0, s.air + Math.min(0, s.vy) * step);
      if (s.air === 0) down = t;
    } else (s.vx *= Math.exp(-step * 3)), (s.vz *= Math.exp(-step * 3));
    x += s.vx * step;
    z += s.vz * step;
    f.holder.position.set(x, s.air, z);
    f.holder.rotation.y = yaw;
    f.scene.updateMatrixWorld();
    const speed = down === null ? 0 : Math.hypot(s.vx, s.vz);
    f.animate({ yaw, speed, forward: speed, air: s.air, chute: down === null || chutes.wears('') });
    eye.set(x, s.air + 2, z + 4);
    const inside = eyes && down !== null; // down, the camera goes from behind you back into your eyes (world/dropView.ts)
    if (inside) eye.set(0, 1.6, Math.max(-0.1, 1.2 - (t - down) * 5)).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(f.holder.position);
    chutes.fly('', f.holder, f.body, '#e0733a', down === null, down === null && s.open !== null, s.air, step, eye, -0.5, own ? { open: s.open, ahead: held.moveY ?? 0, side: held.moveX ?? 0, dive: !!held.dive, outside: !inside } : null);
    each(t, { eye, air: s.air, open: s.open, down: down === null ? null : t - down, yaw });
    chutes.sweep();
  }
}
const chutes = new Parachutes();

test('the box: hips lowest, hands and feet above them, soles up and back, looking ahead, on every figure', async () => {
  for (const who of FIGURES) {
    const f = await figure(who), sky = new Skydive(), at = (n) => new THREE.Vector3().setFromMatrixPosition(f.person.skeleton.getBoneByName(n).matrixWorld), sum = {};
    sky.restart(false);
    const N = 480;
    for (let i = 0; i < 120 + N; i++) {
      sky.step(CALM, dt);
      if (i < 120) continue;
      sky.lay(f.person);
      const m = measure(f), name = `${who[0]} at ${(i * dt).toFixed(1)} s`;
      joints(m, name);
      const hips = at('Body'), head = at('Head');
      for (const s of ['L', 'R']) {
        const hand = at(`Wrist${s}`), knee = at(`LowerLeg${s}`), foot = at(`Foot${s}`), sx = s === 'L' ? -1 : 1, sole = m[`sole ${s}`];
        assert.ok(hand.y > hips.y + 0.03 && foot.y > hips.y + 0.1, `${name}: hand ${(hand.y - hips.y).toFixed(2)}, foot ${(foot.y - hips.y).toFixed(2)} over the hips`);
        assert.ok(hand.z < hips.z - 0.25, `${name}: the hands ahead of the hips`);
        assert.ok(sx * hand.x > 0.2 && sx * hand.x < 0.75 && sx * knee.x > 0.08 && sx * foot.x > 0.08, `${name}: to their own side`);
        assert.ok(sole.y > 0.3 && Math.abs(sole.x) < 0.5, `${name}: the sole faces (${sole.toArray().map((v) => v.toFixed(2))})`);
        for (const k of [`wrist ${s}`, `sole ${s}`]) sum[k] = (sum[k] ?? 0) + (k.startsWith('sole') ? Math.abs(sole.x) : m[k]) / N;
      }
      assert.ok(head.z < hips.z - 0.4 && Math.abs(m.look) < 14, `${name}: looks ${m.look.toFixed(0)} aside`);
    }
    for (const s of ['L', 'R']) assert.ok(sum[`wrist ${s}`] < 26 && sum[`sole ${s}`] < 0.32, `${who[0]}: wrist ${sum[`wrist ${s}`].toFixed(0)}, sole aside ${sum[`sole ${s}`].toFixed(2)}`);
  }
});

test('what is asked shows in the head first, then the shoulders, the legs, and the heading last', () => {
  const sky = new Skydive(), half = {}, to = {};
  const now = () => ({ look: sky.laid[AT.look], bank: sky.bank.a, knee: sky.laid[ANGLES - 2] - sky.laid[ANGLES - 7] });
  sky.restart(false);
  for (let i = 0; i < 240; i++) sky.step({ ...CALM, wind: 0 }, dt);
  const from = now(), rows = [];
  for (let i = 0; i < 180; i++) sky.step({ ...CALM, wind: 0, side: 1 }, dt), rows.push(now());
  for (const k of Object.keys(from)) {
    to[k] = rows.at(-1)[k] - from[k];
    half[k] = rows.findIndex((r) => (r[k] - from[k]) / to[k] > 0.5) * dt;
  }
  assert.ok(to.bank > 15 && to.look < -8, `banks ${to.bank.toFixed(0)}, looks ${to.look.toFixed(0)}`);
  assert.ok(half.look < half.bank && half.bank < half.knee && half.knee < 0.5, JSON.stringify(half));
  // The view swung round to the left: the head is there while the hips are still on their way.
  for (let i = 0; i < 240; i++) sky.step({ ...CALM, wind: 0 }, dt);
  for (let i = 0; i < 12; i++) sky.step({ ...CALM, wind: 0, turned: 0.07 }, dt);
  const hips = sky.yaw.a;
  assert.ok(hips < -25, `the hips ${hips.toFixed(0)} behind the view`);
  for (let i = 0; i < 90; i++) sky.step({ ...CALM, wind: 0 }, dt);
  assert.ok(Math.abs(sky.yaw.a) < 4, `and there: ${sky.yaw.a.toFixed(1)}`);
});

for (const who of FIGURES) {
  test(`a whole drop, ${who[0]}: no joint past what it allows, nothing jumps, the hands on their loops`, async () => {
    const f = await figure(who), was = new Map(), v = new THREE.Vector3(), inv = new THREE.Matrix4();
    await chutes.load();
    assert.equal(f.scene.children.length, 1);
    const parts = f.holder.children.length;
    let held = 0, worst = 0, wore = false;
    fly(f, chutes, {
      each(t, s) {
        const name = `${who[0]} at ${t.toFixed(2)} s`;
        f.scene.updateMatrixWorld();
        inv.copy(f.holder.matrixWorld).invert();
        for (const n of ['WristL', 'WristR', 'FootL', 'FootR', 'Head', 'Body']) {
          v.setFromMatrixPosition(f.person.skeleton.getBoneByName(n).matrixWorld).applyMatrix4(inv);
          assert.ok(Number.isFinite(v.x + v.y + v.z), `${name}: ${n} has no place`);
          const old = was.get(n);
          if (old && t > dt * 1.5) assert.ok(old.distanceTo(v) < 0.2, `${name}: ${n} goes ${old.distanceTo(v).toFixed(2)} m in a picture`);
          was.set(n, v.clone());
        }
        if (s.down === null) joints(measure(f), name);
        wore ||= chutes.wears('');
        const rig = f.holder.children.at(-1).getObjectByName?.('Toggle_L');
        if (rig && s.down === null && s.open > 2.2) {
          const row = new THREE.Vector3(), palm = new THREE.Vector3();
          [rig, f.holder.getObjectByName('Toggle_R')].forEach((loop, i) => {
            f.person.grip(i, palm, row);
            worst = Math.max(worst, loop.getWorldPosition(v).distanceTo(palm));
            held++;
          });
        }
      },
    });
    assert.ok(wore && held > 200, `wore it ${wore}, held ${held}`);
    assert.ok(worst < 0.03, `a loop ${worst.toFixed(3)} m from its hand`);
    // All of it gone again: the canopy, the harness on the ground.
    assert.equal(f.scene.children.length, 1);
    assert.equal(f.holder.children.length, parts);
    assert.ok(!chutes.wears(''));
  });
}

test('down and up again at once (a quick respawn): the second drop is as the first, the loops on the risers until the hands have them', async () => {
  const f = await figure(FIGURES[0]), at = (n) => f.holder.getObjectByName(n).getWorldPosition(new THREE.Vector3());
  await chutes.load();
  for (const run of [1, 2]) {
    let seen = 0;
    fly(f, chutes, {
      keys: [[0, {}], [1, { open: true }], [1.05, {}]], end: 0.6,
      each(t, s) {
        if (s.down !== null || !(s.open > 0.65) || s.open > 1) return;
        f.scene.updateMatrixWorld();
        for (const side of ['L', 'R']) {
          const up = at(`Toggle_${side}`).distanceTo(at(`RiserRear_${side}`));
          assert.ok(up > 0.25 && up < 0.32, `drop ${run}, ${s.open.toFixed(2)} s open: loop ${side} ${up.toFixed(2)} m from the riser's foot`);
          seen++;
        }
      },
    });
    assert.ok(seen > 30);
  }
});

test('down and back in your own eyes: the harness you are out of is seen only once it lies behind you', async () => {
  const f = await figure(FIGURES[0]);
  await chutes.load();
  let hidden = 0, seen = 0;
  fly(f, chutes, {
    keys: [[0, {}], [1, { open: true }], [1.05, {}]], end: 2, eyes: true,
    each(t, s) {
      const shed = chutes.flights.get('')?.shed;
      if (s.down === null || !shed) return;
      if (!shed.mesh.visible) return void hidden++;
      seen++;
      const ahead = (s.eye.x - shed.at.x) * Math.sin(s.yaw) + (s.eye.z - shed.at.z) * Math.cos(s.yaw);
      assert.ok(ahead < -0.1, `${s.down.toFixed(2)} s down: the pack ${ahead.toFixed(2)} m before the camera`);
    },
  });
  assert.ok(hidden > 5 && seen > 60, `hidden in ${hidden} pictures, seen in ${seen}`);
});

test('let go of on a roof, the canopy slips off past its edge and the harness lies on the tiles, both gone soon; on the flat they lie longer', async () => {
  const f = await figure(FIGURES[1]), spot = new THREE.Vector3();
  await chutes.load();
  for (const [what, steep, lies] of [['on the flat', 0, 4.6], ['on a ridge', 1, 2.1]]) {
    let last = 0, sunk = 0, lay = 0;
    chutes.ground = (x, z, y) => (-steep * Math.abs(x - spot.x) <= y ? -steep * Math.abs(x - spot.x) : -7);
    fly(f, chutes, {
      keys: [[0, {}], [1, { open: true }], [1.05, {}]], end: 5,
      each(t, s) {
        if (s.down === null) return void spot.copy(f.holder.position);
        const g = chutes.flights.get('');
        if (!g) return;
        last = s.down;
        sunk = g.base.y - g.frame.position.y;
        if (!g.shed || s.down < 1.2) return;
        lay++;
        assert.ok(Math.abs(g.shed.y - chutes.ground(g.shed.at.x, g.shed.at.z, g.shed.y + 0.3) - 0.03) < 0.01, `${what}, ${s.down.toFixed(2)} s down: the pack ${g.shed.y.toFixed(2)} m high`);
      },
    });
    assert.ok(Math.abs(last - lies) < 0.05 && lay > 40, `${what}: there for ${last.toFixed(2)} s`);
    assert.ok(steep ? sunk > 7 : sunk < 0.51, `${what}: the canopy ${sunk.toFixed(1)} m lower in the end`);
  }
  chutes.ground = null;
});

test('your torch at night: out before you from the step out to the ground, none of you in its beam', async () => {
  const f = await figure(FIGURES[1]), camera = new THREE.PerspectiveCamera(72, 1.6, 0.1, 100), way = new THREE.Vector3(), v = new THREE.Vector3();
  const view = new DropView(() => f.body, f.holder, () => -1e3), torch = new Torch(new THREE.Scene(), () => view.lamp(camera));
  await chutes.load();
  view.begin();
  fly(f, chutes, {
    end: 0.5,
    each(t, s) {
      const { x, z } = f.holder.position, state = { x, z, feet: s.air, yaw: s.yaw, pitch: -0.45 + 0.6 * Math.sin(t * 1.3), chute: s.down === null ? t : null, canopy: s.down === null ? s.open : null, air: s.air, steer: 0 };
      camera.position.set(x, s.air + 1.6, z);
      view.stays = true;
      view.update(dt, camera, state, true);
      camera.updateMatrixWorld();
      torch.update(camera, 1, dt);
      assert.ok(view.outside);
      way.copy(torch.light.target.position).sub(torch.light.position).normalize();
      f.scene.updateMatrixWorld();
      for (const b of f.person.skeleton.bones) {
        v.setFromMatrixPosition(b.matrixWorld).sub(torch.light.position);
        assert.ok(v.dot(way) < 0 || v.angleTo(way) > torch.light.angle * 1.5, `${t.toFixed(2)} s: ${b.name} ${v.dot(way).toFixed(2)} m into the beam`);
      }
    },
  });
});

test('on a slow page too, and as another player is seen (their keys unknown)', async () => {
  for (const [per, own] of [[12, true], [20, false], [60, false]]) {
    const f = await figure(FIGURES[1]);
    await chutes.load();
    Object.assign(chutes, { pace: 0, sew: Infinity }); // another's harness is cut in its turn, a little each picture (sweep): here at once
    fly(f, chutes, {
      per, own,
      each(t, s) {
        if (s.down !== null) return;
        joints(measure(f), `at ${per} pictures a second, ${t.toFixed(2)} s`);
        assert.ok(t < 1.5 / per || chutes.wears(''), `at ${per} pictures a second, ${t.toFixed(2)} s: no harness on`);
      },
    });
  }
});

test("somebody else's harness: cut a little each picture, and the same as one cut at once", async () => {
  // (28 Dec 2026: the first of a build to jump out held up everybody else's picture for 50 ms.)
  const f = await figure(FIGURES[0]), at = fitted(f.cloth, f.person), work = fitting(Object.assign(Object.create(f.cloth), { name: 'as new' }), f.person);
  let step = work.next(), steps = 1;
  for (; !step.done; step = work.next()) steps++;
  assert.ok(steps > 20, `measured in ${steps} steps`);
  const fit = step.value;
  for (const fine of [false, true]) {
    whole(at.cut(fine));
    const parts = [...fit.cut(fine)].length;
    assert.ok(parts > 12, `cut in ${parts} steps`);
    for (const k of ['packed', 'open']) for (const a of ['position', 'color', 'skinIndex', 'skinWeight']) assert.deepEqual(fit.worn(fine)[k].attributes[a].array, at.worn(fine)[k].attributes[a].array);
    if (!fine) assert.equal(fit.worn(true), fit.worn(false), 'from near by the plain one, until the other is cut');
  }
  assert.ok(fit.worn(true).packed.index.count > 3 * fit.worn(false).packed.index.count);
});

test('a harness that cannot be cut is an error each time somebody asks for it, never a wait without end', async () => {
  const f = await figure(FIGURES[0]), torn = Object.assign(Object.create(f.cloth), { name: 'torn', geometry: new THREE.BufferGeometry() });
  for (let i = 0; i < 2; i++) assert.throws(() => whole(fitting(torn, f.person))); // (the second time round it went on and on)
});

test("the pack is closed on the body's side: on the ground with its straps up you don't look through it", async () => {
  // (Seen on film, 29 Dec 2026: grass where the pack's back should have been. On a back nobody sees that side.)
  for (const who of FIGURES) {
    const f = await figure(who), fit = fitted(f.cloth, f.person), ray = new THREE.Raycaster(), top = f.person.restOf('Neck').y - 0.08, low = f.person.restOf('Hips').y + 0.05;
    for (const fine of [true, false]) {
      whole(fit.cut(fine));
      for (const [form, g] of Object.entries(fit.worn(fine))) {
        const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); // drawn from one side, as it is in the game
        for (let y = low; y <= top; y += 0.04) for (const x of [-0.07, -0.03, 0, 0.03, 0.07]) {
          ray.set(new THREE.Vector3(x, y, 0.02), new THREE.Vector3(0, 0, -1));
          assert.ok(ray.intersectObject(mesh)[0]?.distance < 0.25, `${who[0]}, ${fine ? 'fine' : 'plain'}, ${form}: open at ${x.toFixed(2)}, ${y.toFixed(2)}`);
        }
      }
    }
  }
});

test('the harness: close to the back and round the legs in every pose, cut to all four, and not too fine', async () => {
  for (const who of FIGURES) {
    const f = await figure(who), fit = fitted(f.cloth, f.person);
    for (const [fine, most] of [[true, 9000], [false, 1600]]) {
      whole(fit.cut(fine));
      const { packed, open } = fit.worn(fine), faces = packed.index.count / 3;
      assert.ok(faces > most / 4 && faces < most, `${who[0]}: ${faces} faces`);
      assert.equal(open.index, packed.index);
      for (const g of [packed, open]) assert.ok(g.attributes.position.array.every(Number.isFinite) && g.attributes.skinWeight.array.every((w) => w >= 0 && w <= 1.0001));
    }
    const g = fit.worn(true).packed, worn = new THREE.SkinnedMesh(g, paint);
    worn.bind(f.person.skeleton, new THREE.Matrix4());
    /** Every point of a mesh where its bones have it, straight from the bones. */
    const placed = (mesh, only = null) => {
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes, out = new Float32Array(position.count * 3), p = new THREE.Vector3(), q = new THREE.Vector3(), sum = new THREE.Vector3();
      const ms = mesh.skeleton.bones.map((b, k) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[k]));
      for (let i = 0; i < position.count; i++) {
        if (only && !only(i)) continue;
        p.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
        sum.set(0, 0, 0);
        for (let c = 0; c < 4; c++) if (skinWeight.getComponent(i, c) > 0) sum.addScaledVector(q.copy(p).applyMatrix4(ms[skinIndex.getComponent(i, c)]), skinWeight.getComponent(i, c));
        sum.toArray(out, i * 3);
      }
      return out;
    };
    for (const [pose, ask] of Object.entries({ box: {}, 'to the left': { side: -1 }, 'back slide': { ahead: -1 }, track: { ahead: 1 }, hanging: { openT: 9, wind: 5 } })) {
      const sky = new Skydive();
      sky.restart(false, ask.openT ?? null);
      for (let i = 0; i < 200; i++) sky.step({ ...CALM, ...ask }, dt);
      sky.lay(f.person);
      f.scene.updateMatrixWorld(true);
      const cloth = placed(f.cloth), C = 0.04, cells = new Map(), key = (x, y, z) => (Math.floor(x / C) * 73856093) ^ (Math.floor(y / C) * 19349663) ^ (Math.floor(z / C) * 83492791);
      for (let i = 0; i < cloth.length; i += 3) {
        const k = key(cloth[i], cloth[i + 1], cloth[i + 2]);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(i);
      }
      const near = (x, y, z) => {
        let best = 1;
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) for (const i of cells.get(key(x + a * C, y + b * C, z + c * C)) ?? []) best = Math.min(best, Math.hypot(cloth[i] - x, cloth[i + 1] - y, cloth[i + 2] - z));
        return best;
      };
      // By patches of 5 cm of the standing body: in each, what of the harness comes nearest the cloth; of the pack its rim, left and right.
      const at = placed(worn), patches = new Map(), { position } = g.attributes;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), pack = position.getZ(i) < -0.03 && Math.abs(x) < 0.15;
        if (pack && Math.abs(x) < 0.075) continue; // the pad on the body's side is within the cloth: it says nothing of the rim
        const k = `${pack} ${pack ? x < 0 : Math.round(x / 0.05)} ${Math.round(position.getY(i) / 0.05)}`;
        const d = near(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]), was = patches.get(k);
        if (!was || d < was[0]) patches.set(k, [d, x, position.getY(i), position.getZ(i)]);
      }
      const all = [...patches.values()].sort((a, b) => b[0] - a[0]);
      assert.ok(all.length > 60, `${all.length} patches`);
      assert.ok(all[0][0] < 0.07 && all[Math.floor(all.length / 2)][0] < 0.03, `${who[0]}, ${pose}: ${all.slice(0, 3).map(([d, ...p]) => `${(d * 100).toFixed(1)} cm off at ${p.map((x) => x.toFixed(2))}`).join('; ')}, half within ${(all[Math.floor(all.length / 2)][0] * 100).toFixed(1)}`);
    }
  }
});
