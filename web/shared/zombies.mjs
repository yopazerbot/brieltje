// The Zombies party game, shared by the server (which runs it in multiplayer) and the browser
// (which runs it when you play alone): plain objects and plain functions, no three.js, no network.
//
// The players are one team round the house and the bungalow (shared/bounds.json `party`). Zombies
// come in waves from all over that area, out of sight, each wave bigger, a little faster and a
// little tougher than the last, with a break between them (breakAfter: a little longer each wave, to
// restock at the stall). In a wave they come in pulses, groups from two or three sides at once, with
// peaks and short rests between (Horde.plan); far off and out of sight they hurry. From wave 3 some of them are
// runners: as fast as you nearly, and fragile. A zombie goes for the nearest player who fights
// (Action or Paintball), round walls, fences, hedges and the parked cars, and into the houses after
// them: up their stairs, through their doors (a closed one it shoves open) and through a pane that
// was shot out; and up on the roofs, by ladders, over gutters and across the rope bridges (shared/lofts.mjs,
// shared/climbs.mjs; Horde.ride). A distance field over the grid (makeNav) is worked out from the players a few times a
// second, and each zombie steps downhill on it. Close by, with a clear way, it walks straight at
// them. Next to you it swipes (an attack you can step away from: the hit lands after a wind-up),
// never through a wall or a floor. Every fifth wave brings big ones, slow and tough, who pound the
// ground round them. Who stands where no zombie can reach (a roof, a car's roof) is warned, and out
// of the wave if they stay. From wave 4 a few keep their distance and throw stones (shared/stones.mjs), at whoever is up
// on a roof first.
//
// Who is down waits for the end of the wave; when every player who fights is down at once, the
// game is over (Horde.tick says so). The caller keeps the players' health and the messages.

import { CLIMB, courseOf, offLine, onCourse } from './climbs.mjs';
import { loftGrid } from './lofts.mjs';
import { airTime, blocksOf, meets, pathEnd, STONE, stoneAt, throwersOf, throwersUp, throwTo } from './stones.mjs';

/** The four kinds of regular zombie (web/public/models/zombies.glb), then the big one. */
export const VARIANTS = ['shirt', 'hoodie', 'overall', 'farmer'];
export const BIG = 4;
/** The runners are always the teen in the hoodie (so you know one from afar); the others walk. */
export const RUNNER = 1;
/** Who throws stones is always the one in the overall (a road worker: in an orange vest, a sack of cobbles on its back). */
export const HURLER = 2;
/** A chosen wave stays within practical integer sizes; normal progression is unchanged. */
export const MAX_ADMIN_WAVE = 9999;
const WALKERS = [0, 2, 3];

export const ZOMBIE = {
  /** m: the side of a square of the grid outdoors, and in the houses */
  cell: 0.5,
  fine: 0.25,
  /** ms: the first wave comes after this, the next ones after BREAK, a breakStep longer for each wave beaten, breakMax at most (breakAfter) */
  firstBreak: 8000,
  break: 15000,
  breakStep: 1000,
  breakMax: 25000,
  /** The most up at once with up to `crowd` players who fight (aliveCap); a big group has its own (crowdMax) */
  maxAlive: 30,
  /**
   * A big group (a game night: up to 30 in one game, up to 20 a room in the duel). Thirty guns beat the zombies far
   * faster than eight, so past `crowd` players who fight each one more adds as much again as each of the first eight
   * did, as the big co-op games scale a wave's total and its flow with the players rather than the zombies' health
   * (tools/dev/horde_sim.mjs measured it): `crowdWave` to the wave's size (waveSize, as each of the first eight adds
   * 0.4), `crowdCap` to the most up at once (aliveCap: 30 for eight, never past `crowdMax`, which the page's figures and
   * the ticks' bytes set), `crowdPulse` zombies to each pulse (on top of pulsePer), a share `crowdGap` less time between
   * the pulses of a peak (pulseGap, never under gapLeast of it); the zombies of a pulse come out `crowdStagger` ms apart
   * (stagger); a big one has a share `crowdBig` more health a player, so thirty take as long to beat it as eight do.
   * Up to `crowd` players none of this counts: the horde is the same as it was.
   */
  crowd: 8,
  crowdWave: 0.4,
  crowdCap: 1.5,
  crowdMax: 45,
  crowdPulse: 0.15,
  crowdGap: 0.03,
  crowdStagger: 100,
  crowdBig: 0.125,
  /** m: a zombie's half width (they keep this far apart); the big one's */
  radius: 0.35,
  bigRadius: 0.8,
  /** m: from this close (middle to middle) a zombie swipes, and the swipe reaches this far when it lands */
  attackFrom: 1.15,
  reach: 1.55,
  bigFrom: 2.1,
  bigReach: 3.4,
  /** ms: from the start of a swipe (or a pound) to its hit, and to its end */
  impact: 450,
  attackMs: 900,
  bigImpact: 800,
  bigAttackMs: 1500,
  /** ms between two swipes of one zombie; a player hit can't be hit again this soon */
  swipeEvery: 1300,
  bigEvery: 2600,
  shield: 400,
  /** ms a hit zombie staggers; a fallen one lies this long before it is gone */
  hurtMs: 350,
  /**
   * ms after a stagger that a lighter hit doesn't stagger it again: it comes on through the bullets, where steady fire
   * used to hold it on the spot for good. A hit of `heavy` health or more (a head shot, a shotgun close by) always does,
   * the big one only from one and only once in `bigSteady` ms.
   */
  steadyMs: 550,
  heavy: 60,
  bigSteady: 2600,
  /**
   * The lunge: from wave `lungeFrom` one walker in `lungeOf` that has you straight ahead between `lungeNear` m checks
   * itself for `lungeWind` ms, then comes at you at `lungeSpeed` m/s for `lungeMs`; again after `lungeEvery` ms. Any hit
   * breaks it off. You outrun it, and a step aside does too.
   */
  lungeFrom: 4,
  lungeOf: 3,
  lungeNear: [1.7, 4.2],
  lungeWind: 320,
  lungeMs: 800,
  lungeSpeed: 3.1,
  lungeEvery: 6000,
  downMs: 3000,
  /** m: closer than this, with a clear way, a zombie walks straight at you */
  straight: 7,
  /**
   * Gunfire draws them. m: how far each gun is heard (the pistol is the quiet one, the laser rifle's zap quieter); a
   * zombie that hears a shot walks `alert` times its pace for `alertMs`, and for that long the shooter counts as nearer
   * than they are (`loud` of the distance) when it chooses between players close by.
   */
  hear: { pistol: 12, rifle: 22, shotgun: 30, sniper: 45, bazooka: 55, grenade: 45, turret: 0, laser: 8 },
  alert: 1.18,
  alertMs: 4000,
  loud: 0.6,
  /** A zombie shot in the legs limps on at this share of its pace, for good */
  lame: 0.6,
  /** m along the way: the distance field reaches this far round the players */
  fieldReach: 110,
  /** ms between two distance fields */
  fieldEvery: 500,
  /** ms a zombie may be past every field (no way to the players) before it comes out afresh where the field reaches (Horde.rehome) */
  lostMs: 6000,
  /**
   * m: a zombie comes out at least this far from every player, best from about `spawnBest` to `spawnFar`, never past
   * `spawnMax` (unless nowhere nearer will do), out of the sight of everyone within `sightCut`
   */
  spawnMin: 13,
  spawnBest: 15,
  spawnFar: 30,
  spawnMax: 44,
  sightCut: 50,
  /**
   * Where they come out, varied (Yoshi, 11 Dec 2026: "Zombies should spawn on more random and diverse locations"):
   * a spot within `recentNear` m of the last `recentKeep` places weighs `recentWeight` as much; each 8 m square weighs
   * less the more often zombies came out there in this game (1 / (1 + `wornWeight` x its count), the counts halved
   * each wave); a side's group spreads `groupSpread` to `groupSpreadMax` m round its first; and a share `stray` of a
   * pulse's zombies (not its first, nor a big one) comes alone, from a place of its own, as a straggler does.
   */
  recentKeep: 8,
  recentNear: 9,
  recentWeight: 0.04,
  wornWeight: 0.6,
  stray: 0.15,
  /**
   * The horde's pacing in a wave (Horde.plan, Horde.spawn), as a director in the big co-op games paces theirs: the wave
   * comes in pulses, groups that come out at once from one to three sides round the players. A pulse brings `pulse`
   * zombies and `pulsePer` more a player who fights, a share `pulseGrow` more each wave after the first (each pulse a
   * quarter more or less, by the wave's dice). In a peak of `peak` pulses (the least and the most) one follows the other
   * `pulseGap` ms on (the least and the most; a share `gapShrink` less each wave after the first, down to `gapLeast` of
   * it, as the zombies came quicker each wave before the pulses; sooner when the last is beaten); then a short rest: nothing new until at
   * most `calm` zombies stand (and `calmPer` a player), and then `rest` ms more, or `restMax` ms after the peak however
   * many still stand. The big ones come as an event, from a side each with an escort, after a rest, once `bigAt` of the
   * wave is out.
   */
  pulse: 3,
  pulsePer: 0.7,
  pulseGrow: 0.1,
  pulseGap: [3500, 6500],
  gapShrink: 0.05,
  gapLeast: 0.45,
  peak: [2, 3],
  calm: 1,
  calmPer: 0.3,
  rest: 1500,
  restMax: 20000,
  bigAt: 0.6,
  /** ms between two zombies of a pulse coming out; m round the first of a side's group that the rest of it comes out in */
  stagger: 200,
  groupSpread: 6,
  groupSpreadMax: 12,
  /** Two sides of one pulse are at least a quarter turn apart round the players (the cosine of the angle between them at most this) */
  flank: 0.2,
  /**
   * m/s: a zombie further than `hurryFrom` m along the way from every player and out of everyone's sight (as far as
   * `sightFar` m) walks at least this fast, the big one `bigHurry`, so a group doesn't trickle in round the houses. In
   * sight it walks at its own pace again.
   */
  hurry: 2.1,
  bigHurry: 1.3,
  hurryFrom: 12,
  sightFar: 60,
  /** Runners: from this wave, this share of the wave (a little more each wave, at most `runMax`) */
  runFrom: 3,
  runShare: 0.12,
  runGrow: 0.02,
  runMax: 0.3,
  /** m/s: a runner's pace (a player runs 3.5) */
  runSpeed: 3.0,
  runTop: 3.4,
  /**
   * Waves with a character of their own (waveKind), between the plain ones and the fifth ones with the big zombies.
   * The rush: runners only, `rushSize` of the wave's number, in few and large groups (`rushPulse` times a pulse) from all
   * sides with a quiet after each. The fog: it closes in on the page (src/world/zombieFog.ts), `fogSize` of the number,
   * and they come out nearer, out of the grey: from beyond `fogSight` m nobody sees them come up. Who still stands when
   * one of these is beaten is whole again (server/zombies.mjs, main.ts).
   */
  rushFrom: 7,
  rushSize: 0.55,
  rushPulse: 1.5,
  fogFrom: 9,
  fogSize: 0.8,
  fogSight: 24,
  /**
   * The late waves get steadily harder (Yoshi, 12 Dec 2026: two players reached wave 26, "think about making zombies
   * progressively harder"). Up to wave `lateFrom` nothing changes. Each wave past it (`late`, 1 for the wave after)
   * adds, as the big co-op games ramp a long game (more of them and quicker, then tougher and more of the hard kinds):
   * `lateSize` x late² to the 3 + 2n of the wave's size (waveSize), a share `lateHp` of health (zombieStats, the big
   * ones too), `lateHit` to a swipe (at most `lateHitMax` on top of its 25), a share `lateRun` more runners (up to
   * `lateRunMax` of the wave), `lateCap` to the most up at once (at most `lateCapMax` more; never past crowdMax), and
   * pulses a share `lateGap` sooner than gapLeast (never under `lateGapLeast`). From wave `lateBigFrom` every other wave
   * between the fifth ones brings one big one (bigOf). A swipe still winds up and lands from where it did: what kills
   * late is the press of them, never one blow.
   */
  lateFrom: 10,
  lateSize: 0.05,
  lateHp: 0.04,
  lateHit: 0.5,
  lateHitMax: 10,
  lateRun: 0.01,
  lateRunMax: 0.45,
  lateCap: 0.5,
  lateCapMax: 6,
  lateGap: 0.015,
  lateGapLeast: 0.3,
  lateBigFrom: 15,
  /**
   * ms: out of every zombie's reach this long, a player is warned; this much longer, out of the wave. On a single rope or
   * the cable (the horde goes down and round) `ropeWarn`: over the longest of them and some, and whoever stops on one
   * loses their balance long before (src/roofs/rope.ts).
   */
  perchWarn: 2000,
  ropeWarn: 26000,
  perchMs: 10000,
  /** ms: a door a zombie shoved counts as open this long (until the server's own word is back) */
  shoveMs: 1500,
  /** ms a zombie stands at a closed door, shoving it */
  shoveFor: 600,
  /**
   * On a stair a zombie goes at this share of its pace, up or down (Yoshi, 7 Nov 2026: the café's stairs are a
   * chokepoint, not a safe spot): it climbs clumsily. A riser is where its feet rise or fall at once by 10 cm or more,
   * or more than `steep` m a m; it stays slow `climbMs` after each (to the next riser).
   */
  climb: 0.55,
  steep: 0.35,
  climbMs: 700,
  /**
   * On a ladder, over a gutter, across a bridge (shared/climbs.mjs): a zombie of `mountPace` m/s takes the time given there, a
   * quicker one less, the least and most in `mountRate`; its hands lie long on a low edge too with a player within
   * `mountNear` m of its top. It gets on within `mountFrom` m of its foot, and once it is one
   * of those waiting there (`queueFrom` m) it stays in that line, unless the way round is `roundBy` m shorter than what
   * is before it there: then it goes round, and for `roundMs` the line counts as long as it was with it. The rest of the horde counts
   * who is on it and before it, and goes round where that is quicker. One that fell off gets up after `fallMs`.
   */
  mountPace: 1.2,
  mountRate: [0.75, 1.5],
  mountFrom: 0.45,
  mountNear: 5,
  queueFrom: 3.2,
  wayPace: 1.3,
  roundBy: 3,
  roundMs: 15000,
  fallMs: 900,
};

/** In the grids' unit (UNIT m): a step straight, one diagonal, and one more next to a wall. */
const UNIT = 0.125;
const INF = 0xffff;
/** m: the most a zombie steps up or down from one square to the next (as a player: two stair risers) */
const STEP = 0.5;
/** m: what stands lower than this on a floor doesn't close its square (the next step of a stair) */
const LOW = 0.3;
/** m of room a zombie needs over a floor */
const HEAD = 1.75;
/** m: the unit of how high the things that block sight are (nav.sees) */
const OVER = 0.25;
/** A climb (shared/climbs.mjs) in the grid's units: so many for each s it takes, as far as a zombie walks meanwhile, and at most this many */
const PER_S = ZOMBIE.wayPace / UNIT;
/** Squares of floor at a climb's end up to which there is no room to wait on it */
const LANDING = 8;
const WAY_MOST = 500;
/** m: a player this far above or below a zombie's feet is within its swipe (not on a roof, nor a floor below) */
const LEVEL_LO = -0.6;
const LEVEL_HI = 2.1;
/** The glass in door leaves is numbered from here, after the house's own blocks (src/world/doors.ts DOOR_GLASS). */
const DOOR_GLASS = 3000;

/** Whether (x, z) is inside the outline `ring` ([x, z] points). */
function inside(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Even-odd across an outline and its holes (a floor with its stairwell cut out), as the page's collision. */
function insideRings(x, z, rings) {
  let hit = false;
  for (const ring of rings) if (inside(x, z, ring)) hit = !hit;
  return hit;
}

/**
 * The squares of a grid (origin ox, oz; side cs) whose middle is inside `rings` (even-odd, as
 * insideRings), row by row: fn(i, j) for each, i in [i0, i1] and j in [j0, j1]. Each row's crossings
 * with the outline are found once, so a big lawn costs its edges per row, not its edges per square.
 */
const xs = [];
function scan(rings, ox, oz, cs, i0, i1, j0, j1, fn) {
  for (let j = j0; j <= j1; j++) {
    const z = oz + (j + 0.5) * cs;
    xs.length = 0;
    for (const ring of rings) {
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const za = ring[a][1], zb = ring[b][1];
        if (za > z !== zb > z) xs.push(((ring[b][0] - ring[a][0]) * (z - za)) / (zb - za) + ring[a][0]);
      }
    }
    if (xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const a = Math.max(i0, Math.ceil((xs[q] - ox) / cs - 0.5));
      const b = Math.min(i1, Math.ceil((xs[q + 1] - ox) / cs - 0.5) - 1);
      for (let i = a; i <= b; i++) fn(i, j);
    }
  }
}

/** Whether segments a-b and c-d cross. */
function crosses(ax, az, bx, bz, cx, cz, dx, dz) {
  const s = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return s(cx, cz, dx, dz, ax, az) * s(cx, cz, dx, dz, bx, bz) < 0 && s(ax, az, bx, bz, cx, cz) * s(ax, az, bx, bz, dx, dz) < 0;
}

/** How many waves wave `n` is past ZOMBIE.lateFrom (0 up to it, and for anything not a number): what the late waves' rules go by. */
export function lateOf(n) {
  return n > ZOMBIE.lateFrom ? n - ZOMBIE.lateFrom : 0;
}

/**
 * How many zombies wave `n` (1, 2 ...) brings with `players` who fight: 3 + 2n (and ZOMBIE.lateSize x late² past
 * lateFrom: 4 more in wave 19, 13 more in wave 26), times 1 for one player, 2.2 for four, 3.8 for eight; past eight
 * ZOMBIE.crowdWave more a player (7 for sixteen, 12.6 for thirty). The big ones come on top (bigOf).
 */
export function waveSize(n, players) {
  const p = Math.max(1, players);
  const late = lateOf(n);
  return Math.round((3 + 2 * n + ZOMBIE.lateSize * late * late) * (0.6 + 0.4 * Math.min(p, ZOMBIE.crowd) + ZOMBIE.crowdWave * Math.max(0, p - ZOMBIE.crowd)));
}

/** What kind of wave `n` is: 'big' (every fifth), 'rush' (7, 12, 17 ...), 'fog' (9, 14, 19 ...) or 'plain'. By its number alone: everyone knows it, and both rooms of a duel get the same. */
export function waveKind(n) {
  if (!(n >= 1)) return 'plain';
  if (n % 5 === 0) return 'big';
  if (n >= ZOMBIE.rushFrom && n % 5 === 2) return 'rush';
  if (n >= ZOMBIE.fogFrom && n % 5 === 4) return 'fog';
  return 'plain';
}

/** Regular zombies wave `n` really brings: a plain wave's number (waveSize), fewer in a rush and in the fog. */
export function waveCount(n, players) {
  const size = waveSize(n, players);
  const kind = waveKind(n);
  return kind === 'rush' ? Math.max(4, Math.round(size * ZOMBIE.rushSize)) : kind === 'fog' ? Math.round(size * ZOMBIE.fogSize) : size;
}

/** Big zombies in wave `n`: one every fifth wave, two every tenth, at most three; from ZOMBIE.lateBigFrom one in every other wave between (17, 19, 21 ...). */
export function bigOf(n) {
  if (n % 5 === 0) return Math.min(3, n / 5);
  return n >= ZOMBIE.lateBigFrom && n % 2 === 1 ? 1 : 0;
}

/**
 * Runners among the `size` regular zombies of wave `n`: none before ZOMBIE.runFrom, then 12% growing 2% a wave to 30%
 * (at least one); past lateFrom lateRun more a wave, up to lateRunMax (45%, from wave 25).
 */
export function runnersOf(n, size) {
  if (n < ZOMBIE.runFrom || size < 1) return 0;
  const share = Math.min(ZOMBIE.lateRunMax, ZOMBIE.runMax + ZOMBIE.lateRun * lateOf(n), ZOMBIE.runShare + ZOMBIE.runGrow * (n - ZOMBIE.runFrom));
  return Math.min(size, Math.max(1, Math.round(size * share)));
}

/**
 * The most up at once: 11 alone, 20 for four, 30 for eight; past eight (ZOMBIE.crowd) crowdCap more a player, up to
 * crowdMax. In wave `wave` past lateFrom lateCap more a wave (rounded down, at most lateCapMax), never past crowdMax.
 */
export function aliveCap(players, wave = 0) {
  const p = Math.max(1, players);
  const more = Math.min(ZOMBIE.lateCapMax, Math.floor(ZOMBIE.lateCap * lateOf(wave)));
  if (p <= ZOMBIE.crowd) return Math.min(ZOMBIE.maxAlive, 8 + 3 * p) + more;
  return Math.min(ZOMBIE.crowdMax, Math.round(aliveCap(ZOMBIE.crowd) + ZOMBIE.crowdCap * (p - ZOMBIE.crowd)) + more);
}

/** How many more than ZOMBIE.crowd players fight (0 up to it): what the big group's rules go by. */
function past(players) {
  return Math.max(0, players - ZOMBIE.crowd);
}

/**
 * A zombie of wave `n`: how fast it walks (m/s: half the 1.4 of walking at first, about it by wave 13,
 * never as fast as the 3.5 of running; their walk clip's own pace is about 0.45 and their lurch's
 * about 0.95, so the walk is never played much faster than it was made), its health and its swipe.
 * The big one is slower, eight times as tough and hits much harder. A runner sprints at 3.0 to 3.4
 * (you just outrun one in a straight line) with half the health. `jitter` (0..1) spreads their speeds.
 * Past ZOMBIE.lateFrom each wave adds a share lateHp to everyone's health (1.4 times in wave 20, 1.64 in wave 26) and
 * lateHit to a swipe, at most lateHitMax (the big one's pound too).
 */
export function zombieStats(n, big, jitter = 0.5, runner = false) {
  const k = n - 1;
  const late = lateOf(n);
  const tough = 1 + ZOMBIE.lateHp * late;
  const more = Math.min(ZOMBIE.lateHitMax, Math.round(ZOMBIE.lateHit * late));
  if (big) return { speed: Math.min(1.2, 0.6 + 0.03 * k), hp: Math.round(8 * (50 + 12 * k) * tough), damage: 30 + more };
  const damage = Math.min(25, 10 + k) + more;
  if (runner) return { speed: Math.min(ZOMBIE.runTop, ZOMBIE.runSpeed + 0.02 * Math.max(0, n - ZOMBIE.runFrom) + 0.2 * jitter), hp: Math.round(((50 + 12 * k) / 2) * tough), damage };
  return { speed: Math.min(2.3, 0.65 + 0.06 * k) * (0.9 + 0.2 * jitter), hp: Math.round((50 + 12 * k) * tough), damage };
}

/**
 * ms of the break after wave `n` is beaten, to restock at the stall: 15 s plus a second for each wave
 * beaten (16 s after wave 1, 20 s after wave 5), 25 s from wave 10 on. Before wave 1 (`n` 0, or
 * anything not a wave) the first break, 8 s. Always between firstBreak and breakMax.
 */
export function breakAfter(n) {
  if (!(n >= 1)) return ZOMBIE.firstBreak; // 0, negative, NaN, not a number
  return Math.min(ZOMBIE.breakMax, ZOMBIE.break + ZOMBIE.breakStep * Math.floor(n));
}

/**
 * Where the houses' own grids lie: round the main house (with its outside stair and roof terrace)
 * and round the bungalow, `pad` m wider. In them zombies walk every floor (makeNav).
 */
export function houseAreas(prisms, pad = 1) {
  const groups = { house: [], bungalow: [] };
  for (const p of prisms) {
    if (typeof p.n !== 'string') continue;
    if (p.n === 'ground floor' || p.n === 'roof terrace' || /^outside stair/.test(p.n)) groups.house.push(p);
    else if (/\(old house\)$/.test(p.n) && !/^driveway/i.test(p.n)) groups.bungalow.push(p);
  }
  return Object.values(groups).filter((g) => g.length).map((g) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of g) for (const [x, z] of p.p[0]) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  });
}

/** Each block's outline box and middle, `out` [minX, maxX, minZ, maxZ, middle x, middle z] per block. */
function boxesOf(prisms) {
  const out = new Float64Array(prisms.length * 6);
  for (let pi = 0; pi < prisms.length; pi++) {
    const ring = prisms[pi].p?.[0];
    if (!ring || ring.length < 2) {
      out.fill(NaN, pi * 6, pi * 6 + 6);
      continue;
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, sx = 0, sz = 0;
    for (const [x, z] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      sx += x;
      sz += z;
    }
    out.set([minX, maxX, minZ, maxZ, sx / ring.length, sz / ring.length], pi * 6);
  }
  return out;
}

/** The houses' grids (makeNav): their areas on the outdoor grid's lines, a column per FINE m square. */
class HouseGrid {
  constructor(areas, x0, z0, nx, nz) {
    const C = ZOMBIE.cell;
    this.F = ZOMBIE.fine;
    this.areas = areas.map((a) => {
      const i0 = Math.max(2, Math.floor((a.minX - x0) / C)), i1 = Math.min(nx - 2, Math.ceil((a.maxX - x0) / C));
      const j0 = Math.max(2, Math.floor((a.minZ - z0) / C)), j1 = Math.min(nz - 2, Math.ceil((a.maxZ - z0) / C));
      return { i0, i1, j0, j1, ax: x0 + i0 * C, az: z0 + j0 * C, bx: x0 + i1 * C, bz: z0 + j1 * C, ncx: (i1 - i0) * 2, ncz: (j1 - j0) * 2, colBase: 0 };
    }).filter((A) => A.ncx > 0 && A.ncz > 0);
    let cols = 0;
    for (const A of this.areas) {
      A.colBase = cols;
      cols += A.ncx * A.ncz;
    }
    this.cols = cols;
    this.colArea = new Int32Array(cols);
    this.areas.forEach((A, a) => this.colArea.fill(a, A.colBase, A.colBase + A.ncx * A.ncz));
  }

  areaAt(x, z) {
    for (const A of this.areas) if (x >= A.ax && x < A.bx && z >= A.az && z < A.bz) return A;
    return null;
  }

  /** Whether the outline box lies wholly in one area. */
  holds(minX, maxX, minZ, maxZ) {
    for (const A of this.areas) if (minX >= A.ax && maxX <= A.bx && minZ >= A.az && maxZ <= A.bz) return true;
    return false;
  }

  /** The column at (x, z), or -1. */
  colAt(x, z) {
    const A = this.areaAt(x, z);
    if (!A) return -1;
    return A.colBase + Math.min(A.ncx - 1, Math.floor((x - A.ax) / this.F)) * A.ncz + Math.min(A.ncz - 1, Math.floor((z - A.az) / this.F));
  }

  colX(c) {
    const A = this.areas[this.colArea[c]];
    return A.ax + (Math.floor((c - A.colBase) / A.ncz) + 0.5) * this.F;
  }

  colZ(c) {
    const A = this.areas[this.colArea[c]];
    return A.az + (((c - A.colBase) % A.ncz) + 0.5) * this.F;
  }
}

/**
 * The outdoor grid's marks (makeNav): every block standing 0.4 to 2.2 m over the ground closes the
 * squares it stands in (`g.block`), and those over 1.6 m (glass aside) block sight (`g.tall`).
 * Blocks wholly in a house's grid are left to it.
 */
function markOutdoors(prisms, bb, glassy, housed, height, g) {
  const C = ZOMBIE.cell;
  const { x0, z0, nx, nz, block, tall, over } = g;
  const cellAt = (x, z) => {
    const i = Math.floor((x - x0) / C);
    const j = Math.floor((z - z0) / C);
    return i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 ? -1 : i * nz + j;
  };
  const mark = (k, high) => {
    if (k < 0) return;
    block[k] = 1;
    if (!high) return;
    tall[k] = 1;
    if (high > over[k]) over[k] = high;
  };
  for (let pi = 0; pi < prisms.length; pi++) {
    if (housed[pi]) continue;
    const o = pi * 6;
    const minX = bb[o], maxX = bb[o + 1], minZ = bb[o + 2], maxZ = bb[o + 3];
    if (!(maxX >= x0 && minX <= x0 + nx * C && maxZ >= z0 && minZ <= z0 + nz * C)) continue;
    const p = prisms[pi];
    // Heights over the ground: a draped block (a hedge, a fence: `d`) follows the relief, a house stands at its middle's.
    const lift = p.d ? 0 : height(bb[o + 4], bb[o + 5]);
    if (p.y1 - lift < 0.4 || p.y0 - lift > 2.2) continue;
    const high = !glassy[pi] && p.y1 - lift > 1.6 ? Math.min(255, Math.ceil((p.y1 - lift) / OVER)) : 0;
    const i0 = Math.max(1, Math.floor((minX - x0) / C)), i1 = Math.min(nx - 2, Math.floor((maxX - x0) / C));
    const j0 = Math.max(1, Math.floor((minZ - z0) / C)), j1 = Math.min(nz - 2, Math.floor((maxZ - z0) / C));
    scan(p.p, x0, z0, C, i0, i1, j0, j1, (i, j) => mark(i * nz + j, high));
    // Its sides, every quarter of a square: a thin fence has no square's middle inside it.
    for (const r of p.p) {
      for (let a = 0; a < r.length; a++) {
        const ax = r[a][0], az = r[a][1];
        const b = r[(a + 1) % r.length];
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - ax, b[1] - az) / (C / 4)));
        for (let s = 0; s <= steps; s++) mark(cellAt(ax + ((b[0] - ax) * s) / steps, az + ((b[1] - az) * s) / steps), high);
      }
    }
  }
}

/** The cars (makeNav `boxes`) close the outdoor squares under them, with 15 cm round. */
function markCars(boxes, g) {
  const C = ZOMBIE.cell;
  const { x0, z0, nx, nz, block } = g;
  for (const b of boxes) {
    const r = Math.hypot(b.halfL, b.halfW) + C;
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw); // the game's yaw: forward is -z at 0 (shared/parking.mjs)
    for (let x = b.x - r; x <= b.x + r; x += C / 2) {
      for (let z = b.z - r; z <= b.z + r; z += C / 2) {
        const dx = x - b.x, dz = z - b.z;
        const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C);
        if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1) continue;
        if (Math.abs(dx * fx + dz * fz) <= b.halfL + 0.15 && Math.abs(dx * -fz + dz * fx) <= b.halfW + 0.15) block[i * nz + j] = 1;
      }
    }
  }
}

/** Outdoor squares next to a closed one (not one in a house's grid): a step onto them costs more, so the way keeps off walls. */
function markNear(block, boxed, near, nx, nz) {
  const ring = [nz - 1, nz, nz + 1, -nz - 1, -nz, -nz + 1, -1, 1];
  for (let i = 1; i < nx - 1; i++) {
    for (let j = 1, k = i * nz + 1; j < nz - 1; j++, k++) {
      if (block[k] || boxed[k]) continue;
      for (let s = 0; s < 8; s++) {
        const q = k + ring[s];
        if (block[q] && !boxed[q]) {
          near[k] = 1;
          break;
        }
      }
    }
  }
}

/**
 * What stands in each column of the houses' grids (makeNav): per column a flat list of
 * [y0, y1, pane, block (-1 a door's leaf), whole (its middle is inside)] in the world's heights (a
 * draped block follows the relief). Every block, whatever its height: floors, stairs, walls, roofs;
 * then the doors' leaves where they stand shut (alone all of them, together only the fixed halves).
 */
function houseColumns(prisms, bb, glassy, panes, doors, shut, H, height) {
  const F = ZOMBIE.fine;
  const ivs = Array.from({ length: H.cols }, () => []);
  const seen = new Int32Array(H.cols).fill(-1);
  let id = 0;
  const putIn = (c, lifted, pi, pane, y0, y1, whole) => {
    if (c < 0 || seen[c] === id) return;
    seen[c] = id;
    const lift = lifted ? height(H.colX(c), H.colZ(c)) : 0;
    ivs[c].push(y0 + lift, y1 + lift, pane, pi, whole);
  };
  for (let pi = 0; pi < prisms.length; pi++) {
    const o = pi * 6;
    const minX = bb[o], maxX = bb[o + 1], minZ = bb[o + 2], maxZ = bb[o + 3];
    if (!(minX === minX)) continue; // no outline
    const p = prisms[pi];
    const pane = glassy[pi] && pi < panes && p.m === 'glass' ? (Number.isInteger(p.glass) ? p.glass : pi) : -1; // its number: `glass`, else its place in the data
    for (const A of H.areas) {
      if (maxX < A.ax || minX > A.bx || maxZ < A.az || minZ > A.bz) continue;
      id++;
      const i0 = Math.max(0, Math.floor((minX - A.ax) / F)), i1 = Math.min(A.ncx - 1, Math.floor((maxX - A.ax) / F));
      const j0 = Math.max(0, Math.floor((minZ - A.az) / F)), j1 = Math.min(A.ncz - 1, Math.floor((maxZ - A.az) / F));
      scan(p.p, A.ax, A.az, F, i0, i1, j0, j1, (i, j) => putIn(A.colBase + i * A.ncz + j, !!p.d, pi, pane, p.y0, p.y1, 1));
      for (const r of p.p) {
        for (let a = 0; a < r.length; a++) {
          const ax = r[a][0], az = r[a][1];
          const b = r[(a + 1) % r.length];
          if (Math.max(ax, b[0]) < A.ax || Math.min(ax, b[0]) > A.bx || Math.max(az, b[1]) < A.az || Math.min(az, b[1]) > A.bz) continue;
          const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - ax, b[1] - az) / (F / 2)));
          for (let s = 0; s <= steps; s++) putIn(H.colAt(ax + ((b[0] - ax) * s) / steps, az + ((b[1] - az) * s) / steps), !!p.d, pi, pane, p.y0, p.y1, 0);
        }
      }
    }
  }
  let doorGlass = DOOR_GLASS;
  for (const d of doors) {
    for (const panel of d.panels ?? []) {
      const pane = panel.glass ? (Number.isInteger(panel.glassNo) ? panel.glassNo : doorGlass++) : -1;
      const moves = (panel.slide && (panel.slide[0] || panel.slide[1])) || panel.swing;
      if (!shut && moves) continue;
      const [ax, az] = panel.a;
      const [bx, bz] = panel.b;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const ox = (-(bz - az) / len) * (panel.offset ?? 0), oz = ((bx - ax) / len) * (panel.offset ?? 0);
      id++;
      const steps = Math.max(1, Math.ceil(len / (F / 4)));
      for (let s = 0; s <= steps; s++) putIn(H.colAt(ax + ox + ((bx - ax) * s) / steps, az + oz + ((bz - az) * s) / steps), false, -1, pane, d.y0, d.y1, 0);
    }
  }
  return ivs;
}

/**
 * The houses' floors (makeNav): per column, each top (and the ground) with HEAD of room over it, the
 * higher of two within LOW (a step on a floor: the step's top). A pane in a floor's room closes it
 * while whole (`blk`). Also each column's blocks (for a swipe's way), and the outdoor squares a wall
 * at eye height stands in (`tall`: sight).
 */
function houseFloors(ivs, H, ground, glassy, markTall) {
  const fy = [];
  const fcol = [];
  const fblk = [];
  const colStart = new Int32Array(H.cols + 1);
  const colPrStart = new Int32Array(H.cols + 1);
  const colPr = [];
  const cand = new Float64Array(256);
  const okH = new Float64Array(256);
  const okB = [];
  const NONE = [];
  for (let c = 0; c < H.cols; c++) {
    colStart[c] = fy.length;
    colPrStart[c] = colPr.length;
    const L = ivs[c];
    const g = ground(H.colX(c), H.colZ(c));
    if (!L.length) {
      fy.push(g);
      fcol.push(c);
      fblk.push(NONE);
      continue;
    }
    let nc = 0;
    cand[nc++] = g;
    let eye = false;
    for (let q = 0; q < L.length; q += 5) {
      const pi = L[q + 3];
      if (pi >= 0) {
        colPr.push(pi);
        if (!eye && L[q] < g + 1.2 && L[q + 1] > g + 1.6 && !glassy[pi]) eye = true;
      }
      if (L[q + 4] && L[q + 2] < 0 && nc < 256) cand[nc++] = L[q + 1];
    }
    if (eye) markTall(c);
    for (let a = 1; a < nc; a++) {
      for (let b = a; b > 0 && cand[b - 1] > cand[b]; b--) {
        const t = cand[b - 1];
        cand[b - 1] = cand[b];
        cand[b] = t;
      }
    }
    let nok = 0;
    for (let a = 0; a < nc; a++) {
      const h = cand[a];
      if (a && h - cand[a - 1] < 0.01) continue;
      let open = true;
      let blk = NONE;
      for (let q = 0; q < L.length; q += 5) {
        if (L[q + 1] <= h + LOW || L[q] >= h + HEAD) continue;
        if (L[q + 2] < 0) {
          open = false;
          break;
        }
        if (!blk.includes(L[q + 2])) blk = [...blk, L[q + 2]];
      }
      if (!open) continue;
      okH[nok] = h;
      okB[nok++] = blk;
    }
    for (let a = 0; a < nok; a++) {
      if (a + 1 < nok && okH[a + 1] - okH[a] <= LOW) continue;
      fy.push(okH[a]);
      fcol.push(c);
      fblk.push(okB[a]);
    }
  }
  colStart[H.cols] = fy.length;
  colPrStart[H.cols] = colPr.length;
  return { FY: Float32Array.from(fy), FCOL: Int32Array.from(fcol), fblk, colStart, colPrStart, COLPR: Int32Array.from(colPr) };
}

/**
 * The houses' floors joined (makeNav): to the next square's floor within STEP (a diagonal only with
 * both squares beside it holding a floor too, and no glass in any of them), and to the outdoor
 * square past their grid's edge when its ground is within STEP. Floor v's links are
 * ADJ[adjStart[v] .. adjStart[v + 1]] (nodes: outdoors < n, the houses' n + floor), with their costs.
 */
function houseLinks(fl, H, n, g, ground) {
  const F = ZOMBIE.fine;
  const C = ZOMBIE.cell;
  const { FY, FCOL, fblk, colStart } = fl;
  const m = FY.length;
  const { x0, z0, nx, nz, block } = g;
  const floorIn = (c, h) => {
    let best = -1;
    let bd = STEP;
    for (let v = colStart[c]; v < colStart[c + 1]; v++) {
      const d = Math.abs(FY[v] - h);
      if (d <= bd) {
        best = v;
        bd = d;
      }
    }
    return best;
  };
  const DI = [1, -1, 0, 0, 1, 1, -1, -1];
  const DJ = [0, 0, 1, -1, 1, -1, 1, -1];
  const adjStart = new Int32Array(m + 1);
  const ADJ = new Int32Array(m * 8);
  const ACOST = new Uint8Array(m * 8);
  const fnear = new Uint8Array(m);
  const seams = new Map(); // outdoor square -> the house floors it joins
  let ne = 0;
  for (let v = 0; v < m; v++) {
    adjStart[v] = ne;
    const c = FCOL[v];
    const A = H.areas[H.colArea[c]];
    const li = Math.floor((c - A.colBase) / A.ncz);
    const lj = (c - A.colBase) % A.ncz;
    const h = FY[v];
    for (let s = 0; s < 8; s++) {
      const i2 = li + DI[s], j2 = lj + DJ[s];
      if (i2 < 0 || j2 < 0 || i2 >= A.ncx || j2 >= A.ncz) {
        if (s >= 4) continue;
        const i = Math.floor((H.colX(c) + DI[s] * F - x0) / C), j = Math.floor((H.colZ(c) + DJ[s] * F - z0) / C);
        const k = i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 ? -1 : i * nz + j;
        if (k >= 0 && !block[k] && Math.abs(ground(x0 + (i + 0.5) * C, z0 + (j + 0.5) * C) - h) <= STEP) {
          ADJ[ne] = k;
          ACOST[ne++] = 3;
          if (!seams.has(k)) seams.set(k, []);
          seams.get(k).push(n + v);
        } else fnear[v] = 1;
        continue;
      }
      const w = floorIn(A.colBase + i2 * A.ncz + j2, h);
      if (w < 0) {
        fnear[v] = 1;
        continue;
      }
      if (s >= 4) {
        const sa = floorIn(A.colBase + i2 * A.ncz + lj, h);
        const sb = floorIn(A.colBase + li * A.ncz + j2, h);
        if (sa < 0 || sb < 0 || fblk[sa].length || fblk[sb].length || fblk[v].length || fblk[w].length) continue;
      }
      ADJ[ne] = n + w;
      ACOST[ne++] = s < 4 ? 2 : 3;
    }
  }
  adjStart[m] = ne;
  return { adjStart, ADJ, ACOST, fnear, seams };
}

/**
 * Which open nodes join up (`region`: the same number), by a search from each one not yet numbered:
 * outdoors by the eight steps (`open`), across the seams into the houses and their links back. How many numbers there are.
 */
function labelRegions(region, queue, N, n, isOpen, open, OFF, seamOf, seams, enabled, adjStart, ADJ) {
  region.fill(-1);
  const M = n + adjStart.length - 1; // the roofs' nodes from here
  let label = 0;
  for (let k0 = 0; k0 < N; k0++) {
    if (region[k0] >= 0 || !isOpen(k0)) continue;
    let head = 0, tail = 0;
    queue[tail++] = k0;
    region[k0] = label;
    while (head < tail) {
      const k = queue[head++];
      if (k >= M) continue;
      if (k < n) {
        for (let s = 0; s < 8; s++) {
          const q = k + OFF[s];
          if (region[q] < 0 && open(k, s)) {
            region[q] = label;
            queue[tail++] = q;
          }
        }
        if (seamOf[k]) {
          for (const q of seams.get(k)) {
            if (region[q] < 0 && enabled[q - n]) {
              region[q] = label;
              queue[tail++] = q;
            }
          }
        }
        continue;
      }
      for (let e = adjStart[k - n]; e < adjStart[k - n + 1]; e++) {
        const q = ADJ[e];
        if (region[q] < 0 && isOpen(q)) {
          region[q] = label;
          queue[tail++] = q;
        }
      }
    }
    label++;
  }
  return label;
}

/**
 * The grid the zombies walk on, over the area `edge` (shared/bounds.mjs: the party outline).
 *
 * Outdoors, squares of CELL m: a square is closed when it lies outside the edge, or when a wall,
 * hedge, fence or house of `prisms` stands in it from 0.4 to 2.2 m above the ground (as the
 * strongmen's map in server/game.mjs, but every side of a block is drawn in, so a fence 5 cm thick
 * closes its squares), or a car of `boxes` ({ x, z, yaw, halfL, halfW }). Those over 1.6 m (glass
 * aside: it is seen through) also block sight. `height(x, z)`: the relief (shared/terrain.mjs);
 * `base` the bare ground's height on it. About 160,000 squares for the party area.
 *
 * In `areas` (houseAreas: the houses and round them), squares of FINE m with every floor in them:
 * each square holds a floor wherever a block's top (or the ground) has HEAD of room over it, and
 * two floors next to each other join when they are at most STEP apart (a stair's steps, a door's
 * sill). So zombies go up the stairs, through doorways and onto the roof terrace, and never through
 * a wall or a floor. Their glass (the house's own blocks among the first `panes` of `prisms`, and
 * the door leaves' panes from DOOR_GLASS) closes a square until it is broken (setPanes). `doors`:
 * the house data's doors; `shut` (alone: the houses are shut) puts every leaf in as a wall, else
 * only their fixed halves (together a zombie shoves a closed door open: Horde).
 *
 * The squares are the grid's nodes: those outdoors numbered as squares, the houses' after them.
 *
 * With `lofts` (shared/lofts.mjs loftsAt) the floors on the roofs too, nodes of their own after the houses', and the climbs
 * up to them ({ climbs }: shared/climbs.mjs): a zombie goes over a climb in the time it takes (Horde.climb), and counts it
 * as that much further.
 *
 * Made in two parts: what never changes for a place (navBase: the ground, the blocks, the houses' floors and their
 * links, everything but the cars), and on it the grid of one game (navOn: the cars where they stand, and what can be
 * walked and reached with them there). The same grid, square for square, as made in one go.
 */
export function makeNav(opts) {
  return navOn(navBase(opts), opts.boxes ?? []);
}

/** The part of a place's grid that never changes (makeNav without `boxes`), made in one go. */
export function navBase(opts) {
  const steps = navBaseSteps(opts);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/**
 * The part of a place's grid that never changes (makeNav's arguments but `boxes`), in parts: a generator that yields
 * between them (each a few ms for a place in the village or at home), so a server can spread it over its ticks, and
 * returns the part made. Nothing in it is written after: every grid made on it (navOn) copies what it changes, so one
 * part serves any number of games at once.
 */
export function* navBaseSteps({ prisms, height, base = 0, edge, areas = [], doors = [], shut = true, panes = 0, lofts = null }) {
  const C = ZOMBIE.cell;
  const x0 = Math.floor(edge.minX) - 1;
  const z0 = Math.floor(edge.minZ) - 1;
  const nx = Math.ceil((edge.maxX + 1 - x0) / C) + 1;
  const nz = Math.ceil((edge.maxZ + 1 - z0) / C) + 1;
  const n = nx * nz;
  const block = new Uint8Array(n);
  const tall = new Uint8Array(n);
  const over = new Uint8Array(n); // how high the tall things in it are over the ground (OVER m each)
  const boxed = new Uint8Array(n); // in a house's grid instead
  const cellAt = (x, z) => {
    const i = Math.floor((x - x0) / C);
    const j = Math.floor((z - z0) / C);
    return i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 ? -1 : i * nz + j;
  };
  const ground = (x, z) => base + height(x, z);
  const g = { x0, z0, nx, nz, block, tall, over };

  // The houses' grids, on the outdoor grid's lines (a square outdoors is in one whole or not at all).
  const H = new HouseGrid(areas, x0, z0, nx, nz);
  for (const A of H.areas) for (let i = A.i0; i < A.i1; i++) for (let j = A.j0; j < A.j1; j++) boxed[i * nz + j] = 1;

  // Open only inside the edge (and never on the grid's own rim): its outline row by row, or square by square.
  block.fill(1);
  if (edge.ring) scan([edge.ring], x0, z0, C, 1, nx - 2, 1, nz - 2, (i, j) => (block[i * nz + j] = 0));
  else for (let i = 1; i < nx - 1; i++) for (let j = 1; j < nz - 1; j++) if (edge.inside(x0 + (i + 0.5) * C, z0 + (j + 0.5) * C)) block[i * nz + j] = 0;
  yield;
  const bb = boxesOf(prisms);
  const glassy = new Uint8Array(prisms.length); // glass is seen through
  const housed = new Uint8Array(prisms.length); // wholly in a house's grid: walked round there
  for (let pi = 0; pi < prisms.length; pi++) {
    if (/glass/.test(prisms[pi].m ?? '')) glassy[pi] = 1;
    if (H.holds(bb[pi * 6], bb[pi * 6 + 1], bb[pi * 6 + 2], bb[pi * 6 + 3])) housed[pi] = 1;
  }
  markOutdoors(prisms, bb, glassy, housed, height, g);
  yield;
  // The houses' squares closed here (walked in the house's grid, not here). The squares next to a closed one (navOn
  // markNear) leave the houses' own out, so it makes no difference to them that these are closed first.
  for (let k = 0; k < n; k++) if (boxed[k]) block[k] = 1;

  // The houses' floors and their links.
  let ivs = houseColumns(prisms, bb, glassy, panes, doors, shut, H, height);
  yield;
  const fl = houseFloors(ivs, H, ground, glassy, (c) => {
    const k = cellAt(H.colX(c), H.colZ(c));
    if (k >= 0) tall[k] = 1;
    if (k >= 0 && !over[k]) over[k] = 40; // a house's wall: as high as a house
  });
  ivs = null;
  yield;
  const { FY, FCOL, fblk } = fl;
  const m = FY.length;
  // An indoor grid is rectangular; a church arena is round. Its corner floors must not
  // open a way outside the actual game's edge (or onto the neighbouring school grounds).
  const inEdge = new Uint8Array(m);
  for (let v = 0; v < m; v++) inEdge[v] = +edge.inside(H.colX(FCOL[v]), H.colZ(FCOL[v]));
  const enabled = inEdge.slice();
  const paned = []; // floors a pane closes
  for (let v = 0; v < m; v++) {
    if (!fblk[v].length) continue;
    enabled[v] = 0;
    paned.push(v);
  }
  // Their links with no car anywhere: a game's grid drops those onto a square one of its cars closes (navOn carLinks).
  const links = houseLinks(fl, H, n, g, ground);
  const blkStart = new Int32Array(m + 1);
  const blkPane = [];
  for (let v = 0; v < m; v++) {
    blkStart[v] = blkPane.length;
    for (const q of fblk[v]) blkPane.push(q);
  }
  blkStart[m] = blkPane.length;
  let roofs = null;
  if (lofts) {
    yield;
    roofs = loftGrid(lofts, { x0, z0, nx, nz, n, m, H, FY, colStart: fl.colStart, block, enabled, edge, ground });
  }
  if (roofs) {
    for (let q = 0; q < roofs.r; q++) {
      const k = roofs.K[q];
      const up = Math.floor((roofs.Y[q] - ground(x0 + (Math.floor(k / nz) + 0.5) * C, z0 + ((k % nz) + 0.5) * C)) / OVER);
      if (tall[k] && over[k] === 40) over[k] = up; // a house's own roof: as high as it is
      else if (tall[k] && up > over[k]) over[k] = Math.min(255, up);
    }
    // The climbs in time both ways; `track`: the line of someone on it, to tell a player there from one out of reach.
    roofs.climbs = lofts.climbs.map((spec) => {
      const rope = spec.kind === 'rope';
      const up = rope ? null : courseOf(spec, true);
      const bridge = spec.kind === 'bridge';
      return {
        spec, rope, big: !!spec.big, up, down: rope ? null : courseOf(spec, false), track: { line: [spec.a, ...(spec.line ?? [spec.e]), spec.b] },
        // m between two on it, and s each one before you makes you wait
        gap: bridge ? CLIMB.gapBridge : CLIMB.gap, each: rope ? 0 : bridge ? CLIMB.gapBridge / CLIMB.walk : spec.line ? CLIMB.gap / CLIMB.pace : up.time * 0.9,
      };
    });
  }
  return Object.freeze({
    prisms, height, base, panes, x0, z0, nx, nz, n, m, H, block, tall, over, boxed,
    FY, FCOL, colStart: fl.colStart, colPrStart: fl.colPrStart, COLPR: fl.COLPR, inEdge, enabled, paned, blkStart, blkPane, links, roofs,
  });
}

/**
 * The houses' links of a place (navBaseSteps: made with no car) for a game whose cars close the outdoor squares in
 * `block`: those onto such a square dropped (its floor then next to a wall, as houseLinks has it). The same links in
 * the same order as houseLinks makes with the cars there. No car on a seam (nearly always): the place's own, shared and
 * never written.
 */
function carLinks(links, block, n) {
  let cut = false;
  for (const k of links.seams.keys()) {
    if (block[k]) {
      cut = true;
      break;
    }
  }
  if (!cut) return links;
  const { adjStart, ADJ, ACOST } = links;
  const m = adjStart.length - 1;
  const out = { adjStart: new Int32Array(m + 1), ADJ: new Int32Array(ADJ.length), ACOST: new Uint8Array(ACOST.length), fnear: links.fnear.slice(), seams: new Map() };
  let ne = 0;
  for (let v = 0; v < m; v++) {
    out.adjStart[v] = ne;
    for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
      const q = ADJ[e];
      if (q < n && block[q]) {
        out.fnear[v] = 1;
        continue;
      }
      out.ADJ[ne] = q;
      out.ACOST[ne++] = ACOST[e];
      if (q < n) {
        if (!out.seams.has(q)) out.seams.set(q, []);
        out.seams.get(q).push(n + v);
      }
    }
  }
  out.adjStart[m] = ne;
  return out;
}

/**
 * One game's grid (makeNav) on the part of its place that never changes (`nb`: navBase), with the cars of `boxes`
 * ({ x, z, yaw, halfL, halfW }) where they stand. What it changes (the closed squares, those next to them, which
 * floors are open, the panes) is its own; `nb` is only read.
 */
export function navOn(nb, boxes = []) {
  const { prisms, height, panes, x0, z0, nx, nz, n, m, H, tall, over, boxed, FY, FCOL, colStart, colPrStart, COLPR, inEdge, paned, blkStart, blkPane, roofs: X } = nb;
  const C = ZOMBIE.cell;
  const F = ZOMBIE.fine;
  const block = nb.block.slice();
  const near = new Uint8Array(n); // next to a closed square: a step costs more, so the way keeps off walls
  const cellAt = (x, z) => {
    const i = Math.floor((x - x0) / C);
    const j = Math.floor((z - z0) / C);
    return i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 ? -1 : i * nz + j;
  };
  const cx = (k) => x0 + (Math.floor(k / nz) + 0.5) * C;
  const cz = (k) => z0 + ((k % nz) + 0.5) * C;
  const ground = (x, z) => nb.base + height(x, z);
  const colAt = (x, z) => H.colAt(x, z);
  const colX = (c) => H.colX(c);
  const colZ = (c) => H.colZ(c);
  const areaAt = (x, z) => H.areaAt(x, z);
  markCars(boxes, { x0, z0, nx, nz, block });
  markNear(block, boxed, near, nx, nz);
  const M = n + m; // the roofs' nodes from here (shared/lofts.mjs)
  const N = M + (X ? X.r : 0);
  const enabled = nb.enabled.slice();
  const { adjStart, ADJ, ACOST, fnear, seams } = carLinks(nb.links, block, n);
  const seamOf = new Uint8Array(n);
  for (const k of seams.keys()) seamOf[k] = 1;
  let broken = new Set();

  // The outdoor steps: their offset in the grid and cost (a square 4, a diagonal 6); a diagonal only
  // when both squares beside it are open (no cutting a wall's corner): SIDE_A and SIDE_B (0 for a straight step).
  const OFF = Int32Array.from([nz, -nz, 1, -1, nz + 1, nz - 1, -nz + 1, -nz - 1]);
  const COST = Uint8Array.from([4, 4, 4, 4, 6, 6, 6, 6]);
  const SIDE_A = Int32Array.from([0, 0, 0, 0, nz, nz, -nz, -nz]);
  const SIDE_B = Int32Array.from([0, 0, 0, 0, 1, -1, 1, -1]);
  const open = (k, s) => !block[k + OFF[s]] && (s < 4 || (!block[k + SIDE_A[s]] && !block[k + SIDE_B[s]]));
  // The same for every open square, worked out once (nothing outdoors opens or shuts during a game): a bit for each step it has.
  const steps = new Uint8Array(n);
  for (let k = nz + 1; k < n - nz - 1; k++) if (!block[k]) for (let s = 0; s < 8; s++) if (open(k, s)) steps[k] |= 1 << s;
  const isOpen = (q) => (q < n ? !block[q] : q >= M || enabled[q - n] === 1);
  /** Per node: 1 it joins a roof's floor (each of those does), 2 a climb starts or ends there */
  const flag = X ? new Uint8Array(N) : null;
  /** The climbs of this game: { c (navBase's), a, b (their nodes), foot, head (where one stands for them), up, down (the grid's cost, with who is on it) }, and per node [{ w (its number), to, up }] */
  const ways = [];
  const wayAt = new Map();
  /** The roofs' floors joined to node `k` on foot (`fn(q, cost)`). */
  const lofty = (k, fn) => {
    const row = k >= M ? k - M : X.rowOf.get(k);
    for (let e = X.start[row]; e < X.start[row + 1]; e++) if (isOpen(X.to[e])) fn(X.to[e], X.cost[e]);
  };
  /** The highest of the roofs' floors in square `k` at most at height `y`, or -1. */
  const loftIn = (k, y) => {
    let best = -1;
    for (let q = X.at[k] - 1; q >= 0 && q < X.r && X.K[q] === k && X.Y[q] <= y; q++) best = q;
    return best;
  };
  /** Every node joined to node `k` on foot (`fn(q)`). */
  const around = (k, fn) => {
    if (flag && flag[k] & 1) lofty(k, fn);
    if (k >= M) return;
    if (k < n) {
      for (let s = 0; s < 8; s++) if (open(k, s)) fn(k + OFF[s]);
      if (seamOf[k]) for (const q of seams.get(k)) if (enabled[q - n]) fn(q);
      return;
    }
    const v = k - n;
    for (let e = adjStart[v]; e < adjStart[v + 1]; e++) if (isOpen(ADJ[e])) fn(ADJ[e]);
  };

  const buckets = Array.from({ length: X ? 512 : 16 }, () => []); // a climb costs up to WAY_MOST, a step no more than 10
  // How far each node is by the last field, on top of that field's own `base`. Each field's base is lower than the one before it, so
  // whatever an earlier one left there counts as further off: no clearing 160,000 squares each time, and one look at a neighbour.
  const TOP = 0x3fff0000; // below 2^30: a small whole number in every browser
  const none = () => ({ dist: new Int32Array(N).fill(TOP), base: TOP - INF - 1 }); // everything out of reach
  let { dist, base } = none();
  const at = (k) => Math.min(dist[k] - base, INF);
  // The big ones' own field, over the climbs they fit on only: made once it is asked for.
  let forBig = false;
  let other = null;
  const layer = (big) => {
    if (big === forBig) return;
    const was = { dist, base };
    ({ dist, base } = other ?? none());
    other = was;
    forBig = big;
  };
  const want = new Uint8Array(N);
  /**
   * The grid in parts: each house (`1` on), each piece of open ground, each roof (`lofts` on), with the parts beside it (on foot or by a
   * climb; `beside[1]`: by the climbs the big ones fit on). A field with somebody in a house or up on a roof only goes into a few of
   * them (`toLive`): the rest are most of the squares of a place. Made as the game begins.
   */
  let parts = null;
  const partsOf = () => {
    if (parts) return parts;
    const of = new Uint16Array(N);
    let count = 1 + H.areas.length;
    for (let v = 0; v < m; v++) of[n + v] = 1 + H.colArea[FCOL[v]];
    const fill = (k0, each) => {
      let head = 0, tail = 0;
      queue[tail++] = k0;
      of[k0] = count;
      while (head < tail) {
        each(queue[head++], (q) => {
          if (of[q]) return;
          of[q] = count;
          queue[tail++] = q;
        });
      }
      count++;
    };
    for (let k0 = 0; k0 < n; k0++) {
      if (!block[k0] && !of[k0]) fill(k0, (k, fn) => {
        for (let s = 0; s < 8; s++) if (open(k, s)) fn(k + OFF[s]);
      });
    }
    const lofts = count;
    for (let k0 = M; k0 < N; k0++) {
      if (!of[k0]) fill(k0, (k, fn) => {
        for (let e = X.start[k - M]; e < X.start[k - M + 1]; e++) if (X.to[e] >= M) fn(X.to[e]);
      });
    }
    const sets = [0, 1].map(() => Array.from({ length: count }, () => new Set()));
    const join = (a, b, big = true) => {
      if (!a || !b || a === b) return;
      for (const set of big ? sets : [sets[0]]) set[a].add(b), set[b].add(a);
    };
    for (const [k, list] of seams) for (const q of list) join(of[k], of[q]);
    if (X) {
      const row = (k, r) => {
        for (let e = X.start[r]; e < X.start[r + 1]; e++) join(of[k], of[X.to[e]]);
      };
      for (let r = 0; r < X.r; r++) row(M + r, r);
      for (const [k, r] of X.rowOf) row(k, r);
      for (const w of ways) join(of[w.a], of[w.b], w.c.big);
    }
    parts = { of, lofts, beside: sets.map((l) => l.map((p) => [...p])), live: new Uint8Array(count), met: new Uint8Array(count), need: new Uint8Array(count), left: new Uint16Array(count) };
    return parts;
  };
  /**
   * The parts a field from `sources` goes into (`live`) to find the first `must` of `until`: the open ground, those someone is in, and
   * the roofs beside a player's roof and beside those (another way up to them, a bridge); of the rest only what it takes to join these.
   * `met`: the parts it can come to; without `inside` (nobody in a house or on a roof) that is the open ground they stand on.
   */
  const toLive = (sources, until, big, must, inside) => {
    const { of, lofts, beside, live, met, need, left } = partsOf(), next = beside[+big], count = live.length, houses = H.areas.length;
    const reach = () => {
      const list = [];
      met.fill(0);
      for (const k of sources) if (k >= 0 && !met[of[k]]) met[of[k]] = 1, list.push(of[k]);
      for (let i = 0; inside && i < list.length; i++) for (const q of next[list[i]]) if (live[q] && !met[q]) met[q] = 1, list.push(q);
    };
    need.fill(0);
    for (let i = 0; i < must; i++) if (until[i] >= 0 && want[until[i]]) need[of[until[i]]] = 1;
    for (const k of sources) if (k >= 0) need[of[k]] = 1;
    live.fill(1);
    for (let p = 0; p < count; p++) if (!need[p] && (p <= houses || p >= lofts)) live[p] = 0;
    for (const k of sources) {
      if (k < M) continue;
      for (const p of next[of[k]]) if (p >= lofts) for (const q of [p, ...next[p]]) if (q >= lofts) live[q] = 1;
    }
    reach();
    if (!inside) return parts;
    if (need.some((v, p) => v && !met[p])) live.fill(1), reach(); // they don't hang together: all of them
    for (let i = must; i < until.length; i++) if (met[of[until[i]]]) need[of[until[i]]] = 1;
    // Without the blind alleys: those that lead nowhere else, one after the other.
    const ends = [];
    for (let p = 1; p < count; p++) {
      left[p] = 0;
      for (const q of next[p]) left[p] += live[q];
      if (live[p] && left[p] <= 1 && !need[p]) ends.push(p);
    }
    while (ends.length) {
      const p = ends.pop();
      if (!live[p]) continue;
      live[p] = 0;
      for (const q of next[p]) if (live[q] && --left[q] <= 1 && !need[q]) ends.push(q);
    }
    return parts;
  };
  // Which open nodes join up: worked out once, and again after a pane breaks or is mended, so a spot
  // the players can't be reached from (a closed-off garden) is known without a field reaching it.
  const region = new Int32Array(N);
  // The same on foot alone, without the roofs' floors and the climbs, and the number most of the open ground has (`main`): whoever
  // stands anywhere else is only got at over a roof or by a climb (`aloft`): on a roof, on a pile of crates, in a closed-off garden.
  const foot = X ? new Int32Array(N) : region;
  let main = 0, pieces = 0;
  let regionsDirty = true;
  let version = 0;
  const queue = new Int32Array(N);
  const regions = () => {
    if (!regionsDirty) return;
    regionsDirty = false;
    version++;
    pieces = labelRegions(foot, queue, N, n, isOpen, open, OFF, seamOf, seams, enabled, adjStart, ADJ);
    if (!X) return;
    const count = new Int32Array(pieces);
    main = 0;
    for (let k = 0; k < n; k++) if (foot[k] >= 0 && ++count[foot[k]] > count[main]) main = foot[k];
    joinUp(region, false);
  };
  /** Those pieces joined over the roofs' floors and by the climbs (`big`: those the big ones fit on), into `out`: the lowest number of each. */
  const joinUp = (out, big) => {
    const to = Int32Array.from({ length: pieces }, (_, i) => i);
    const top = (a) => {
      while (to[a] !== a) a = to[a] = to[to[a]];
      return a;
    };
    for (let k = 0; k < N; k++) {
      if (!flag[k] || foot[k] < 0) continue;
      beyond(k, (q) => {
        if (foot[q] < 0) return;
        const a = top(foot[k]), b = top(foot[q]);
        to[Math.max(a, b)] = Math.min(a, b);
      }, big);
    }
    for (let k = 0; k < N; k++) out[k] = foot[k] < 0 ? -1 : top(foot[k]);
  };
  /** What joins node `k` past the grid's own steps: roofs on foot, and the far ends of its climbs. */
  const beyond = (k, fn, big) => {
    if (flag[k] & 1) lofty(k, fn);
    if (flag[k] & 2) for (const e of wayAt.get(k)) if (!big || ways[e.w].c.big) fn(e.to);
  };
  // As the big ones join up, without the climbs they don't fit on: worked out once it is asked for.
  let bigRegion = null;
  let bigVersion = -1;
  const bigRegions = () => {
    regions();
    if (bigVersion === version) return;
    bigVersion = version;
    bigRegion ??= new Int32Array(N);
    joinUp(bigRegion, true);
  };

  /** The node at (x, z) in the column or square there (the highest floor at most `up` above y), or -1. */
  const locate = (x, y, z, up = 0.5) => {
    const c = colAt(x, z);
    let best = -1;
    if (c >= 0) for (let v = colStart[c]; v < colStart[c + 1]; v++) if (enabled[v] && FY[v] <= y + up && (best < 0 || FY[v] > FY[best])) best = v;
    const k = c >= 0 && !X ? -1 : cellAt(x, z);
    if (X && k >= 0 && X.at[k] && y < Infinity) {
      const q = loftIn(k, y + up);
      if (q >= 0 && (best < 0 || X.Y[q] > FY[best])) return M + q;
    }
    if (c >= 0) return best < 0 ? -1 : n + best;
    return k >= 0 && !block[k] ? k : -1;
  };
  const nodeY = (k, x, z) => (k < n ? ground(x ?? cx(k), z ?? cz(k)) : k < M ? FY[k - n] : X.Y[k - M] + (x === undefined ? 0 : X.GX[k - M] * (x - nodeX(k)) + X.GZ[k - M] * (z - nodeZ(k))));
  const nodeX = (k) => (k < n ? cx(k) : k < M ? colX(FCOL[k - n]) : cx(X.K[k - M]));
  const nodeZ = (k) => (k < n ? cz(k) : k < M ? colZ(FCOL[k - n]) : cz(X.K[k - M]));
  const half = (k) => (k < n || k >= M ? C / 2 : F / 2);
  // Places round a point, nearest first, to look for a floor a player can be reached from (seed).
  const RINGS = [];
  for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) if (a * a + b * b <= 36) RINGS.push([a * F, b * F, Math.hypot(a, b) * F]);
  RINGS.sort((p, q) => p[2] - q[2]);

  // The climbs, each from the open node at its foot to the one at its head (or the nearest within 0.6 m at its height). A
  // car on its foot: this game goes without it.
  if (X) {
    for (const k of X.rowOf.keys()) flag[k] = 1;
    flag.fill(1, M);
    const end = ([x, y, z]) => {
      for (const [dx, dz, d] of RINGS) {
        if (d > 0.8) break;
        const k = locate(x + dx, y, z + dz, 0.55);
        if (k < 0 || Math.abs(nodeY(k, x + dx, z + dz) - y) > 0.6) continue;
        // Where one stands for it: there, or the nearest place in that square.
        const h = half(k) - 0.06, cx = nodeX(k), cz = nodeZ(k);
        return { k, at: [Math.max(cx - h, Math.min(cx + h, x)), y, Math.max(cz - h, Math.min(cz + h, z))] };
      }
      return null;
    };
    const put = (k, e) => {
      flag[k] |= 2;
      if (!wayAt.has(k)) wayAt.set(k, []);
      wayAt.get(k).push(e);
    };
    for (const c of X.climbs) {
      if (c.rope) continue;
      const a = end(c.spec.a), b = end(c.spec.b);
      if (!a || !b || a.k === b.k) continue;
      const w = ways.length;
      ways.push({ c, a: a.k, b: b.k, foot: a.at, head: b.at, up: 0, down: 0, each: c.each });
      put(a.k, { w, to: b.k, up: true });
      put(b.k, { w, to: a.k, up: false });
    }
  }
  // Where a climb ends with room for one or two only (on a pile of crates, a ledge), the next one up has to wait for whoever is
  // on the climb from there on: a line for the first goes no faster than that.
  const landing = (k) => {
    const on = new Set([k]);
    for (const q of on) {
      if (on.size > LANDING) return null;
      around(q, (r) => on.add(r));
    }
    return on;
  };
  const ends = ways.map((q) => [landing(q.a), landing(q.b)]);
  for (let round = 0; round < 3; round++) {
    ways.forEach((q, w) => {
      for (const on of ends[w]) {
        if (!on) continue;
        let next = Infinity;
        ways.forEach((o, v) => v !== w && on.has(o.a) !== on.has(o.b) && (next = Math.min(next, o.each)));
        if (next < Infinity) q.each = Math.max(q.each, next);
      }
    });
  }
  /** How long the climbs count for: each its time, and `busy(w)` s more for who is on it and before it. */
  const measure = (busy = null) => {
    const units = (s) => Math.max(8, Math.min(WAY_MOST, Math.round(s * PER_S)));
    ways.forEach((q, w) => {
      const more = busy ? busy[w] : 0;
      q.up = units(q.c.up.time + more);
      q.down = units(q.c.down.time + more);
    });
  };
  measure();
  regionsDirty = true;
  regions();
  if (X) partsOf();

  return {
    cell: C,
    x0, z0, nx, nz,
    /** How many nodes, outdoors (the first) and in the houses. */
    nodes: N,
    outdoor: n,
    /** The roofs' nodes start here (none without `lofts`), and the climbs up to them (see `way`). */
    roof: M,
    ways,
    measure,
    /** The bare ground's height at (x, z). */
    ground,
    /** The place's blocks (the same list for every game there), this game's cars, and whether pane `i` is out: what a stone breaks on (shared/stones.mjs). */
    prisms,
    panes,
    height,
    boxes,
    gone: (i) => broken.has(i),
    /** How high the skin of a roof one can stand on is at (x, z), or -Infinity. */
    roofTop(x, z) {
      const k = X ? cellAt(x, z) : -1;
      const q = k >= 0 && X.at[k] ? loftIn(k, Infinity) : -1;
      return q < 0 ? -Infinity : nodeY(M + q, x, z);
    },
    /** Whether a zombie can stand at (x, z) outdoors (not in a house's grid). */
    walkable(x, z) {
      const k = cellAt(x, z);
      return k >= 0 && !block[k];
    },
    /** Whether (x, z) lies in a house's grid. */
    inHouse(x, z) {
      return !!areaAt(x, z);
    },
    /**
     * Whether the line from a to b stays on open ground outdoors (a house's grid counts as shut: its
     * floors are walked there); `sight`: only the tall things count, glass aside (the houses' walls too).
     */
    clear(ax, az, bx, bz, sight = false) {
      const grid = sight ? tall : block;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (C / 2)));
      for (let s = 1; s < steps; s++) {
        const k = cellAt(ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps);
        if (k < 0 || grid[k]) return false;
      }
      return true;
    },
    /** Whether nothing tall stands between two points ([x, y, z] each, heights and all): what someone on a roof sees, over the houses. */
    sees(ax, ay, az, bx, by, bz) {
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (C / 2)));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const k = cellAt(x, z);
        if (k < 0) return false;
        if (tall[k] && ay + (by - ay) * t < ground(x, z) + over[k] * OVER) return false;
      }
      return true;
    },
    /** The node a zombie or player at (x, y, z) stands on (a floor at most `up` above their feet), or -1. */
    locate,
    /**
     * Where a player at (x, y, z) can be got at from: the node they stand on, or the nearest one within
     * 1.5 m at their level (they stand on a counter, a car's roof). `gap`: how far from that node's
     * square they are (m), and (x, z) the point of it nearest them. With `accept(node, x, z, gap)`,
     * only places it accepts (joined to where the zombies come out: a cabinet's top has room
     * over it but no way up; a swipe from there reaches them). Null when there is none.
     */
    seed(x, y, z, accept = null) {
      const k = locate(x, y, z);
      if (k >= 0) {
        const dy = y - nodeY(k, x, z);
        if (dy > LEVEL_LO && dy < LEVEL_HI && (!accept || accept(k, x, z, 0))) return { node: k, gap: 0, x, z };
      }
      for (const [dx, dz] of RINGS) {
        const q = locate(x + dx, y, z + dz, 0.3);
        if (q < 0) continue;
        const dy = y - nodeY(q, x + dx, z + dz);
        if (dy <= LEVEL_LO || dy >= LEVEL_HI) continue;
        const hx = half(q);
        const px = Math.max(nodeX(q) - hx, Math.min(nodeX(q) + hx, x)), pz = Math.max(nodeZ(q) - hx, Math.min(nodeZ(q) + hx, z));
        const gap = Math.hypot(x - px, z - pz);
        if (accept && !accept(q, px, pz, gap)) continue;
        return { node: q, gap, x: px, z: pz };
      }
      return null;
    },
    /** From node `k`, the node at (x, z) if it is k's own square or one joined to it on foot, else -1. */
    step(k, x, z) {
      if (k < 0) return locate(x, Infinity, z);
      if (k >= M) {
        const c = cellAt(x, z);
        if (c === X.K[k - M]) return k;
        return this.onto(k, x, z, c);
      }
      const q = this.walked(k, x, z);
      return q < 0 && flag && flag[k] & 1 ? this.onto(k, x, z, cellAt(x, z)) : q;
    },
    /** step() between a roof's floor and what joins it: from node `k` to (x, z), in square `c`. */
    onto(k, x, z, c) {
      const row = k >= M ? k - M : X.rowOf.get(k);
      let col = -2;
      for (let e = X.start[row]; e < X.start[row + 1]; e++) {
        const q = X.to[e];
        if (q >= M) {
          if (X.K[q - M] === c) return q;
        } else if (q < n) {
          if (q === c && !block[q]) return q;
        } else {
          if (col === -2) col = colAt(x, z);
          if (enabled[q - n] && FCOL[q - n] === col) return q;
        }
      }
      return -1;
    },
    /** step() over the ground and in the houses. */
    walked(k, x, z) {
      if (k < n) {
        const c = cellAt(x, z);
        if (c === k) return k;
        if (c >= 0 && !block[c]) {
          const di = Math.floor(c / nz) - Math.floor(k / nz), dj = (c % nz) - (k % nz);
          if (Math.abs(di) > 1 || Math.abs(dj) > 1) return -1;
          for (let s = 0; s < 8; s++) if (OFF[s] === c - k) return open(k, s) ? c : -1;
          return -1;
        }
        if (seamOf[k]) {
          const col = colAt(x, z);
          for (const q of seams.get(k)) if (enabled[q - n] && FCOL[q - n] === col) return q;
        }
        return -1;
      }
      const v = k - n;
      const col = colAt(x, z);
      if (col === FCOL[v]) return k;
      const out = col < 0 ? cellAt(x, z) : -2;
      for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
        const q = ADJ[e];
        if (q < n ? q === out : enabled[q - n] && FCOL[q - n] === col) return q;
      }
      return -1;
    },
    /** The height of node `k` (outdoors the ground's at (x, z)). */
    y: nodeY,
    /** The middle of node `k`'s square. */
    px: nodeX,
    pz: nodeZ,
    /** Whether node `k` is open (a pane's floor while the pane is whole is not). */
    open: (k) => k >= 0 && isOpen(k),
    /**
     * The distance field from `sources` (nodes: where the players can be got at), out to
     * ZOMBIE.fieldReach along the way: Dial's algorithm with buckets, as every step costs 2 to 6 (and
     * more next to a wall). With `until` (nodes: the zombies') it stops once each of them is settled:
     * a step downhill from a node only looks at nodes settled before it, so the rest isn't needed
     * (with the zombies near the players, a fraction of the area). The houses' grids only when a source
     * or one of `until` is in one (else round them, as walls: most of the time nobody is inside, and
     * their squares are four to a square outdoors). The roofs and the climbs in the same way, only when a source or one of
     * `until` is up there or they are not joined on foot (and then the houses too: a way up may go through one). `big`: the big
     * ones' own field.
     * `must`: the first so many of `until` have to be found if there is any way: it goes into as few houses and over as few roofs as
     * it can (toLive), and once more through all of them if that left one out.
     */
    field(sources, until = null, big = false, must = -1) {
      layer(big);
      base -= INF + 1;
      if (base < 0) {
        dist.fill(TOP);
        base = TOP - INF - 1;
      }
      let pending = 0;
      let wanted = 0;
      let houses = false;
      let roofs = false;
      for (const k of sources) if (k >= n) houses = true;
      for (const k of until ?? []) if (k >= n) houses = true;
      if (X) {
        // Is one of them on a roof, or do two of them only come together over a climb?
        regions();
        const on = new Map();
        const apart = (k) => {
          if (k < 0 || foot[k] < 0) return false;
          const piece = on.get(region[k]);
          if (piece === undefined) on.set(region[k], foot[k]);
          return k >= M || (piece ?? foot[k]) !== foot[k];
        };
        roofs = sources.some(apart) || (until ? until.some((k, i) => (must < 0 || i < must) && apart(k)) : sources.some((k) => this.aloft(k)));
        if (roofs) houses = true;
      }
      const max = Math.round((ZOMBIE.fieldReach * (roofs ? 1.4 : 1)) / UNIT);
      const mask = roofs ? 511 : 15;
      // Of the first `must`, those no way joins to any source are not waited for: the search would go on to its end.
      const joined = new Set();
      if (must > 0) for (const k of sources) if (k >= 0) joined.add(this.region(k, big));
      until?.forEach((k, i) => {
        if (k < 0 || !isOpen(k) || want[k] || (i < must && !joined.has(this.region(k, big)))) return;
        want[k] = 1;
        wanted++;
      });
      // (Not with somebody on a garage's flat roof or on crates, which are floors of a house's own grid: the parts know such a house as
      // one piece, and the way round a line at one climb leads over its other roofs.)
      const few = X && must >= 0 && (houses || until.length > must) && !sources.some((k) => k >= n && k < M && this.aloft(k)) ? toLive(sources, until, big, must, houses) : null, of = few?.of, live = houses ? few?.live : null;
      // The others of `until` (places to come out) only where it comes: not in a garden there is no way out of but over a roof.
      for (let i = must; few && i < until.length; i++) {
        const k = until[i];
        if (k >= 0 && want[k] && !few.met[of[k]]) want[k] = 0, wanted--;
      }
      for (const k of sources) {
        if (k < 0 || dist[k] === base) continue;
        dist[k] = base;
        buckets[0].push(k);
        pending++;
      }
      const most = base + max;
      for (let d = base; pending > 0 && d <= most && (until === null || wanted > 0); d++) {
        const b = buckets[d & mask];
        while (b.length) {
          const k = b.pop();
          pending--;
          if (dist[k] !== d) continue;
          if (want[k]) {
            want[k] = 0;
            wanted--;
          }
          if (roofs && flag[k]) {
            if (flag[k] & 1) {
              const row = k >= M ? k - M : X.rowOf.get(k);
              for (let e = X.start[row]; e < X.start[row + 1]; e++) {
                const q = X.to[e];
                if (!isOpen(q) || (live && !live[of[q]])) continue;
                const nd = d + X.cost[e] + (q < n ? near[q] * 4 : q < M ? fnear[q - n] * 2 : 0);
                if (nd < dist[q]) {
                  dist[q] = nd;
                  buckets[nd & mask].push(q);
                  pending++;
                }
              }
            }
            if (flag[k] & 2) {
              for (const e of wayAt.get(k)) {
                const way = ways[e.w];
                if ((big && !way.c.big) || (live && !live[of[e.to]])) continue;
                // A zombie comes the other way over it: from its far end to here.
                const nd = d + (e.up ? way.down : way.up);
                if (nd < dist[e.to]) {
                  dist[e.to] = nd;
                  buckets[nd & mask].push(e.to);
                  pending++;
                }
              }
            }
            if (k >= M) continue;
          }
          if (k < n) {
            for (let s = 0, go = steps[k]; go; s++, go >>= 1) {
              if (!(go & 1)) continue;
              const q = k + OFF[s];
              const nd = d + COST[s] + near[q] * 4;
              if (nd < dist[q]) {
                dist[q] = nd;
                buckets[nd & mask].push(q);
                pending++;
              }
            }
            if (!houses || !seamOf[k]) continue;
            for (const q of seams.get(k)) {
              if (!enabled[q - n] || (live && !live[of[q]])) continue;
              const nd = d + 3 + fnear[q - n] * 2;
              if (nd < dist[q]) {
                dist[q] = nd;
                buckets[nd & mask].push(q);
                pending++;
              }
            }
            continue;
          }
          const v = k - n;
          for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
            const q = ADJ[e];
            let nd;
            if (q < n) {
              if (block[q] || (live && !live[of[q]])) continue;
              nd = d + ACOST[e] + near[q] * 4;
            } else {
              if (!enabled[q - n]) continue;
              nd = d + ACOST[e] + fnear[q - n] * 2;
            }
            if (nd < dist[q]) {
              dist[q] = nd;
              buckets[nd & mask].push(q);
              pending++;
            }
          }
        }
      }
      if (pending > 0) for (const b of buckets) b.length = 0;
      // Zombies out of reach (or the search ended first) leave their marks: cleared for the next field.
      if (wanted > 0) {
        let missed = false;
        until.forEach((k, i) => {
          if (k < 0 || !want[k]) return;
          want[k] = 0;
          if (i < must) missed = true;
        });
        if (live && missed) this.field(sources, until, big);
      }
    },
    /** How far along the way (m) from node `k` to the nearest source of the last field; Infinity out of reach. */
    distance(k, big = false) {
      layer(big);
      return k < 0 || at(k) === INF ? Infinity : at(k) * UNIT;
    },
    /** The piece of ground or floor node `k` is in on foot, without the roofs' own floors and the climbs (-1 for none). */
    piece(k) {
      regions();
      return k < 0 ? -1 : foot[k];
    },
    /** Whether node `k` is only got at over a roof or by a climb: a roof, the top of a pile of crates, a closed-off garden. */
    aloft(k) {
      if (!X || k < 0) return false;
      regions();
      return foot[k] !== main;
    },
    /** The open region node `k` is in (-1 for none): two nodes in one are joined by a way (`big`: one the big ones fit on). */
    region(k, big = false) {
      if (big && flag) bigRegions();
      else regions();
      return k < 0 ? -1 : big && flag ? bigRegion[k] : region[k];
    },
    /** Counts up whenever the regions were worked out again (a pane broke or was mended). */
    get version() {
      regions();
      return version;
    },
    joined(a, b) {
      regions();
      return a >= 0 && b >= 0 && region[a] >= 0 && region[a] === region[b];
    },
    /** The climb that is the way on from node `k` on the last field ({ w: its number in `ways`, up }), or null: on foot. */
    way(k, big = false) {
      if (k < 0 || !flag || !(flag[k] & 2)) return null;
      layer(big);
      const d = at(k);
      if (d === INF || d === 0) return null;
      for (const e of wayAt.get(k)) {
        const way = ways[e.w];
        if ((!big || way.c.big) && at(e.to) !== INF && at(e.to) + (e.up ? way.up : way.down) <= d) return e;
      }
      return null;
    },
    /** The ladder, bridge or rope a player at (x, y, z) is on, with no floor under them: its climb (navBase's; `rope`: not for the horde) and its number in `ways` (-1), or null. */
    wayBy(x, y, z) {
      if (!X) return null;
      let best = null;
      let bd = 0.95;
      for (const c of X.climbs) {
        if (!c.spec.line) continue;
        const d = Math.min(offLine(c.track, x, y, z), c.rope ? offLine(c.track, x, y + 2, z) : Infinity);
        if (d < bd) [best, bd] = [c, d];
      }
      return best ? { c: best, w: ways.findIndex((q) => q.c === best) } : null;
    },
    /** The next node downhill on foot from node `k` on the last field, or -1 (out of reach, or there). */
    next(k, big = false) {
      if (k < 0) return -1;
      layer(big);
      let best = at(k);
      let to = -1;
      around(k, (q) => {
        const v = at(q);
        if (v < best) [best, to] = [v, q];
      });
      return to;
    },
    /** Walking straight from (ax, az) on node `k` to (bx, bz): the node it ends on, or -1 when a wall, a drop or a gap is in the way. */
    walk(k, ax, az, bx, bz) {
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
      let cur = k;
      for (let s = 1; s <= steps && cur >= 0; s++) cur = this.step(cur, ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps);
      return cur;
    },
    /**
     * Whether a swipe from (ax, ay, az) reaches (bx, by, bz) with nothing in between: in the houses every
     * block (a whole pane too) between the two, checked every 10 cm; outdoors the tall things.
     */
    reach(ax, ay, az, bx, by, bz) {
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const steps = Math.max(1, Math.ceil(len / 0.1));
      const ka = cellAt(ax, az), kb = cellAt(bx, bz);
      // By a roof: over it or under it, never through it, and what is tall only as high as it is.
      const roofs = X && ka >= 0 && kb >= 0 && (X.at[ka] > 0 || X.at[kb] > 0);
      let above = 0;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t;
        const c = colAt(x, z);
        if (roofs) {
          const k = cellAt(x, z);
          const q = k >= 0 && X.at[k] ? loftIn(k, Infinity) : -1;
          const side = q < 0 ? 0 : y > nodeY(M + q, x, z) ? 1 : -1;
          if (side && above && side !== above) return false;
          if (side) above = side;
          if (side > 0) continue;
          if (c < 0 && k >= 0 && tall[k] && !boxed[k] && k !== ka && k !== kb && y > ground(x, z) + over[k] * OVER) continue;
        }
        if (c < 0) {
          const k = cellAt(x, z);
          if (k >= 0 && tall[k] && !boxed[k] && k !== ka && k !== kb) return false;
          continue;
        }
        for (let e = colPrStart[c]; e < colPrStart[c + 1]; e++) {
          const pi = COLPR[e];
          const p = prisms[pi];
          if (pi < panes && p.m === 'glass' && broken.has(Number.isInteger(p.glass) ? p.glass : pi)) continue;
          const lift = p.d ? height(x, z) : 0;
          if (y > p.y0 + lift && y < p.y1 + lift && insideRings(x, z, p.p)) return false;
        }
      }
      return true;
    },
    /** The panes broken now (their numbers, as the page's): the floors they closed are open while they are. */
    setPanes(list) {
      broken = new Set(list);
      for (const v of paned) {
        let on = inEdge[v];
        for (let e = blkStart[v]; e < blkStart[v + 1]; e++) if (!broken.has(blkPane[e])) on = 0;
        if (on !== enabled[v]) {
          enabled[v] = on;
          regionsDirty = true;
        }
      }
    },
    /**
     * Where zombies can come out: every 2 m over the open ground outdoors, with no wall, hedge, car or
     * fence within a square (not in the houses).
     */
    spawnSpots() {
      const out = [];
      for (let i = 2; i < nx - 2; i += 4) {
        for (let j = 2; j < nz - 2; j += 4) {
          const k = i * nz + j;
          if (block[k] || near[k]) continue;
          let clear = true;
          for (let s = 0; s < 8 && clear; s++) if (block[k + OFF[s]] || near[k + OFF[s]]) clear = false;
          if (clear) out.push({ x: Math.round(cx(k) * 100) / 100, z: Math.round(cz(k) * 100) / 100, node: k });
        }
      }
      return out;
    },
    /** For the checks: the houses' floors ({ x, z, y, open }) and how many join each. */
    floors() {
      const out = [];
      for (let v = 0; v < m; v++) out.push({ x: colX(FCOL[v]), z: colZ(FCOL[v]), y: FY[v], open: !!enabled[v], links: adjStart[v + 1] - adjStart[v], node: n + v });
      return out;
    },
  };
}

/**
 * A door from the house data as a zombie meets it: its moving leaves where they stand shut (segments
 * on the plan), its heights, and which way a double-action one swings away from (x, z).
 */
function doorOf(spec) {
  const leaves = [];
  for (const p of spec.panels ?? []) {
    const moves = (p.slide && (p.slide[0] || p.slide[1])) || p.swing;
    if (!moves) continue;
    const [ax, az] = p.a;
    const [bx, bz] = p.b;
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    const o = p.offset ?? 0;
    leaves.push({ ax: ax + nx * o, az: az + nz * o, bx: bx + nx * o, bz: bz + nz * o, nx, nz, swing: p.swing ?? 0, hx: ax, hz: az });
  }
  return { id: spec.id, y0: spec.y0, y1: spec.y1, both: !!spec.both, leaves };
}

/**
 * A zombie just out. All it will ever keep is there from the start, in one order: with fields that come later the zombies get a dozen
 * shapes in memory, and the engine then reads each field of each of them the slow way (twice as long a step, with players on the roofs).
 */
const fresh = (z, now) => ({
  id: z.id, kind: z.kind, x: z.x, y: z.y, z: z.z, node: z.node, yaw: z.yaw, speed: 0, top: z.top, hp: z.hp, max: z.max, damage: z.damage,
  act: 'walk', actAt: now, until: 0, struck: false, next: now + 800, downAt: 0, target: null,
  lunger: !!z.lunger, lame: !!z.lame, hurry: false, lungeAt: 0, dashFrom: 0, dashTo: 0, alertUntil: 0, steadyUntil: 0, climbUntil: 0, lostAt: undefined,
  slow: 1, slowUntil: 0, lull: 1, lullUntil: 0, // shared/loot.mjs
  on: null, queue: null, round: null, fall: null, line: false, lineTo: 0, lineAt: null, // the ways up to the roofs
  hurler: !!z.hurler, aim: null, stoneAt: now + 1500, look: 0, sees: null, side: z.id % 2 ? 1 : -1, // the stones
});

/** A zombie's own moments (ms on the server's clock), of `fresh` and shared/loot.mjs: Horde.hold moves them on. */
const TIMES = ['actAt', 'until', 'next', 'downAt', 'lungeAt', 'dashFrom', 'dashTo', 'alertUntil', 'steadyUntil', 'climbUntil', 'lostAt', 'slowUntil', 'lullUntil', 'lineTo', 'stoneAt', 'look', 'barricadeAt'];

/**
 * The game's waves and zombies. `nav`: the grid (makeNav); `spots`: where they come out
 * (nav.spawnSpots); `home`: where they go when nobody fights. Together, `doors` (the house data's)
 * and `doorOpen(id)` (whether one stands open now): a zombie shoves a closed one open ('door' event).
 * `rand`: the dice for where they come out. `mix(wave)`: a dice of its own for each wave's zombies (which kind,
 * runner or not, how fast): the Zombies duel (server/duel.mjs) gives both rooms the same, so wave n's k-th zombie
 * is the same zombie in both, wherever the players stand. Without it, `rand` throws for them too, as always.
 */
export class Horde {
  constructor(nav, spots, { home = { x: 4.5, z: 6 }, rand = Math.random, mix = null, doors = [], doorOpen = () => true } = {}) {
    this.nav = nav;
    this.spots = spots;
    this.home = home;
    this.homeNode = nav.locate(home.x, nav.ground(home.x, home.z), home.z);
    this.rand = rand;
    this.mixOf = mix;
    this.mix = rand;
    this.doors = doors.map(doorOf).filter((d) => d.leaves.length);
    this.doorOpen = doorOpen;
    /** Door id -> when a zombie last shoved it (it counts as open for ZOMBIE.shoveMs) */
    this.shoved = new Map();
    /** 'break' (counting down to the next wave), 'wave', or 'over' */
    this.phase = 'break';
    this.wave = 0;
    this.until = 0;
    this.toSpawn = 0;
    this.runners = 0;
    this.bigs = 0;
    this.bigAt = 0;
    this.cap = ZOMBIE.maxAlive;
    this.nextSpawn = 0;
    /** This wave's pulses (plan): { n, bigs, ways, rest, gap }; the next one's index; the one coming out now; until when a rest may wait for calm (0: none) */
    this.pulses = [];
    this.pi = 0;
    this.cur = null;
    this.resting = 0;
    this.hasten = false;
    this.fieldAt = -Infinity;
    /** id -> zombie: { id, kind, x, y, z, node, yaw, speed, top, hp, max, damage, act, actAt, until, struck, next, downAt, target } */
    this.zombies = new Map();
    this.nextId = 1;
    /** Player name -> zombies they beat in this game */
    this.beaten = Object.create(null);
    this.shielded = Object.create(null); // player name -> hit until (no second hit that soon)
    this.loud = Object.create(null); // player name -> heard firing until (ms)
    /** Player name -> where they can be got at ({ node, gap, ok }), worked out with each field */
    this.seeds = new Map();
    /** Player name -> out of every zombie's reach since (ms), and whether they were warned */
    this.perch = Object.create(null);
    this.warned = Object.create(null);
    /** Per spot: how far it is from the nearest player (with each field); the last spots used; this wave's spawns per side */
    this.spotD = new Float32Array(spots.length).fill(Infinity);
    this.recent = [];
    /** 8 m square ("i,j") -> how often zombies came out there in this game (halved each wave) */
    this.worn = new Map();
    this.sides = new Array(8).fill(0);
    this.spotRegions = null;
    this.spotVersion = -1;
    this.starved = 0;
    /** Per climb of the grid (nav.ways): who is on it, the first on it first; and the s they and those who wait make it longer */
    this.riders = (nav.ways ?? []).map(() => []);
    this.busy = new Float32Array(this.riders.length);
    /** Whether the big ones go by a field of their own now (someone is up where they don't fit) */
    this.bigField = false;
    /** Whether runners came yet in this game (the first ones get a heads-up) */
    this.ran = false;
    /** The wave this game begins at (start) */
    this.first = 1;
    /** The stones in the air: number -> { n, z (its thrower), name (whom it is for), at, x, y, z, vx, vy, vz, end (s till it breaks on what stands), t, m, glass, damage } */
    this.stones = new Map();
    this.nextStone = 1;
    /** Which of this wave's regular zombies throw: how many come out before each; how many came out so far; whether one came yet in this game */
    this.hurls = [];
    this.out = 0;
    this.hurled = false;
    /** Player name -> { since (they are in the game), x, z, at, vx, vz }: how they go now (where a stone is aimed) */
    this.went = new Map();
    this.solid = null;
  }

  /** The first break, before wave `first`: wave 1, or a later one with the break that follows the wave before it. */
  start(now, first = 1) {
    this.phase = 'break';
    this.first = Number.isInteger(first) && first >= 1 && first <= MAX_ADMIN_WAVE ? first : 1;
    this.wave = this.first - 1;
    this.until = now + breakAfter(this.wave);
  }

  /** Replace the current horde at a chosen difficulty, retaining scores and unique zombie IDs. */
  selectWave(now, wave, players) {
    if (!Number.isInteger(wave) || wave < 1 || wave > MAX_ADMIN_WAVE || this.phase === 'over') return null;
    const ids = [...this.zombies.keys()];
    this.zombies.clear();
    for (const l of this.riders) l.length = 0;
    this.seeds.clear();
    this.perch = Object.create(null);
    this.warned = Object.create(null);
    this.shielded = Object.create(null);
    this.starved = 0;
    this.until = 0;
    this.first = 1;
    this.stones.clear();
    this.wave = wave - 1;
    const events = ids.length ? [{ type: 'gone', ids }] : [];
    this.begin(now, players, events);
    return events;
  }

  /** The wave being played or just beaten; 0 before the game's first. */
  get reached() {
    return this.wave < this.first ? 0 : this.wave;
  }

  /** Zombies still to beat in this wave: those up and those still to come. */
  get left() {
    let n = this.toSpawn + this.bigs;
    for (const z of this.zombies.values()) if (z.act !== 'down') n++;
    return n;
  }

  /** Whether a big one is in this wave (still to come or up). */
  get bigWave() {
    return bigOf(this.wave) > 0;
  }

  /**
   * One step. `players`: { name, x, y, z, alive, fighter (fights: armed, on foot), safe (just back:
   * chased, not hit) }. Returns what happened: { type: 'wave', wave, count, big, bigs, runners },
   * { type: 'spawn', id }, { type: 'runners' } (the game's first runner is out), { type: 'swipe',
   * id, name, damage } (a player hit), { type: 'door', id, dir } (a zombie shoved door `id` open),
   * { type: 'perch', name, ms } (player `name` stands out of every zombie's reach: out of the wave in
   * `ms` unless they come down), { type: 'perchOut', name } (they stayed), { type: 'cleared', wave, ms }
   * (everyone down comes back now; the break lasts `ms`: breakAfter), { type: 'gone', ids } (fallen zombies to take away) and
   * { type: 'over', wave }. Of the stones: { type: 'throwers' } (the game's first one who throws is out), { type: 'stone', ...a stone of
   * `stones` } (it left the hand), { type: 'stoneHit', n, id, name, damage, x, y, z, from } (player `name` hit), { type: 'stoneOn', n, id, x,
   * y, z } (another zombie in its way) and { type: 'stoneEnd', n, name, m, glass, x, y, z } (it broke on what stands there). `players` may
   * have `lag` (ms their own page is behind) and `tall` (m).
   */
  tick(now, dt, players) {
    const ev = [];
    if (this.phase === 'over') {
      for (const z of this.zombies.values()) z.speed = 0;
      return ev;
    }
    const fighters = players.filter((p) => p.fighter);
    const targets = fighters.filter((p) => p.alive);
    if (this.phase === 'break' && now >= this.until) this.begin(now, fighters.length, ev);
    if (this.wave >= this.first && fighters.length && !targets.length) {
      this.phase = 'over';
      ev.push({ type: 'over', wave: this.wave });
      return ev;
    }
    if (now - this.fieldAt >= ZOMBIE.fieldEvery) {
      // From where the players can be got at (the house when nobody fights), as far as the zombies up need it.
      this.fieldAt = now;
      this.seedAll(targets);
      const from = [];
      for (const p of targets) {
        const s = this.seeds.get(p.name);
        if (s) from.push(s.node);
        if (s?.far >= 0) from.push(s.far); // on a ladder or a bridge: from both its ends
      }
      // The zombies' nodes it waits for: not those further than the field reaches as the crow flies
      // (they can't be settled: the search would go on to its end), who head for the players straight.
      const up = [];
      const srcs = targets.length ? targets : [this.home];
      let standing = 0;
      for (const z of this.zombies.values()) {
        if (z.act === 'down') continue;
        standing++;
        let crow = Infinity;
        for (const p of srcs) crow = Math.min(crow, Math.hypot(p.x - z.x, p.z - z.z));
        if (crow < ZOMBIE.fieldReach - 5) up.push(z.node);
      }
      // With a zombie to come out before the next field (one still to come, room under the cap) or one to bring back
      // (rehome), it waits for the places where they may come out too, so pick() knows which of them the way from the
      // players reaches: those up to spawnMax, and once pick() looks further (three looks found nothing) those as far
      // as it looks.
      const due = (this.toSpawn || this.bigs) && standing < this.cap && !this.resting && now + ZOMBIE.fieldEvery >= this.nextSpawn;
      const must = up.length;
      const placing = this.phase === 'wave' && (due || this.lostDue(now));
      if (placing) {
        this.measureSpots(targets);
        const joined = this.joinedRegions(targets);
        const far = this.starved >= 3 || this.lostDue(now) ? ZOMBIE.fieldReach - 15 : ZOMBIE.spawnMax;
        for (let i = 0; i < this.spots.length; i++) {
          const d = this.spotD[i];
          if (d >= ZOMBIE.spawnMin + 1 && d <= far && joined.has(this.nav.region(this.spots[i].node))) up.push(this.spots[i].node);
        }
      }
      if (this.riders.length) this.crowd(now);
      this.nav.field(from.length ? from : [this.homeNode], up, false, must);
      if (this.riders.length) {
        this.fieldBig(now, targets);
        this.queue(now);
      }
      this.perched(now, targets, ev);
      if (this.phase === 'wave' && targets.length) this.rehome(now, targets, ev);
      this.lookout(targets);
    }
    if (this.phase === 'wave') this.spawn(now, targets, ev);
    this.follow(now, targets);
    this.move(now, dt, targets, ev);
    if (this.stones.size) this.fly(now, targets, ev);
    const gone = [];
    for (const z of this.zombies.values()) if (z.act === 'down' && now - z.downAt > ZOMBIE.downMs) gone.push(z.id);
    for (const id of gone) this.zombies.delete(id);
    if (gone.length) ev.push({ type: 'gone', ids: gone });
    if (this.phase === 'wave' && this.left === 0) {
      this.phase = 'break';
      const ms = breakAfter(this.wave);
      this.until = now + ms;
      ev.push({ type: 'cleared', wave: this.wave, ms });
    }
    return ev;
  }

  /**
   * Everything waits `ms` longer (the host's freeze, server/modes.mjs hold): the break, the next one out, each zombie's own
   * moments, how long a player is out of reach. They stand meanwhile. A stone in the air is gone: the pages saw it land.
   */
  hold(ms) {
    for (const k of ['until', 'nextSpawn', 'resting']) if (this[k] > 0) this[k] += ms;
    for (const z of this.zombies.values()) {
      z.speed = 0;
      for (const k of TIMES) if (z[k] > 0) z[k] += ms;
      if (z.round) z.round.until += ms;
    }
    this.stones.clear();
    for (const by of [this.perch, this.warned, this.shielded, this.loud]) for (const name of Object.keys(by)) by[name] += ms;
    for (const [id, at] of this.shoved) this.shoved.set(id, at + ms);
    for (const w of this.went.values()) {
      w.since += ms;
      w.at += ms;
    }
  }

  /** The next wave: its size for the players who fight, its runners and big ones, how fast they come. */
  begin(now, players, ev) {
    this.phase = 'wave';
    this.fieldAt = -Infinity; // a field (and the spots' distances) for the wave's first zombies
    this.wave++;
    if (this.mixOf) this.mix = this.mixOf(this.wave);
    this.players = Math.max(1, players);
    this.kind = waveKind(this.wave);
    if (this.wave > ZOMBIE.runFrom) this.ran = true; // the first runners' heads-up is for the wave they first come in, not for a chosen later one
    this.toSpawn = waveCount(this.wave, this.players);
    this.runners = this.kind === 'rush' ? this.toSpawn : runnersOf(this.wave, this.toSpawn);
    this.bigs = bigOf(this.wave);
    this.bigAt = Math.floor(this.toSpawn * ZOMBIE.bigAt); // the big ones come once a good part of the wave is out
    this.cap = aliveCap(this.players, this.wave);
    this.nextSpawn = now + 400;
    this.sides.fill(0);
    for (const [k, c] of this.worn) if (c < 0.2) this.worn.delete(k); else this.worn.set(k, c / 2);
    this.plan();
    // Which of its regular zombies throw stones: by the wave's own dice (a duel's rooms get the same ones), spread over it, never the first nor the last.
    const throwers = throwersOf(this.wave, this.toSpawn, this.kind, this.players);
    this.hurls = Array.from({ length: throwers }, (_, i) => Math.floor(((i + 0.2 + 0.6 * this.mix()) / throwers) * this.toSpawn));
    this.out = 0;
    ev.push({ type: 'wave', wave: this.wave, count: this.toSpawn + this.bigs, big: this.bigs > 0, bigs: this.bigs, runners: this.runners, sort: this.kind });
  }

  /**
   * The wave's pulses, thrown with its own dice (`mix`) before any of its zombies: in the Zombies duel both rooms get the
   * same pulses in the same order, and still the same k-th zombie. Each: `n` regular zombies and `bigs` big ones, from
   * `ways` sides, then a rest (`rest`) or the next pulse `gap` ms on. The pulse that brings the big ones comes after a
   * rest, from a side each, with its escort.
   */
  plan() {
    const crowd = past(this.players);
    const rush = this.kind === 'rush';
    const size = (ZOMBIE.pulse + ZOMBIE.pulsePer * this.players + ZOMBIE.crowdPulse * crowd) * (1 + ZOMBIE.pulseGrow * (this.wave - 1)) * (rush ? ZOMBIE.rushPulse : 1);
    // Past lateFrom the floor itself comes down, lateGap a wave, to lateGapLeast.
    const least = Math.max(ZOMBIE.lateGapLeast, ZOMBIE.gapLeast - ZOMBIE.lateGap * lateOf(this.wave));
    const quick = Math.max(least, (1 - ZOMBIE.gapShrink * (this.wave - 1)) / (1 + ZOMBIE.crowdGap * crowd));
    const [g0, g1] = ZOMBIE.pulseGap.map((g) => g * quick);
    const [k0, k1] = ZOMBIE.peak;
    const out = [];
    let left = this.toSpawn;
    let bigs = this.bigs;
    let inPeak = 0;
    let peak = k0 + Math.floor(this.mix() * (k1 - k0 + 1));
    while (left > 0 || bigs > 0) {
      const n = Math.min(left, Math.max(1, Math.round(size * (0.75 + 0.5 * this.mix()))));
      const out0 = this.toSpawn - left;
      const big = bigs > 0 && (out0 >= this.bigAt || left - n <= 0) ? bigs : 0;
      if (big && out.length) out[out.length - 1].rest = true; // the calm before it
      const ways = big ? Math.max(1, Math.min(3, big)) : rush ? 3 : n <= 3 ? 1 : n <= 6 ? 2 : 2 + Math.floor(this.mix() * 2);
      const p = { n, bigs: big, ways, rest: false, gap: g0 + this.mix() * (g1 - g0) };
      out.push(p);
      left -= n;
      bigs -= big;
      if (big || rush || ++inPeak >= peak) {
        p.rest = true;
        inPeak = 0;
        peak = k0 + Math.floor(this.mix() * (k1 - k0 + 1));
      }
    }
    this.pulses = out;
    this.pi = 0;
    this.cur = null;
    this.resting = 0;
    this.hasten = false;
  }

  /**
   * Where each player can be got at, and whether a zombie can reach them there at all: a floor at their
   * level within a swipe (beside them, or under a counter or a car's roof they stand on), joined to
   * where zombies come out, with nothing between it and them.
   */
  seedAll(targets) {
    this.seeds.clear();
    for (const p of targets) {
      const s = this.reachOf(p);
      if (s) this.seeds.set(p.name, s);
    }
  }

  /**
   * Where a zombie can get at a player at (x, y, z): a floor joined to where zombies come out, theirs
   * or one within a swipe's start with nothing between (`ok`); else, out of reach for good (perched),
   * the nearest floor at their level all the same (the zombies gather there). Null with none at all.
   */
  reachOf(p) {
    const nav = this.nav;
    if (this.spotVersion !== nav.version) {
      // The ground zombies come out on (worked out again when a pane broke or was mended). Not a closed-off garden with a place
      // or two in it: with the other players elsewhere nobody ever comes out there, and it would count as within reach.
      this.spotVersion = nav.version;
      const count = new Map();
      for (const s of this.spots) count.set(nav.region(s.node), (count.get(nav.region(s.node)) ?? 0) + 1);
      const most = Math.max(...count.values());
      this.spotRegions = new Set([...count.keys()].filter((r) => count.get(r) * 20 > most));
    }
    const joined = (k) => this.spotRegions.has(nav.region(k));
    const fits = (k, x, z, gap) => joined(k) && (!gap || (gap <= ZOMBIE.attackFrom - 0.05 && nav.reach(x, nav.y(k, x, z) + 1.3, z, p.x, p.y + 1, p.z)));
    const s = nav.seed(p.x, p.y, p.z, fits);
    if (s) return { ...s, ok: true };
    // On a ladder or a bridge: a zombie comes after them from either end of it. On a rope none does: they wait at its ends.
    const on = nav.wayBy?.(p.x, p.y, p.z);
    if (on) {
      const { a, b } = on.w >= 0 ? nav.ways[on.w] : { a: nav.locate(...on.c.spec.a), b: nav.locate(...on.c.spec.b) };
      const ends = [a, b].filter((k) => k >= 0 && joined(k));
      if (ends.length) return { node: ends[0], far: ends[1] ?? -1, gap: 0, x: p.x, z: p.z, ok: on.w >= 0, on: on.w, ...(on.c.rope ? { rope: true } : {}) };
    }
    const any = nav.seed(p.x, p.y, p.z, joined) ?? nav.seed(p.x, p.y, p.z);
    return any ? { ...any, ok: false } : null;
  }

  /** How much longer each climb counts now: who is on it and who waits for it, one after the other. */
  crowd(now) {
    const { ways } = this.nav;
    this.riders.forEach((l, w) => (this.busy[w] = l.length));
    for (const z of this.zombies.values()) {
      if (z.act === 'down' || z.on) continue;
      if (z.queue) this.busy[z.queue.w]++;
      else if (z.round && now < z.round.until) this.busy[z.round.w]++;
    }
    for (let w = 0; w < ways.length; w++) this.busy[w] = Math.max(0, this.busy[w] - 1) * ways[w].each;
    this.nav.measure(this.busy);
  }

  /**
   * After each field: the climb each zombie is about to take, if one is a few steps ahead of it. Who stands in line for one
   * already stays there, except those at the back of it for whom the way round is shorter: with all of them looking at
   * the field alone, the whole line would turn round at once whenever another way got shorter, and back again.
   */
  queue(now) {
    const nav = this.nav;
    const lines = new Map();
    for (const z of this.zombies.values()) {
      if (z.act === 'down' || z.on || z.fall) continue;
      const big = z.kind === BIG && this.bigField;
      if (z.queue) {
        const s = this.foot(z.queue), d = Math.hypot(s[0] - z.x, s[2] - z.z);
        if (d < ZOMBIE.queueFrom && Math.abs(s[1] - z.y) < 1 && this.straightTo(z, z.queue)) {
          const line = z.queue.w * 2 + (z.queue.up ? 1 : 0);
          if (!lines.has(line)) lines.set(line, []);
          lines.get(line).push([d, z]);
          continue;
        }
        z.queue = null;
      }
      for (let k = z.node, n = 0; k >= 0 && n < 7; n++) {
        const e = nav.way(k, big);
        if (e) {
          if (this.straightTo(z, e)) z.queue = { w: e.w, up: e.up };
          break;
        }
        k = nav.next(k, big);
      }
    }
    for (const [line, l] of lines) {
      const w = line >> 1, up = (line & 1) === 1, { a, b, c, each } = nav.ways[w];
      l.sort((p, q) => p[0] - q[0]);
      l.forEach(([d, z], i) => {
        const big = z.kind === BIG && this.bigField;
        const wait = (this.riders[w].length + i) * each + (up ? c.up : c.down).time;
        if (nav.distance(z.node, big) + ZOMBIE.roundBy >= d + wait * ZOMBIE.wayPace + nav.distance(up ? b : a, big)) return;
        z.queue = null;
        z.round = { w, until: now + ZOMBIE.roundMs };
      });
    }
  }

  /**
   * Whether zombie `z` can walk straight to where one gets on climb `e`. In line it does just that; with the edge of a deck or a
   * chimney in between it goes on by the field until it can, or it would stand against that edge.
   */
  straightTo(z, e) {
    const s = this.foot(e), k = this.nav.walk(z.node, z.x, z.z, s[0], s[2]);
    return k >= 0 && Math.abs(this.nav.y(k, s[0], s[2]) - s[1]) < 0.6;
  }

  /** Where one stands to get on a climb ([x, y, z]): at its foot, or at its head to go down. */
  foot({ w, up }) {
    const way = this.nav.ways[w];
    return up ? way.foot : way.head;
  }

  /**
   * The big ones fit on some climbs only (`big`: a low edge they haul themselves over). With a player up where no such way
   * leads they go by a field of their own: to who they can get at, else to the feet of the climbs nearest that player,
   * where they wait for them to come down.
   */
  fieldBig(now, targets) {
    const nav = this.nav;
    this.bigField = false;
    const bigs = [];
    for (const z of this.zombies.values()) if (z.kind === BIG && z.act !== 'down') bigs.push(z.node);
    if (!bigs.length || !targets.some((p) => nav.aloft(this.seeds.get(p.name)?.node ?? -1) || this.seeds.get(p.name)?.on >= 0)) return;
    // They are slow: once a second does, as long as nobody went up or came down and each of them has its way.
    const who = targets.map((p) => `${p.name}:${nav.region(this.seeds.get(p.name)?.node ?? -1, true)}:${(this.seeds.get(p.name)?.on ?? -1) >= 0}`).join(' ');
    if (who === this.bigWho && now - this.bigAt < ZOMBIE.fieldEvery * 1.5 && bigs.every((k) => nav.distance(k, true) < Infinity)) {
      this.bigField = true;
      return;
    }
    this.bigWho = who;
    this.bigAt = now;
    const from = [];
    for (const r of new Set(bigs.map((k) => nav.region(k, true)))) for (const p of targets) {
      const s = this.seeds.get(p.name);
      if (!s) continue;
      if (nav.region(s.node, true) === r && !(s.on >= 0)) {
        from.push(s.node);
        continue;
      }
      const feet = [];
      for (const { c, a, b } of nav.ways) for (const [k, at] of [[a, c.spec.a], [b, c.spec.b]]) if (nav.region(k, true) === r) feet.push([Math.hypot(at[0] - p.x, at[2] - p.z), k]);
      feet.sort((f, g) => f[0] - g[0]);
      for (const f of feet.slice(0, 3)) from.push(f[1]);
    }
    if (!from.length) return;
    nav.field(from, bigs, true, bigs.length);
    // One too far from that way up to know it: to the foot of a climb near it, for now.
    const lost = bigs.filter((k) => nav.distance(k, true) === Infinity);
    if (lost.length) {
      const known = from.length;
      for (const k of lost) {
        const feet = nav.ways.flatMap(({ a, b }) => [a, b]).filter((q) => nav.region(q, true) === nav.region(k, true));
        const off = (q) => Math.hypot(nav.px(q) - nav.px(k), nav.pz(q) - nav.pz(k));
        if (feet.length) from.push(feet.reduce((p, q) => (off(q) < off(p) ? q : p)));
      }
      if (from.length > known) nav.field(from, bigs, true);
    }
    this.bigField = true;
  }

  /** Who stands out of every zombie's reach during a wave: warned after a moment, out of the wave if they stay. */
  perched(now, targets, ev) {
    const names = new Set();
    for (const p of targets) {
      names.add(p.name);
      const s = this.seeds.get(p.name);
      if (this.phase !== 'wave' || s?.ok) {
        delete this.perch[p.name];
        delete this.warned[p.name];
        continue;
      }
      const since = (this.perch[p.name] ??= now);
      const warn = s?.rope ? ZOMBIE.ropeWarn : ZOMBIE.perchWarn;
      if (!this.warned[p.name] && now - since >= warn) {
        this.warned[p.name] = now;
        ev.push({ type: 'perch', name: p.name, ms: ZOMBIE.perchMs });
      } else if (this.warned[p.name] && now - this.warned[p.name] >= ZOMBIE.perchMs) {
        delete this.perch[p.name];
        delete this.warned[p.name];
        ev.push({ type: 'perchOut', name: p.name });
      }
    }
    for (const name of Object.keys(this.perch)) if (!names.has(name)) {
      delete this.perch[name];
      delete this.warned[name];
    }
  }

  /** Each spot's distance to the nearest player who fights (the house when nobody does), for the spawns until the next field. */
  measureSpots(targets) {
    const from = targets.length ? targets : [this.home];
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i];
      let d = Infinity;
      for (const p of from) {
        const dx = p.x - s.x, dz = p.z - s.z;
        const e = dx * dx + dz * dz;
        if (e < d) d = e;
      }
      this.spotD[i] = Math.sqrt(d);
    }
  }

  /**
   * Zombies out of the ground, a pulse at a time (plan), one zombie every ZOMBIE.stagger ms while there is room under the
   * cap: each side's group round the first of it to come out, the sides of one pulse round the players from one another.
   */
  spawn(now, targets, ev) {
    if (!this.toSpawn && !this.bigs) return;
    let up = 0;
    let throwing = 0;
    for (const z of this.zombies.values()) {
      if (z.act === 'down') continue;
      up++;
      if (z.hurler) throwing++;
    }
    const calm = up <= ZOMBIE.calm + Math.round(ZOMBIE.calmPer * this.players);
    if (this.resting) {
      // A rest: once the peak is beaten (or it went on too long), a short quiet, then the next build-up.
      if (!calm && now < this.resting) return;
      this.resting = 0;
      this.nextSpawn = Math.max(this.nextSpawn, now + ZOMBIE.rest);
    } else if (this.hasten && calm) {
      // Between two pulses of a peak: the last one beaten already, the next comes sooner.
      this.hasten = false;
      this.nextSpawn = Math.min(this.nextSpawn, now + 1500);
    }
    if (now < this.nextSpawn || up >= this.cap) return;
    if (!this.cur) {
      const p = this.pulses[this.pi] ?? { n: this.toSpawn, bigs: this.bigs, ways: 2, rest: false, gap: ZOMBIE.pulseGap[0] };
      this.cur = { n: Math.min(p.n, this.toSpawn), bigs: Math.min(p.bigs, this.bigs), ways: p.ways, rest: p.rest, gap: p.gap, k: 0, miss: 0, lanes: [] };
      this.hasten = false;
    }
    const cur = this.cur;
    const big = cur.bigs > 0;
    // Now and then one of a pulse comes alone from a place of its own (not a side's first, not a big one).
    const stray = !big && cur.k >= cur.ways && this.rand() < ZOMBIE.stray;
    const lane = stray ? { anchor: null, used: [] } : (cur.lanes[cur.k % cur.ways] ??= { anchor: null, used: [], spread: ZOMBIE.groupSpread + this.rand() * (ZOMBIE.groupSpreadMax - ZOMBIE.groupSpread) });
    const at = this.pick(targets, false, lane.anchor ? lane : { anchor: null, others: cur.lanes.filter((l) => l.anchor).map((l) => l.anchor) });
    if (!at) {
      // No room round its side's first (all in someone's sight now): that side starts afresh elsewhere.
      if (lane.anchor && ++cur.miss >= 2) [lane.anchor, cur.miss] = [null, 0];
      this.nextSpawn = now + 500;
      return;
    }
    cur.miss = 0;
    if (!stray) {
      if (!lane.anchor) lane.anchor = { x: at.x, z: at.z };
      lane.used.push(at.spot);
    }
    cur.k++;
    const run = !big && this.runners > 0 && this.mix() < this.runners / Math.max(1, this.toSpawn);
    if (big) {
      this.bigs--;
      cur.bigs--;
    } else {
      this.toSpawn--;
      cur.n--;
      if (run) this.runners--;
    }
    const s = zombieStats(this.wave, big, this.mix(), run);
    if (big && this.players > ZOMBIE.crowd) s.hp = Math.round(s.hp * (1 + ZOMBIE.crowdBig * past(this.players))); // as long to beat as for eight
    const id = this.nextId++;
    // One who throws is due: a walker's place (with as many up as may be, or a runner's turn: the next one's).
    const hurler = !big && !run && this.hurls.length > 0 && this.out >= this.hurls[0] && throwing < throwersUp(this.players);
    if (hurler) this.hurls.shift();
    if (!big) this.out++;
    const walker = big || run ? 0 : WALKERS[Math.floor(this.mix() * WALKERS.length)]; // (thrown for one with stones too: the zombies after it are the same)
    const kind = big ? BIG : run ? RUNNER : hurler ? HURLER : walker;
    const yaw = Math.atan2(this.home.x - at.x, this.home.z - at.z);
    this.zombies.set(id, fresh({
      id, kind, x: at.x, y: this.nav.y(at.node, at.x, at.z), z: at.z, node: at.node, yaw, top: s.speed, hp: s.hp, max: s.hp, damage: s.damage,
      lunger: !big && !run && !hurler && this.wave >= ZOMBIE.lungeFrom && id % ZOMBIE.lungeOf === 0, hurler,
    }, now));
    this.nextSpawn = now + (this.players > ZOMBIE.crowd ? ZOMBIE.crowdStagger : ZOMBIE.stagger);
    if ((cur.n <= 0 || !this.toSpawn) && (cur.bigs <= 0 || !this.bigs)) {
      // The pulse is out: a rest after a peak, else the next pulse of it.
      this.cur = null;
      this.pi++;
      if (cur.rest) this.resting = now + ZOMBIE.restMax;
      else [this.nextSpawn, this.hasten] = [now + cur.gap, true];
    }
    ev.push({ type: 'spawn', id });
    if (run && !this.ran) {
      this.ran = true;
      ev.push({ type: 'runners' });
    }
    if (hurler && !this.hurled) {
      this.hurled = true;
      ev.push({ type: 'throwers' });
    }
  }

  /**
   * Where the next zombie comes out: a spot anywhere over the open ground that is joined to a player,
   * never closer than ZOMBIE.spawnMin to any of them, out of everyone's sight. Chosen at random,
   * weighted: most from spawnBest to spawnFar m away along the way (where the last field reaches: a spot
   * just behind a house but far round it weighs as far as its way is), fewer further; a side round the
   * players that had fewer of this wave's groups weighs more, and the last few spots hardly at all.
   * `lane` (spawn): with an `anchor`, the rest of a side's group, within its spread of it (groupSpread to groupSpreadMax) (and
   * not twice on one spot, `used`, where another will do); else a side's first, a quarter turn round the
   * players at least from the `others` of its pulse where it can. With nobody fighting, round the house.
   * Only where the last distance field reaches (a zombie that comes out there has its way to the players; past the
   * field it would walk at them as the crow flies and stand against a wall): the rule without that only after twenty
   * looks found nothing (10 s; by then the look goes past spawnMax and into sight too, see `fair`). `again`: for one
   * brought back (rehome), which leaves the count of looks as it is.
   */
  pick(targets, again = false, lane = null) {
    for (const way of this.starved >= 20 ? [true, false] : [true]) {
      const at = this.pickWith(targets, way, again, lane);
      if (at) return at;
    }
    if (!again) this.starved++;
    return null;
  }

  /** m: how far a player sees a zombie on open ground this wave: into the fog, in one. */
  sight() {
    return this.kind === 'fog' ? ZOMBIE.fogSight : ZOMBIE.sightCut;
  }

  /** The regions of the players' floors (where each can be got at), or the house's with nobody fighting. */
  joinedRegions(targets) {
    const joined = new Set();
    for (const p of targets) {
      const s = this.seeds.get(p.name);
      if (s) joined.add(this.nav.region(s.node));
    }
    if (!joined.size) joined.add(this.nav.region(this.homeNode));
    return joined;
  }

  /** One look for pick(): `way`, only spots the last field reaches. */
  pickWith(targets, way, again, lane = null) {
    const nav = this.nav;
    const anchor = lane?.anchor ?? null;
    const others = lane?.others ?? [];
    const spread = lane?.spread ?? ZOMBIE.groupSpread;
    const from = targets.length ? targets : [this.home];
    let mx = 0, mz = 0;
    for (const p of from) {
      mx += p.x;
      mz += p.z;
    }
    mx /= from.length;
    mz /= from.length;
    const joined = this.joinedRegions(targets);
    const { spawnMin: lo, spawnBest: best, spawnFar: far, spawnMax: max } = ZOMBIE;
    const weight = new Float64Array(this.spots.length);
    let total = 0;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i];
      const d = this.spotD[i];
      if (d < lo + 1 || d >= ZOMBIE.fieldReach - 15 || !joined.has(nav.region(s.node))) continue;
      const way0 = nav.distance(s.node);
      if (way && way0 === Infinity) continue;
      if (anchor) {
        // The rest of a side's group: round its first, any spot there alike (one already used much less).
        if (Math.abs(s.x - anchor.x) > spread || Math.abs(s.z - anchor.z) > spread || Math.hypot(s.x - anchor.x, s.z - anchor.z) > spread) continue;
        weight[i] = lane.used.includes(i) ? 0.1 : 1;
        total += weight[i];
        continue;
      }
      // How far it is along the way, where the field says (never less than as the crow flies).
      const e = way0 < Infinity ? Math.max(d, way0) : d;
      // Past spawnMax only as a last resort (far ones take long to come, and the field must reach them):
      // more so after a few looks found nothing nearer out of everyone's sight.
      if (e > max) {
        const w = this.starved >= 3 ? 0.15 : 1e-6;
        weight[i] = w;
        total += w;
        continue;
      }
      let w = e < best ? Math.max(0.05, (e - lo) / (best - lo)) : e <= far ? 1 : 1 - (0.9 * (e - far)) / (max - far);
      w /= (1 + this.sides[side(s.x, s.z, mx, mz)]) ** 2;
      const near = ZOMBIE.recentNear;
      for (const r of this.recent) if (Math.abs(r.x - s.x) < near && Math.abs(r.z - s.z) < near && Math.hypot(r.x - s.x, r.z - s.z) < near) w *= ZOMBIE.recentWeight;
      w /= 1 + ZOMBIE.wornWeight * (this.worn.get(square(s.x, s.z)) ?? 0);
      // Another side of the same pulse: a quarter turn round the players at least, where there is room.
      const sx = s.x - mx, sz = s.z - mz, sl = Math.hypot(sx, sz) || 1;
      for (const o of others) {
        const ox = o.x - mx, oz = o.z - mz;
        if ((sx * ox + sz * oz) / (sl * (Math.hypot(ox, oz) || 1)) > ZOMBIE.flank) w *= 0.02;
      }
      weight[i] = w;
      total += w;
    }
    const tries0 = this.starved >= 1 ? 48 : 14;
    for (let tries = 0; tries < tries0 && total > 1e-9; tries++) {
      let r = this.rand() * total;
      let i = 0;
      for (; i < weight.length - 1; i++) {
        r -= weight[i];
        if (r <= 0 && weight[i] > 0) break;
      }
      if (!(weight[i] > 0)) continue; // rounding ran past the last spot with a weight
      const s = this.spots[i];
      total -= weight[i];
      weight[i] = 0;
      // As things are now (the players moved since the last field): far enough from all, seen by none
      // (only after 10 s with nowhere else, past sightCut - 10 m: a wave never stalls for good).
      // Deep in a wood (s.wood) and spawnBest off, one may come out in sight: from between the trees.
      const fair = (x, z) => {
        for (const p of targets) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < lo || (d < this.sight() && !(s.wood && d >= best) && this.inSight(p, x, nav.ground(x, z), z) && !(this.starved >= 20 && d > this.sight() - 10))) return false;
        }
        return true;
      };
      if (!fair(s.x, s.z)) continue;
      if (!again) {
        this.starved = 0;
        if (!anchor) {
          // A group's first (or one alone): its side counts once for the group.
          this.sides[side(s.x, s.z, mx, mz)]++;
          this.recent.push(s);
          if (this.recent.length > ZOMBIE.recentKeep) this.recent.shift();
          const q = square(s.x, s.z);
          this.worn.set(q, (this.worn.get(q) ?? 0) + 1);
        }
      }
      for (let k = 0; k < 6; k++) {
        const x = s.x + (this.rand() - 0.5), z = s.z + (this.rand() - 0.5);
        if (nav.locate(x, nav.ground(x, z), z) === s.node && fair(x, z)) return { x, z, node: s.node, spot: i };
      }
      return { x: s.x, z: s.z, node: s.node, spot: i };
    }
    return null;
  }

  /** Whether nothing stands between player `p` and a zombie's place outdoors: over the houses, with one of them up on a roof. */
  inSight(p, x, y, z) {
    const nav = this.nav;
    if (this.riders.length && (p.y - nav.ground(p.x, p.z) > 2.2 || y - nav.ground(x, z) > 2.2)) return nav.sees(p.x, p.y + 1.6, p.z, x, y + 1.2, z);
    return nav.clear(x, z, p.x, p.z, true);
  }

  /**
   * After each distance field: which zombies hurry (ZOMBIE.hurry), those further than hurryFrom along the way from every
   * player who fights and in nobody's sight (as far as sightFar; with a house between, through its walls as a swipe is).
   */
  lookout(targets) {
    const nav = this.nav;
    for (const z of this.zombies.values()) {
      z.hurry = false;
      if (z.act === 'down' || !targets.length || this.phase !== 'wave') continue;
      const way = nav.distance(z.node, z.kind === BIG && this.bigField);
      if (!(way > ZOMBIE.hurryFrom) || way === Infinity) continue;
      let seen = false;
      for (const p of targets) {
        const d = Math.hypot(p.x - z.x, p.z - z.z);
        if (d > ZOMBIE.sightFar) continue;
        const inside = (z.node >= nav.outdoor && !(z.node >= nav.roof)) || (nav.inHouse(p.x, p.z) && !(this.seeds.get(p.name)?.node >= nav.roof));
        if (inside ? nav.reach(p.x, p.y + 1.6, p.z, z.x, z.y + 1.4, z.z) : this.inSight(p, z.x, z.y, z.z)) {
          seen = true;
          break;
        }
      }
      z.hurry = !seen;
    }
  }

  /** Whether a zombie has had no way to the players for ZOMBIE.lostMs (rehome may bring it back). */
  lostDue(now) {
    for (const z of this.zombies.values()) if (z.act !== 'down' && z.lostAt !== undefined && now - z.lostAt >= ZOMBIE.lostMs) return true;
    return false;
  }

  /**
   * After each distance field in a wave: a zombie the field did not reach (it has no way to the players: it came out
   * where the way round is longer than the field, or its player went where it can't follow) for ZOMBIE.lostMs, and out
   * of every fighter's sight (as a place to come out must be: pick's rule), goes, and the same zombie (its kind, health
   * and pace) comes out afresh where pick() finds a place the field reaches: a 'gone' and a 'spawn'. A wave never
   * waits on a zombie that can't come. Those that can't be brought back now wait for the next field.
   */
  rehome(now, targets, ev) {
    for (const z of [...this.zombies.values()]) {
      if (z.act === 'down' || this.nav.distance(z.node, z.kind === BIG && this.bigField) < Infinity) {
        z.lostAt = undefined;
        continue;
      }
      z.lostAt ??= now;
      if (now - z.lostAt < ZOMBIE.lostMs) continue;
      if (z.on || z.fall || targets.some((p) => Math.hypot(p.x - z.x, p.z - z.z) < this.sight() && this.inSight(p, z.x, z.y, z.z))) continue;
      const at = this.pick(targets, true);
      if (!at) continue;
      const id = this.nextId++;
      const yaw = Math.atan2(this.home.x - at.x, this.home.z - at.z);
      this.zombies.delete(z.id);
      this.zombies.set(id, fresh({ id, kind: z.kind, x: at.x, y: this.nav.y(at.node, at.x, at.z), z: at.z, node: at.node, yaw, top: z.top, hp: z.hp, max: z.max, damage: z.damage, lame: z.lame }, now));
      this.rehomed = (this.rehomed ?? 0) + 1;
      ev.push({ type: 'gone', ids: [z.id] }, { type: 'spawn', id });
    }
  }

  /** Every zombie that is up: a step towards the nearest player, or a swipe at them. */
  move(now, dt, targets, ev) {
    if (this.riders.length) for (const z of this.zombies.values()) if (z.fall) this.falling(z, now, dt);
    const list = [...this.zombies.values()].filter((z) => z.act !== 'down' && !z.fall);
    // Apart: two zombies in one another (on one floor) are pushed out (m/s), so a crowd spreads round its player.
    const push = new Map(list.map((z) => [z, { x: 0, z: 0 }]));
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const p = list[a];
        const q = list[b];
        if (p.on && q.on) continue; // on a climb: one after the other there (ride), and whoever is on foot keeps out of its way
        const r = (p.kind === BIG ? ZOMBIE.bigRadius : ZOMBIE.radius) + (q.kind === BIG ? ZOMBIE.bigRadius : ZOMBIE.radius);
        let dx = p.x - q.x;
        let dz = p.z - q.z;
        if (dx >= r || -dx >= r || dz >= r || -dz >= r) continue; // nearly all pairs
        const d = Math.hypot(dx, dz);
        if (d >= r || Math.abs(p.y - q.y) > 1.2) continue;
        if (d < 1e-3) [dx, dz] = [Math.sin(p.id), Math.cos(p.id)];
        const f = ((r - d) / r) * 2.5 / Math.max(d, 1e-3);
        push.get(p).x += dx * f;
        push.get(p).z += dz * f;
        push.get(q).x -= dx * f;
        push.get(q).z -= dz * f;
      }
    }
    for (const z of list) if (z.on) this.ride(z, now, dt, targets, ev); else this.step(z, now, dt, targets, push.get(z), ev);
  }

  /** The climb zombie `z` goes for from where it is ({ w, up }), or null: the way on, the one it waits by, the one its player hangs on. */
  climbOf(z, tgt, big) {
    const e = z.queue ?? this.nav.way(z.node, big);
    if (e) return e;
    const w = tgt ? this.seeds.get(tgt.name)?.on ?? -1 : -1;
    if (w < 0 || (z.kind === BIG && !this.nav.ways[w].c.big)) return null;
    for (const up of [true, false]) {
      const s = this.foot({ w, up });
      if (Math.hypot(s[0] - z.x, s[2] - z.z) < 1.6 && Math.abs(s[1] - z.y) < 0.8 && this.straightTo(z, { w, up })) return { w, up };
    }
    return null;
  }

  /** Whether there is room to get on climb `w`: nobody on it the other way, and the last one on it far enough along. */
  room(w, up) {
    const l = this.riders[w];
    if (!l.length) return true;
    const s = this.foot({ w, up }), gap = this.nav.ways[w].c.gap;
    return l.every((q) => q.on.up === up && Math.hypot(q.x - s[0], q.y - s[1], q.z - s[2]) >= gap);
  }

  /**
   * On a climb: from now on `ride` moves it. Its node is the one it is going to. Over a low edge it is up in a moment, but not
   * beside one of the `targets` up there: they see its hands on that edge as long as on a gutter (`wait`).
   */
  mount(z, { w, up }, targets = []) {
    const way = this.nav.ways[w], s = up ? way.c.spec.a : way.c.spec.b, [bx, by, bz] = way.c.spec.b;
    const low = up && way.c.spec.e && !way.c.spec.line && way.c.spec.e[1] - way.c.spec.a[1] <= CLIMB.low;
    const wait = low && targets.some((p) => Math.hypot(p.x - bx, p.z - bz) < ZOMBIE.mountNear && Math.abs(p.y - by) < LEVEL_HI) ? CLIMB.hold - CLIMB.brief : 0;
    z.on = { w, up, t: 0, path: up ? way.c.up : way.c.down, phase: 'go', wait, from: [z.x - s[0], z.y - s[1], z.z - s[2]] };
    z.queue = null;
    z.node = up ? way.b : way.a;
    this.riders[w].push(z);
  }

  /** Off it again (over it, or fallen). */
  leave(z) {
    const l = this.riders[z.on.w];
    l.splice(l.indexOf(z), 1);
    z.on = null;
  }

  /**
   * A zombie on a climb: on along it in time (shared/climbs.mjs), as near as `gap` to the one before it. Whoever is on the
   * same ladder within its reach it swipes at, and on a bridge whoever is before it; hauling itself over an edge it needs
   * both hands.
   */
  ride(z, now, dt, targets, ev) {
    const { on } = z;
    const { c } = this.nav.ways[on.w];
    if (z.act === 'hurt') {
      z.speed = 0;
      if (now < z.until) return;
      z.act = 'walk';
    }
    const bridge = c.spec.kind === 'bridge';
    let tgt = null, td = Infinity;
    if (bridge || on.phase === 'climb') {
      for (const p of targets) {
        const d = Math.hypot(p.x - z.x, p.z - z.z), dy = p.y - z.y;
        const same = this.seeds.get(p.name)?.on === on.w;
        if (d < td && dy > LEVEL_LO - 0.3 && dy < LEVEL_HI && (same || (bridge && d <= ZOMBIE.reach && this.canHit(z, p)))) [tgt, td] = [p, d];
      }
    }
    if (tgt) z.target = tgt.name;
    if (z.act === 'attack') {
      z.speed = 0;
      if (!z.struck && now >= z.actAt + ZOMBIE.impact) {
        z.struck = true;
        if (tgt && td <= ZOMBIE.reach) this.hurt(tgt, z, z.damage, now, ev);
      }
      if (now >= z.until) z.act = 'walk';
      return;
    }
    if (tgt && td <= ZOMBIE.attackFrom && now >= z.next) {
      Object.assign(z, { act: 'attack', actAt: now, until: now + ZOMBIE.attackMs, struck: false, next: now + ZOMBIE.swipeEvery, speed: 0 });
      return;
    }
    if (on.phase === 'hang' && on.wait > 0) {
      on.wait -= dt;
      z.speed = 0;
      return;
    }
    // Its own pace on hands and feet; the hands over the edge and a fall take as long as they take.
    const own = (z.top * (now < (z.alertUntil ?? 0) ? ZOMBIE.alert : 1) * (z.lame ? ZOMBIE.lame : 1)) / ZOMBIE.mountPace;
    const rate = on.phase === 'hang' || on.phase === 'drop' || on.phase === 'land' ? 1 : Math.max(ZOMBIE.mountRate[0], Math.min(ZOMBIE.mountRate[1], own));
    const t = Math.min(on.path.time, on.t + dt * rate);
    onCourse(on.path, t, SPOT);
    const fade = Math.max(0, 1 - t / 0.4);
    const x = SPOT.x + on.from[0] * fade, y = SPOT.y + on.from[1] * fade, zz = SPOT.z + on.from[2] * fade;
    for (const q of this.riders[on.w]) {
      if (q === z) break; // those behind it
      const d = Math.hypot(q.x - x, q.y - y, q.z - zz);
      if (d < c.gap && d < Math.hypot(q.x - z.x, q.y - z.y, q.z - z.z)) {
        z.speed = 0;
        return;
      }
    }
    // Someone stands in its way on the bridge: up to them and no further.
    if (tgt && td < ZOMBIE.attackFrom * 0.8 && Math.hypot(tgt.x - x, tgt.z - zz) < td) {
      z.speed = 0;
      return;
    }
    z.speed = Math.hypot(x - z.x, y - z.y, zz - z.z) / Math.max(dt, 1e-3);
    Object.assign(z, { x, y, z: zz, yaw: turn(z.yaw, SPOT.yaw, 7 * dt) });
    on.t = t;
    on.phase = SPOT.phase;
    if (t < on.path.time) return;
    this.leave(z);
    const k = this.nav.locate(x, y, zz, 0.6);
    if (k >= 0) z.node = k;
    z.y = this.nav.y(z.node, x, zz);
  }

  /**
   * Shot on a climb (Horde.hit): it lets go and falls straight down, to the foot of a ladder or a wall, or to what is under a
   * bridge. Half over the edge already it holds on (beaten, it stays lying there); still on its feet, it stands there.
   * True when it falls.
   */
  letGo(z, now) {
    const { on } = z, nav = this.nav;
    const { a, b, c, foot: at } = nav.ways[on.w];
    const foot = c.spec.a;
    const bridge = c.spec.kind === 'bridge';
    const low = !bridge && z.y - foot[1] < 0.3, high = !bridge && !low && z.y >= nav.y(b, z.x, z.z) - 0.35;
    if (high && z.act === 'hurt') return false;
    this.leave(z);
    if (low) {
      z.node = nav.locate(z.x, z.y, z.z, 0.3);
      if (z.node < 0) Object.assign(z, { node: a, x: at[0], z: at[2] });
      z.y = nav.y(z.node, z.x, z.z);
      return false;
    }
    if (high) {
      z.node = b;
      return false;
    }
    let to = { node: a, x: foot[0], z: foot[2] };
    if (bridge) {
      const k = nav.locate(z.x, z.y - 0.8, z.z, 0);
      const y = k >= 0 ? nav.y(k, z.x, z.z) : nav.ground(z.x, z.z);
      if (Math.abs(z.y - y) < 0.5) return false;
      to = k >= 0 ? { node: k, x: z.x, z: z.z } : nav.seed(z.x, y, z.z) ?? { node: -1, x: z.x, z: z.z };
    }
    z.fall = { v: 0, high: z.y, y: to.node >= 0 ? nav.y(to.node, to.x, to.z) : nav.ground(to.x, to.z), x: to.x, z: to.z, x0: z.x, z0: z.z };
    z.node = to.node;
    z.speed = 0;
    if (z.act === 'hurt') z.until = Infinity;
    return true;
  }

  /** A zombie in the air (letGo): down as anything falls, out from the wall to where one stands; then it lies a moment. */
  falling(z, now, dt) {
    const f = z.fall;
    f.v += 9.81 * dt;
    z.y = Math.max(f.y, z.y - f.v * dt);
    const k = f.high - f.y < 1e-3 ? 1 : (f.high - z.y) / (f.high - f.y);
    z.x = f.x0 + (f.x - f.x0) * k;
    z.z = f.z0 + (f.z - f.z0) * k;
    if (z.y > f.y + 1e-3) return;
    z.fall = null;
    if (z.act === 'hurt') z.until = now + ZOMBIE.fallMs;
  }

  /** Whether zombie `z`'s swipe reaches player `p`: nothing between them (a wall, a floor, a whole pane, a shut door). */
  canHit(z, p) {
    const arm = z.kind === BIG ? 1.8 : 1.3;
    return this.nav.reach(z.x, z.y + arm, z.z, p.x, p.y + 1, p.z) && !this.doorBetween(z.x, z.z, p.x, p.z, z.y, true);
  }

  /** A shut door whose leaf crosses the way from (ax, az) to (bx, bz) at height y, or null. `now`: as the server has it (else a shoved one is open too). */
  doorBetween(ax, az, bx, bz, y, strict = false, now = 0) {
    for (const d of this.doors) {
      if (y < d.y0 - 0.6 || y > d.y1 - 1) continue;
      if (this.doorOpen(d.id) || (!strict && now - (this.shoved.get(d.id) ?? -Infinity) < ZOMBIE.shoveMs)) continue;
      for (const l of d.leaves) if (crosses(ax, az, bx, bz, l.ax, l.az, l.bx, l.bz)) return { d, l };
    }
    return null;
  }

  step(z, now, dt, targets, push, ev) {
    const big = z.kind === BIG;
    const nav = this.nav;
    if (z.node < 0 || !nav.open(z.node)) {
      // A pane mended under it (or a node it never had): the floor where it stands.
      const k = nav.locate(z.x, z.y, z.z, 0.6);
      if (k >= 0) z.node = k;
    }
    // Its target: the nearest player at its level (a floor up or down is out of reach), else the nearest at all.
    let tgt = null;
    let td = Infinity;
    let any = null;
    let ad = Infinity;
    // Who fired a moment ago counts as nearer than they are (`aw`, `tw`: the weighed distances the choice goes by).
    let aw = Infinity;
    let tw = Infinity;
    for (const p of targets) {
      const d = Math.hypot(p.x - z.x, p.z - z.z);
      const w = d * (now < (this.loud[p.name] ?? 0) ? ZOMBIE.loud : 1);
      if (w < aw) [any, ad, aw] = [p, d, w];
      const dy = p.y - z.y;
      if (dy > LEVEL_LO && dy < LEVEL_HI && w < tw) [tgt, td, tw] = [p, d, w];
    }
    z.target = (tgt ?? any)?.name ?? null;
    // Whether its swipe would reach them from here (looked at only when they are close).
    const can = !!tgt && td <= (big ? ZOMBIE.bigReach : ZOMBIE.reach) && this.canHit(z, tgt);
    if (z.act === 'hurt') {
      if (now < z.until) {
        z.speed = 0;
        return;
      }
      z.act = 'walk';
    }
    const keep = z.hurler && (z.aim || z.act === 'walk') ? this.hurl(z, now, dt, targets, ev) : null;
    if (keep && z.aim) return;
    if (z.act === 'attack') {
      z.speed = 0;
      if (tgt) z.yaw = turn(z.yaw, Math.atan2(tgt.x - z.x, tgt.z - z.z), (big ? 1.5 : 4) * dt);
      if (!z.struck && now >= z.actAt + (big ? ZOMBIE.bigImpact : ZOMBIE.impact)) {
        z.struck = true;
        if (big) {
          // The pound: everyone close round it on its floor with nothing in between, less at the edge.
          for (const p of targets) {
            const d = Math.hypot(p.x - z.x, p.z - z.z);
            const dy = p.y - z.y;
            if (d <= ZOMBIE.bigReach && dy > LEVEL_LO && dy < LEVEL_HI && this.canHit(z, p)) this.hurt(p, z, Math.round(z.damage * (1 - (0.5 * d) / ZOMBIE.bigReach)), now, ev);
          }
        } else if (can && td <= ZOMBIE.reach) this.hurt(tgt, z, z.damage, now, ev);
      }
      if (now >= z.until) z.act = 'walk';
      return;
    }
    if (can && td <= (big ? ZOMBIE.bigFrom : ZOMBIE.attackFrom) && now >= z.next) {
      Object.assign(z, { act: 'attack', actAt: now, until: now + (big ? ZOMBIE.bigAttackMs : ZOMBIE.attackMs), struck: false, next: now + (big ? ZOMBIE.bigEvery : ZOMBIE.swipeEvery), speed: 0 });
      return;
    }
    // Where to: straight at the player close by when the way is clear (on its floor), else downhill
    // on the field, else towards them (or the house) as the crow flies.
    let gx = this.home.x;
    let gz = this.home.z;
    const lone = big && this.bigField; // by the big ones' own field
    const next = nav.next(z.node, lone);
    // The way straight at them: outdoors at both ends the squares on the line (as ever, cheap), else
    // walked step by step from floor to floor (a stair, a doorway, no drop).
    let straight = false;
    if (tgt && td < ZOMBIE.straight && !keep) {
      if (z.node < nav.outdoor && !nav.inHouse(tgt.x, tgt.z) && !(this.seeds.get(tgt.name)?.node >= nav.roof)) straight = nav.clear(z.x, z.z, tgt.x, tgt.z);
      else {
        // (looked at some seven times a second: that walk takes longer than all the rest of a step)
        if (!(now < z.lineTo) || z.lineAt !== tgt.name) {
          const end = nav.walk(z.node, z.x, z.z, tgt.x, tgt.z);
          const dy = end >= 0 ? tgt.y - nav.y(end, tgt.x, tgt.z) : 0;
          Object.assign(z, { line: end >= 0 && dy > LEVEL_LO && dy < LEVEL_HI, lineTo: now + 140, lineAt: tgt.name });
        }
        straight = z.line;
      }
    }
    // On by a climb: to its foot, and onto it once there is room; else it waits there.
    const climb = straight || keep || !this.riders.length ? null : this.climbOf(z, tgt ?? any, lone);
    let wait = false;
    if (keep) [gx, gz] = keep;
    else if (straight) [gx, gz] = [tgt.x, tgt.z];
    else if (climb) {
      const s = this.foot(climb);
      [gx, gz] = [s[0], s[2]];
      if (Math.hypot(gx - z.x, gz - z.z) < ZOMBIE.mountFrom) {
        if (this.room(climb.w, climb.up)) return void this.mount(z, climb, targets);
        wait = true;
      }
    } else if (next >= 0) [gx, gz] = [nav.px(next), nav.pz(next)];
    else if (lone && nav.distance(z.node, true) < 1) {
      // As near as a big one gets to who is up there: it waits below, looking up at them.
      wait = true;
      if (any) [gx, gz] = [any.x, any.z];
    }
    else if (tgt ?? any) [gx, gz] = [(tgt ?? any).x, (tgt ?? any).z];
    // Outdoors, runners approach from alternate flanks, then close directly for the swipe.
    if (straight && tgt && z.kind === RUNNER && td > 3 && td < 12 && z.node < nav.outdoor && !nav.inHouse(tgt.x, tgt.z)) {
      const side = z.id % 2 ? 1 : -1;
      const dx = tgt.x - z.x, dz = tgt.z - z.z;
      const distance = Math.hypot(dx, dz);
      const width = Math.min(2.2, distance * .3) * side;
      const x = tgt.x - dz / distance * width, zz = tgt.z + dx / distance * width;
      if (nav.clear(z.x, z.z, x, zz)) [gx, gz] = [x, zz];
    }
    // A shut door in the way: it shoves it open (everyone sees it swing) and stands a moment.
    const dist = Math.hypot(gx - z.x, gz - z.z);
    if (this.doors.length && dist > 0.05) {
      const ux = (gx - z.x) / dist, uz = (gz - z.z) / dist;
      const hit = this.doorBetween(z.x, z.z, z.x + ux * 0.6, z.z + uz * 0.6, z.y, false, now);
      if (hit) {
        const { d, l } = hit;
        const side = l.nx * (z.x - l.hx) + l.nz * (z.z - l.hz);
        this.shoved.set(d.id, now);
        ev.push({ type: 'door', id: d.id, dir: d.both ? (side > 0 === l.swing > 0 ? -1 : 1) : 1 });
        Object.assign(z, { act: 'attack', actAt: now, until: now + ZOMBIE.shoveFor, struck: true, speed: 0 });
        z.yaw = Math.atan2(ux, uz);
        return;
      }
    }
    const stop = wait || (can && td < (big ? ZOMBIE.bigFrom * 0.85 : ZOMBIE.attackFrom * 0.8));
    const want = dist > 0.05 ? Math.atan2(gx - z.x, gz - z.z) : z.yaw;
    z.yaw = turn(z.yaw, want, (big ? 1.6 : z.kind === RUNNER ? 5.5 : 3.2) * dt);
    // Slower while still turning round: it shuffles round, rather than sliding sideways. Slower in a
    // row of stakes too, and a moment after (shared/loot.mjs sets `slow` and `slowUntil`).
    const facing = Math.max(0, Math.cos(wrap(want - z.yaw)));
    const wading = now < (z.slowUntil ?? 0) ? z.slow ?? 1 : 1;
    // Near a music box playing (shared/loot.mjs sets `lull` and `lullUntil`, its own: a row of stakes can't overwrite them).
    const lulled = now < (z.lullUntil ?? 0) ? z.lull ?? 1 : 1;
    // Faster for a moment after it heard a shot; slower for good once shot in the legs.
    const stirred = (now < (z.alertUntil ?? 0) ? ZOMBIE.alert : 1) * (z.lame ? ZOMBIE.lame : 1);
    // Far off and out of everyone's sight: at least the hurry pace (lookout).
    const rush = z.hurry ? Math.max(1, (big ? ZOMBIE.bigHurry : ZOMBIE.hurry) / Math.max(z.top * stirred, 0.1)) : 1;
    // The lunge: a check, then a few quick steps straight at you.
    if (z.lunger && straight && !stop && td > ZOMBIE.lungeNear[0] && td < ZOMBIE.lungeNear[1] && now >= (z.lungeAt ?? 0) && !z.lame) {
      Object.assign(z, { lungeAt: now + ZOMBIE.lungeEvery, dashFrom: now + ZOMBIE.lungeWind, dashTo: now + ZOMBIE.lungeWind + ZOMBIE.lungeMs });
    }
    const dash = now >= (z.dashTo ?? 0) ? 1 : now < z.dashFrom ? 0.2 : Math.max(1, ZOMBIE.lungeSpeed / Math.max(z.top * stirred, 0.1));
    const speed = stop ? 0 : z.top * rush * dash * (0.3 + 0.7 * facing) * wading * lulled * stirred * (now < (z.climbUntil ?? 0) ? ZOMBIE.climb : 1) * (keep ? keep[2] : 1);
    const vx = Math.sin(z.yaw) * speed + push.x;
    const vz = Math.cos(z.yaw) * speed + push.z;
    const bx = z.x;
    const bz = z.z;
    // In steps of at most 20 cm, so a fast one (or a long frame alone) never skips a square.
    const parts = Math.max(1, Math.ceil((Math.hypot(vx, vz) * dt) / 0.2));
    for (let s = 0; s < parts; s++) {
      const nx = z.x + (vx * dt) / parts;
      const nz = z.z + (vz * dt) / parts;
      let k = nav.step(z.node, nx, nz);
      if (k >= 0) [z.x, z.z, z.node] = [nx, nz, k];
      else if ((k = nav.step(z.node, nx, z.z)) >= 0) [z.x, z.node] = [nx, k];
      else if ((k = nav.step(z.node, z.x, nz)) >= 0) [z.z, z.node] = [nz, k];
      else break;
    }
    const by = z.y;
    if (z.node >= 0) z.y = nav.y(z.node, z.x, z.z);
    const moved = Math.hypot(z.x - bx, z.z - bz);
    if (keep && keep[2] && moved < 0.2 * speed * dt) z.side = -z.side; // a wall, a hedge: the other way
    // A step up or down a stair's riser (a step of its own floors, none on the open ground's slopes): slower a moment.
    if (moved > 0.005 && Math.abs(z.y - by) > Math.max(0.1, ZOMBIE.steep * moved)) z.climbUntil = now + ZOMBIE.climbMs;
    z.speed = moved / Math.max(dt, 1e-3);
  }

  /** How each player goes now (m/s, over a fifth of a second), and since when they are in the game: what a stone is aimed by. */
  follow(now, targets) {
    for (const name of this.went.keys()) if (!targets.some((p) => p.name === name)) this.went.delete(name);
    for (const p of targets) {
      const w = this.went.get(p.name);
      if (!w) {
        this.went.set(p.name, { since: now, x: p.x, z: p.z, at: now, vx: 0, vz: 0 });
        continue;
      }
      const dt = (now - w.at) / 1000;
      if (dt < 0.02) continue;
      const vx = (p.x - w.x) / dt, vz = (p.z - w.z) / dt;
      const k = Math.hypot(vx, vz) > 15 ? 0 : 1 - Math.exp(-dt / 0.2); // (put somewhere else: no way of theirs)
      w.vx += (vx - w.vx) * k;
      w.vz += (vz - w.vz) * k;
      [w.x, w.z, w.at] = [p.x, p.z, now];
    }
  }

  /**
   * One with a sack of stones (shared/stones.mjs). With its feet planted (z.aim): its arm goes back, the stone leaves it, it comes out
   * of the throw. Else, a few times a second, it looks whom it can throw at: between STONE.close and STONE.far off, in its sight, one
   * up on a roof or a rope before the others, nobody a stone is on its way to. In between it keeps off the one it sees and goes a few steps aside.
   * Returns where it goes for that, as [x, z, share of its pace], or null: nobody in sight at that distance, or someone on top of it, so
   * it goes on and swipes as the others do.
   */
  hurl(z, now, dt, targets, ev) {
    const nav = this.nav;
    if (z.aim) {
      const p = targets.find((q) => q.name === z.aim.name);
      if (p && !z.struck) {
        if (nav.sees(z.x, z.y + STONE.hand[1], z.z, p.x, p.y + 1.4, p.z)) Object.assign(z.aim, { x: p.x, y: p.y, z: p.z, seen: true });
        else z.aim.seen = false; // gone behind something: at where they were
        z.yaw = turn(z.yaw, Math.atan2(z.aim.x - z.x, z.aim.z - z.z), 5 * dt);
      }
      z.speed = 0;
      if (!z.struck && now >= z.actAt + STONE.wind) {
        z.struck = true;
        if (p) this.loose(z, p, now, ev); // (down or gone meanwhile: it lets its arm drop)
      }
      if (now >= z.until) Object.assign(z, { act: 'walk', aim: null });
      return [z.x, z.z, 0];
    }
    const far = this.kind === 'fog' ? STONE.fog : STONE.far;
    if (now >= z.look) {
      z.look = now + 340 + (z.id % 5) * 25;
      z.sees = null;
      const near = [];
      for (const p of targets) {
        const d = Math.hypot(p.x - z.x, p.z - z.z), dy = p.y - z.y;
        if (d < STONE.close && dy > LEVEL_LO && dy < LEVEL_HI) return null; // on top of it
        if (d <= far && Math.hypot(d, dy) >= STONE.close) near.push([d * (p.y - nav.ground(p.x, p.z) > 2.2 ? STONE.aloft : 1), p]);
      }
      near.sort((a, b) => a[0] - b[0]);
      for (const [, p] of near.slice(0, 3)) {
        if (!nav.sees(z.x, z.y + STONE.hand[1], z.z, p.x, p.y + 1.4, p.z)) continue;
        z.sees ??= p.name;
        if (now < z.stoneAt || !this.mayThrow(p, now)) continue;
        const k = this.arcTo(z, p);
        if (!k) continue;
        const [e0, e1] = STONE.every;
        Object.assign(z, {
          aim: { name: p.name, k, x: p.x, y: p.y, z: p.z, seen: true }, act: 'attack', actAt: now, until: now + STONE.wind + STONE.after, struck: false, speed: 0,
          stoneAt: now + (e0 + (e1 - e0) * this.rand()) * (1 + STONE.alone / Math.max(1, this.players)),
        });
        return [z.x, z.z, 0];
      }
    }
    const p = z.sees !== null && this.left > STONE.last ? targets.find((q) => q.name === z.sees) : null;
    if (!p) return null;
    const dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz);
    if (d > far * 0.85 || d < 0.1) return null; // nearer first
    if (d < STONE.near) return [z.x - (dx / d) * 2, z.z - (dz / d) * 2, 0.9]; // off you
    return [z.x + (dz / d) * 2 * z.side, z.z - (dx / d) * 2 * z.side, 0.6];
  }

  /** Whether a stone may go at player `p` now: none on its way to them (nor an arm back for one), they are in the game a while, and there are never more than STONE.most on their way. */
  mayThrow(p, now) {
    if (p.safe || now - (this.went.get(p.name)?.since ?? now) < STONE.spare) return false;
    for (const s of this.stones.values()) if (s.name === p.name && (now - s.at) / 1000 < s.end + 0.6) return false;
    let up = this.stones.size;
    for (const q of this.zombies.values()) {
      if (!q.aim || q.struck || q.act === 'down') continue;
      if (q.aim.name === p.name) return false;
      up++;
    }
    return up < STONE.most;
  }

  /** What stands here for a stone: the place's blocks (made once for all the games there), this game's cars, the shut doors, the roofs, the ground. */
  get world() {
    if (!this.solid) {
      const nav = this.nav;
      let blocks = BLOCKS.get(nav.prisms);
      if (!blocks) BLOCKS.set(nav.prisms, (blocks = blocksOf(nav.prisms, nav)));
      const cars = blocksOf((nav.boxes ?? []).map((b) => {
        const c = Math.cos(b.yaw), s = Math.sin(b.yaw), y = nav.ground(b.x, b.z);
        return { m: 'car', y0: y, y1: y + 1.4, p: [[[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([l, w]) => [b.x + s * l * b.halfL + c * w * b.halfW, b.z + c * l * b.halfL - s * w * b.halfW])] };
      }));
      this.solid = {
        blocks: [blocks, cars].filter((b) => b.size), gone: nav.gone, ground: nav.ground, roof: (x, z) => nav.roofTop(x, z),
        door: this.doors.length ? (ax, az, bx, bz, y) => !!this.doorBetween(ax, az, bx, bz, y, true) : null,
      };
    }
    return this.solid;
  }

  /** A stone in zombie `z`'s hand as it lets go (over its own shoulder with something in the way of its arm). */
  held(z) {
    const [ahead, up, side] = STONE.hand, s = Math.sin(z.yaw), c = Math.cos(z.yaw), y = z.y + up;
    const x = z.x + s * ahead - c * side, zz = z.z + c * ahead + s * side;
    const free = !this.world.blocks.some((b) => b.first(z.x, y, z.z, x, y, zz, this.nav.gone));
    return { x: free ? x : z.x, y, z: free ? zz : z.z, vx: 0, vy: 0, vz: 0 };
  }

  /** How high an arc gets a stone from `z` to player `p` where they stand (1, or longer in the air over what is between), or 0: none does. */
  arcTo(z, p) {
    const s = this.held({ ...z, yaw: Math.atan2(p.x - z.x, p.z - z.z) });
    const d = Math.hypot(p.x - s.x, p.z - s.z), y = p.y + (p.tall ?? 1.8) * 0.62;
    for (const k of [1, 1.35]) {
      const t = airTime(d, y - s.y) * k;
      if (throwTo(s, p.x, y, p.z, t) && !pathEnd(this.world, s, t - 0.06)) return k;
    }
    return 0;
  }

  /** It lets go: at where `p` will be if they go on so, further off the mark the faster they go across. The arc is told in whole centimetres, so a page draws the same one. */
  loose(z, p, now, ev) {
    const s = this.held(z), aim = z.aim, w = aim.seen ? this.went.get(p.name) : null;
    const dx = aim.x - s.x, dz = aim.z - s.z, d = Math.max(0.5, Math.hypot(dx, dz)), y = aim.y + (p.tall ?? 1.8) * 0.62;
    const t = airTime(d, y - s.y) * aim.k;
    const vx = w?.vx ?? 0, vz = w?.vz ?? 0;
    const r = (STONE.miss[0] + STONE.miss[1] * Math.abs(vx * dz - vz * dx) / d + STONE.miss[2] * Math.abs(vx * dx + vz * dz) / d) * Math.sqrt(this.rand());
    const a = this.rand() * 2 * Math.PI;
    if (!throwTo(s, aim.x + vx * t * STONE.lead + Math.cos(a) * r, y, aim.z + vz * t * STONE.lead + Math.sin(a) * r, t)) return;
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) s[k] = Math.round(s[k] * 100) / 100;
    const end = pathEnd(this.world, s) ?? { t: 6, m: 'ground', glass: -1 };
    const [d0, d1] = STONE.damage;
    const n = this.nextStone++;
    const stone = { ...s, n, by: z.id, name: p.name, at: now, end: Math.round(end.t * 1000) / 1000, m: end.m, glass: end.glass, t: 0, damage: d0 + Math.floor(this.rand() * (d1 - d0 + 1)), landed: false };
    this.stones.set(n, stone);
    ev.push({ type: 'stone', ...stone });
  }

  /**
   * The stones in the air. A player is hit where their own page shows the stone (`lag` behind this clock, STONE.lag at most): who
   * stepped aside in time on their own screen is not hit. Another zombie in the way takes it instead, and staggers.
   */
  fly(now, targets, ev) {
    for (const s of this.stones.values()) {
      const t = (now - s.at) / 1000;
      let hit = null;
      for (const p of targets) {
        if (p.safe) continue;
        const lag = Math.min(STONE.lag, Math.max(0, p.lag ?? 0)) / 1000;
        const u = meets(s, Math.max(0, s.t - lag - 0.03), Math.min(t - lag, s.end), p.x, p.y, p.z, p.tall);
        if (u >= 0 && (!hit || u < hit.u)) hit = { u, name: p.name };
      }
      if (hit) {
        this.stones.delete(s.n);
        const { x, y, z } = stoneAt(s, hit.u);
        ev.push({ type: 'stoneHit', n: s.n, id: s.by, name: hit.name, damage: s.damage, x, y, z, from: { x: s.x, z: s.z } });
        continue;
      }
      if (!s.landed) {
        for (const q of this.zombies.values()) {
          if (q.id === s.by || q.act === 'down' || Math.hypot(q.x - s.x - s.vx * t, q.z - s.z - s.vz * t) > 1.6) continue;
          const u = meets(s, Math.max(0.12, s.t), Math.min(t, s.end), q.x, q.y, q.z, q.kind === BIG ? 2.5 : 1.75, q.kind === BIG ? 0.6 : 0.3);
          if (u < 0) continue;
          s.end = u;
          s.landed = true;
          const { x, y, z } = stoneAt(s, u);
          if (q.hp > STONE.shove) this.hit(q.id, STONE.shove, '', now);
          ev.push({ type: 'stoneOn', n: s.n, id: q.id, x, y, z });
          break;
        }
      }
      if (!s.landed && t >= s.end) {
        s.landed = true;
        const { x, y, z } = stoneAt(s, s.end);
        ev.push({ type: 'stoneEnd', n: s.n, name: s.name, m: s.m, glass: s.glass, x, y, z });
      }
      s.t = t;
      if (t >= s.end + STONE.lag / 1000) this.stones.delete(s.n);
    }
  }

  /** A shot broke stone `n`, `lag` ms behind this clock (the page that fired): the stone, now gone, or null when it was not in the air any more. */
  pop(n, now, lag = 0) {
    const s = this.stones.get(n);
    if (!s || (now - s.at - Math.min(STONE.lag, lag)) / 1000 > s.end + 0.1) return null;
    this.stones.delete(n);
    return s;
  }

  /** A swipe or a pound lands on player `p` (unless they were hit a moment ago, or are just back). */
  hurt(p, z, damage, now, ev) {
    if (p.safe || damage <= 0 || now < (this.shielded[p.name] ?? 0)) return;
    this.shielded[p.name] = now + ZOMBIE.shield;
    ev.push({ type: 'swipe', id: z.id, name: p.name, damage });
  }

  /**
   * A shot from gun `w` at (x, z), fired by `name`: every zombie up within the gun's earshot (ZOMBIE.hear)
   * walks faster for a while, and `name` counts as nearer for as long. Returns how many heard it.
   */
  noise(x, z, w, now, name = null) {
    const far = ZOMBIE.hear[w] ?? 0;
    if (!(far > 0)) return 0;
    if (name !== null) this.loud[name] = now + ZOMBIE.alertMs;
    let heard = 0;
    for (const q of this.zombies.values()) {
      if (q.act === 'down' || Math.hypot(q.x - x, q.z - z) > far) continue;
      q.alertUntil = now + ZOMBIE.alertMs;
      heard++;
    }
    return heard;
  }

  /** Zombie `id` was shot in the legs: it limps from now on (ZOMBIE.lame). True when that is new. */
  lame(id) {
    const z = this.zombies.get(id);
    if (!z || z.act === 'down' || z.lame) return false;
    z.lame = true;
    return true;
  }

  /**
   * Zombie `id` takes `amount` of health from `by`: 'down' when that beat it (it counts for them),
   * 'hurt' when it took it (it staggers; the big one only from a heavy hit), null when it was down
   * already or there is no such zombie. `flinch` false: no stagger (a turret's steady fire would hold
   * its zombie still for good).
   */
  hit(id, amount, by, now, flinch = true) {
    const z = this.zombies.get(id);
    if (!z || z.act === 'down' || !(amount > 0)) return null;
    z.hp = Math.max(0, z.hp - amount);
    if (z.hp <= 0) {
      Object.assign(z, { act: 'down', downAt: now, speed: 0, aim: null });
      if (z.on) this.letGo(z, now);
      this.beaten[by] = (this.beaten[by] ?? 0) + 1;
      return 'down';
    }
    const heavy = amount >= ZOMBIE.heavy;
    const steady = now < (z.steadyUntil ?? 0);
    if (flinch && (z.kind === BIG ? heavy && !steady : heavy || !steady)) {
      if (z.aim && !z.struck) z.stoneAt = Math.max(now + 1400, z.stoneAt - 2500); // its throw broken off: it starts afresh
      Object.assign(z, { act: 'hurt', aim: null, actAt: now, until: z.fall ? Infinity : now + ZOMBIE.hurtMs, struck: true, steadyUntil: now + ZOMBIE.hurtMs + (z.kind === BIG ? ZOMBIE.bigSteady : ZOMBIE.steadyMs) });
      // Off a ladder or a wall it falls; on a bridge it holds on to the ropes.
      if (z.on && this.nav.ways[z.on.w].c.spec.kind !== 'bridge') this.letGo(z, now);
    }
    if (flinch) z.dashTo = 0; // no lunge through a hit
    return 'hurt';
  }

  /**
   * A blast at (x, z): every zombie up within `radius` (plus its size) takes `amount`, less at the edge;
   * with `y`, only those on its floor (not 2.5 m above or below). Returns [id, result] for each one hit.
   */
  blast(x, z, radius, amount, by, now, y = null) {
    const out = [];
    for (const q of [...this.zombies.values()]) {
      if (q.act === 'down') continue;
      if (y !== null && Math.abs(q.y - y) > 2.5) continue;
      const r = radius + (q.kind === BIG ? ZOMBIE.bigRadius : ZOMBIE.radius);
      const d = Math.hypot(q.x - x, q.z - z);
      if (d >= r) continue;
      const res = this.hit(q.id, Math.round(amount * (1 - (0.5 * d) / r)), by, now);
      if (res) out.push([q.id, res]);
    }
    return out;
  }
}

/** A place's blocks as a stone meets them, by its list of them (one list for all the games there) */
const BLOCKS = new WeakMap();

/** Where a zombie is on its climb (Horde.ride), reused */
const SPOT = { x: 0, y: 0, z: 0, yaw: 0, phase: '', k: 0 };

/** The 8 m square a spot lies in, as a key (Horde.worn). */
function square(x, z) {
  return `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
}

/** Which of eight sides round (mx, mz) the point (x, z) is on (0 to 7; no trigonometry). */
function side(x, z, mx, mz) {
  const dx = x - mx, dz = z - mz;
  const o = (dx < 0 ? 4 : 0) + (dz < 0 ? 2 : 0);
  return o + ((Math.abs(dx) > Math.abs(dz)) !== (dx < 0) !== (dz < 0) ? 1 : 0);
}

/** An angle between -pi and pi. */
function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** From `a` towards `b` by at most `max` radians, the short way round. */
function turn(a, b, max) {
  const d = wrap(b - a);
  return wrap(a + Math.max(-max, Math.min(max, d)));
}
