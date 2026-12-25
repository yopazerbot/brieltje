import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { OVER, TakeOver } from './standIn.ts';

// Your figure on foot takes over from the one under your parachute, in a car or on a bike (world/standIn.ts).

/** A leg: root > UpperLegL > LowerLegL > its end, and the foot hung from the root, as the players' figures have it. */
function figure(turn) {
  const bone = (name, y, parent) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.y = y;
    parent.add(b);
    return b;
  };
  const root = new THREE.Group();
  const hip = bone('UpperLegL', 0.9, root), knee = bone('LowerLegL', -0.42, hip), end = bone('LowerLegL_end', -0.42, knee), foot = bone('FootL', 0, root);
  hip.rotation.x = turn;
  knee.rotation.x = -turn / 2;
  const pose = () => {
    hip.rotation.set(turn, 0, 0);
    knee.rotation.set(-turn / 2, 0, 0);
    hip.position.set(0, 0.9, 0);
    root.updateMatrixWorld(true);
    root.worldToLocal(foot.position.setFromMatrixPosition(end.matrixWorld));
    root.updateMatrixWorld(true);
  };
  pose();
  return { root, hip, end, foot, pose };
}
const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

test('it starts in the other one\'s stance, ends in its own, without a jump, each foot on its shin', () => {
  const other = figure(1.1), own = figure(-0.2), take = new TakeOver(), dt = 1 / 60;
  const start = at(other.foot), goal = at(own.foot);
  take.from(other.root);
  let was = start, frames = 0;
  while (take.on) {
    own.pose();
    take.blend(dt, own.root);
    const now = at(own.foot);
    assert.ok(now.distanceTo(was) < start.distanceTo(goal) * 0.13, `frame ${frames}: ${now.distanceTo(was).toFixed(3)} m`);
    assert.ok(now.distanceTo(at(own.end)) < 1e-6);
    was = now;
    frames++;
  }
  assert.ok(Math.abs(frames * dt - OVER) < 0.03);
  assert.ok(was.distanceTo(goal) < 0.01);
  own.pose();
  take.blend(dt, own.root);
  assert.ok(at(own.foot).distanceTo(goal) < 1e-9, 'and then it is left alone');
});

test('the other one stood elsewhere and faced another way (a horse, a car\'s seat): it starts where that one was in the world', () => {
  const other = figure(1.1), own = figure(-0.2), take = new TakeOver();
  other.root.position.set(4, 0.7, -2);
  other.root.rotation.set(0.2, 1.3, 0);
  other.pose();
  own.root.position.set(4.1, 0.6, -2.1);
  own.root.rotation.y = -0.4;
  own.pose();
  take.from(other.root);
  take.blend(1e-6, own.root);
  assert.ok(at(own.foot).distanceTo(at(other.foot)) < 0.001);
  assert.ok(at(own.hip).distanceTo(at(other.hip)) < 0.001);
});

test('its body turned in its own root, the figure starts as the other one stood and is not left turned', () => {
  // As the players' figures have it: root > model (turned with the legs) > the bone Root, which no animation writes > the rest.
  const inModel = (turn, model) => {
    const f = figure(turn), group = new THREE.Group(), top = new THREE.Bone();
    top.name = 'Root';
    top.add(f.hip, f.foot);
    f.root.add(group.add(top));
    const pose = () => {
      group.rotation.y = model;
      f.pose();
      top.worldToLocal(f.foot.position.setFromMatrixPosition(f.end.matrixWorld));
      f.root.updateMatrixWorld(true);
    };
    pose();
    return { ...f, top, pose };
  };
  const other = inModel(1.1, Math.PI), own = inModel(-0.2, Math.PI - 1.2), take = new TakeOver();
  own.root.rotation.y = 1.3;
  own.pose();
  const goal = at(own.foot);
  take.from(other.root);
  take.blend(1e-6, own.root);
  assert.ok(at(own.foot).distanceTo(at(other.foot)) < 0.001);
  while (take.on) {
    own.pose();
    take.blend(1 / 60, own.root);
  }
  own.pose();
  assert.ok(own.top.quaternion.angleTo(new THREE.Quaternion()) < 1e-6 && own.top.position.length() < 1e-6);
  assert.ok(at(own.foot).distanceTo(goal) < 1e-6);
});

test('landing by parachute, the figure has its stance from the harness before that shrinks away', () => {
  // It shrank first: the figure's stance is read off the bones in it, so you shrank to a doll and sat down in the air.
  const code = readFileSync(new URL('./parachutes.ts', import.meta.url), 'utf8');
  const sets = [...code.matchAll(/f\.harness\?\.scale\.setScalar\((.*)\);/g)].map((m) => ({ at: m.index, what: m[1] }));
  const takes = code.indexOf('f.pilot.apply(false, w');
  assert.ok(takes > 0);
  for (const s of sets) if (s.at < takes) assert.equal(s.what, 'harness ? 1 : 0.001');
  assert.ok(sets.some((s) => s.at > takes && s.what.includes('f.t')), 'and it goes afterwards');
});
