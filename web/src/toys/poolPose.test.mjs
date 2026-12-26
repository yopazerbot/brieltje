// A strike at the pool table on the players' own figures: does the hand get to the cloth? node --test src/toys/poolPose.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { HALF, R } from '../../shared/pool.mjs';

registerHooks({ resolve: (to, from, next) => (to === './round' && existsSync(new URL('round.ts', import.meta.url)) ? next('./round.ts', from) : next(to, from)) });
const { CuePlayer, slopeFor, standFor, toCushion } = await import('./poolPose.ts');

const CLOTH = 0.745, UP = new THREE.Vector3(0, 1, 0);
const TABLE = { x: 0, z: 0, yaw: 0, half: [1.38, 0.895] };
/** As the figure plays it (net/swat.ts PLAY.back) and holds a thing (net/grip.ts HELD) */
const BACK = [0.62, 0.23, 0.15], HELD = { along: 0.84, palm: 0.036, down: 0.018 };

/** The figure's bones as its file has them. */
function figure(file) {
  const data = readFileSync(new URL(`../../public/models/${file}.glb`, import.meta.url));
  const { nodes, scenes } = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  const bones = nodes.map((n) => {
    const o = new THREE.Object3D();
    o.name = n.name ?? '';
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  nodes.forEach((n, i) => n.children?.forEach((c) => bones[i].add(bones[c])));
  const root = new THREE.Object3D();
  for (const i of scenes[0].nodes) root.add(bones[i]);
  root.updateMatrixWorld(true);
  const bone = (name) => root.getObjectByName(name), at = (name) => bone(name).getWorldPosition(new THREE.Vector3());
  const arm = (s) => at(`UpperArm${s}`).distanceTo(at(`LowerArm${s}`)) + at(`LowerArm${s}`).distanceTo(at(`Wrist${s}`));
  return { root, bone, at, arms: { L: arm('L'), R: arm('R') }, palm: bone('Middle1R').position.length() * HELD.along, rest: bones.map((b) => [b, b.quaternion.clone(), b.position.clone()]) };
}

/** `bone` turned by `a` rad about `axis`, both in the world. */
function turn(bone, axis, a) {
  const p = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(p.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(axis, a)).multiply(p));
  bone.updateMatrixWorld(true);
}

/** Where the wrist is of a hand that holds `h`. */
function wrist(side, h, palm) {
  const x = h.along.clone().normalize(), y = h.palm.clone().addScaledVector(x, -h.palm.dot(x)).normalize(), z = x.clone().cross(y);
  return h.at.clone().addScaledVector(x, -palm).addScaledVector(y, -HELD.palm).addScaledVector(z, side === 'L' ? -HELD.down : HELD.down);
}

for (const file of ['player', 'player_woman']) {
  test(`the bridge hand of ${file} lies on the table, not over it, and the other one at the butt`, () => {
    const f = figure(file), good = { L: 0, R: 0 }, shots = 600;
    let seed = 7;
    const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < shots; n++) {
      const white = { x: (dice() * 2 - 1) * (HALF[0] - R), y: (dice() * 2 - 1) * (HALF[1] - R) }, a = dice() * 2 * Math.PI, [dx, dy] = [Math.cos(a), Math.sin(a)];
      const slope = slopeFor([{ ...white, on: true }], dx, dy, 0), [x, z] = standFor(TABLE, { x: white.x, z: white.y }, dx, dy, slope);
      const aim = { white: new THREE.Vector3(white.x, CLOTH + R, white.y), dir: new THREE.Vector3(dx, 0, dy), back: 0.05, top: 0, slope, rail: toCushion(white, dx, dy), cloth: CLOTH };
      const player = new CuePlayer();
      let pose;
      for (let i = 0; i < 40; i++) pose = player.step(0.1, x, z, 0, Math.atan2(-dx, -dy), aim);
      for (const [b, q, p] of f.rest) b.quaternion.copy(q), b.position.copy(p);
      f.root.position.set(x, 0, z);
      f.root.rotation.set(0, pose.yaw + Math.PI, 0);
      f.bone('Body').position.y -= pose.drop;
      f.root.updateMatrixWorld(true);
      const by = Math.hypot(...pose.lean), over = new THREE.Vector3(pose.lean[1] / by, 0, -pose.lean[0] / by);
      turn(f.bone('Hips'), over, by * pose.hinge);
      const back = ['Abdomen', 'Torso', 'Chest'].map((k) => f.bone(k));
      back.forEach((b, i) => turn(b, over, by * BACK[i] * (1 - pose.hinge)));
      back.forEach((b) => turn(b, UP, pose.twist / 3));
      ['L', 'R'].forEach((s, i) => (good[s] += f.at(`UpperArm${s}`).distanceTo(wrist(s, pose.hands[i], f.palm)) < f.arms[s] + 0.02 ? 1 : 0));
    }
    // (The rest are shots from the long side with the white far off: they stretch as far as they can.)
    assert.ok(good.L / shots > 0.88, `the bridge hand within 2 cm of its place in ${((100 * good.L) / shots).toFixed(0)} % of the shots`);
    assert.ok(good.R / shots > 0.95, `the hand at the butt in ${((100 * good.R) / shots).toFixed(0)} %`);
  });
}
