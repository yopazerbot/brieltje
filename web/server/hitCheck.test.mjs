import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Game, SIGHT_PRISMS } from './game.mjs';
import { packFor } from './insides.mjs';
import { metrics } from './metrics.mjs';
import { BURST_MS, fireClock, makeSight, opaque, RATE, SAME_SHOT_MS } from './hitCheck.mjs';
import { walkInPrisms } from './sightWorld.mjs';
import { makeKeet } from '../shared/keet.mjs';
import { homeAt } from '../shared/homes.mjs';
import { noShoot } from '../shared/zones.mjs';
import { makeTerrain } from '../shared/terrain.mjs';

// A page's claimed hit (server/hitCheck.mjs): believed when it could be true, refused when it could not. Fair shots from
// realistic places and lags, the target walking and the shooter flicking, are never refused; a hit through a wall,
// behind the shooter, past the gun's reach or faster than the gun is (hit forgery, rate abuse).

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const WEAPONS = json('../shared/weapons.json');
const TERRAIN = makeTerrain(json('../shared/terrain.json'));
// The walls as a page has them (server/sightWorld.mjs: the café and the walk-in homes opened), not the blocks it walks on.
const PRISMS = SIGHT_PRISMS;

/** A seeded random number in [0, 1) (mulberry32), so a failure shows the same way again. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const box = (x0, z0, x1, z1, y0, y1, m = 'brick', extra = {}) => ({ m, y0, y1, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]], ...extra });

/**
 * The page's own question, asked the slow way: points along the line every 2 cm, each inside a wall's outline and
 * between its heights (a draped wall on the relief right there). The same walls (opaque) and the same ends left out.
 */
function slowSight(prisms, height) {
  const walls = prisms.filter(opaque).map((p) => {
    const xs = p.p[0].map((v) => v[0]);
    const zs = p.p[0].map((v) => v[1]);
    return { p, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  });
  const inside = (x, z, ring) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i], [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  return (a, b, end = 0.35) => {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len <= 2 * end) return true;
    const near = walls.filter((w) => w.maxX >= Math.min(a[0], b[0]) && w.minX <= Math.max(a[0], b[0]) && w.maxZ >= Math.min(a[2], b[2]) && w.minZ <= Math.max(a[2], b[2]));
    for (let s = end; s <= len - end; s += 0.02) {
      const t = s / len;
      const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
      for (const w of near) {
        if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
        const lift = w.p.d ? height(x, z) : 0;
        if (y <= w.p.y0 + lift || y >= w.p.y1 + lift) continue;
        if (w.p.p.reduce((hit, ring) => (inside(x, z, ring) ? !hit : hit), false)) return false;
      }
    }
    return true;
  };
}

test('the walls: a line through a wall is blocked; over it, beside it, through glass, frames, cover or a low wall it is not', () => {
  const flat = () => 0;
  const s = makeSight([box(4.9, -5, 5.1, 5, 0, 2.5)], flat);
  assert.equal(s.clear(0, 1.6, 0, 10, 1.2, 0), false, 'through it');
  assert.equal(s.clear(10, 1.6, 0, 0, 1.2, 0), false, 'the other way');
  assert.equal(s.clear(0, 1.6, 0, 10, 1.2, 8), false, 'at a slant');
  assert.equal(s.clear(0, 3, 0, 10, 3, 0), true, 'over it');
  assert.equal(s.clear(0, 1.6, 6, 10, 1.2, 6), true, 'beside it');
  assert.equal(s.clear(0, 1.6, 0, 4.7, 1.2, 0), true, 'short of it');
  for (const m of ['glass', 'alu', 'alu_out', 'alu_in', 'old_frame', 'hedge', 'nb_hedge', 'fence', 'pole', 'claustra', 'nb_roof']) {
    assert.equal(makeSight([box(4.9, -5, 5.1, 5, 0, 2.5, m)], flat).clear(0, 1.6, 0, 10, 1.2, 0), true, m);
  }
  assert.equal(makeSight([box(4.9, -5, 5.1, 5, 0, 2.5, 'brick', { glass: 4 })], flat).clear(0, 1.6, 0, 10, 1.2, 0), true, 'a pane');
  assert.equal(makeSight([box(4.9, -5, 5.1, 5, 0, 0.7)], flat).clear(0, 1.6, 0, 10, 0.5, 0), true, 'a low wall');
  // A draped wall stands on the relief.
  const hill = () => 10;
  const draped = makeSight([box(4.9, -5, 5.1, 5, 0, 2.5, 'brick', { d: 1 })], hill);
  assert.equal(draped.clear(0, 11.6, 0, 10, 11.2, 0), false, 'on the hill');
  assert.equal(draped.clear(0, 1.6, 0, 10, 1.2, 0), true, 'under it');
  // The ends: an eye by the wall's near face, a target leaning on its far face.
  const thin = makeSight([box(9.75, -5, 9.8, 5, 0, 2.5), box(0.1, -5, 0.2, 5, 0, 2.5)], flat);
  assert.equal(thin.clear(0, 1.6, 0, 10, 1.2, 0), true, 'within the ends');
  // Many squares, a wall far out, every heading.
  const far = makeSight([box(300, -1, 301, 1, 0, 3), box(-301, -1, -300, 1, 0, 3), box(-1, 300, 1, 301, 0, 3), box(-1, -301, 1, -300, 0, 3)], flat);
  for (const [bx, bz] of [[400, 0], [-400, 0], [0, 400], [0, -400]]) {
    assert.equal(far.clear(0, 1.6, 0, bx, 1.6, bz), false, `to ${bx}, ${bz}`);
    assert.equal(far.clear(0, 1.6, 0, bx / 2, 1.6, bz / 2), true, `half way to ${bx}, ${bz}`);
  }
  assert.equal(far.clear(0, 1.6, 0, 400, 1.6, 30), true, 'past its end');
  // A world of one square, seen from far outside it.
  assert.equal(makeSight([box(0, 0, 2, 2, 0, 3)], flat).clear(-90, 1.6, -80, 92, 1.6, 82), false, 'a small world from afar');
});

test('the walls: the quick grid answers as the slow way does, on the game\'s own blocks', () => {
  const height = (x, z) => TERRAIN.height(x, z);
  const quick = makeSight(PRISMS, height);
  const slow = slowSight(PRISMS, height);
  const rnd = random(7);
  let blocked = 0, differ = 0;
  for (let i = 0; i < 400; i++) {
    const ax = -60 + rnd() * 180, az = -60 + rnd() * 200;
    const ang = rnd() * Math.PI * 2, d = 3 + rnd() * 80;
    const bx = ax + Math.cos(ang) * d, bz = az + Math.sin(ang) * d;
    const ay = height(ax, az) + 0.3 + rnd() * 2, by = height(bx, bz) + 0.3 + rnd() * 2;
    const q = quick.clear(ax, ay, az, bx, by, bz);
    // A draped wall's height is taken at its middle by the grid, at the point by the slow way: a few centimetres apart.
    if (q !== slow([ax, ay, az], [bx, by, bz])) differ++;
    if (!q) blocked++;
  }
  assert.ok(blocked > 80, `${blocked} of 400 lines blocked: the test crosses walls`);
  assert.ok(differ <= 4, `${differ} of 400 differ`);
});

test('the clock: the gun\'s pace and a short burst; fair fire with network jitter all counts; faster fire does not; one shotgun shot on two targets', () => {
  const rifle = WEAPONS.rifle;
  const pace = rifle.delay * 1000 * RATE;
  const burst = 1 + Math.floor(BURST_MS / pace);
  let p = {};
  let n = 0;
  for (let i = 0; i < 50; i++) if (fireClock(p, 'nextHit', rifle, 'rifle', 1, 1000)) n++;
  assert.equal(n, burst, 'fifty at once: the burst');
  assert.equal(fireClock(p, 'nextHit', rifle, 'rifle', 1, 1000, false), false, 'and nothing more');
  assert.equal(p.nextHit, 1000 + burst * pace, 'a refusal changes nothing');
  // Every gun at its own pace for a minute, each message held up 0 to 200 ms on the way (in order, as TCP keeps them).
  const rnd = random(3);
  for (const w of ['pistol', 'rifle', 'shotgun', 'sniper', 'laser']) {
    const spec = WEAPONS[w];
    p = {};
    let arrive = 0, counted = 0, shots = 0;
    for (let t = 0; t < 60_000; t += spec.delay * 1000, shots++) {
      arrive = Math.max(arrive, t + rnd() * 200);
      if (fireClock(p, 'nextHit', spec, w, spec.pellets, arrive)) counted++;
    }
    assert.equal(counted, shots, `${w}: all ${shots} fair shots`);
  }
  // Twice the gun's pace for 10 s: no more than the gun's own pace (and a tenth) and the burst.
  for (const w of ['pistol', 'rifle', 'sniper']) {
    const spec = WEAPONS[w];
    p = {};
    let counted = 0;
    for (let t = 0; t < 10_000; t += spec.delay * 500) if (fireClock(p, 'nextHit', spec, w, 1, t)) counted++;
    assert.ok(counted <= Math.floor(10_000 / (spec.delay * 1000 * RATE)) + 1 + burst, `${w}: ${counted} of twice its pace`);
  }
  // The shotgun: one shot's pellets on two players count as one shot; a third claim past its eight pellets does not.
  const shotgun = WEAPONS.shotgun;
  p = {};
  assert.ok(fireClock(p, 'nextHit', shotgun, 'shotgun', 5, 5000));
  assert.ok(fireClock(p, 'nextHit', shotgun, 'shotgun', 3, 5000 + SAME_SHOT_MS / 2), 'the rest of its pellets on another');
  assert.ok(!fireClock(p, 'nextHit', shotgun, 'shotgun', 1, 5000 + SAME_SHOT_MS / 2), 'a ninth pellet');
  assert.ok(!fireClock(p, 'nextHit', shotgun, 'shotgun', 1, 5000 + 400), 'the next shot before its pace');
  assert.ok(fireClock(p, 'nextHit', shotgun, 'shotgun', 8, 5000 + shotgun.delay * 1000), 'the next shot at its pace');
});

// ------------------------------------------------------------------------------------------------- whole games

function world() {
  let clock = 1_950_000_000_000;
  Date.now = () => clock;
  const game = new Game({ session: () => null, store: { addStats: async () => {}, setMeta: async () => {} }, log: () => {} }, []);
  for (const t of game.timers) clearInterval(t);
  game.broadcast = () => {};
  game.send = () => {};
  game.stampState = () => {};
  game.rules.parachute = false;
  let n = 0;
  const player = (prefix, at, w) => {
    const name = `${prefix}${++n}`;
    const p = {
      ws: { name, readyState: 1, OPEN: 1, send: () => {} }, key: `k-${name}`, role: 'player', alive: true, protectedUntil: 0, drop: null, warp: 0, stamp: 0,
      state: { x: at.x, y: at.y, z: at.z, yaw: 0, pitch: 0, armed: true, flying: false, w, c: false },
      weapons: new Set(['pistol', 'rifle', 'shotgun', 'sniper', 'laser']), nades: [0, 0], thrown: [], window: clock, msgs: 0, states: 0, others: 0,
      budget: 0.5, vbudget: 0.5, movedAt: clock, hp: 100, score: { kills: 0, deaths: 0, points: 0 }, proto: 2, rtt: null, rttAvg: null,
    };
    game.players.set(name, p);
    return p;
  };
  const send = (p, m) => {
    p.window = clock;
    p.msgs = p.states = p.others = 0;
    game.handle(p.ws.name, p, JSON.stringify(m));
  };
  return { game, player, send, set: (t) => (clock = t), now: () => clock };
}

const count = () => ({ ...metrics.hits.player });
const delta = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, b[k] - a[k]]));
const EYE = 1.6, HEAD = 1.66, CHEST = 1.25;
/** The look (yaw, pitch) from an eye at e to the point q. */
const lookAt = (e, q) => [Math.atan2(-(q[0] - e[0]), -(q[2] - e[2])), Math.atan2(q[1] - e[1], Math.hypot(q[0] - e[0], q[2] - e[2]))];

/** A spot to stand on near the house and its street (no home, not the school grounds), or null. */
function spot(game, x, z) {
  const s = game.standAt(x, z);
  if (!s.ok || homeAt(x, z, s.y) || homeAt(x, z, s.y + 1) || noShoot(x, z)) return null;
  return { x, y: s.y, z };
}

/**
 * Play one exchange: `target` walks along `path(τ)` sending a state every 50 ms (its own way to the server takes `down`
 * ms); `shooter` stands, sends its look every 50 ms (aimed by `aim(τ)`), its round trip `rtt`; the shot leaves its page
 * at `shot` and reaches the server rtt / 2 later, with `body` and `head`. `ms`: how long it all runs.
 */
function play(w, sh, tg, { path, aim, rtt, down, shot, gun, body, head, ms = 2600, extra = [] }) {
  const ev = [];
  const t0 = w.now();
  for (let t = 0; t <= ms; t += 50) {
    const q = path(t);
    ev.push([t + down, () => w.send(tg, { t: 'state', x: q.x, y: q.y, z: q.z, yaw: 0, pitch: 0, armed: true, w: 'pistol' })]);
    const [yaw, pitch] = aim(t + 7);
    ev.push([t + 7 + rtt / 2, () => w.send(sh, { t: 'state', x: sh.state.x, y: sh.state.y, z: sh.state.z, yaw, pitch, armed: true, w: gun })]);
    ev.push([t + 25, () => w.game.tick()]);
  }
  ev.push([shot + rtt / 2, () => w.send(sh, { t: 'hit', target: tg.ws.name, w: gun, body, head })]);
  ev.push(...extra);
  ev.sort((a, b) => a[0] - b[0]);
  for (const [t, f] of ev) {
    w.set(t0 + t);
    f();
  }
  w.set(t0 + ms + 1000);
  w.game.players.delete(sh.ws.name);
  w.game.players.delete(tg.ws.name);
}

test('fair shots from realistic places and lags are never refused: walking targets, flicks, every gun', () => {
  const w = world();
  const slow = slowSight(PRISMS, (x, z) => TERRAIN.height(x, z));
  const rnd = random(11);
  const before = count();
  let played = 0, flicks = 0, heads = 0, tries = 0;
  while (played < 220 && tries++ < 20000) {
    const gun = ['pistol', 'rifle', 'shotgun', 'sniper', 'laser'][Math.floor(rnd() * 5)];
    const S = spot(w.game, -50 + rnd() * 150, -50 + rnd() * 180);
    if (!S) continue;
    const far = gun === 'shotgun' ? 30 : gun === 'sniper' ? 110 : 80;
    const ang = rnd() * Math.PI * 2, d = 3 + rnd() * far;
    const T0 = spot(w.game, S.x + Math.cos(ang) * d, S.z + Math.sin(ang) * d);
    if (!T0) continue;
    // The target walks (or stands) on open ground, round no wall.
    const speed = rnd() < 0.2 ? 0 : rnd() * 4.4, dir = rnd() * Math.PI * 2;
    const at = (t) => {
      const x = T0.x + Math.cos(dir) * speed * (t / 1000), z = T0.z + Math.sin(dir) * speed * (t / 1000);
      return { x, z, y: w.game.standAt(x, z).y };
    };
    let open = true;
    for (let t = 100; t <= 2600 && open; t += 100) {
      const a = at(t - 100), b = at(t);
      if (!spot(w.game, b.x, b.z) || !slow([a.x, a.y + 1, a.z], [b.x, b.y + 1, b.z], 0)) open = false;
    }
    if (!open) continue;
    const rtt = 20 + rnd() * 280, down = 10 + rnd() * 70, drawn = 100 + rnd() * 70 + rnd() * 50; // the page's track delay and a tick's wait
    const shown = (t) => at(Math.max(0, t - rtt / 2 - drawn - down)); // where the shooter's page draws the target
    const shot = 900 + rnd() * 1000;
    const part = rnd() < 0.3 ? HEAD : CHEST;
    const eye = [S.x, S.y + EYE, S.z];
    const q = shown(shot);
    if (!slow(eye, [q.x, q.y + part, q.z])) continue; // the page's own ray would not reach them
    const flick = rnd() < 0.3 ? (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 2) : 0; // looking elsewhere until 40 ms before the shot
    const aim = (t) => {
      const r = shown(t);
      const [yaw, pitch] = lookAt(eye, [r.x, r.y + part, r.z]);
      return t < shot - 40 ? [yaw + flick, pitch] : [yaw + (rnd() - 0.5) * 0.02, pitch + (rnd() - 0.5) * 0.01];
    };
    const sh = w.player('s', S, gun);
    const tg = w.player('t', at(0), 'pistol');
    sh.rttAvg = rtt;
    const pellets = gun === 'shotgun' ? 1 + Math.floor(rnd() * 8) : 1;
    play(w, sh, tg, { path: at, aim, rtt, down, shot, gun, body: part === HEAD ? 0 : pellets, head: part === HEAD ? pellets : 0 });
    played++;
    if (flick) flicks++;
    if (part === HEAD) heads++;
  }
  const d = delta(before, count());
  const judged = Object.values(d).reduce((a, b) => a + b, 0);
  assert.ok(played >= 200 && flicks > 40 && heads > 40, `${played} played, ${flicks} flicks, ${heads} to the head`);
  assert.ok(judged >= played * 0.9, `${judged} of ${played} judged (${JSON.stringify(d)})`);
  assert.equal(d.rate + d.range + d.aim + d.wall, 0, `none refused: ${JSON.stringify(d)}`);
  assert.ok(d.body <= heads * 0.05, `a fair headshot is a headshot: ${JSON.stringify(d)}`);
});

test('forged hits are refused: through a wall, behind the shooter, past the gun\'s reach, faster than the gun; a blind headshot counts on the body', () => {
  const w = world();
  const slow = slowSight(PRISMS, (x, z) => TERRAIN.height(x, z));
  const rnd = random(5);
  const still = (q) => () => q;
  // Through a wall: both standing still, every point of the target behind a wall (well inside the line), their
  // shoulders too: one past a corner is a fair shot (hitCheck.mjs SIDE).
  let before = count();
  let walls = 0;
  for (let tries = 0; walls < 60 && tries < 20000; tries++) {
    const S = spot(w.game, -50 + rnd() * 150, -50 + rnd() * 180);
    if (!S) continue;
    const ang = rnd() * Math.PI * 2, d = 4 + rnd() * 60;
    const T = spot(w.game, S.x + Math.cos(ang) * d, S.z + Math.sin(ang) * d);
    if (!T) continue;
    const eye = [S.x, S.y + EYE, S.z];
    if ([0.5, CHEST, HEAD].some((h) => slow(eye, [T.x, T.y + h, T.z], 1))) continue;
    if ([-0.25, 0.25].some((s) => slow(eye, [T.x - Math.sin(ang) * s, T.y + CHEST, T.z + Math.cos(ang) * s], 1))) continue;
    const sh = w.player('s', S, 'rifle');
    const tg = w.player('t', T, 'pistol');
    sh.rttAvg = 80;
    const look = lookAt(eye, [T.x, T.y + CHEST, T.z]);
    play(w, sh, tg, { path: still(T), aim: () => look, rtt: 80, down: 30, shot: 1200, gun: 'rifle', body: 1, head: 0 });
    walls++;
  }
  let d = delta(before, count());
  assert.equal(walls, 60);
  assert.equal(d.wall, walls, `every one through a wall refused: ${JSON.stringify(d)}`);
  // Behind the shooter, beside them, at their feet: in sight, the look elsewhere.
  before = count();
  let away = 0;
  for (let tries = 0; away < 40 && tries < 20000; tries++) {
    const S = spot(w.game, -50 + rnd() * 150, -50 + rnd() * 180);
    if (!S) continue;
    const ang = rnd() * Math.PI * 2, dist = 5 + rnd() * 40;
    const T = spot(w.game, S.x + Math.cos(ang) * dist, S.z + Math.sin(ang) * dist);
    if (!T) continue;
    const eye = [S.x, S.y + EYE, S.z];
    if (!slow(eye, [T.x, T.y + CHEST, T.z])) continue;
    const sh = w.player('s', S, 'pistol');
    const tg = w.player('t', T, 'pistol');
    const [yaw, pitch] = lookAt(eye, [T.x, T.y + CHEST, T.z]);
    const off = [Math.PI, Math.PI / 2, -Math.PI / 2, 1.2][away % 4];
    play(w, sh, tg, { path: still(T), aim: () => [yaw + off, pitch], rtt: 80, down: 30, shot: 1200, gun: 'pistol', body: 1, head: 0 });
    away++;
  }
  d = delta(before, count());
  assert.equal(d.aim, away, `every one looking away refused: ${JSON.stringify(d)}`);
  // Past the gun's reach: any gun at 125 to 140 m, the shotgun at 85 to 110 m (in sight or not: reach is asked first).
  before = count();
  let reach = 0;
  for (let tries = 0; reach < 30 && tries < 20000; tries++) {
    const gun = reach % 3 === 0 ? 'shotgun' : ['pistol', 'rifle', 'sniper', 'laser'][reach % 4];
    const S = spot(w.game, -50 + rnd() * 150, -50 + rnd() * 180);
    if (!S) continue;
    const ang = rnd() * Math.PI * 2, dist = gun === 'shotgun' ? 85 + rnd() * 25 : 125 + rnd() * 15;
    const T = spot(w.game, S.x + Math.cos(ang) * dist, S.z + Math.sin(ang) * dist);
    if (!T) continue;
    const eye = [S.x, S.y + EYE, S.z];
    const sh = w.player('s', S, gun);
    const tg = w.player('t', T, 'pistol');
    const look = lookAt(eye, [T.x, T.y + CHEST, T.z]);
    play(w, sh, tg, { path: still(T), aim: () => look, rtt: 80, down: 30, shot: 1200, gun, body: 1, head: 0 });
    reach++;
  }
  d = delta(before, count());
  assert.equal(d.range, reach, `every one out of reach refused: ${JSON.stringify(d)}`);
  // Faster than the gun: twenty pistol hits at once, in sight and aimed; then a hundred at four times its pace.
  let pair = null;
  for (let tries = 0; !pair && tries < 20000; tries++) {
    const S = spot(w.game, -50 + rnd() * 150, -50 + rnd() * 180);
    const T = S && spot(w.game, S.x + 6, S.z + 2);
    if (T && slow([S.x, S.y + EYE, S.z], [T.x, T.y + CHEST, T.z]) && slow([S.x, S.y + EYE, S.z], [T.x, T.y + HEAD, T.z])) pair = [S, T];
  }
  const [S, T] = pair;
  const eye = [S.x, S.y + EYE, S.z];
  const sh = w.player('s', S, 'pistol');
  const tg = w.player('t', T, 'pistol');
  const look = lookAt(eye, [T.x, T.y + CHEST, T.z]);
  before = count();
  const flood = Array.from({ length: 20 }, () => [1500, () => w.send(sh, { t: 'hit', target: tg.ws.name, w: 'pistol', body: 1, head: 0 })]);
  tg.hp = 1e6; // never down: every claim is judged
  play(w, sh, tg, { path: () => T, aim: () => look, rtt: 60, down: 30, shot: 1400, gun: 'pistol', body: 1, head: 0, extra: flood });
  d = delta(before, count());
  const burst = 1 + Math.floor(BURST_MS / (WEAPONS.pistol.delay * 1000 * RATE));
  assert.equal(d.ok, 1 + burst, `one shot, then twenty at once: the burst (${JSON.stringify(d)})`);
  assert.equal(d.rate, 20 - burst);
  // A headshot claimed while aiming at the feet, and one from behind a wall that hides only the head: on the body.
  const sh2 = w.player('s', S, 'pistol');
  const tg2 = w.player('t', T, 'pistol');
  tg2.hp = 1e6;
  before = count();
  const feet = lookAt(eye, [T.x, T.y + 0.2, T.z]);
  play(w, sh2, tg2, { path: () => T, aim: () => feet, rtt: 60, down: 30, shot: 1400, gun: 'pistol', body: 0, head: 1 });
  d = delta(before, count());
  assert.equal(d.body, 1, `aimed at the feet: a body hit (${JSON.stringify(d)})`);
  assert.equal(tg2.hp, 1e6 - WEAPONS.pistol.body, 'the body\'s damage');
});

test('a zombie\'s hit: in sight and reach it counts, behind a wall or past the reach it does not', () => {
  const w = world();
  const slow = slowSight(PRISMS, (x, z) => TERRAIN.height(x, z));
  const rnd = random(23);
  const check = w.game.hitCheck;
  let seen = 0, hidden = 0;
  for (let tries = 0; (seen < 80 || hidden < 40) && tries < 20000; tries++) {
    const S = spot(w.game, -50 + rnd() * 150, -50 + rnd() * 180);
    if (!S) continue;
    const ang = rnd() * Math.PI * 2, d = 3 + rnd() * 60;
    const Z = spot(w.game, S.x + Math.cos(ang) * d, S.z + Math.sin(ang) * d);
    if (!Z) continue;
    const eye = [S.x, S.y + EYE, S.z];
    const p = w.player('s', S, 'pistol');
    if (seen < 80 && slow(eye, [Z.x, Z.y + 1.1, Z.z])) {
      assert.equal(check.zombie(p, Z, 'pistol', WEAPONS.pistol, w.now(), false), null, `in sight at ${d.toFixed(1)} m`);
      seen++;
    } else if (hidden < 40 && [0.2, 1.1, 1.8].every((h) => !slow(eye, [Z.x, Z.y + h, Z.z], 1)) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([ox, oz]) => !slow(eye, [Z.x + ox, Z.y + 1.1, Z.z + oz], 1))) {
      assert.equal(check.zombie(p, Z, 'pistol', WEAPONS.pistol, w.now(), false), 'wall', 'behind a wall');
      hidden++;
    }
    w.game.players.delete(p.ws.name);
  }
  assert.equal(seen, 80);
  assert.equal(hidden, 40);
  const p = w.player('s', { x: 0, y: 0, z: -200 }, 'shotgun');
  assert.equal(check.zombie(p, { x: 0, y: 0, z: -290 }, 'shotgun', WEAPONS.shotgun, w.now(), false), 'range', 'the shotgun at 90 m');
});

/**
 * One still shot from S at T, the shooter's page aimed at T's chest, its yaw `turns` full turns on (a page never wraps
 * its yaw): whether it hurt.
 */
function still(w, S, T, { turns = 0, gun = 'rifle' } = {}) {
  const sh = w.player('s', S, gun);
  const tg = w.player('t', T, 'pistol');
  const eye = [S.x, S.y + EYE, S.z];
  const [yaw, pitch] = lookAt(eye, [T.x, T.y + CHEST, T.z]);
  play(w, sh, tg, { path: () => T, aim: () => [yaw + turns * 2 * Math.PI, pitch], rtt: 60, down: 20, shot: 900, gun, body: 1, head: 0 });
  return tg.hp < 100;
}

test('a page that turned round many times one way: its yaw past 100 is wrapped, its fair hit counts', () => {
  const w = world();
  const rnd = random(31);
  let done = 0;
  for (let tries = 0; done < 10 && tries < 4000; tries++) {
    const S = spot(w.game, -30 + rnd() * 80, -30 + rnd() * 80);
    if (!S) continue;
    const ang = rnd() * Math.PI * 2, d = 6 + rnd() * 20;
    const T = spot(w.game, S.x + Math.cos(ang) * d, S.z + Math.sin(ang) * d);
    if (!T || ![HEAD, CHEST, 0.5].some((h) => w.game.hitCheck.sight.clear(S.x, S.y + EYE, S.z, T.x, T.y + h, T.z))) continue;
    for (const turns of [17, -17, 40]) assert.ok(still(w, S, T, { turns }), `${turns} turns on, ${d.toFixed(1)} m`);
    done++;
  }
  assert.equal(done, 10);
});

/** The café at the church: its front door, the way out of it (unit), and a spot on its front wall past its window. */
function cafe() {
  const K = makeKeet(json('../src/data/keet_shell.json'), json('../src/data/keet_rooms.json'));
  const door = K.doors.find((d) => d.id === 'keet-front').panels[0];
  const mid = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
  let n = [-(door.b[1] - door.a[1]), door.b[0] - door.a[0]];
  const l = Math.hypot(...n);
  n = [n[0] / l, n[1] / l];
  if (K.contains(mid[0] + n[0], mid[1] + n[1])) n = [-n[0], -n[1]];
  const along = [(door.b[0] - door.a[0]) / Math.hypot(door.b[0] - door.a[0], door.b[1] - door.a[1]), (door.b[1] - door.a[1]) / Math.hypot(door.b[0] - door.a[0], door.b[1] - door.a[1])];
  const wall = [mid[0] + along[0] * 4, mid[1] + along[1] * 4]; // the wall at the corner, past the window (glass: seen through)
  return { K, mid, n, wall };
}

test('the café at the church: a hit through its open front door counts, a hit through its wall does not; a zombie in it the same', () => {
  const w = world();
  const { K, mid, n, wall } = cafe();
  const out = (p, d) => {
    const x = p[0] + n[0] * d, z = p[1] + n[1] * d;
    const s = w.game.standAt(x, z);
    return { x, y: s.y, z };
  };
  const inn = (p, d) => ({ x: p[0] - n[0] * d, y: K.floor, z: p[1] - n[1] * d });
  for (const d of [4, 6, 9]) {
    assert.ok(still(w, out(mid, d), inn(mid, 2)), `through the door from ${d} m`);
    assert.ok(still(w, inn(mid, 2), out(mid, d)), `out through the door to ${d} m`);
    assert.equal(still(w, out(wall, d), inn(wall, 2)), false, `through the wall from ${d} m`);
  }
  const check = w.game.hitCheck;
  const p = w.player('z', out(mid, 6), 'pistol');
  const z = inn(mid, 2);
  assert.equal(check.zombie(p, z, 'pistol', WEAPONS.pistol, w.now(), false), null, 'a zombie inside, through the door');
  const q = w.player('z', out(wall, 6), 'pistol');
  assert.equal(check.zombie(q, inn(wall, 2), 'pistol', WEAPONS.pistol, w.now(), false), 'wall', 'a zombie inside, through the wall');
});

test('the Christmas market: on its days a chalet stops a claimed hit; beside it, out of its season and in a game it does not', () => {
  const w = world();
  const at = (x, z) => ({ x, y: w.game.standAt(x, z).y, z });
  // Across the first chalet, its open front to the shooter, then its back; and past the end of the row.
  const [front, behind] = [at(524, -762.1), at(515, -762.1)];
  const [past, beside] = [at(524, -760.2), at(515, -760.2)];
  const days = [[Date.UTC(2031, 10, 29, 12), true], [Date.UTC(2031, 11, 25, 12), false], [Date.UTC(2032, 0, 4, 12), false], [Date.UTC(2032, 0, 5, 12), true], [Date.UTC(2032, 6, 1, 12), true]];
  for (const [day, counts] of days) {
    w.set(day);
    const what = new Date(day).toISOString().slice(0, 10);
    assert.equal(!!still(w, front, behind), counts, `through a chalet, ${what}`);
    w.set(day + 60_000);
    assert.equal(!!still(w, behind, front), counts, `out through its front, ${what}`);
    w.set(day + 120_000);
    assert.ok(still(w, past, beside), `beside it, ${what}`);
  }
  // From the far side of the square, and over the roof: from a chalet's top to the ground before it.
  w.set(Date.UTC(2031, 11, 25, 12));
  const clear = (a, b, up = 0) => w.game.hitCheck.sight.clear(a.x, a.y + EYE + up, a.z, b.x, b.y + CHEST, b.z);
  assert.equal(clear(at(545, -762.6), behind), false, 'from across the square');
  assert.equal(clear({ ...at(517.6, -762.1), y: front.y + 3.2 }, front), true, 'down from its roof');
  // In a game the square is empty: no page has the market then.
  assert.equal(clear(front, behind), false);
  const free = w.game.modes.state;
  w.game.modes.state = { ...free, kind: 'zombies' };
  assert.equal(clear(front, behind), true, 'in a game');
  w.game.modes.state = free;
});

test('a walk-in home with its inside: its plain block goes, its own walls come in; a line through its door is clear, through its wall it is not', () => {
  const height = (x, z) => TERRAIN.height(x, z);
  for (const id of ['molenhoek_end', 'kapellenhoek_home', 'friends_house', 'molenhoek_home']) { // the friends' house's plain block is its shell's lump (game.mjs ALONE_SOLIDS)
    const shell = json(`../src/data/${id}_shell.json`);
    const { o, a, floor } = shell.frame;
    const c = Math.cos(a), s = Math.sin(a);
    const toWorld = ([x, z]) => [o[0] + x * c + z * s, o[1] - x * s + z * c];
    const r = shell.outline;
    const [cx, cz] = [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length];
    const [lx, lz] = [(cx - o[0]) * c - (cz - o[1]) * s, (cx - o[0]) * s + (cz - o[1]) * c]; // the middle in the house's frame
    // An inside of 4 by 4 m round the middle, its front wall (z = lz - 2) with a door 1.2 m wide in it.
    const wall = (x0, z0, x1, z1) => ({ m: 'plaster', y0: 0, y1: 2.6, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
    const pack = { prisms: [
      wall(lx - 2, lz - 2.1, lx - 0.6, lz - 1.9), wall(lx + 0.6, lz - 2.1, lx + 2, lz - 1.9),
      wall(lx - 2, lz + 1.9, lx + 2, lz + 2.1), wall(lx - 2.1, lz - 2, lx - 1.9, lz + 2), wall(lx + 1.9, lz - 2, lx + 2.1, lz + 2),
    ] };
    const line = (from, to) => {
      const [ax, az] = toWorld(from), [bx, bz] = toWorld(to);
      return [ax, floor + 1.6, az, bx, floor + 1.2, bz];
    };
    // From outside the outline, 3 m on, to the middle.
    const inOutline = (lzz) => {
      const [x, z] = toWorld([lx, lzz]);
      let hit = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit;
      }
      return hit;
    };
    let start = lz - 2;
    while (inOutline(start)) start -= 0.5;
    start -= 3;
    const door = line([lx, start], [lx, lz]);
    const through = line([lx + 1.3, start], [lx + 1.3, lz]);
    const locked = makeSight(PRISMS, height);
    // With the private inside on this computer, SIGHT_PRISMS already has the home open: only without it is it a block.
    if (!packFor(id)) assert.equal(locked.clear(...door), false, `${id}: without its inside the plain block stands, as on every page`);
    const open = makeSight(walkInPrisms(PRISMS, shell, pack), height);
    assert.equal(open.clear(...door), true, `${id}: through the door`);
    assert.equal(open.clear(...through), false, `${id}: through the wall`);
  }
});
