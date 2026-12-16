import * as THREE from 'three';
import { leafLight } from './leaves';
import { hedgeSprigs, sway, wind } from './wind';
import { ATLAS } from './cardTrees';
import { swappedMaterials } from './rayShown';

/**
 * The leaves of the trees and hedges as cards on Medium and up: small flat sprays of leaves, cut out
 * (alpha-tested, nothing blended), each tree's crown a few hundred of them round its branches
 * (world/cardTrees.ts). Their pictures are painted here in code when the game starts, nothing to
 * download: one atlas of four sprays, 512 px each, a broad-leaved twig (oak, lime, beech, fruit trees),
 * a birch's hanging twig with small toothed leaves, a poplar's upright twig and a spruce's frond of
 * needles. Grey for how light each leaf is (the crown's own colour comes per corner: its species, its
 * autumn and how deep in the crown it sits), the alpha the leaf's outline.
 *
 * The smaller copies the graphics chip uses further off (mipmaps) are made here too, keeping as much of
 * each spray solid as up close: left to the chip, the outline thins out with distance until a crown far
 * off is a few specks.
 *
 * The bark is a second, smaller atlas: furrowed bark and a birch's white bark with its dark marks.
 */

/** Pixels per spray in the leaf atlas (2 x 2 of them: world/cardTrees.ts Spray). */
const TILE = ATLAS / 2;
const SIZE = ATLAS;

type Rand = () => number;
/** Painting a step at a time (paintSoon): each `yield` a place to stop for the frame. */
type Steps = Generator<void, void>;
const random = (seed: number): Rand => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** One spray's pixels while it is painted: light (grey) and coverage, with a slight per-leaf tint. */
class Canvas {
  readonly r = new Float32Array(TILE * TILE);
  readonly g = new Float32Array(TILE * TILE);
  readonly b = new Float32Array(TILE * TILE);
  readonly a = new Float32Array(TILE * TILE);

  /** Lay a colour over a pixel with coverage `cover` (0 to 1), as paint over paint. */
  put(x: number, y: number, cover: number, r: number, g: number, b: number): void {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE || cover <= 0) return;
    const k = y * TILE + x;
    const c = Math.min(1, cover);
    this.r[k] = r * c + this.r[k] * (1 - c);
    this.g[k] = g * c + this.g[k] * (1 - c);
    this.b[k] = b * c + this.b[k] * (1 - c);
    this.a[k] = c + this.a[k] * (1 - c);
  }

  /** A twig from (x0, y0) to (x1, y1), w0 to w1 px across, bark-brown. */
  twig(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, shade = 1): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1;
    const pad = Math.max(w0, w1) + 1;
    for (let y = Math.floor(Math.min(y0, y1) - pad); y <= Math.ceil(Math.max(y0, y1) + pad); y++) {
      for (let x = Math.floor(Math.min(x0, x1) - pad); x <= Math.ceil(Math.max(x0, x1) + pad); x++) {
        const t = clamp01(((x - x0) * dx + (y - y0) * dy) / len2);
        const d = Math.hypot(x - (x0 + dx * t), y - (y0 + dy * t));
        const half = (w0 + (w1 - w0) * t) / 2;
        const cover = clamp01(half - d + 0.5);
        const lit = shade * (0.42 + 0.14 * clamp01(1 - d / Math.max(half, 0.5)));
        this.put(x, y, cover, lit * 1.05, lit * 0.92, lit * 0.78);
      }
    }
  }

  /**
   * A leaf with its stalk at (x, y), pointing at `angle` (radians, 0 along +x), `length` px long and
   * `width` px across at its widest. `outline(u)`: its half-width, 0 to 1, along it (u from -1 at the
   * stalk to 1 at the tip); `light`: how much light it catches; `tint`: yellower (> 0) or bluer (< 0).
   */
  leaf(x: number, y: number, angle: number, length: number, width: number, outline: (u: number) => number, light: number, tint: number): void {
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    // A leaf that would run past the spray's square is drawn smaller, to fit inside it (or left out where it can't),
    // as the leaves at a twig's end are: cut off by the square, the outermost leaves of a crown showed its cards'
    // straight edges against the sky.
    const pad = EDGE_FADE * TILE + width / 2 + 1;
    let fit = 1;
    for (const [px, py] of [[x + ca * length, y + sa * length], [x, y]]) {
      for (const [p, o] of [[px, x], [py, y]]) {
        if (p < pad) fit = Math.min(fit, (o - pad) / (o - p));
        else if (p > TILE - pad) fit = Math.min(fit, (TILE - pad - o) / (p - o));
      }
    }
    if (fit < 1) {
      if (!(fit > 0.45)) return;
      length *= fit;
      width *= fit;
    }
    const half = length / 2;
    const cx = x + ca * half;
    const cy = y + sa * half;
    const reach = Math.max(half, width / 2) + 2;
    // One half of the leaf turned a little more to the light than the other, as a leaf folds along its rib.
    const fold = 0.08;
    for (let py = Math.floor(cy - reach); py <= Math.ceil(cy + reach); py++) {
      for (let px = Math.floor(cx - reach); px <= Math.ceil(cx + reach); px++) {
        const ox = px - cx;
        const oy = py - cy;
        const u = (ox * ca + oy * sa) / half;
        if (u <= -1 || u >= 1) continue;
        const v = oy * ca - ox * sa; // px across
        const edge = outline(u) * (width / 2);
        const cover = clamp01(edge - Math.abs(v) + 0.5);
        if (cover <= 0) continue;
        const inside = clamp01(1 - Math.abs(v) / Math.max(edge, 0.5));
        const rib = Math.abs(v) < 0.9 ? 1.1 : 1;
        // Side veins running from the rib towards the tip.
        const vein = 1 - 0.04 * Math.pow(Math.abs(Math.sin((u * 5.5 - Math.abs(v) / Math.max(1, width) * 6) * Math.PI)), 12);
        const lit = light * (0.78 + 0.22 * Math.pow(inside, 0.6)) * (v > 0 ? 1 + fold : 1 - fold) * rib * vein * (0.94 + 0.08 * (u + 1) / 2);
        this.put(px, py, cover, lit * (1 + tint * 0.6), lit, lit * (1 - tint));
      }
    }
  }

  /** A needle: a short, thin, slightly lighter line on its upper side. */
  needle(x: number, y: number, angle: number, length: number, light: number): void {
    const x1 = x + Math.cos(angle) * length;
    const y1 = y + Math.sin(angle) * length;
    const dx = x1 - x;
    const dy = y1 - y;
    const len2 = dx * dx + dy * dy;
    for (let py = Math.floor(Math.min(y, y1) - 2); py <= Math.ceil(Math.max(y, y1) + 2); py++) {
      for (let px = Math.floor(Math.min(x, x1) - 2); px <= Math.ceil(Math.max(x, x1) + 2); px++) {
        const t = clamp01(((px - x) * dx + (py - y) * dy) / len2);
        const d = Math.hypot(px - (x + dx * t), py - (y + dy * t));
        const half = 0.95 * (1 - 0.5 * t);
        const cover = clamp01(half - d + 0.5);
        const lit = light * (0.85 + 0.25 * t);
        this.put(px, py, cover, lit * 0.96, lit, lit * 1.02);
      }
    }
  }
}

// Leaf outlines, half-width 0 to 1 along the leaf (u -1 at the stalk, 1 at the tip).
/** Oval with a pointed tip and a fine toothed edge: lime, beech, apple. */
const ovate = (u: number) => Math.sqrt(Math.max(0, 1 - u * u)) * (1.05 - 0.28 * u) * (1 - 0.35 * Math.pow(Math.max(0, u), 3)) * (1 + 0.035 * Math.sin(u * 38));
/** Oak: deep round lobes along an oval. */
const lobed = (u: number) => Math.sqrt(Math.max(0, 1 - u * u)) * (0.95 - 0.1 * u) * (0.72 + 0.28 * Math.abs(Math.cos((u + 1) * 2.3 * Math.PI)));
/** Birch: a broad base drawn out to a long point, coarsely toothed. */
const birch = (u: number) => Math.pow(Math.max(0, 1 - u * u), 0.65) * (1.15 - 0.6 * (u + 1) / 2) * (1 + 0.09 * Math.sin(u * 30));
/** Poplar: diamond-shaped, broadest a third along. */
const deltoid = (u: number) => (u < -0.35 ? (u + 1) / 0.65 : (1 - u) / 1.35) * (1 + 0.04 * Math.sin(u * 26));

/** A twig that bends a little: points along it from (x, y) at `angle`, `length` px, curving by `bend` per step. */
function path(x: number, y: number, angle: number, length: number, bend: number, steps = 8): [number, number, number][] {
  const out: [number, number, number][] = [[x, y, angle]];
  const step = length / steps;
  for (let i = 0; i < steps; i++) {
    angle += bend;
    x += Math.cos(angle) * step;
    y += Math.sin(angle) * step;
    out.push([x, y, angle]);
  }
  return out;
}

/** Along a path, a point (and its heading) at fraction t. */
function along(p: [number, number, number][], t: number): [number, number, number] {
  const f = clamp01(t) * (p.length - 1);
  const i = Math.min(p.length - 2, Math.floor(f));
  const k = f - i;
  return [p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k, p[i][2] + (p[i + 1][2] - p[i][2]) * k];
}

function drawPath(c: Canvas, p: [number, number, number][], w0: number, w1: number): void {
  for (let i = 0; i < p.length - 1; i++) {
    const t0 = i / (p.length - 1);
    const t1 = (i + 1) / (p.length - 1);
    c.twig(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], w0 + (w1 - w0) * t0, w0 + (w1 - w0) * t1);
  }
}

/**
 * A broad-leaved spray: a twig from the bottom middle (where the card meets its branch) with side twigs,
 * leaves alternating along them, broader round the middle of the card than at its foot. Half of them oak
 * leaves, half ovals: up close they read as a mixed wood, further off just as leaves.
 */
function* paintBroad(c: Canvas, rand: Rand): Steps {
  const main = path(TILE / 2 + (rand() - 0.5) * 20, 4, Math.PI / 2 + (rand() - 0.5) * 0.2, TILE * 0.8, (rand() - 0.5) * 0.06);
  const twigs: [number, number, number][][] = [main];
  for (let i = 0; i < 9; i++) {
    const [x, y, a] = along(main, 0.12 + i * 0.095);
    const side = i % 2 ? 1 : -1;
    twigs.push(path(x, y, a + side * (0.65 + rand() * 0.4), TILE * (0.42 - i * 0.03), -side * 0.05));
  }
  for (const t of twigs) drawPath(c, t, t === main ? 6 : 3.5, 1.6);
  // The leaves three quarters of the size they were and more of them: on a crown's cards (a metre or two across on a
  // big tree) a leaf was 15 to 30 cm, twice an oak's or a lime's, and up close the crown read as a few big clumps.
  for (const t of twigs) {
    const n = t === main ? 19 : 15;
    for (let i = 0; i < n; i++) {
      const [x, y, a] = along(t, 0.12 + (0.88 * (i + rand() * 0.5)) / n);
      const side = i % 2 ? 1 : -1;
      const len = 40 + rand() * 23;
      const oak = rand() < 0.45;
      c.leaf(x, y, a + side * (0.55 + rand() * 0.5), len, len * (oak ? 0.62 : 0.58), oak ? lobed : ovate, 0.62 + rand() * 0.38, (rand() - 0.5) * 0.12);
    }
    const [x, y, a] = along(t, 1);
    c.leaf(x, y, a + (rand() - 0.5) * 0.3, 50, 29, ovate, 0.75 + rand() * 0.25, 0);
    yield;
  }
}

/** A birch's twigs: thin and hanging (the card hangs from its branch), with many small, toothed leaves, open between. */
function* paintBirch(c: Canvas, rand: Rand): Steps {
  for (let k = 0; k < 7; k++) {
    const t = path(TILE / 2 + (k - 3) * 30 + (rand() - 0.5) * 20, 4, Math.PI / 2 + (k - 3) * 0.13 + (rand() - 0.5) * 0.15, TILE * (0.78 + rand() * 0.18), (rand() - 0.5) * 0.08, 10);
    drawPath(c, t, 3, 1.2);
    for (let i = 0; i < 12; i++) {
      const [x, y, a] = along(t, 0.12 + (0.88 * (i + rand() * 0.6)) / 12);
      const side = i % 2 ? 1 : -1;
      const len = 44 + rand() * 22;
      c.leaf(x, y, a + side * (0.7 + rand() * 0.5), len, len * 0.68, birch, 0.6 + rand() * 0.4, 0.05 + (rand() - 0.5) * 0.1);
    }
    yield;
  }
}

/** A poplar's upright twig: short side shoots close to it, dense with small diamond leaves on long stalks. */
function* paintPoplar(c: Canvas, rand: Rand): Steps {
  const main = path(TILE / 2, 4, Math.PI / 2, TILE * 0.9, (rand() - 0.5) * 0.03);
  drawPath(c, main, 6, 2);
  for (let i = 0; i < 10; i++) {
    const [x, y, a] = along(main, 0.08 + i * 0.09);
    const side = i % 2 ? 1 : -1;
    const shoot = path(x, y, a + side * (0.45 + rand() * 0.25), TILE * (0.26 - i * 0.012), -side * 0.03, 5);
    drawPath(c, shoot, 3, 1.5);
    for (let j = 0; j < 5; j++) {
      const [lx, ly, la] = along(shoot, 0.2 + j * 0.2);
      const len = 48 + rand() * 20;
      c.leaf(lx, ly, la + (j % 2 ? 1 : -1) * (0.5 + rand() * 0.6), len, len * 0.8, deltoid, 0.6 + rand() * 0.4, (rand() - 0.5) * 0.1);
    }
    yield;
  }
}

/**
 * A spruce's frond seen from above, as it lies out from the trunk: a twig from the bottom middle with side
 * shoots in a flat fan, each shoot thick with short needles all round, lighter where they face up.
 */
function* paintSpruce(c: Canvas, rand: Rand): Steps {
  const main = path(TILE / 2, 2, Math.PI / 2, TILE * 0.95, (rand() - 0.5) * 0.04, 12);
  const shoots: [number, number, number][][] = [main];
  for (let i = 0; i < 16; i++) {
    const [x, y, a] = along(main, 0.05 + i * 0.058);
    for (const side of [-1, 1]) {
      const reach = TILE * 0.36 * Math.sin(Math.PI * (0.12 + 0.8 * (i / 16))) * (0.8 + rand() * 0.3);
      const shoot = path(x, y, a + side * (0.85 + rand() * 0.25), reach, -side * 0.06, 6);
      shoots.push(shoot);
      // A few side shoots of their own.
      if (reach > 80) {
        for (const t of [0.4, 0.7]) {
          const [sx, sy, sa] = along(shoot, t);
          shoots.push(path(sx, sy, sa + side * 0.6, reach * 0.3, 0, 3));
        }
      }
    }
  }
  for (const s of shoots) drawPath(c, s, s === main ? 5 : 2.4, 1.2);
  for (const s of shoots) {
    const steps = Math.max(4, Math.round(Math.hypot(s[s.length - 1][0] - s[0][0], s[s.length - 1][1] - s[0][1]) / 2.2));
    for (let i = 0; i < steps; i++) {
      const [x, y, a] = along(s, i / steps);
      for (const side of [-1, 1]) {
        const len = 10 + rand() * 6;
        // Needles point forward along the shoot, out on both sides, the upper ones lighter.
        c.needle(x, y, a + side * (0.55 + rand() * 0.5), len, side > 0 ? 0.7 + rand() * 0.3 : 0.5 + rand() * 0.25);
      }
    }
    yield;
  }
}

/**
 * A bare twig and everything that forks off it, as a tree grows its twigs: each year's shoot a little off the line of
 * the last (a zigzag), side twigs at intervals along it, shorter and thinner, at `spread` radians either way, and
 * their own side twigs, `depth` times down to twigs a pixel or so across. `droop` turns every twig a little towards
 * +y per step (the way it hangs, for a birch's card) or away from it (< 0).
 */
function twigTree(c: Canvas, rand: Rand, x: number, y: number, angle: number, length: number, width: number, depth: number, o: { spread: number; kids: number; zig: number; shrink: number; droop?: number; spurs?: number }): void {
  const steps = Math.max(2, Math.round(length / 14));
  const step = length / steps;
  const end = Math.max(1.05, width * 0.35);
  const points: [number, number, number][] = [[x, y, angle]];
  for (let i = 0; i < steps; i++) {
    angle += (rand() - 0.5) * o.zig;
    if (o.droop) angle += o.droop * Math.cos(angle); // turning towards +y
    // Kept inside the spray's square: turned back towards +y near its sides, and stopped near its edges.
    if (x < TILE * 0.12 && Math.cos(angle) < 0) angle -= 0.3;
    if (x > TILE * 0.88 && Math.cos(angle) > 0) angle += 0.3;
    const nx = x + Math.cos(angle) * step;
    const ny = y + Math.sin(angle) * step;
    if (ny > TILE * 0.95 || ny < 4 || nx < 4 || nx > TILE - 4) break;
    x = nx;
    y = ny;
    points.push([x, y, angle]);
  }
  const drawn = points.length - 1;
  if (drawn < 1) return;
  for (let i = 0; i < drawn; i++) c.twig(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], width + (end - width) * (i / steps), width + (end - width) * ((i + 1) / steps));
  // Short spurs all along (a fruit tree's fruiting spurs, a beech's short shoots).
  for (let i = 0; i < (o.spurs ?? 0) * drawn; i++) {
    const [sx, sy, sa] = along(points, 0.1 + 0.85 * rand());
    const a = sa + (rand() < 0.5 ? -1 : 1) * (0.7 + rand() * 0.8);
    const l = 5 + rand() * 9;
    c.twig(sx, sy, sx + Math.cos(a) * l, sy + Math.sin(a) * l, 2.2, 1.6);
  }
  if (depth <= 0 || length < 12) return;
  const n = o.kids + Math.floor(rand() * 2);
  for (let k = 0; k < n; k++) {
    const t = 0.2 + (0.75 * (k + 0.3 + rand() * 0.5)) / n;
    const [kx, ky, ka] = along(points, t);
    const side = k % 2 ? 1 : -1;
    const w = Math.max(1.05, (width + (end - width) * t) * 0.62);
    twigTree(c, rand, kx, ky, ka + side * o.spread * (0.6 + rand() * 0.6), length * (1 - t) * o.shrink * (0.75 + rand() * 0.5), w, depth - 1, o);
  }
}

/**
 * Bare twigs of an oak, lime or beech: one shoot that carries on the branch it stands on, side twigs either way that
 * fork and fork again to a pixel across, each zigzagging a little from bud to bud.
 */
function* paintBareBroad(c: Canvas, rand: Rand): Steps {
  twigTree(c, rand, TILE / 2, 6, Math.PI / 2, TILE * 0.9, 5.2, 3, { spread: 0.72, kids: 6, zig: 0.22, shrink: 0.8, spurs: 0.15 });
  yield;
  // Two thinner ones beside it, from the same knot.
  for (const side of [-1, 1]) {
    twigTree(c, rand, TILE / 2 + side * 4, 10, Math.PI / 2 - side * (0.5 + rand() * 0.15), TILE * 0.6, 3.4, 2, { spread: 0.62, kids: 5, zig: 0.24, shrink: 0.75, spurs: 0.15 });
    yield;
  }
}

/** A birch's bare twigs: thin shoots out of the foot with long fine whips hanging from them, hardly forked, purple-brown (per corner). */
function* paintBareBirch(c: Canvas, rand: Rand): Steps {
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 - (k - 2) * 0.3 + (rand() - 0.5) * 0.15;
    twigTree(c, rand, TILE / 2 + (k - 2) * 10, 6, a, TILE * (0.72 + rand() * 0.2), 2.8, 2, { spread: 0.42, kids: 6, zig: 0.1, shrink: 0.9, droop: 0.06 });
    yield;
  }
}

/** A fruit tree's bare wood: thicker and crooked, with fruiting spurs all along and the odd straight shoot upwards. */
function* paintBareFruit(c: Canvas, rand: Rand): Steps {
  twigTree(c, rand, TILE / 2, 6, Math.PI / 2, TILE * 0.82, 6.5, 3, { spread: 0.8, kids: 6, zig: 0.5, shrink: 0.72, spurs: 0.9 });
  yield;
  for (const side of [-1, 1]) {
    twigTree(c, rand, TILE / 2 + side * 4, 10, Math.PI / 2 - side * 0.6, TILE * 0.55, 4, 2, { spread: 0.75, kids: 5, zig: 0.5, shrink: 0.75, spurs: 0.9 });
    yield;
  }
  // Water shoots: long, thin and straight up from the older wood.
  for (let i = 0; i < 4; i++) {
    const x = TILE * (0.3 + rand() * 0.4);
    const y = TILE * (0.2 + rand() * 0.3);
    c.twig(x, y, x + (rand() - 0.5) * 30, y + TILE * (0.2 + rand() * 0.15), 2.2, 1.2);
  }
  yield;
}

/** A Lombardy poplar's bare twigs: steep shoots close along the main one, all reaching up. */
function* paintBarePoplar(c: Canvas, rand: Rand): Steps {
  for (let k = 0; k < 3; k++) {
    twigTree(c, rand, TILE / 2 + (k - 1) * 20, 6, Math.PI / 2 - (k - 1) * 0.14, TILE * (0.88 - Math.abs(k - 1) * 0.14), 4, 3, { spread: 0.3, kids: 5, zig: 0.12, shrink: 0.85 });
    yield;
  }
}

/**
 * A sprig off a clipped hedge, filling its square: a few short shoots out of one foot, their leaves as big as life on a
 * card of about a hand (world/hedgeCards.ts). `curl`: how many of them are dead and rolled up, seen narrow, as a beech
 * hedge's are all winter.
 */
function* paintSprig(c: Canvas, rand: Rand, o: { shoots: number; leaves: number; length: number; wide: number; curl: number; outline: (u: number) => number }): Steps {
  const shoots: [number, number, number][][] = [];
  for (let k = 0; k < o.shoots; k++) {
    const s = o.shoots > 1 ? k / (o.shoots - 1) - 0.5 : 0;
    const t = path(TILE / 2 + s * 60, 6, Math.PI / 2 - s * 1.5 + (rand() - 0.5) * 0.25, TILE * (0.8 - Math.abs(s) * 0.35) * (0.85 + rand() * 0.15), (rand() - 0.5) * 0.1);
    drawPath(c, t, 7, 2.5);
    shoots.push(t);
  }
  yield;
  // From the foot outwards, the deep ones in the shade of those over them.
  for (let i = 0; i < o.leaves; i++) {
    const t = 0.08 + (0.92 * (i + rand() * 0.6)) / o.leaves;
    for (const s of shoots) {
      const [x, y, a] = along(s, t);
      const side = (i + shoots.indexOf(s)) % 2 ? 1 : -1;
      const len = o.length * (0.75 + rand() * 0.45);
      const wide = rand() < o.curl ? 0.2 + rand() * 0.2 : o.wide * (0.8 + rand() * 0.3);
      c.leaf(x, y, a + side * (0.45 + rand() * 0.7), len, len * wide, o.outline, 0.45 + 0.35 * t + rand() * 0.3, (rand() - 0.5) * 0.22);
    }
    yield;
  }
}
const beechSprig = (c: Canvas, rand: Rand) => paintSprig(c, rand, { shoots: 4, leaves: 11, length: 88, wide: 0.58, curl: 0.35, outline: ovate });
const privetSprig = (c: Canvas, rand: Rand) => paintSprig(c, rand, { shoots: 5, leaves: 15, length: 66, wide: 0.46, curl: 0.1, outline: ovate });
/** A hawthorn hedge's winter twigs: short, stiff and tangled, thick enough to be seen on a small card. */
function* bareSprig(c: Canvas, rand: Rand): Steps {
  for (let k = 0; k < 5; k++) {
    twigTree(c, rand, TILE / 2 + (k - 2) * 26, 6, Math.PI / 2 - (k - 2) * 0.28, TILE * (0.6 + rand() * 0.3), 9, 2, { spread: 0.9, kids: 5, zig: 0.5, shrink: 0.75, spurs: 0.7 });
    yield;
  }
}

/** Make the pixels of a spray: paint it, then lift its leaves to an average light of `mean`; `grey`: no tint of its own (the bare twigs take theirs per corner). */
function* paint(painter: (c: Canvas, rand: Rand) => Steps, seed: number, mean: number, grey = false): Generator<void, Canvas> {
  const c = new Canvas();
  const rand = random(seed);
  yield* painter(c, rand);
  yield;
  let sum = 0;
  let n = 0;
  for (let k = 0; k < TILE * TILE; k++) {
    if (c.a[k] > 0.5) {
      sum += c.g[k] / c.a[k];
      n++;
    }
  }
  const lift = n ? mean / (sum / n) : 1;
  yield;
  for (let k = 0; k < TILE * TILE; k++) {
    const a = c.a[k];
    // The colour under the leaf (unpremultiplied); round the outline the spray's own average, so the
    // smaller copies don't darken towards the edge.
    if (a > 0.001) {
      c.r[k] = Math.min(1, (c.r[k] / a) * lift);
      c.g[k] = Math.min(1, (c.g[k] / a) * lift);
      c.b[k] = Math.min(1, (c.b[k] / a) * lift);
      if (grey) c.r[k] = c.b[k] = c.g[k];
    } else {
      c.r[k] = c.g[k] = c.b[k] = mean;
    }
  }
  return c;
}

/**
 * A spray's coverage faded out towards the edges of its square, to nothing on its outer texels, in every copy.
 * Smaller copies average the leaves into a haze that reaches the square's edges, and their alpha is scaled up to
 * keep the spray's share past the cut (build): the haze along the edges then passed the cut too, and the card's
 * straight edges showed, a faint rectangle round each spray of a crown seen from a little way off (a birch's
 * hanging twigs against the sky most of all). The poplar's and the spruce's sprays also ran into their square's
 * edge on the full picture. And a sample at a card's edge reads into the next spray once a copy is small enough
 * for the two texels' inset (world/cardTrees.ts sprayRect) to be under one of its texels: an empty edge on both
 * sprays keeps that empty. The fade is EDGE_FADE of the square (at least two texels), so the scale that follows
 * makes up the coverage inside it.
 */
function fadeEdges(a: Float32Array, s: number): void {
  // The smallest copies (a spray a few texels across: a crown far off, its cards a pixel or two) keep their haze,
  // or nothing of the spray would be left in them.
  if (s < 8) return;
  const margin = Math.max(2, s * EDGE_FADE);
  for (let y = 0; y < s; y++) {
    const dy = Math.min(y, s - 1 - y);
    for (let x = 0; x < s; x++) {
      const d = Math.min(dy, x, s - 1 - x); // texels from the edge: 0 on the outer ring
      if (d >= margin) continue;
      const t = d / margin;
      a[y * s + x] *= t * t * (3 - 2 * t);
    }
  }
}
/** The share of a spray's square, from each edge, over which its coverage fades out (fadeEdges). */
const EDGE_FADE = 0.06;

/**
 * The atlas with its smaller copies, each spray on its own so they don't run into each other, and each
 * copy's coverage kept: its alpha scaled until as much of the spray passes the cut as in the full picture.
 * Not with `average` (the bare twigs): their copies keep the plain average coverage, for a material that cuts them
 * against a threshold of its own per texel (twigCardMaterial).
 */
function* build(sprays: Canvas[], cut: number, average = false): Generator<void, { image: Uint8Array; mipmaps: { data: Uint8Array; width: number; height: number }[] }> {
  let level = sprays.map((c) => ({ size: TILE, r: c.r, g: c.g, b: c.b, a: c.a }));
  for (const l of level) fadeEdges(l.a, l.size);
  const target = sprays.map((c) => {
    let n = 0;
    for (let k = 0; k < TILE * TILE; k++) if (c.a[k] >= cut) n++;
    return n / (TILE * TILE);
  });
  const mipmaps: { data: Uint8Array; width: number; height: number }[] = [];
  for (let size = SIZE; size >= 1; size >>= 1) {
    const data = new Uint8Array(size * size * 4);
    const half = Math.max(1, size >> 1);
    for (let k = 0; k < level.length; k++) {
      const l = level[k];
      const ox = (k % 2) * half;
      const oy = Math.floor(k / 2) * half;
      const s = l.size;
      if (s < TILE) fadeEdges(l.a, s);
      // The alpha's scale for this copy, so the share of it past the cut stays the spray's own.
      let scale = 1;
      if (s < TILE && !average) {
        let lo = 0.5;
        let hi = 4;
        for (let i = 0; i < 16; i++) {
          const mid = (lo + hi) / 2;
          let n = 0;
          for (let p = 0; p < s * s; p++) if (l.a[p] * mid >= cut) n++;
          if (n / (s * s) < target[k]) lo = mid;
          else hi = mid;
        }
        scale = (lo + hi) / 2;
      }
      for (let y = 0; y < s && y < half; y++) {
        for (let x = 0; x < s && x < half; x++) {
          const p = y * s + x;
          const o = ((oy + y) * size + ox + x) * 4;
          data[o] = Math.round(l.r[p] * 255);
          data[o + 1] = Math.round(l.g[p] * 255);
          data[o + 2] = Math.round(l.b[p] * 255);
          data[o + 3] = Math.round(clamp01(l.a[p] * scale) * 255);
        }
      }
      yield;
    }
    mipmaps.push({ data, width: size, height: size });
    // The next copy: each 2 x 2 block averaged, the colour weighted by coverage.
    const next: typeof level = [];
    for (const l of level) {
      const s = Math.max(1, l.size >> 1);
      const r = new Float32Array(s * s);
      const g = new Float32Array(s * s);
      const b = new Float32Array(s * s);
      const a = new Float32Array(s * s);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          let wr = 0;
          let wg = 0;
          let wb = 0;
          let wa = 0;
          let w = 0;
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const p = Math.min(l.size - 1, y * 2 + dy) * l.size + Math.min(l.size - 1, x * 2 + dx);
            const k = l.a[p] + 0.02;
            wr += l.r[p] * k;
            wg += l.g[p] * k;
            wb += l.b[p] * k;
            wa += l.a[p];
            w += k;
          }
          const q = y * s + x;
          r[q] = wr / w;
          g[q] = wg / w;
          b[q] = wb / w;
          a[q] = wa / 4;
        }
      }
      next.push({ size: s, r, g, b, a });
      if (s >= 64) yield;
    }
    level = next;
  }
  return { image: mipmaps[0].data, mipmaps };
}

/** Where an alpha-tested card is cut: the same in the picture's copies and in the material. */
export const CUT = 0.5;
let atlas: THREE.DataTexture | null = null;
let twigs: THREE.DataTexture | null = null;
let sprigs: THREE.DataTexture | null = null;

/** The leaf atlas's pixels, painted a step at a time (paintSoon). */
function* leafSteps(): Generator<void, THREE.DataTexture> {
  const sprays = [yield* paint(paintBroad, 4242, 0.78), yield* paint(paintBirch, 777, 0.82), yield* paint(paintPoplar, 9001, 0.8), yield* paint(paintSpruce, 31337, 0.74)];
  return yield* atlasTexture(sprays, false);
}

/**
 * The bare twigs' atlas, laid out as the leaves' (world/cardTrees.ts Twig): an oak's, lime's or beech's, a birch's, a
 * fruit tree's and a poplar's. Painted after the leaves, for the crowns the date leaves bare (twigCardMaterial).
 */
function* twigSteps(): Generator<void, THREE.DataTexture> {
  const sprays = [yield* paint(paintBareBroad, 515, 0.6, true), yield* paint(paintBareBirch, 616, 0.6, true), yield* paint(paintBareFruit, 717, 0.6, true), yield* paint(paintBarePoplar, 818, 0.6, true)];
  return yield* atlasTexture(sprays, true);
}

/** The clipped hedges' sprigs' atlas (world/cardTrees.ts Sprig, world/hedgeCards.ts). */
function* hedgeSteps(): Generator<void, THREE.DataTexture> {
  const sprays = [yield* paint(beechSprig, 1201, 0.78), yield* paint(beechSprig, 3407, 0.78), yield* paint(privetSprig, 5501, 0.78), yield* paint(bareSprig, 6607, 0.6, true)];
  return yield* atlasTexture(sprays, false);
}

/** Four painted sprays as one atlas with its copies, ready for the chip. */
function* atlasTexture(sprays: Canvas[], average: boolean): Generator<void, THREE.DataTexture> {
  const { image, mipmaps } = yield* build(sprays, CUT, average);
  const t = new THREE.DataTexture(image, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = mipmaps;
  t.generateMipmaps = false;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace; // a grey to multiply the crown's colour with
  t.needsUpdate = true;
  return t;
}

/** Run painting steps to the end at once. */
function drainNow<T>(steps: Generator<void, T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** The leaf atlas: painted already (paintSoon), or now at once (about a tenth of a second). */
export function leafAtlas(): THREE.DataTexture {
  atlas ??= drainNow(leafSteps());
  return atlas;
}

/** The bare twigs' atlas: painted already (paintSoon), or now at once. */
export function twigAtlas(): THREE.DataTexture {
  twigs ??= drainNow(twigSteps());
  return twigs;
}

/** The hedges' atlas: painted already (paintSoon), or now at once. */
export function hedgeAtlas(): THREE.DataTexture {
  sprigs ??= drainNow(hedgeSteps());
  return sprigs;
}

/** The atlas a card material takes: the bark's, the bare twigs', the hedges' or the leaves'. */
const mapFor = (m: THREE.Material) => (m.userData.bark ? barkAtlas() : m.userData.twig ? twigAtlas() : m.userData.sprig ? hedgeAtlas() : leafAtlas());

/** Value noise's corner values, repeating every `px` by `py` cells. */
function hash(i: number, j: number, px: number, py: number, seed: number): number {
  const ii = ((i % px) + px) % px;
  const jj = ((j % py) + py) % py;
  const v = Math.sin(ii * 127.1 + jj * 311.7 + seed * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Value noise that repeats every `period` cells (for bark that tiles). */
function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return (hash(i, j, px, py, seed) * (1 - sx) + hash(i + 1, j, px, py, seed) * sx) * (1 - sy) + (hash(i, j + 1, px, py, seed) * (1 - sx) + hash(i + 1, j + 1, px, py, seed) * sx) * sy;
}

const BARK_W = 256;
const BARK_H = 512;
let bark: THREE.DataTexture | null = null;

/** The pixels from x0 to x1 (whole numbers, any range up to a width), wrapped round into 0 to `w`. */
function* wrapped(x0: number, x1: number, w: number): Generator<number> {
  for (let x = x0; x <= x1 && x < x0 + w; x++) yield ((x % w) + w) % w;
}

/**
 * The bark atlas, 512 x 512: on the left furrowed bark (deep cracks running up the trunk between long plates,
 * in a brownish grey; the trunks' colours per corner make it oak, lime, poplar or spruce), on the right a birch's
 * (white, with dark marks across the trunk and black patches). Both repeat up and round the trunk. Colour, with
 * how high each point stands (the cracks deep) in the alpha, for the material's relief. Each mark and patch is laid
 * on over its own small box of pixels, round the trunk and up it as the bark repeats.
 */
function* barkSteps(): Generator<void, THREE.DataTexture> {
  const W = BARK_W * 2;
  const data = new Uint8Array(W * BARK_H * 4);
  const rand = random(2024);
  const marks: [number, number, number, number][] = [];
  for (let i = 0; i < 70; i++) marks.push([rand() * BARK_W, rand() * BARK_H, 10 + rand() * 40, 1 + rand() * 2]);
  const patches: [number, number, number][] = [];
  for (let i = 0; i < 7; i++) patches.push([rand() * BARK_W, rand() * BARK_H, 6 + rand() * 13]);
  // The birch's white and relief, before its marks and patches.
  const white = new Float64Array(BARK_W * BARK_H);
  const relief = new Float64Array(BARK_W * BARK_H).fill(0.8);
  for (let y = 0; y < BARK_H; y++) {
    for (let x = 0; x < BARK_W; x++) {
      // Furrowed: some two dozen narrow plates round the trunk between deep cracks that wander as they run up, now and then
      // joining or splitting, the plates broken across into blocks, stringy along their length; grey-green lichen
      // on some of them. (Every noise's cells divide the atlas, so it repeats without a seam.)
      const wander = noise(x / 32, y / 64, BARK_W / 32, BARK_H / 64, 1) * 2.6 + noise(x / 8, y / 16, BARK_W / 8, BARK_H / 16, 9) * 0.7;
      const ridge = Math.abs(Math.sin(((x / BARK_W) * 26 + wander) * Math.PI));
      const plate = Math.pow(ridge, 0.32);
      const grain = noise(x / 2, y / 8, BARK_W / 2, BARK_H / 8, 2);
      const blotch = noise(x / 32, y / 32, BARK_W / 32, BARK_H / 32, 3);
      const breaks = 1 - 0.55 * THREE.MathUtils.smoothstep(noise(x / 8, y / 4, BARK_W / 8, BARK_H / 4, 4), 0.66, 0.78);
      const height = clamp01(plate * breaks * (0.76 + 0.24 * grain));
      const lichen = THREE.MathUtils.smoothstep(noise(x / 16, y / 16, BARK_W / 16, BARK_H / 16, 8), 0.64, 0.8) * height;
      const lit = 0.34 + 0.34 * height + 0.12 * (blotch - 0.5) + 0.08 * (grain - 0.5);
      const o = (y * W + x) * 4;
      data[o] = Math.round(clamp01(lit * 1.02 * (1 + 0.04 * lichen)) * 255);
      data[o + 1] = Math.round(clamp01(lit * 0.95 * (1 + 0.16 * lichen)) * 255);
      data[o + 2] = Math.round(clamp01(lit * 0.86 * (1 + 0.1 * lichen)) * 255);
      data[o + 3] = Math.round(height * 255);
      // Birch: white with a faint sheen across.
      white[y * BARK_W + x] = 0.86 + 0.08 * noise(x / 30, y / 6, BARK_W / 30, BARK_H / 6, 5) - 0.05 * noise(x / 4, y / 2, BARK_W / 4, BARK_H / 2, 6);
    }
    if ((y & 15) === 15) yield;
  }
  // Dark lenticels across the trunk.
  for (const [mx, my, len, thick] of marks) {
    for (const y of wrapped(Math.floor(my - thick), Math.ceil(my + thick), BARK_H)) {
      let dy = Math.abs(y - my);
      dy = Math.min(dy, BARK_H - dy);
      if (dy >= thick) continue;
      for (const x of wrapped(Math.floor(mx - len / 2), Math.ceil(mx + len / 2), BARK_W)) {
        let dx = Math.abs(x - mx);
        dx = Math.min(dx, BARK_W - dx);
        if (dx >= len / 2) continue;
        const k = (1 - dy / thick) * (1 - Math.pow((2 * dx) / len, 4));
        const p = y * BARK_W + x;
        white[p] = white[p] * (1 - 0.8 * k);
        relief[p] = Math.min(relief[p], 0.8 - 0.6 * k);
      }
    }
  }
  yield;
  // The odd black patch, its edge ragged (the raggedness reaches 0.175 of its radius either way).
  for (const [px, py, r] of patches) {
    const rx = (1.175 * r) / 1.2;
    const ry = (1.175 * r) / 0.8;
    for (const y of wrapped(Math.floor(py - ry), Math.ceil(py + ry), BARK_H)) {
      let dy = Math.abs(y - py);
      dy = Math.min(dy, BARK_H - dy);
      for (const x of wrapped(Math.floor(px - rx), Math.ceil(px + rx), BARK_W)) {
        let dx = Math.abs(x - px);
        dx = Math.min(dx, BARK_W - dx);
        const ragged = 0.35 * (noise(x / 5, y / 5, BARK_W / 5, BARK_H / 5, 7) - 0.5);
        const d = Math.hypot(dx * 1.2, dy * 0.8) / r + ragged;
        if (d < 1) {
          const p = y * BARK_W + x;
          white[p] *= 0.12 + 0.88 * clamp01((d - 0.75) / 0.25);
          relief[p] = Math.min(relief[p], 0.3 + 0.5 * d);
        }
      }
    }
  }
  yield;
  for (let y = 0; y < BARK_H; y++) {
    for (let x = 0; x < BARK_W; x++) {
      const p = y * BARK_W + x;
      const o = (y * W + x + BARK_W) * 4;
      data[o] = Math.round(clamp01(white[p]) * 255);
      data[o + 1] = Math.round(clamp01(white[p] * 0.985) * 255);
      data[o + 2] = Math.round(clamp01(white[p] * 0.95) * 255);
      data[o + 3] = Math.round(relief[p] * 255);
    }
  }
  const t = new THREE.DataTexture(data, W, BARK_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** The bark atlas: painted already (paintSoon), or now at once. */
export function barkAtlas(): THREE.DataTexture {
  bark ??= drainNow(barkSteps());
  return bark;
}

/** Wait for a moment the page is idle (or a frame, where the browser can't say). */
const idle = (): Promise<IdleDeadline | null> =>
  new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback((d) => resolve(d), { timeout: 250 });
    else setTimeout(() => resolve(null), 16);
  });

/**
 * Paint a little at a time while the page is idle, a few milliseconds a slice, so play never stalls for it; or when
 * and for as long as `trees.pace` says (main.ts, src/startWarm.ts: flat out before play, a little a frame after).
 */
async function sliced<T>(steps: Generator<void, T>): Promise<T> {
  for (;;) {
    const pace = trees.pace;
    const d = pace ? null : await idle();
    const end = pace ? (await pace()) + performance.now() : performance.now() + Math.min(8, Math.max(3, d ? d.timeRemaining() : 4));
    while (performance.now() < end) {
      const r = steps.next();
      if (r.done) return r.value;
    }
  }
}

/**
 * Which trees are drawn: the leaf-card ones (Medium and up) or the plain ones (Low and phones: the smooth crowns,
 * the street models' cone conifers). Both kinds are built (not on a phone, which never shows the cards); their
 * materials are shown or hidden as a whole.
 *
 * Play begins with the plain trees whatever the preset: the atlases the cards need are painted after that, in idle
 * slices (paintSoon), only once a preset calls for the cards, and the cards come in once their pictures and
 * shaders are ready. Low and phones never paint them.
 */
const trees = {
  /** The preset asks for the cards */
  want: false,
  /** The cards are drawn */
  full: false,
  /** A phone: the cards are never built nor painted */
  never: false,
  /** Play has begun: the atlases may be painted (when wanted) */
  may: false,
  /** Painted, and their maps on the cards' materials */
  ready: false,
  painting: null as Promise<void> | null,
  /** Uploads the atlases and compiles the cards' shaders before they show (main.ts) */
  prepare: null as ((textures: THREE.Texture[]) => Promise<unknown>) | null,
  /** When the next slice of painting may run and for how long (ms); null: in idle moments */
  pace: null as (() => Promise<number>) | null,
  cards: new Set<THREE.MeshStandardMaterial>(),
  plain: new Set<THREE.Material>(),
  swaps: new Set<(full: boolean) => void>(),
  /** Told whenever the cards come or go (watchCards), not for the ground's bake */
  watch: new Set<(full: boolean) => void>(),
};

/** Draw the cards (`full`) or the plain trees. */
function show(full: boolean): void {
  trees.full = full;
  hedgeSprigs.value = full ? 1 : 0;
  for (const m of trees.cards) m.visible = full;
  for (const m of trees.plain) m.visible = !full;
  for (const f of trees.swaps) f(full);
  for (const f of trees.watch) f(full);
}

let paintWarned = false;

/**
 * The atlases painted in idle slices, then on the cards' materials, then the cards shown if still wanted. A paint
 * that fails leaves the plain trees, and the next ask for the cards (another preset) tries again.
 */
function paintSoon(): void {
  if (trees.painting || trees.ready || !trees.may || !trees.want) return;
  trees.painting = (async () => {
    try {
      atlas ??= await sliced(leafSteps());
      bark ??= await sliced(barkSteps());
      twigs ??= await sliced(twigSteps());
      sprigs ??= await sliced(hedgeSteps());
      for (const m of trees.cards) {
        m.map = mapFor(m);
        m.needsUpdate = true;
      }
      trees.ready = true;
      await trees.prepare?.([atlas, bark, twigs, sprigs]).catch(() => undefined);
    } catch (e) {
      if (!paintWarned) console.warn('Leaf cards: painting failed, the plain trees stay', e);
      paintWarned = true;
    } finally {
      trees.painting = null;
    }
    show(trees.ready && trees.want);
  })();
}

/** Ask for the leaf-card trees (`full`: Medium and up, not a phone) or the plain ones. The plain ones show until the cards are ready. */
export function switchTrees(full: boolean): void {
  trees.want = full && !trees.never;
  if (trees.want && !trees.ready) {
    paintSoon();
    show(false);
  } else if (!trees.painting) show(trees.want);
}

/**
 * From now on the atlases are painted when a preset asks for the cards (main.ts: before play begins). `prepare` uploads
 * them and compiles the cards' shaders (in the background where the browser can) before the cards show; `pace` says
 * when each slice of painting runs and for how long. Resolves once the painting asked for now is over (at once if none).
 */
export function treesMayPaint(prepare: (textures: THREE.Texture[]) => Promise<unknown>, pace?: () => Promise<number>): Promise<void> {
  trees.may = true;
  trees.prepare = prepare;
  trees.pace = pace ?? null;
  paintSoon();
  return trees.painting ?? Promise.resolve();
}

/** On a phone (main.ts): the cards never show, so they are never built (world/surroundings.ts, hedgeCards.ts, streetConifers.ts). */
export function neverCards(): void {
  trees.never = true;
  switchTrees(false);
}

/** Whether the cards can ever show here (not a phone): if not, nothing of them is built. */
export const cardsBuilt = () => !trees.never;

/** Whether the leaf-card trees are drawn. */
export const cardsShown = () => trees.full;

/**
 * For the shaders compiled ahead (main.ts precompile): the meshes of cards whose pictures aren't painted yet are left
 * out (their materials would compile without them, and again once painted). Gives back what puts them back.
 */
export function unpaintedOut(root: THREE.Object3D): () => void {
  if (trees.ready) return () => {};
  const out: [THREE.Mesh, THREE.Material][] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && trees.cards.has(mesh.material as THREE.MeshStandardMaterial)) out.push([mesh, mesh.material as THREE.Material]);
  });
  for (const [mesh] of out) (mesh as { material: THREE.Material | null }).material = null;
  return () => {
    for (const [mesh, m] of out) mesh.material = m;
  };
}

/**
 * Materials of leaf-card trees (`cards`) and of what stands in for them on Low and phones (`plain`), shown as the
 * setting is now; `swap` for what a material alone can't switch (called with whether the cards show).
 */
export function enlist(cards: THREE.MeshStandardMaterial[], plain: THREE.Material[], swap?: (full: boolean) => void): void {
  for (const m of cards) {
    trees.cards.add(m);
    swappedMaterials.add(m); // hidden, shots pass it (world/rayShown.ts)
    m.visible = trees.full;
    if (trees.ready && !m.map) {
      m.map = mapFor(m);
      m.needsUpdate = true;
    }
  }
  for (const m of plain) {
    trees.plain.add(m);
    swappedMaterials.add(m);
    m.visible = !trees.full;
  }
  if (swap) {
    trees.swaps.add(swap);
    swap(trees.full);
  }
}

/** Hear whether the cards are drawn, now and whenever that changes (world/undergrowth.ts: its brambles and shrubs follow). */
export function watchCards(f: (full: boolean) => void): void {
  trees.watch.add(f);
  f(trees.full);
}

/** For the ground's bake (world/groundShade.ts bakeStandIns): the plain trees throw its shadows, cut-out cards can't. */
export function plainForBake(on: boolean): void {
  if (!trees.full) return;
  for (const m of trees.plain) m.visible = on;
  for (const f of trees.swaps) f(!on);
}

/**
 * GLSL for a vertex shader with `uniform float leafBare` (world/wind.ts `bare`) and an instanced crown: `bHash`, the
 * number from the tree's place (its turning's too, world/wind.ts), and `crownBare`, how bare this crown is now (0 to
 * 0.985): by the end of November the trees that have turned most have lost the most leaves, after that all of them
 * go, to the odd leaf. `cap`: at most this much of the date's fall (leafCardMaterial `bareCap`).
 */
function crownBareGlsl(cap = 1): string {
  return `float bHash = fract(sin(dot(floor(instanceMatrix[3].xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453);
          float bBase = smoothstep(0.4, 1.0, bHash);
          float bAmount = min(leafBare, ${cap.toFixed(3)});
          float crownBare = bAmount <= 0.62 ? bBase * bAmount : mix(bBase * 0.62, 0.985, (bAmount - 0.62) / 0.38);`;
}

/** GLSL before project_vertex: a crown that has lost all but the odd leaf has its leaf cards folded to a point: what was left of them hung in the bare crown as dark specks, and they cost their cards' pixels. */
const LEAF_FOLD = 'if (vLeafBare > 0.97) transformed = vec3(0.0);\n#include <project_vertex>';

/** GLSL after the alpha test: the fallen leaves cut away, in clusters (soft noise over the sprays, a few leaves across). */
const LEAF_FALL = `#ifdef USE_MAP
        if (vLeafBare > 0.0) {
          vec2 bc = vMapUv * 40.0;
          vec2 bi = floor(bc);
          vec2 bf = fract(bc);
          bf = bf * bf * (3.0 - 2.0 * bf);
          vec4 bh = fract(sin(vec4(dot(bi, vec2(127.1, 311.7)), dot(bi + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(bi + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(bi + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
          if (mix(mix(bh.x, bh.y, bf.x), mix(bh.z, bh.w, bf.x), bf.y) < vLeafBare) discard;
        }
        #endif`;

/** GLSL after begin_vertex: how many of a crown's bare twigs show (`vTwig`), none in full leaf. */
const TWIG_VERTEX = `vTwig = 0.0;
        #ifdef USE_INSTANCING
        {
          // As the leaves' (leafCardMaterial): how bare this crown is now.
          ${crownBareGlsl()}
          vTwig = smoothstep(0.08, 0.6, crownBare);
        }
        #endif`;

/** GLSL before project_vertex: a crown in full leaf has its twig cards folded to a point. */
const TWIG_FOLD = 'if (vTwig <= 0.0) transformed = vec3(0.0);\n#include <project_vertex>';

/** GLSL after the alpha test: the twigs cut out of their atlas, and as many of them as the crown is bare. */
const TWIG_CUT = `#ifdef USE_MAP
        {
          // Up close the twigs are cut at CUT, sharp. Further off, where a texel of the atlas's copies holds many
          // twigs' worth, each texel is cut at a threshold of its own (hashed alpha testing): as many of them pass as
          // the twigs cover, so a crown far off is an even fine haze of them, not the blobs a fixed cut makes of fine
          // lines. The texels are the copy's own, so the speckle stays on the crown as it sways. A little more of them
          // the further off, as twigs behind twigs fill a crown's gaps seen from afar.
          vec2 tTex = vMapUv * ${SIZE.toFixed(1)};
          float tLod = max(0.0, 0.5 * log2(max(dot(dFdx(tTex), dFdx(tTex)), dot(dFdy(tTex), dFdy(tTex)))));
          float tLevel = floor(tLod);
          vec2 tCell = floor(tTex / exp2(tLevel));
          float tHash = fract(sin(dot(tCell + tLevel * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
          float tFar = smoothstep(0.8, 2.2, tLod);
          if (diffuseColor.a * (1.0 + 0.6 * smoothstep(2.0, 4.5, tLod)) < mix(${CUT.toFixed(2)}, 0.04 + 0.92 * tHash, tFar)) discard;
        }
        if (vTwig < 1.0) {
          vec2 tc = vMapUv * 9.0;
          vec2 ti = floor(tc);
          vec2 tf = fract(tc);
          tf = tf * tf * (3.0 - 2.0 * tf);
          vec4 th = fract(sin(vec4(dot(ti, vec2(127.1, 311.7)), dot(ti + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(ti + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(ti + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
          if (mix(mix(th.x, th.y, tf.x), mix(th.z, th.w, tf.x), tf.y) > vTwig) discard;
        }
        #endif`;

/** GLSL after the alpha test for the near and far crowns' bare twigs: how much of the pixel they cover, and the crown's own share cut. */
const TWIG_SOFT = `#ifdef USE_MAP
        {
          // Twigs a pixel across or less are laid over what is behind them as far as they cover it: a crown further off
          // is an even haze, finer towards its edge, and doesn't sparkle as you walk. Up close a twig's edge is sharp.
          vec2 tTex = vMapUv * ${SIZE.toFixed(1)};
          float tLod = 0.5 * log2(max(dot(dFdx(tTex), dFdx(tTex)), dot(dFdy(tTex), dFdy(tTex))));
          float tSharp = clamp(-tLod, 0.0, 2.0);
          diffuseColor.a = clamp((diffuseColor.a - 0.5) * exp2(tSharp) + 0.5, 0.0, 1.0);
          if (diffuseColor.a < 0.012) discard;
          // Laid over a bright sky a thin dark veil only dims it, and the sky's blue came through as violet: real twigs
          // scatter a warm light of their own between them.
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.7, 1.45, 1.1), smoothstep(-1.0, 1.5, tLod));
        }
        if (vTwig < 1.0) {
          vec2 tc = vMapUv * 9.0;
          vec2 ti = floor(tc);
          vec2 tf = fract(tc);
          tf = tf * tf * (3.0 - 2.0 * tf);
          vec4 th = fract(sin(vec4(dot(ti, vec2(127.1, 311.7)), dot(ti + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(ti + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(ti + 1.0, vec2(127.1, 311.7)))) * 43758.5453);
          if (mix(mix(th.x, th.y, tf.x), mix(th.z, th.w, tf.x), tf.y) > vTwig) discard;
        }
        #endif`;

/**
 * The sun's shadow of cards whose cut changes with the date (tiles.ts puts it on as the meshes' customDepthMaterial):
 * three.js's own depth material, which takes the map and the alpha test from the card's material each pass, with the
 * same leaf fall (`leaves`) or the same twigs (`twigs`) as the colour pass. So a bare crown throws the thin, lacy shadow
 * of its twigs and a crown in leaf its full one, as big games' foliage shadows use the colour pass's own alpha test.
 * No sway: the shadow map's texels are coarser than a crown's flutter. Nothing more is drawn into the map, and no
 * target is added.
 */
function cardDepth(kind: 'leaves' | 'twigs', bareCap = 1): THREE.MeshDepthMaterial {
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.leafBare = wind.bare;
    if (kind === 'leaves') {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLeafBare;\nuniform float leafBare;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLeafBare = 0.0;
        #ifdef USE_INSTANCING
        {
          ${crownBareGlsl(bareCap)}
          vLeafBare = crownBare;
        }
        #endif`,
      ).replace('#include <project_vertex>', LEAF_FOLD);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLeafBare;').replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${LEAF_FALL}`);
    } else {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vTwig;\nuniform float leafBare;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${TWIG_VERTEX}`)
        .replace('#include <project_vertex>', TWIG_FOLD);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTwig;').replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${TWIG_CUT}`);
    }
  };
  depth.customProgramCacheKey = () => `cardDepth|${kind}|${bareCap}`;
  return depth;
}

/**
 * The material of the leaf cards: the atlas's grey times the colour per corner, cut out, both sides drawn and
 * lit alike (each card's light follows the crown's shape round it, not the card's own face: a crown reads as one
 * soft mass of leaves, lit on the sun's side, with the sun shining through where you look against it), and the
 * crowns sway and turn as the old ones did (world/wind.ts). Its shadow is cut out the same way: three.js's own
 * shadow material takes the map and the cut from it, and for the crowns that turn and lose their leaves the leaf
 * fall too (userData.depth, cardDepth). The map (leafAtlas) is put on once it is painted, after play
 * has begun and only when a preset asks for the cards (paintSoon): on Low and phones it is never painted.
 * `sprig`: the clipped hedges' atlas instead (hedgeAtlas).
 */
export function leafCardMaterial(lean: number, flutter: number, turning: boolean, through: number, bareCap = 1, sprig = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ alphaTest: CUT, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 });
  if (sprig) material.userData.sprig = true;
  sway(material, lean, flutter, turning);
  if (turning) material.userData.depth = cardDepth('leaves', bareCap);
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = leafLight(shader.fragmentShader, through)
      .replace(
        '#include <normal_fragment_begin>',
        // The same normal on both sides of a card: the crown's, not the card's face turned to the eye.
        '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\nnonPerturbedNormal = normal;\n#endif',
      )
      // A card closer than 30 cm to the eye (walking into a low crown or along a hedge) is left out: it would fill half
      // the screen with one blurred spray.
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif (vViewPosition.z < 0.3) discard;');
    if (turning) {
      // The leaves falling, by the date (world/season.ts leafYear, through world/wind.ts `bare`): by the end of November
      // the trees that have turned most have lost the most leaves, up to over half of them, in clusters (soft noise over
      // the sprays, a few leaves across): the sky shows through their crowns. By the same number from the tree's place as
      // its turning (world/wind.ts), so the brownest crowns are the barest. After that all of them go, to the odd leaf
      // (the bare twigs' cards then keep the crown's outline: twigCardMaterial), up to `bareCap`: a crown with no branches drawn (the far ones) keeps some twigs' worth.
      shader.uniforms.leafBare = wind.bare;
      shader.uniforms.leafLate = wind.late;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLeafBare;\nuniform float leafBare;\nuniform float leafLate;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLeafBare = 0.0;
        #ifdef USE_INSTANCING
        {
          ${crownBareGlsl(bareCap)}
          vLeafBare = crownBare;
          #ifdef USE_COLOR
          // And three weeks later than world/wind.ts's end of October: more of the crowns turned, and further, to the
          // same yellow, rust or brown as there; only about one in six still green.
          float bKind = fract(bHash * 17.31);
          vec3 bCol = bKind < 0.4 ? vec3(0.2, 0.15, 0.025) : bKind < 0.75 ? vec3(0.21, 0.09, 0.02) : vec3(0.13, 0.08, 0.03);
          vColor.rgb = mix(vColor.rgb, bCol * dot(vColor.rgb, vec3(0.3, 0.59, 0.11)) / 0.16, smoothstep(0.12, 0.55, bHash) * 0.55 * leafLate);
          #endif
        }
        #endif`,
      ).replace('#include <project_vertex>', LEAF_FOLD);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLeafBare;').replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${LEAF_FALL}`);
    }
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|leafCards${through}|${bareCap}`;
  enlist([material], []);
  return material;
}

/**
 * The material of the bare twigs' cards (world/cardTrees.ts CardCrown `twigs`): the twig atlas cut out as the leaves
 * are, lit as the crown's mass as they are, swaying with them. They come as the leaves go, crown by crown, by the same
 * number from the tree's place and the same date (leafCardMaterial `turning`): the barer a crown, the more of its fine
 * twigs show, in patches a spray or so across, until in winter the whole crown is a haze of them. A crown in full leaf
 * has none: its twig cards are folded to a point before they are drawn, so in summer they cost the chip next to nothing.
 * Their shadow the same (userData.depth, cardDepth): a bare crown's is a lacy one of its twigs.
 */
export function twigCardMaterial(lean: number, flutter: number): THREE.MeshStandardMaterial {
  // Blended, not cut: they are all much of one colour, so the order they are drawn in hardly shows, and they leave no
  // depth (the ambient occlusion made a grey fog of a crown's twigs).
  const material = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, vertexColors: true, roughness: 0.95 });
  material.userData.twig = true;
  material.userData.depth = cardDepth('twigs');
  sway(material, lean, flutter, false);
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.leafBare = wind.bare;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vTwig;\nuniform float leafBare;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${TWIG_VERTEX}`)
      .replace('#include <project_vertex>', TWIG_FOLD);
    shader.fragmentShader = leafLight(shader.fragmentShader, 0)
      .replace('#include <common>', '#include <common>\nvarying float vTwig;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\nnonPerturbedNormal = normal;\n#endif')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\nif (vViewPosition.z < 0.3) discard;\n${TWIG_SOFT}`);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|twigCards`;
  enlist([material], []);
  return material;
}

/**
 * The bark of the trunks and branches on Medium and up: the bark atlas, its relief from the atlas's alpha, the
 * colour per corner (each kind of tree its own bark). Up the trunk the bark repeats every two trunk-widths
 * whatever the tree's height (the instance's own stretch, in the vertex shader), so a tall trunk's bark isn't drawn out;
 * each trunk starts it at a place of its own, and a second, slower read varies its tone so the repeat doesn't show.
 * Its map (barkAtlas) too is put on once painted (paintSoon). `lean`: the branches of the near crowns lean with the wind
 * as their leaves and twigs do (world/wind.ts sway), so the sprays stay on their wood; 0 for the trunks.
 */
export function barkMaterial(lean = 0): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  material.userData.bark = true;
  if (lean) sway(material, lean, 0);
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    if (lean) {
      // A branch thinner than a pixel is drawn a pixel wide (else it breaks up into dots), the thinnest left out: the
      // twigs' cards stand for those.
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float woodR;').replace('#include <project_vertex>', `#ifdef USE_INSTANCING
        if (woodR > 0.0) {
          float wWant = 0.0008 * distance(cameraPosition, (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz) / length(instanceMatrix[0].xyz);
          transformed += normalize(objectNormal) * (wWant > 3.2 * woodR ? -woodR : max(0.0, wWant - woodR));
        }
        #endif
        #include <project_vertex>`);
    }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBarkAt;').replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vBarkAt = vec3(0.0, 100.0, 0.0);
      #if defined(USE_INSTANCING) && defined(USE_MAP)
      // Metres up the trunk (a trunk is 1 high, stretched to its height), and a number of the tree's own.
      vBarkAt = vec3(fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453), uv.y * length(instanceMatrix[1].xyz), 0.0);
      vMapUv.y *= length(instanceMatrix[1].xyz) / max(0.05, length(instanceMatrix[0].xyz));
      vMapUv.y += vBarkAt.x * 7.0; // each trunk's bark starts at a place of its own
      #endif`,
    );
    // Relief from the alpha: the cracks darker where the light falls across them. The bark once more, a third the
    // rate up the trunk, for its tone: the repeat up a tall trunk no longer lines up. Green algae and moss low down
    // and on the trunk's north side, in its cracks (where it stays damp), less on a birch.
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBarkAt;').replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
      float barkHigh = texture2D(map, vMapUv).a;
      vec2 barkSlope = vec2(dFdx(barkHigh), dFdy(barkHigh));
      vec4 barkSlow = texture2D(map, vec2(vMapUv.x, vMapUv.y * 0.31 + 0.43));
      diffuseColor.rgb *= (0.75 + 0.25 * barkHigh) * (0.8 + 0.5 * dot(barkSlow.rgb, vec3(0.3, 0.55, 0.15)));
      {
        vec3 barkN = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
        float barkNorth = smoothstep(0.0, 0.8, dot(barkN.xz, vec2(-0.666, 0.746)));
        float barkLow = ${lean ? '0.0' : 'smoothstep(1.8, 0.2, vBarkAt.y)'};
        float barkGreen = max(barkNorth * 0.55, barkLow * 0.75) * (1.0 - barkHigh * 0.7) * smoothstep(0.2, 0.6, barkSlow.a + vBarkAt.x * 0.3);
        barkGreen *= vMapUv.x > 0.5 ? 0.3 : 1.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.075, 0.025) * (0.7 + 0.6 * barkHigh), barkGreen * 0.7);
      }
      #endif`,
    ).replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      #ifdef USE_MAP
      {
        vec3 barkX = normalize(dFdx(-vViewPosition));
        vec3 barkY = normalize(dFdy(-vViewPosition));
        vec3 barkR1 = cross(barkY, normal);
        vec3 barkR2 = cross(normal, barkX);
        float barkDet = dot(barkX, barkR1);
        vec3 barkGrad = sign(barkDet) * (barkSlope.x * barkR1 + barkSlope.y * barkR2) * 1.7;
        normal = normalize(abs(barkDet) * normal - barkGrad);
      }
      #endif`,
    );
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|cardBark${lean ? 'Branch' : ''}`;
  enlist([material], []);
  return material;
}
