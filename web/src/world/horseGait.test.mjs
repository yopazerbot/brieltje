// How the new horse moves (world/horseGait.ts), on the model's own skeleton: the right hooves in the right order, each on
// its spot of ground for as long as it carries, no leg pulled longer than it is, no knee bent the wrong way.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';

registerHooks({
  load: (url, ctx, next) => (url.endsWith('.ts') ? { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) } : next(url, ctx)),
});
const THREE = await import('three');
const { HorseGait, cadence, carriage, LEGS, paceOf, strideAt } = await import('./horseGait.ts');

const b = readFileSync(new URL('../../public/models/horse_fine.glb', import.meta.url));
const model = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
const dt = 1 / 60;

/** A horse on its bones alone, driven as world/horses.ts drives it. */
function horse(seed = 1) {
  const nodes = model.nodes.map((n) => {
    const o = new THREE.Object3D();
    o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    return o;
  });
  model.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => nodes[i].add(nodes[c])));
  const group = new THREE.Group();
  for (const i of model.scenes[0].nodes) group.add(nodes[i]);
  const bones = Object.fromEntries(nodes.filter((o) => o.name.startsWith('horse_')).map((o) => [o.name.slice(6), o]));
  const h = { group, bones, gait: new HorseGait((n) => bones[n], seed), x: 0, z: 0, yaw: 0, speed: 0, turn: 0, phase: 0, w: [1, 0, 0], grazing: 0, jump: 0, was: 0, ridden: false, ground: () => 0 };
  h.step = () => {
    const v = Math.abs(h.speed), ramp = (a, c) => Math.min(1, Math.max(0, (v - a) / (c - a)));
    const trot = ramp(2.3, 2.9), run = ramp(5.7, 6.5);
    [1 - trot, trot * (1 - run), run].forEach((t, i) => (h.w[i] += (t - h.w[i]) * (1 - Math.exp(-dt * 6))));
    h.yaw += h.turn * dt;
    h.x += Math.sin(h.yaw) * h.speed * dt;
    h.z += Math.cos(h.yaw) * h.speed * dt;
    h.phase += cadence(h.speed, h.turn, h.w) * Math.PI * 2 * dt * Math.sign(h.speed || 1);
    const moving = Math.min(1, paceOf(h.speed, h.turn) / 0.4), c = carriage(h.phase, h.w, moving);
    const g = h.ground, fx = Math.sin(h.yaw) * 0.62, fz = Math.cos(h.yaw) * 0.62;
    group.position.set(h.x, g(h.x, h.z) + h.jump + c.bounce - 0.03 * moving, h.z);
    group.rotation.set(c.rock + Math.atan2(g(h.x - fx, h.z - fz) - g(h.x + fx, h.z + fz), 1.24), h.yaw, c.sway, 'YXZ');
    const rising = h.jump >= h.was;
    h.was = h.jump;
    h.gait.step(dt, group, h.yaw, g, { speed: h.speed, turn: h.turn, gait: h.phase, weights: h.w, nod: c.nod, grazing: h.grazing, jump: h.jump, rising, ridden: h.ridden, shaking: false, look: null });
    group.updateMatrixWorld(true);
  };
  /** The tip of a toe, where its bone carries it. */
  h.toe = (i) => {
    const l = h.gait.legs[i], j = l.j[l.j.length - 1];
    return new THREE.Vector3(0, -j.y, l.toe.z - j.z).applyMatrix4(bones[`${l.fore ? 'F' : 'H'}Hoof${l.side > 0 ? 'L' : 'R'}`].matrixWorld);
  };
  h.go = (s, set = {}) => {
    Object.assign(h, set);
    for (let i = 0; i < Math.round(s * 60); i++) h.step();
    return h;
  };
  return h;
}

/** Ten seconds of it at a speed: what lands when, how long each hoof carries, and the worst of what must not be. */
function watch(speed, turn = 0) {
  const h = horse().go(4, { speed, turn });
  const out = { order: [], at: LEGS.map(() => []), carries: [0, 0, 0, 0], none: 0, slide: 0, under: 0, fast: 0 };
  let was = null;
  for (let i = 0; i < 600; i++) {
    h.step();
    const t = ((h.phase / (2 * Math.PI)) % 1 + 1) % 1;
    for (const l of h.gait.landed) {
      out.order.push(LEGS[l.leg]);
      out.at[l.leg].push(t);
    }
    h.gait.legs.forEach((l, k) => {
      const toe = h.toe(k);
      out.under = Math.min(out.under, toe.y);
      if (!l.carries) return;
      out.carries[k] += 1 / 600;
      out.slide = Math.max(out.slide, Math.hypot(toe.x - l.spot.x, toe.z - l.spot.z));
    });
    if (h.gait.legs.every((l) => !l.carries)) out.none += 1 / 600;
    for (const s of ['L', 'R']) assert.ok(h.bones[`FCannon${s}`].rotation.x >= -1e-6, `a knee bends forward at ${speed} m/s`);
    const now = Object.values(h.bones).map((o) => o.rotation.x);
    if (was) now.forEach((x, k) => (out.fast = Math.max(out.fast, Math.abs(x - was[k]) / dt)));
    was = now;
  }
  return out;
}

const apart = (a, c) => Math.abs(((a - c + 1.5) % 1) - 0.5);
const middle = (list) => list[Math.floor(list.length / 2)];

test('a walk has four beats: hind leg, then the foreleg on its side, then the others', () => {
  const w = watch(1.8);
  const from = w.order.indexOf('HL');
  assert.deepEqual(w.order.slice(from, from + 8), ['HL', 'FL', 'HR', 'FR', 'HL', 'FL', 'HR', 'FR']);
  const [fl, fr, hl, hr] = w.at.map(middle);
  for (const [a, c] of [[hl, fl], [fl, hr], [hr, fr], [fr, hl]]) assert.ok(Math.abs(apart(a, c) - 0.25) < 0.05, 'evenly apart');
  for (const d of w.carries) assert.ok(d > 0.58 && d < 0.7, `each hoof carries for ${d.toFixed(2)} of a stride`);
  assert.equal(w.none, 0, 'never off the ground');
});

test('a trot has two: diagonal pairs, with a moment off the ground between them', () => {
  const w = watch(4.5);
  const [fl, fr, hl, hr] = w.at.map(middle);
  assert.ok(apart(fl, hr) < 0.04 && apart(fr, hl) < 0.04, 'the pairs together');
  assert.ok(Math.abs(apart(fl, fr) - 0.5) < 0.04, 'half a stride apart');
  assert.ok(w.none > 0.1 && w.none < 0.4, `off the ground for ${w.none.toFixed(2)} of it`);
});

test('a canter has three, a gallop four, and then it is off the ground', () => {
  const canter = watch(6.8).at.map(middle), gallop = watch(10);
  assert.ok(apart(canter[1], canter[2]) < 0.04 || apart(canter[0], canter[3]) < 0.04, 'a hind leg with the foreleg across from it');
  const [fl, fr, hl, hr] = gallop.at.map(middle).map((t) => (t - middle(gallop.at[3]) + 1.02) % 1); // from its trailing hind leg on
  assert.ok(hr < hl && hl < fr && fr < fl, 'hind, hind, fore, fore');
  assert.ok(gallop.none > 0.1, 'gathered under it, off the ground');
  for (const d of gallop.carries) assert.ok(d > 0.2 && d < 0.32, `a hoof carries for ${d.toFixed(2)} of a stride`);
});

test('a hoof that carries stays where it came down', () => {
  for (const [v, turn, most] of [[-0.8, 0, 0.01], [0.5, 0, 0.01], [1.1, 0, 0.01], [1.8, 0, 0.01], [3.2, 0, 0.01], [4.5, 0, 0.015], [1.1, 0.8, 0.035], [4.5, 0.8, 0.03], [7, 0, 0.035], [10, 0, 0.03]]) {
    const w = watch(v, turn);
    assert.ok(w.slide < most, `${(w.slide * 100).toFixed(1)} cm at ${v} m/s turning ${turn}`);
    assert.ok(w.under > -0.01, `${(-w.under * 100).toFixed(1)} cm into the ground at ${v} m/s`);
    assert.ok(w.fast < 32, `no joint snaps: ${w.fast.toFixed(0)} rad/s at ${v} m/s`);
  }
});

test('through the gaits and to a stop nothing snaps', () => {
  const h = horse().go(2);
  let was = null, fast = 0;
  for (let i = 0; i < 1100; i++) {
    const t = i * dt;
    h.speed = t < 9 ? Math.min(10, t * 1.6) : Math.max(0, 10 - (t - 9) * 4.5);
    h.step();
    const now = Object.entries(h.bones).filter(([n]) => !/Ear|Lid|Iron/.test(n)).map(([, o]) => o.rotation.x);
    if (was) now.forEach((x, k) => (fast = Math.max(fast, Math.abs(x - was[k]) / dt)));
    was = now;
  }
  assert.ok(fast < 45, `${fast.toFixed(0)} rad/s`);
  h.gait.legs.forEach((l, k) => assert.ok(l.carries && Math.abs(h.toe(k).y) < 0.01, `${LEGS[k]} is on the ground`));
});

test('a stride grows with the speed as measured on horses', () => {
  for (const [v, w, long] of [[1.79, [1, 0, 0], 1.61], [3.82, [0, 1, 0], 2.3], [7.1, [0, 0, 1], 3.79]]) {
    assert.ok(Math.abs(strideAt(v, w) - long) < 0.35, `${strideAt(v, w).toFixed(2)} m at ${v} m/s, measured ${long} m`);
  }
});

test('its back moves no further than that of the plain horse, which the view from the saddle follows', () => {
  for (const [w, high, tip] of [[[1, 0, 0], 0.015, 0], [[0, 1, 0], 0.06, 0], [[0, 0, 1], 0.1, 0.07]]) {
    for (let g = 0; g < 6.3; g += 0.05) {
      const c = carriage(g, w, 1);
      assert.ok(c.bounce >= -1e-9 && c.bounce <= high + 1e-9 && Math.abs(c.rock) <= tip + 1e-9);
    }
  }
});

test('grazing its lips are at the grass, standing its head is up', () => {
  const h = horse().go(3, { grazing: 1 });
  const lip = () => new THREE.Vector3(0, 1.985 + 1.04 * (0.62 * -0.83867 - 0.03 * 0.54464), 1.165 + 1.04 * (0.62 * 0.54464 - 0.03 * 0.83867)).sub(rest).applyMatrix4(h.bones.Head.matrixWorld);
  const rest = new THREE.Vector3();
  for (let o = horse().bones.Head; o; o = o.parent) if (o.name) rest.add(o.position);
  let [low, high] = [9, -9];
  for (let i = 0; i < 600; i++) {
    h.step();
    low = Math.min(low, lip().y);
    high = Math.max(high, lip().y);
  }
  assert.ok(low > -0.03 && high < 0.13, `between ${low.toFixed(2)} and ${high.toFixed(2)} m`);
  h.go(3, { grazing: 0 });
  assert.ok(lip().y > 1.2);
});

test('it rests a hind leg by itself after a while, never with someone on it', () => {
  const alone = horse(3), ridden = horse(3);
  let rests = 0;
  ridden.ridden = true;
  for (let i = 0; i < 60 * 60; i++) {
    alone.step();
    ridden.step();
    rests = Math.max(rests, alone.bones.HHoofL.rotation.x, alone.bones.HHoofR.rotation.x);
    assert.ok(Math.max(ridden.bones.HHoofL.rotation.x, ridden.bones.HHoofR.rotation.x) < 0.2);
  }
  assert.ok(rests > 0.2, `the hoof tipped by ${rests.toFixed(2)}`);
});

test('on a bank each hoof stands on the ground under it, up, down and across, and stays there', () => {
  for (const [name, ground] of [['up', (x, z) => 0.18 * z], ['down', (x, z) => -0.18 * z], ['across', (x) => 0.12 * x]]) for (const speed of [0, 1.4, 4.5, 9]) {
    const h = horse();
    h.ground = ground;
    h.go(4, { speed });
    let off = 0, slide = 0, short = 0, was = null;
    for (let i = 0; i < 240; i++) {
      h.step();
      short = Math.max(short, h.gait.short);
      h.gait.legs.forEach((l, k) => {
        if (!l.carries) return;
        const toe = h.toe(k);
        off = Math.max(off, Math.abs(toe.y - ground(toe.x, toe.z)));
        if (was?.[k]) slide = Math.max(slide, Math.hypot(l.spot.x - was[k].x, l.spot.z - was[k].z));
      });
      was = h.gait.legs.map((l) => (l.carries ? l.spot.clone() : null));
    }
    assert.ok(off < 0.045, `${name} at ${speed} m/s: a hoof is ${(off * 100).toFixed(1)} cm off the ground`);
    assert.ok(slide < 0.001 && short < 0.05, `${name} at ${speed} m/s: slides ${(slide * 100).toFixed(1)} cm, ${(short * 100).toFixed(1)} cm short`);
  }
});

test('braking to a stop a hoof is let go of before the leg has to drag it', () => {
  for (const [from, brake] of [[10, 4.5], [10, 7], [6, 4.5]]) {
    const h = horse();
    h.go(4, { speed: from });
    const down = [];
    let slide = 0;
    for (let i = 0; i < 200; i++) {
      h.speed = Math.max(0, h.speed - brake * dt);
      h.step();
      h.gait.legs.forEach((l, k) => {
        const toe = h.toe(k);
        if (!l.carries) return void (down[k] = null);
        down[k] ??= toe.clone();
        slide = Math.max(slide, Math.hypot(toe.x - down[k].x, toe.z - down[k].z));
      });
    }
    assert.ok(slide < 0.025, `from ${from} m/s at ${brake} m/s2: ${(slide * 100).toFixed(1)} cm`);
  }
});

test('over ruts and on a rutted bank a hoof stays put too: where the ground falls away it hangs a little, it is not dragged under the body', () => {
  for (const [name, ground] of [['ruts', (x, z) => 0.04 * Math.sin(z * 2.1) + 0.03 * Math.sin(z * 7.3 + 1)], ['a bank', (x, z) => 0.06 * x + 0.05 * Math.sin(z * 4)]]) for (const speed of [1.9, 4.5]) {
    const h = horse();
    h.ground = ground;
    h.go(4, { speed });
    const down = [];
    let slide = 0;
    for (let i = 0; i < 900; i++) {
      h.step();
      h.gait.legs.forEach((l, k) => {
        const toe = h.toe(k);
        if (!l.carries) return void (down[k] = null);
        down[k] ??= toe.clone();
        slide = Math.max(slide, Math.hypot(toe.x - down[k].x, toe.z - down[k].z));
      });
    }
    assert.ok(slide < 0.045, `${name} at ${speed} m/s: ${(slide * 100).toFixed(1)} cm`);
  }
});
