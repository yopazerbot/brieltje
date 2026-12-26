// The track in the woods west of the main house (Yoshi, 26 Dec 2026: "a cool track in the woods"): one loop for the quads
// and the mountain bikes, and a narrow line beside it for the bikes alone. The way it runs is tools/trail_line.mjs's; what
// is built on it is here: rollers, tabletops, banked turns, a wet dip, roots, a plank bridge, a drop, a log.
//
// It is real ground. `trailLift(x, z)` is how much higher than the relief's own grid the earth lies there, and
// shared/terrain.mjs adds it to every height it gives: the page's walking, riding and drawing, the server's checks of where
// someone stands and what a shot meets, and the tools, all from this one place. It is never below 0, so nothing has to be
// dug out of the lawn and the woods' floor that lie on the grid: the earth of the track is drawn over them
// (src/world/trail.ts), and a low place is one between two rises.
//
// Sizes: from published guides for such tracks (DECISIONS.md, 26 Dec 2026). A banked turn of 8 m carries 8 m/s at 40
// degrees without any grip at all (v^2 = g r tan a). A tabletop can always be rolled over: nothing here has a gap in it.

import { LOOP, SIDE } from './trailLine.mjs';

/** Metres either side of the loop's middle that are trodden flat; of the bikes' own line. */
export const HALF = 1.45;
export const HALF_SIDE = 0.5;
/** The earth that every metre of it has, in metres: a little at its edges, less where the wheels go. */
const EDGE = 0.08;
const TREAD = 0.05;
/** How far a banked turn goes on past the flat part, on its outer side. */
const OUT = 0.9;

/**
 * What is on the loop, by metres along it from the start gate.
 * - `hill`: up over `up` m, flat for `top`, down over `down`, `h` high, no edge to it.
 * - `table`: the same with a lip at the end of the way up: at speed you fly from it, slowly you roll over.
 * - `roll`: `n` round waves of `every` m, `h` high.
 * - `bank`: the outer side raised by `h` from `s` to `to` (it comes and goes over 5 m).
 * - `dip`: two rises with a wet low place between them, `long` m in all.
 * - `roots`: bare roots across it.
 * - `deck`: planks, `long` m at `h`, half as wide as `half`; earth ramps of `ramp` m up to them and off them.
 */
export const ON_LOOP = [
  { kind: 'bank', s: 15, to: 27, h: 0.65 },
  { kind: 'roll', s: 28, n: 4, every: 4.6, h: 0.42 },
  { kind: 'table', s: 50, up: 2.9, top: 2.4, down: 4, h: 0.55 },
  { kind: 'bank', s: 66, to: 99, h: 1.0 },
  { kind: 'dip', s: 100.5, long: 10.5, h: 0.42 },
  { kind: 'table', s: 112.5, up: 4, top: 3.8, down: 5.6, h: 0.9 },
  { kind: 'bank', s: 129, to: 138, h: 0.65 },
  { kind: 'bank', s: 146, to: 180, h: 1.25 },
  { kind: 'bank', s: 183, to: 190, h: 0.5 },
  { kind: 'roots', s: 189, to: 198 },
  { kind: 'roll', s: 200, n: 2, every: 6.4, h: 0.62 },
  { kind: 'bank', s: 215, to: 251, h: 1.15 },
  { kind: 'bank', s: 254, to: 264, h: 0.65 },
  { kind: 'table', s: 265, up: 5.4, top: 5.6, down: 7.6, h: 1.3 },
  { kind: 'bank', s: 272, to: 284, h: 0.6 },
  { kind: 'roots', s: 287, to: 295 },
  { kind: 'bank', s: 297, to: 305, h: 0.65 },
  { kind: 'table', s: 307, up: 3.6, top: 1.6, down: 6, h: 0.75 },
  { kind: 'bank', s: 325, to: 332, h: 0.5 },
  { kind: 'roll', s: 334, n: 4, every: 5.2, h: 0.46 },
  { kind: 'bank', s: 360, to: 397, h: 1.25 },
  { kind: 'table', s: 401, up: 2.9, top: 2.2, down: 4.2, h: 0.55 },
  { kind: 'table', s: 414, up: 3.8, top: 3, down: 5.6, h: 0.85 },
  { kind: 'bank', s: 431, to: 457, h: 1.15 },
  { kind: 'deck', s: 461, ramp: 2.6, long: 11, h: 0.42, half: 1.35 },
  { kind: 'bank', s: 481, to: 502, h: 1.0 },
  { kind: 'roll', s: 504, n: 1, every: 7, h: 0.5 },
  { kind: 'bank', s: 513, to: 528, h: 0.8 },
  { kind: 'bank', s: 533, to: 567, h: 1.2 },
  { kind: 'bank', s: 570, to: 582, h: 0.6 },
  { kind: 'table', s: 584, up: 3.2, top: 2.6, down: 4.6, h: 0.65 },
  { kind: 'roll', s: 597, n: 2, every: 5, h: 0.4 },
  { kind: 'bank', s: 608, to: 625, h: 0.55 },
  { kind: 'hill', s: 629, up: 8, top: 7.5, down: 10, h: 0.8 },
];

/**
 * What is on the bikes' own line, by metres along it.
 * - `drop`: a wooden ramp up over `up` m, `long` m of planks, and off the end `h` down onto a short slope.
 * - `log`: a felled trunk to ride along, with a little earth up to it and off it.
 */
export const ON_SIDE = [
  // Out of the loop over its bank's rim: earth behind it, so that it is a way down and no edge.
  { kind: 'hill', s: 1.2, up: 4.1, top: 0.5, down: 5.5, h: 1.15 },
  { kind: 'deck', s: 11.5, ramp: 1.8, long: 11, h: 0.42, half: 0.33 },
  { kind: 'drop', s: 28, up: 4, long: 2.6, h: 0.62, half: 0.55 },
  { kind: 'log', s: 41, ramp: 1.4, long: 6.2, h: 0.36, half: 0.2 },
];

/**
 * The start's own wooden deck beside the loop, where the mountain bikes stand in their rack: its middle by the loop (`s`,
 * and `t` m to its right), `long` m along the loop, `wide` across, `h` high, with a sloping end of `ramp` m towards the loop.
 */
export const START_DECK = { s: 634.2, t: 6.3, long: 5.4, wide: 3.4, h: 0.3, ramp: 1.5 };

/** Where the two quads stand (as in car.json: checked by trail.test.mjs), across the track from the deck, their noses along it: a spot free of trees and plants of `r` m. */
export const QUAD_STAND = { x: -319.4, z: -109.2, r: 3.2, yaw: 1.042, at: [[-318.92, -110.02], [-319.88, -108.38]] };

const G2 = (v) => v * v * (3 - 2 * v);
const smooth = (a, b, v) => G2(Math.max(0, Math.min(1, (v - a) / (b - a))));

/** Points in metres from the tool's whole centimetres. */
const points = (text) => text.split(' ').map((p) => p.split(',').map((n) => n / 100));

/** A line as the lift needs it: a point every half metre (a Catmull-Rom curve through the tool's), with the way it bends. */
function lay(text, closed) {
  const src = points(text);
  const n = src.length;
  const at = (i) => (closed ? src[(i + n) % n] : src[Math.max(0, Math.min(n - 1, i))]);
  const x = [];
  const z = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (const t of [0, 0.5]) {
      const w = [-0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, 0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3];
      x.push(a[0] * w[0] + b[0] * w[1] + c[0] * w[2] + d[0] * w[3]);
      z.push(a[1] * w[0] + b[1] * w[1] + c[1] * w[2] + d[1] * w[3]);
    }
  }
  if (!closed) {
    x.push(src[n - 1][0]);
    z.push(src[n - 1][1]);
  }
  const m = x.length;
  const s = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const j = closed ? (i + 1) % m : Math.min(m - 1, i + 1);
    s[i + 1] = s[i] + Math.hypot(x[j] - x[i], z[j] - z[i]);
  }
  // Which way it turns, over 3 m either side: + to the right as it goes.
  const turn = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const p = closed ? (i + m - 6) % m : Math.max(0, i - 6);
    const q = closed ? (i + 6) % m : Math.min(m - 1, i + 6);
    turn[i] = (x[i] - x[p]) * (z[q] - z[i]) - (z[i] - z[p]) * (x[q] - x[i]);
  }
  return { x, z, s, turn, closed, m, long: closed ? s[m] : s[m - 1] };
}

let made = null;
function lines() {
  if (made) return made;
  const loop = lay(LOOP, true);
  const side = lay(SIDE, false);
  // Every bank leans away from the way its bend goes.
  const banks = ON_LOOP.filter((f) => f.kind === 'bank').map((f) => {
    let sum = 0;
    for (let i = 0; i < loop.m; i++) if (loop.s[i] >= f.s && loop.s[i] <= f.to) sum += loop.turn[i];
    return { ...f, side: sum > 0 ? -1 : 1 };
  });
  Object.assign(loop, { half: HALF, on: ON_LOOP.filter((f) => f.kind !== 'bank'), banks });
  Object.assign(side, { half: HALF_SIDE, on: ON_SIDE, banks: [] });
  // Which half metres of either line are near a square of CELL m: those a spot in it can lie on or beside.
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of [loop, side]) {
    for (let i = 0; i < l.m; i++) {
      box[0] = Math.min(box[0], l.x[i] - REACH);
      box[1] = Math.min(box[1], l.z[i] - REACH);
      box[2] = Math.max(box[2], l.x[i] + REACH);
      box[3] = Math.max(box[3], l.z[i] + REACH);
    }
  }
  const nx = Math.ceil((box[2] - box[0]) / CELL);
  const nz = Math.ceil((box[3] - box[1]) / CELL);
  for (const l of [loop, side]) {
    l.cells = new Array(nx * nz).fill(null);
    for (let i = 0; i < (l.closed ? l.m : l.m - 1); i++) {
      const ax = (l.x[i] - box[0]) / CELL, az = (l.z[i] - box[1]) / CELL, r = (REACH + 0.6) / CELL;
      for (let c = Math.max(0, Math.floor(ax - r)); c <= Math.min(nx - 1, Math.floor(ax + r)); c++) {
        for (let d = Math.max(0, Math.floor(az - r)); d <= Math.min(nz - 1, Math.floor(az + r)); d++) (l.cells[d * nx + c] ??= []).push(i);
      }
    }
    // The gate's half metres and the last ones are neighbours: put in one row.
    if (l.closed) for (const list of l.cells) {
      if (!list || list[0] > 60 || list[list.length - 1] < l.m - 60) continue;
      const cut = list.findIndex((i, k) => k > 0 && i - list[k - 1] > 60);
      if (cut > 0) list.push(...list.splice(0, cut));
    }
  }
  const [x, z, dx, dz] = pointOf(loop, START_DECK.s);
  const deck = { x: x - dz * START_DECK.t, z: z + dx * START_DECK.t, dx, dz };
  return (made = { loop, side, box, nx, nz, deck });
}

/** How high the start's deck stands at (x, z), 0 beside it. */
function deckLift(x, z) {
  const { deck } = lines();
  const ox = x - deck.x, oz = z - deck.z;
  if (ox * ox + oz * oz > 25) return 0;
  const { long, wide, h, ramp } = START_DECK;
  if (Math.abs(ox * deck.dx + oz * deck.dz) > long / 2) return 0;
  const v = -ox * deck.dz + oz * deck.dx; // away from the loop
  if (v > wide / 2 || v < -wide / 2 - ramp) return 0;
  return v > -wide / 2 ? h : (h * (v + wide / 2 + ramp)) / ramp;
}

/** Metres from its middle that any of it reaches. */
const REACH = 5.6;
const CELL = 4;

/** How high the earth stands in the middle at `s` (m), without the banks, and whether planks lie on it (their height, and half their width). */
function along(line, s, out) {
  let h = 0;
  out.deck = 0;
  out.half = 0;
  out.wet = 0;
  for (const f of line.on) {
    let u = s - f.s;
    if (line.closed && u < -line.long / 2) u += line.long;
    if (u <= 0) continue;
    if (f.kind === 'roll') {
      if (u < f.n * f.every) h += (f.h * (1 - Math.cos((2 * Math.PI * u) / f.every))) / 2;
    } else if (f.kind === 'table' || f.kind === 'hill') {
      if (u >= f.up + f.top + f.down) continue;
      // The way up of a tabletop is part of a circle: steepest at its lip.
      if (u < f.up) h += f.kind === 'table' ? f.h * (u / f.up) ** 2.1 : f.h * G2(u / f.up);
      else h += f.h * (1 - smooth(f.up + f.top, f.up + f.top + f.down, u));
    } else if (f.kind === 'dip') {
      if (u >= f.long) continue;
      h += (f.h * (1 - Math.cos((4 * Math.PI * u) / f.long))) / 2;
      out.wet = smooth(0.32, 0.4, u / f.long) * (1 - smooth(0.6, 0.68, u / f.long));
    } else if (f.kind === 'roots') {
      if (u >= f.to - f.s) continue;
      const k = ((u * 1.37) % 1.31) - 0.65; // not evenly spaced: they are roots
      h += 0.05 * Math.max(0, 1 - (k / 0.16) ** 2);
    } else if (f.kind === 'deck' || f.kind === 'log') {
      const end = 2 * f.ramp + f.long;
      if (u >= end) continue;
      const earth = f.kind === 'log' ? f.h * 0.9 : f.h - 0.05;
      if (u < f.ramp) h += earth * G2(u / f.ramp);
      else if (u > end - f.ramp) h += earth * G2((end - u) / f.ramp);
      else {
        out.deck = f.h;
        out.half = f.half;
        // The earth goes down steeply under the planks' ends.
        h += earth * Math.max(0, 1 - Math.min(u - f.ramp, end - f.ramp - u) / 0.5);
      }
    } else if (f.kind === 'drop') {
      const top = f.up + f.long;
      if (u < top) {
        out.deck = u < f.up ? f.h * G2(u / f.up) + 0.02 : f.h;
        out.half = f.half;
      } else if (u > top + 0.7 && u < top + 4.6) h += 0.24 * G2(Math.min(1, (u - top - 0.7) / 0.8)) * (1 - G2(Math.max(0, (u - top - 1.5) / 3.1)));
    }
  }
  return h;
}

/** How high the bank at `s` stands (m) and on which side (+: the line's right). */
function bankAt(line, s, out) {
  out.k = 0;
  for (const b of line.banks) {
    if (s <= b.s - 2.5 || s >= b.to + 2.5) continue;
    const k = b.h * smooth(b.s - 2.5, b.s + 3.5, s) * (1 - smooth(b.to - 3.5, b.to + 2.5, s));
    if (k > out.k) {
      out.k = k;
      out.side = b.side;
    }
  }
}

const A = { deck: 0, half: 0, wet: 0 };
const B = { k: 0, side: 1 };
/** The lift of one line at `s` along it and `t` m to its right. `planks`: with its timber. */
function across(line, s, t, planks) {
  const w = line.half;
  const h = along(line, s, A);
  bankAt(line, s, B);
  const k = B.k;
  const u = t * B.side;
  const reach = w + OUT * Math.min(1, k * 2);
  // The trodden part, a finger deeper than its edges, with a low ridge of pushed-out earth along them.
  const a = Math.abs(t);
  const over = k > 0 && u > 0 ? u - reach : a - w; // m past the edge
  let y = over < 0 ? TREAD + (EDGE - TREAD) * smooth(w * 0.55, w, a) : EDGE;
  const wide = 0.75 + 1.4 * h;
  y += h;
  if (k > 0) {
    const up = Math.max(0, (Math.min(u, reach) + w * 0.75) / (reach + w * 0.75));
    y += k * up ** 1.75;
  }
  const ridge = over + 0.22;
  if (ridge > 0 && ridge < 0.6) y += 0.035 * Math.sin((ridge / 0.6) * Math.PI) ** 2 * (1 + 0.6 * Math.sin(s * 0.9 + t));
  if (over > 0) y *= 1 - G2(Math.min(1, over / (k > 0 && u > 0 ? Math.max(wide, 0.5 + 0.95 * k) : wide))); // (a bank's back is a spade's cut)
  if (planks && A.deck > y && a <= A.half) return A.deck;
  return y;
}

/** What `find` found: how far along the line (m), how far to its right (m), and the lift there. */
const HIT = { s: 0, t: 0 };

/** Calls `each(line, s, t)` for the nearest spot of every stretch of either line that passes (x, z). */
function near(x, z, each) {
  const w = lines();
  const { box } = w;
  const c = Math.floor((x - box[0]) / CELL) + Math.floor((z - box[1]) / CELL) * w.nx;
  for (const l of [w.loop, w.side]) {
    const list = l.cells[c];
    if (!list) continue;
    let best = REACH * REACH;
    let s = -1;
    let t = 0;
    let last = list[0];
    for (let q = 0; q <= list.length; q++) {
      const i = q < list.length ? list[q] : -1000;
      if (Math.abs(i - last) > 40 && !(last > l.m - 3 && i < 3 && i >= 0)) { // another stretch of it, metres further along
        if (s >= 0) each(l, s, t);
        best = REACH * REACH;
        s = -1;
      }
      if (i < 0) break;
      last = i;
      const j = i + 1 === l.m ? 0 : i + 1;
      const dx = l.x[j] - l.x[i], dz = l.z[j] - l.z[i];
      const len2 = dx * dx + dz * dz;
      let f = ((x - l.x[i]) * dx + (z - l.z[i]) * dz) / len2;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const ox = x - l.x[i] - dx * f, oz = z - l.z[i] - dz * f;
      const d2 = ox * ox + oz * oz;
      if (d2 < best) {
        best = d2;
        s = l.s[i] + (l.s[i + 1] - l.s[i]) * f;
        t = Math.sqrt(d2) * (dx * oz - dz * ox > 0 ? 1 : -1); // + to its right as it goes (z runs south)
      }
    }
  }
}

let most = 0;
let timber = true;
const higher = (line, s, t) => {
  const y = across(line, s, t, timber);
  if (y > most) most = y;
};

/** How many metres the track lies over the relief's own grid at (x, z): 0 everywhere else. With its planks and logs. */
export function trailLift(x, z) {
  if (x < -404 || x > -268 || z < -122 || z > 32) return 0; // (the quick no, for the whole of the village: checked by trail.test.mjs)
  most = 0;
  timber = true;
  near(x, z, higher);
  const deck = deckLift(x, z);
  return deck > most ? deck : most;
}

/** The same without its timber: the earth as it is drawn, under the planks. */
export function earthLift(x, z) {
  if (x < -404 || x > -268 || z < -122 || z > 32) return 0;
  most = 0;
  timber = false;
  near(x, z, higher);
  return most;
}

/**
 * What of the track is at (x, z), or null: `line` ('loop' or 'side'), `s` m along it, `t` m to the right of its middle,
 * `on`: 'planks', 'mud' (the wet dip), 'earth' (where it is ridden) or null (its shoulders).
 */
export function trailAt(x, z) {
  if (x < -404 || x > -268 || z < -122 || z > 32) return null;
  let found = null;
  near(x, z, (line, s, t) => {
    if (found && Math.abs(found.t) / found.half <= Math.abs(t) / line.half) return;
    along(line, s, A);
    bankAt(line, s, B);
    const out = B.k > 0 && t * B.side > 0 ? OUT * Math.min(1, B.k * 2) : 0;
    const on = A.deck > 0 && Math.abs(t) <= A.half ? 'planks' : Math.abs(t) > line.half + out + 0.1 ? null : A.wet > 0.5 ? 'mud' : 'earth';
    found = { line: line === made.loop ? 'loop' : 'side', s, t, on, half: line.half };
  });
  return found;
}

/** The spot `s` m along a line and the way it goes there. */
function pointOf(l, s) {
  if (l.closed) s = ((s % l.long) + l.long) % l.long;
  else s = Math.max(0, Math.min(l.long - 1e-6, s));
  let i = Math.min(l.m - 1, Math.floor((s / l.long) * l.m));
  while (i > 0 && l.s[i] > s) i--;
  while (i < l.m - 1 && l.s[i + 1] <= s) i++;
  const j = l.closed ? (i + 1) % l.m : Math.min(l.m - 1, i + 1);
  const f = (s - l.s[i]) / (l.s[i + 1] - l.s[i] || 1);
  const d = Math.hypot(l.x[j] - l.x[i], l.z[j] - l.z[i]) || 1;
  return [l.x[i] + (l.x[j] - l.x[i]) * f, l.z[i] + (l.z[j] - l.z[i]) * f, (l.x[j] - l.x[i]) / d, (l.z[j] - l.z[i]) / d];
}

/** The start's deck: its middle, and the way the loop goes beside it. */
export const startDeck = () => ({ ...lines().deck });

/** A line's own points for whoever draws it, sets things along it or rides it: { long, closed, at(s): [x, z, dx, dz] }. */
export function trailLine(name) {
  const l = lines()[name];
  return { long: l.long, closed: l.closed, half: l.half, at: (s) => pointOf(l, s), bank: (s) => (bankAt(l, s, B), B.k * B.side), banks: l.banks };
}

/**
 * The way along the track from one spot on it to another ([x, z] each), as it is ridden: for the maps. On the bikes' own
 * line: along that and then the loop. `either`: the other way round when that is shorter (to the start, before a run).
 */
export function alongTrail(from, to, either = false) {
  const { loop, side } = lines();
  const line = [from];
  let a = trailAt(from[0], from[1]);
  const b = trailAt(to[0], to[1]);
  if (!a || b?.line !== 'loop') return [from, to];
  if (a.line === 'side') {
    for (let s = Math.ceil(a.s); s < side.long; s += 2) line.push(pointOf(side, s).slice(0, 2));
    const [x, z] = pointOf(side, side.long - 0.01);
    a = { s: loopAt(x, z) };
  }
  const on = (b.s - a.s + loop.long) % loop.long;
  const back = either && on > loop.long / 2;
  const far = back ? loop.long - on : on;
  for (let u = 2; u < far - 1; u += 2) line.push(pointOf(loop, (a.s + (back ? -u : u) + loop.long) % loop.long).slice(0, 2));
  line.push(to);
  return line;
}

/** Metres along the loop of the spot of it nearest to (x, z). */
function loopAt(x, z) {
  const { loop } = lines();
  let best = Infinity, at = 0;
  for (let i = 0; i < loop.m; i++) {
    const d = (loop.x[i] - x) ** 2 + (loop.z[i] - z) ** 2;
    if (d < best) [best, at] = [d, loop.s[i]];
  }
  return at;
}

/** Rounds [x, z, r] that cover both lines and the start's deck: nothing grows or lies in them. */
export function keptClear() {
  const { loop, side, deck } = lines();
  const out = [[deck.x, deck.z, 4.2], [QUAD_STAND.x, QUAD_STAND.z, QUAD_STAND.r]];
  for (const [l, r] of [[loop, 3.4], [side, 1.6]]) for (let s = 0; s < l.long; s += r) out.push([...pointOf(l, s).slice(0, 2), r]);
  return out;
}
