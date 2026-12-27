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

import { landLift, landRounds, landSpot, landWay } from './bigRamp.mjs';
import { BACK, LOOP, SIDE } from './trailLine.mjs';
import { gridOf, lay, near, pointOf } from './trailPath.mjs';

/** Metres either side of the loop's middle that are trodden flat; of the bikes' own line. */
export const HALF = 1.45;
export const HALF_SIDE = 0.5;
export const HALF_BACK = 0.6;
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

/** What is on the way back from the big ramp's landing to the start (bigRamp.mjs), by metres along it: a high bank round the oak, two waves. */
export const ON_BACK = [
  { kind: 'bank', s: 8, to: 26, h: 1.1 },
  { kind: 'roll', s: 33, n: 3, every: 4.4, h: 0.3 },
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

let made = null;
function lines() {
  if (made) return made;
  const loop = lay(LOOP, true);
  const side = lay(SIDE, false);
  const back = lay(BACK, false);
  // Every bank leans away from the way its bend goes.
  const leaning = (line, on) => on.filter((f) => f.kind === 'bank').map((f) => {
    let sum = 0;
    for (let i = 0; i < line.m; i++) if (line.s[i] >= f.s && line.s[i] <= f.to) sum += line.turn[i];
    return { ...f, side: sum > 0 ? -1 : 1 };
  });
  Object.assign(loop, { half: HALF, on: ON_LOOP.filter((f) => f.kind !== 'bank'), banks: leaning(loop, ON_LOOP) });
  Object.assign(side, { half: HALF_SIDE, on: ON_SIDE, banks: [] });
  Object.assign(back, { half: HALF_BACK, on: ON_BACK.filter((f) => f.kind !== 'bank'), banks: leaning(back, ON_BACK) });
  const [x, z, dx, dz] = pointOf(loop, START_DECK.s);
  const deck = { x: x - dz * START_DECK.t, z: z + dx * START_DECK.t, dx, dz };
  return (made = { loop, side, back, grid: gridOf([loop, side, back]), deck });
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
  near(lines().grid, x, z, higher);
  return Math.max(most, deckLift(x, z), landLift(x, z));
}

/** The same without its timber: the earth as it is drawn, under the planks. */
export function earthLift(x, z) {
  if (x < -404 || x > -268 || z < -122 || z > 32) return 0;
  most = 0;
  timber = false;
  near(lines().grid, x, z, higher);
  return Math.max(most, landLift(x, z));
}

/**
 * What of the track is at (x, z), or null: `line` ('loop', 'side', 'back' or 'land'), `s` m along it, `t` m to the right of its middle,
 * `on`: 'planks', 'mud' (the wet dip), 'earth' (where it is ridden) or null (its shoulders).
 */
export function trailAt(x, z) {
  if (x < -404 || x > -268 || z < -122 || z > 32) return null;
  let found = null;
  near(lines().grid, x, z, (line, s, t) => {
    if (found && Math.abs(found.t) / found.half <= Math.abs(t) / line.half) return;
    along(line, s, A);
    bankAt(line, s, B);
    const out = B.k > 0 && t * B.side > 0 ? OUT * Math.min(1, B.k * 2) : 0;
    const on = A.deck > 0 && Math.abs(t) <= A.half ? 'planks' : Math.abs(t) > line.half + out + 0.1 ? null : A.wet > 0.5 ? 'mud' : 'earth';
    found = { line: line === made.loop ? 'loop' : line === made.side ? 'side' : 'back', s, t, on, half: line.half };
  });
  return landSpot(x, z) ?? found;
}

/** The start's deck: its middle, and the way the loop goes beside it. */
export const startDeck = () => ({ ...lines().deck });

/** A line's own points for whoever draws it, sets things along it or rides it: { long, closed, at(s): [x, z, dx, dz] }. 'land': the big ramp's landing. */
export function trailLine(name) {
  if (name === 'land') return landWay();
  const l = lines()[name];
  return { long: l.long, closed: l.closed, half: l.half, at: (s) => pointOf(l, s), bank: (s) => (bankAt(l, s, B), B.k * B.side), banks: l.banks };
}

/**
 * The way along the track from one spot on it to another ([x, z] each), as it is ridden: for the maps. On the bikes' own
 * line or the way back: along that and then the loop. `either`: the other way round when that is shorter (to the start, before a run).
 */
export function alongTrail(from, to, either = false) {
  const { loop, side, back: home } = lines();
  const line = [from];
  let a = trailAt(from[0], from[1]);
  const b = trailAt(to[0], to[1]);
  if (!a || b?.line !== 'loop') return [from, to];
  if (a.line !== 'loop') {
    const own = a.line === 'side' ? side : home;
    for (let s = a.line === 'land' ? 0 : Math.ceil(a.s); s < own.long; s += 2) line.push(pointOf(own, s).slice(0, 2));
    const [x, z] = pointOf(own, own.long - 0.01);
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

/** Rounds [x, z, r] that cover its lines, the start's deck and the big ramp's landing: nothing grows or lies in them. */
export function keptClear() {
  const { loop, side, back, deck } = lines();
  const out = [[deck.x, deck.z, 4.2], [QUAD_STAND.x, QUAD_STAND.z, QUAD_STAND.r]];
  for (const [l, r] of [[loop, 3.4], [side, 1.6], [back, 1.8]]) for (let s = 0; s < l.long; s += r) out.push([...pointOf(l, s).slice(0, 2), r]);
  out.push(...landRounds());
  return out;
}
