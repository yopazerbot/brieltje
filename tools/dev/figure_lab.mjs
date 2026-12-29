/**
 * The figures as the game moves and draws them, in Node: its own Player, World, FootCam, Track and Avatars with real figures
 * (web/src/net/swat.ts), on a flat floor or a stair. What a film would show can be measured on them: feet that slide or leap,
 * hips and heads that jerk, how low and how far over people go (web/src/net/movesPlayed.test.mjs). Nothing is drawn.
 *
 *   you({ keys, ... })      your own figure, seen from behind
 *   another({ keys, ... })  another player's, as you see it: a state every 50 ms, drawn a moment behind
 *
 * `keys(t)`: what is held t seconds on ({ moveX, moveY, sprint, walk, downHeld }); `state(t)`, what else there is of them then:
 *   armed, weapon   with that gun in their hands, as heavy as it is (`carry`: another share of their pace)
 *   walks           the walking speed they chose (m/s; alone, a guest may)
 *   aiming, firing  with it; dead; look: the way they look (rad, a camera's yaw)
 *   eyes            you look out of your own eyes; play: you are at something with a pose of its own (toys/held.ts AtPlay)
 *   again, put      another number: the figure is made again; they are put so many metres to the side (a portal)
 *   away, ladder    another player only: they are in a home nobody may look into; on a ladder they face that way (rad)
 * `kind`: 0 the man, 1 the woman; `eyes`: another player who plays from their own eyes (quicker off and quicker to a stand);
 * `stuck(t)`: their messages wait on their way, and come all at once when it is over; `stairs`: { from: how far ahead (m) a
 * flight begins, down }; `lasts(i)`: how long picture i takes (s), when they don't all take 1/hz; `sees(t, body)`: asked for
 * at every picture, with the figure as it stands then (net/clothes.test.mjs looks at its bones). Each gives a row for every
 * picture it is in: the time and how long it takes (`t`, `dt`, s), where its bones are (m, in the world: they set off to
 * -z), where it is itself (`root`), how fast it goes (`v`, m/s), the way it faces (`face`, as a camera's yaw) and whether it
 * plays a recorded turn or start (`plays`; then `legs`: the way its legs face).
 */
import fs from 'node:fs';
import './pose_compare.mjs'; // the game's modules in node

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const WEB = new URL('../../web/', import.meta.url);
const game = (file) => import(new URL(`src/${file}`, WEB));
export const THREE = await import('three');
const { Player } = await game('player.ts'), { World } = await game('world/collision.ts'), { FootCam } = await game('world/footCam.ts');
const { bodyReady, buildSwat, playMoves } = await game('net/swat.ts'), { gunsReady, WEIGHT } = await game('weapon.ts');
const { Avatars } = await game('net/avatars.ts'), { netClock } = await game('net/track.ts'), recorded = await game('net/moves.ts');
if (!(await bodyReady(0)) || !(await bodyReady(1)) || !(await gunsReady)) throw new Error('the models are not in');
await new Promise((r) => setImmediate(r));

const file = fs.readFileSync(new URL('public/models/moves.bin', WEB));
recorded.giveMoves(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
/** With the recordings of people who turn round, set off and stop (as on Medium and up; so it begins), or without (as on Low). */
export const recordings = (on) => playMoves(on ? recorded : null);
recordings(true);

export const PLACES = ['Body', 'Neck', 'Head', 'WristL', 'WristR', 'LowerLegL', 'LowerLegR', 'FootL', 'FootR', 'ToeL', 'ToeR'];
const NONE = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, sprint: false, jumpPressed: false, jumpHeld: false, downHeld: false };
const box = new THREE.BoxGeometry(0.1, 0.1, 0.1), paint = new THREE.MeshBasicMaterial(), START = 14;
const flat = new World([], 0), heightOf = (world) => world.groundAt(0, START, 1e3, 0).y, floor = heightOf(flat);
const block = (x0, z0, x1, z1, y1) => ({ m: 'concrete', y0: floor - 1, y1, p: [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]] });
/** Sixteen treads of 28 cm, 17.5 cm high, across their way from `from` m ahead on: up them, or from the top down. */
function flight({ from, down = false }) {
  const z = START - from, top = floor + 2.8, treads = Array.from({ length: 16 }, (_, i) => block(-2, z - 0.28 * (i + 1), 2, z - 0.28 * i, floor + 0.175 * (down ? 15 - i : i + 1)));
  return new World([...treads, down ? block(-2, z, 2, START + 6, top) : block(-2, z - 14, 2, z - 4.48, top)], 0);
}

/** A run by the same dice and the same clock, whatever ran before it. */
function run(seed, go) {
  const random = Math.random, now = performance.now;
  const clock = { at: 1e5 };
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  performance.now = () => clock.at;
  netClock.reset(), (netClock.frameAt = 0);
  try {
    return go(clock);
  } finally {
    (Math.random = random), (performance.now = now);
  }
}

/** The pictures of so many seconds: when each of them is, and how long it takes (s). */
function* pictures(secs, hz, lasts) {
  for (let i = 0, t = 0; lasts ? t < secs : i < secs * hz; i++) {
    const dt = lasts ? lasts(i) : 1 / hz;
    yield [t, dt];
    t = lasts ? t + dt : (i + 1) / hz;
  }
}

/** Somebody at a page of their own: how they go by the keys, and the figure they see from behind (`make`). */
function atTheKeys(make, look, scene, world) {
  const player = new Player(world, { x: 0, z: START, yaw: 0 }), camera = new THREE.PerspectiveCamera(), cam = new FootCam(make, look, scene, world);
  player.canFly = false;
  player.place(0, START, heightOf(world), 0, 0);
  let puts = 0;
  return {
    player, cam,
    step(dt, keys, { armed = false, weapon = 'rifle', aiming = false, firing = false, dead = false, look = null, play = null, put = 0, walks = 1.4, carry = armed ? WEIGHT[weapon] * (aiming ? 0.75 : 1) : 1 }) {
      if (put !== puts) player.place(player.x + put - puts, player.z, player.feet, player.yaw, 0), (puts = put);
      if (look !== null) player.yaw = look;
      Object.assign(player, { carry, walkSpeed: walks });
      const frame = { ...NONE, ...keys };
      Object.assign(player, { facing: cam.facing, ownWay: cam.facing !== null, filmed: cam.films });
      player.braking(frame);
      player.update(dt, frame, camera, 0);
      cam.wish = player.asked(frame);
      const s = {
        x: player.x, z: player.z, feet: player.feet, eyeY: player.eyeY, yaw: player.yaw, pitch: player.pitch, crouching: player.crouching, flying: false,
        wants: { x: player.wantX, z: player.wantZ }, heavy: player.heavy, coils: player.coils, air: Math.max(0, player.feet - player.ground.y), alive: !dead,
        armed, aiming, firing, scope: false, weapon, touch: false, ledge: null, swimming: false, dropping: false, play,
      };
      cam.follow(dt, camera, s);
      cam.pose(dt, camera, s, false);
    },
  };
}
const figure = (kind) => buildSwat('', '#888', { main: '#444', dark: '#222' }, paint, box, box, null, undefined, kind);
/** Posed every picture, also where nobody looks at them (net/poseTurns.ts). */
const always = (body) => {
  const animate = body.animate.bind(body);
  body.animate = (dt, p) => animate(dt, { ...p, waits: undefined });
  return body;
};
function row(t, dt, body, top, root, v, face) {
  top.updateMatrixWorld(true);
  const r = { t, dt, root: new THREE.Vector3(root.x, root.y, root.z), v, face, plays: body.turns != null, legs: body.turns };
  const at = (n) => new THREE.Vector3().setFromMatrixPosition(body.root.getObjectByName(n).matrixWorld), l = at('UpperLegL'), m = at('UpperLegR');
  for (const n of PLACES) r[n] = at(n);
  r.hips = Math.atan2(l.z - m.z, m.x - l.x); // the way the hips face, as a camera's yaw
  return r;
}

export function you({ kind = 0, keys, state = () => ({}), hz = 60, secs = 4, seed = 5, stairs = null, lasts = null, sees = null }) {
  return run(seed, (clock) => {
    const scene = new THREE.Group(), rows = [];
    let body = null, look = 0;
    const me = atTheKeys(() => (body = always(figure(kind))), () => `look ${look}`, scene, stairs ? flight(stairs) : flat);
    for (const [t, dt] of pictures(secs, hz, lasts)) {
      const st = state(t);
      clock.at += 1000 * dt;
      look = st.again ?? 0;
      me.cam.third = !st.eyes;
      me.step(dt, keys(t), st);
      if (body && !st.eyes) rows.push(row(t, dt, body, scene, { x: me.player.x, y: me.player.feet, z: me.player.z }, Math.hypot(me.player.velocity.x, me.player.velocity.z), me.cam.facing));
      if (body) sees?.(t, body);
    }
    return rows;
  });
}

export function another({ kind = 0, eyes = false, keys, state = () => ({}), hz = 60, secs = 4, seed = 5, stairs = null, stuck = () => false, lasts = null, sees = null }) {
  return run(seed, (clock) => {
    const world = stairs ? flight(stairs) : flat, rows = [];
    const me = atTheKeys(() => (eyes ? { root: new THREE.Group(), animate() {}, hits: [] } : figure(kind)), () => 'as ever', new THREE.Group(), world);
    me.cam.third = !eyes; // (seen from behind it is the figure on their own page that says which way they face)
    const all = new Avatars(), add = all.add.bind(all), eye = new THREE.Vector3(0, heightOf(world) + 1.6, START - 2);
    all.groundAt = (x, z, y) => world.groundAt(x, z, y + 0.3, 0.6).y;
    all.add = (...a) => void (add(...a), always(all.avatars.get(a[0]).body));
    all.setLook('kid', `b${kind}s0o2c0h0`); // (in gear: everyday clothes need a graphics chip)
    all.add('kid', '#f2b33d');
    // Their time as the server knows it (server/game.mjs stampState): in whole milliseconds, twice, and a few off until a message comes quicker.
    let quickest = clock.at, again = 0, puts = 0, killed = false, away = false;
    const waits = []; // (what is stuck on its way comes all at once)
    const tick = () => {
      if (Math.random() < 0.03) quickest = clock.at;
      const sent = clock.at - 40;
      return [sent, Math.max(0, Math.round(sent - Math.round(sent - 6 + (clock.at - quickest) * 0.002)))];
    };
    // They have been playing together for a while.
    for (let i = 0; i < 80; i++) {
      const [sent, age] = tick();
      netClock.tick(sent, clock.at), netClock.seen(sent - age), netClock.frame(clock.at), (clock.at += 50);
    }
    let next = clock.at + 50 * Math.random(); // (between two pictures anywhere)
    for (const [t, dt] of pictures(secs, hz, lasts)) {
      const st = state(t), { player, cam } = me;
      clock.at += 1000 * dt;
      me.step(dt, keys(t), st);
      // (What the server says at once: into a home, through a portal.)
      if (!!st.away !== away && (away = !away)) all.outOfSight(['kid']);
      if ((st.put ?? 0) !== puts) (puts = st.put), all.respawn('kid');
      all.ladderAt = st.ladder === undefined ? null : () => ({ yaw: st.ladder, up: 0.6, hold: 1, rung: 0.26, slant: 0.2, off: 0.3, rail: 0.25, grab: 0.1, top: 0.8 });
      if (clock.at >= next) {
        next += 50;
        const [sent, age] = tick();
        waits.push([sent, away ? [] : [{
          name: 'kid', x: +player.x.toFixed(2), y: +player.feet.toFixed(2), z: +player.z.toFixed(2), yaw: +player.yaw.toFixed(3), pitch: 0, fy: cam.facing === null ? null : +cam.facing.toFixed(3), age, warp: st.put ?? 0,
          armed: !!st.armed, alive: !st.dead, safe: false, w: st.weapon ?? 'rifle', c: player.crouching, flying: false, d: 0, aim: !!st.aiming, rl: false, gs: 0, tr: 0, chute: false,
        }]]);
        if (!stuck(t)) for (const [at, states] of waits.splice(0)) netClock.tick(at, clock.at), all.receive(states, at, 'me');
      }
      if (st.dead && !killed) (killed = true), all.kill('kid'); // (the server says so at once; the state in which they are comes after)
      if ((st.again ?? 0) !== again) (again = st.again), all.setTeams(again % 2 ? { kid: 'blue' } : {});
      netClock.frame(clock.at);
      all.tick(dt, eye);
      const a = all.avatars.get('kid');
      if (a.root.visible) rows.push(row(t, dt, a.body, a.root, a.root.position, a.speed, a.root.rotation.y));
      if (a.root.visible) sees?.(t, a.body);
    }
    return rows;
  });
}

const far = (a, b, c) => Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y, a.z - 2 * b.z + c.z);
/** How much further (cm) one of these places goes in one picture than it was going, the most from `from` s on; as of 60 pictures a second. */
export function leaps(rows, places, hz, from = 0) {
  let most = 0;
  for (let i = 2; i < rows.length; i++) if (rows[i].t > from) for (const n of places) most = Math.max(most, far(rows[i - 2][n], rows[i - 1][n], rows[i][n]));
  return (most * 100 * hz) / 60;
}
/** How fast (m/s) one of these places goes, and how high (m) a foot is over the ground they stand on: the most from `from` s on. */
export function fastest(rows, places, from = 0) {
  let most = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i].t > from) for (const n of places) most = Math.max(most, rows[i][n].distanceTo(rows[i - 1][n]) / rows[i].dt);
  return most;
}
export const highest = (rows, from = 0) => Math.max(...rows.filter((r) => r.t > from).flatMap((r) => [r.FootL.y - r.root.y, r.FootR.y - r.root.y]));
/** How far (m) a foot is from under them, the most from `from` s on. */
export const strays = (rows, from = 0) => Math.max(...rows.filter((r) => r.t > from).flatMap((r) => [r.FootL, r.FootR].map((f) => Math.hypot(f.x - r.root.x, f.z - r.root.z))));
/** How far (cm) the ball of a foot goes over the ground while it is down, the most from `from` s on. */
export function slides(rows, hz, from = 0) {
  let most = 0;
  for (const n of ['ToeL', 'ToeR']) {
    const high = rows.map((r) => r[n].y - r.root.y), low = [...high].sort((a, b) => a - b)[Math.floor(high.length * 0.05)];
    let put = null, down = 0;
    rows.forEach((r, i) => {
      if (r.t < from || high[i] > low + 0.012) return void ((put = null), (down = 0));
      if (++down === Math.ceil(0.04 * hz)) put = r[n]; // (it has come to rest)
      if (put) most = Math.max(most, Math.hypot(r[n].x - put.x, r[n].z - put.z));
    });
  }
  return most * 100;
}
/** How fast the hips come round (radians a second), the most from `from` s on. */
export function whirls(rows, hz, from = 0) {
  let most = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i].t > from) most = Math.max(most, Math.abs(Math.atan2(Math.sin(rows[i].hips - rows[i - 1].hips), Math.cos(rows[i].hips - rows[i - 1].hips))) * hz);
  return most;
}
/** How deep (cm) a foot goes into the ground: its ankle, or its ball, under how high they are where they stand at the beginning; the most from `from` s on. */
export function sinks(rows, from = 0) {
  const stood = rows.find((r) => r.t >= 0.15);
  let most = 0;
  for (const n of ['FootL', 'FootR', 'ToeL', 'ToeR']) for (const r of rows) if (r.t > from) most = Math.max(most, stood[n].y - stood.root.y - (r[n].y - r.root.y));
  return most * 100;
}
/** The same on a flight (`stairs`), into the tread under it: that, and in how many pictures it is over 4 cm. */
export function treads(rows, stairs, from = 0) {
  const world = flight(stairs), stood = rows.find((r) => r.t >= 0.15);
  let most = 0, long = 0;
  for (const r of rows) {
    if (r.t <= from) continue;
    const deep = Math.max(...['FootL', 'FootR', 'ToeL', 'ToeR'].map((n) => world.groundAt(r[n].x, r[n].z, r[n].y + 0.12, 0.2).y + stood[n].y - stood.root.y - r[n].y));
    most = Math.max(most, deep);
    if (deep > 0.04) long++;
  }
  return { most: most * 100, long };
}
/** How high (cm) each foot is over what is under it there, in any picture. */
function clear(rows, stairs) {
  const world = flight(stairs), stood = rows.find((r) => r.t >= 0.15);
  const up = (r, n) => 100 * (r[n].y - world.groundAt(r[n].x, r[n].z, r[n].y + 0.12, 0).y - (stood[n].y - stood.root.y));
  return (r) => ['L', 'R'].map((s) => Math.min(up(r, `Foot${s}`), up(r, `Toe${s}`)));
}
/** And standing there in the last picture: how high (cm) a foot hangs over what is under it. */
export const hangs = (rows, stairs) => Math.max(...clear(rows, stairs)(rows.at(-1)));
/** And from `from` s on: how long (s) at a stretch neither foot is within 6 cm of what is under it. */
export function aloft(rows, stairs, from) {
  const up = clear(rows, stairs);
  let since = null, most = 0;
  for (const r of rows) {
    if (r.t < from || Math.min(...up(r)) < 6) since = null;
    else (since ??= r.t), (most = Math.max(most, r.t - since));
  }
  return most;
}
/** How far over the trunk is (degrees), and how high the hips are over the ground (cm). */
export const over = (r) => (Math.atan2(Math.hypot(r.Neck.x - r.Body.x, r.Neck.z - r.Body.z), r.Neck.y - r.Body.y) * 180) / Math.PI;
export const hips = (r) => (r.Body.y - r.root.y) * 100;

// What the first figure of a kind makes for all after it takes throws of the dice (three.js names everything by them): made here, a
// run goes the same whichever went before it.
for (const kind of [0, 1]) for (const who of [you, another]) for (const armed of [false, true]) who({ kind, keys: () => ({}), state: () => ({ armed }), secs: 0.2 });
