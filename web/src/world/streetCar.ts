import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STREET_KINDS, type StreetModel } from '../../shared/streetCars.mjs';

/**
 * The village's everyday cars (world/traffic.ts) as cars you drive (world/car.ts): the same shapes put together as the
 * Teslas' models are, with four wheel pivots, a simple copy ("Far") and, as theirs don't have, a driver's door that opens
 * ("Door_L"). The models are one closed body each, so the door is cut out here, once per model: every triangle over the
 * door's outline in the side view is split along it, and what lies within goes with the door, the skin, the window and
 * the cabin's wall behind it. A dark strip closes the cut on both sides. The outlines are the panel gaps the models are
 * made with (tools/car_details.py, tools/car_van.py), as (m behind the nose, m up).
 */
const DOORS: Record<StreetModel, [number, number][]> = {
  hatch: [[1.392, 0.911], [1.368, 0.849], [1.347, 0.78], [1.336, 0.694], [1.332, 0.6], [1.332, 0.497], [1.336, 0.4], [1.342, 0.32], [1.352, 0.262], [1.366, 0.24], [1.382, 0.232], [2.543, 0.232], [2.545, 0.6], [2.555, 0.972], [2.618, 1.371], [2.353, 1.371], [2.088, 1.368], [1.422, 0.957]],
  estate: [[1.437, 0.912], [1.413, 0.849], [1.392, 0.78], [1.381, 0.694], [1.377, 0.6], [1.377, 0.497], [1.381, 0.4], [1.387, 0.32], [1.397, 0.262], [1.411, 0.24], [1.427, 0.232], [2.613, 0.232], [2.615, 0.6], [2.625, 0.966], [2.687, 1.367], [2.438, 1.365], [2.188, 1.361], [1.502, 0.959]],
  van: [[1.145, 1.205], [1.293, 1.115], [1.411, 1.02], [1.438, 0.917], [1.431, 0.8], [1.431, 0.643], [1.431, 0.5], [1.439, 0.426], [1.451, 0.385], [1.465, 0.365], [1.481, 0.355], [2.275, 0.355], [2.3, 0.385], [2.3, 2.02], [2.293, 2.05], [2.26, 2.06], [2.051, 2.064], [1.888, 2.05], [1.8, 2.02]],
};
/** The waist's height, the mirror's place along the car, and how far in from the side the cabin's wall lies at most (m). */
const FORM: Record<StreetModel, { waist: number; mirror: number; wall: number; lean: number }> = {
  hatch: { waist: 0.95, mirror: 1.6, wall: 0.17, lean: 0.36 },
  estate: { waist: 0.95, mirror: 1.68, wall: 0.17, lean: 0.36 },
  van: { waist: 1.24, mirror: 1.42, wall: 0.2, lean: 0.055 },
};
/** rad the driver's door swings open. */
export const DOOR_OPEN = 1.15;
const JAMB = 0.085; // m the cut's dark strip goes in
const ATTRS = ['position', 'normal', 'color', 'finish'] as const;

/** A model's shapes as world/traffic.ts has them, the nose along -z. */
export interface StreetParts {
  paint: THREE.BufferGeometry;
  rest: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  lamp: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  far: { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry };
  restMat: THREE.Material;
  glassMat: THREE.Material;
  axles: [number, number];
  track: number;
  wheelR: number;
}

/**
 * One material for many parts, each with its own roughness and metalness from the vertex attribute `finish`
 * (the lamps glossy, the tyres matt, the rims metal), so they stay one draw call. Two lines more per pixel.
 */
export function finished<T extends THREE.MeshStandardMaterial>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 finish;\nvarying vec2 vFinish;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFinish;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vFinish.y;');
  };
  m.customProgramCacheKey = () => 'traffic-finish';
  return m;
}

/** A street car's own headlights (world/carLights.ts makes them glow at night): dark lamps by day, as the traffic's. */
export const streetLamp = () => finished(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, emissive: '#ffdcaa', emissiveIntensity: 0 }));

// ------------------------------------------------------------------ cutting

/** A corner: x, y, z, then the other attributes' raw numbers (normal, colour, finish). */
type Corner = number[];
const mix = (a: Corner, b: Corner, t: number): Corner => a.map((v, i) => v + (b[i] - v) * t);

function within(u: number, v: number, ring: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if (ay > v !== by > v && u < ((bx - ax) * (v - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** Triangle `t` cut along the line through a and b where that stretch of it crosses the triangle (u = z + half). */
function cut(t: Corner[], a: [number, number], b: [number, number], half: number): Corner[][] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const side = t.map((c) => ((c[2] + half - a[0]) * dy - (c[1] - a[1]) * dx) / Math.sqrt(len2));
  const eps = 2e-4;
  const s = side.map((d) => (Math.abs(d) < eps ? 0 : d));
  if (s.every((d) => d >= 0) || s.every((d) => d <= 0)) return [t];
  // Where the line enters and leaves the triangle, along a..b: only when that meets the stretch itself.
  const on: number[] = [];
  const along = (c: Corner) => ((c[2] + half - a[0]) * dx + (c[1] - a[1]) * dy) / len2;
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    if (s[i] === 0) on.push(along(t[i]));
    else if (s[i] * s[j] < 0) on.push(along(mix(t[i], t[j], s[i] / (s[i] - s[j]))));
  }
  if (Math.max(...on) < -1e-4 || Math.min(...on) > 1 + 1e-4) return [t];
  const plus: Corner[] = [];
  const minus: Corner[] = [];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    if (s[i] >= 0) plus.push(t[i]);
    if (s[i] <= 0) minus.push(t[i]);
    if (s[i] * s[j] < 0) {
      const m = mix(t[i], t[j], s[i] / (s[i] - s[j]));
      plus.push(m);
      minus.push(m);
    }
  }
  return [plus, minus].flatMap((p) => Array.from({ length: Math.max(0, p.length - 2) }, (_, k) => [p[0], p[k + 1], p[k + 2]]));
}

const emptyLike = (g: THREE.BufferGeometry, corners: Corner[][]): THREE.BufferGeometry => {
  const out = new THREE.BufferGeometry();
  const n = corners.length * 3;
  let at = 0;
  for (const name of ATTRS) {
    const from = g.getAttribute(name) as THREE.BufferAttribute;
    const size = from.itemSize;
    const array = new (from.array.constructor as new (n: number) => Float32Array)(n * size);
    let i = 0;
    for (const t of corners) for (const c of t) for (let k = 0; k < size; k++) array[i++] = name === 'position' ? c[at + k] : Math.round(c[at + k]);
    out.setAttribute(name, new THREE.BufferAttribute(array, size, from.normalized));
    at += size;
  }
  out.setIndex(Array.from({ length: n }, (_, i) => i));
  return out;
};

/** `g` in two: what stays on the car, and what goes with the driver's door. */
function split(g: THREE.BufferGeometry, kind: StreetModel): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const ring = DOORS[kind];
  const half = STREET_KINDS[kind].length / 2;
  const w = STREET_KINDS[kind].width / 2;
  const form = FORM[kind];
  const us = ring.map((p) => p[0]);
  const vs = ring.map((p) => p[1]);
  const box = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const attrs = ATTRS.map((n) => g.getAttribute(n) as THREE.BufferAttribute);
  const index = g.index!.array;
  const keep: number[] = [];
  const door: Corner[][] = [];
  const extra: Corner[][] = [];
  const corner = (i: number): Corner => attrs.flatMap((a) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k]));
  /** Past the cabin's inner side, on the driver's side */
  const outer = (x: number, y: number) => x < -(w - form.wall - form.lean * Math.max(0, y - form.waist));
  const mirror = (x: number, u: number, y: number) => x < -(w - 0.03) && y > form.waist && Math.abs(u - form.mirror) < 0.25;
  const pos = attrs[0].array;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    const x = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3;
    const y = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3;
    const u = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3 + half;
    if (mirror(x, u, y)) {
      door.push([corner(a), corner(b), corner(c)]);
      continue;
    }
    const zs = [pos[a * 3 + 2] + half, pos[b * 3 + 2] + half, pos[c * 3 + 2] + half];
    const ys = [pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1]];
    if (Math.min(pos[a * 3], pos[b * 3], pos[c * 3]) > -0.35 || Math.max(...zs) < box[0] || Math.min(...zs) > box[1] || Math.max(...ys) < box[2] || Math.min(...ys) > box[3]) {
      keep.push(a, b, c);
      continue;
    }
    let parts: Corner[][] = [[corner(a), corner(b), corner(c)]];
    for (let k = 0; k < ring.length; k++) parts = parts.flatMap((t) => cut(t, ring[k], ring[(k + 1) % ring.length], half));
    const sorted = parts.map((t) => {
      const mx = (t[0][0] + t[1][0] + t[2][0]) / 3;
      const my = (t[0][1] + t[1][1] + t[2][1]) / 3;
      const mu = (t[0][2] + t[1][2] + t[2][2]) / 3 + half;
      return outer(mx, my) && within(mu, my, ring);
    });
    if (sorted.every((s) => !s)) keep.push(a, b, c);
    else parts.forEach((t, k) => (sorted[k] ? door : extra).push(t));
  }
  const body = new THREE.BufferGeometry();
  for (const n of ATTRS) body.setAttribute(n, g.getAttribute(n));
  body.setIndex(keep);
  return [extra.length ? mergeGeometries([body, emptyLike(g, extra)]) : body, emptyLike(g, door)];
}

/** The cut's dark edge, from the skin `JAMB` in, seen from both sides: along the outline, on the outermost surface there. */
function jamb(kind: StreetModel, skins: THREE.BufferGeometry[], like: THREE.BufferGeometry): THREE.BufferGeometry {
  const half = STREET_KINDS[kind].length / 2;
  const w = STREET_KINDS[kind].width / 2;
  const ring: [number, number][] = [];
  DOORS[kind].forEach(([u, v], i, all) => {
    const [u1, v1] = all[(i + 1) % all.length];
    const n = Math.max(1, Math.round(Math.hypot(u1 - u, v1 - v) / 0.12));
    for (let k = 0; k < n; k++) ring.push([u + ((u1 - u) * k) / n, v + ((v1 - v) * k) / n]);
  });
  const middle = [ring.reduce((a, p) => a + p[0], 0) / ring.length, ring.reduce((a, p) => a + p[1], 0) / ring.length];
  // The skin's x just inside the outline (the door's own triangles).
  const out = ring.map(([u, v]) => {
    const pu = u + (middle[0] - u) * 0.012;
    const pv = v + (middle[1] - v) * 0.012;
    let best = 0;
    for (const g of skins) {
      const p = g.getAttribute('position').array;
      const idx = g.index!.array;
      for (let i = 0; i < idx.length; i += 3) {
        const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
        const au = p[a + 2] + half - pu, av = p[a + 1] - pv, bu = p[b + 2] + half - pu, bv = p[b + 1] - pv, cu = p[c + 2] + half - pu, cv = p[c + 1] - pv;
        const wa = bu * cv - cu * bv, wb = cu * av - au * cv, wc = au * bv - bu * av;
        if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) continue;
        const sum = wa + wb + wc;
        if (Math.abs(sum) < 1e-12) continue;
        const x = (wa * p[a] + wb * p[b] + wc * p[c]) / sum;
        if (x > -(w + 0.005)) best = Math.min(best, x);
      }
    }
    return best;
  });
  // A spot without skin right there (a gap's groove): its neighbours'.
  for (let i = 0; i < out.length; i++) if (out[i] === 0) out[i] = out.slice(0, i).reverse().find((x) => x) ?? out.find((x) => x) ?? -w;
  const tris: Corner[][] = [];
  const at = (i: number, deep: number, n: [number, number]): Corner => [out[i] + 0.004 + deep, ring[i][1], ring[i][0] - half, 0, Math.round(n[1] * 127), Math.round(n[0] * 127), 0, 450, 450, 480, 65535, 235, 0, 0, 0];
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const du = ring[j][0] - ring[i][0];
    const dv = ring[j][1] - ring[i][1];
    const len = Math.hypot(du, dv) || 1;
    for (const s of [1, -1]) {
      const n: [number, number] = [(s * dv) / len, (-s * du) / len];
      const [a, b, c, d] = [at(i, 0, n), at(j, 0, n), at(j, JAMB, n), at(i, JAMB, n)];
      tris.push(...(s > 0 ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]]));
    }
  }
  return emptyLike(like, tris);
}

interface Cut {
  body: { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry; glass: THREE.BufferGeometry };
  door: { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry; glass: THREE.BufferGeometry };
}
const cuts = new WeakMap<THREE.BufferGeometry, Cut>();

function cutDoor(kind: StreetModel, p: StreetParts): Cut {
  const have = cuts.get(p.paint);
  if (have) return have;
  const paint = split(p.paint, kind);
  const rest = split(p.rest, kind);
  const glass = split(p.glass, kind);
  const edge = jamb(kind, [paint[1], glass[1]], p.rest);
  const made = { body: { paint: paint[0], rest: mergeGeometries([rest[0], edge]), glass: glass[0] }, door: { paint: paint[1], rest: mergeGeometries([rest[1], edge]), glass: glass[1] } };
  cuts.set(p.paint, made);
  return made;
}

// ------------------------------------------------------------------ the model

/** The materials world/car.ts gives each car its own of, by name. */
const PAINT = new THREE.MeshStandardMaterial({ name: 'Paint' });
const TAIL = new THREE.MeshStandardMaterial({ name: 'TailLight' });
const LAMP = new THREE.MeshStandardMaterial({ name: 'LightBar' });

/** One car put together from its model's shapes (shared, never changed). */
function assemble(kind: StreetModel, p: StreetParts): THREE.Group {
  const { body, door } = cutDoor(kind, p);
  const car = new THREE.Group();
  const half = STREET_KINDS[kind].length / 2;
  const w = STREET_KINDS[kind].width / 2;
  car.add(new THREE.Mesh(body.paint, PAINT), new THREE.Mesh(body.rest, p.restMat), new THREE.Mesh(body.glass, p.glassMat), new THREE.Mesh(p.tail, TAIL), new THREE.Mesh(p.lamp, LAMP));
  // The door on its hinges: at its front edge, just inside the skin.
  const hinge = new THREE.Group();
  hinge.name = 'Door_L';
  const front = DOORS[kind].find(([, v]) => v < FORM[kind].waist - 0.3)!;
  hinge.position.set(-(w - 0.05), 0, front[0] - half + 0.02);
  for (const m of [new THREE.Mesh(door.paint, PAINT), new THREE.Mesh(door.rest, p.restMat), new THREE.Mesh(door.glass, p.glassMat)]) {
    m.position.copy(hinge.position).negate();
    hinge.add(m);
  }
  car.add(hinge);
  for (const [k, az] of p.axles.entries()) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.name = `Wheel_${k ? 'R' : 'F'}${side < 0 ? 'L' : 'R'}`;
      pivot.position.set((side * p.track) / 2, p.wheelR, az);
      if (side < 0) pivot.rotation.y = Math.PI; // the rim's face outwards
      const m = new THREE.Mesh(p.wheel, p.restMat);
      m.scale.setScalar(p.wheelR / 0.32);
      pivot.add(m);
      car.add(pivot);
    }
  }
  const far = new THREE.Group();
  far.name = 'Far';
  far.add(new THREE.Mesh(p.far.paint, PAINT), new THREE.Mesh(p.far.rest, p.restMat));
  car.add(far);
  return car;
}

let source: (kind: StreetModel) => Promise<StreetParts>;
let ready: () => void;
const loaded = new Promise<void>((r) => (ready = r));
/** world/traffic.ts, once its models are in: where the shapes come from. */
export function streetSource(fn: (kind: StreetModel) => Promise<StreetParts>): void {
  source = fn;
  ready();
}
let warm = false;
/** The three models put together ahead (cutting a door out takes a moment), one at a time while the page has nothing to do; then `after`, once. */
export function warmStreet(after: () => void): void {
  if (warm) return;
  warm = true;
  const idle = (fn: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 400));
  const next = (kinds: StreetModel[]) => {
    const [kind, ...rest] = kinds;
    if (!kind) return after();
    idle(() => void source(kind).then((p) => cutDoor(kind, p)).finally(() => next(rest)));
  };
  void loaded.then(() => next(['hatch', 'estate', 'van']));
}
/** The model of `proc:street-…` (shared/streetCars.mjs streetSpec), a fresh car each call. */
export async function streetModel(url: string): Promise<THREE.Group> {
  await loaded;
  const kind = url.slice('proc:street-'.length) as StreetModel;
  return assemble(kind, await source(kind));
}
