// The Brook Spirit, the old pollard by the brook that gets up, shared by the server (which runs it in multiplayer with
// every fighter near) and the browser (which runs it when you play alone, with you as the only fighter): plain objects
// and plain functions, no three.js, no network, no clock and no dice of its own. Its numbers and its place are
// shared/brookSpirit.json.
//
// It sleeps on the bank until a fighter (alive, armed, on foot: the caller decides) comes within `wakeR` of the grove's
// middle. Awake, it attacks and then stands open for a few seconds: only shots on the open heart count for its health,
// and one window takes at most a tenth of it. At 66 % and at 33 % its health stops and its bark shuts: lights among the
// trees must be shot out first (3, then the other 5), then it bursts open for longer.
//
// Three phases that play differently, each attack with one answer:
//   1  it walks: its club comes down along a lane (step aside), a clod or a stump is torn loose and thrown (move on, or
//      a trunk)
//   2  roots break out of the ground along a line (step aside; a trunk stops them), it slams the brook and a wave comes
//      (behind a trunk, or out of its way), it calls its lights back as a rain of glowing pools (walk out), and it goes
//      under the ground
//   3  the roots come as a fan (stand between them), it throws twice, and it charges (step aside: into a trunk it runs
//      itself dazed and open)
// Its arms can be shot at any time in a fight: enough hits and one hangs limp for a while, breaks off what it was winding
// up for and takes its attacks with it; with both limp it falls to its knees, open. That costs it no health.
//
// Left alone, or unhurt for a while, it goes back to the brook and mends; mended, or alone for long, it is as new and
// asleep. Beaten, it takes root where it falls, harmless, and is back on the bank after `beaten.back` seconds.
//
// Every tell fixes where it lands when it starts and never follows anyone. Trunks are cover against every attack but the
// rain. Times: `now` in ms, `dt` in seconds.

import { hurtBy } from './brutes.mjs';

/** The modes, in the order the wire numbers them. */
export const MODES = ['asleep', 'fight', 'mend', 'apart', 'gone'];
/** What it is doing, in the order the wire numbers them. */
export const ACTS = ['idle', 'drift', 'slam', 'throw', 'rain', 'open', 'pause', 'sink', 'under', 'rise', 'stun', 'roots', 'wave', 'charge', 'run'];
/** The node of its rest on the bank in the hover points' graph (the hover points are 0 to 6). */
export const REST = -1;

/** What it winds up for before it lands. */
export const TELLS = new Set(['slam', 'throw', 'rain', 'roots', 'wave', 'charge']);
/** Its arms: the club and the hand; parts lights.length + 1 and + 2. */
export const CLUB = 0;
export const HAND = 1;
const fin = Number.isFinite;
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** A throw of the dice: a whole number from 0 to n - 1 (a broken dice counts as 0). */
const roll = (rand, n) => clamp(Math.floor((Number(rand()) || 0) * n), 0, n - 1);

/** Where the lights hang: `lightOff` m from each anchor tree's trunk towards the grove's middle, `up` over its foot. */
export function lightsOf(data) {
  return data.lights.map((l) => {
    const [x, z, y] = l.tree;
    const dx = data.grove.x - x;
    const dz = data.grove.z - z;
    const d = Math.hypot(dx, dz) || 1;
    return { x: x + (dx / d) * data.lightOff, y: y + l.up, z: z + (dz / d) * data.lightOff };
  });
}

/** A node's spot: the rest or a hover point, `up` over its ground. */
function nodeAt(d, n) {
  if (n === REST) return { x: d.rest.x, y: d.rest.y + d.up, z: d.rest.z };
  const [x, z, y] = d.hover[n];
  return { x, y: y + d.up, z };
}

/** The nodes linked to node `n`, clear of the trunks (the data's `links` and `rest.links`). */
function neighbours(d, n) {
  if (n === REST) return [...d.rest.links];
  const out = [];
  for (const [a, b] of d.links) {
    if (a === n) out.push(b);
    else if (b === n) out.push(a);
  }
  if (d.rest.links.includes(n)) out.push(REST);
  return out;
}

/** The shortest way along the links from node `a` to node `b` (without `a`), or null when there is none. */
function route(d, a, b) {
  if (a === b) return [];
  const nodes = [REST, ...d.hover.map((_, i) => i)];
  const dist = new Map(nodes.map((n) => [n, Infinity]));
  const prev = new Map();
  const open = new Set(nodes);
  dist.set(a, 0);
  while (open.size) {
    let u = null;
    for (const n of open) if (u === null || dist.get(n) < dist.get(u)) u = n;
    if (dist.get(u) === Infinity) break;
    open.delete(u);
    if (u === b) break;
    const pu = nodeAt(d, u);
    for (const v of neighbours(d, u)) {
      if (!open.has(v)) continue;
      const pv = nodeAt(d, v);
      const alt = dist.get(u) + Math.hypot(pv.x - pu.x, pv.z - pu.z);
      if (alt < dist.get(v)) {
        dist.set(v, alt);
        prev.set(v, u);
      }
    }
  }
  if (dist.get(b) === Infinity) return null;
  const path = [];
  for (let n = b; n !== a; n = prev.get(n)) path.unshift(n);
  return path;
}

/** Whether the line from (ax, az) to (bx, bz) passes clear of every trunk ({ x, z, r }). */
export function clearLine(ax, az, bx, bz, trunks) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  for (const t of trunks) {
    const u = len2 > 0 ? clamp(((t.x - ax) * dx + (t.z - az) * dz) / len2, 0, 1) : 0;
    if (Math.hypot(t.x - ax - dx * u, t.z - az - dz * u) < t.r) return false;
  }
  return true;
}

/** Full health for `count` fighters. */
const fullFor = (d, count) => d.health.base + d.health.per * (Math.max(1, Math.min(d.health.most, count)) - 1);

/**
 * The most one window may take: about what one sharp shooter deals in it, growing more slowly with the fighters
 * counted than full health does, so it stops crowds and sharpshooters while health carries the fight's length.
 */
export const windowCap = (s) => s.d.cap.window + s.d.cap.per * (Math.max(1, Math.min(s.d.health.most, s.seen.size)) - 1);

/** The spirit as new, asleep on the bank. `data`: shared/brookSpirit.json. */
export function newSpirit(data) {
  const s = { d: data, lights: lightsOf(data).map((p) => ({ ...p, hp: 0, lit: false, used: false })), arms: [{}, {}], now: 0 };
  reset(s, 0);
  return s;
}

/** Everything back as new and asleep on the bank. */
function reset(s, now) {
  const d = s.d;
  const at = nodeAt(d, REST);
  Object.assign(s, {
    mode: 'asleep', act: 'idle', since: now, until: 0, phase: 1,
    max: fullFor(d, 1), hp: fullFor(d, 1),
    x: at.x, y: at.y, z: at.z, tx: d.grove.x, tz: d.grove.z,
    node: REST, path: [], riseTo: null,
    seen: new Set(), hurt: new Map(), near: new Set(),
    left: 0, windows: 0, volley: 0, target: null, aim: null,
    budget: 0, graceUntil: 0, shell: null, shells: 0,
    bolts: [], fronts: [], pools: [], poolTick: 0, draw: [], last: null, runs: 0, whom: null, whomUntil: 0,
    lastFighter: now, lastDamage: now, hurtAt: -Infinity, woke: 0, wx: d.grove.x, wz: d.grove.z, len: 0,
  });
  for (const a of s.arms) Object.assign(a, { hp: 0, limp: 0, times: 0 });
  for (const l of s.lights) Object.assign(l, { hp: 0, lit: false, used: false });
}

function go(s, act, now, secs = 0) {
  s.act = act;
  s.since = now;
  s.until = now + secs * 1000;
  s.len = secs;
}

const phaseOf = (s) => clamp(s.phase, 1, 3) - 1;

/** The fighters it counts: well formed and within the leash of the grove's middle. */
function fightersIn(s, fighters) {
  const g = s.d.grove;
  const out = [];
  if (!Array.isArray(fighters)) return out;
  for (const f of fighters) {
    if (!f || typeof f.name !== 'string' || !fin(f.x) || !fin(f.y) || !fin(f.z)) continue;
    if (Math.hypot(f.x - g.x, f.z - g.z) <= g.leash) out.push(f);
  }
  return out;
}

/** The trunks as circles, the bad ones left out. */
function trunksOf(trunks) {
  return Array.isArray(trunks) ? trunks.filter((t) => t && fin(t.x) && fin(t.z) && fin(t.r) && t.r > 0) : [];
}

/** Count new fighters: full health only ever goes up during a fight, and health keeps its share of it. */
function count(s, F) {
  for (const f of F) if (s.seen.size < 64) s.seen.add(f.name);
  const max = fullFor(s.d, s.seen.size);
  if (max > s.max) {
    s.hp = Math.round((s.hp / s.max) * max);
    s.max = max;
  }
}

/**
 * One step. `fighters`: who may fight it now ({ name, x, y, z }: alive, armed, on foot, not flying, past spawn
 * protection; the caller decides), the server's positions; those past the leash are left out here. `trunks`: the
 * trunks near ({ x, z, r }). `rand`: the dice. Returns what happened (SpiritEvent): the caller applies the hits.
 */
export function stepSpirit(s, fighters, now, dt, rand = Math.random, trunks = []) {
  const ev = [];
  if (!s || !fin(now)) return ev;
  dt = fin(dt) ? clamp(dt, 0, 0.5) : 0;
  s.now = now;
  const F = fightersIn(s, fighters);
  const T = trunksOf(trunks);
  s.near = new Set(F.map((f) => f.name));
  watch(s, F, now);
  const d = s.d;
  if (s.mode === 'gone') {
    if (now >= s.until) {
      reset(s, now);
      ev.push({ type: 'back' });
    }
    return ev;
  }
  if (s.mode === 'apart') {
    if (now >= s.until) {
      s.mode = 'gone';
      go(s, 'idle', now, d.beaten.back);
    }
    return ev;
  }
  if (s.mode === 'asleep') {
    const g = d.grove;
    if (!F.some((f) => Math.hypot(f.x - g.x, f.z - g.z) <= g.wakeR)) return ev;
    s.mode = 'fight';
    s.woke = now;
    s.lastFighter = now;
    s.lastDamage = now;
    s.left = d.phases.attacks[0];
    s.windows = 0;
    count(s, F);
    drawShells(s, rand);
    for (const a of s.arms) a.hp = armHp(s, a);
    go(s, 'idle', now, d.rouse);
    ev.push({ type: 'wake' });
    return ev;
  }
  // Awake: fighting or mending.
  if (F.length) s.lastFighter = now;
  count(s, F);
  land(s, F, now, T, ev);
  if (now - s.lastFighter >= d.mend.reset * 1000) {
    reset(s, now);
    ev.push({ type: 'reset' });
    return ev;
  }
  if (s.mode === 'mend') stepMend(s, F, now, dt, rand, ev);
  else stepFight(s, F, now, dt, rand, T, ev);
  return ev;
}

/** Who it looks at: whoever hurt it last, for a few seconds, else the nearest. */
function watch(s, F, now) {
  let f = now < s.whomUntil ? F.find((q) => q.name === s.whom) : null;
  if (!f) for (const q of F) if (!f || Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(f.x - s.x, f.z - s.z)) f = q;
  if (!f) return;
  s.wx = f.x;
  s.wz = f.z;
}

/** How wide a front is `u` m out: a wave grows as it runs. */
const halfAt = (f, u) => (f.grow ? Math.min(f.half, f.half * 0.4 + f.grow * u) : f.half);

/** What is on its way lands: clods and stumps, roots and waves running out, pools stinging. */
function land(s, F, now, T, ev) {
  const b = s.d.attacks.throw;
  for (const bolt of [...s.bolts]) {
    if (now < bolt.at) continue;
    s.bolts.splice(s.bolts.indexOf(bolt), 1);
    for (const f of F) {
      const dist = Math.hypot(f.x - bolt.x, f.z - bolt.z);
      const damage = Math.abs(f.y - bolt.y) <= b.high ? hurtBy(dist, b.radius, b.damage) : 0;
      if (damage > 0) ev.push({ type: 'hit', name: f.name, damage, kind: 'throw', x: bolt.x, z: bolt.z });
    }
  }
  for (const w of s.fronts) {
    // Where its edge was at the last step and where it is now: whoever it passed is hit, once.
    const u1 = Math.min(w.len, ((now - w.from) / 1000) * w.speed);
    for (const f of F) {
      if (w.hit.has(f.name) || w.set?.has(f.name)) continue;
      const dx = f.x - w.x;
      const dz = f.z - w.z;
      const u = dx * w.ux + dz * w.uz;
      if (u < 0 || u > u1 || u < w.at - 0.3 || Math.abs(dx * w.uz - dz * w.ux) > halfAt(w, u) || Math.abs(f.y - w.y) > w.high) continue;
      if (!clearLine(w.x, w.z, f.x, f.z, T)) continue; // behind a trunk
      w.hit.add(f.name);
      ev.push({ type: 'hit', name: f.name, damage: w.damage, kind: w.kind, x: w.x, z: w.z });
    }
    w.at = u1;
  }
  s.fronts = s.fronts.filter((w) => w.at < w.len);
  const p = s.d.attacks.pools;
  while (s.pools.length && s.poolTick && now >= s.poolTick) {
    const at = s.poolTick;
    const live = s.pools.filter((q) => q.until > at - 1e-6 && q.from <= at);
    for (const f of F) {
      const q = live.find((q) => Math.hypot(f.x - q.x, f.z - q.z) < p.radius && Math.abs(f.y - q.y) <= b.high);
      if (q) ev.push({ type: 'hit', name: f.name, damage: p.damage, kind: 'pool', x: q.x, z: q.z });
    }
    s.poolTick += p.every * 1000;
    s.pools = s.pools.filter((q) => q.until > s.poolTick - 1e-6);
  }
  if (!s.pools.length) s.poolTick = 0;
}

/** Walk towards spot `to`; true on arrival. */
function walk(s, to, dt) {
  const dx = to.x - s.x;
  const dz = to.z - s.z;
  const dist = Math.hypot(dx, dz);
  const step = s.d.drift * dt;
  s.tx = to.x;
  s.tz = to.z;
  if (dist <= step || dist < 1e-6) {
    s.x = to.x;
    s.y = to.y;
    s.z = to.z;
    return true;
  }
  s.x += (dx / dist) * step;
  s.z += (dz / dist) * step;
  s.y += clamp(to.y - s.y, -step, step);
  return false;
}

/** Along its path; on arrival at the last node, true. */
function drift(s, dt) {
  if (!s.path.length) return true;
  const n = s.path[0];
  if (!walk(s, nodeAt(s.d, n), dt)) return false;
  s.node = n;
  s.path.shift();
  return !s.path.length;
}

/** Face the nearest fighter (only where it looks: no tell follows anyone). */
function faceNearest(s, F) {
  let best = null;
  let bd = Infinity;
  for (const f of F) {
    const dist = Math.hypot(f.x - s.x, f.z - s.z);
    if (dist < bd) [best, bd] = [f, dist];
  }
  if (best) {
    s.tx = best.x;
    s.tz = best.z;
  }
}

function stepFight(s, F, now, dt, rand, T, ev) {
  const d = s.d;
  const sinking = s.act === 'sink' || s.act === 'under' || s.act === 'rise';
  // Alone too long, or unhurt too long outside a shell: back to the brook to mend.
  if (!sinking && s.act !== 'run' && (now - s.lastFighter >= d.mend.noFighter * 1000 || (s.shell === null && now - s.lastDamage >= d.mend.noDamage * 1000))) {
    startMend(s, F, now, rand, ev);
    return;
  }
  switch (s.act) {
    case 'idle':
      faceNearest(s, F);
      if (now >= s.until) attack(s, F, now, rand, T, ev);
      break;
    case 'drift':
      if (drift(s, dt)) go(s, 'idle', now, d.gap);
      break;
    case 'run':
      run(s, F, now, dt, ev);
      break;
    case 'charge':
      if (now >= s.until) startRun(s, now, T, ev);
      break;
    case 'slam':
    case 'throw':
    case 'rain':
    case 'roots':
    case 'wave':
      if (now >= s.until) {
        resolve(s, F, now, T, ev);
        after(s, F, now, rand, T, ev);
      }
      break;
    case 'open':
    case 'stun':
      faceNearest(s, F);
      if (now >= s.until) close(s, now, ev, true);
      break;
    case 'pause':
      faceNearest(s, F);
      if (now >= s.until) move(s, F, now, rand, ev);
      break;
    default:
      stepSink(s, F, now, rand, ev);
  }
}

/** How far a line from it towards (ux, uz) runs before a trunk stops it, at most `len`; `wide`: how wide what runs is. */
export function runTo(x, z, ux, uz, len, wide, T) {
  let best = len;
  let trunk = null;
  for (const t of T) {
    const u = (t.x - x) * ux + (t.z - z) * uz;
    const side = Math.abs((t.x - x) * uz - (t.z - z) * ux);
    const reach = t.r + wide;
    if (u <= 0 || side >= reach) continue;
    const at = u - Math.sqrt(reach * reach - side * side);
    if (at < best) [best, trunk] = [Math.max(0, at), t];
  }
  return { len: best, trunk };
}

const limp = (s, arm, now) => s.arms[arm].limp > now;

/** What it can do now, each with the fighter it would do it to. */
function choices(s, F, now, T) {
  const a = s.d.attacks;
  const at = (f) => Math.hypot(f.x - s.x, f.z - s.z);
  const of = (min, max, seen = true) => F.filter((f) => at(f) >= min && at(f) <= max && (!seen || clearLine(s.x, s.z, f.x, f.z, T)));
  const nearest = (list) => list.reduce((b, f) => (!b || at(f) < at(b) ? f : b), null);
  const out = new Map();
  const add = (kind, list) => list.length && out.set(kind, list);
  if (!limp(s, CLUB, now)) {
    const f = nearest(of(0, a.slam.range, false));
    if (f) add('slam', [f]);
  }
  if (!limp(s, HAND, now)) add('throw', of(a.throw.min, a.throw.max));
  if (s.phase >= a.roots.phase) add('roots', of(a.roots.min, a.roots.max));
  if (s.phase >= a.wave.phase && s.node === REST && !(limp(s, CLUB, now) && limp(s, HAND, now))) add('wave', of(a.wave.min, a.wave.max));
  if (s.phase >= a.charge.phase) {
    // It only needs room to run: someone behind a trunk is just who should be charged.
    add('charge', of(a.charge.min, a.charge.max, false).filter((f) => {
      const d = at(f) || 1;
      return runTo(s.x, s.z, (f.x - s.x) / d, (f.z - s.z) / d, a.charge.length, a.charge.body, T).len >= a.charge.room;
    }));
  }
  if (s.phase >= a.pools.phase && s.pools.length < a.pools.most) add('rain', F);
  return out;
}

/** The next attack: who stands close gets the club; else one of what it can do, rarely the same twice; else on it goes. */
function attack(s, F, now, rand, T, ev) {
  const d = s.d;
  if (!F.length) {
    go(s, 'idle', now, d.gap); // nobody to attack: it waits (and mends if nobody comes)
    return;
  }
  const can = choices(s, F, now, T);
  const weights = d.phases.likes[phaseOf(s)];
  let kind = null;
  if (can.has('wave') && s.last !== 'wave') kind = 'wave'; // it went to the brook for it
  else if (can.has('slam') && s.last !== 'slam') kind = 'slam';
  else {
    let all = [...can.keys()].filter((k) => (weights[k] ?? 0) > 0);
    if (all.length > 1) all = all.filter((k) => k !== s.last);
    let dice = clamp(Number(rand()) || 0, 0, 0.999999) * all.reduce((n, k) => n + weights[k], 0);
    for (const k of all) {
      kind = k;
      dice -= weights[k];
      if (dice < 0) break;
    }
  }
  if (!kind) {
    move(s, F, now, rand, ev, true); // nobody in sight: it goes elsewhere
    return;
  }
  const list = can.get(kind);
  let f = list[roll(rand, list.length)];
  // The rain comes down on the one it sees least well: the farthest (it needs no clear line).
  if (kind === 'rain') for (const q of list) if (Math.hypot(q.x - s.x, q.z - s.z) > Math.hypot(f.x - s.x, f.z - s.z)) f = q;
  s.volley = kind === 'throw' ? d.attacks.throw.volley[phaseOf(s)] - 1 : 0;
  start(s, kind, f, now, ev);
}

/** Wind up for `kind` at fighter `f`: where it lands is fixed here. */
function start(s, kind, f, now, ev) {
  const a = s.d.attacks[kind === 'rain' ? 'pools' : kind];
  const p = phaseOf(s);
  const dx = f.x - s.x;
  const dz = f.z - s.z;
  const dist = Math.hypot(dx, dz);
  const face = Math.atan2(s.tx - s.x, s.tz - s.z);
  const ux = dist > 1e-6 ? dx / dist : Math.sin(face);
  const uz = dist > 1e-6 ? dz / dist : Math.cos(face);
  const spot = kind === 'throw' || kind === 'rain';
  s.aim = { fx: s.x, fz: s.z, ux, uz, fy: s.y - s.d.up, y: f.y, x: spot ? f.x : s.x + ux * a.length, z: spot ? f.z : s.z + uz * a.length };
  s.target = f.name;
  s.last = kind;
  s.tx = s.aim.x;
  s.tz = s.aim.z;
  const tell = Array.isArray(a.tell) ? a.tell[p] : a.tell;
  go(s, kind, now, tell);
  ev.push({ type: 'tell', kind, target: f.name, x: s.aim.x, z: s.aim.z, fx: s.x, fz: s.z, ms: Math.round(tell * 1000) });
}

/** The lines the roots break out along, from (x, z) towards (ux, uz): one, or a fan of three. */
export function rootLines(data, phase, x, z, ux, uz, trunks) {
  const a = data.attacks.roots;
  const n = a.fan[clamp(phase, 1, 3) - 1];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i - (n - 1) / 2) * a.spread;
    const c = Math.cos(t);
    const q = Math.sin(t);
    const vx = ux * c + uz * q;
    const vz = uz * c - ux * q;
    out.push({ ux: vx, uz: vz, len: runTo(x, z, vx, vz, a.length, 0, trunksOf(trunks)).len });
  }
  return out;
}

/** A tell's end: the club comes down, the clod flies, the roots and the wave run out, the rain spreads. */
function resolve(s, F, now, T, ev) {
  const d = s.d;
  const a = d.attacks;
  const aim = s.aim;
  const p = phaseOf(s);
  if (!aim) return;
  if (s.act === 'slam') {
    const hits = [];
    for (const f of F) {
      const u = (f.x - aim.fx) * aim.ux + (f.z - aim.fz) * aim.uz;
      const side = Math.abs((f.x - aim.fx) * aim.uz - (f.z - aim.fz) * aim.ux);
      if (u < 0 || u > a.slam.length || side > a.slam.half || Math.abs(f.y - aim.fy) > a.slam.high) continue;
      if (!clearLine(aim.fx, aim.fz, f.x, f.z, T)) continue; // a trunk between: spared
      hits.push(f.name);
      ev.push({ type: 'hit', name: f.name, damage: a.slam.damage[p], kind: 'slam', x: aim.fx, z: aim.fz });
    }
    ev.push({ type: 'slam', from: { x: r2(aim.fx), z: r2(aim.fz) }, to: { x: r2(aim.x), z: r2(aim.z) }, hits });
  } else if (s.act === 'throw') {
    const from = { x: r2(s.x), y: r2(s.y + a.throw.from), z: r2(s.z) };
    const to = { x: r2(aim.x), y: r2(aim.y), z: r2(aim.z) };
    const ms = Math.round((Math.hypot(to.x - from.x, to.z - from.z) / a.throw.speed + a.throw.extra) * 1000);
    s.bolts.push({ x: aim.x, y: aim.y, z: aim.z, at: now + ms });
    ev.push({ type: 'throw', from, to, ms });
  } else if (s.act === 'roots' || s.act === 'wave') {
    const k = a[s.act];
    const lines = s.act === 'roots' ? rootLines(d, s.phase, aim.fx, aim.fz, aim.ux, aim.uz, T) : [{ ux: aim.ux, uz: aim.uz, len: k.length }];
    const hit = new Set(); // the fan's lines together hit someone once
    for (const l of lines) {
      s.fronts.push({ kind: s.act, x: aim.fx, z: aim.fz, y: aim.fy, ux: l.ux, uz: l.uz, len: l.len, half: k.half, grow: k.grow ?? 0, high: k.high, speed: k.speed, damage: k.damage, from: now, at: 0, hit });
    }
    ev.push({ type: s.act, from: { x: r2(aim.fx), z: r2(aim.fz) }, to: lines.map((l) => [r2(aim.fx + l.ux * l.len), r2(aim.fz + l.uz * l.len)]) });
  } else if (s.act === 'rain' && s.pools.length < a.pools.most) {
    s.pools.push({ x: aim.x, y: aim.y, z: aim.z, from: now, until: now + a.pools.last * 1000 });
    if (!s.poolTick) s.poolTick = now + a.pools.every * 1000;
    ev.push({ type: 'pool', x: r2(aim.x), z: r2(aim.z), ms: Math.round(a.pools.last * 1000) });
  }
  s.aim = null;
}

/** It runs: straight along its lane, until a trunk stops it or it has run its length. */
function startRun(s, now, T, ev) {
  const a = s.d.attacks.charge;
  const aim = s.aim;
  const r = runTo(s.x, s.z, aim.ux, aim.uz, a.length, a.body, T);
  s.aim = { ...aim, len: r.len, trunk: r.trunk, hit: new Set() };
  s.tx = s.x + aim.ux * r.len;
  s.tz = s.z + aim.uz * r.len;
  s.node = null;
  s.path = [];
  go(s, 'run', now, r.len / a.speed);
  ev.push({ type: 'run', from: { x: r2(s.x), z: r2(s.z) }, to: { x: r2(s.tx), z: r2(s.tz) }, trunk: !!r.trunk, ms: Math.round((r.len / a.speed) * 1000) });
}

function run(s, F, now, dt, ev) {
  const a = s.d.attacks.charge;
  const aim = s.aim;
  const u0 = (s.x - aim.fx) * aim.ux + (s.z - aim.fz) * aim.uz;
  const u1 = Math.min(aim.len, ((now - s.since) / 1000) * a.speed);
  s.x = aim.fx + aim.ux * u1;
  s.z = aim.fz + aim.uz * u1;
  for (const f of F) {
    if (aim.hit.has(f.name)) continue;
    const u = (f.x - aim.fx) * aim.ux + (f.z - aim.fz) * aim.uz;
    const side = Math.abs((f.x - aim.fx) * aim.uz - (f.z - aim.fz) * aim.ux);
    if (u < 0.3 || u < u0 || u > u1 + a.front || side > a.half || Math.abs(f.y - aim.fy) > a.high) continue;
    // Behind the trunk it runs into: spared.
    if (aim.trunk && u > aim.len + a.body) continue;
    aim.hit.add(f.name);
    ev.push({ type: 'hit', name: f.name, damage: a.damage, kind: 'charge', x: s.x, z: s.z });
  }
  if (u1 < aim.len) return;
  const trunk = aim.trunk;
  s.aim = null;
  s.runs++;
  if (trunk) {
    ev.push({ type: 'crash', x: r2(trunk.x), z: r2(trunk.z) });
    if (s.shell === null) {
      daze(s, now, a.stun, windowCap(s) * a.share, ev);
      return;
    }
  }
  go(s, 'pause', now, a.after);
}

/** On its knees with its heart open for `secs`, for a window's share of `budget`. */
function daze(s, now, secs, budget, ev) {
  s.aim = null;
  s.volley = 0;
  s.budget = Math.round(budget);
  go(s, 'stun', now, secs);
  ev.push({ type: 'daze', ms: Math.round(secs * 1000) });
}

/** After an attack: the next throw of two, the next attack, or the window (none while its lights burn: it keeps on). */
function after(s, F, now, rand, T, ev) {
  const d = s.d;
  if (s.act === 'throw' && s.volley > 0 && !limp(s, HAND, now)) {
    const list = choices(s, F, now, T).get('throw') ?? [];
    const f = list.find((q) => q.name === s.target) ?? (list.length ? list[roll(rand, list.length)] : null);
    if (f) {
      s.volley--;
      start(s, 'throw', f, now, ev);
      return;
    }
  }
  s.volley = 0;
  s.target = null;
  s.left--;
  if (s.left > 0) go(s, 'idle', now, d.gap);
  else if (s.shell !== null) {
    s.left = d.phases.attacks[phaseOf(s)];
    go(s, 'idle', now, d.phases.pause[phaseOf(s)]);
  } else {
    s.budget = windowCap(s);
    go(s, 'open', now, d.phases.window[phaseOf(s)]);
    ev.push({ type: 'open', ms: Math.round(d.phases.window[phaseOf(s)] * 1000) });
  }
}

/** The heart folds: its time is up (a short grace for shots on their way), or the window took its share. */
function close(s, now, ev, timeUp) {
  s.graceUntil = timeUp ? now + s.d.cap.grace * 1000 : 0;
  s.windows++;
  go(s, 'pause', now, s.d.phases.pause[phaseOf(s)]);
  ev.push({ type: 'close' });
}

/** Of the points `next`, the one nearest whom it looks at. */
const towards = (s, next) => next.reduce((b, n) => (far(s, n) < far(s, b) ? n : b));
const far = (s, n) => {
  const p = nodeAt(s.d, n);
  return Math.hypot(p.x - s.wx, p.z - s.wz);
};

/** On after a pause (or when it sees nobody): walks to a linked point or to the brook, or sinks and rises elsewhere. */
function move(s, F, now, rand, ev, blind = false) {
  const d = s.d;
  const every = d.phases.sinkEvery[phaseOf(s)];
  s.left = d.phases.attacks[phaseOf(s)];
  const next = s.node === null ? [] : neighbours(d, s.node).filter((n) => n !== REST);
  const sink = (every > 0 && !blind && s.windows % every === 0) || !next.length;
  if (sink && s.phase >= 2) {
    startSink(s, now, ev, null);
    return;
  }
  if (!next.length && s.node !== REST) {
    startSink(s, now, ev, null); // nowhere to drift (the far bank)
    return;
  }
  // From phase 2 it goes back to the brook now and then: the wave comes from there.
  const brook = s.phase >= d.attacks.wave.phase && s.node !== REST && neighbours(d, s.node).includes(REST) && (Number(rand()) || 0) < d.attacks.wave.chance;
  const to = brook || !next.length ? REST : (Number(rand()) || 0) < d.hunt[phaseOf(s)] ? towards(s, next) : next[roll(rand, next.length)];
  s.path = [to];
  s.node = null;
  go(s, 'drift', now);
}

function startSink(s, now, ev, riseTo) {
  s.riseTo = riseTo;
  s.aim = null;
  s.volley = 0;
  go(s, 'sink', now, s.d.sink.down);
  ev.push({ type: 'sink', x: r2(s.x), z: r2(s.z) });
}

/** Where it may rise: of `wanted` (all hover points but its own), those with no fighter within `sink.clear`. */
function pickRise(s, F, rand, wanted) {
  const d = s.d;
  const ok = wanted.filter((n) => {
    const p = nodeAt(d, n);
    return F.every((f) => Math.hypot(f.x - p.x, f.z - p.z) > d.sink.clear);
  });
  return ok.length ? ok[roll(rand, ok.length)] : null;
}

/** Of `wanted`, the point whose nearest fighter is farthest away (the first of equals). */
function farthest(s, F, wanted) {
  let best = null;
  let bd = -1;
  for (const n of wanted) {
    const p = nodeAt(s.d, n);
    const near = F.reduce((m, f) => Math.min(m, Math.hypot(f.x - p.x, f.z - p.z)), Infinity);
    if (near > bd) [best, bd] = [n, near];
  }
  return best;
}

function stepSink(s, F, now, rand, ev) {
  const d = s.d;
  if (now < s.until) return;
  if (s.act === 'sink') {
    go(s, 'under', now, d.sink.gone);
    return;
  }
  if (s.act === 'under') {
    let n;
    const wanted = s.mode === 'mend' ? d.hover.map((_, i) => i).filter((i) => route(d, i, REST)) : d.hover.map((_, i) => i).filter((i) => i !== s.node);
    if (s.mode === 'mend') n = pickRise(s, F, rand, [REST]) ?? pickRise(s, F, rand, wanted);
    else n = pickRise(s, F, rand, wanted);
    // Every point has a fighter close by: it stays under and looks again, but not for ever (a crowd spread over the
    // grove would hold it under and the fight would stall): after `sink.wait` s it rises where they are farthest, its
    // rise's tell as long as ever.
    const forced = n === null;
    if (forced) {
      if (now - s.since < (d.sink.gone + d.sink.wait) * 1000) {
        s.until = now + 250;
        return;
      }
      n = farthest(s, F, s.mode === 'mend' ? [REST, ...wanted] : wanted);
    }
    const p = nodeAt(d, n);
    Object.assign(s, { x: p.x, y: p.y, z: p.z, node: n, path: [] });
    faceNearest(s, F);
    go(s, 'rise', now, d.sink.rise);
    ev.push({ type: 'rise', x: r2(p.x), z: r2(p.z), ms: Math.round(d.sink.rise * 1000), ...(forced ? { forced: true } : {}) });
    return;
  }
  // Risen.
  if (s.mode === 'mend') {
    s.path = route(d, s.node, REST) ?? [];
    go(s, 'drift', now);
  } else go(s, 'idle', now, d.gap);
}

/** Back to the brook to mend: along the links, or under the ground from where there are none. */
function startMend(s, F, now, rand, ev) {
  const d = s.d;
  s.mode = 'mend';
  s.aim = null;
  s.volley = 0;
  s.target = null;
  s.budget = windowCap(s);
  s.graceUntil = 0;
  ev.push({ type: 'mend' });
  const from = s.node ?? s.path[0];
  const way = route(d, from, REST);
  if (way === null) {
    startSink(s, now, ev, REST);
    return;
  }
  s.path = s.node === null ? [from, ...way] : way;
  go(s, 'drift', now);
}

function stepMend(s, F, now, dt, rand, ev) {
  const d = s.d;
  if (s.act === 'sink' || s.act === 'under' || s.act === 'rise') {
    stepSink(s, F, now, rand, ev);
    return;
  }
  // In a shell nothing mends: back to the fight as soon as a fighter comes.
  if (s.shell !== null && F.length) {
    resume(s, now);
    return;
  }
  if (s.act === 'drift') {
    if (drift(s, dt)) go(s, 'idle', now);
    return;
  }
  if (s.node !== REST) {
    s.path = route(d, s.node, REST) ?? [];
    if (s.path.length) go(s, 'drift', now);
    else startSink(s, now, ev, REST);
    return;
  }
  faceNearest(s, F);
  if (s.shell !== null) return;
  s.hp = Math.min(s.max, s.hp + d.mend.rate * s.max * dt);
  if (s.hp >= s.max) {
    reset(s, now);
    ev.push({ type: 'reset' });
  }
}

/** Back to the fight from mending (a heart hit, a light shot, a fighter back during a shell). */
function resume(s, now) {
  s.mode = 'fight';
  s.left = s.d.phases.attacks[phaseOf(s)];
  s.lastDamage = now;
  s.hp = Math.round(s.hp);
  if (s.act === 'drift' && s.node === null) {
    s.path = s.path.slice(0, 1); // finish the stretch first, then attack
    return;
  }
  s.path = [];
  go(s, 'idle', now, s.d.gap);
}

/** Whether the heart takes hits now: open in a window or the stun after a burst, while mending, or just after a window. */
function heartOpen(s, now) {
  if (s.shell !== null) return false;
  if (s.mode === 'fight') return s.act === 'open' || s.act === 'stun' || now <= s.graceUntil;
  if (s.mode === 'mend') return s.act !== 'sink' && s.act !== 'under' && s.act !== 'rise';
  return false;
}

/** Whether its arms can be hit: in a fight, above the ground. */
const armsOut = (s) => s.mode === 'fight' && s.act !== 'sink' && s.act !== 'under' && s.act !== 'rise';

/** What an arm takes before it hangs limp: more for more fighters, and more each time. */
function armHp(s, a) {
  const k = s.d.arms;
  return Math.round((k.hp + k.per * (Math.max(1, Math.min(s.d.health.most, s.seen.size)) - 1)) * k.harder ** Math.min(a.times, 6));
}

/** Where part `part` is (0 the heart, 1 to 8 a light, 9 its club arm, 10 its hand arm: its middle) while it takes hits now, else null. */
export function spiritPart(s, part, now = s?.now) {
  if (!s || !Number.isInteger(part) || !fin(now)) return null;
  if (s.mode !== 'fight' && s.mode !== 'mend') return null;
  if (part === 0) return heartOpen(s, now) ? { x: s.x, y: s.y, z: s.z } : null;
  if (part > s.lights.length) {
    const a = s.arms[part - s.lights.length - 1];
    return a && armsOut(s) && a.limp <= now ? { x: s.x, y: s.y, z: s.z } : null;
  }
  const l = s.lights[part - 1];
  return l && l.lit ? { x: l.x, y: l.y, z: l.z } : null;
}

/** Health stops at the next mark until that shell is done. */
function nextMark(s) {
  const marks = s.d.phases.marks;
  return s.shells < marks.length ? Math.round(marks[s.shells] * s.max) : null;
}

/**
 * Which anchors each shell lights, drawn when it wakes (the dice are stepSpirit's): the first shell's at random, the
 * next one's from those still unused. A light shot out never lights again.
 */
function drawShells(s, rand) {
  const free = s.lights.map((_, i) => i);
  s.draw = s.d.shell.lights.map((n) => {
    const lit = [];
    while (lit.length < n && free.length) lit.push(free.splice(roll(rand, free.length), 1)[0]);
    return lit.sort((a, b) => a - b);
  });
}

function startShell(s, now, ev) {
  const d = s.d;
  s.shell = s.shells;
  const lit = (s.draw[s.shells] ?? []).filter((i) => !s.lights[i].used);
  s.shells++;
  // Each light as tough as the fighters counted make it: a group cannot clear the shell in a breath.
  const k = s.shell;
  const hp = d.shell.lightHp[k] + d.shell.lightPer[k] * (Math.max(1, Math.min(d.health.most, s.seen.size)) - 1);
  for (const i of lit) Object.assign(s.lights[i], { lit: true, used: true, hp });
  s.budget = 0;
  s.graceUntil = 0;
  ev.push({ type: 'shell', lights: lit });
  for (const i of lit) ev.push({ type: 'light', i });
  if (s.mode === 'mend') resume(s, now);
  else if (s.act === 'open' || s.act === 'stun' || s.act === 'pause') {
    s.left = d.phases.attacks[phaseOf(s)];
    go(s, 'idle', now, d.gap);
  }
  if (!lit.length) burst(s, now, ev);
}

function burst(s, now, ev) {
  const d = s.d;
  s.shell = null;
  s.phase = Math.min(3, s.phase + 1);
  s.windows = 0;
  s.aim = null;
  s.volley = 0;
  s.budget = Math.round(d.cap.stun * windowCap(s));
  if (s.mode === 'mend') s.mode = 'fight';
  s.path = []; // burst between two points: no node, so it sinks next (never drifts off a link)
  go(s, 'stun', now, d.shell.stun);
  ev.push({ type: 'burst', ms: Math.round(d.shell.stun * 1000) });
  ev.push({ type: 'phase', phase: s.phase });
}

function nearestNode(d, x, z) {
  let best = 0;
  for (let i = 1; i < d.hover.length; i++) if (Math.hypot(d.hover[i][0] - x, d.hover[i][1] - z) < Math.hypot(d.hover[best][0] - x, d.hover[best][1] - z)) best = i;
  return best;
}

function beaten(s, now, ev) {
  const d = s.d;
  const ranked = [...s.hurt.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  const n = nearestNode(d, s.x, s.z);
  const [, , y] = d.hover[n];
  // At its foot, on the side of the grove's middle.
  const dx = d.grove.x - s.x;
  const dz = d.grove.z - s.z;
  const far = Math.hypot(dx, dz);
  const x = s.x + (far > 0.5 ? dx / far : 0) * d.beaten.foot;
  const z = s.z + (far > 0.5 ? dz / far : 1) * d.beaten.foot;
  s.mode = 'apart';
  s.hp = 0;
  s.bolts = [];
  s.pools = [];
  s.poolTick = 0;
  s.fronts = [];
  s.aim = null;
  s.shell = null;
  for (const l of s.lights) l.lit = false;
  go(s, 'idle', now, d.beaten.apart);
  ev.push({ type: 'beaten', names: ranked.slice(0, d.beaten.names), by: ranked, drop: { x: r2(x), y, z: r2(z) } });
}

/** An arm took enough: it hangs limp, and what it was winding up for is off. */
function fell(s, i, now, ev) {
  const d = s.d;
  const a = s.arms[i];
  a.times++;
  a.limp = now + d.arms.limp * 1000;
  a.hp = armHp(s, a);
  ev.push({ type: 'limp', arm: i });
  const both = s.arms.every((q) => q.limp > now);
  const uses = i === CLUB ? s.act === 'slam' : s.act === 'throw';
  if (both && s.shell === null && s.act !== 'open' && s.act !== 'stun' && s.act !== 'run') {
    // Nothing left to stand on: to its knees, open. Its arms are stiff again when it gets up.
    daze(s, now, d.arms.fall, windowCap(s) * d.arms.share, ev);
    for (const q of s.arms) q.limp = Math.min(q.limp, now + d.arms.fall * 1000);
  } else if (uses || (both && s.act === 'wave')) {
    s.aim = null;
    s.volley = 0;
    ev.push({ type: 'broken', kind: s.act });
    go(s, 'pause', now, d.arms.pause);
  }
}

const none = (why) => ({ dealt: 0, why, events: [] });

/**
 * Fighter `who` hit part `part` (0 the heart, 1 to 8 a light, 9 and 10 its arms) for `damage` (the server's: hits times the gun's body
 * damage). Counts only for a fighter of the last step, on an open heart or a lit light, within the window's share;
 * bad input counts nothing and never throws. Returns what counted, why not, and what followed.
 */
export function hurtSpirit(s, who, part, damage, now) {
  if (!s || !s.d || typeof who !== 'string' || !Number.isInteger(part) || part < 0 || part > s.lights.length + s.arms.length) return none('bad');
  if (typeof damage !== 'number' || !fin(damage) || damage <= 0 || typeof now !== 'number' || !fin(now)) return none('bad');
  if (s.mode !== 'fight' && s.mode !== 'mend') return none('mode');
  if (!s.near.has(who)) return none('who');
  const d = s.d;
  damage = Math.min(Math.round(damage), d.heart.most);
  if (damage <= 0) return none('bad');
  const ev = [];
  let dealt = 0;
  if (part === 0) {
    if (!heartOpen(s, now)) return none('shut');
    const take = Math.min(damage, s.budget, Math.ceil(s.hp));
    if (take <= 0) return none('cap');
    const mark = nextMark(s);
    const hp = s.hp - take;
    if (mark !== null && hp <= mark) {
      dealt = Math.max(0, s.hp - mark);
      s.hp = mark;
      s.budget -= dealt;
      startShell(s, now, ev);
    } else {
      dealt = take;
      s.hp = hp;
      s.budget -= dealt;
    }
    s.hurtAt = now;
  } else if (part > s.lights.length) {
    const i = part - s.lights.length - 1;
    const a = s.arms[i];
    if (!armsOut(s)) return none('shut');
    if (a.limp > now) return none('limp');
    dealt = Math.min(damage, a.hp);
    a.hp -= dealt;
    if (a.hp <= 0) fell(s, i, now, ev);
  } else {
    const l = s.lights[part - 1];
    if (!l.lit) return none('out');
    dealt = Math.min(damage, l.hp);
    l.hp -= dealt;
    if (l.hp <= 0) {
      l.lit = false;
      ev.push({ type: 'out', i: part - 1 });
      if (!s.lights.some((q) => q.lit)) burst(s, now, ev);
    }
  }
  if (dealt <= 0 && !ev.length) return none('cap');
  s.now = Math.max(s.now, now);
  s.lastDamage = now;
  s.whom = who;
  s.whomUntil = now + d.look.whom * 1000;
  if (dealt > 0) s.hurt.set(who, (s.hurt.get(who) ?? 0) + dealt);
  if (s.mode === 'mend') resume(s, now);
  if (s.hp <= 0) beaten(s, now, ev);
  else if (part === 0 && s.budget <= 0 && s.shell === null && (s.act === 'open' || s.act === 'stun')) {
    ev.push({ type: 'cap' });
    close(s, now, ev, false);
  }
  return { dealt, events: ev };
}

/**
 * A blast (a grenade, a rocket: the server's own) of `radius` m and `damage` at its middle, set off by `who`: the open
 * heart and each lit light within reach take their share by distance, as from hurtSpirit (the same limits). The radius
 * counts up to `heart.blast` m. Returns the total counted, each part's share ([part, dealt]) and what followed.
 */
export function blastSpirit(s, x, y, z, radius, damage, who, now) {
  const out = { dealt: 0, parts: [], events: [] };
  if (!s || !s.d || typeof who !== 'string' || ![x, y, z, radius, damage, now].every((v) => typeof v === 'number' && fin(v))) return { ...out, why: 'bad' };
  if (radius <= 0 || damage <= 0) return { ...out, why: 'bad' };
  radius = Math.min(radius, s.d.heart.blast);
  for (let part = 0; part <= s.lights.length; part++) {
    const p = spiritPart(s, part, now);
    if (!p) continue;
    const share = hurtBy(Math.hypot(p.x - x, p.y - y, p.z - z), radius, damage);
    if (share <= 0) continue;
    const r = hurtSpirit(s, who, part, share, now);
    if (r.dealt <= 0 && !r.events.length) continue;
    out.dealt += r.dealt;
    out.parts.push([part, r.dealt]);
    out.events.push(...r.events);
  }
  return out;
}

/** The lit lights as a bit mask (bit i: light i, part i + 1). */
const maskOf = (s) => s.lights.reduce((m, l, i) => (l.lit ? m | (1 << i) : m), 0);

/**
 * The `sp` message's fields: `s` [mode, phase, health 0 to 1000, x, y, z, act, ms left of the act, tx, tz, lit lights'
 * mask, limp arms (1 the club, 2 the hand), the act's whole length in ms, where it looks x, z] and the pools `p` [x, z, ms
 * left] when there are any. `now`: the time it describes (the last step's).
 */
export function spiritWire(s, now = s.now) {
  const ms = Math.round(clamp(s.until - now, 0, 999999)) || 0;
  const w = { s: [MODES.indexOf(s.mode), s.phase, Math.round(clamp(s.hp / s.max, 0, 1) * 1000), r2(s.x), r2(s.y), r2(s.z), ACTS.indexOf(s.act), ms, r2(s.tx), r2(s.tz), maskOf(s), limpOf(s, now), Math.round(clamp(s.len, 0, 999) * 1000), r1(s.wx), r1(s.wz)] };
  if (s.pools.length) w.p = s.pools.map((p) => [r2(p.x), r2(p.z), Math.round(clamp(p.until - now, 0, 999999))]);
  return w;
}

/** Its limp arms as bits. */
const limpOf = (s, now) => (limp(s, CLUB, now) ? 1 : 0) | (limp(s, HAND, now) ? 2 : 0);

const POOLS_READ = 8;

/**
 * An `sp` message (or `welcome.spirit`) as a view for the look, checked field by field: null when anything is off.
 * `now`: when it arrived (the page's clock), so the look can count on from it.
 */
export function readSpirit(m, now = 0) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.s) || m.s.length !== 15) return null;
  if (!m.s.every((v) => typeof v === 'number' && fin(v)) || !fin(now)) return null;
  const [mode, phase, hp, x, y, z, act, ms, tx, tz, mask, arms, len, wx, wz] = m.s;
  if (!Number.isInteger(mode) || mode < 0 || mode >= MODES.length) return null;
  if (!Number.isInteger(phase) || phase < 1 || phase > 3) return null;
  if (!Number.isInteger(act) || act < 0 || act >= ACTS.length) return null;
  if (!Number.isInteger(mask) || mask < 0 || mask > 255) return null;
  if (!Number.isInteger(arms) || arms < 0 || arms > 3) return null;
  if (hp < 0 || hp > 1000 || ms < 0 || ms > 999999 || len < 0 || len > 999999) return null;
  if (![x, y, z, tx, tz, wx, wz].every((v) => Math.abs(v) < 1e5)) return null;
  const pools = [];
  if (m.p !== undefined) {
    if (!Array.isArray(m.p) || m.p.length > POOLS_READ) return null;
    for (const p of m.p) {
      if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => typeof v === 'number' && fin(v) && Math.abs(v) < 1e6) || p[2] < 0) return null;
      pools.push({ x: p[0], z: p[1], ms: p[2] });
    }
  }
  return { mode: MODES[mode], phase, hp: hp / 1000, x, y, z, act: ACTS[act], ms, at: now, tx, tz, lights: mask, limp: arms, len: len / 1000, wx, wz, pools, hurtAt: -Infinity };
}

/** The live state as the same view (the page alone, the server's checks), at `now`. */
export function spiritView(s, now = s.now) {
  return {
    mode: s.mode, phase: s.phase, hp: clamp(s.hp / s.max, 0, 1), x: s.x, y: s.y, z: s.z, act: s.act,
    ms: clamp(s.until - now, 0, 999999), at: now, tx: s.tx, tz: s.tz, lights: maskOf(s), limp: limpOf(s, now), len: s.len, wx: s.wx, wz: s.wz,
    pools: s.pools.map((p) => ({ x: p.x, z: p.z, ms: Math.max(0, p.until - now) })), hurtAt: s.hurtAt,
  };
}

/** Seconds the act of view `v` lasts in all (0: as long as it takes, a walk). */
export function actLength(data, v) {
  if (v.mode === 'apart') return data.beaten.apart;
  if (v.mode === 'gone') return data.beaten.back;
  return v.len ?? 0;
}

/**
 * What the look (world/brookSpirit.ts) needs at `now` from view `v` (readSpirit, spiritView): where it stands and
 * faces, how open its heart is (0 to 1), its shell (1 shut), its anger, how far under the ground it is (0 up, 1 gone) and the pulse of the last heart hit.
 */
export function spiritLook(v, now, data) {
  const L = data.look;
  const left = Math.max(0, (v.ms - (now - v.at)) / 1000);
  const t = Math.max(0, actLength(data, v) - left);
  const shell = v.lights !== 0;
  const under = v.act === 'sink' || v.act === 'under' || v.act === 'rise';
  let open = 0;
  let shield = 0;
  let anger = 0;
  let fade = 0;
  if (v.mode === 'fight' || v.mode === 'mend') {
    anger = L.anger[clamp(v.phase, 1, 3) - 1] + (TELLS.has(v.act) || v.act === 'run' ? L.tell : 0);
    if (v.act === 'open' || v.act === 'stun') open = clamp(t / L.open, 0, 1);
    else if (v.act === 'pause' && !shell) open = clamp(1 - t / L.open, 0, 1);
    if (v.mode === 'mend' && !shell && !under) open = data.mend.open;
    if (shell) shield = 1;
    else if (v.act === 'stun') shield = clamp(1 - t / data.shell.fade, 0, 1);
    if (v.act === 'sink') fade = clamp(t / data.sink.down, 0, 1);
    else if (v.act === 'under') fade = 1;
    else if (v.act === 'rise') fade = clamp(1 - t / data.sink.rise, 0, 1);
  }
  const facing = Math.hypot(v.tx - v.x, v.tz - v.z) > 0.01 ? Math.atan2(v.tx - v.x, v.tz - v.z) : 0;
  const hurt = fin(v.hurtAt) ? clamp(1 - (now - v.hurtAt) / (L.hurt * 1000), 0, 1) : 0;
  return { x: v.x, y: v.y, z: v.z, facing, open, shield, anger, fade, hurt };
}
