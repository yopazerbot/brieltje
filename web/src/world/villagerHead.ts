/**
 * The heads of the villagers' light figures (villagers.glb) put right as the model comes in (26 Dec 2026): everybody on Low,
 * those a little further off on every setting. Nothing more to fetch, and no more triangles than the model has.
 *
 *  - Under a hat all hair went 24 mm in along its normals. That kept it inside the wool and took the rest with it: whoever
 *    has short hair was bald below the hat, long hair fell apart into rags. Now each point of the hair knows where it goes
 *    under this hat (`under`), and only what the hat covers moves.
 *  - Long hair was some sixty loose strips, thinned until light fell through them. It is one head of hair now, in locks,
 *    parted in the middle, with an inside.
 *  - The hat's band stood out like the brim of a dish; it hugs the head. A cap comes down to its peak.
 *  - The scarf is a thick turn of wool from the chin to the collar, and its end hangs over the jumper, not in it.
 */
const HAT = 3, SCARF = 4, SPECS = 5, HAIR = [6, 7];
/** Under a hat hair keeps within this part of its width and this far under its top (m); at its edge it comes out over so many metres. */
const IN = 0.86, TOP = 0.02, OUT = 0.03;
/** What the back of a head may fill of its hat. */
const SKULL = 0.93;
/** How far the band stands out at its edges and in its middle (parts of the hat's width). */
const BAND = [1.045, 1.08];
/** A second part of a hat or a scarf (a band, a peak, the hanging end) is a shade darker than this in the model. */
const PART = 0.95;
/** What `under` is counted in (m): bytes for the graphics chip. */
export const UNDER = 0.12;

export interface Figure {
  position: Float32Array;
  normal: Float32Array;
  /** Its slot and group (slot + 16 × group + a half) and its shade (tools/villagers.py) */
  uv: Float32Array;
  index: ArrayLike<number>;
}
export interface Dressed extends Figure {
  index: Uint16Array;
  /** Where each point goes with a hat on, in UNDER metres (−127 to 127) */
  under: Int8Array;
  /** The model's point each one takes its bones from */
  from: Uint16Array;
}

/** A hat as the hair has to know it: its edge, its widest height and its top (y), the middle of the head (z), half its width and depth. */
interface Hat {
  edge: number;
  wide: number;
  top: number;
  mid: number;
  half: number;
  deep: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function dressHead(f: Figure): Dressed | null {
  const p = Float32Array.from(f.position), uv = f.uv, n = uv.length / 2;
  const of: number[][] = Array.from({ length: 9 }, () => []);
  for (let i = 0; i < n; i++) of[Math.floor(uv[i * 2] / 16)]?.push(i);
  if (!of[HAT].length) return null;
  let hat = measure(p, uv, of[HAT]);
  const low = (g: number) => Math.min(...of[g].map((i) => p[i * 3 + 1]));
  const eye = of[SPECS].length ? (low(SPECS) + Math.max(...of[SPECS].map((i) => p[i * 3 + 1]))) / 2 : hat.edge;
  const skin = of[0].filter((i) => p[i * 3 + 1] > eye - 0.35);
  // The back of a child's head stuck out of its hat.
  const back = Math.max(...skin.filter((i) => p[i * 3 + 1] > hat.edge - 0.05).map((i) => (hat.mid - p[i * 3 + 2]) / hat.deep)) / SKULL;
  if (back > 1) {
    for (const i of of[HAT]) p[i * 3 + 2] = hat.mid - (hat.mid - p[i * 3 + 2]) * (p[i * 3 + 2] < hat.mid ? back : 1);
    hat = measure(p, uv, of[HAT]);
  }
  shapeHat(p, uv, of[HAT], hat);
  shapeScarf(p, uv, of[SCARF], skin);
  // A few millimetres out from the skull, which came through where the hair was thinned.
  const fine = n > 2500, long = HAIR.find((g) => of[g].length && low(g) < eye - 0.09), core = [0, eye + 0.02, hat.mid];
  for (const g of HAIR) if (g !== long) for (const i of of[g]) {
    const v = core.map((c, k) => p[i * 3 + k] - c), l = Math.hypot(...v) || 1;
    v.forEach((d, k) => (p[i * 3 + k] += (d / l) * (fine ? 0.0035 : 0.007)));
  }

  // The skull and the ears: the points, and between them, where they lie far apart.
  const skull: number[] = [], chin = eye - 0.12;
  for (const i of skin) if (p[i * 3 + 1] > chin) skull.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  for (let o = 0; o < f.index.length; o += 3) {
    const a = f.index[o], b = f.index[o + 1], c = f.index[o + 2];
    if (p[a * 3 + 1] < chin || p[b * 3 + 1] < chin || p[c * 3 + 1] < chin || uv[a * 2] > 16) continue;
    for (let e = 0; e < 3; e++) {
      const i = f.index[o + e], k = f.index[o + ((e + 1) % 3)];
      const x = p[i * 3] - p[k * 3], y = p[i * 3 + 1] - p[k * 3 + 1], z = p[i * 3 + 2] - p[k * 3 + 2];
      if (x * x + y * y + z * z > 4e-4) skull.push((p[i * 3] + p[k * 3]) / 2, (p[i * 3 + 1] + p[k * 3 + 1]) / 2, (p[i * 3 + 2] + p[k * 3 + 2]) / 2);
    }
  }

  // Its own points and triangles, all but the loose strips.
  const keep: number[] = [], at = new Int32Array(n).fill(-1), tris: number[] = [];
  for (let o = 0; o < f.index.length; o += 3) {
    if (Math.floor(uv[f.index[o] * 2] / 16) === long) continue;
    for (let c = 0; c < 3; c++) {
      const i = f.index[o + c];
      if (at[i] < 0) at[i] = keep.push(i) - 1;
      tris.push(at[i]);
    }
  }
  const head = long === undefined ? null : longHair(hat, eye, low(long), fine, skull);
  const all = keep.length + (head?.shade.length ?? 0);
  const out: Dressed = { position: new Float32Array(all * 3), normal: new Float32Array(all * 3), uv: new Float32Array(all * 2), index: Uint16Array.from(tris.concat(head ? head.tris.map((i) => i + keep.length) : [])), under: new Int8Array(all * 4), from: new Uint16Array(all) };
  keep.forEach((i, k) => {
    for (let c = 0; c < 3; c++) out.position[k * 3 + c] = p[i * 3 + c], out.normal[k * 3 + c] = f.normal[i * 3 + c];
    out.uv[k * 2] = uv[i * 2], out.uv[k * 2 + 1] = uv[i * 2 + 1];
    out.from[k] = i;
  });
  if (head && long !== undefined) {
    const slot = uv[of[long][0] * 2];
    head.shade.forEach((s, j) => {
      const k = keep.length + j;
      for (let c = 0; c < 3; c++) out.position[k * 3 + c] = head.at[j * 3 + c], out.normal[k * 3 + c] = head.normal[j * 3 + c];
      out.uv[k * 2] = slot, out.uv[k * 2 + 1] = s;
      out.from[k] = of[long][0];
    });
  }
  pressHair(out, hat, skull);
  return out;
}

function measure(p: Float32Array, uv: Float32Array, points: number[]): Hat {
  const ys = points.map((i) => p[i * 3 + 1]), low = Math.min(...ys), top = Math.max(...ys);
  // The hat itself, without its band or its peak, over the middle of its height.
  const crown = points.filter((i) => uv[i * 2 + 1] > PART && p[i * 3 + 1] > (low + top) / 2), zs = crown.map((i) => p[i * 3 + 2]);
  const mid = (Math.min(...zs) + Math.max(...zs)) / 2, deep = (Math.max(...zs) - Math.min(...zs)) / 2;
  const half = Math.max(...crown.map((i) => Math.abs(p[i * 3])));
  // Its edge is where its outside ends; the part tucked in under it is inside the head.
  const edge = Math.min(...points.filter((i) => Math.hypot(p[i * 3] / half, (p[i * 3 + 2] - mid) / deep) > 0.92).map((i) => p[i * 3 + 1]));
  return { edge, wide: (low + top) / 2, top, mid, half, deep };
}

function shapeHat(p: Float32Array, uv: Float32Array, points: number[], h: Hat): void {
  const ahead = (i: number) => (p[i * 3 + 2] - h.mid) / h.deep, part = points.filter((i) => uv[i * 2 + 1] < PART);
  // A band goes all the way round; a cap's peak is ahead only, and goes in under the cap and a little down.
  if (part.length && part.every((i) => ahead(i) > 0.5)) {
    for (const i of part) {
      p[i * 3 + 1] -= 0.004 + 0.02 * (ahead(i) - 0.9);
      p[i * 3 + 2] -= 0.016;
    }
    return;
  }
  const high = part.length ? Math.max(...part.map((i) => p[i * 3 + 1])) : -1e9;
  for (const i of points) if (uv[i * 2 + 1] > PART && p[i * 3 + 1] < high) {
    p[i * 3] *= 0.94; // the wool goes in under its band
    p[i * 3 + 2] = h.mid + (p[i * 3 + 2] - h.mid) * 0.94;
  }
  for (const i of part) {
    const far = Math.hypot(p[i * 3] / h.half, ahead(i)), to = mix(BAND[0], BAND[1], clamp((far - 1) / 0.16)) / far;
    if (far < 0.93) continue; // its inner side, in the wool
    p[i * 3] *= to;
    p[i * 3 + 2] = h.mid + (p[i * 3 + 2] - h.mid) * to;
  }
}

function shapeScarf(p: Float32Array, uv: Float32Array, points: number[], skin: number[]): void {
  if (!points.length) return;
  const top = Math.max(...points.map((i) => p[i * 3 + 1])), s = Math.max(...points.map((i) => Math.abs(p[i * 3]))) / 0.0886;
  // The ring: a tube of 25 mm round a circle.
  const mid = top - 0.0218 * s, ring = points.filter((i) => uv[i * 2 + 1] > PART), end = points.filter((i) => uv[i * 2 + 1] < PART), zs = ring.map((i) => p[i * 3 + 2]);
  const z = (Math.min(...zs) + Math.max(...zs)) / 2, deep = (Math.max(...zs) - Math.min(...zs)) / 2 - 0.028 * s, half = 0.0634 * s;
  const collar = skin.filter((k) => Math.abs(p[k * 3 + 1] - mid) < 0.07 * s && Math.abs(p[k * 3]) < 0.12 * s);
  for (const i of ring) {
    const x = p[i * 3] / half, d = (p[i * 3 + 2] - z) / deep, r = Math.hypot(x, d) || 1, tube = (r - 1) * 1.35 + 0.15;
    p[i * 3] = (x / r) * half * (1 + tube);
    p[i * 3 + 2] = z + (d / r) * deep * (1 + tube);
    p[i * 3 + 1] = mid - 0.009 * s + (p[i * 3 + 1] - mid) * 1.65;
    // In front and behind it lies over a collar.
    let far = Math.hypot(p[i * 3], p[i * 3 + 2] - z);
    const [cx, cz] = [p[i * 3] / far, (p[i * 3 + 2] - z) / far], was = far;
    if (tube > 0.1 && Math.abs(cz) > 0.4) for (const k of collar) {
      const [x, dz] = [p[k * 3], p[k * 3 + 2] - z], along = x * cx + dz * cz;
      if (Math.abs(p[k * 3 + 1] - p[i * 3 + 1]) < 0.02 * s && Math.abs(x * cz - dz * cx) < 0.025 * s) far = Math.max(far, Math.min(along + 0.006, was + 0.02 * s));
    }
    p[i * 3] = cx * far;
    p[i * 3 + 2] = z + cz * far;
  }
  // Its end leans forward from the ring until none of it is in the chest any more.
  if (!end.length) return;
  const ys = end.map((i) => p[i * 3 + 1]), [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const [z0, z1] = [y0, y1].map((y) => Math.min(...end.filter((i) => Math.abs(p[i * 3 + 1] - y) < 0.03 * s).map((i) => p[i * 3 + 2])));
  const neck = 0.012 * s;
  let out = neck;
  for (const i of skin) {
    const t = (p[i * 3 + 1] - y0) / (y1 - y0);
    if (t > -0.1 && t < 0.6 && Math.abs(p[i * 3] - 0.04 * s) < 0.035 * s) out = Math.max(out, (p[i * 3 + 2] + 0.002 - mix(z0, z1, t) - t * neck) / (1 - t));
  }
  for (const i of end) p[i * 3 + 2] += mix(Math.min(out, 0.034 * s), neck, (p[i * 3 + 1] - y0) / (y1 - y0));
}

/** Where every point of the hair goes when the hat is on. */
function pressHair(o: Dressed, h: Hat, skull: number[]): void {
  const round: number[] = [];
  for (let i = 0; i < skull.length; i += 3) if (Math.abs(skull[i + 1] - h.edge) < 0.07) round.push(skull[i], skull[i + 1], skull[i + 2] - h.mid);
  const hair = Array.from(o.from.keys()).filter((i) => HAIR.includes(Math.floor(o.uv[i * 2] / 16)));
  const highest = Math.max(...hair.map((i) => o.position[i * 3 + 1])), press = Math.min(1, (h.top - TOP - h.edge) / Math.max(1e-6, highest - h.edge));
  for (const i of hair) {
    const [x, y, z] = [0, 1, 2].map((c) => o.position[i * 3 + c]);
    const to = y > h.edge ? h.edge + (y - h.edge) * press : y;
    // Straight up to the hat's middle, a dome over it; at the edge it comes out, and what hangs there further out stays close to it.
    const dome = to < h.wide ? 1 : Math.sqrt(Math.max(0.01, 1 - ((to - h.wide) / (h.top - h.wide)) ** 2));
    const room = to > h.edge ? mix(1, IN, clamp((to - h.edge) / OUT)) * dome : 1 + (h.edge - to) * 4;
    const wide = Math.hypot(x / h.half, (z - h.mid) / h.deep), far = Math.hypot(x, z - h.mid);
    let k = Math.min(1, room / Math.max(1e-6, wide));
    // Not into the skull where one still sees it.
    if (k < 1 && Math.abs(to - h.edge) < 0.05) {
      const [cx, cz] = [x / far, (z - h.mid) / far];
      for (let j = 0; j < round.length; j += 3) {
        if (Math.abs(round[j + 1] - to) < 0.02 && Math.abs(round[j] * cz - round[j + 2] * cx) < 0.02) k = Math.max(k, Math.min(1, (round[j] * cx + round[j + 2] * cz + 0.004) / far));
      }
      if (to > h.edge) k = Math.min(k, 1.02 / wide);
    }
    [x * (k - 1), to - y, (z - h.mid) * (k - 1)].forEach((v, c) => (o.under[i * 4 + c] = Math.round(Math.min(1, Math.max(-1, v / UNDER)) * 127)));
  }
}

/**
 * A head of long hair: parted in the middle, over the skull and down to the shoulders, open at the face, its locks one in
 * and one out, their ends uneven. Its inside is there too: one looks into it beside the neck.
 */
function longHair(h: Hat, eye: number, low: number, fine: boolean, skull: number[]): { at: number[]; normal: number[]; shade: number[]; tris: number[] } {
  const s = h.half / 0.0885, [cols, over, fall, gap] = fine ? [14, 4, 4, 0.006] : [10, 3, 2, 0.013];
  const y0 = eye + 0.022 * s, tall = h.top + 0.004 * s - y0;
  const at: number[] = [], shade: number[] = [], tris: number[] = [];
  const put = (x: number, y: number, z: number, lit: number) => (at.push(x, y, z), shade.push(lit) - 1);
  /** A point of the hair: column 0 to cols (face, round the back, face), v 0 at the parting, 1 over the ears, 2 at the ends. */
  const point = (j: number, v: number, inside: number): number => {
    const u = (j / cols) * 2 - 1, side = Math.sign(u) || 1, front = Math.abs(u); // 1 at the face, 0 at the back
    const edge = j === 0 || j === cols, lock = j % 2 ? 1 : -1;
    const round = Math.PI - front * (Math.PI - 1.02); // how far from straight ahead (rad)
    // From the parting (it runs from the hairline to the crown) the shortest way over the skull to its place over the ears.
    const from = 0.86 * clamp((front - 0.3) / 0.7), a = [0, Math.cos(from), Math.sin(from)], b = [Math.sin(round), 0, Math.cos(round)];
    const t = Math.min(1, v), arc = Math.acos(clamp(a[2] * b[2])), way = a[2] * b[2] < 0 ? Math.PI - Math.acos(-a[2] * b[2]) : arc;
    const [ka, kb] = [Math.sin((1 - t) * way) / Math.sin(way), Math.sin(t * way) / Math.sin(way)];
    const d = a.map((c, k) => c * ka + b[k] * kb);
    const f = Math.max(0, v - 1);
    let wide = (1 + 0.3 * f - 0.05 * f ** 4) * (1 + 0.035 * lock * Math.min(1, v * 0.7)) - inside / h.half;
    if (edge) wide *= v < 1 ? mix(0.97, 0.9, t) : 0.93;
    const q = [side * h.half * 0.985 * wide * d[0], v < 1 ? y0 + tall * d[1] * (edge ? 0.95 : 1) : mix(y0, low + (lock > 0 ? 0.004 : 0.02) * s + Math.abs(((j * 7) % 5) - 2) * 0.004 * s, f), h.mid + h.deep * wide * d[2]];
    if (!inside && !edge && v < 1.4) clear(q);
    return put(q[0], q[1], q[2], inside ? 0.5 : (lock > 0 ? 1 : 0.84) * (t < 0.01 ? 0.72 : 1) * (1 - 0.12 * f));
  };
  /** Never in the skull, nor in an ear. */
  const clear = (q: number[]) => {
    const v = [q[0], q[1] - y0, q[2] - h.mid], l = Math.hypot(...v) || 1, d = v.map((c) => c / l);
    let out = l; // its points lie some 4 cm apart
    for (let k = 0; k < skull.length; k += 3) {
      const x = skull[k], y = skull[k + 1] - y0, z = skull[k + 2] - h.mid, along = x * d[0] + y * d[1] + z * d[2];
      if (along + gap > out && x * x + y * y + z * z - along * along < 7.8e-4) out = along + gap; // within 28 mm of the way out
    }
    if (out > l) d.forEach((c, k) => (q[k] += c * (out - l)));
  };
  const rows = (from: number, to: number, count: number, inside: number) => Array.from({ length: count + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => point(j, mix(from, to, i / count), inside)));
  const quad = (a: number, b: number, c: number, d: number) => tris.push(a, b, c, a, c, d);
  const outer = [...rows(0, 1, over, 0), ...rows(1, 2, fall, 0).slice(1)];
  for (let i = 0; i + 1 < outer.length; i++) for (let j = 0; j < cols; j++) quad(outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]);
  const inner = rows(1, 1.98, fall, 0.013 * s);
  for (let i = 0; i < fall; i++) for (let j = 0; j < cols; j++) quad(inner[i][j + 1], inner[i][j], inner[i + 1][j], inner[i + 1][j + 1]);
  // As thick at its ends and at the face as the two lie apart.
  for (let j = 0; j < cols; j++) quad(outer[over + fall][j], outer[over + fall][j + 1], inner[fall][j + 1], inner[fall][j]);
  for (let i = 0; i < fall; i++) {
    const [a, b, c, d] = [outer[over + i], outer[over + i + 1], inner[i + 1], inner[i]];
    quad(d[0], a[0], b[0], c[0]);
    quad(a[cols], d[cols], c[cols], b[cols]);
  }
  // Smooth over each layer.
  const normal = new Array<number>(at.length).fill(0);
  for (let o = 0; o < tris.length; o += 3) {
    const [a, b, c] = [tris[o], tris[o + 1], tris[o + 2]], e = [0, 1, 2].map((k) => at[b * 3 + k] - at[a * 3 + k]), g = [0, 1, 2].map((k) => at[c * 3 + k] - at[a * 3 + k]);
    const m = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) normal[q * 3 + k] += m[k];
  }
  for (let q = 0; q < normal.length; q += 3) {
    const l = Math.hypot(normal[q], normal[q + 1], normal[q + 2]);
    if (l > 1e-12) for (let k = 0; k < 3; k++) normal[q + k] /= l;
    else normal[q + 1] = 1;
  }
  return { at, normal, shade, tris };
}
