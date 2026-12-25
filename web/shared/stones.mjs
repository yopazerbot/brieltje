// The stones a zombie throws (shared/zombies.mjs: the road worker with a sack of cobbles on its back), for the server and the
// page alike: how one flies, where it is aimed, what it meets on its way, and how many throwers a wave has. Plain functions, no
// three.js, no network.
//
// It keeps some way off, needs to see you, plants its feet and takes its arm back for STONE.wind ms (you see and hear it
// coming), then throws in an arc to where you will be if you go on as you do. The stone is over a second in the air: whoever
// steps aside is not hit, and a shot breaks it on its way. Up on a roof, on a rope or on the church's roof walk you are its
// favourite target, so no roof is a place to sit out a wave.

export const STONE = {
  /** m: a thrower keeps between these from the one it throws at; closer than `close` it swipes as the others do. In fog no further than `fog` */
  near: 9,
  far: 24,
  close: 5,
  fog: 14,
  /** ms: from its feet planted to the stone leaving its hand; to come out of the throw and take the next one from its sack (it stands still: a mark); between two throws of one */
  wind: 900,
  after: 1300,
  every: [4000, 6000],
  /** That share longer with one player, half of it with two, and so on: alone every stone is for you */
  alone: 0.6,
  /**
   * s in the air to someone `near` and `far` m off (on level ground, some 10 to 17 m/s out of the hand). By time and not by
   * speed: at 15 m/s a stone from 9 m is there in 0.6 s, before anyone has seen it and stepped aside.
   */
  air: [1, 1.6],
  /** m/s: up to a roof it comes down on you at least this fast (else it would run into the gutter from below); and the hardest throw */
  drop: 2,
  fastest: 21,
  g: 9.81,
  /** m: half a cobble's width; half a player's; how near a shot has to pass to break it (a bit more than it is: it is small and quick) */
  size: 0.1,
  body: 0.32,
  shot: 0.24,
  /** Where it leaves the hand, from the thrower's feet: ahead, up, to its right (m) */
  hand: [0.55, 1.85, 0.12],
  /** Health a hit takes; and from another zombie in its way, which staggers */
  damage: [12, 15],
  shove: 8,
  /** m off the mark: standing still, and more for each m/s across its line and along it */
  miss: [0.24, 0.17, 0.05],
  /** How far ahead of you it aims (1: where you will be if you go on just so) */
  lead: 0.9,
  /** Someone up on a roof or a rope counts as this much nearer than they are when it picks */
  aloft: 0.45,
  /** ms nobody throws at someone who has just come (back) into the game */
  spare: 8000,
  /** ms at most a player's own delay counts: a stone hits where their own page shows it (Horde.fly) */
  lag: 300,
  /** The first wave with one; per how many players one may be up at once, and the most (of stones in the air too); the most of a wave that throw */
  from: 4,
  per: 3,
  most: 5,
  share: 0.12,
  /** With this few left of a wave it comes to you, as the others do */
  last: 2,
};

/**
 * Throwers among the `size` regular zombies of wave `n`, none in a rush. For four players one from wave STONE.from on and one
 * more every second wave; for more players as many times that, or most of them would never see one; for fewer it grows slower.
 */
export function throwersOf(n, size, kind = 'plain', players = 4) {
  if (n < STONE.from || size < 4 || kind === 'rush') return 0;
  const k = Math.max(1, players) / 4, more = (n - STONE.from) / 2;
  return Math.min(k > 1 ? Math.round((1 + Math.floor(more)) * k) : 1 + Math.floor(more * Math.min(1, k + 0.25)), Math.max(1, Math.round(size * STONE.share)));
}

/** How many of them may be up at once with `players` who fight: one, and one for each full three of them, never more than STONE.most. */
export const throwersUp = (players) => Math.max(1, Math.min(STONE.most, Math.floor(players / STONE.per)));

/** s a stone is in the air to a spot `d` m off and `h` m up: longer further off, and long enough to come down on a roof. */
export function airTime(d, h = 0) {
  const k = Math.min(1, Math.max(0, (d - STONE.near) / (STONE.far - STONE.near)));
  const flat = STONE.air[0] + (STONE.air[1] - STONE.air[0]) * k;
  return h > 0 ? Math.max(flat, (STONE.drop + Math.sqrt(STONE.drop * STONE.drop + 2 * STONE.g * h)) / STONE.g) : flat;
}

/** Sets `s`' speed so that it goes from where it is to (x, y, z) in `t` s. False when no arm throws that hard. */
export function throwTo(s, x, y, z, t) {
  s.vx = (x - s.x) / t;
  s.vz = (z - s.z) / t;
  s.vy = (y - s.y) / t + (STONE.g * t) / 2;
  return s.vx * s.vx + s.vy * s.vy + s.vz * s.vz <= STONE.fastest * STONE.fastest;
}

/** Where stone `s` ({ x, y, z, vx, vy, vz }) is `t` s after it left the hand. */
export function stoneAt(s, t, out = { x: 0, y: 0, z: 0 }) {
  out.x = s.x + s.vx * t;
  out.y = s.y + s.vy * t - (STONE.g * t * t) / 2;
  out.z = s.z + s.vz * t;
  return out;
}

const AT = { x: 0, y: 0, z: 0 };
const TO = { x: 0, y: 0, z: 0 };

/** When (s) stone `s` gets to a body at (x, y, z), `tall` m high and `r` m round, between `t0` and `t1` s; or -1. */
export function meets(s, t0, t1, x, y, z, tall = 1.8, r = STONE.body + STONE.size) {
  if (t1 <= t0) return -1;
  const lo = y - STONE.size, hi = y + tall + STONE.size;
  const n = Math.max(1, Math.ceil((t1 - t0) / 0.05)); // straight pieces, a few cm of sag each
  stoneAt(s, t0, AT);
  let [px, py, pz] = [AT.x, AT.y, AT.z];
  for (let i = 1; i <= n; i++) {
    stoneAt(s, t0 + ((t1 - t0) * i) / n, AT);
    const dx = AT.x - px, dy = AT.y - py, dz = AT.z - pz, qx = px - x, qz = pz - z;
    // From where to where on this piece it is within `r` of the body's middle line; then how high it is there.
    const a = dx * dx + dz * dz, b = qx * dx + qz * dz, c = qx * qx + qz * qz - r * r, q = b * b - a * c;
    const w = Math.sqrt(Math.max(0, q));
    const u0 = a < 1e-9 ? 0 : Math.max(0, (-b - w) / a), u1 = a < 1e-9 ? 1 : Math.min(1, (w - b) / a);
    if ((a < 1e-9 ? c <= 0 : q >= 0) && u0 <= u1) {
      const ya = py + dy * u0, yb = py + dy * u1;
      let u = ya > hi ? (yb > hi ? -1 : (ya - hi) / (ya - yb)) : ya < lo ? (yb < lo ? -1 : (lo - ya) / (yb - ya)) : 0;
      if (u >= 0) {
        u = u0 + (u1 - u0) * u;
        return t0 + ((t1 - t0) * (i - 1 + u)) / n;
      }
    }
    [px, py, pz] = [AT.x, AT.y, AT.z];
  }
  return -1;
}

const CELL = 4; // m: the squares the blocks lie in

/**
 * The blocks a stone breaks on: `prisms` ({ m, y0, y1, p: rings, d }) as the zombies walk round them, glass, hedges and fences too
 * (`d`: those follow the relief, `height(x, z)`); not the paving (lower than a kerb). A pane has its number, as in the houses' grids
 * (makeNav): the main blocks' glass, among the first `panes`. `first` finds the first block on a straight piece.
 */
export function blocksOf(prisms, { height = () => 0, panes = prisms.length } = {}) {
  const list = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let at = 0; at < prisms.length; at++) {
    const p = prisms[at];
    const ring = p.p?.[0];
    if (!ring || ring.length < 3 || p.y1 - p.y0 < 0.3) continue;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity, n = 0;
    for (const [x, z] of ring) [a, b, c, d] = [Math.min(a, x), Math.min(b, z), Math.max(c, x), Math.max(d, z)];
    for (const r of p.p) n += r.length;
    const e = new Float64Array(n * 4);
    let i = 0;
    for (const r of p.p) for (let k = 0, j = r.length - 1; k < r.length; j = k++) e.set([r[j][0], r[j][1], r[k][0], r[k][1]], 4 * i++);
    const glass = p.m === 'glass' && at < panes ? (Number.isInteger(p.glass) ? p.glass : at) : -1;
    list.push({ e, y0: p.y0, y1: p.y1, a, b, c, d, m: p.m ?? '', glass, lifted: !!p.d, seen: 0 });
    [x0, z0, x1, z1] = [Math.min(x0, a), Math.min(z0, b), Math.max(x1, c), Math.max(z1, d)];
  }
  if (!list.length) return { first: () => null, size: 0 };
  const nx = Math.floor((x1 - x0) / CELL) + 1, nz = Math.floor((z1 - z0) / CELL) + 1;
  const cells = new Map();
  for (const w of list) {
    for (let i = Math.floor((w.a - x0) / CELL); i <= Math.floor((w.c - x0) / CELL); i++) {
      for (let j = Math.floor((w.b - z0) / CELL); j <= Math.floor((w.d - z0) / CELL); j++) {
        const k = i * nz + j;
        if (cells.has(k)) cells.get(k).push(w);
        else cells.set(k, [w]);
      }
    }
  }
  const inside = (w, x, z) => {
    let hit = false;
    for (let k = 0; k < w.e.length; k += 4) {
      const ax = w.e[k], az = w.e[k + 1], bx = w.e[k + 2], bz = w.e[k + 3];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
    }
    return hit;
  };
  let query = 0;
  return {
    size: list.length,
    /**
     * The first block between (ax, ay, az) and (bx, by, bz), a piece no longer than a square: { u (0..1 along it), m, glass, nx, ny, nz },
     * or null. `gone(glass)`: whether that pane is out.
     */
    first(ax, ay, az, bx, by, bz, gone = null) {
      query++;
      let hit = null;
      const dx = bx - ax, dz = bz - az;
      let la = NaN, lb = 0; // the relief under both ends, for what follows it
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) - x0) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz) - z0) / CELL));
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const in_ = cells.get(i * nz + j);
          if (!in_) continue;
          for (const w of in_) {
            if (w.seen === query) continue;
            w.seen = query;
            if (Math.max(ax, bx) < w.a || Math.min(ax, bx) > w.c || Math.max(az, bz) < w.b || Math.min(az, bz) > w.d) continue;
            if (w.glass >= 0 && gone?.(w.glass)) continue;
            let ya = ay, yb = by;
            if (w.lifted) {
              if (la !== la) [la, lb] = [height(ax, az), height(bx, bz)];
              [ya, yb] = [ay - la, by - lb];
            }
            const dy = yb - ya;
            if (Math.max(ya, yb) < w.y0 || Math.min(ya, yb) > w.y1) continue;
            for (let k = 0; k < w.e.length; k += 4) {
              const ex = w.e[k + 2] - w.e[k], ez = w.e[k + 3] - w.e[k + 1];
              const den = dx * ez - dz * ex;
              if (den === 0) continue;
              const qx = w.e[k] - ax, qz = w.e[k + 1] - az;
              const u = (qx * ez - qz * ex) / den, v = (qx * dz - qz * dx) / den;
              if (u < 0 || u > 1 || v < 0 || v > 1 || (hit && u >= hit.u)) continue;
              const y = ya + dy * u;
              if (y < w.y0 || y > w.y1) continue;
              const l = Math.hypot(ex, ez) || 1, s = den > 0 ? -1 : 1;
              hit = { u, m: w.m, glass: w.glass, nx: (s * ez) / l, ny: 0, nz: (-s * ex) / l };
            }
            // Down on its top, or up against its underside.
            for (const [y, down] of [[w.y1, true], [w.y0, false]]) {
              if (down ? !(ya >= y && yb < y) : !(ya <= y && yb > y)) continue;
              const u = (y - ya) / dy;
              if ((hit && u >= hit.u) || !inside(w, ax + dx * u, az + dz * u)) continue;
              hit = { u, m: w.m, glass: w.glass, nx: 0, ny: down ? 1 : -1, nz: 0 };
            }
          }
        }
      }
      return hit;
    },
  };
}

const PIECE = 0.05; // s: a stone's path is looked at in pieces this long (under a metre)

/**
 * What stone `s` meets first of all that stands still, by `most` s: { t, m, glass, nx, ny, nz } (`m`: the block's material, 'roof'
 * or 'ground'), or null when nothing by then. `world`: { ground(x, z), roof(x, z) (the height of a roof's skin there, or -Infinity),
 * blocks: [blocksOf ...], gone(glass), door(ax, az, bx, bz, y) (whether a shut door is between) }.
 */
export function pathEnd(world, s, most = 6) {
  stoneAt(s, 0, AT);
  let [px, py, pz] = [AT.x, AT.y, AT.z];
  let side = py >= world.roof(px, pz) ? 1 : -1; // over a roof's skin, or under it
  for (let t = 0; t < most; t += PIECE) {
    const t1 = Math.min(most, t + PIECE);
    stoneAt(s, t1, TO);
    let best = null;
    for (const b of world.blocks) {
      const h = b.first(px, py, pz, TO.x, TO.y, TO.z, world.gone);
      if (h && (!best || h.u < best.u)) best = h;
    }
    if (world.door?.(px, pz, TO.x, TO.z, Math.min(py, TO.y)) && !best) best = { u: 0.5, m: 'door', glass: -1, nx: -Math.sign(s.vx), ny: 0, nz: -Math.sign(s.vz) };
    for (let i = 1; i <= 4; i++) {
      const u = i / 4;
      if (best && u > best.u + 0.25) break;
      const x = px + (TO.x - px) * u, y = py + (TO.y - py) * u, z = pz + (TO.z - pz) * u;
      const top = world.roof(x, z);
      const now = top === -Infinity ? 1 : y >= top ? 1 : -1;
      const roof = now !== side && top !== -Infinity && Math.abs(y - top) < 1.2; // (a step to the side onto another roof's column is no crossing)
      side = now;
      if (roof || y <= world.ground(x, z)) {
        if (!best || u - 0.125 < best.u) best = { u: u - 0.125, m: roof ? 'roof' : 'ground', glass: -1, nx: 0, ny: 1, nz: 0 };
        break;
      }
    }
    if (best) return { t: t + (t1 - t) * best.u, m: best.m, glass: best.glass, nx: best.nx, ny: best.ny, nz: best.nz };
    [px, py, pz] = [TO.x, TO.y, TO.z];
  }
  return null;
}
