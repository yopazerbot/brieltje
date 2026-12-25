/**
 * A Nordmann fir's shoots, painted in code, and the outline of the big Christmas tree: what world/firTree.ts (every
 * preset) and world/firGrow.ts (Medium and up, beside the game) both need. No three.js in here.
 *
 * A fir's branch is a flat spray: a twig with side twigs left and right at about fifty degrees, longest at its foot, and
 * on every twig needles of some two centimetres in two combed rows, a shorter row lying over it. Between the twigs you
 * see through: that, and the needles sticking out along every edge, is what tells it from a leaf. This year's growth, the
 * last few centimetres of each twig, is lighter; a brown bud sits at its end.
 */

/** A small random number generator with a seed, so the tree is the same for everyone. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
}

/** The tree's size: to the top of the leading shoot (the topper above it), and the crown's lowest branches. */
export const FIR_H = 8.2;
export const CROWN_FROM = 0.78;

/** The crown's outline: its radius at a height above the ground (to the branch tips). */
export function firRadius(y: number): number {
  const f = (y - CROWN_FROM) / (FIR_H - CROWN_FROM);
  return f < 0 || f > 1 ? 0 : 2.3 * Math.pow(1 - f, 0.92) + 0.06;
}

/** One branch: from the trunk at height `y`, outwards at angle `a`, `reach` m long, `rise` m higher at its tip. */
export interface Limb {
  y: number;
  a: number;
  reach: number;
  rise: number;
  small: boolean;
}
/** Where a limb is at `s` of its length (0 at the trunk, 1 at its tip): out from the trunk, and up. */
export const limbAt = (l: Limb, s: number): [out: number, up: number] => [l.reach * s, l.y + l.rise * s - l.reach * 0.1 * (1 - l.y / FIR_H) * Math.sin(Math.PI * s)];

/**
 * A string of `n` lights wound round the crown, top to bottom in `turns` turns, as you hang one: laid over the outer
 * needles of the branches it comes by, and pulled from one to the next with a little slack. Its lights (x, y, z each, in
 * the tree's own frame) lie as far from one another all the way.
 */
export function windString(limbs: readonly Limb[], n: number, turns: number): Float32Array {
  const [top, low] = [FIR_H - 0.45, CROWN_FROM + 0.1], full = Math.PI * 2;
  // Where it lies on a branch: how far along the string, and the place.
  const rests: { u: number; at: [number, number, number]; off: number }[] = [];
  for (const l of limbs) {
    const [out, up] = limbAt(l, 0.88), turn = l.a / full - Math.floor(l.a / full);
    if (up > top || up < low - 0.1) continue;
    const u = (Math.round(((top - up) / (top - low)) * turns - turn) + turn) / turns, off = Math.abs(top - u * (top - low) - up) + 1.2 * Math.max(0, firRadius(up) * 0.86 - out);
    if (u >= 0 && u <= 1 && off < 0.34) rests.push({ u, at: [Math.cos(l.a) * out, up + 0.025, Math.sin(l.a) * out], off });
  }
  rests.sort((p, q) => p.u - q.u);
  // Of branches close together the one that lies best: the string doesn't jump up and down between them.
  for (let i = 1; i < rests.length; ) {
    const [p, q] = [rests[i - 1], rests[i]];
    if (Math.hypot(p.at[0] - q.at[0], p.at[2] - q.at[2]) < 0.3) rests.splice(p.off < q.off ? i : i - 1, 1);
    else i++;
  }
  // From rest to rest in short straight bits, sagging between.
  const line: [number, number, number][] = [];
  for (let i = 0; i + 1 < rests.length; i++) {
    const [p, q] = [rests[i].at, rests[i + 1].at], span = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    for (let k = 0; k < 8; k++) line.push([0, 1, 2].map((j) => p[j] + ((q[j] - p[j]) * k) / 8 - (j === 1 ? 0.07 * span * Math.sin((Math.PI * k) / 8) : 0)) as [number, number, number]);
  }
  if (rests.length) line.push(rests[rests.length - 1].at);
  let long = 0;
  for (let i = 1; i < line.length; i++) long += Math.hypot(...line[i].map((v, j) => v - line[i - 1][j]));
  const out = new Float32Array(n * 3), step = long / Math.max(1, n - 1);
  let at = 0, gone = 0;
  for (let i = 0; i < n && line.length > 1; i++) {
    for (;;) {
      const [p, q] = [line[at], line[at + 1]], bit = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      if (gone + bit >= i * step - 1e-6 || at + 2 >= line.length) {
        const f = Math.min(1, (i * step - gone) / (bit || 1));
        out.set(p.map((v, j) => v + (q[j] - v) * f), i * 3);
        break;
      }
      gone += bit;
      at++;
    }
  }
  return out;
}

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Line = [number, number][];

/** `gap`: m between two side twigs of a side; `needle`: how long a needle is (m); `fan`: how long the side twigs are, of what a full spray has. */
export interface Spray {
  gap: number;
  needle: number;
  fan: number;
}

/**
 * One spray seen from above, its foot in the middle of the top edge of the piece of paper at (x0, y0), `w` by `h` pixels;
 * `scale`: pixels a metre.
 */
export function paintSpray(c: Pen, x0: number, y0: number, w: number, h: number, scale: number, rand: () => number, { gap, needle, fan }: Spray): void {
  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  c.translate(x0, y0);
  c.lineCap = 'round';
  const bend = (x: number, y: number, a: number, len: number, curl: number, steps: number): Line => {
    const pts: Line = [[x, y]];
    for (let i = 0; i < steps; i++) {
      a += curl;
      x += Math.sin(a) * (len / steps);
      y += Math.cos(a) * (len / steps);
      pts.push([x, y]);
    }
    return pts;
  };
  const at = (pts: Line, t: number): [number, number, number] => {
    const f = Math.min(pts.length - 1.001, t * (pts.length - 1)), i = Math.floor(f), k = f - i;
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    return [ax + (bx - ax) * k, ay + (by - ay) * k, Math.atan2(bx - ax, by - ay)];
  };
  const twigs: { pts: Line; len: number; size: number }[] = [];
  const tall = h - needle * scale * 0.55, long = tall / scale;
  const twig = (pts: Line, len: number, size: number) => twigs.push({ pts, len, size });
  const main = bend(w / 2, 1, (rand() - 0.5) * 0.05, tall, (rand() - 0.5) * 0.006, 16);
  const nodes = Math.max(1, Math.round((long * 0.8) / gap));
  for (let i = 0; i < nodes; i++) for (const side of [-1, 1]) {
    const t = 0.05 + ((i + (side > 0 ? 0.22 : 0) + (rand() - 0.5) * 0.24) / nodes) * 0.8;
    if (t < 0.01) continue;
    const [x, y, a] = at(main, t);
    const len = Math.min((w / 2 - needle * scale * 0.5) / 0.8, long * scale * (0.56 * Math.pow(1 - t, 0.8) + 0.045) * fan * (0.86 + rand() * 0.26));
    const s = bend(x, y, a + side * (0.9 + rand() * 0.16), len, -side * 0.028, 8);
    // A twiglet on the longest ones, outwards.
    if (len > 0.1 * scale) {
      const [sx, sy, sa] = at(s, 0.5 + (rand() - 0.5) * 0.2), l = (0.034 + rand() * 0.016) * scale;
      twig(bend(sx, sy, sa + side * (0.62 + rand() * 0.15), l, -side * 0.05, 4), l, 0.7);
    }
    twig(s, len, 0.92);
  }
  twig(main, tall, 1);
  const mm = scale / 1000;
  const line = (x: number, y: number, a: number, len: number) => {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.sin(a) * len, y + Math.cos(a) * len);
    c.stroke();
  };
  // Along a twig: two rows of needles, short dark ones first, then the ones that catch the light: every one of them to be
  // told apart along the edge, longest in the twig's middle, a few missing.
  for (const pass of [0, 1]) for (const { pts, len, size } of twigs) {
    c.strokeStyle = pass ? 'rgb(74, 62, 38)' : 'rgb(38, 33, 22)';
    c.lineWidth = Math.max(1.2, 2.4 * mm * size);
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
    const steps = Math.max(5, Math.round(len / ((pass ? 1.75 : 1.5) * mm)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, [x, y, a] = at(pts, t);
      const fresh = Math.max(0, Math.min(1, (t - (1 - Math.min(0.45, (0.05 * scale) / len))) / 0.2));
      const grow = (pass ? 1 : 0.66) * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.04 + t * 0.96)) ** 0.7) * (t > 0.95 ? 0.85 : 1);
      for (const side of [-1, 1]) {
        if (pass && rand() < 0.05) continue;
        const lean = side * (1.14 - 0.46 * t + (rand() - 0.5) * 0.3), l = needle * scale * size * grow * (0.8 + rand() * 0.34);
        const light = pass ? 0.25 + rand() * 0.45 : 0.02 + rand() * 0.1;
        const [r, g, b] = [(27 + 25 * light) * (1 + fresh * 0.42), (47 + 35 * light) * (1 + fresh * 0.34), (32 + 18 * light) * (1 + fresh * 0.06)].map((v) => Math.round(v * (pass ? 1 : 0.6)));
        c.strokeStyle = `rgb(${r}, ${g}, ${b})`;
        c.lineWidth = Math.max(1.4, 1.65 * mm);
        line(x, y, a + lean, l);
        if (!pass) continue;
        // The gloss down one edge of the flat needle.
        c.strokeStyle = `rgba(${Math.min(255, r + 48)}, ${Math.min(255, g + 54)}, ${Math.min(255, b + 44)}, 0.5)`;
        c.lineWidth = Math.max(0.6, 0.5 * mm);
        const q = a + lean;
        line(x + Math.cos(q) * 0.5 * mm, y - Math.sin(q) * 0.5 * mm, q, l * 0.94);
      }
      // The row that lies over the twig, pointing forward.
      if (pass && i % 2 === 0) for (const side of [-1, 1]) {
        const light = 0.5 + rand() * 0.45;
        c.strokeStyle = `rgb(${Math.round((27 + 25 * light) * (1 + fresh * 0.38))}, ${Math.round((47 + 35 * light) * (1 + fresh * 0.3))}, ${Math.round(32 + 18 * light)})`;
        c.lineWidth = Math.max(1.3, 1.55 * mm);
        line(x, y, a + side * (0.18 + rand() * 0.42), needle * scale * size * (0.42 + 0.2 * rand()));
      }
    }
    if (pass && len > 0.05 * scale) {
      const [x, y, a] = at(pts, 1);
      c.strokeStyle = 'rgb(112, 74, 44)';
      c.lineWidth = Math.max(1.6, 3 * mm);
      line(x, y, a, 3.5 * mm);
    }
  }
  c.restore();
}

/** A picture with its smaller copies, largest first. */
export type Levels = { data: Uint8Array; width: number; height: number }[];

/**
 * The picture's smaller copies, down to one pixel. Colour averaged over what is covered; coverage scaled so that the
 * same share of each copy is solid as of the full picture (left to the chip, the shoot thins out with distance).
 * Uncovered pixels take the shoot's average colour, so nothing dark bleeds in at the outline. `cut`: where the picture
 * is cut out.
 */
export function mipmaps(img: { data: Uint8ClampedArray | Uint8Array; width: number }, cut: number): Levels {
  const size = img.width;
  const n = size * size;
  const src = img.data;
  let r = 0;
  let g = 0;
  let b = 0;
  let w = 0;
  let solid = 0;
  for (let k = 0; k < n; k++) {
    const a = src[k * 4 + 3] / 255;
    r += src[k * 4] * a;
    g += src[k * 4 + 1] * a;
    b += src[k * 4 + 2] * a;
    w += a;
    if (a > cut) solid++;
  }
  const mean = [r / w, g / w, b / w];
  const share = solid / n;
  let level = { size, rgb: new Float32Array(n * 3), a: new Float32Array(n) };
  for (let k = 0; k < n; k++) {
    const a = src[k * 4 + 3] / 255;
    level.a[k] = a;
    for (let i = 0; i < 3; i++) level.rgb[k * 3 + i] = a > 0.02 ? src[k * 4 + i] : mean[i];
  }
  const out: Levels = [];
  const pack = (l: typeof level, scale: number) => {
    const data = new Uint8Array(l.size * l.size * 4);
    for (let k = 0; k < l.size * l.size; k++) {
      data[k * 4] = l.rgb[k * 3];
      data[k * 4 + 1] = l.rgb[k * 3 + 1];
      data[k * 4 + 2] = l.rgb[k * 3 + 2];
      data[k * 4 + 3] = Math.min(255, Math.round(l.a[k] * scale * 255));
    }
    return { data, width: l.size, height: l.size };
  };
  out.push(pack(level, 1));
  while (level.size > 1) {
    const s = level.size / 2;
    const next = { size: s, rgb: new Float32Array(s * s * 3), a: new Float32Array(s * s) };
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        let wa = 0;
        const c = [0, 0, 0];
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = (y * 2 + dy) * level.size + (x * 2 + dx);
          const a = level.a[k] + 0.001;
          wa += level.a[k];
          for (let i = 0; i < 3; i++) c[i] += level.rgb[k * 3 + i] * a;
        }
        const q = y * s + x;
        const sum = wa + 0.004;
        for (let i = 0; i < 3; i++) next.rgb[q * 3 + i] = c[i] / sum;
        next.a[q] = wa / 4;
      }
    }
    level = next;
    // The scale that keeps the solid share: halve the range a dozen times.
    let lo = 1;
    let hi = 12;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      let count = 0;
      for (let k = 0; k < s * s; k++) if (level.a[k] * mid > cut) count++;
      if (count / (s * s) < share) lo = mid;
      else hi = mid;
    }
    out.push(pack(level, (lo + hi) / 2));
  }
  return out;
}
