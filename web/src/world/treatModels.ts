import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './firTree';
import { STALL_GLEAM, STALL_LAMPS, stallShine, stands } from './marketStands';

/**
 * What the Christmas market's stalls give, and what their sellers work with, made in code: an enamel mug of hot chocolate,
 * a waffle in paper, a paper cone of smoutebollen, a candle in a glass, a bauble; a ladle, a skimmer, a fork, a sugar
 * shaker. No name or mark on any of it. Each in the frame of the hand that holds it (world/crowdHands.ts `held`): the
 * origin in the middle of the grip, y the way it stands, x from the palm to it. In parts, because parts of it move or go:
 * what is in the mug goes down, a bite is gone. Points carry their colour and how rough they are (`treatMaterial`).
 */

export interface Part {
  name: string;
  g: THREE.BufferGeometry;
}
/** How rough a flame is said to be: it glows (`treatMaterial`). */
const GLOWS = 2;
type Paint = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [THREE.Color, number];
const C = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);

/** Colour and roughness on a shape's points: one of each, or as `how` says of a point. */
function shape(g: THREE.BufferGeometry, how: Paint | [THREE.Color, number]): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  const p = g.attributes.position, n = g.attributes.normal, count = p.count;
  const colour = new Float32Array(count * 3), rough = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [c, r] = typeof how === 'function' ? how(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)) : how;
    colour.set([c.r, c.g, c.b], i * 3);
    rough[i] = r;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setAttribute('rough', new THREE.BufferAttribute(rough, 1));
  return g;
}
const join = (name: string, ...parts: THREE.BufferGeometry[]): Part => {
  const g = mergeGeometries(parts.map((p) => (p.index ? p : indexed(p))))!;
  for (const p of parts) p.dispose();
  return { name, g };
};
/** An index for a shape without one, so it can be merged with the others. */
function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  return g;
}
const lathe = (profile: readonly (readonly [number, number])[], seg: number) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const tube = (pts: readonly (readonly [number, number, number])[], r: number, along: number, round = 6, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), along, r, round, closed);

/** The mug: how high, how wide, how far its middle is under its brim (m). */
export const MUG = { h: 0.088, r: 0.0415, brim: 0.044 };
/** Its inside at `left` of a full one (1 to 0): how high the drink stands over the middle, and how wide it is beside the brim. */
export const drinkAt = (left: number): [number, number] => [-0.034 + 0.064 * left, 0.955 + 0.03 * left];

/** The mug (`seg` round), and what is in it: chocolate with a froth at the edge and a swirl of cream (at `drinkAt`). */
export function mugParts(seg = 16, enamel = '#ece5d6', trim = '#27406b'): Part[] {
  const { h, r } = MUG, b = -h / 2;
  const cream = C(enamel), blue = C(trim), brown = C('#3d1f12'), froth = C('#9a6a44'), white = C('#f3ead9');
  const body = lathe([[0, b], [r * 0.86, b], [r * 0.95, b + 0.004], [r * 0.985, b + 0.016], [r, b + h * 0.6], [r * 1.005, b + h - 0.004], [r * 1.035, b + h - 0.0015], [r * 1.03, b + h + 0.0012], [r * 0.985, b + h + 0.0012], [r * 0.955, b + h - 0.003], [r * 0.95, b + h * 0.5], [r * 0.93, b + 0.006], [0, b + 0.004]], seg);
  const rim: Paint = (_x, y) => (y > b + h - 0.0065 ? [blue, 0.22] : [cream, 0.26]);
  // Its handle, a flat strap away from the palm.
  const x = r * 0.97, handle = tube([[x, b + h * 0.86, 0], [x + 0.017, b + h * 0.87, 0], [x + 0.0275, b + h * 0.68, 0], [x + 0.027, b + h * 0.42, 0], [x + 0.014, b + h * 0.22, 0], [x - 0.001, b + h * 0.18, 0]], 0.0052, 12, 6);
  handle.scale(1, 1, 1.35);
  const top = new THREE.CircleGeometry(r * 0.985, seg).rotateX(-Math.PI / 2);
  const ring = new THREE.TorusGeometry(r * 0.94, 0.0021, 4, seg).rotateX(Math.PI / 2);
  const swirl = lathe([[0.0225, -0.001], [0.0235, 0.003], [0.019, 0.0068], [0.0165, 0.0072], [0.0155, 0.0105], [0.0105, 0.0128], [0.0085, 0.0132], [0.0062, 0.0165], [0, 0.0195]], Math.max(8, seg - 4));
  swirl.translate(0.004, 0, -0.003);
  return [join('mug', shape(body, rim), shape(handle, [blue, 0.24])), join('drink', shape(top, [brown, 0.3]), shape(ring, [froth, 0.6]), shape(swirl, (_x, y) => [y < 0.0015 ? froth : white, 0.55]))];
}

/** The waffle: its size (across the palm's way, how thick, how long), and how far its middle lies over the grip. */
export const WAFFLE = { wide: 0.096, thick: 0.021, long: 0.158, up: 0.032, bites: 5 };

/** A Brussels waffle standing in a folded paper: `bites` pieces from its top down, each a part, deep holes on both sides, sugar on the front. */
export function waffleParts(fine = false): Part[] {
  const { wide, thick, long, up, bites } = WAFFLE;
  const across = 4, holes = 6;
  const rand = seeded(77);
  const crust = C('#a5682c'), gold = C('#cf9348'), deep = C('#dcab63'), sugar = C('#f4efe6');
  /** How deep the waffle is at (u, v), 0 to 1 over its face: ribs, and holes with sloping sides. */
  const hole = (u: number, v: number): number => {
    const [a, b] = [(u * across) % 1, (v * holes) % 1];
    const e = Math.min(a, 1 - a, b, 1 - b);
    return Math.max(0, Math.min(1, (e - 0.17) / 0.13));
  };
  const lines = (n: number) => {
    const at = [0];
    for (let i = 0; i < n; i++) for (const f of fine ? [0.17, 0.3, 0.7, 0.83] : [0.2, 0.5, 0.8]) at.push((i + f) / n);
    return [...at, 1];
  };
  const us = lines(across), vs = lines(holes);
  const parts: Part[] = [];
  for (let k = 0; k < bites; k++) {
    const [v0, v1] = [k / bites, (k + 1) / bites];
    const rows = [v0, ...vs.filter((v) => v > v0 + 1e-3 && v < v1 - 1e-3), v1];
    const pos: number[] = [], index: number[] = [], tint: number[] = [], rough: number[] = [];
    const point = (u: number, v: number, side: number, flat = false) => {
      const d = flat ? 0 : hole(u, v);
      const soft = Math.min(1, Math.min(u, 1 - u) * 9, Math.min(v, 1 - v) * 14); // its edges thinner, rounded off
      const x = side * (thick / 2) * (0.62 + 0.38 * Math.sqrt(soft)) * (1 - 0.68 * d);
      pos.push(x, up + (0.5 - v) * long, (u - 0.5) * wide);
      const c = crust.clone().lerp(gold, 0.35 + 0.65 * rand()).lerp(deep, d * 0.75);
      const s = side < 0 ? Math.max(0, (rand() - 0.42) * 1.35) * (0.45 + 0.55 * (1 - d)) : 0; // sugar on the side to your face
      c.lerp(sugar, Math.min(0.8, s));
      tint.push(c.r, c.g, c.b);
      rough.push(0.62 + 0.3 * s);
    };
    for (const side of [-1, 1]) {
      const base = pos.length / 3;
      for (const v of rows) for (const u of us) point(u, v, side);
      const w = us.length;
      for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < w; j++) {
        const a = base + i * w + j;
        if (side > 0) index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
        else index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      }
    }
    // Round its rim, and the crumb where it was bitten or broken.
    const w = us.length, half = pos.length / 6;
    const seam = (a: number[], b: number[], turn: boolean) => {
      const base = pos.length / 3;
      for (const i of [...a, ...b]) {
        pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
        const c = turn ? C('#e8c98e', 0.9 + 0.2 * rand()) : crust.clone().lerp(gold, rand() * 0.6);
        tint.push(c.r, c.g, c.b);
        rough.push(0.8);
      }
      const n = a.length;
      for (let i = 0; i + 1 < n; i++) index.push(base + i, base + n + i, base + i + 1, base + i + 1, base + n + i, base + n + i + 1);
    };
    const column = (j: number, s: number) => rows.map((_, i) => s * half + i * w + j), line = (i: number, s: number) => us.map((_, j) => s * half + i * w + j);
    seam(column(0, 0), column(0, 1), false);
    seam(column(w - 1, 1), column(w - 1, 0), false);
    seam(line(0, 1), line(0, 0), k > 0);
    seam(line(rows.length - 1, 0), line(rows.length - 1, 1), k < bites - 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    g.setAttribute('rough', new THREE.Float32BufferAttribute(rough, 1));
    g.setIndex(index);
    g.computeVertexNormals();
    parts.push({ name: `bite${k}`, g });
  }
  // The paper: folded round its lower half, open at the top, the front lower than the back.
  const [pw, pt, y0] = [wide / 2 + 0.003, thick / 2 + 0.002, up - long / 2 - 0.004];
  const paper: Part[] = [];
  const sheet = (x: number, top: (z: number) => number, bulge: number) => {
    const g = new THREE.PlaneGeometry(1, 1, 8, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [s, t] = [p.getX(i) * 2, p.getY(i) + 0.5];
      const z = s * pw;
      p.setXYZ(i, x * (1 + bulge * (1 - s * s) * t) * (Math.abs(s) > 0.99 ? 0.2 : 1), y0 + (top(z) - y0) * t, z);
    }
    g.computeVertexNormals();
    return g;
  };
  const white = C('#ece6da');
  paper.push(join('paper', shape(sheet(-pt, (z) => up - 0.012 + z * 0.28, 0.35), [white, 0.85]), shape(sheet(pt, (z) => up + 0.012 - z * 0.2, 0.25), [C('#e4ddcf'), 0.85])));
  return [...paper, ...parts];
}

/** The cone: how wide at its top, from there down to its point and up over the grip (m); and how many smoutebollen are in it. */
export const CONE = { r: 0.05, top: 0.062, point: -0.112, n: 6 };
/** Where ball `i` lies in it, from the lowest up: they are eaten from the last one down. */
export function ballAt(i: number, out: THREE.Vector3): THREE.Vector3 {
  if (i >= 5) return out.set(0.004, CONE.top + 0.021, 0.002);
  const a = i < 2 ? i * Math.PI + 0.9 : i * 2.094 + 0.4, r = i < 2 ? 0.019 : 0.0245;
  return out.set(Math.cos(a) * r, CONE.top + (i < 2 ? -0.024 : 0.005) + 0.003 * Math.sin(i * 5), Math.sin(a) * r);
}

/** One smoutebol: a lump of fried dough, golden with a paler belt, sugar on top; its middle at the origin. */
export function ball(seed: number, seg = 10): THREE.BufferGeometry {
  const rand = seeded(400 + seed);
  const g = new THREE.SphereGeometry(0.0205, seg, Math.max(6, seg - 2));
  const p = g.attributes.position, n = new THREE.Vector3();
  const [a, b, c] = [rand() * 6, rand() * 6, rand() * 6];
  const lump = (x: number, y: number, z: number) => 1 + 0.07 * Math.sin(x * 2.3 + a) * Math.sin(y * 2.9 + b) + 0.05 * Math.sin(z * 4.1 + c) * Math.sin(x * 3.3 + b);
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(p, i).normalize();
    const k = 0.0205 * lump(n.x, n.y, n.z) * (n.y < 0 ? 0.95 : 1);
    p.setXYZ(i, n.x * k, n.y * k, n.z * k);
  }
  g.computeVertexNormals();
  const [dark, gold, pale, sugar] = [C('#8f4e1f'), C('#bd7a33'), C('#dcae68'), C('#f6f1e8')];
  return shape(g, (x, y, z, _nx, ny) => {
    const t = Math.abs(y / 0.0205 + 0.12 * Math.sin(x * 160 + a));
    const base = dark.clone().lerp(gold, 0.35 + 0.65 * rand()).lerp(pale, Math.max(0, 0.55 - t * 2.4));
    const s = Math.max(0, Math.min(1, (ny + 0.15) * 1.2)) * (0.1 + 0.75 * rand() * rand() + 0.25 * Math.max(0, Math.sin(x * 260 + b) * Math.sin(z * 230 + c)));
    return [base.lerp(sugar, Math.max(0, Math.min(0.85, s))), 0.55 + 0.3 * Math.max(0, s)];
  });
}

/** The paper cone and its smoutebollen. */
export function coneParts(seg = 14, round = 8): Part[] {
  const { r, top, point, n } = CONE;
  const g = lathe([[0.0015, point], [r * 0.5, point + (top - point) * 0.5], [r, top], [r * 0.985, top - 0.001], [r * 0.5, point + (top - point) * 0.51], [0, point + 0.004]], seg);
  const p = g.attributes.position;
  // Its edge cut in points, and higher at the back, where the sheet's corner stands up.
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < top - 0.004) continue;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    p.setY(i, p.getY(i) + 0.012 * Math.max(0, Math.cos(a)) + (Math.round((a / (Math.PI * 2)) * seg) % 2 ? 0.004 : 0));
  }
  g.computeVertexNormals();
  const [white, red] = [C('#eee8dc'), C('#a63a32')];
  const paper = shape(g, (x, y, z) => [Math.round(((Math.atan2(z, x) / (Math.PI * 2)) * seg + (y - point) * 0) / 1) % 7 === 0 ? red : white, 0.82]);
  const at = new THREE.Vector3();
  return [join('cone', paper), ...Array.from({ length: n }, (_, i) => ({ name: `ball${i}`, g: ball(i, i < 5 ? round : round + 1).translate(...ballAt(i, at).toArray()) }))];
}

/** A lit candle in a small glass with a string round it. The glass is drawn as what shows through it: the red wax, and a bright rim. */
export function candleParts(seg = 14): Part[] {
  const wax = C('#a5282a'), glass = C('#aebcc0'), string = C('#b79a68'), wick = C('#2a2019');
  const pot = lathe([[0, -0.045], [0.033, -0.045], [0.0355, -0.04], [0.0355, 0.0135], [0.0355, 0.0145], [0.0358, 0.024], [0.0366, 0.0265], [0.0342, 0.0265], [0.0338, 0.012]], seg);
  const body = lathe([[0.0336, 0.0125], [0.03, 0.0142], [0.012, 0.0125], [0, 0.012]], seg);
  const cord = new THREE.TorusGeometry(0.0362, 0.0013, 4, seg).rotateX(Math.PI / 2).translate(0, 0.022, 0);
  const cord2 = new THREE.TorusGeometry(0.0362, 0.0013, 4, seg).rotateX(Math.PI / 2 + 0.05).translate(0, 0.0185, 0);
  const thread = new THREE.CylinderGeometry(0.0009, 0.0009, 0.011, 4).translate(0, 0.0175, 0);
  return [join('candle', shape(body, [wax, 0.45]), shape(thread, [wick, 0.9]), shape(cord, [string, 0.9]), shape(cord2, [string, 0.9])), join('glass', shape(pot, (_x, y) => (y < 0.014 ? [wax.clone().lerp(glass, y < -0.0445 ? 0.3 : 0.08), 0.07] : [glass, 0.05]))),
    join('flame', shape(lathe([[0, 0], [0.0032, 0.004], [0.0043, 0.0095], [0.0028, 0.0175], [0, 0.027]], 8), (_x, y) => [y < 0.004 ? C('#ff7a24') : C('#ffc46a'), GLOWS]))];
}

/** A glass bauble on a ribbon: held by the loop, it hangs under the hand. */
export function baubleParts(seg = 18, colour = '#a3151f'): Part[] {
  const red = C(colour), gold = C('#c9a14a');
  const globe = new THREE.SphereGeometry(0.036, seg, seg - 4).translate(0, -0.083, 0);
  const cap = new THREE.CylinderGeometry(0.0085, 0.0095, 0.009, 10).translate(0, -0.0445, 0);
  const loop = tube([[0, -0.041, 0], [0.012, -0.018, 0], [0.007, 0.012, 0], [-0.007, 0.012, 0], [-0.012, -0.018, 0], [0, -0.041, 0]], 0.0016, 16, 4);
  return [join('bauble', shape(globe, (_x, y) => [Math.abs(y + 0.083) < 0.0035 ? gold : red, 0.12]), shape(cap, [gold, 0.3]), shape(loop, [gold, 0.5]))];
}

/**
 * A sip or a bite, `u` of the way through it (0 to 1), with `left` still in it: how much it is at the mouth, how far it tips
 * back there (rad), and what of it touches the lips (from its middle: up, and towards the face, m).
 */
export function toLips(thing: string, u: number, left: number, out: { mouth: number; tip: number; rim: readonly [number, number] }): void {
  const ease = (a: number, b: number) => {
    const t = Math.max(0, Math.min(1, (u - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  out.mouth = ease(0, 0.3) * (1 - ease(0.68, 1));
  out.tip = 0;
  if (thing === 'mug') (out.tip = (0.24 + 0.8 * (1 - left)) * ease(0.2, 0.45) * (1 - ease(0.6, 0.8))), (out.rim = [MUG.brim - 0.003, MUG.r]);
  if (thing === 'waffle') (out.tip = 0.5 * out.mouth), (out.rim = [WAFFLE.up + WAFFLE.long * (left - 0.5) - 0.012, 0.002]);
  if (thing === 'cone') (out.tip = 0.35 * out.mouth), (out.rim = [CONE.top + 0.02, 0.028]);
}

// ---- What the sellers work with --------------------------------------------------------------------------------

const STEEL = C('#a9adb0'), WOOD = C('#7a4f2c');
/** m from the hand down to the ladle's bowl, and to the skimmer's dish. */
export const LADLE = 0.24, SKIMMER = 0.27;
/** A spoon for the pot: the hand near its top, the bowl under it. */
export function ladlePart(): Part {
  const shaft = tube([[0, 0.065, -0.018], [0, 0.08, -0.004], [0, 0.06, 0.004], [0, -0.08, 0], [0, 0.03 - LADLE, 0], [0.004, -LADLE, 0]], 0.0042, 14, 5);
  const bowl = lathe([[0, -0.03], [0.022, -0.026], [0.037, -0.011], [0.041, 0], [0.039, 0], [0.035, -0.01], [0.02, -0.0235], [0, -0.027]], 12).translate(0.043, 0.003 - LADLE, 0);
  return join('ladle', shape(shaft, [STEEL, 0.32]), shape(bowl, [STEEL, 0.3]));
}
/** A flat strainer on a long stem, for what floats in the fat. */
export function skimmerPart(): Part {
  const stem = tube([[0, 0.1, 0], [0, 0, 0], [0, 0.1 - SKIMMER, 0], [0.012, 0.02 - SKIMMER, 0]], 0.0045, 10, 5);
  const grip = new THREE.CylinderGeometry(0.0105, 0.0085, 0.13, 8).translate(0, 0.03, 0);
  const dish = lathe([[0, -0.008], [0.04, -0.005], [0.058, 0.003], [0.06, 0.006], [0.056, 0.004], [0.038, -0.0035], [0, -0.0065]], 16).rotateZ(0.55).translate(0.062, -SKIMMER, 0);
  return join('skimmer', shape(stem, [STEEL, 0.34]), shape(grip, [WOOD, 0.7]), shape(dish, (x, _y, z) => [((Math.round(x * 110) + Math.round(z * 110)) & 1 ? STEEL : C('#6d7174')), 0.4]));
}
/** Two prongs on a wooden grip, to lift a waffle out of the iron. */
export function forkPart(): Part {
  const grip = new THREE.CylinderGeometry(0.0095, 0.0115, 0.12, 8).translate(0, 0.01, 0);
  const prong = (s: number) => tube([[0, -0.05, 0], [0, -0.1, s * 0.006], [0, -0.13, s * 0.02], [0, -0.24, s * 0.02]], 0.0026, 10, 4);
  return join('fork', shape(grip, [WOOD, 0.7]), shape(prong(1), [STEEL, 0.3]), shape(prong(-1), [STEEL, 0.3]));
}
/** A tin with holes in its lid, sugar in it: upside down when it shakes. */
export function shakerPart(): Part {
  const tin = lathe([[0, -0.052], [0.031, -0.052], [0.032, -0.05], [0.032, 0.036], [0.034, 0.037], [0.034, 0.047], [0.027, 0.057], [0.012, 0.062], [0, 0.0625]], 14);
  return join('shaker', shape(tin, (_x, y) => [y > 0.0365 ? C('#c3c6c8') : STEEL, 0.28]));
}

/** Where the flame's foot is, over the candle's middle (m). */
export const FLAME_AT = 0.0215;

/** The material for all of it: the points' own colour and roughness; a flame's (GLOWS) shine by themselves. */
export function treatMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uStall = stands.lamps;
    shader.uniforms.uShine = stallShine;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rough;\nvarying float vRough;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = rough;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uShine;\nuniform vec4 uStall;\nvarying float vRough;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${STALL_LAMPS}${STALL_GLEAM}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = min( vRough, 1.0 );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * 2.4 * step( 1.5, vRough );');
  };
  m.customProgramCacheKey = () => 'treat';
  return m;
}
