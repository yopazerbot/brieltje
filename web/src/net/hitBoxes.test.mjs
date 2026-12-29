// What you see of somebody is what a shot hits: the boxes a shot is tried against (net/swat.ts hits) go over with the body as it
// leans. (28 Dec 2026: the body's stood upright on the feet while the chest went up to 38 cm ahead of them: seen from the side,
// half the shots at the middle of the chest of someone jogging to and fro went through.)
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../../tools/dev/pose_compare.mjs'; // the game's modules in node

const THREE = await import('three');
const { bodyReady, buildSwat } = await import('./swat.ts');
const { footStep, ownStep, stopsIn } = await import('../footMove.ts');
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
    for (const [name, keys] of Object.entries(MOVES)) for (const more of [{}, { crouch: true }]) {
      const share = through(kind, step, keys, more);
      if (process.env.SAY) console.log(kind, who, name, more, `${(share * 100).toFixed(1)} %`);
      assert.ok(share === 0, `${name}${more.crouch ? ', crouched' : ''}: ${(share * 100).toFixed(1)} % go through`);
    }
  });
}
