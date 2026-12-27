/**
 * Two versions of the figures' pose (web/src/net/swat.ts) side by side in one process: do they draw the same figure?
 *
 *   node tools/dev/pose_compare.mjs [<old swat.ts>] [<new swat.ts>]
 *   Without files: the version on origin/main against the one in this worktree. Some 25 s. Ends with 1 if they differ.
 *   ONLY=<part of a scene's name>: only those scenes. SEED=<n>: the same states with other places, turns and times.
 *
 * Each version gets a figure of its own, the same player's life (states, keys, ground, time steps), the same clock and the
 * same row of random numbers. After each frame everything that hangs from the two figures is held against each other: every
 * bone, gun, hit box and flash, its place, turn and size, whether it shows, and where the game's own walk through the scene
 * (world/lessWalk.ts) puts it in the world; and what the figure tells the rest of the game. Equal means the same number, to
 * the last digit: a pose goes on from the one before, so the smallest difference is one that can grow.
 *
 * The scenes: walks through every state after every other one, in an order that has each change once (`order`), half of
 * them with the man's body and half with the woman's; some of standing and sitting for long; and the known traps by
 * themselves, so that a cure for one of them shows there and nowhere else: a frame without a time step (`zero step`), and
 * a throw, a kick or a flinch broken off (`cut short`).
 *
 * Only swat.ts itself is the old one: what it imports is this worktree's for both. Nothing is drawn, so what a shader does
 * with a figure isn't looked at, nor the everyday clothes (they need a graphics chip).
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WEB = new URL('../../web/', import.meta.url);
const SWAT = new URL('src/net/swat.ts', WEB).href;
/** The text of each version of swat.ts, by the address it is loaded under. */
const versions = new Map();

// As the bundler does: a module without its ending, json as a module, TypeScript's own short forms written out.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.(m?js|ts|json)$/.test(specifier)) specifier += '.ts';
    return next(specifier, specifier === 'three' ? { ...context, parentURL: SWAT } : context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) return { format: 'module', source: `export default ${fs.readFileSync(new URL(url), 'utf8')}`, shortCircuit: true };
    const text = versions.get(url) ?? (url.endsWith('.ts') ? fs.readFileSync(new URL(url), 'utf8') : null);
    if (text !== null) return { format: 'module', source: stripTypeScriptTypes(text, { mode: 'transform' }), shortCircuit: true };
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
    const file = new URL(`public${String(r.url ?? r)}`, WEB);
    return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response('', { status: 404 });
  },
});
const THREE = await import('three');
const { quick } = await import(new URL('src/net/quickBones.ts', WEB));
const { lessWalk } = await import(new URL('src/world/lessWalk.ts', WEB));
const { gunsReady, WEAPON_IDS } = await import(new URL('src/weapon.ts', WEB));

/** The swat.ts of this text, its models and the guns in. */
export async function version(text) {
  const url = `${SWAT}?version=${versions.size}`;
  versions.set(url, text);
  const swat = await import(url);
  if (!(await swat.bodyReady(0)) || !(await swat.bodyReady(1)) || !(await gunsReady)) throw new Error('the models are not in');
  // One of each made first: what all figures share is made with the first, and takes random numbers (three.js names each thing by chance).
  for (const shape of [0, 1]) figure(swat, shape).dispose();
  return swat;
}
const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
const figure = (swat, shape) => swat.buildSwat('', '#888888', { main: '#444444', dark: '#222222' }, new THREE.MeshBasicMaterial(), box, box, null, undefined, shape);

/** A row of numbers from 0 to 1 that is the same each time (mulberry32). */
const row = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => ((v = clamp((v - a) / (b - a))), v * v * (3 - 2 * v));

/** The ground they walk on: the height at a point, the way of the first step to -z. */
const steps = (rise, going, n) => (x, z) => rise * clamp(Math.floor((-z - 1) / going) + 1, 0, n);
const GROUNDS = [null, () => 0, steps(0.12, 9, 1), steps(-0.12, 9, 1), steps(0.175, 0.28, 60), steps(-0.175, 0.28, 60), (x, z) => 0.12 * z + 0.05 * x];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** A point `ahead`, `right` and `up` of a figure, and a way in its own frame. */
const by = (s, ahead, right, up) => V(s.x - Math.sin(s.yaw) * ahead + Math.cos(s.yaw) * right, s.y + up, s.z - Math.cos(s.yaw) * ahead - Math.sin(s.yaw) * right);
const way = (s, ahead, right, up) => by({ x: 0, y: 0, z: 0, yaw: s.yaw }, ahead, right, up).normalize();
const pair = (make) => [make(-1), make(1)];
/** Handlebars or a wheel's rim, `ahead` and `up` from the feet, the hands `apart`. */
const bars = (s, ahead, apart, up) => pair((n) => ({ at: by(s, ahead, n * apart, up), along: way(s, 0.1, -n, 0.1), palm: way(s, 0.3, 0, -1) }));
const hand = (s, n, w, ahead, right, up, more = {}) => ({ w, at: by(s, ahead, right, up), along: way(s, 0.6, 0, 0.8), palm: way(s, 1, -0.2 * n, 0), elbow: way(s, 0, n, -0.6), curl: [0.4, 0.9, 1, 1, 0.9], ...more });
const helmet = { geometry: new THREE.SphereGeometry(0.15, 6, 4), material: new THREE.MeshBasicMaterial() };

/**
 * What they can be doing. `r`: numbers drawn as it began; `u`: how long ago (s). `pose` changes the frame's pose (`p`) and
 * where they stand (`s`); `secs`: how long it lasts, `pace`: how fast they may go (m/s), `lasts`: things done in it are done in it.
 */
const FOOT = [0, 0, 0.63, 1.4, 2.45, 2.45, 3.5, 5], STILL = [0];
export const STATES = {
  'on foot': {},
  'with a gun': { lasts: true, secs: [0.9, 1.3], pose: (p) => void (p.armed = true) },
  aiming: { pose: (p) => void (p.armed = p.aim = true) },
  crouching: { pose: (p, s) => void ((p.crouch = true), (p.armed = s.r[0] < 0.6), (p.aim = s.r[0] < 0.2)) },
  'another gun': { secs: [0.3, 0.8], pose: (p, s) => void ((p.armed = true), (p.weapon = WEAPON_IDS[Math.floor(s.r[1] * WEAPON_IDS.length + (s.u > 0.15 ? 1 : 0)) % WEAPON_IDS.length])) },
  reloading: { pose: (p, s) => void ((p.armed = true), (p.reload = Math.min(0.97, s.u / s.secs))) },
  'a jump': { secs: [0.95, 1.05], pose: (p, s) => void ((p.armed = s.r[0] < 0.5), up(p, s, 4.2 * s.u - 4.905 * s.u * s.u, 4.2 - 9.81 * s.u)) },
  'a fall': { secs: [1.6, 2], pose: (p, s) => void ((p.armed = s.r[0] < 0.3), up(p, s, 5 - 4.905 * s.u * s.u, -9.81 * s.u), s.r[1] < 0.3 && p.air === 0 && (p.flip = 6.28 * smooth(1, 1.6, s.u))) },
  'turning over': { secs: [0.9, 1.2], pace: STILL, pose: (p, s) => void (up(p, s, 5.5 * s.u - 4.905 * s.u * s.u, 5.5 - 9.81 * s.u), (p.flip = p.air > 0 ? 6.28 * smooth(0.1, 0.9, s.u) : 0)) },
  flying: { pose: (p, s) => void ((p.flying = true), (p.armed = s.r[0] < 0.5), up(p, s, 3, 0)) },
  swimming: { pace: [0, 0.4, 1.2], pose: (p) => void (p.swim = true) },
  wading: { pose: (p, s) => void ((p.wade = 0.2 + 1.1 * s.r[1]), (p.armed = s.r[0] < 0.5)) },
  'on a ladder': { pace: STILL, pose: (p, s) => void ((p.ladder = { up: 0.3 + 0.9 * s.u, hold: s.r[1] < 0.3 ? 1 - clamp(s.u * 2) : 1, rung: 0.28, slant: 0.2, off: 0.25, rail: 0.28, grab: 0.5, top: 3.2, rails: s.r[0] < 0.4 }), (s.y += 0.3 + 0.9 * s.u)) },
  'down the slide': { pace: STILL, pose: (p) => void (p.slide = { slope: 0.6 }) },
  'on a swing': { pace: STILL, pose: (p, s) => void (p.slide = { slope: 0, swing: { a: 0.5 * Math.sin(2.5 * s.t), kick: Math.sin(2.5 * s.t + 1) } }) },
  'on a bench': { pace: STILL, secs: [0.6, 1.4], pose: (p, s) => bench(p, s, s.r[0] < 0.3 ? [0.74, 0.3] : s.r[0] < 0.6 ? [0.74, 0.3, 0.12] : null) },
  'onto a bench': { secs: [0.2, 0.4], pose: (p) => void (p.slide = { slope: 0, bench: { k: 0, top: 0.45, feet: null } }) },
  'on a rope': { pace: STILL, pose: (p, s) => void ((p.play = { yaw: s.yaw, hands: pair((n) => hand(s, n, clamp(s.u * 5), 0.1, n * 0.15, 2.05)), lean: [0.05, 0], twist: 0.1 * Math.sin(3 * s.t), feet: null, hang: clamp(s.u * 3) }), (s.y += 2)) },
  'at a table': { pace: STILL, pose: (p, s) => void (p.play = { yaw: s.yaw, hands: [hand(s, -1, clamp(s.u * 4), 0.7, -0.1, 0.85), s.r[0] < 0.5 ? null : hand(s, 1, 1, 0.3, 0.2, 0.95, { prop: s.prop })], lean: [-0.6 * Math.sin(s.yaw), -0.6 * Math.cos(s.yaw)], twist: 0.3, feet: pair((n) => [s.x + 0.15 * n, s.z, n > 0 ? 0.1 : 0]), drop: 0.1, level: 0.7, hinge: s.r[1] }) },
  dancing: { pace: STILL, pose: (p, s) => void (p.play = { yaw: s.yaw, hands: [null, null], lean: [0, 0], twist: 0.2, feet: null, hidden: s.r[0] < 0.2 ? 'head' : false, body: (figure, w) => void (figure.getObjectByName('Torso').rotation.z += 0.2 * w * Math.sin(5 * s.t)) }) },
  'with a mug': { pose: (p, s) => mug(p, s) },
  'hands up': { pose: (p) => void (p.handsUp = true) },
  'an arrest': { pace: [0, 1.4], pose: (p, s) => void ((p.gesture = ['holster', 'spot', 'cuff'][Math.floor(s.r[0] * 3)]), (p.armed = s.r[1] < 0.4)) },
  'at a car door': { pace: STILL, pose: (p, s) => void (p.grab = { hands: pair((n) => by(s, 0.5, n * 0.2, 1.1)), w: smooth(0, 0.3, s.u) }) },
  'own eyes': { pose: (p, s) => void ((p.headless = true), (p.armed = s.r[0] < 0.4)) },
  down: { pace: STILL, secs: [0.3, 1.6], pose: (p, s) => void ((p.alive = false), (p.armed = s.r[0] < 0.8), s.r[1] < 0.5 && s.after > 0 && (s.x += 20)) },
  'on a bike': { pace: STILL, pose: (p, s) => bike(p, s, false) },
  'on a mountain bike': { pace: STILL, pose: (p, s) => bike(p, s, true) },
  'at the wheel': { pace: STILL, pose: (p, s) => void ((p.seat = s.yaw), (p.car = { feet: pair((n) => by(s, 0.55, n * 0.14, 0.5)), hands: pair((n) => by(s, 0.42, n * 0.16, 1.15)), head: 0.4 * Math.sin(s.t), knees: 0.2, bars: s.u > 0.2 ? bars(s, 0.42, 0.16, 1.15) : undefined })) },
  'a passenger': { pace: STILL, pose: (p, s) => void ((p.seat = s.yaw), (p.car = { feet: pair((n) => by(s, 0.4, n * 0.1, 0.45)), hands: pair((n) => by(s, 0.2, n * 0.12, 0.95)), head: 0, knees: 0.14, lap: true, frame: s.r[0] < 0.5 ? new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, s.yaw, 0.2 * Math.sin(s.t), 'YXZ')) : undefined })) },
  'on a horse': { pace: STILL, pose: (p, s) => horse(p, s, 1) },
  'getting on a horse': { pace: STILL, secs: [0.8, 1.2], pose: (p, s) => horse(p, s, clamp(s.r[2] < 0.5 ? s.u / s.secs : 1 - s.u / s.secs)) },
  'behind a rider': { pace: STILL, pose: (p, s) => (horse(p, s, 1), void (p.horse.behind = true)) },
};

/** Off the ground (never through it). */
function up(p, s, h, v) {
  p.air = Math.max(0, h);
  p.vy = h > 0 ? v : 0;
  s.y += p.air;
}
function bench(p, s, desk) {
  const k = clamp(Math.min(s.u * 3, (s.secs - s.u) * 3 + 0.3));
  p.slide = { slope: 0, bench: { k, top: 0.45, feet: pair((n) => [by(s, 0.45, n * 0.12, 0).x, 0.05 * (1 - k), by(s, 0.45, n * 0.12, 0).z]), desk } };
}
function mug(p, s) {
  p.hold = {
    w: clamp(s.u * 4), r: 0.04, flat: s.r[0] < 0.3 ? 1 : 0, way: 0.3 + 0.5 * s.r[1], at: [0.12, -0.2, 0.3], mouth: smooth(0.3, 0.5, s.u), tip: 0.4 * smooth(0.3, 0.5, s.u), rim: [0.05, 0.04],
    out: s.r[2] < 0.3 ? smooth(0.2, 0.5, s.u) : 0, place: by(s, 0.5, 0.2, 1), stand: V(0, 1, 0), along: way(s, 1, 0, 0), eyes: s.r[3] < 0.2, held: s.held, drawn: 0,
  };
}
function bike(p, s, wild) {
  const a = 6 * s.t;
  p.seat = s.yaw;
  p.bike = {
    pedals: pair((n) => by(s, 0.12 + 0.17 * Math.sin(a) * n, n * 0.1, 0.28 + 0.17 * Math.cos(a) * n)), tilt: [0.2 * Math.sin(a), -0.2 * Math.sin(a)], grips: pair((n) => by(s, 0.52, n * 0.29, 1.02)),
    bars: s.u > 0.1 ? bars(s, 0.52, 0.29, 1.02) : undefined, at: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, v: 4 },
    ...(wild ? { lean: 0.5 * s.r[0], out: [0.4 * s.r[1], 0.4 * s.r[2]], stands: s.r[3] < 0.4 ? clamp(s.u * 3) : 0, helmet } : {}),
  };
}
function horse(p, s, ride) {
  const trot = s.r[0] < 0.4 ? 1 : 0, gallop = !trot && s.r[0] < 0.7 ? 1 : 0;
  p.seat = s.yaw;
  p.ride = ride;
  p.armed = s.r[1] < 0.5;
  p.horse = {
    stirrups: pair((n) => by(s, 0.05, n * 0.32, 0.35)), gait: 8 * s.t, trot, gallop, speed: trot ? 3 : gallop ? 7 : 1, bounce: 0.04 * Math.sin(8 * s.t), pitch: 0.05 * Math.sin(8 * s.t), roll: 0.02, jump: s.r[2] > 0.8 ? 0.5 : 0,
    nod: 0.1 * Math.sin(8 * s.t), reins: s.reins, ...(ride < 1 ? { over: [0.5 * (1 - ride), 0.8 * (1 - ride)], holds: 1 - ride, pommel: by(s, 0.3, 0, 1) } : { helmet: s.r[3] < 0.5 ? helmet : undefined }),
  };
}

/** One player's life: `plan` is what they do, one thing after the other. The same `seed` and `plan` give the same life. */
class Life {
  constructor({ seed, plan, zero, long }) {
    Object.assign(this, { any: row(seed), plan, zero, long, i: -1, u: 0, secs: 0, t: 0, x: 0, y: 0, z: 0.5, yaw: 0, floor: 0, vx: 0, vz: 0, r: [], after: 0, rate: 60 });
    this.held = new THREE.Matrix4();
    this.prop = new THREE.Object3D();
    this.reins = { at: [V(), V()], up: [V(), V()], one: false, said: 0 };
    this.weapon = 'pistol';
  }

  /** The next thing they do: how fast, which way, over what, how far from the camera. */
  begin() {
    const { any } = this;
    const [a, b] = STATES[this.plan[this.i]].secs ?? [0.2, 0.6];
    this.secs = this.long ?? a + any() * (b - a);
    this.r = [any(), any(), any(), any()];
    const pace = STATES[this.plan[this.i]].pace ?? FOOT;
    Object.assign(this, { pace: pace[Math.floor(any() * pace.length)], heads: Math.floor(any() * 8) * (Math.PI / 4), turn: any() < 0.4 ? 0 : (any() - 0.5) * 6 });
    if (any() < 0.3) this.weapon = WEAPON_IDS[Math.floor(any() * WEAPON_IDS.length)];
    if (any() < 0.25) Object.assign(this, { ground: GROUNDS[Math.floor(any() * GROUNDS.length)], x: any() - 0.5, z: 0.6 - any() * 2 }); // another ground: put there
    this.far = any() < 0.75 ? 3 : [12, 20, 30, 45, 60, 90][Math.floor(any() * 6)];
    this.unseen = any() < 0.15;
    this.waits = any() < 0.5;
    this.free = any() < 0.5; // filmed from behind: the figure goes its own way, the head looks round
    this.noticed = any() < 0.15;
    this.rate = [60, 60, 144, 30, 60][Math.floor(any() * 5)];
    if (this.long) Object.assign(this, { pace: 0, turn: 0, far: 3, free: this.i % 2 > 0, noticed: false });
  }

  /** One frame on: its time step, where they are, their pose and what they do; null: the plan is done. */
  next() {
    const { any } = this;
    if (this.i < 0 || this.u >= this.secs) {
      if (++this.i >= this.plan.length) return null;
      this.after = this.i;
      this.u = 0;
      this.begin();
    }
    const state = STATES[this.plan[this.i]];
    const chance = any();
    let dt = (1 / this.rate) * (0.7 + 0.6 * any());
    if (chance < 0.01) dt = 0.05 + 0.12 * any(); // a hitch
    else if (chance < 0.02) dt = 0.0004;
    if (this.zero && any() < 0.12) dt = 0;
    this.yaw += this.turn * dt;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), ahead = Math.cos(this.heads) * this.pace, right = Math.sin(this.heads) * this.pace;
    const k = 1 - Math.exp(-dt * 10);
    this.vx += (-sin * ahead + cos * right - this.vx) * k;
    this.vz += (-cos * ahead - sin * right - this.vz) * k;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const floor = this.ground?.(this.x, this.z) ?? 0;
    this.floor += (floor - this.floor) * (Math.abs(floor - this.floor) > 1 ? 1 : 1 - Math.exp(-dt * 20));
    const s = Object.assign(Object.create(this), { y: this.floor });
    const speed = Math.hypot(this.vx, this.vz);
    const pose = {
      speed, forward: -this.vx * sin - this.vz * cos, side: this.vx * cos - this.vz * sin, armed: false, aim: false, alive: true, crouch: false, flying: false, pitch: this.free ? 0 : 0.6 * Math.sin(this.t), weapon: this.weapon, yaw: this.yaw, air: 0, vy: 0,
      seat: null, far: this.far, waits: this.waits, bike: null, car: null, horse: null, ride: 1, gesture: null, handsUp: false, look: this.free ? { yaw: 1.2 * Math.sin(this.t * 0.9), pitch: 0.3 * Math.sin(this.t) } : null, ground: this.far < 25 ? this.ground ?? null : null,
      rest: this.pace ? null : this.r[0] < 0.5 ? { x: this.x + this.vx * 0.1, z: this.z + this.vz * 0.1 } : undefined, swim: false, wade: 0, reload: null, notice: this.noticed ? by(s, 2, 1, 1.6) : null, ladder: null, slide: null, play: null, hold: null, flip: 0, grab: null, headless: false,
    };
    state.pose?.(pose, s);
    // Something done: only where there is time left to do it in.
    const acts = [];
    if (pose.armed && any() < 0.03) acts.push(['flash']);
    if (any() < 0.004 && !state.lasts) acts.push(['afresh']);
    if (any() < 0.01) acts.push(['see', any() < 0.5 ? 1 : any()], ['wind', any() < 0.5 ? 0 : any()]);
    if (any() < 0.004) acts.push(['land', 0.1 + 0.2 * any(), 0.4]);
    if (this.u === 0 && !pose.alive && any() < 0.7) acts.push(['fell', { x: s.x + any() - 0.5, z: s.z + any() - 0.5, power: any() * 2, head: any() < 0.2 }]);
    if (state.lasts && this.u > 0.2 && this.did !== this.i) {
      this.did = this.i; // (once the gun is in their hands)
      const what = any();
      if (what < 0.3) acts.push(['throwNade']);
      else if (what < 0.5) acts.push(['kickBall', any()]);
      else if (what < 0.8) acts.push(['flinch', any() < 0.3 ? undefined : { x: s.x + any() - 0.5, z: s.z + any() - 0.5, power: any(), at: { x: s.x, y: s.y + 0.4 + 1.2 * any(), z: s.z }, head: any() < 0.2 }]);
    }
    if (this.cut) acts.push(...this.cut(this));
    this.u += dt || 1e-3;
    this.t += dt;
    return { dt, x: s.x, y: s.y, z: s.z, pose, acts, seen: !this.unseen, state: this.plan[this.i], before: this.plan[this.i - 1] };
  }
}

/** Every one of `n` things after every other, and after itself: each change once (the order De Bruijn found). */
export function order(n) {
  const out = [], a = [0, 0, 0];
  const go = (t, p) => {
    if (t > 2) {
      if (2 % p === 0) for (let i = 1; i <= p; i++) out.push(a[i]);
      return;
    }
    a[t] = a[t - p];
    go(t + 1, p);
    for (let j = a[t - p] + 1; j < n; j++) (a[t] = j), go(t + 1, t);
  };
  go(1, 1);
  return out;
}

/** The scenes: a name, what they do in it, with which body. */
export function scenes(seed = 1) {
  const names = Object.keys(STATES), all = order(names.length).map((i) => names[i]), PER = 32;
  const out = [];
  for (let i = 0; i < all.length; i += PER) out.push({ name: `walk ${out.length + 1}`, plan: all.slice(i, i + PER + 1), shape: out.length % 2, seed: seed * 1000 + out.length });
  for (let n = 0; n < 4; n++) out.push({ name: `zero step ${n + 1}`, plan: all.filter((_, i) => i % 29 === n * 7), shape: n % 2, seed: seed * 1000 + 500 + n, zero: true });
  // What comes only to who stands or sits for a while: a look round, another way of sitting.
  for (let n = 0; n < 3; n++) out.push({ name: `long ${n + 1}`, plan: ['on foot', 'on a bench', 'on a bench', 'on foot'], shape: n % 2, seed: seed * 1000 + 400 + n, long: 22 });
  // Each begun a moment before they fall, put the gun away or are out of the picture (first person: no pose at all, then `afresh`).
  const acts = [['throwNade'], ['kickBall', 0.8], ['flinch'], ['flinch', { x: 2, z: 1, power: 1 }]];
  for (const [n, act] of acts.entries()) for (const after of ['down', 'on foot', 'own eyes']) {
    out.push({
      name: `cut short: ${act[0]}${act[0] === 'flinch' && act[1] ? ' by a shot' : ''}, ${{ down: 'down', 'on foot': 'the gun away', 'own eyes': 'first person' }[after]}`,
      plan: ['aiming', after === 'own eyes' ? 'aiming' : after, 'aiming', 'aiming', 'aiming'], shape: n % 2, seed: seed * 1000 + 600 + n, act, away: after === 'own eyes',
    });
  }
  return out;
}

const same = (a, b) => a === b || (a !== a && b !== b);
const PLACE = ['x', 'y', 'z'], TURN = ['x', 'y', 'z', 'w'];

/** One figure of a version, in a scene of its own, with its own life and its own random numbers. */
class Side {
  constructor(swat, scene) {
    const { shape, seed, act } = scene;
    this.seed = seed;
    this.life = new Life(scene);
    if (act) this.life.cut = (l) => (l.i === 0 && l.t > 0.1 && !l.done ? ((l.done = true), (l.secs = l.t + 0.15), [act]) : []);
    Math.random = row(seed + 77);
    this.body = figure(swat, shape);
    this.scene = new THREE.Scene();
    lessWalk(this.scene);
    this.root = new THREE.Group();
    quick(this.root);
    this.scene.add(this.root.add(this.body.root));
    this.meshes = [];
    this.body.root.traverse((o) => void (o.isSkinnedMesh && this.meshes.push(o)));
  }

  /** One frame, as the game has it: put where they are, posed, and the walk through the scene before the picture. */
  step(skip) {
    Math.random = row((this.seed += 7919)); // a new row each frame
    const f = (this.frame = this.life.next());
    if (!f) return false;
    this.root.position.set(f.x, f.y, f.z);
    this.root.rotation.set(0, f.pose.yaw, 0);
    this.told = [];
    for (const [act, ...how] of f.acts) this.told.push(this.body[act]?.(...how));
    const away = skip && this.life.i === 1;
    if (this.away && !away) this.body.afresh();
    this.away = away;
    if (!away) this.body.animate(f.dt, f.pose);
    this.scene.updateMatrixWorld();
    if (f.seen) for (const m of this.meshes) if (m.visible) m.onBeforeRender();
    return true;
  }

  /** What the figure tells the rest of the game. */
  says(all) {
    const { body, life, told } = this, v = (p) => (p ? [p.x, p.y, p.z] : [null]);
    const out = [body.footfall, body.crouched, ...v(body.lies), ...told.flatMap((t) => v(t?.isVector3 ? t : null)), ...life.held.elements, ...life.prop.matrixWorld.elements, ...life.reins.at.flatMap(v), ...life.reins.up.flatMap(v), life.reins.one, life.reins.said, body.gun()?.id === undefined];
    if (all) out.push(...v(body.muzzle()), ...Object.values(body.limbs()).flat().flatMap(v));
    return out;
  }
}

/** What differs between two things that hang in the same place, or null. */
function apart(a, b, shown) {
  if (a.name !== b.name || a.type !== b.type || a.children.length !== b.children.length) return ['what hangs there', `${a.type} ${a.name} (${a.children.length})`, `${b.type} ${b.name} (${b.children.length})`];
  if (a.visible !== b.visible) return ['shown', a.visible, b.visible];
  for (const k of PLACE) if (!same(a.position[k], b.position[k])) return [`position.${k}`, a.position[k], b.position[k]];
  for (const k of TURN) if (!same(a.quaternion[k], b.quaternion[k])) return [`quaternion.${k}`, a.quaternion[k], b.quaternion[k]];
  for (const k of PLACE) if (!same(a.scale[k], b.scale[k])) return [`scale.${k}`, a.scale[k], b.scale[k]];
  if (a.isMesh) {
    if (a.castShadow !== b.castShadow) return ['castShadow', a.castShadow, b.castShadow];
    if (a.geometry.attributes.position?.count !== b.geometry.attributes.position?.count) return ['the mesh drawn', a.geometry.attributes.position?.count, b.geometry.attributes.position?.count];
    if (a.material.opacity !== b.material.opacity || a.material.visible !== b.material.visible) return ['the material', a.material.opacity, b.material.opacity];
  }
  if (shown) for (let i = 0, p = a.matrixWorld.elements, q = b.matrixWorld.elements; i < 16; i++) if (!same(p[i], q[i])) return [`matrixWorld[${i}]`, p[i], q[i]];
  return null;
}

/**
 * The two versions through one scene. `first`: the first difference (its frame, what, in which state, after which), `most`:
 * how far apart a bone came to be (m); `lost`: where a bone of the old and of the new one first had no place at all (NaN).
 */
export function compare(old, neu, scene) {
  const real = { random: Math.random, now: Object.getOwnPropertyDescriptor(performance, 'now') };
  let clock = 1e5;
  Object.defineProperty(performance, 'now', { value: () => clock, configurable: true, writable: true });
  const out = { name: scene.name, frames: 0, first: null, most: 0, where: '', lost: [null, null] };
  try {
    const a = new Side(old, scene), b = new Side(neu, scene);
    const see = (o, q, shown, path) => {
      const where = o.name || `${path}/${o.type}`;
      const now = apart(o, q, shown && o.visible);
      if (now && !out.first) out.first = { frame: out.frames, at: where, what: now, state: a.frame.state, before: a.frame.before, act: a.frame.acts.map((x) => x[0]) };
      if (o.isBone) {
        const p = o.matrixWorld.elements, r = q.matrixWorld.elements, far = Math.hypot(p[12] - r[12], p[13] - r[13], p[14] - r[14]);
        if (far > out.most) (out.most = far), (out.where = where);
        if (Number.isNaN(p[12]) && !out.lost[0]) out.lost[0] = `${where} in frame ${out.frames}`;
        if (Number.isNaN(r[12]) && !out.lost[1]) out.lost[1] = `${where} in frame ${out.frames}`;
      }
      const n = Math.min(o.children.length, q.children.length);
      for (let i = 0; i < n; i++) see(o.children[i], q.children[i], shown && o.visible, where);
    };
    while (a.step(scene.away) && b.step(scene.away)) {
      clock += a.frame.dt * 1000;
      see(a.root, b.root, true, '');
      if (!out.first) {
        const all = out.frames % 5 === 0, x = a.says(all), y = b.says(all), i = x.findIndex((v, n) => !same(v, y[n]));
        if (i >= 0 || x.length !== y.length) out.first = { frame: out.frames, at: 'the figure', what: [`what it says (${i})`, x[i], y[i]], state: a.frame.state, before: a.frame.before, act: a.frame.acts.map((n) => n[0]) };
      }
      out.frames++;
    }
    a.body.dispose();
    b.body.dispose();
  } finally {
    Math.random = real.random;
    if (real.now) Object.defineProperty(performance, 'now', real.now);
    else delete performance.now;
  }
  return out;
}

/** A scene's outcome in words. */
export const told = (r) =>
  (r.first ? `differs from frame ${r.first.frame} of ${r.frames}, ${r.first.state}${r.first.before ? ` after ${r.first.before}` : ''}${r.first.act.length ? ` (${r.first.act})` : ''}: ${r.first.at}, ${r.first.what[0]} ${r.first.what[1]} | ${r.first.what[2]}; a bone at most ${(r.most * 100).toFixed(1)} cm off${r.where ? ` (${r.where})` : ''}` : `identical, ${r.frames} frames`) +
  (r.lost[0] || r.lost[1] ? `; NO PLACE: old ${r.lost[0] ?? 'none'}, new ${r.lost[1] ?? 'none'}` : '');

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [oldFile, newFile] = process.argv.slice(2);
  const began = performance.now();
  const repo = fileURLToPath(new URL('../../', import.meta.url));
  const oldText = oldFile ? fs.readFileSync(oldFile, 'utf8') : execFileSync('git', ['show', 'origin/main:web/src/net/swat.ts'], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 });
  const newText = fs.readFileSync(newFile ?? fileURLToPath(SWAT), 'utf8');
  console.log(`old: ${oldFile ?? 'origin/main'}; new: ${newFile ?? 'this worktree'}${oldText === newText ? ' (the same text)' : ''}`);
  const old = await version(oldText), neu = await version(newText);
  let frames = 0, off = 0;
  const alike = {};
  for (const scene of scenes(Number(process.env.SEED ?? 1))) {
    if (process.env.ONLY && !scene.name.includes(process.env.ONLY)) continue;
    const r = compare(old, neu, scene), kind = scene.name.replace(/[ :].*/, '');
    frames += r.frames;
    (alike[kind] ??= [0, 0])[1]++;
    if (r.first) off++;
    else alike[kind][0]++;
    if (r.first || r.lost[0] || r.lost[1]) console.log(`${scene.name}: ${told(r)}`);
  }
  console.log(`${Object.entries(alike).map(([k, [n, of]]) => `${k}: ${n} of ${of} identical`).join('; ')}; ${frames} frames of each, ${((performance.now() - began) / 1000).toFixed(0)} s`);
  process.exit(off ? 1 : 0);
}
