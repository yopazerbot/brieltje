import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { evenArms, peak, SWING } from './armSwing.ts';

/** A model's bones and clips, from its file. */
function model(name) {
  const b = readFileSync(new URL(`../../public/models/${name}.glb`, import.meta.url));
  const long = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + long).toString('utf8')), bin = b.subarray(28 + long);
  const read = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const [size, get] = a.componentType === 5126 ? [4, (o) => bin.readFloatLE(o)] : [2, (o) => Math.max(-1, bin.readInt16LE(o) / 32767)];
    const step = v.byteStride ?? size * n;
    return Array.from({ length: a.count * n }, (_, k) => get(from + Math.floor(k / n) * step + (k % n) * size));
  };
  const nodes = j.nodes.map((o) => {
    const n = new THREE.Object3D();
    n.name = o.name ?? '';
    if (o.translation) n.position.fromArray(o.translation);
    if (o.rotation) n.quaternion.fromArray(o.rotation);
    if (o.scale) n.scale.fromArray(o.scale);
    return n;
  });
  const scene = new THREE.Group(), under = new Set(j.nodes.flatMap((o) => o.children ?? []));
  j.nodes.forEach((o, i) => (o.children ?? []).forEach((c) => nodes[i].add(nodes[c])));
  nodes.forEach((n, i) => under.has(i) || scene.add(n));
  const clips = new Map(j.animations.map((a) => [a.name, new THREE.AnimationClip(a.name, -1, a.channels.filter((c) => c.target.path === 'rotation').map((c) => {
    const s = a.samplers[c.sampler];
    return new THREE.QuaternionKeyframeTrack(`${j.nodes[c.target.node].name}.quaternion`, read(s.input), read(s.output));
  }))]));
  return { scene, clips };
}
/** Both arms through a stride: how far ahead each upper arm and each thigh points, how far each elbow is bent, how far the hand is off the forearm (degrees). */
function through({ scene, clips }, name, n = 48) {
  const mixer = new THREE.AnimationMixer(scene), clip = clips.get(name);
  mixer.clipAction(clip).play();
  const at = (b) => scene.getObjectByName(b).getWorldPosition(new THREE.Vector3()), deg = 180 / Math.PI, rows = [];
  for (let i = 0; i < n; i++) {
    mixer.setTime((clip.duration * i) / n);
    scene.updateMatrixWorld(true);
    rows.push(Object.fromEntries(['L', 'R'].map((s) => {
      const arm = at(`LowerArm${s}`).sub(at(`UpperArm${s}`)), fore = at(`Wrist${s}`).sub(at(`LowerArm${s}`)), thigh = at(`LowerLeg${s}`).sub(at(`UpperLeg${s}`)), hand = at(`Middle1${s}`).sub(at(`Wrist${s}`));
      return [s, { arm: Math.atan2(arm.z, -arm.y) * deg, thigh: Math.atan2(thigh.z, -thigh.y) * deg, elbow: arm.angleTo(fore) * deg, hand: hand.angleTo(fore) * deg, at: at(`Wrist${s}`).sub(at('Hips')) }];
    })));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  return rows;
}
const range = (v) => Math.max(...v) - Math.min(...v);
const away = (a, b) => Math.abs(b - a - Math.round(b - a));

for (const body of ['player', 'player_woman']) {
  const as = model(body), set = model(body);
  evenArms(set.clips, set.scene);

  test(`${body}: both arms swing alike, half a stride apart, with the opposite thigh`, () => {
    for (const name of Object.keys(SWING)) {
      const r = through(set, name), when = (s, k) => peak((x) => r[Math.round(x * 48) % 48][s][k]);
      const [l, right] = ['L', 'R'].map((s) => range(r.map((o) => o[s].arm)));
      assert.ok(Math.abs(l - right) < 3, `${name}: left ${l.toFixed(0)} degrees, right ${right.toFixed(0)}`);
      assert.ok(away(when('L', 'arm'), when('R', 'arm') + 0.5) < 0.02, `${name}: not half a stride apart`);
      for (const [arm, leg] of [['L', 'R'], ['R', 'L']]) assert.ok(away(when(arm, 'arm'), when(leg, 'thigh')) < 0.08, `${name}: the ${arm} arm is out of step with the opposite thigh`);
      const was = through(as, name), before = (range(was.map((o) => o.L.arm)) + range(was.map((o) => o.R.arm))) / 2;
      assert.ok(Math.abs((l + right) / 2 - before) < 6, `${name}: the swing went from ${before.toFixed(0)} to ${((l + right) / 2).toFixed(0)} degrees`);
    }
  });

  test(`${body}: walking, the elbow hardly bends and stretches; running it is about square`, () => {
    for (const [name, least, most, about] of [['Walk', 8, 22, [18, 32]], ['Walk_Slow', 5, 20, [14, 28]], ['Jog', 25, 50, [70, 90]], ['Run', 50, 85, [65, 90]]]) for (const s of ['L', 'R']) {
      const e = through(set, name).map((o) => o[s].elbow), middle = e.reduce((a, b) => a + b, 0) / e.length;
      assert.ok(range(e) > least && range(e) < most, `${name} ${s}: ${range(e).toFixed(0)} degrees`);
      assert.ok(middle > about[0] && middle < about[1], `${name} ${s}: about ${middle.toFixed(0)} degrees`);
    }
  });

  test(`${body}: the swing goes round without a jerk, and only the arms' own turns are changed`, () => {
    for (const name of Object.keys(SWING)) {
      const jerk = (rows) => { let most = 0; for (const s of ['L', 'R']) rows.forEach((_r, i) => { const [a, b, c] = [0, 1, 2].map((d) => rows[(i + d) % rows.length][s].at); most = Math.max(most, c.clone().sub(b).sub(b.clone().sub(a)).length()); }); return most; };
      assert.ok(jerk(through(set, name)) < 1.35 * jerk(through(as, name)), name);
      for (const t of set.clips.get(name).tracks) {
        const own = as.clips.get(name).tracks.find((o) => o.name === t.name);
        if (/^(Shoulder|UpperArm|LowerArm|Wrist)[LR]\./.test(t.name)) {
          const v = t.values, n = v.length;
          assert.ok(Math.abs([0, 1, 2, 3].reduce((a, i) => a + v[i] * v[n - 4 + i], 0)) > 0.999999, `${name} ${t.name}: the last key is not the first`);
        } else assert.deepEqual([...t.values], [...own.values], `${name} ${t.name}`);
      }
    }
    for (const [name, clip] of set.clips) if (!SWING[name]) clip.tracks.forEach((t, i) => assert.deepEqual([...t.values], [...as.clips.get(name).tracks[i].values], name));
  });
}

test('a model without those bones is left alone', () => {
  const clips = new Map([['Walk', new THREE.AnimationClip('Walk', 1, [])]]);
  evenArms(clips, new THREE.Group());
  assert.equal(clips.get('Walk').tracks.length, 0);
});
