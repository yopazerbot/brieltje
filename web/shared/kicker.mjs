// Table football, the "kicker" in the Sparrenhof's lounge: the ball, the eight rods and their twenty-two men, and the game
// played with them (web/src/toys/kicker.ts draws it, web/server/toyTables.mjs runs it for two). A page works the same table
// out ahead of the server, so your own men and the ball at their feet answer at once: fixed steps, and only + - * / and
// square roots, which every machine does alike.
//
// All in metres and seconds, seen from above, the table's middle at 0: x from the red goal (-) to the blue one (+), y
// across. Red stands at +y and blue at -y, so both have their own goal at their left hand and shoot to the right. A rod
// slides along y (s) and turns (a: 0 with its men hanging down, more with their feet towards +x).

/** Half the field, along and across; a ball's radius; half a goal's mouth. */
export const HALF = [0.684, 0.344];
export const R = 0.0175;
export const GOAL = 0.1;
/** The rods over the field, and from a rod to its men's toes; half a foot, through and across. */
export const HIGH = 0.095;
export const LEG = 0.0885;
export const THICK = 0.009;
export const WIDE = 0.0125;
/** Frames a second, and steps of the ball in each. */
export const FPS = 120;
const SUB = 4;
const DT = 1 / (FPS * SUB);

/** The rods from the red goal to the blue one: where, how many men how far apart, whose (0 red, 1 blue), how far each slides. */
export const RODS = [[-0.595, 1, 0], [-0.425, 2, 0], [-0.255, 3, 1], [-0.085, 5, 0], [0.085, 5, 1], [0.255, 3, 0], [0.425, 2, 1], [0.595, 1, 1]].map(([x, men, side]) => {
  const gap = men === 1 ? 0 : Math.min(0.62 / (men + 0.4), 0.235);
  return { x, men, side, gap, travel: men === 1 ? 0.165 : HALF[1] - ((men - 1) / 2) * gap - WIDE - 0.004 };
});
/** Each side's rods: the keeper, the two behind, the five in the middle, the three in front. */
export const OWN = [[0, 1, 3, 5], [7, 6, 4, 2]];

/** Within a frame: how far a hand can push a rod, how far it can turn it, and how far those let go turn. */
export const SLIDE = 2.4 / FPS;
export const SPIN = 42 / FPS;
const LIFT = 9 / FPS;
/** rad: as far as a hand turns a rod either way, and out of the way of your own ball */
export const MOST = 1.7;
export const ALOFT = 1.25;

/** What the ball keeps off the boards, how it slows on the cloth (m/s²), and the fastest it gets. */
const BOARD = 0.58;
const ROLL = 0.2;
const AIR = 0.12;
export const FASTEST = 7;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const toward = (v, to, by) => (Math.abs(to - v) <= by ? to : v + (to > v ? by : -by));
/** Sine and cosine with only + and *, for up to 2 rad. */
export function sine(a) {
  const q = a * a;
  return a * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - q / 110)))));
}
export function cosine(a) {
  const q = a * a;
  return 1 - (q / 2) * (1 - (q / 12) * (1 - (q / 30) * (1 - (q / 56) * (1 - (q / 90) * (1 - q / 132)))));
}

/** A table: the ball [x, y, vx, vy] and whether it is in play, the rods' slides and turns, which pair each side holds (0 the back two, 1 the front two), frames since a foot moved the ball. */
export const table = () => ({ b: [0, 0, 0, 0], on: false, s: new Array(8).fill(0), a: new Array(8).fill(0), h: [1, 1], q: 0 });
export const copy = (w, to = table()) => {
  for (let i = 0; i < 4; i++) to.b[i] = w.b[i];
  for (let i = 0; i < 8; i++) {
    to.s[i] = w.s[i];
    to.a[i] = w.a[i];
  }
  to.on = w.on;
  to.h[0] = w.h[0];
  to.h[1] = w.h[1];
  to.q = w.q;
  return to;
};

/** The ball against rod `i`'s nearest man; `ds` and `da`: how fast it slides and turns. */
function foot(w, i, s, a, ds, da, told) {
  const b = w.b, rod = RODS[i];
  const dx = b[0] - rod.x;
  if (dx > 0.115 || dx < -0.115) return;
  const mid = (rod.men - 1) / 2;
  const j = rod.men === 1 ? 0 : clamp(Math.round((b[1] - s) / rod.gap + mid), 0, rod.men - 1);
  const wy = b[1] - s - (j - mid) * rod.gap;
  if (wy > WIDE + R || wy < -WIDE - R) return;
  // The ball's middle as the man has it: u down his leg from the rod, q out before him.
  const sn = sine(a), cs = cosine(a), deep = HIGH - R;
  const u = dx * sn + deep * cs, q = dx * cs - deep * sn;
  const cu = clamp(u, 0.02, LEG), cq = clamp(q, -THICK, THICK), cy = clamp(wy, -WIDE, WIDE);
  let nu = u - cu, nq = q - cq, ny = wy - cy;
  let d = Math.sqrt(nu * nu + nq * nq + ny * ny), into = R - d;
  if (into <= 0) return;
  if (d < 1e-6) {
    // Right inside: out before him or behind him, whichever is nearer.
    nu = ny = 0;
    nq = q < 0 ? -1 : 1;
    into = R + THICK - Math.abs(q);
    d = 1;
  }
  nu /= d;
  nq /= d;
  ny /= d;
  const nx = nu * sn + nq * cs, nz = nq * sn - nu * cs;
  const flat = nx * nx + ny * ny;
  if (flat < 0.08) {
    // A foot right on top of it holds it.
    b[2] *= 0.9;
    b[3] *= 0.9;
    return;
  }
  const out = Math.min(into / flat, 0.012);
  b[0] += nx * out;
  b[1] += ny * out;
  const px = da * (cu * cs - cq * sn), pz = da * (cu * sn + cq * cs);
  const vn = (b[2] - px) * nx + (b[3] - ds) * ny - pz * nz;
  if (vn >= 0) return;
  // It springs back off him; off a quiet foot that leans over it hardly, that presses it to the cloth.
  const lean = nz < 0 && da < 5 && da > -5 ? Math.max(0, 1 + 6 * nz) : 1;
  const push = (-(1 + (0.22 + 0.4 * Math.min(1, -vn / 1.6)) * lean) * vn) / Math.max(flat, 0.3);
  b[2] += push * nx;
  b[3] += push * ny;
  // Along the foot it takes a little of its way with it.
  const l = Math.sqrt(flat), tx = -ny / l, ty = nx / l;
  const vt = (b[2] - px) * tx + (b[3] - ds) * ty;
  const drag = Math.min(0.25 * push, Math.abs(vt) * (2 / 7)) * (vt > 0 ? -1 : 1);
  b[2] += drag * tx;
  b[3] += drag * ty;
  if (vn < -0.06) {
    w.q = 0;
    told?.('foot', -vn, b[0], b[1]);
  }
}

/** One step of the ball between the boards: 0, or who scored (1 red, 2 blue). */
function boards(w, told) {
  const b = w.b;
  const ax = Math.abs(b[0]), ex = b[0] < 0 ? -1 : 1, ey = b[1] < 0 ? -1 : 1;
  if (Math.abs(b[1]) > HALF[1] - R) {
    b[1] = ey * (HALF[1] - R);
    const into = b[3] * ey;
    if (into > 0) {
      b[3] = -BOARD * b[3];
      b[2] -= Math.sign(b[2]) * Math.min(0.12 * (1 + BOARD) * into, Math.abs(b[2]) * (2 / 7));
      if (into > 0.08) told?.('board', into, b[0], b[1]);
    }
  }
  if (ax <= HALF[0] - R) return 0;
  if (Math.abs(b[1]) >= GOAL) {
    b[0] = ex * (HALF[0] - R);
    const into = b[2] * ex;
    if (into > 0) {
      b[2] = -BOARD * b[2];
      b[3] -= Math.sign(b[3]) * Math.min(0.12 * (1 + BOARD) * into, Math.abs(b[3]) * (2 / 7));
      if (into > 0.08) told?.('board', into, b[0], b[1]);
    }
    return 0;
  }
  if (ax >= HALF[0]) {
    // In the goal's mouth.
    if (Math.abs(b[1]) > GOAL - R) {
      b[1] = ey * (GOAL - R);
      if (b[3] * ey > 0) b[3] *= -BOARD;
    }
    return ax > HALF[0] + R ? (ex > 0 ? 1 : 2) : 0;
  }
  // Off a post.
  const dx = b[0] - ex * HALF[0], dy = b[1] - ey * GOAL, d = Math.sqrt(dx * dx + dy * dy);
  if (d < R && d > 1e-6) {
    const nx = dx / d, ny = dy / d, vn = b[2] * nx + b[3] * ny;
    b[0] += nx * (R - d);
    b[1] += ny * (R - d);
    if (vn < 0) {
      b[2] -= (1 + BOARD) * vn * nx;
      b[3] -= (1 + BOARD) * vn * ny;
      if (vn < -0.2) told?.('post', -vn, b[0], b[1]);
    }
  }
  return 0;
}

/** How the field itself moves it: slower on the cloth, down from the raised corners and ends, never still where no foot comes. */
function cloth(b) {
  const v = Math.sqrt(b[2] * b[2] + b[3] * b[3]);
  const keep = v > 0 ? Math.max(0, 1 - (ROLL * DT) / v - AIR * DT) : 0;
  b[2] *= keep;
  b[3] *= keep;
  const ax = Math.abs(b[0]), ay = Math.abs(b[1]), ex = b[0] < 0 ? -1 : 1, ey = b[1] < 0 ? -1 : 1;
  if (ax > 0.5 && ay > 0.155) b[3] -= ey * 1.1 * DT;
  if (ax > 0.585) b[2] -= ex * 0.55 * DT;
  if (v < 0.05 && ax < 0.585) {
    // Halfway between two rods: to the nearest.
    const g = (b[0] + 0.68) / 0.17, to = g - Math.floor(g) - 0.5;
    if (Math.abs(to) > 0.38) b[2] += (to > 0 ? -1 : 1) * 0.45 * DT;
  }
  const f = Math.sqrt(b[2] * b[2] + b[3] * b[3]);
  if (f > FASTEST) {
    b[2] *= FASTEST / f;
    b[3] *= FASTEST / f;
  }
}

/** One frame: the rods go to `ts` and `ta`, evenly, and the ball with them. Who scored in it (0, 1 red, 2 blue); `told`: what is heard of it. */
export function frame(w, ts, ta, told) {
  const b = w.b;
  let goal = 0;
  if (w.on) {
    w.q++;
    for (let k = 1; k <= SUB && !goal; k++) {
      cloth(b);
      b[0] += b[2] * DT;
      b[1] += b[3] * DT;
      for (let i = 0; i < 8; i++) {
        if (Math.abs(b[0] - RODS[i].x) > 0.115) continue;
        const ds = ts[i] - w.s[i], da = ta[i] - w.a[i];
        foot(w, i, w.s[i] + (ds * k) / SUB, w.a[i] + (da * k) / SUB, ds * FPS, da * FPS, told);
      }
      goal = boards(w, told);
    }
  }
  for (let i = 0; i < 8; i++) {
    w.s[i] = ts[i];
    w.a[i] = ta[i];
  }
  if (goal) w.on = false;
  return goal;
}

/** Which pair of rods a side has in its hands: the back two while the ball is, or is about to be, before its own goal. */
export function hands(w, side) {
  const dir = side ? -1 : 1;
  const x = (w.b[0] + w.b[2] * 0.07) * dir;
  if (w.on) w.h[side] = x < (w.h[side] ? -0.19 : -0.15) ? 0 : 1;
  return w.h[side];
}
export const holds = (w, side, k) => (w.h[side] === 0 ? k < 2 : k > 1);

/** A player's hands for one frame, `v`: the left one's slide and turn, the right one's slide and turn; m towards themselves, rad (more: feet towards the other's goal). Rods let go hang down, or out of the way of their own ball. */
export function steer(w, side, v, ts, ta) {
  const dir = side ? -1 : 1;
  hands(w, side);
  const x = w.b[0] * dir;
  for (let k = 0; k < 4; k++) {
    const i = OWN[side][k], rod = RODS[i];
    const a = w.a[i] * dir;
    if (holds(w, side, k)) {
      const j = 2 * (k & 1);
      ts[i] = clamp(w.s[i] + clamp(v[j], -SLIDE, SLIDE) * dir, -rod.travel, rod.travel);
      ta[i] = toward(a, clamp(v[j + 1], -MOST, MOST), SPIN) * dir;
    } else {
      ts[i] = w.s[i];
      ta[i] = toward(a, w.on && x < rod.x * dir - 0.01 ? ALOFT : 0, LIFT) * dir;
    }
  }
}

/** Numbers that look like chance, the same for the same start. */
export function dice(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Which man of a rod slid to `s` has the shortest way to `y`, of those who can get there. */
function man(rod, s, y) {
  let best = 9, who = 0;
  for (let j = 0; j < rod.men; j++) {
    const own = (j - (rod.men - 1) / 2) * rod.gap, c = clamp(y - own, -rod.travel, rod.travel);
    const cost = Math.abs(c - s) + 3 * Math.abs(c + own - y);
    if (cost < best) {
      best = cost;
      who = j;
    }
  }
  return who;
}

/** The computer at the other side: it sees the ball a moment late, a little off, and has two hands as you have. `level` 0 (a beginner) to 1. */
export class Mind {
  constructor(level = 0.4, seed = 7) {
    this.level = level;
    this.roll = dice(seed);
    this.seen = [];
    this.off = [0, 0, 0, 0];
    this.at = [0, 0, 0, 0]; // where in a kick each rod is: 0 none, 1 waiting, 2 back, 3 through, 4 after it, 5 over the ball to behind it
    this.t = [0, 0, 0, 0];
    this.fast = [0, 0, 0, 0];
    this.side = [1, 1, 1, 1];
    this.up = [0, 0, 0, 0]; // s its men still stay up for a ball from behind
    this.way = [0, 0, 0, 0]; // where he'll kick it: rad off straight ahead
    this.new = 0;
  }

  /** The way that is most open from (x, y), as this side sees the table: past the other's men, into the goal if it can. */
  open(w, side, x, y) {
    const dir = side ? -1 : 1;
    let best = -9, way = 0;
    for (let n = -7; n <= 7; n++) {
      const a = n * 0.05, at = (to) => {
        // Off the boards like the ball itself.
        const v = y + (to - x) * a * (1 + (a * a) / 3), l = HALF[1] - R;
        return v > l ? 2 * l - v : v < -l ? -2 * l - v : v;
      };
      let room = 0.05;
      for (let k = 0; k < 4; k++) {
        const i = OWN[1 - side][k], rod = RODS[i], rx = rod.x * dir;
        if (rx < x + 0.03) continue;
        const v = at(rx);
        for (let j = 0; j < rod.men; j++) {
          const gap = Math.abs(v - (w.s[i] + (j - (rod.men - 1) / 2) * rod.gap) * dir) - WIDE - R;
          if (gap < room) room = gap;
        }
      }
      const score = room + (Math.abs(at(HALF[0])) < GOAL - R ? 0.035 : 0) + (this.roll() - 0.5) * (0.075 - 0.05 * this.level);
      if (score > best) {
        best = score;
        way = a;
      }
    }
    return way;
  }

  /** Its rods for one frame. */
  steer(w, side, ts, ta) {
    const dir = side ? -1 : 1, l = this.level, r = this.roll;
    hands(w, side);
    // What it sees: the ball of a moment ago.
    this.seen.push([w.b[0] * dir, w.b[1] * dir, w.b[2] * dir, w.b[3] * dir]);
    const late = Math.round(FPS * (0.28 - 0.19 * l));
    while (this.seen.length > late) this.seen.shift();
    const [bx, by, vx, vy] = this.seen[0];
    if (--this.new < 0) {
      this.new = Math.round(FPS * (0.3 + 0.4 * r()));
      for (let k = 0; k < 4; k++) this.off[k] = (r() - 0.5) * (0.085 - 0.072 * l);
    }
    const nx = w.b[0] * dir, ny = w.b[1] * dir, speed = Math.sqrt(w.b[2] * w.b[2] + w.b[3] * w.b[3]);
    for (let k = 0; k < 4; k++) {
      const i = OWN[side][k], rod = RODS[i], rx = rod.x * dir;
      const held = holds(w, side, k);
      const s = w.s[i] * dir;
      let a = w.a[i] * dir;
      let y = by;
      if (vx < -0.15 && bx > rx) {
        // It comes: where will it cross this rod, off the boards too?
        y = by + (vy * (bx - rx)) / -vx;
        const w1 = HALF[1] - R;
        if (y > w1) y = Math.max(-w1, 2 * w1 - y);
        if (y < -w1) y = Math.min(w1, -2 * w1 - y);
      }
      else if (k === 0) y *= 0.65; // before his goal, not after every step of the ball
      y += this.off[k];
      if (k === 0) y = clamp(y, -GOAL - 0.015, GOAL + 0.015);
      const mid = (rod.men - 1) / 2;
      let to = clamp(y - (man(rod, s, y) - mid) * rod.gap, -rod.travel, rod.travel);
      let pace = (held ? 0.22 + 0.9 * l : 0) / FPS;
      const dx = nx - rx;
      const j = man(rod, s, ny);
      const dy = ny - s - (j - mid) * rod.gap;
      let turn = 0, spin = LIFT;
      this.t[k] -= 1 / FPS;
      const before = dx > 0.02 && dx < 0.077, behind = dx <= 0.02 && dx > -0.077;
      if (Math.abs(dx) < 0.03) to = s; // right under the rod: his men would only knock it to and fro
      // To send it aside he takes it with the edge of his foot.
      const edge = this.way[k] ? Math.sign(this.way[k]) * (WIDE + R * Math.min(0.6, Math.abs(this.way[k]))) : 0;
      const off = dy - edge;
      if (!held || !w.on) this.at[k] = 0;
      switch (this.at[k]) {
        case 0:
          if (held && w.on && speed < 1.6 && before && Math.abs(dy) < 0.05) {
            this.at[k] = 1;
            this.t[k] = 0.12 + (1.2 - 0.95 * l) * r();
            this.way[k] = this.open(w, side, nx, ny) + (r() - 0.5) * 0.12 * (1 - l);
          } else if (held && w.on && behind && speed < 0.35 && this.q(w) > 0.5) {
            this.at[k] = 5;
            this.t[k] = 0.55;
            this.side[k] = s + dy + 0.05 > rod.travel ? -1 : s + dy - 0.05 < -rod.travel ? 1 : dy > 0 ? -1 : 1;
          } else {
            // Up for his own side's ball, and up he stays until it is through.
            this.up[k] = nx < rx - 0.02 && (vx > 0.1 || !held) ? 0.4 : nx > rx + 0.04 ? 0 : this.up[k] - 1 / FPS;
            if (this.up[k] > 0) turn = ALOFT;
          }
          break;
        case 1:
          to = clamp(s + off, -rod.travel, rod.travel);
          // Close by, his foot goes back a little to come in behind it.
          if (dx < 0.045) turn = -0.4;
          if (!before || speed > 1.6) this.at[k] = 0;
          else if (this.t[k] < -0.7 && this.way[k]) {
            // He can't get round it that way.
            this.way[k] = 0;
            this.t[k] = 0;
          } else if (this.t[k] < 0 && Math.abs(off) < (this.t[k] < -0.5 ? 0.02 : 0.004 + 0.004 * (1 - l))) {
            this.at[k] = 2;
            this.t[k] = 0.1;
            this.fast[k] = (12 + 14 * l + 9 * r()) / FPS;
          }
          break;
        case 2:
          to = clamp(s + off, -rod.travel, rod.travel);
          turn = -0.95;
          spin = 12 / FPS;
          if (this.t[k] < 0) {
            this.at[k] = 3;
            this.t[k] = 0.16;
          }
          break;
        case 3:
          to = s;
          turn = ALOFT;
          spin = this.fast[k];
          if (this.t[k] < 0) {
            this.at[k] = 4;
            this.t[k] = 0.18;
          }
          break;
        case 4:
          turn = ALOFT;
          if (this.t[k] < 0) this.at[k] = 0;
          break;
        default: {
          // It lies behind him: beside it, over it, and then kick it out.
          const aside = this.t[k] > 0.25;
          to = clamp(ny - (j - mid) * rod.gap + (aside ? 0.05 * this.side[k] : 0), -rod.travel, rod.travel);
          pace = 0.6 / FPS;
          turn = this.t[k] > 0.4 ? 0 : -ALOFT;
          spin = 12 / FPS;
          if (this.t[k] < 0) {
            this.at[k] = 3;
            this.t[k] = 0.2;
            this.fast[k] = (12 + 6 * r()) / FPS;
          }
        }
      }
      ts[i] = clamp(toward(s, to, pace), -rod.travel, rod.travel) * dir;
      a = toward(a, turn, spin);
      ta[i] = a * dir;
    }
  }

  /** s since a foot moved the ball */
  q(w) {
    return w.q / FPS;
  }
}

// ---- The game -------------------------------------------------------------------------------------------------------

/** Goals to win; frames from a goal to the next ball, and from the last one to a new game; before the table gets a nudge: nobody moves the ball, and it lies still at somebody's feet. */
export const GOALS = 5;
const PAUSE = Math.round(1.6 * FPS);
const WON = 7 * FPS;
const LEFT = 5 * FPS;
const LIES = 10 * FPS;
/** At most so many frames of a hand's moves in one message; frames kept that came early; and how early or late one may be at all. */
export const SAMPLES = 16;
const KEPT = 128;
const EARLY = 60;
/** The unit a hand's push goes in (m), and where the count starts again: it only ever says how much further. */
export const PUSH = 1e-4;
export const WRAP = 65536;
/** Of the computer's skill, 0 to this */
export const LEVELS = 10;

const wrap = (d) => ((((d + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;

/**
 * A player's hands out of a message: { f: the frame of the last move, v: four numbers (`steer`) for each frame up to it },
 * all whole numbers: slides in PUSH counted on and on (round WRAP), turns in mrad. Null when it is none.
 */
export function movesOf(m) {
  const v = m?.v;
  if (!Number.isInteger(m?.f) || m.f < 0 || !Array.isArray(v) || v.length < 4 || v.length > 4 * SAMPLES || v.length % 4) return null;
  for (let i = 0; i < v.length; i++) {
    if (!Number.isInteger(v[i]) || (i % 2 ? Math.abs(v[i]) > MOST * 1000 : v[i] < 0 || v[i] >= WRAP)) return null;
  }
  return { f: m.f, v };
}

/** The moves of one side's two hands, by frame: what came early waits, what never came is made up for by the next. */
export class Moves {
  constructor() {
    this.f = new Array(KEPT).fill(-1);
    this.v = new Array(4 * KEPT).fill(0);
    this.last = [0, 0, 0, 0];
    this.now = [0, 0, 0, 0];
    this.clear();
  }

  clear() {
    this.f.fill(-1);
    this.last[0] = this.last[2] = -1; // the slides' counts of the last frame played: none yet
    this.now.fill(0);
    this.newest = -1;
    this.none = 0; // frames without a word
  }

  /** Four numbers of `v`, from `at` on, for frame `f`. */
  put(f, v, at = 0) {
    const i = f % KEPT;
    this.f[i] = f;
    for (let j = 0; j < 4; j++) this.v[4 * i + j] = v[at + j];
    if (f > this.newest) this.newest = f;
  }

  /** What the hands do in frame `f`, for `steer`. */
  take(f) {
    const i = f % KEPT, now = this.now;
    now[0] = now[2] = 0;
    if (this.f[i] !== f) {
      if (++this.none > FPS / 2) now[1] = now[3] = 0;
      return now;
    }
    this.none = 0;
    for (let j = 0; j < 4; j += 2) {
      const p = this.v[4 * i + j];
      if (this.last[j] >= 0) now[j] = wrap(p - this.last[j]) * PUSH;
      this.last[j] = p;
      now[j + 1] = this.v[4 * i + j + 1] / 1000;
    }
    return now;
  }
}

export class Kicker {
  constructor(seed = 1) {
    this.w = table();
    this.f = 0;
    this.players = [];
    this.score = [0, 0];
    this.next = 0; // the frame the ball comes in; 0 while it is in play
    this.to = 0; // whose men it rolls to
    this.won = -1; // who won, while that is told
    this.roll = dice(seed);
    this.moves = [new Moves(), new Moves()];
    this.minds = [new Mind(0.3, seed + 1), new Mind(0.3, seed + 2)];
    this.level = 0.3;
    this.at = null;
    this.ts = new Array(8).fill(0);
    this.ta = new Array(8).fill(0);
    this.stirred = [0, 0]; // the frame each side last moved its hands
    this.still = 0; // frames the ball has lain still
    this.told = null; // (kind, speed, x, y): what is heard of it
  }

  find(name) {
    return this.players.find((p) => p.name === name) ?? null;
  }

  /** At the table: on the side they stand at (`want`) if that is free, else on the other. `level`: how well the computer plays while they are alone, 0 to LEVELS. */
  join(name, level = 0, want = 0) {
    if (this.find(name) || this.players.length > 1) return false;
    const side = this.players.length ? 1 - this.players[0].side : want === 1 ? 1 : 0;
    this.players.push({ name, side });
    this.moves[side].clear();
    if (this.players.length === 1) this.at = null;
    if (this.players.length === 1 && Number.isInteger(level) && level >= 0 && level <= LEVELS) this.level = level / LEVELS;
    this.stirred = [this.f, this.f];
    this.fresh();
    return true;
  }

  leave(name) {
    const i = this.players.findIndex((p) => p.name === name);
    if (i < 0) return false;
    this.players.splice(i, 1);
    this.fresh();
    return true;
  }

  /** A new game: 0 to 0, and the ball comes in. (By itself after the last one: nobody's hands have moved for that.) */
  fresh() {
    this.score = [0, 0];
    this.won = -1;
    this.w.on = false;
    this.next = this.f + PAUSE;
    this.to = this.roll() < 0.5 ? 0 : 1;
  }

  /** A player's hands (movesOf). What is too late, or far too early, is left out. */
  hear(name, moves) {
    const p = this.find(name);
    if (!p) return false;
    const q = this.moves[p.side], n = moves.v.length / 4;
    if (moves.f > this.f + EARLY) return false;
    for (let i = 0; i < n; i++) {
      const f = moves.f - n + 1 + i;
      if (f <= this.f || f <= q.newest) continue;
      q.put(f, moves.v, 4 * i);
    }
    return true;
  }

  /** How many frames ahead of the table a side's moves are. */
  ahead(side) {
    const n = this.moves[side].newest;
    return n < 0 ? 0 : Math.max(-99, Math.min(99, n - this.f));
  }

  /** One frame. */
  play() {
    this.f++;
    const w = this.w;
    for (let side = 0; side < 2; side++) {
      if (this.players.some((p) => p.side === side)) {
        const v = this.moves[side].take(this.f);
        if (v[0] || v[1] || v[2] || v[3]) this.stirred[side] = this.f;
        steer(w, side, v, this.ts, this.ta);
      } else {
        // The computer plays a little worse the further it is ahead.
        const m = this.minds[side];
        m.level = clamp(this.level + 0.09 * (this.score[1 - side] - this.score[side]), 0, 1);
        m.steer(w, side, this.ts, this.ta);
      }
    }
    const goal = frame(w, this.ts, this.ta, this.told ?? undefined);
    this.still = w.on && w.b[2] * w.b[2] + w.b[3] * w.b[3] < 0.01 ? this.still + 1 : 0;
    if (goal) {
      this.score[goal - 1]++;
      this.to = 2 - goal;
      const over = this.score[goal - 1] >= GOALS;
      if (over) this.won = goal - 1;
      this.next = this.f + (over ? WON : PAUSE);
      this.told?.('goal', goal, w.b[0], w.b[1]);
    } else if (w.on && (w.q > LEFT || this.still > LIES)) {
      // Nobody gets at it: the table gets a nudge.
      w.q = this.still = 0;
      w.b[2] = (this.roll() - 0.5) * 1.2;
      w.b[3] = (this.roll() - 0.5) * 1.2;
      this.told?.('nudge', 1, w.b[0], w.b[1]);
    }
    if (!w.on && this.f >= this.next) {
      if (this.won >= 0) this.fresh();
      else {
        const s = this.roll() < 0.5 ? -1 : 1;
        w.b[0] = 0;
        w.b[1] = s * (HALF[1] - R);
        w.b[2] = (this.to ? 1 : -1) * (0.06 + 0.1 * this.roll());
        w.b[3] = -s * (0.5 + 0.25 * this.roll());
        w.on = true;
        w.q = 0;
        this.next = 0;
        this.told?.('in', 1, w.b[0], w.b[1]);
      }
    }
  }

  /** The frames up to `now` (ms); a server or a page that was held up doesn't run after them. */
  step(now) {
    if (this.at === null || !this.players.length) {
      this.at = now;
      return false;
    }
    let n = Math.floor(((now - this.at) * FPS) / 1000);
    if (n < 1) return false;
    this.at += (n * 1000) / FPS;
    if (n > 24) {
      n = 24;
      this.at = now;
    }
    while (n--) this.play();
    return true;
  }

  /** Everything that moves, in whole numbers (`read` turns it back). */
  shot() {
    const w = this.w, at = (v) => Math.round(v * 1e5), by = (v) => Math.round(v * 1e4);
    return [this.f, w.on ? 1 : 0, at(w.b[0]), at(w.b[1]), by(w.b[2]), by(w.b[3]), ...w.s.map(at), ...w.a.map(by), w.h[0] + 2 * w.h[1], Math.min(9999, w.q),
      this.score[0], this.score[1], this.won + 1, this.next ? Math.max(0, this.next - this.f) : 0, this.ahead(0), this.ahead(1)];
  }

  state() {
    return { p: this.players.map((p) => [p.name, p.side]) };
  }

  /** The table out of its numbers: { f, w, score, won (-1: nobody yet), next (frames until the ball comes), ahead }, or null. */
  static read(k, to) {
    if (!Array.isArray(k) || k.length !== 30 || !k.every(Number.isFinite)) return null;
    const w = to ?? table();
    w.on = !!k[1];
    w.b[0] = k[2] * 1e-5;
    w.b[1] = k[3] * 1e-5;
    w.b[2] = k[4] * 1e-4;
    w.b[3] = k[5] * 1e-4;
    for (let i = 0; i < 8; i++) {
      w.s[i] = k[6 + i] * 1e-5;
      w.a[i] = k[14 + i] * 1e-4;
    }
    w.h[0] = k[22] & 1;
    w.h[1] = (k[22] >> 1) & 1;
    w.q = k[23];
    return { f: k[0], w, score: [k[24], k[25]], won: k[26] - 1, next: k[27], ahead: [k[28], k[29]] };
  }
}
