// The village police (Yoshi, 12 Dec 2026: "when people kill a lot of villagers or destroy cars, that they get some kind
// of a you are being wanted indication, something subtle. And I want a police guy to show up and either try to take them
// into custody or actually try to shoot at them."). Shared by the server (together: server/police.mjs decides it all) and
// the page alone (src/world/police.ts), so both play by the same numbers and the same brain.
//
// Heat, as the big open-world games keep it (GTA's wanted stars, Watch Dogs' heat): points for each misdeed, three levels,
// and a quiet spell with no officer seeing you clears it. Only in free play, never in Explore (an unarmed player does no
// harm), a party game, Zombies, a duel's room, a team match or the host's calm and freeze: the callers check that.
//
// An officer walks or runs to the wanted player along a path on a 1 m grid (findPath) round walls, hedges and houses,
// never onto the school grounds or into a private home (the caller's `ok`). Near them it either takes them into custody
// (unarmed, holstered, or standing still and not shooting a moment) or, when they fight on (shot at an officer, fired
// in front of one, or the top level) and hold a gun, shoots at them with a pistol: slowly, missing often.

/** Points for each misdeed, the levels' thresholds and the decay. */
export const HEAT = Object.freeze({
  /** A villager knocked over (a paintball splat is no misdeed). */
  villager: 1,
  /** An animal (a cat) knocked over: a little less than a villager, so four make level 1 (Yoshi, 12 Dec 2026). */
  animal: 0.75,
  /** A car or a helicopter wrecked (it exploded). */
  wreck: 3,
  /** A hard knock into a parked car: a dent of at least `ramDent` (about 30 km/h head on). */
  ram: 0.5,
  ramDent: 0.3,
  /** One of the village's drivers pulled out of their car. */
  carjack: 1.5,
  /** A hit on an officer, and one knocked down. */
  officerHit: 1,
  officerDown: 3,
  /** Points from which level 1, 2 and 3 hold. */
  levels: Object.freeze([3, 7, 12]),
  /** The most points kept (a little over level 3, so one quiet spell still clears it). */
  max: 16,
  /** ms with no new misdeed and no officer seeing you: the heat is gone. */
  quietMs: 50_000,
  /** ms a session that left keeps its heat, the clock stopped (a reload is no escape). */
  keepMs: 10 * 60_000,
});

/** How the officers come, walk, look, take someone in and shoot. */
export const OFFICER = Object.freeze({
  /** Officers per wanted player at level 0 to 3, and the most in the whole game at once. */
  perLevel: Object.freeze([0, 1, 2, 3]),
  max: 6,
  /** ms between two officers arriving for one player, and before trying again when no place to come in was found. */
  spawnMs: 4000,
  spawnRetryMs: 12_000,
  /** The most path searches one look for a place to come in may make (each up to `budget` squares). */
  spawnSearches: 4,
  /** m from the player an officer comes in: out of their sight when a place allows. */
  spawnMin: 26,
  spawnMax: 42,
  /** m/s walking and running (running when further than `runFrom` m). */
  walk: 1.8,
  run: 4.4,
  runFrom: 7,
  /** m an officer sees, and how often it looks (ms). */
  see: 38,
  lookMs: 250,
  /** ms between two paths worked out, and the most cells one path search looks at. */
  pathMs: 900,
  pathBudget: 12_000,
  /** m: close enough to take someone in; ms standing still (moving under `stillM` m) for an armed player to be taken in. */
  arrestRange: 1.7,
  stillMs: 2500,
  stillM: 0.6,
  /** ms the cuffs hold before the player is back at a start place. */
  cuffMs: 2000,
  /** Shooting: within `shootRange` m, after `react` ms from first seeing them, one shot every `fireMs` ms, missing by `miss`. */
  shootRange: 28,
  closeIn: 14,
  react: 1000,
  fireMs: 1100,
  miss: 0.6,
  gun: 'pistol',
  /** m from the wanted player beyond which an officer gives up and goes. */
  far: 140,
  /**
   * The search (as GTA's cops comb the area round where they last saw you): at the last known place, unseen, an officer
   * hears every `tipMs` ms roughly where the player is (within `tipBlur` m), but only while they are within `tipNear` m of
   * that place. Further off they got away: the officer looks round there and the quiet spell runs.
   */
  tipMs: 5000,
  tipBlur: 6,
  tipNear: 35,
  /** The officer's look, its name's form and its health. */
  color: '#24324d',
  hp: 100,
});

/** An officer's name: "Officer 1" ... (never a username: those are lowercase, server/auth.mjs NAME_RE). */
export const officerName = (i) => `Officer ${i}`;
export const OFFICER_NAME = /^Officer ([1-9])$/;
export const isOfficer = (name) => typeof name === 'string' && OFFICER_NAME.test(name);

/** The level (0 to 3) of `pts` heat points. */
export function heatLevel(pts) {
  let lv = 0;
  for (const at of HEAT.levels) if (pts >= at) lv++;
  return lv;
}

/** A fresh heat record. */
export const newHeat = (now) => ({ pts: 0, crimeAt: now, seenAt: -Infinity, hostile: false });

/** `pts` more heat from a misdeed at `now`; true when the level went up. */
export function addHeat(h, pts, now) {
  const was = heatLevel(h.pts);
  h.pts = Math.min(HEAT.max, h.pts + pts);
  h.crimeAt = now;
  if (heatLevel(h.pts) >= 3) h.hostile = true;
  return heatLevel(h.pts) > was;
}

/** Whether the quiet spell ran out (no misdeed and no officer seeing them for HEAT.quietMs): then the heat is gone. */
export function cooled(h, now) {
  return now - Math.max(h.crimeAt, h.seenAt) >= HEAT.quietMs;
}

// ------------------------------------------------------------------ walking: a path on the 1 m grid

/** Whether the straight way from a to b is open (`free` sampled every half metre). */
export function openWay(free, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(d / 0.5));
  for (let i = 1; i <= n; i++) if (!free(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
  return true;
}

/** Whether eyes at a see b: no solid square (a wall, a hedge, a house) between them, sampled every half metre. */
export function seesWay(solid, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(d / 0.5));
  for (let i = 1; i < n; i++) if (solid(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
  return true;
}

/**
 * A walk from (ax, az) to near (bx, bz) on 1 m squares where `free(x, z)` (the middles of the squares), within a
 * window round both with `margin` m to spare, looking at no more than `budget` squares: the points to walk through,
 * straightened (a point is skipped while the way past it is open), the start left out. Null for no way. When the goal
 * itself is not free (a player on a doorstep, in a hedge's gap), the way ends at the free square nearest it found.
 */
export function findPath(free, ax, az, bx, bz, { margin = 20, budget = OFFICER.pathBudget, size = 220 } = {}) {
  if (openWay(free, ax, az, bx, bz)) return [{ x: bx, z: bz }];
  const x0 = Math.floor(Math.max(Math.min(ax, bx) - margin, (ax + bx) / 2 - size / 2));
  const z0 = Math.floor(Math.max(Math.min(az, bz) - margin, (az + bz) / 2 - size / 2));
  const nx = Math.min(size, Math.ceil(Math.max(ax, bx) + margin) - x0);
  const nz = Math.min(size, Math.ceil(Math.max(az, bz) + margin) - z0);
  const cell = (x, z) => [Math.floor(x) - x0, Math.floor(z) - z0];
  const [sx, sz] = cell(ax, az);
  const [gx, gz] = cell(bx, bz);
  if (sx < 0 || sz < 0 || sx >= nx || sz >= nz) return null;
  const n = nx * nz;
  const g = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const known = new Uint8Array(n); // 1: free, 2: blocked
  const isFree = (i) => {
    if (!known[i]) known[i] = free(x0 + Math.floor(i / nz) + 0.5, z0 + (i % nz) + 0.5) ? 1 : 2;
    return known[i] === 1;
  };
  const h = (i) => Math.hypot(Math.floor(i / nz) - gx, (i % nz) - gz);
  // A binary heap of [f, i].
  const heap = [];
  const push = (f, i) => {
    heap.push([f, i]);
    for (let k = heap.length - 1; k > 0; ) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= heap[k][0]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ; ) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  const start = sx * nz + sz;
  g[start] = 0;
  push(h(start), start);
  let best = start, bestH = h(start), seen = 0, goal = -1;
  while (heap.length && seen < budget) {
    const [f, i] = pop();
    if (f > g[i] + h(i) + 1e-6) continue;
    seen++;
    const hi = h(i);
    if (hi < bestH) [best, bestH] = [i, hi];
    if (hi < 0.5) {
      goal = i;
      break;
    }
    const cx = Math.floor(i / nz), cz = i % nz;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const x = cx + dx, z = cz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        const j = x * nz + z;
        if (!isFree(j)) continue;
        if (dx && dz && (!isFree((cx + dx) * nz + cz) || !isFree(cx * nz + cz + dz))) continue; // no corner cut
        const ng = g[i] + (dx && dz ? Math.SQRT2 : 1);
        if (ng >= g[j]) continue;
        g[j] = ng;
        from[j] = i;
        push(ng + h(j), j);
      }
    }
  }
  const end = goal >= 0 ? goal : best;
  if (end === start) return null;
  const cells = [];
  for (let i = end; i !== start && i >= 0; i = from[i]) cells.push({ x: x0 + Math.floor(i / nz) + 0.5, z: z0 + (i % nz) + 0.5 });
  cells.reverse();
  if (goal >= 0 && free(bx, bz) && openWay(free, cells.at(-1).x, cells.at(-1).z, bx, bz)) cells.push({ x: bx, z: bz });
  // Straightened: from each point on, the furthest one the way to is open.
  const out = [];
  let cx = ax, cz = az;
  for (let k = 0; k < cells.length; ) {
    let far = k;
    for (let q = cells.length - 1; q > k; q--) {
      if (openWay(free, cx, cz, cells[q].x, cells[q].z)) {
        far = q;
        break;
      }
    }
    out.push(cells[far]);
    [cx, cz] = [cells[far].x, cells[far].z];
    k = far + 1;
  }
  return out;
}

/**
 * Where an officer for a player at (px, pz) comes in: a free spot (`ok`: room to stand, on the map, off the school
 * grounds, in no private home) between spawnMin and spawnMax m off with a way to the player; out of their sight
 * (`sees`) when one is found, else any. Null for none this time (asked again later).
 */
export function spawnSpot(px, pz, { ok, sees, free, budget = 6000, tries = 24, searches = OFFICER.spawnSearches }, rand = Math.random) {
  let fallback = null;
  for (let k = 0; k < tries && searches > 0; k++) {
    const a = rand() * Math.PI * 2;
    const r = OFFICER.spawnMin + rand() * (OFFICER.spawnMax - OFFICER.spawnMin);
    const x = px + Math.sin(a) * r, z = pz + Math.cos(a) * r;
    if (!ok(x, z)) continue;
    const hidden = !sees(x, z, px, pz);
    if (!hidden && fallback) continue;
    searches--;
    const path = findPath(free, x, z, px, pz, { budget });
    if (!path || Math.hypot(path.at(-1).x - px, path.at(-1).z - pz) > 6) continue;
    if (hidden) return { x, z };
    fallback = { x, z };
  }
  return fallback;
}

// ------------------------------------------------------------------ the officer's brain

/** A new officer at (x, y, z) for the player `target`, sent to where they were (`at`: { x, z }, the call it came on). */
export function newOfficer(x, y, z, target, now, at = null) {
  return {
    x, y, z, yaw: 0, pitch: 0, target, speed: 0, aim: false,
    path: null, pathAt: -Infinity, pathTo: null, lastSeen: at ? { x: at.x, z: at.z } : null, seeing: false, seenAt: -Infinity, lookAt: now,
    fireAt: 0, nextShot: 0, bornAt: now, tipAt: now, gs: GESTURE.holster, spotUntil: 0,
  };
}

/**
 * The officer's choice for its target `t` ({ x, y, z, alive, armed, hostile, onFoot, stillMs, hidden }):
 * 'shoot' when they fight on with a gun in hand, else 'arrest' (walk up and take them in).
 */
export const officerMode = (t) => (t.hostile && t.armed && t.onFoot ? 'shoot' : 'arrest');

/**
 * What an officer's figure does with its hands (shared/wire.mjs FLAG.gesture, net/officer.ts): its gun drawn (it fights),
 * holstered (it comes to take someone in), `spot` (it just saw them: a hand to the radio, the other arm pointing; as
 * GTA's cops call it in), `cuff` (it takes them in). Only how it looks; nothing is decided by it.
 */
export const GESTURE = Object.freeze({ drawn: 0, holster: 1, spot: 2, cuff: 3 });
/** ms the spotting gesture lasts. */
const SPOT_MS = 1800;

/** One step of officer `o` (stepBrain below), and the gesture its figure shows for it (`o.gs`, GESTURE). */
export function stepOfficer(o, t, env, now, dt, rand = Math.random) {
  const was = o.seeing;
  const did = stepBrain(o, t, env, now, dt, rand);
  const mode = t ? officerMode(t) : 'arrest';
  if (did === 'arrest') o.gs = GESTURE.cuff;
  else {
    if (o.seeing && !was && mode === 'arrest') o.spotUntil = now + SPOT_MS;
    o.gs = now < (o.spotUntil ?? 0) ? GESTURE.spot : mode === 'shoot' || o.aim ? GESTURE.drawn : GESTURE.holster;
  }
  return did;
}

/**
 * One step of officer `o` (ms `now`, s `dt`) for its target `t` (see officerMode; `hidden`: on the school grounds or
 * inside a home, out of every officer's sight and reach). `env`: { free(x, z): room to walk, solid(x, z): blocks the
 * view, ground(x, z): the ground's height, budget: squares a path search may look at (OFFICER.pathBudget) }. Returns what it did: 'arrest' (close enough to take them in now), 'shoot'
 * ({ miss }: a shot fired, missing or not), or nothing.
 */
function stepBrain(o, t, env, now, dt, rand) {
  o.speed = 0;
  if (!t || !t.alive) {
    o.aim = false;
    return null;
  }
  const dx = t.x - o.x, dz = t.z - o.z;
  const d = Math.hypot(dx, dz);
  if (now >= o.lookAt) {
    o.lookAt = now + OFFICER.lookMs;
    const was = o.seeing;
    o.seeing = !t.hidden && d <= OFFICER.see && seesWay(env.solid, o.x, o.z, t.x, t.z);
    if (o.seeing) {
      o.lastSeen = { x: t.x, z: t.z };
      o.seenAt = now;
      if (!was) o.fireAt = now + OFFICER.react;
    }
  }
  const mode = officerMode(t);
  // Taking them in: close, seen, on foot, and unarmed or standing still a moment.
  if (mode === 'arrest' && o.seeing && t.onFoot && d <= OFFICER.arrestRange && (!t.armed || t.stillMs >= OFFICER.stillMs)) {
    o.aim = false;
    o.yaw = Math.atan2(-dx, -dz);
    return 'arrest';
  }
  if (mode === 'shoot' && o.seeing && d <= OFFICER.shootRange) {
    o.aim = true;
    o.yaw = Math.atan2(-dx, -dz);
    o.pitch = Math.atan2(t.y + 1.1 - (o.y + 1.6), d);
    if (d > OFFICER.closeIn) walkTo(o, t.x, t.z, env, now, dt, false);
    if (now < o.fireAt || now < o.nextShot) return null;
    o.nextShot = now + OFFICER.fireMs * (0.85 + rand() * 0.3);
    return { miss: rand() < OFFICER.miss + Math.min(0.25, d / OFFICER.shootRange / 4) };
  }
  o.aim = false;
  o.pitch = 0;
  // To where they are (seen) or were last seen; at that spot, unseen, it waits and looks round.
  const goal = o.seeing ? t : o.lastSeen;
  if (!goal) return null;
  const stop = mode === 'arrest' ? 1.1 : OFFICER.closeIn;
  if (Math.hypot(goal.x - o.x, goal.z - o.z) <= (o.seeing ? stop : 1.5)) {
    if (o.seeing) o.yaw = Math.atan2(-dx, -dz);
    else if (!t.hidden && now - o.tipAt >= OFFICER.tipMs && Math.hypot(t.x - goal.x, t.z - goal.z) <= OFFICER.tipNear) {
      // Searching round the last known place: a rough tip where they are now.
      o.tipAt = now;
      const a = rand() * Math.PI * 2, r = rand() * OFFICER.tipBlur;
      o.lastSeen = { x: t.x + Math.sin(a) * r, z: t.z + Math.cos(a) * r };
    } else o.yaw += dt * 0.8; // looking round
    return null;
  }
  walkTo(o, goal.x, goal.z, env, now, dt, d > OFFICER.runFrom);
  return null;
}

/**
 * Officer `o` walks (or runs) towards (gx, gz) along a path worked out again every OFFICER.pathMs or when the goal moved.
 * No way found counts as a path until then too: it stands and waits (a search that finds nothing looks at the whole
 * budget, and every step it cost a phone 15 ms an officer).
 */
function walkTo(o, gx, gz, env, now, dt, run) {
  if (now - o.pathAt >= OFFICER.pathMs || !o.pathTo || Math.hypot(o.pathTo.x - gx, o.pathTo.z - gz) > 3) {
    o.path = findPath(env.free, o.x, o.z, gx, gz, env.budget ? { budget: env.budget } : undefined);
    o.pathAt = now;
    o.pathTo = { x: gx, z: gz };
  }
  if (!o.path?.length) return;
  let left = (run ? OFFICER.run : OFFICER.walk) * dt;
  while (left > 0 && o.path.length) {
    const p = o.path[0];
    const ex = p.x - o.x, ez = p.z - o.z;
    const e = Math.hypot(ex, ez);
    if (!o.aim && e > 0.01) o.yaw = Math.atan2(-ex, -ez);
    if (e <= left) {
      o.x = p.x;
      o.z = p.z;
      left -= e;
      o.path.shift();
    } else {
      // Along the path as found (its stretches are open at the grid's half-metre steps); it is found again every
      // OFFICER.pathMs, so something new in the way is walked round soon.
      o.x += (ex / e) * left;
      o.z += (ez / e) * left;
      left = 0;
    }
  }
  o.speed = (run ? OFFICER.run : OFFICER.walk);
  o.y = env.ground(o.x, o.z);
}
