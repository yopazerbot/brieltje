// What you see of somebody is what a shot hits: the boxes a shot is tried against (net/swat.ts hits) go over with the body as it
// leans. (28 Dec 2026: the body's stood upright on the feet while the chest went up to 38 cm ahead of them: seen from the side,
// half the shots at the middle of the chest of someone jogging to and fro went through. 29 Dec 2026: with the recordings of people
// (net/moves.ts) one in ten at someone turning round, down on both legs; and as the box got shorter to follow them down, a strip of
// 16 cm between it and the head of somebody who crouched.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../../../tools/dev/pose_compare.mjs'; // the game's modules in node

const THREE = await import('three');
const { bodyReady, buildSwat, playMoves } = await import('./swat.ts');
const recorded = await import('./moves.ts'), file = readFileSync(new URL('../../public/models/moves.bin', import.meta.url));
recorded.giveMoves(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const { footStep, ownStep, stopsIn } = await import('../footMove.ts');
const { another } = await import('../../../tools/dev/figure_lab.mjs');
assert.ok((await bodyReady(0)) && (await bodyReady(1)), 'the models are in');

const headBox = new THREE.SphereGeometry(0.15, 8, 6), bodyBox = new THREE.BoxGeometry(0.5, 1.45, 0.42); // as net/avatars.ts has them
const HZ = 60, DT = 1 / HZ, JOG = 2.45, SPRINT = 3.5;
/** The way they ask to go (m/s ahead, minus: back where they came from) by the time (s). */
const MOVES = {
  'sets off and stops at a jog': (t) => (t % 1.7 < 1 ? JOG : 0),
  'sets off and stops at a sprint': (t) => (t % 2.1 < 1.4 ? SPRINT : 0),
  'jogs to and fro': (t) => (Math.floor(t / 1.2) % 2 ? -JOG : JOG),
  'jogs on': () => JOG,
  stands: () => 0,
};

/** The bones of a figure's chest and hips, and the middle of its chest as its Torso has it. */
function aims(body) {
  let mesh = null;
  body.root.traverse((o) => { if (o.name === 'SwatFigure') mesh = o; });
  const { bones } = mesh.skeleton, torso = bones.findIndex((b) => b.name === 'Torso'), chest = new THREE.Box3(), p = new THREE.Vector3();
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes, toBone = mesh.skeleton.boneInverses[torso];
  for (let i = 0; i < position.count; i++) for (let c = 0; c < 4; c++) {
    if (skinIndex.getComponent(i, c) === torso && skinWeight.getComponent(i, c) > 0.6) chest.expandByPoint(p.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix));
  }
  // Half-way between the front of the chest and the back under the pack: 12 cm in.
  const middle = new THREE.Vector3((chest.min.x + chest.max.x) / 2, (chest.min.y + chest.max.y) / 2, chest.max.z - 0.12).applyMatrix4(toBone);
  return { torso: bones[torso], pelvis: bones.find((b) => b.name === 'Body'), middle };
}
const LEFT = Math.PI / 2, RIGHT = -Math.PI / 2, dir = new THREE.Vector3(), ray = new THREE.Raycaster();
/** How many of the shots at these places, from these sides of one who faces `face`, hit nothing. */
function missed(body, places, face, sides) {
  let miss = 0;
  for (const at of places) for (const side of sides) {
    dir.set(Math.sin(face + side), 0, Math.cos(face + side));
    ray.set(at.clone().addScaledVector(dir, -8), dir);
    if (!ray.intersectObjects(body.hits, false).length) miss++;
  }
  return miss;
}
/** The middle of the chest, the hips and the belly between them. */
function trunk({ torso, pelvis, middle }) {
  const chest = middle.clone().applyMatrix4(torso.matrixWorld), low = new THREE.Vector3().setFromMatrixPosition(pelvis.matrixWorld);
  return [chest, low, chest.clone().lerp(low, 0.5)];
}

/** The share of shots at the middle of the drawn chest, the hips and the belly between them that hit nothing, from the left, the right and ahead of them. */
function through(kind, step, keys, more) {
  const real = Math.random;
  let seed = 5;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  try {
    const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), headBox, bodyBox, null, undefined, kind), holder = new THREE.Group().add(body.root);
    const at = aims(body);
    const v = { x: 0, z: 0 }, slow = step === ownStep;
    let face = 0, rest = null, shots = 0, miss = 0;
    for (let i = 0; i < 9 * HZ; i++) {
      const wish = keys(i * DT), went = Math.abs(v.z);
      if (wish) rest = null;
      else rest ??= { x: 0, z: holder.position.z + Math.sign(v.z) * stopsIn(went, slow) };
      step(v, 0, -wish, DT, 1);
      holder.position.z += v.z * DT;
      if (wish) face += Math.atan2(Math.sin((wish > 0 ? 0 : Math.PI) - face), Math.cos((wish > 0 ? 0 : Math.PI) - face)) * (1 - Math.exp(-DT * 11));
      holder.rotation.y = face;
      holder.updateMatrixWorld(true);
      body.animate(DT, { speed: went, forward: -v.z * Math.cos(face), side: -v.z * Math.sin(face), armed: true, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'rifle', yaw: face, air: 0, vy: 0, look: slow ? { yaw: 0, pitch: 0 } : null, ground: () => 0, rest, seat: null, far: 5, ...more });
      if (i < HZ || i % 3) continue;
      holder.updateMatrixWorld(true);
      (shots += 9), (miss += missed(body, trunk(at), face, [LEFT, RIGHT, 0]));
    }
    body.dispose?.();
    return miss / shots;
  } finally {
    Math.random = real;
  }
}

for (const kind of [0, 1]) for (const [step, who] of [[footStep, 'from their own eyes'], [ownStep, 'from behind']]) {
  test(`${kind ? 'a woman' : 'a man'}, ${who}: every shot at the middle of the chest, the belly and the hips hits, however they go`, () => {
    for (const people of [true, false]) for (const [name, keys] of Object.entries(MOVES)) for (const more of [{}, { crouch: true }]) {
      playMoves(people ? recorded : null); // (turning, setting off and stopping as recorded people do, or as on Low)
      const share = through(kind, step, keys, more);
      if (process.env.SAY) console.log(kind, who, name, more, people, `${(share * 100).toFixed(1)} %`);
      assert.ok(share === 0, `${name}${more.crouch ? ', crouched' : ''}${people ? ', as recorded people' : ''}: ${(share * 100).toFixed(1)} % go through`);
    }
  });
}

/** Another player as you see them, network and all: what they hold by the time (s), and their hit box looked at every few pictures. */
const GO = { moveY: 1 }, RUN = { moveY: 1, sprint: true }, BACK = { moveY: -1, sprint: true }, LOW = { downHeld: true }, AIM = { aiming: true };
const seen = {
  'turning round and back': [(t) => (Math.floor(t / 0.9) % 2 ? BACK : RUN)],
  'off and to a stand': [(t) => (t % 1.6 < 0.9 ? RUN : {})],
  'round at a jog, off to the side': [(t) => [GO, { moveY: -1 }, { moveX: 1 }][Math.floor(t / 0.8) % 3]],
  'on the run, aiming': [(t) => (Math.floor(t / 1.1) % 2 ? { moveY: -1 } : GO), AIM],
};
const still = { stands: [() => ({})], 'stands, aiming': [() => ({}), AIM], jogs: [() => GO], sprints: [() => RUN], crouched: [() => LOW], 'crouched, aiming': [() => LOW, AIM], 'crouched, on the go': [() => ({ ...GO, ...LOW })] };
const watch = (kind, [keys, state = {}], look) => {
  let n = 0, at = null;
  another({ kind, seed: 7, secs: 4.5, keys: (t) => (t < 0.2 ? {} : keys(t)), state: () => ({ armed: true, weapon: 'rifle', ...state }), sees: (t, body) => {
    if (++n < 70 || n % 4) return;
    body.root.parent.updateMatrixWorld(true);
    look(body, (at ??= aims(body)), body.root.parent.rotation.y);
  } });
};

test('another player on your screen, who turns round, sets off and stops as recorded people do: every shot at their chest, belly and hips hits', () => {
  for (const [name, scene] of Object.entries(seen)) for (const kind of [0, 1]) {
    let shots = 0, miss = 0;
    watch(kind, scene, (body, at, face) => ((shots += 9), (miss += missed(body, trunk(at), face, [LEFT, RIGHT, 0]))));
    if (process.env.SAY) console.log(kind, name, `${miss} of ${shots}`);
    assert.ok(shots > 400 && miss === 0, `${name}: ${miss} of ${shots} go through`);
  }
});

test('a shot at a leg you see hits it, wherever it goes; one beside it, or at nothing at all, does not', () => {
  // (29 Dec 2026: a foot planted far ahead stood outside their boxes, and three in ten of the shots at the legs of somebody turning round went through.)
  const at = (body, name) => new THREE.Vector3().setFromMatrixPosition(body.root.getObjectByName(name).matrixWorld), half = (a, b) => a.clone().lerp(b, 0.5);
  for (const [name, scene] of Object.entries({ ...seen, ...still })) for (const kind of [0, 1]) {
    let shots = 0, miss = 0, wide = 0, beside = 0, painted = 0, clean = 0;
    watch(kind, scene, (body, _, face) => {
      const places = [], out = [];
      for (const s of ['L', 'R']) {
        const [hip, knee, ankle, ball] = ['UpperLeg', 'LowerLeg', 'Foot', 'Toe'].map((n) => at(body, n + s));
        places.push(half(hip, knee), knee, half(knee, ankle), ankle, half(ankle, ball));
      }
      (shots += 30), (miss += missed(body, places, face, [LEFT, RIGHT, 0]));
      // Half a metre ahead of the foremost of these and behind the last, seen from their side; and over their heads.
      const ahead = new THREE.Vector3(-Math.sin(face + Math.PI), 0, -Math.cos(face + Math.PI)), far = places.map((p) => p.dot(ahead));
      for (const [i, by] of [[far.indexOf(Math.max(...far)), 0.5], [far.indexOf(Math.min(...far)), -0.5]]) out.push(places[i].clone().addScaledVector(ahead, by));
      out.push(at(body, 'Head').add(new THREE.Vector3(0, 0.7, 0)));
      (beside += 6), (wide += 6 - missed(body, out, face, [LEFT, RIGHT]));
      // (And where paint lands on them: on the figure itself, which is tried for a shot only near its boxes or its legs.)
      if (!(name in seen) || shots % 360) return;
      const drawn = body.root.getObjectByName('SwatFigure'), side = new THREE.Vector3(Math.sin(face + LEFT), 0, Math.cos(face + LEFT));
      drawn.updateMatrixWorld(true); // (as the scene has it do every picture: its bones hang from that)
      for (const p of places) (painted += 1), ray.set(p.clone().addScaledVector(side, -8), side), (clean += ray.intersectObject(drawn, false).length ? 0 : 1);
    });
    if (process.env.SAY) console.log(kind, name, `${miss} of ${shots} go through; ${wide} of ${beside} wide of them hit; ${clean} of ${painted} leave no paint`);
    assert.ok(shots > 400 && miss === 0, `${name}: ${miss} of ${shots} at their legs go through`);
    assert.equal(wide, 0, `${name}: ${wide} of ${beside} shots wide of them hit`);
    assert.ok(clean === 0 && (painted > 30 || !(name in seen)), `${name}: ${clean} of ${painted} leave no paint on them`);
  }
});

test('and between their chest and their head there is no more than a neck to shoot through', () => {
  for (const [name, scene] of Object.entries({ ...still, 'to and fro': seen['turning round and back'] })) for (const kind of [0, 1]) {
    let sum = 0, n = 0;
    watch(kind, scene, (body, { torso }, face) => {
      const from = new THREE.Vector3().setFromMatrixPosition(torso.matrixWorld), head = body.hits[0].getWorldPosition(new THREE.Vector3()), long = head.distanceTo(from), steps = Math.round(long * 100);
      const places = Array.from({ length: steps + 1 }, (_, i) => from.clone().lerp(head, i / steps));
      (sum += (missed(body, places, face, [LEFT, 0, Math.PI]) / 3) * (long / steps) * 100), n++;
    });
    const strip = sum / n;
    if (process.env.SAY) console.log(kind, name, `${strip.toFixed(1)} cm`);
    assert.ok(strip < (name.startsWith('crouched') ? 6 : 11), `${name}: a strip of ${strip.toFixed(1)} cm that no shot hits`);
  }
});
