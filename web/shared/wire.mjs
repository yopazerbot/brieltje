// How the shared house's moving things travel from the server to the page (protocol 2), shared by
// the server (which writes them) and the page (which reads them): plain functions, no three.js.
//
// Twenty times a second the server sends one tick, { t: 's', st, p, c, h, b }, as compact JSON:
//   st  the server's clock at the tick (ms, monotonic: the page draws everything on it)
//   p   players    [name, age, x, y, z, yaw, pitch, flags, weapon, facing, treat]  (the last two only when there is one)
//   c   cars       [id, age, x, y, z, yaw, steer, driver, passenger]
//   h   horses     [i, age, x, z, yaw, speed, jump, rider, parked (0 or 1), pillion]
//   k   bikes      [id, age, x, y, z, yaw, rider, lie]
//   e   helicopters [id, age, x, y, z, yaw, pitch, roll, rotor, rest, pilot, seat 1, seat 2, seat 3]  (server/helis.mjs)
//   b   strongmen  [id, x, z, yaw, speed, act, hp]
//   z   zombies    [id, x, z, yaw, state, hp, y, stones?]  (the Zombies game: state = act + 4 * kind, see zombieEntry)
//   o   names      players gone out of this page's sight since its last tick: inside a home it has no right to
//                  (server/homeGate.mjs hides); whatever is inside one is left out of that page's ticks
//   g   {c, h, k, e, b, z}  things gone out of this page's sight since its last tick, by list (cars, horses, bikes,
//                  helicopters, strongmen, zombies): only those it had; one back in sight comes whole at once
// `age`: how long before `st` that state was where it says (ms). A player's state carries the time
// their own page took it, lined up with the server's clock (game.mjs), so network jitter on the way
// in doesn't show as a stutter. Positions are rounded to the centimetre, angles to a milliradian.
//
// What is in a tick: a player, car or horse when its player sent something new or it changed, and
// each of them once a second whatever happened (spread over the ticks), so nobody waits long for the
// full picture. The strongmen go with every other tick (ten a second is plenty for their walk): the
// list is there even when empty, with those who changed; one left out of it stood still. The zombies
// go the same way during the Zombies game (a fallen one is taken away by a 'zgone' message). A page that
// just connected gets everything in its first tick. Each page's own player is left out of its ticks,
// and empty lists of players, cars and horses are left out.

/** The protocol in this file. The page asks for it when it connects (/ws?v=2); older pages get the old messages. */
export const PROTO = 2;
/** How often the server sends a tick (ms). */
export const TICK_MS = 50;
/**
 * A player's flags. `chute` (in a drop, shared/parachute.mjs) and `open` (its canopy is out: before it, the free
 * fall) are above the teleport counter: a page from before them reads the rest as ever. `aim`: the gun is at
 * their eye (the figure aims, a sniper's scope glints); only for how they look. `reload` (bit 14, above the gesture):
 * reloading, the figure shows it (src/net/swat.ts RELOAD); only for how they look, and a page from before it reads the
 * rest as ever.
 */
export const FLAG = { armed: 1, flying: 2, crouch: 4, car: 8, alive: 16, safe: 32, chute: 256, open: 512, bike: 1024, aim: 2048, reload: 16384 };
/** Bits 12 and 13: a police officer's gesture (shared/police.mjs GESTURE: drawn, holstered, spot, cuff); 0 for a player. A page from before it reads the rest as ever. */
const GESTURE_BIT = 4096;
/** Bits 6 and 7 of the flags: a counter that goes up when the server moves the player (respawn, portal, start place), so the page jumps the figure there instead of sliding it. */
const WARP = 64;

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
/** An angle between -pi and pi, to the milliradian (a player's own can wind up to any size). */
const angle = (a) => r3(Math.atan2(Math.sin(a), Math.cos(a)));
const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** A player's state without the name and age: [x, y, z, yaw, pitch, flags, weapon]. */
export function playerFields(s, alive, safe, warp) {
  const f = (s.armed ? FLAG.armed : 0) | (s.flying ? FLAG.flying : 0) | (s.c ? FLAG.crouch : 0) | (s.d ? FLAG.car : 0)
    | (alive ? FLAG.alive : 0) | (safe ? FLAG.safe : 0) | ((warp & 3) * WARP) | (s.chute ? FLAG.chute : 0) | (s.chute && s.open ? FLAG.open : 0)
    | (s.bk ? FLAG.bike : 0) | (s.a ? FLAG.aim : 0) | (((s.gs ?? 0) & 3) * GESTURE_BIT) | (s.rl ? FLAG.reload : 0);
  const out = [r2(s.x), r2(s.y), r2(s.z), angle(s.yaw), Math.round(s.pitch * 100) / 100, f, s.w ?? 'pistol'];
  // `fy`: the way their figure faces when not where they look (filmed from behind, walking its own way: src/world/footCam.ts);
  // last, and only then, so a page from before reads the rest.
  if (typeof s.fy === 'number' && Number.isFinite(s.fy)) out.push(angle(s.fy));
  // `tr`: what they carry from the Christmas market and how much is left of it (shared/treats.mjs treatCode), after `fy`.
  if (s.tr > 0) {
    if (out.length === 7) out.push(null);
    out.push(s.tr);
  }
  return out;
}

/** A car without its id and age: [x, y, z, yaw, steer, driver, passenger]. */
export function carFields(c) {
  return [r2(c.x), r2(c.y), r2(c.z), angle(c.yaw), Math.round(n(c.s) * 100) / 100, c.driver ?? null, c.passenger ?? null];
}

/** A horse without its number and age: [x, z, yaw, speed, jump, rider, parked, pillion]. `pillion`: who sits behind the rider (server/horseRide.mjs), last, so a page from before reads the rest. */
export function horseFields(h) {
  return [r2(h.x), r2(h.z), angle(h.yaw), r2(n(h.speed)), r2(n(h.jump)), h.rider ?? null, h.parked ? 1 : 0, h.pillion ?? null];
}

/**
 * A bike (src/world/bike.ts) without its id and age: [x, y, z, yaw, rider, lie]. How it leans, steers and pedals each page
 * works out from how it moves. `lie`: knocked over by a car (shared/bikeKnock.mjs), 1 or -1 the side it lies on, 0 standing;
 * last, so a page from before it reads the rest.
 */
export function bikeFields(k) {
  return [r2(k.x), r2(k.y), r2(k.z), angle(k.yaw), k.rider ?? null, k.lie === 1 || k.lie === -1 ? k.lie : 0];
}

/**
 * A helicopter (server/helis.mjs) without its id and age: [x, y, z, yaw, pitch, roll, rotor, rest, s0, s1, s2, s3]. Pitch
 * and roll to the milliradian, the rotor's speed (0 to 1) to the hundredth, `rest` 0 or 1, then who sits in each of the
 * four seats (seat 0 flies), a name or null.
 */
export function heliFields(h) {
  const s = Array.isArray(h.seats) ? h.seats : [];
  const who = (i) => (typeof s[i] === 'string' ? s[i] : null);
  return [r2(n(h.x)), r2(n(h.y)), r2(n(h.z)), angle(n(h.yaw)), r3(n(h.p)), r3(n(h.r)), r2(n(h.n)), h.g ? 1 : 0, who(0), who(1), who(2), who(3)];
}

/** A strongman: [id, x, z, yaw, speed, act, hp]. */
export function bruteEntry(id, b) {
  return [id, r2(b.x), r2(b.z), angle(b.yaw), r2(b.speed), b.act, b.hp];
}

/** What a zombie does: walking, swiping (or pounding), staggering from a hit, fallen. */
export const ZOMBIE_ACTS = ['walk', 'attack', 'hurt', 'down'];

/**
 * A zombie (shared/zombies.mjs): [id, x, z, yaw, state, hp, y]. `state` is its act (ZOMBIE_ACTS) plus 4
 * times its kind (0 to 3 the regular ones, 4 the big one); its yaw to the centiradian; `y` the floor
 * it walks on (in the houses one of several; last, so a page from before it reads the rest). Its
 * speed the page works out from how it moves. One who throws stones (shared/stones.mjs) has one more: 1, or 2 while its
 * arm goes back for a throw.
 */
export function zombieEntry(z) {
  const e = [z.id, r2(z.x), r2(z.z), Math.round(angle(z.yaw) * 100) / 100, Math.max(0, ZOMBIE_ACTS.indexOf(z.act)) + 4 * z.kind, Math.round(z.hp), r2(z.y ?? 0)];
  if (z.hurler) e.push(z.aim ? 2 : 1);
  return e;
}

/** A player entry as the page uses it (the shape of the old 'states' list, plus the teleport counter). */
export function readPlayer(e) {
  const f = n(e[7]);
  return {
    name: String(e[0]), age: n(e[1]), x: n(e[2]), y: n(e[3]), z: n(e[4]), yaw: n(e[5]), pitch: n(e[6]),
    armed: !!(f & FLAG.armed), flying: !!(f & FLAG.flying), c: !!(f & FLAG.crouch), d: !!(f & FLAG.car), alive: !!(f & FLAG.alive), safe: !!(f & FLAG.safe),
    warp: Math.floor(f / WARP) & 3, w: typeof e[8] === 'string' ? e[8] : 'pistol', chute: !!(f & FLAG.chute), open: !!(f & FLAG.open), bike: !!(f & FLAG.bike), aim: !!(f & FLAG.aim),
    gs: Math.floor(f / GESTURE_BIT) & 3,
    rl: !!(f & FLAG.reload),
    fy: typeof e[9] === 'number' && Number.isFinite(e[9]) ? e[9] : null,
    tr: n(e[10]),
  };
}

export function readCar(e) {
  return { id: String(e[0]), age: n(e[1]), x: n(e[2]), y: n(e[3]), z: n(e[4]), yaw: n(e[5]), s: n(e[6]), driver: e[7] ?? null, passenger: e[8] ?? null };
}

export function readHorse(e) {
  return { i: n(e[0]), age: n(e[1]), x: n(e[2]), z: n(e[3]), yaw: n(e[4]), speed: n(e[5]), jump: n(e[6]), rider: e[7] ?? null, parked: !!e[8], pillion: typeof e[9] === 'string' ? e[9] : null };
}

export function readBike(e) {
  return { id: String(e[0]), age: n(e[1]), x: n(e[2]), y: n(e[3]), z: n(e[4]), yaw: n(e[5]), rider: typeof e[6] === 'string' ? e[6] : null, lie: e[7] === 1 || e[7] === -1 ? e[7] : 0 };
}

/**
 * A helicopter as a page takes it from the server, whichever way it came (a tick's entry: readHeli; a `heli` message
 * or the welcome: src/heliPilot.ts heliView): every number finite (else 0) and within reach, the place within 100 km,
 * the heading within ±10 rad, pitch and roll within ±1 rad, the rotor 0 to 1, `g` (at rest) 0 or 1, four seats each a
 * name or null (anything else reads as empty). The server's own values pass unchanged.
 */
export function heliOf(id, v) {
  const c = (x, lo, hi) => Math.max(lo, Math.min(hi, n(x)));
  const seats = Array.isArray(v.seats) ? v.seats : [];
  const who = (s) => (typeof s === 'string' ? s : null);
  return {
    id, x: c(v.x, -1e5, 1e5), y: c(v.y, -1e5, 1e5), z: c(v.z, -1e5, 1e5), yaw: c(v.yaw, -10, 10), p: c(v.p, -1, 1), r: c(v.r, -1, 1), n: c(v.n, 0, 1), g: v.g === 1 ? 1 : 0,
    seats: [who(seats[0]), who(seats[1]), who(seats[2]), who(seats[3])],
  };
}

/** A helicopter entry, checked as heliOf checks it; `age` through `n`. */
export function readHeli(e) {
  return { age: n(e[1]), ...heliOf(String(e[0]), { x: e[2], y: e[3], z: e[4], yaw: e[5], p: e[6], r: e[7], n: e[8], g: e[9], seats: e.slice(10, 14) }) };
}

export function readZombie(e) {
  const s = Math.max(0, Math.floor(n(e[4])));
  return { id: n(e[0]), x: n(e[1]), z: n(e[2]), yaw: n(e[3]), act: ZOMBIE_ACTS[s % 4], kind: Math.min(4, Math.floor(s / 4)), hp: n(e[5]), y: typeof e[6] === 'number' && Number.isFinite(e[6]) ? e[6] : null, stones: e[7] === 1 || e[7] === 2 ? e[7] : 0 };
}

export function readBrute(e) {
  return { id: n(e[0]), x: n(e[1]), z: n(e[2]), yaw: n(e[3]), speed: n(e[4]), act: e[5] === 'throw' || e[5] === 'stomp' ? e[5] : 'walk', hp: n(e[6]) };
}
