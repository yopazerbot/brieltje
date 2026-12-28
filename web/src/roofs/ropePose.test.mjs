// Over a single rope, frame by frame, in the game's own order: the arms come up as it swings and hang lower while it is calm, a
// turn takes its time, a step once begun is finished, and letting down to the hands takes the whole body along. (26 Dec 2026:
// the arms stood out as far whatever the rope did; the figure turned round on it in one picture, its hands 1.2 m in a frame;
// losing the balance it stayed standing in the air, then dropped 80 cm in one frame.)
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
const THREE = await import('three');
const { bodyReady, buildSwat } = await import('../net/swat.ts');
const { Onto } = await import('../footView.ts');
const { HANG, WayRope } = await import('./rope.ts');
const { RopeWalker } = await import('./ropePose.ts');

const dt = 1 / 60;
const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const PARTS = { handL: 'WristL', handR: 'WristR', elbowL: 'LowerArmL', elbowR: 'LowerArmR', hips: 'Body', head: 'Head' };

/** Somebody `secs` on a rope of 14 m, 6 m up (`gone`: put elsewhere, on level ground): `at(t)` gives where (d), the way they face (dir), their lean and how far they hang; `each` sees every frame; `eyes`: with the arms as your own eyes see them. */
const cross = (kind, secs, at, each, eyes = false) => {
  const rope = new WayRope({ id: 'x', kind: 'single', a: [0, 6, 0], b: [0, 6, -14], sag: 0.6, dip: 0.6, decks: [6, 6] });
  const body = buildSwat('', '#888', { main: '#444', dark: '#222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, kind);
  const holder = new THREE.Group().add(body.root), bones = {}, walker = new RopeWalker(), onto = new Onto();
  body.root.traverse((o) => (bones[o.name] ??= o));
  let face = 0, y = 6, was = null, pace = null, last = 0;
  for (let i = 0; i < secs * 60; i++) {
    const t = i * dt, { d, dir = 1, lean = 0, hang = 0, swung = 0, gone = false } = at(t), on = !gone && d > -0.25 && d < 14.25;
    rope.swung = swung;
    const [x, z, feet] = gone ? [60, 40, 0] : [0, -d, rope.floor(d) - HANG * hang];
    const play = on ? walker.step(dt, rope, d, x, feet, z, dir, lean, hang, eyes) : (walker.off?.() ?? null);
    face = play ? onto.turn(play.yaw, true, face, dt) : onto.turn(0, false, NaN, dt);
    const gap = feet - y;
    y = i === 0 || Math.abs(gap) > 0.6 || play?.hang ? feet : y + gap * (1 - Math.exp(-dt * 20)); // (world/footCam.ts)
    holder.position.set(x, y, z);
    holder.rotation.set(0, face, 0, 'YXZ');
    holder.updateMatrixWorld(true);
    const speed = i ? (d - last) / dt : 0;
    last = d;
    body.animate(dt, { speed: Math.abs(speed), forward: speed * dir, side: 0, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: face, air: 0, vy: 0, look: { yaw: 0, pitch: 0 }, ground: (gx, gz) => (gx > 30 ? 0 : gz > 0 || gz < -14 ? 6 : 5.7), // (a roof close under it)
      rest: null, seat: null, play });
    holder.updateMatrixWorld(true);
    const now = Object.fromEntries(Object.entries(PARTS).map(([n, b]) => [n, new THREE.Vector3().setFromMatrixPosition(bones[b].matrixWorld)]));
    const speeds = was && Object.fromEntries(Object.keys(PARTS).map((n) => [n, now[n].clone().sub(was[n]).divideScalar(dt)]));
    const jump = speeds && pace ? Object.fromEntries(Object.keys(PARTS).map((n) => [n, speeds[n].distanceTo(pace[n])])) : null;
    was = now;
    pace = speeds;
    each({ t, i, d, now, jump, play, body, bones, holder, over: play?.feet.map((f) => feet + (f[2] ?? 0) - rope.y(-f[1] / 14)) });
  }
  body.dispose?.();
};
/** The fastest change of pace in one frame of each part (m/s). */
const most = (top, jump) => { if (jump) for (const n of Object.keys(jump)) top[n] = Math.max(top[n] ?? 0, jump[n]); };
const said = (top) => Object.entries(top).map(([n, v]) => `${n} ${v.toFixed(1)}`).join(', ');
const walk = (t) => Math.max(0, 0.9 * (t - 0.5)) - 0.3;

test('the arms hang low on a calm rope, and come up as it swings or as they lean, the one they lean away from the highest', async (t) => {
  assert.ok((await bodyReady(0)) && (await bodyReady(1)), 'the models are in');
  t.mock.method(Math, 'random', () => 0.37);
  for (const kind of [0, 1]) {
    /** How far the arms are out from hanging down (deg), left and right, halfway over it. */
    const out = (more) => {
      const all = [[], []];
      cross(kind, 9, (s) => ({ d: Math.min(7, walk(s)), ...(s > 3 ? more(s) : {}) }), ({ t: s, bones }) => {
        if (s < 5) return;
        for (const [i, w] of ['L', 'R'].entries()) {
          const [a, b] = ['UpperArm', 'Wrist'].map((n) => new THREE.Vector3().setFromMatrixPosition(bones[n + w].matrixWorld));
          all[i].push((Math.acos(-b.sub(a).normalize().y) * 180) / Math.PI);
        }
      });
      return all.map((l) => l.reduce((s, v) => s + v, 0) / l.length);
    };
    const calm = out(() => ({})), swings = out((s) => ({ swung: 0.6 * Math.sin(s * 3), lean: 0.12 * Math.sin(s * 2) })), leans = out(() => ({ lean: 0.4 }));
    const all = `figure ${kind}: calm ${calm.map((v) => v.toFixed(0))}, the rope swinging ${swings.map((v) => v.toFixed(0))}, leaning to the right ${leans.map((v) => v.toFixed(0))} deg out (left, right)`;
    if (process.env.SAY) console.log(all);
    assert.ok(calm.every((v) => v > 40 && v < 66), all);
    assert.ok(swings.every((v, i) => v > calm[i] + 15), all);
    assert.ok(leans[0] > leans[1] + 30 && leans[0] > 95, all);
  }
});

test('stepping onto a rope, over it, round on it and off it, nothing of the figure jumps', (t) => {
  t.mock.method(Math, 'random', () => 0.37);
  for (const kind of [0, 1]) for (const eyes of [false, true]) {
    const top = {};
    // To halfway and a stand; round; back a bit; round again before that is done; and on to the end.
    cross(kind, 26, (s) => {
      const d = s < 6 ? walk(s) : s < 7.5 ? walk(6) : s < 9.5 ? walk(6) - 0.9 * (s - 7.5) : walk(6) - 1.8 + 0.9 * (s - 9.5);
      return { d, dir: s > 6.5 && s < 9.1 ? -1 : 1, lean: d > 0.3 && d < 13.7 ? 0.15 * Math.sin(s * 1.7) : 0 };
    }, ({ jump, i }) => { if (i > 20) most(top, jump); }, eyes);
    const all = `figure ${kind}${eyes ? ', own eyes' : ''}: ${said(top)} m/s in one frame`;
    if (process.env.SAY) console.log(all);
    assert.ok(Object.entries(top).every(([n, v]) => v < (n === 'hips' || n === 'head' ? 2.5 : 6)), all);
  }
});

test('whoever stops on a rope finishes the step, both feet on it, and whoever goes backwards steps back', (t) => {
  t.mock.method(Math, 'random', () => 0.37);
  for (let k = 0; k < 8; k++) {
    const stop = 4 + k * 0.11; // (at every moment of a stride)
    let stands = null, slid = 0, was = null;
    cross(0, stop + 5, (s) => ({ d: s < stop + 2 ? walk(Math.min(s, stop)) : walk(stop) - 0.9 * (s - stop - 2) }), ({ t: s, play, over }) => {
      if (!play) return;
      const feet = play.feet.map((f, i) => [f[0], f[1], over[i]]);
      if (s > stop + 0.7 && s < stop + 1.9) stands = Math.max(stands ?? 0, ...over);
      // Going back: a foot on the rope stays where it is on it.
      if (s > stop + 2.5 && was) for (const i of [0, 1]) if (feet[i][2] < 0.002 && was[i][2] < 0.002) slid = Math.max(slid, Math.abs(feet[i][1] - was[i][1]) * 60);
      was = feet;
    });
    assert.ok(stands < 0.005, `stopping at ${stop.toFixed(2)} s: a foot stays ${(stands * 100).toFixed(1)} cm up`);
    assert.ok(slid < 0.4, `stopping at ${stop.toFixed(2)} s and going back: a foot on the rope slides at ${slid.toFixed(2)} m/s`);
  }
});

test('letting down to the hands, by slipping or on purpose, and up again: the body goes with it and the hands hold the rope', (t) => {
  t.mock.method(Math, 'random', () => 0.37);
  for (const kind of [0, 1]) for (const eyes of [false, true]) for (const [name, secs, limit] of [['slipping', 0.42, 12], ['on purpose', 0.75, 8.5]]) {
    const top = {};
    let high = 0, off = 0;
    cross(kind, 11, (s) => ({ d: Math.min(5, walk(s)), lean: s > 6 && s < 7 && name === 'slipping' ? 0.6 * (s - 6) : 0, hang: s < 7 ? 0 : s < 9 ? smooth((s - 7) / secs) : 1 - smooth((s - 9) / 0.95) }), ({ t: s, jump, now, holder, play }) => {
      if (s > 6.5) most(top, jump);
      if (s > 7) high = Math.max(high, now.hips.y - holder.position.y);
      if (s > 7.9 && s < 8.9) for (const h of ['handL', 'handR']) off = Math.max(off, Math.abs(now[h].distanceTo(play.hands[h === 'handL' ? 0 : 1].at)));
    }, eyes);
    const all = `figure ${kind}${eyes ? ', own eyes' : ''}, ${name}: ${said(top)} m/s in one frame, the hips ${high.toFixed(2)} m over its place at most, the wrists ${(off * 100).toFixed(1)} cm from the rope`;
    if (process.env.SAY) console.log(all);
    assert.ok(Object.values(top).every((v) => v < limit), all);
    assert.ok(high < 1.05 && off < 0.19, all);
  }
});

test('put elsewhere off a rope (a trip, an admin\'s call), whoever was on it stands there with their arms down at once', (t) => {
  t.mock.method(Math, 'random', () => 0.37);
  for (const kind of [0, 1]) for (const [name, on] of [['walking', {}], ['leaning', { lean: 0.35 }], ['turning', { dir: -1 }], ['hanging', { hang: 1 }]]) {
    const top = {}, first = {}, last = {};
    let n = 0;
    cross(kind, 8, (s) => ({ d: Math.min(5, walk(s)), ...(s > 5.6 ? on : {}), gone: s > 6 }), ({ t: s, now, jump, holder }) => {
      if (s <= 6) return;
      if (++n > 2) most(top, jump); // (from the third picture there: the move itself isn't a movement)
      for (const p of Object.keys(PARTS)) (n === 1 ? first : last)[p] = now[p].clone().sub(holder.position);
    });
    const off = Math.max(...['handL', 'handR', 'elbowL', 'elbowR', 'hips'].map((p) => first[p].distanceTo(last[p])));
    const all = `figure ${kind}, ${name}, put elsewhere: ${said(top)} m/s in one frame, at first ${(off * 100).toFixed(0)} cm from how they stand there`;
    if (process.env.SAY) console.log(all);
    assert.ok(Object.values(top).every((v) => v < 2.5) && off < 0.33, all); // (a hand is up to 30 cm ahead in the stride they were in)
  }
});
