import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';

registerHooks({ resolve: (name, from, next) => next(/^\.\/\w+$/.test(name) ? `${name}.ts` : name, from) });
const { framesSeen, Glimpses } = await import('./roomGlimpse.ts');

// Two storeys, along u and into d: below a room (0) with a wide window in front and a door at the back to a second (1), above
// a room (2) with a window. Each row: the rooms, its ends (u, d), its foot and its head, the door in it, seen through when shut.
const OPENINGS = [
  [0, -1, 2, 0, 5, 0, 0.8, 2.3, '', 1],
  [0, 1, 6, 4, 6.9, 4, 0, 2.1, 'inner', 0],
  [1, -1, 1, 8, 7, 8, 0, 2.4, '', 1],
  [2, -1, 3, 0, 4.4, 0, 4, 5.3, '', 1],
];
const MIDDLES = [[4, 2], [4, 6], [4, 2]];

const shut = () => false, ajar = () => true;
/** From (u, y, d) looking at (u, y, d): the room frames, and whether a spot in the home lies in a room's */
function look(from, at, room, open = shut, fov = 60) {
  const cam = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 300);
  cam.position.set(...from);
  cam.lookAt(...at);
  cam.updateMatrixWorld();
  const clip = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const frames = framesSeen(OPENINGS, MIDDLES, room, from[0], from[2], open, clip.elements, []);
  const shows = (i, u, y, d) => {
    const p = new THREE.Vector3(u, y, d).project(cam), f = frames[i];
    return !!f && p.x >= f[0] && p.x <= f[2] && p.y >= f[1] && p.y <= f[3];
  };
  return { frames, shows };
}

test('from the lawn a room upstairs shows its ceiling, not what stands on its floor', () => {
  const { shows } = look([3.7, 1.6, -8], [3.7, 2.6, 0], -1);
  assert.ok(shows(2, 3.7, 5.6, 1.5), 'the ceiling lamp');
  for (const u of [2, 3.7, 5]) assert.ok(!shows(2, u, 3.6, 2.5), 'a bed');
  assert.ok(shows(0, 3.5, 1, 2), 'a table downstairs, straight through the window');
});

test('what can be seen through the openings always lies in the frame: rays from many spots', () => {
  let rays = 0;
  for (const from of [[3.5, 1.6, -5], [-3, 1.7, -3], [9, 2.4, -6], [4, 1.6, -1]])
    for (const o of [OPENINGS[0], OPENINGS[3]])
      for (let a = 0.02; a < 1; a += 0.12)
        for (let b = 0.02; b < 1; b += 0.12) {
          // Through a spot of the window and on into the room.
          const w = [o[2] + (o[4] - o[2]) * a, o[6] + (o[7] - o[6]) * b, 0];
          const k = 1 + 2.5 / (w[2] - from[2]);
          const p = from.map((v, i) => v + (w[i] - v) * k);
          const { shows } = look(from, [4, 2.5, 0], -1, shut, 90);
          const q = new THREE.PerspectiveCamera(90, 16 / 9, 0.1, 300);
          q.position.set(...from);
          q.lookAt(4, 2.5, 0);
          q.updateMatrixWorld();
          const s = new THREE.Vector3(...p).project(q);
          if (Math.abs(s.x) > 1 || Math.abs(s.y) > 1) continue; // out of the picture
          rays++;
          assert.ok(shows(o[0], ...p), `${from} through ${w}`);
        }
  assert.ok(rays > 150, String(rays));
});

test('through a door only when it is open, and then only where window and door overlap', () => {
  const from = [2.5, 1.6, -4], at = [5, 1.4, 2];
  assert.equal(look(from, at, -1).frames[1], null, 'shut');
  assert.equal(look([5.4, 1.6, -4], [6, 1.4, 4], -1, ajar).frames[1], null, 'beside the window the wall hides the door');
  const { frames } = look(from, at, -1, ajar);
  const [one, two] = frames;
  assert.ok(two && two[0] >= one[0] && two[1] >= one[1] && two[2] <= one[2] && two[3] <= one[3], 'inside the first');
  assert.ok(two[2] - two[0] < (one[2] - one[0]) * 0.8, 'and smaller');
});

test('the room you stand in shows whole, the one behind your back not at all, and in a doorway both', () => {
  const inside = look([4, 1.6, 3], [4, 1.6, 0], 0, ajar).frames;
  assert.deepEqual(inside[0], [-1, -1, 1, 1]);
  assert.equal(inside[1], null, 'the door lies behind');
  for (const d of [3.8, 4, 4.2]) {
    const here = look([6.4, 1.6, d], [6.4, 1.6, d + 3], d < 4 ? 0 : 1, ajar).frames;
    assert.deepEqual(here[1], [-1, -1, 1, 1], `at ${d}`);
    const back = look([6.4, 1.6, d], [6.4, 1.6, d - 3], d < 4 ? 0 : 1, ajar).frames;
    assert.deepEqual(back[0], [-1, -1, 1, 1], `back at ${d}`);
  }
});

test('nothing through the house from behind: a window that turns its back to you shows no room', () => {
  const { frames } = look([4, 1.6, 20], [4, 2, 8], -1);
  assert.equal(frames[2], null);
  assert.ok(frames[1]);
  assert.equal(frames[0], null, 'the door between is shut');
});

test('a mirror shows out of doors only through an opening that is really seen in it', () => {
  // The home stands at (10, 20). A camera behind a small mirror on the front wall of the first room, looking in: it takes in no more than the glass.
  const behind = (u) => {
    const cam = new THREE.PerspectiveCamera(17, 1, 0.1, 300);
    cam.position.set(10 + u, 1.6, 20 - 2);
    cam.rotation.y = Math.PI;
    cam.updateMatrixWorld();
    return cam;
  };
  const home = (open) => new Glimpses(OPENINGS, MIDDLES.map(([u, d]) => [u, 1.5, d]), new THREE.Vector3(10, 0, 20), [1, 0], [0, 1], open);
  assert.equal(home(ajar).mirror(0, behind(1)), false, 'the back window lies in line, a wall before it');
  assert.equal(home(ajar).mirror(0, behind(6.45)), true, 'through the open door');
  assert.equal(home(shut).mirror(0, behind(6.45)), false, 'the door is shut');
  const satin = OPENINGS.map((o, i) => (i === 2 ? [...o, 0.2] : o));
  const behindSatin = new Glimpses(satin, MIDDLES.map(([u, d]) => [u, 1.5, d]), new THREE.Vector3(10, 0, 20), [1, 0], [0, 1], ajar);
  assert.equal(behindSatin.mirror(0, behind(6.45)), false, 'the back window is of satin glass');
  // Its picture has the rooms as they show in the glass, until the next frame stands the eye anew.
  const g = home(ajar), cam = behind(6.45);
  g.stand(new THREE.Vector3(16.45, 1.6, 22), 6.45, 2, 0);
  g.mirror(0, cam);
  assert.notEqual(g.through(1, cam, 1), cam);
  assert.ok(g.through(1, cam, 1).projectionMatrix.elements[0] > cam.projectionMatrix.elements[0], 'the room behind the door: narrowed to it');
  g.stand(new THREE.Vector3(16.45, 1.6, 22), 6.45, 2, 0);
  assert.equal(g.through(1, cam, 2), cam);
});

test('a room behind a wall shows nowhere, nor does a mirror on its walls; through its open door it does', () => {
  const eye = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 300);
  eye.position.set(12, 1.6, 21); // in the first room, looking at its back wall
  eye.rotation.y = Math.PI;
  eye.updateMatrixWorld();
  const home = (open) => {
    const g = new Glimpses(OPENINGS, MIDDLES.map(([u, d]) => [u, 1.5, d]), new THREE.Vector3(10, 0, 20), [1, 0], [0, 1], open);
    g.stand(eye.position, 2, 1, 0);
    return g;
  };
  assert.equal(home(shut).frame(1, eye), null);
  assert.deepEqual(home(shut).frame(0, eye), [-1, -1, 1, 1]);
  const door = home(ajar).frame(1, eye);
  assert.ok(door === null || door[2] - door[0] < 1, 'no wider than the door');
  eye.rotation.y = Math.PI + 0.9; // towards the door
  eye.updateMatrixWorld();
  const [left, , right] = home(ajar).frame(1, eye);
  assert.ok(right - left > 0.05 && right - left < 1.2);
});
