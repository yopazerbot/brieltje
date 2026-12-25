// How a zombie climbs, on the real skeletons of the game's own file: its hands on the rungs and on the edge the whole way up.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CLIMB, courseOf, onCourse } from '../../shared/climbs.mjs';
import { along, bend, CLIMB_ROWS, turn } from './strikes.ts';

globalThis.self ??= globalThis;
const data = JSON.parse(readFileSync(new URL('../../shared/climbs.json', import.meta.url), 'utf8'));
const heard = [];
const NAMES = ['Climber', 'Climbers', 'CLIPS', 'EDGES', 'HANG_S', 'OUT', 'ROWS'];
/** climbers.ts with what it imports handed to it (Node takes no import without its extension). */
const src = readFileSync(new URL('./climbers.ts', import.meta.url), 'utf8').replace(/^import[^;]*;\s*$/gm, '').replace(/^export (?=(class|function|const|interface|type) )/gm, '');
const deps = { THREE, data, CLIMB, courseOf, along, bend, KEPT: CLIMB_ROWS, turn, gutterCreak: () => heard.push('creak'), tileScrape: () => heard.push('scrape'), rungKnock: (_, __, made) => heard.push(made) };
const { Climber, Climbers, CLIPS, EDGES, OUT, ROWS } = new Function(...Object.keys(deps), `${stripTypeScriptTypes(src, { mode: 'transform' })}\nreturn { ${NAMES.join(', ')} };`)(...Object.values(deps));

const file = readFileSync(new URL('../../public/models/zombies.glb', import.meta.url));
const gltf = await new Promise((ok, no) => new GLTFLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '', ok, no));
const mixer = new THREE.AnimationMixer(gltf.scene);

/** A kind in the stance its walk begins with, and where its bones are in its own space. */
function stand(kind) {
  let mesh;
  gltf.scene.getObjectByName(`zombie_${kind}`).traverse((o) => { if (o.isSkinnedMesh) mesh ??= o; });
  const clip = gltf.animations.find((a) => a.name === `${kind}_Attack`) ?? gltf.animations.find((a) => a.name.startsWith(`${kind}_`));
  const action = mixer.clipAction(clip).reset().play();
  mixer.setTime(0);
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3(), pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix));
  const origin = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
  const bones = mesh.skeleton.bones, c = Climber.of(bones, mesh.skeleton.boneInverses, origin);
  action.stop();
  const bone = (n) => bones.find((b) => b.name.replace(/_\d+$/, '').replace(/[._\s]/g, '') === n);
  return { c, at: (n) => bone(n).getWorldPosition(new THREE.Vector3()).sub(origin), height: box.max.y - box.min.y };
}
const KINDS = ['shirt', 'hoodie', 'overall', 'farmer'];
const cm = (m) => `${(m * 100).toFixed(0)} cm`;

test('its rows fit in those kept free for them, one after the other', () => {
  assert.equal(ROWS, CLIMB_ROWS);
  let next = 0;
  for (const [name, first, rows] of CLIPS) assert.equal(first, next, name), (next += rows);
  assert.equal(next, ROWS);
});

for (const kind of KINDS) {
  test(`${kind}: up a ladder a hand and the other side's foot hold on to their rungs while the body goes up`, () => {
    const { c, at } = stand(kind);
    const r = 0.27;
    /** Where a bone is from the ladder's foot, by how far through a round. */
    const go = (n, p) => { c.climb(p); const v = at(n); v.y += 2 * r * p; return v; };
    for (const [n, from] of [['HandL', 0.02], ['FootR', 0.02], ['HandR', 0.52], ['FootL', 0.52]]) {
      const was = go(n, from);
      for (let p = from; p <= from + 0.46; p += 0.04) assert.ok(go(n, p).distanceTo(was) < 0.035, `${n} slips ${cm(go(n, p).distanceTo(was))} at ${p.toFixed(2)}`);
      const later = go(n, from + 0.98 > 1 ? from - 0.02 : 0.98);
      assert.ok(Math.abs(later.y - was.y) < 2 * r + 0.05);
    }
    for (let p = 0; p < 1; p += 0.05) {
      c.climb(p);
      for (const n of ['HandL', 'HandR']) assert.ok(at(n).z < OUT + 0.03 && at(n).z > OUT - 0.2 && at(n).y > at('Hips').y + 0.25, `${n} at ${p.toFixed(2)}: ${cm(at(n).z)} ahead`);
      assert.ok(at('Hips').z < OUT - 0.22 && at('Chest').z < OUT - 0.12 && at('Head').z < OUT + 0.05, `its body stays out of the ladder (${p.toFixed(2)})`);
      assert.ok(at('LowerLegL').z > at('Hips').z && at('LowerLegR').z > at('Hips').z, 'its knees come up ahead');
    }
  });

  test(`${kind}: hanging from an edge its hands lie over it and its feet scrape`, () => {
    const { c, at } = stand(kind);
    const feet = [];
    for (let t = 0; t < 1; t += 0.1) {
      c.hang(t);
      for (const n of ['HandL', 'HandR']) assert.ok(Math.abs(at(n).y - CLIMB.hang) < 0.1 && Math.abs(at(n).z - OUT) < 0.08, `${n} ${cm(at(n).y)} up, ${cm(at(n).z)} ahead`);
      feet.push(at('FootL').y);
    }
    assert.ok(Math.max(...feet) - Math.min(...feet) > 0.1, `its feet move ${cm(Math.max(...feet) - Math.min(...feet))}`);
  });

  test(`${kind}: over an edge its hands stay on it till it leans over them, and it ends on its feet up there`, () => {
    const { c, at } = stand(kind);
    for (const edge of EDGES) {
      // As the horde moves it: straight up first, then in (shared/climbs.mjs).
      const course = { time: 1, legs: [{ phase: 'haul', t: 1, p: [0, 0, 0], q: [0, edge, 0.8], yaw: 0 }] };
      const pose = (k) => {
        c.haul(edge, k);
        const o = onCourse(course, k, {});
        return (n) => at(n).add(new THREE.Vector3(o.x, o.y, o.z));
      };
      for (let k = 0; k <= 0.6; k += 0.05) for (const n of ['HandL', 'HandR']) {
        const h = pose(k)(n);
        assert.ok(Math.abs(h.y - edge) < 0.13 && Math.abs(h.z - OUT) < 0.17, `edge ${edge}, ${k.toFixed(2)}: ${n} ${cm(h.y - edge)} over it, ${cm(h.z - OUT)} in`);
      }
      // Its feet: down there first, up there in the end, over the edge and not through it.
      for (let k = 0; k <= 1.001; k += 0.04) for (const n of ['FootL', 'FootR']) {
        const f = pose(k)(n);
        assert.ok(!(f.z > OUT + 0.1 && f.y < edge - 0.03), `edge ${edge}, ${k.toFixed(2)}: ${n} ${cm(edge - f.y)} under the roof, ${cm(f.z - OUT)} in`);
      }
      const end = pose(1);
      for (const n of ['FootL', 'FootR']) assert.ok(Math.abs(end(n).y - edge - 0.09) < 0.05, `${n} ends ${cm(end(n).y - edge)} over the roof`);
      assert.ok(end('Head').y - edge > 1.3, 'it stands');
      // Nothing jumps from one row to the next.
      for (let k = 1 / 32; k <= 1; k += 1 / 32) {
        const [a, b] = [k - 1 / 32, k].map((q) => { const p = pose(q); return ['Hips', 'Chest', 'Head', 'FootL', 'FootR'].map((n) => p(n)); });
        a.forEach((p, i) => assert.ok(p.distanceTo(b[i]) < 0.25, `edge ${edge}, ${k.toFixed(2)}: ${['Hips', 'Chest', 'Head', 'FootL', 'FootR'][i]} goes ${cm(p.distanceTo(b[i]))} in a frame`));
      }
    }
  });
}

test('the big one fits its own hands on an edge too', () => {
  const { c, at } = stand('big');
  assert.ok(c, 'it has the bones');
  for (const edge of EDGES) {
    c.haul(edge, 0.05);
    for (const n of ['HandL', 'HandR']) assert.ok(Math.abs(at(n).y - edge) < 0.25, `edge ${edge}: ${n} ${cm(at(n).y - edge)} over it`);
  }
});

test('from where one is a page finds its way and what it does there, all along every way', () => {
  const field = new Climbers(data.places);
  let ways = 0;
  for (const [id, specs] of Object.entries(data.places)) for (const spec of specs) {
    if (spec.kind === 'rope') continue;
    ways++;
    const course = courseOf(spec, true), c = field.none(), o = {};
    const saw = { climb: 0, hang: 0, haul: 0, cross: 0 }, missed = { climb: 0, hang: 0, haul: 0, cross: 0 };
    let last = -1;
    for (let t = 0; t < course.time; t += 0.05) {
      onCourse(course, t, o);
      if (!(o.phase in saw)) continue;
      const on = field.on(o.x, o.y, o.z, o.yaw, t, c, 5);
      const right = on && (o.phase === 'cross' ? c.clip === '' : o.phase === 'climb' ? c.clip === 'Climb' : o.phase === 'hang' ? /^(Hang|Haul)/.test(c.clip) && !(c.clip.startsWith('Haul') && c.at > 0.1) : c.clip.startsWith('Haul'));
      (right ? saw : missed)[o.phase]++;
      if (o.phase === 'haul' && right && c.way >= 0) {
        assert.ok(c.at >= last - 0.02, `${id} ${spec.id}: back from ${last.toFixed(2)} to ${c.at.toFixed(2)} ${JSON.stringify([o, spec])}`);
        last = c.at;
      }
    }
    missed.cross -= 40; // the first and the last half metre of a bridge are the roofs' own
    for (const phase of Object.keys(saw)) assert.ok(missed[phase] <= 3, `${id} ${spec.id} (${spec.kind}): ${phase} not seen ${missed[phase]} times of ${missed[phase] + saw[phase]}`);
  }
  assert.ok(ways > 50, `${ways} ways`);
});

test('whoever is near hears the gutter before one comes over it, and hands on the rungs', () => {
  const field = new Climbers(data.places), o = {};
  const gutter = data.places.church.find((s) => s.kind === 'gutter' && s.e[1] - s.a[1] > 2.6), ladder = data.places.church.find((s) => s.kind === 'rungs');
  const sounds = (spec, ear) => {
    heard.length = 0;
    const course = courseOf(spec, true), c = field.none(), when = {};
    for (let t = 0; t < course.time; t += 0.05) {
      onCourse(course, t, o);
      const n = heard.length;
      field.on(o.x, o.y, o.z, o.yaw, t, c, ear);
      for (const h of heard.slice(n)) when[h] ??= course.time - t;
    }
    return when;
  };
  assert.ok(sounds(gutter, 4).creak > CLIMB.hold, 'the gutter creaks as long before it stands there as its hands lie on it');
  assert.ok(sounds(ladder, 4).steel > 1, 'steel rungs');
  assert.deepEqual(sounds(gutter, 90), {}, 'nothing from far off');
});
