import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { climbLine, HALF_CLIMB, LANDING, landLift, landRing, rampBlocks } from '../../shared/bigRamp.mjs';
import { earthLift, HALF, HALF_BACK, HALF_SIDE, ON_BACK, ON_LOOP, ON_SIDE, QUAD_STAND, START_DECK, startDeck, trailAt, trailLift, trailLine, type TrailLine } from '../../shared/trail.mjs';
import { rampWood } from './bigRamp';
import type { GroundShade } from './groundShade';
import { blockMaterial } from './houseMeshes';
import { snowy } from './snowCover';
import { terrain } from './terrain';

/**
 * The track in the woods as it is drawn (shared/trail.mjs has its shape, for the page and the server alike): the earth in
 * the woods' own floor, leaves and all, raised where it was built up; on it the trodden loam of the farm tracks (their
 * shader, world/farmTracks.ts), with water in its low places; and what the village made of wood: the start's gate and
 * deck, the plank bridge, the bikes' narrow planks, drop and log, stakes with a rope along the outside of the bends and
 * boards with an arrow; and the big ramp (world/bigRamp.ts). No shader of its own.
 *
 * In stretches of STRETCH m, each drawn within SEEN m. A phone gets the earth with fewer corners and without the loam's
 * shader: plain soil in the middle. A phone and Low have it laid only once you come within LAY m of it, its wood with fewer
 * sides, no clods and no torn roots: in memory it was 6.9 MB for the chip and as much again for the page, for everyone (26 Dec 2026).
 */

const STRETCH = 42;
export const SEEN = 240;
const LAY = 270;
/** Metres the drawn earth lies over the ground everyone stands on, and the loam over that. */
const OVER = 0.004;
const LOAM = 0.006;

type V3 = [number, number, number];
/** Its lines: the loop, the bikes' own, the way back from the big ramp and that ramp's landing. */
const NAMES = ['loop', 'side', 'back', 'land'] as const;
type Name = (typeof NAMES)[number];

/** How full the low places stand: none on a slope, always in the dip; the rest through the year as the farm tracks'. */
const NEVER = { value: 0 };
const ALWAYS = { value: 1.72 };

/** The stations along a line: every `step` m, and just before and after every edge of what is on it (a lip, planks' ends). */
function stations(line: TrailLine, on: typeof ON_LOOP, step: number): number[] {
  const n = Math.round(line.long / step);
  const s = Array.from({ length: n + 1 }, (_, i) => (i / n) * line.long);
  for (const f of on) {
    const at = f.kind === 'table' ? [f.s + f.up! - 0.3, f.s + f.up!, f.s + f.up! + f.top!] : f.kind === 'deck' || f.kind === 'log' ? [f.s + f.ramp!, f.s + f.ramp! + f.long!] : [];
    for (const e of at) s.push(e - 0.02, e + 0.02);
    if (f.kind === 'roots') for (let u = f.s; u < f.to!; u += 0.12) s.push(u);
  }
  return s.filter((v) => v >= 0 && v <= line.long).sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > 0.015);
}

/** Corners being gathered for one mesh. */
class Sheet {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly extra: number[] = [];
  readonly idx: number[] = [];
}

/** The slope of the drawn earth at (x, z) as a normal, over a hand's width. */
function normalAt(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const d = 0.09;
  const h = (a: number, b: number) => terrain.bare(a, b) + earthLift(a, b);
  return out.set(h(x - d, z) - h(x + d, z), 2 * d, h(x, z - d) - h(x, z + d)).normalize();
}

/** A number of its own from 0 to 1 for `k`, the same on every page. */
const own = (k: number, salt = 0) => {
  const h = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

const _n = new THREE.Vector3();
const _at = new THREE.Vector2();

function geometryOf(s: Sheet, attribute: string, size: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
  g.setAttribute(attribute, new THREE.Float32BufferAttribute(s.extra, size));
  g.setIndex(s.idx);
  return g;
}

/** Metres to the right of the middle at which the earth has corners: closer where it bends. */
const ACROSS = [0, 0.22, 0.44, 0.66, 0.9, 1.15, 1.4, 1.62, 1.85, 2.1, 2.35, 2.55, 2.75, 3, 3.3, 3.7, 4.2, 5];
const ACROSS_FEW = [0, 0.75, 1.45, 1.9, 2.4, 3, 4.2];
const ACROSS_SIDE = [0, 0.18, 0.36, 0.52, 0.72, 1, 1.35, 1.9];
const ACROSS_SIDE_FEW = [0, 0.5, 1, 1.6];
const ACROSS_LAND = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.05, 2.3];
const ACROSS_LAND_FEW = [0, 1.2, 2.3];
const both = (half: number[]) => [...half.slice(1).reverse().map((v) => -v), ...half];

export class Trail {
  readonly group = new THREE.Group();
  /** What stands in the way of walking, riding and shots: the gate's posts, the rack, the boards' posts (blocks for World.addPrisms) */
  readonly solids: { m: string; n: string; y0: number; y1: number; p: [number, number][][] }[] = [];

  /** `ground`: the flat ground's height. `loam`: the farm tracks' trodden earth (world/farmTracks.ts); null: the simple version. `light`: its wood for a phone and Low. */
  constructor(private shade: GroundShade, private renderer: THREE.WebGLRenderer, private ground: number, private loam: typeof import('./farmTracks').loam | null, private light = false) {
    this.group.name = 'trail';
    this.timber(new Woodwork((x, z) => this.y(x, z), this.solids, null)); // what stands in the way is there before any of it is drawn
    this.solids.push(...rampBlocks(ground, (x, z) => terrain.bare(x, z)));
  }

  /** Whether (x, z) is near enough for it to be laid (a phone and Low). */
  near(x: number, z: number): boolean {
    if (this.box.isEmpty()) for (let s = 0, l = trailLine('loop'); s < l.long; s += 8) this.box.expandByPoint(_at.set(...(l.at(s).slice(0, 2) as [number, number])));
    return this.box.distanceToPoint(_at.set(x, z)) < LAY;
  }

  private readonly box = new THREE.Box2();

  /** Builds it, a stretch at a time; `breathe` lets a frame go by between two of them, `lay` takes each finished mesh. */
  async build(lay: (mesh: THREE.Object3D, reach: number) => void, breathe: () => Promise<void>): Promise<void> {
    const earth = blockMaterial('forest', this.renderer).material as THREE.MeshStandardMaterial;
    const loams = this.loam && {
      dry: this.loam(this.shade, this.renderer, NEVER),
      wet: this.loam(this.shade, this.renderer, ALWAYS),
    };
    // Sandy loam under the leaves: paler and warmer than the fields' ruts, so that it reads in the trees' shade.
    if (loams) for (const m of [loams.dry, loams.wet]) m.color.set('#e2c79c').multiplyScalar(1.6);
    for (const name of NAMES) {
      const line = trailLine(name);
      const few = !this.loam;
      const all = stations(line, name === 'loop' ? ON_LOOP : name === 'side' ? ON_SIDE : name === 'back' ? ON_BACK : [], few ? 1.1 : 0.55);
      // (the way back has high banks too, as the loop)
      const across = both(name === 'land' ? (few ? ACROSS_LAND_FEW : ACROSS_LAND) : name !== 'side' ? (few ? ACROSS_FEW : ACROSS) : few ? ACROSS_SIDE_FEW : ACROSS_SIDE);
      const pieces = Math.max(1, Math.round(line.long / STRETCH));
      for (let k = 0; k < pieces; k++) {
        const [from, to] = [(k / pieces) * line.long, ((k + 1) / pieces) * line.long];
        const s = all.filter((v) => v > from && v < to);
        s.unshift(name === 'land' && !k ? 0.03 : from); // (just past its upright front)
        s.push(to);
        const under = this.earthSheet(line, name, s, across, few);
        if (under) {
          const mesh = new THREE.Mesh(under, earth);
          mesh.name = 'trail earth';
          mesh.receiveShadow = true;
          mesh.userData.material = 'track';
          this.add(mesh, lay);
        }
        if (loams) {
          for (const [wet, geo] of this.loamSheets(line, name, s, across)) {
            const mesh = new THREE.Mesh(geo, wet ? loams.wet : loams.dry);
            mesh.name = 'gravel ruts'; // flat ground, for the low sun's shadow image (world/duskShade.ts FLAT)
            mesh.receiveShadow = true;
            mesh.raycast = () => {};
            mesh.renderOrder = -1;
            this.add(mesh, lay);
          }
        }
        await breathe();
      }
    }
    const wood = new Woodwork((x, z) => this.y(x, z), [], this.light);
    this.timber(wood);
    await breathe();
    for (const mesh of wood.meshes()) this.add(mesh, lay);
  }

  private add(mesh: THREE.Object3D, lay: (mesh: THREE.Object3D, reach: number) => void): void {
    this.group.add(mesh);
    lay(mesh, (mesh.userData.reach as number | undefined) ?? SEEN);
  }

  private y(x: number, z: number): number {
    return this.ground + terrain.bare(x, z) + earthLift(x, z);
  }

  /** The built-up earth of a stretch, in the woods' floor (`few`: and plain soil where it is ridden). */
  private earthSheet(line: TrailLine, name: Name, at: number[], across: number[], few: boolean): THREE.BufferGeometry | null {
    const s = new Sheet();
    const rows: number[] = [];
    const cols: number[] = [];
    const soil = new THREE.Color('#7a6248');
    const w = across.length;
    const lifts = new Float32Array(at.length * w);
    const xs = new Float32Array(at.length * w);
    const zs = new Float32Array(at.length * w);
    at.forEach((v, i) => {
      const [x, z, dx, dz] = line.at(v);
      across.forEach((t, j) => {
        const k = i * w + j;
        xs[k] = x - dz * t;
        zs[k] = z + dx * t;
        lifts[k] = earthLift(xs[k], zs[k]);
      });
    });
    // A corner stands once per kind of ground: the shader reads a kind from every corner, none in between.
    const made = [new Map<number, number>(), new Map<number, number>()];
    const corner = (k: number, bare: 0 | 1): number => {
      const known = made[bare].get(k);
      if (known !== undefined) return known;
      const [x, z] = [xs[k], zs[k]];
      normalAt(x, z, _n);
      s.pos.push(x, this.y(x, z) + OVER, z);
      s.nor.push(_n.x, _n.y, _n.z);
      s.uv.push(x, -z);
      rows.push(127, 0, bare ? 0 : 9 * 8 + 3, 60);
      const c = bare ? soil : WHITE;
      const tone = bare ? 0.86 + 0.28 * own(k, 3) : 1;
      cols.push(c.r * 255 * tone, c.g * 255 * tone, c.b * 255 * tone);
      made[bare].set(k, s.pos.length / 3 - 1);
      return s.pos.length / 3 - 1;
    };
    for (let i = 0; i + 1 < at.length; i++) {
      for (let j = 0; j + 1 < w; j++) {
        const k = i * w + j;
        const q = [k, k + 1, k + w, k + w + 1];
        if (Math.max(...q.map((c) => lifts[c])) < 0.004) continue;
        if (name !== 'land' && q.some((c) => landLift(xs[c], zs[c]) > 0.02)) continue; // never up the landing's upright sides
        const mid = trailAt((xs[k] + xs[k + w + 1]) / 2, (zs[k] + zs[k + w + 1]) / 2);
        if (mid && mid.line !== name && Math.abs(mid.t) < mid.half) continue; // the other line's own ground
        const bare = few && !!mid?.on ? 1 : 0;
        const [a, b, c, d] = q.map((n) => corner(n, bare));
        s.idx.push(a, c, b, b, c, d);
      }
    }
    if (!s.idx.length) return null;
    const g = geometryOf(s, 'uv2x', 1);
    g.deleteAttribute('uv2x');
    faceUp(g);
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(cols.map((v) => Math.min(255, Math.round(v)))), 3, true));
    g.setAttribute('row', new THREE.BufferAttribute(new Int8Array(rows), 4, true));
    return g;
  }

  /** The trodden loam of a stretch: [in the wet dip?, its shape]. */
  private loamSheets(line: TrailLine, name: Name, at: number[], across: number[]): [boolean, THREE.BufferGeometry][] {
    const sheets: [Sheet, Sheet] = [new Sheet(), new Sheet()];
    const half = name === 'loop' ? HALF : name === 'side' ? HALF_SIDE : name === 'back' ? HALF_BACK : LANDING.half;
    const w = across.length;
    const spots = at.map((v) => {
      const [x, z, dx, dz] = line.at(v);
      const bank = line.bank(v);
      const out = 0.9 * Math.min(1, Math.abs(bank) * 2);
      return across.map((t) => {
        const outer = bank * t > 0;
        const k = Math.min(1, Math.abs(bank));
        // How far in from the edge of what is ridden: the loam's shader has the leaves creep in from 0. The back of a bank is
        // bare too, most of the way down: it was dug there.
        const edge = half + (outer ? out : 0);
        const past = edge + 0.3 + (outer ? Math.max(0, k - 0.4) * 1.5 : 0) - Math.abs(t);
        // Where the wheels go: a quad's two and the bikes' one, wandering a little, and up the bank in a bend. Packed pale.
        const c = 0.22 * Math.sin(v * 0.13) + 0.12 * Math.sin(v * 0.37 + 2) + Math.sign(bank) * 0.8 * k;
        const line3 = name === 'loop'
          ? Math.max(Math.exp(-(((t - c) / 0.2) ** 2)), 0.85 * Math.exp(-(((Math.abs(t - c * 0.8) - 0.52) / 0.17) ** 2)))
          : Math.exp(-((t / 0.2) ** 2));
        const inside = Math.max(0, Math.min(1, (edge - Math.abs(t)) / 0.55)); // 0 at the edge: loose soil thrown out by the wheels
        const tone = Math.abs(t) > edge ? 0.2 : 0.22 + inside * (0.78 + 1.05 * line3);
        const [px, pz] = [x - dz * t, z + dx * t];
        return { px, pz, past, deep: Math.min(past * 0.42, 0.24 + 0.12 * line3), print: line3, tone: lipTone(name, v, tone) };
      });
    });
    const wet = (s: number) => name === 'loop' && ON_LOOP.some((f) => f.kind === 'dip' && s > f.s + f.long! * 0.3 && s < f.s + f.long! * 0.7);
    const made: [Map<number, number>, Map<number, number>] = [new Map(), new Map()];
    const corner = (k: number, which: 0 | 1): number => {
      const known = made[which].get(k);
      if (known !== undefined) return known;
      const s = sheets[which];
      const p = spots[Math.floor(k / w)][k % w];
      normalAt(p.px, p.pz, _n);
      s.pos.push(p.px, this.y(p.px, p.pz) + OVER + LOAM, p.pz);
      s.nor.push(_n.x, _n.y, _n.z);
      s.uv.push(p.px, p.pz);
      s.extra.push(p.deep, at[Math.floor(k / w)], 1, Math.max(0, Math.min(2, p.tone)));
      made[which].set(k, s.pos.length / 3 - 1);
      return s.pos.length / 3 - 1;
    };
    for (let i = 0; i + 1 < at.length; i++) {
      const which = wet((at[i] + at[i + 1]) / 2) ? 1 : 0;
      for (let j = 0; j + 1 < w; j++) {
        if (Math.max(spots[i][j].past, spots[i][j + 1].past, spots[i + 1][j].past, spots[i + 1][j + 1].past) <= 0) continue;
        const k = i * w + j;
        const [p, q] = [spots[i][j], spots[i + 1][j + 1]];
        const mid = trailAt((p.px + q.px) / 2, (p.pz + q.pz) / 2);
        if (mid && mid.line !== name && Math.abs(mid.t) < mid.half) continue;
        const [a, b, c, d] = [k, k + 1, k + w, k + w + 1].map((n) => corner(n, which));
        sheets[which].idx.push(a, c, b, b, c, d);
      }
    }
    return sheets.flatMap((s, which) => {
      if (!s.idx.length) return [];
      const g = geometryOf(s, 'rut', 4);
      faceUp(g);
      return [[which === 1, g] as [boolean, THREE.BufferGeometry]];
    });
  }

  // ------------------------------------------------------------------------------------------------ what is made of wood

  private timber(w: Woodwork): void {
    const loop = trailLine('loop');
    const side = trailLine('side');
    for (const [line, on] of [[loop, ON_LOOP], [side, ON_SIDE]] as const) {
      for (const f of on) {
        if (f.kind === 'deck') w.deck(line, f.s + f.ramp! - 0.12, f.s + f.ramp! + f.long! + 0.12, f.half!, () => f.h!, f.half! > 1);
        else if (f.kind === 'drop') w.deck(line, f.s, f.s + f.up! + f.long!, f.half!, (s) => trailTop(line, s), false);
        else if (f.kind === 'log') w.log(line, f.s + f.ramp! - 0.15, f.s + f.ramp! + f.long! + 0.15, f.h!);
        else if (f.kind === 'roots') w.roots(line, f.s, f.to!);
      }
    }
    for (const b of loop.banks) if (b.h! > 0.7) w.rope(loop, b.s + 1, b.to! - 1, b.side, HALF + 0.9 + 0.42, side);
    for (const b of loop.banks) if (b.to! - b.s > 16) w.arrow(loop, b.s - 1.5, b.side);
    for (const b of loop.banks) if (b.h! >= 1) w.torn(loop, b.s + 3, b.to! - 3, b.side);
    for (const f of ON_LOOP) if (f.kind === 'table') w.lip(loop, f.s + f.up!);
    w.crumbs(loop);
    w.gate(loop, 2.2);
    w.start(this.ground);
    w.quads();
    rampWood(w, this.ground, (x, z) => terrain.bare(x, z), this.light);
  }
}

/** The height of a line's own planks at `s`, over the grid. */
const trailTop = (line: TrailLine, s: number): number => {
  const [x, z] = line.at(s);
  return trailLift(x, z);
};

const WHITE = new THREE.Color(1, 1, 1);

/** How pale the earth is where a jump has to be read from far off: its way up in dark fresh soil, its lip and the start of its landing worn pale. */
function lipTone(name: Name, s: number, tone: number): number {
  if (name === 'side') return tone;
  for (const f of ON_LOOP) {
    if (f.kind !== 'table') continue;
    const [lip, land] = [f.s + f.up!, f.s + f.up! + f.top!];
    if (s < f.s || s > land + f.down!) continue;
    if (s < lip - 0.35) return tone * (1 - 0.6 * Math.min(1, (s - f.s) / (f.up! * 0.6)));
    if (s <= lip + 0.5) return 2;
    if (s > land - 0.25 && s < land + 0.35) return 1.9;
    if (s >= land + 0.35) return tone * 0.75;
  }
  return tone;
}

/** Every triangle turned to face up. */
function faceUp(g: THREE.BufferGeometry): void {
  const p = g.attributes.position.array;
  const a = g.index!.array;
  for (let i = 0; i < a.length; i += 3) {
    const [u, v, w] = [a[i] * 3, a[i + 1] * 3, a[i + 2] * 3];
    if ((p[v + 2] - p[u + 2]) * (p[w] - p[u]) - (p[v] - p[u]) * (p[w + 2] - p[u + 2]) < 0) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
  }
}

/** Larch from the village's own sawmill, a year outside: grey-brown, no two boards alike; round posts still in part of their bark. */
const BOARD = ['#8d7a62', '#9a866b', '#7f6e5a', '#a08a6c', '#88796a'];
const POST = '#7b6a55';
/** Tape along the outside of the bends: white and red, a hand wide, read from far off among the trunks. */
const TAPE = ['#f4f1ea', '#c9261c'];
const PAINT = '#d9a21b';

export class Woodwork {
  private parts: THREE.BufferGeometry[][] = [];
  /** The clods: small, so drawn only near. */
  private small: THREE.BufferGeometry[] = [];
  private seed = 0;
  /** `light`: fewer sides, nothing small (a phone, Low); null: nothing is made, only `solids` filled. */
  constructor(private earth: (x: number, z: number) => number, private solids: Trail['solids'], private light: boolean | null) {}

  /** Parts by where they are, so each stretch of it is a mesh of its own. */
  private put(g: THREE.BufferGeometry): void {
    g.computeBoundingBox();
    const c = g.boundingBox!.getCenter(new THREE.Vector3());
    const k = Math.floor((c.x + 420) / 56) * 10 + Math.floor((c.z + 186) / 56); // (from 0 up: the boardwalk to the big ramp comes to z -143)
    (this.parts[k] ??= []).push(g);
  }

  meshes(): THREE.Mesh[] {
    const material = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })); // as the sheds' (world/gardenProps.ts)
    const clods = this.small.map((g) => {
      const mesh = new THREE.Mesh(g, material);
      mesh.name = 'trail clods';
      mesh.receiveShadow = true;
      mesh.raycast = () => {};
      mesh.userData.reach = 32;
      return mesh;
    });
    return clods.concat(this.parts.filter(Boolean).map((list) => {
      const mesh = new THREE.Mesh(mergeGeometries(list)!, material);
      for (const g of list) g.dispose();
      mesh.name = 'trail wood';
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.material = 'old_wood';
      return mesh;
    }));
  }

  /**
   * A board from a to b (its middle line), `wide` across along `side` and `thick`: its edges worn, its face in strips of
   * grain, a shade of its own.
   */
  board(a: V3, b: V3, wide: number, thick: number, side: THREE.Vector3, colour?: string): void {
    const k = this.seed++;
    if (this.light === null) return;
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const along = q.clone().sub(p);
    const long = along.length();
    along.normalize();
    const over = new THREE.Vector3().crossVectors(side, along).normalize();
    if (over.y < 0) over.negate();
    const across = new THREE.Vector3().crossVectors(along, over).normalize();
    const base = new THREE.Color(colour ?? BOARD[Math.floor(own(k) * BOARD.length)]).multiplyScalar(0.86 + 0.24 * own(k, 1));
    const g = new Solid();
    // The top in five strips of grain, its long edges rounded off a little.
    const edge = Math.min(0.012, wide * 0.12);
    const e = thick / 2 - edge;
    const cuts = this.light ? [-wide / 2, wide * 0.02, wide / 2] : [-wide / 2, -wide / 2 + edge, -wide * 0.22, wide * 0.02, wide * 0.24, wide / 2 - edge, wide / 2];
    const steps = this.light ? 1 : Math.max(1, Math.round(long / 0.9));
    const at = (u: number, v: number, up: number): V3 => {
      const o = p.clone().addScaledVector(along, u).addScaledVector(across, v).addScaledVector(over, up);
      return [o.x, o.y, o.z];
    };
    const tone = (i: number, j: number) => {
      const grain = 0.86 + 0.26 * own(k * 7 + i, 5) - (i === 0 || i === cuts.length - 2 ? 0.1 : 0);
      return grain * (0.94 + 0.12 * own(k * 13 + j * 3 + i, 6));
    };
    for (let i = 0; i + 1 < cuts.length; i++) {
      for (let j = 0; j < steps; j++) {
        const [u0, u1] = [(j / steps) * long, ((j + 1) / steps) * long];
        const [h0, h1] = this.light ? [e, e] : [i === 0 ? e : thick / 2, i === cuts.length - 2 ? e : thick / 2];
        g.quad(at(u0, cuts[i], h0), at(u0, cuts[i + 1], h1), at(u1, cuts[i + 1], h1), at(u1, cuts[i], h0), over, base, tone(i, j), tone(i, j + 1));
      }
    }
    const low = -thick / 2;
    g.quad(at(0, -wide / 2, low), at(0, -wide / 2, e), at(long, -wide / 2, e), at(long, -wide / 2, low), across.clone().negate(), base, 0.7);
    g.quad(at(0, wide / 2, low), at(0, wide / 2, e), at(long, wide / 2, e), at(long, wide / 2, low), across, base, 0.7);
    g.quad(at(0, -wide / 2, low), at(0, wide / 2, low), at(0, wide / 2, e), at(0, -wide / 2, e), along.clone().negate(), base, 0.58);
    g.quad(at(long, -wide / 2, low), at(long, wide / 2, low), at(long, wide / 2, e), at(long, -wide / 2, e), along, base, 0.58);
    g.quad(at(0, -wide / 2, low), at(0, wide / 2, low), at(long, wide / 2, low), at(long, -wide / 2, low), over.clone().negate(), base, 0.45);
    this.put(g.geometry());
  }

  /** A round pole from a to b, `r0` m thick at a and `r1` at b (its radius). */
  pole(a: V3, b: V3, r0: number, r1: number, colour: string, sides = 9, rough = 0.05): void {
    const k = this.seed++;
    if (this.light === null) return;
    if (this.light) sides = Math.max(5, Math.round(sides * 0.6));
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const along = q.clone().sub(p);
    const long = along.length();
    along.normalize();
    const u = new THREE.Vector3().crossVectors(along, Math.abs(along.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(along, u);
    const base = new THREE.Color(colour).multiplyScalar(0.88 + 0.24 * own(k, 1));
    const rows = Math.max(1, Math.round(long / (this.light ? 2 : 0.5)));
    const g = new Solid();
    const ring = (i: number, s: number): [V3, THREE.Vector3] => {
      const t = i / rows;
      const angle = (s / sides) * Math.PI * 2;
      const n = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
      const r = (r0 + (r1 - r0) * t) * (1 + rough * (own(k + (s % sides) * 3, 7) - 0.5) * 2);
      const o = p.clone().addScaledVector(along, long * t).addScaledVector(n, r);
      return [[o.x, o.y, o.z], n];
    };
    for (let i = 0; i < rows; i++) {
      for (let s = 0; s < sides; s++) {
        const [a0, n0] = ring(i, s), [a1, n1] = ring(i, s + 1), [b1] = ring(i + 1, s + 1), [b0] = ring(i + 1, s);
        const tone = 0.8 + 0.34 * own(k * 5 + (s % sides), 8) + 0.06 * own(k + i * 11 + s, 9);
        g.quad(a0, a1, b1, b0, n0.clone().add(n1).normalize(), base, tone, tone, [n0, n1, n1, n0]);
      }
    }
    if (!this.light || Math.max(r0, r1) > 0.045) for (const [i, out] of [[0, along.clone().negate()], [rows, along]] as const) {
      const o = i ? q : p;
      for (let s = 0; s < sides; s++) g.tri([o.x, o.y, o.z], ring(i, s)[0], ring(i, s + 1)[0], out, new THREE.Color('#b59a72'), 0.8 + 0.2 * (s % 2));
    }
    this.put(g.geometry());
  }

  /** Something nobody walks through: a post's square, `r` m either way, from the ground to `top` m over it. */
  solid(x: number, z: number, r: number, top: number): void {
    const y = this.earth(x, z);
    this.solids.push({ m: 'old_wood', n: 'trailpost', y0: y - 0.2, y1: y + top, p: [[[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]]] });
  }

  /** Planks across a line from `a` to `b` m along it, on two beams and short legs; `top(s)`: their height over the grid. */
  deck(line: TrailLine, a: number, b: number, half: number, top: (s: number) => number, kerb: boolean): void {
    const step = 0.155;
    const n = Math.round((b - a) / step);
    const grid = (x: number, z: number) => this.earth(x, z) - earthLift(x, z);
    const spot = (s: number, t: number, down = 0): V3 => {
      const [x, z, dx, dz] = line.at(s);
      return [x - dz * t, grid(x, z) + top(s) - 0.02 - down, z + dx * t];
    };
    for (let i = 0; i < n; i++) {
      const s = a + (i + 0.5) * ((b - a) / n);
      const [, , dx, dz] = line.at(s);
      const [l, r] = [0.03 * (own(i, 21) - 0.5), 0.03 * (own(i, 22) - 0.5)];
      const wide = ((b - a) / n) * (0.9 + 0.05 * own(i, 23));
      this.board(spot(s, -half - 0.04 + l), spot(s, half + 0.04 + r), wide, 0.04, new THREE.Vector3(dx, 0, dz));
    }
    for (const t of [-half * 0.72, half * 0.72]) {
      for (let s = a; s < b - 0.2; s += 1.4) this.pole(spot(s, t, 0.09), spot(Math.min(b, s + 1.42), t, 0.09), 0.065, 0.065, POST, 7);
      for (let s = a + 0.35; s < b; s += 1.55) {
        const p = spot(s, t, 0.1);
        const y = this.earth(p[0], p[2]);
        if (p[1] - y > 0.06) this.pole([p[0], y - 0.15, p[2]], p, 0.06, 0.055, POST, 7);
      }
    }
    // The wide bridge: a low pole along either side, on blocks.
    if (kerb) for (const t of [-half + 0.02, half - 0.02]) {
      for (let s = a + 0.1; s < b - 0.3; s += 1.85) {
        const e = Math.min(b - 0.1, s + 1.83);
        this.pole(spot(s, t, -0.13), spot(e, t, -0.13), 0.05, 0.047, POST, 7);
        this.pole(spot(s + 0.25, t, 0), spot(s + 0.25, t, -0.1), 0.045, 0.045, POST, 6);
      }
    }
  }

  /** The felled trunk the bikes ride along: its bark off on top, a stripe hewn flat. */
  log(line: TrailLine, a: number, b: number, h: number): void {
    const [x0, z0] = line.at(a), [x1, z1] = line.at(b);
    const r = 0.2;
    const grid = (x: number, z: number) => this.earth(x, z) - earthLift(x, z) + h - r + 0.012;
    this.pole([x0, grid(x0, z0), z0], [x1, grid(x1, z1), z1], r + 0.012, r - 0.005, '#6f5d49', 14, 0.035);
    // A few chocks of wood keep it from rolling.
    for (const u of [0.12, 0.5, 0.88]) for (const t of [-1, 1]) {
      const [x, z] = [x0 + (x1 - x0) * u, z0 + (z1 - z0) * u];
      const d = Math.hypot(x1 - x0, z1 - z0);
      const [nx, nz] = [-(z1 - z0) / d, (x1 - x0) / d];
      const [px, pz] = [x + nx * t * (r + 0.07), z + nz * t * (r + 0.07)];
      const y = this.earth(px, pz);
      this.pole([px, y - 0.2, pz], [px - nx * t * 0.03, y + 0.24, pz - nz * t * 0.03], 0.04, 0.036, POST, 6);
    }
  }

  /** Bare roots across the line from `a` to `b` m: worn shiny on top, gone into the ground either side. */
  roots(line: TrailLine, a: number, b: number): void {
    for (let u = a; u < b; u += 0.01) {
      // As shared/trail.mjs has them: where its own count passes through the middle of a root.
      const k = (v: number) => (((v - a) * 1.37) % 1.31) - 0.65;
      if (!(k(u) < 0 && k(u + 0.01) >= 0)) continue;
      const i = this.seed;
      const lean = 0.5 * (own(i, 31) - 0.5);
      let was: V3 | null = null;
      for (let t = -line.half - 0.9; t <= line.half + 0.95; t += this.light ? 0.6 : 0.3) {
        const s = u + lean * 0.35 * t + 0.07 * Math.sin(t * 2.3 + i);
        const [x, z, dx, dz] = line.at(s);
        const [px, pz] = [x - dz * t, z + dx * t];
        const sunk = 0.012 + 0.05 * Math.max(0, Math.abs(t) - line.half - 0.2);
        const here: V3 = [px, this.earth(px, pz) - sunk, pz];
        if (was) this.pole(was, here, 0.034 - 0.006 * own(i + t, 2), 0.034, '#6a5440', 7, 0.12);
        was = here;
      }
    }
  }

  /** Two stakes with a bright top, left and right of a jump's lip: seen from far off, it says where the ground ends. */
  lip(line: TrailLine, s: number): void {
    const [x, z, dx, dz] = line.at(s);
    for (const side of [-1, 1]) {
      const t = side * (HALF + 0.3);
      const [px, pz] = [x - dz * t, z + dx * t];
      const y = this.earth(px, pz);
      const lean = side * 0.05;
      const p = (up: number): V3 => [px - dz * lean * up, y + up, pz + dx * lean * up];
      // Thick and tall enough to be read from 20 m away, before the bend that leads up to it is over.
      this.pole(p(-0.3), p(0.85), 0.052, 0.05, POST, 8, 0.05);
      this.pole(p(0.85), p(1.42), 0.0525, 0.049, PAINT, 8, 0.02);
    }
  }

  /** Roots cut through by the spade, sticking out of a bank's back. */
  torn(line: TrailLine, a: number, b: number, side: 1 | -1): void {
    if (this.light !== false) return;
    for (let s = a; s < b; s += 0.9 + 1.7 * own(s, 61)) {
      const [x, z, dx, dz] = line.at(s);
      const t = side * (HALF + 0.9 + 0.35 + 0.35 * own(s, 62));
      const [px, pz] = [x - dz * t, z + dx * t];
      const y = this.earth(px, pz) - 0.03;
      const long = 0.16 + 0.22 * own(s, 63);
      const go = 1.4 * (own(s, 64) - 0.5);
      const at = (u: number, down: number): V3 => [px - dz * side * u + dx * u * go, y - down, pz + dx * side * u + dz * u * go];
      const r = 0.011 + 0.014 * own(s, 65);
      this.pole(at(-0.1, -0.02), at(long * 0.6, 0.02), r, r * 0.8, '#5d4835', 6, 0.12);
      this.pole(at(long * 0.6, 0.02), at(long, 0.03 + 0.14 * own(s, 66)), r * 0.8, r * 0.4, '#6d563f', 5, 0.12);
    }
  }

  /** Clods the wheels threw out, along the edges: most in the bends and behind a jump. */
  crumbs(line: TrailLine): void {
    if (this.light !== false) return;
    const dark = new THREE.Color('#4d3a28');
    let g = new Solid();
    let some = 0;
    for (let s = 0; s < line.long; s += 0.11) {
      const bank = line.bank(s);
      const here = 0.35 + 0.55 * Math.min(1, Math.abs(bank));
      if (own(s, 71) < here) {
        const side = own(s, 72) < 0.5 ? -1 : 1;
        const out = bank * side > 0 ? 0.9 * Math.min(1, Math.abs(bank) * 2) : 0;
        const t = side * (HALF + out - 0.28 + 0.75 * own(s, 73) ** 1.4);
        const [x, z, dx, dz] = line.at(s);
        const [px, pz] = [x - dz * t, z + dx * t];
        const r = 0.012 + 0.034 * own(s, 74) ** 2.2;
        const y = this.earth(px, pz) + r * 0.35;
        const turn = own(s, 75) * 6.28;
        const p = (a: number, up: number, k: number): V3 => [px + Math.cos(turn + a) * r * k, y + up * r, pz + Math.sin(turn + a) * r * k];
        const top = p(0.6, 0.75, 0.35);
        const ring = [0, 1.7, 3.1, 4.6].map((a, i) => p(a, 0.05 + 0.25 * own(s + i, 76), 0.85 + 0.35 * own(s + i, 77)));
        const tone = 0.75 + 0.6 * own(s, 78);
        for (let i = 0; i < 4; i++) {
          const [q, w] = [ring[i], ring[(i + 1) % 4]];
          const n = new THREE.Vector3((q[0] + w[0]) / 2 - px, r * 0.7, (q[2] + w[2]) / 2 - pz).normalize();
          g.tri(q, w, top, n, dark, tone * (0.9 + 0.2 * (i % 2)));
          g.quad(q, w, [w[0], y - r, w[2]], [q[0], y - r, q[2]], n, dark, tone * 0.7);
        }
        some++;
      }
      if (some > 90) {
        this.small.push(g.geometry());
        g = new Solid();
        some = 0;
      }
    }
    if (some) this.small.push(g.geometry());
  }

  /** Stakes with a tape along the outside of a bend, open where the bikes' own line (`way`) goes through. */
  rope(line: TrailLine, a: number, b: number, side: 1 | -1, off: number, way: TrailLine): void {
    const through = (x: number, z: number, room: number): boolean => {
      for (let s = 0; s <= way.long; s += 0.5) {
        const [wx, wz] = way.at(s);
        if ((wx - x) ** 2 + (wz - z) ** 2 < room * room) return true;
      }
      return false;
    };
    const n = Math.max(1, Math.round((b - a) / 2.6));
    let was: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n;
      const [x, z, dx, dz] = line.at(s);
      // A stake never in a tree: it goes a little further along or in.
      const [px, pz] = [x - dz * side * off, z + dx * side * off];
      if (through(px, pz, 1.25)) {
        was = null;
        continue;
      }
      const y = this.earth(px, pz);
      const lean = [0.05 * (own(i + a, 41) - 0.5), 0.05 * (own(i + a, 42) - 0.5)];
      const top: V3 = [px + lean[0], y + 0.86, pz + lean[1]];
      this.pole([px, y - 0.25, pz], top, 0.032, 0.03, POST, 7, 0.08);
      const tie: V3 = [top[0], top[1] - 0.12, top[2]];
      if (was && !through((was[0] + tie[0]) / 2, (was[2] + tie[2]) / 2, 1.1)) {
        const parts = 6;
        const g = new Solid();
        let from = was;
        for (let k = 1; k <= parts; k++) {
          const t = k / parts;
          const sag = 0.07 * 4 * t * (1 - t);
          const to: V3 = [was[0] + (tie[0] - was[0]) * t, was[1] + (tie[1] - was[1]) * t - sag, was[2] + (tie[2] - was[2]) * t];
          // A band 7 cm high, a little out of true, seen from both sides.
          const [w0, w1] = [0.012 * Math.sin(i * 3 + k * 1.9 - 1.9), 0.012 * Math.sin(i * 3 + k * 1.9)];
          const n = new THREE.Vector3(to[2] - from[2], 0, from[0] - to[0]).normalize();
          const up = (v: V3, h: number, o: number): V3 => [v[0] + n.x * o, v[1] + h, v[2] + n.z * o];
          for (const face of [1, -1]) {
            const o = face * 0.0015;
            g.quad(up(from, -0.035, o - w0), up(to, -0.035, o - w1), up(to, 0.035, o + w1), up(from, 0.035, o + w0), n.clone().multiplyScalar(face), new THREE.Color(TAPE[k % 2]), 1);
          }
          from = to;
        }
        this.put(g.geometry());
      }
      was = tie;
    }
  }

  /** A board on a post with a painted arrow the way the bend goes; it stands on the outside, where the loop comes at it. */
  arrow(line: TrailLine, s: number, side: 1 | -1): void {
    const [x, z, dx, dz] = line.at(s);
    const off = side * (HALF + 1.05);
    const [px, pz] = [x - dz * off, z + dx * off];
    const y = this.earth(px, pz);
    this.pole([px, y - 0.3, pz], [px, y + 1.25, pz], 0.045, 0.042, POST, 8);
    this.solid(px, pz, 0.05, 1.2);
    // The board faces who comes; the arrow points across the way, to the bend's inside.
    const across = new THREE.Vector3(-dz, 0, dx).multiplyScalar(-side);
    const out = new THREE.Vector3(-dx, 0, -dz);
    const mid = new THREE.Vector3(px, y + 1.08, pz).addScaledVector(out, 0.06);
    const at = (u: number, v: number, w = 0): V3 => {
      const o = mid.clone().addScaledVector(across, u).addScaledVector(out, w);
      return [o.x, o.y + v, o.z];
    };
    for (const v of [-0.085, 0.085]) this.board(at(-0.36, v), at(0.36, v), 0.16, 0.026, new THREE.Vector3(0, 1, 0), '#6d5b47');
    const g = new Solid();
    const c = new THREE.Color(PAINT);
    const f = 0.0165;
    g.quad(at(-0.26, -0.035, f), at(0.06, -0.035, f), at(0.06, 0.035, f), at(-0.26, 0.035, f), out, c, 1);
    g.tri(at(0.05, -0.11, f), at(0.27, 0, f), at(0.05, 0.11, f), out, c, 1);
    this.put(g.geometry());
  }

  /** The start: two posts with a beam over the loop, a row of light and dark blocks along it. */
  gate(line: TrailLine, s: number): void {
    const [x, z, dx, dz] = line.at(s);
    const wide = HALF + 0.62;
    const feet = [-1, 1].map((side) => {
      const [px, pz] = [x - dz * wide * side, z + dx * wide * side];
      const y = this.earth(px, pz);
      return [px, y, pz] as V3;
    });
    const top = Math.max(feet[0][1], feet[1][1]) + 2.95;
    for (const f of feet) {
      this.pole([f[0], f[1] - 0.4, f[2]], [f[0], top + 0.12, f[2]], 0.095, 0.085, POST, 11, 0.04);
      this.solid(f[0], f[2], 0.09, 2.9);
    }
    const over = (u: number, y: number, ahead = 0): V3 => [x - dz * u + dx * ahead, y, z + dx * u + dz * ahead];
    this.pole(over(-wide - 0.3, top - 0.05), over(wide + 0.3, top - 0.05), 0.075, 0.07, POST, 10, 0.04);
    const n = 12;
    const size = (wide * 2 - 0.3) / n;
    for (let i = 0; i < n; i++) for (const row of [0, 1]) {
      const u = -wide + 0.15 + (i + 0.5) * size;
      const y = top - 0.24 - row * size;
      this.board(over(u - size / 2, y), over(u + size / 2, y), size, 0.022, new THREE.Vector3(0, 1, 0), (i + row) % 2 ? '#e6e0d2' : '#2b2a28');
    }
    for (const side of [-1, 1]) this.pole(over(side * wide, top - 0.75), over(side * (wide - 0.6), top - 0.12), 0.05, 0.045, POST, 8, 0.05);
  }

  /** Where the quads stand: a log behind their wheels, a stake at each corner. */
  quads(): void {
    const { x, z, yaw } = QUAD_STAND;
    const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const at = (u: number, v: number, up: number): V3 => {
      const [px, pz] = [x + dx * u - dz * v, z + dz * u + dx * v];
      return [px, this.earth(px, pz) + up, pz];
    };
    this.pole(at(-1.24, -1.75, 0.07), at(-1.24, 1.75, 0.07), 0.1, 0.092, '#6f5d49', 12, 0.04);
    for (const v of [-1.3, 0, 1.3]) for (const u of [-1.37, -1.11]) this.pole(at(u, v, -0.2), at(u, v, 0.13), 0.022, 0.02, POST, 6);
    for (const [u, v] of [[-1.5, -1.95], [-1.5, 1.95], [1.5, -1.95], [1.5, 1.95]]) {
      this.pole(at(u, v, -0.3), at(u, v, 0.6), 0.036, 0.034, POST, 8, 0.05);
      this.pole(at(u, v, 0.6), at(u, v, 0.8), 0.0365, 0.034, PAINT, 8, 0.02);
    }
  }

  /** The start's deck beside the loop with its sloping end, and the rack the bikes stand in. */
  start(ground: number): void {
    const d = startDeck();
    const [dx, dz] = [d.dx, d.dz];
    const { long, wide, h, ramp } = START_DECK;
    const at = (u: number, v: number, up: number): V3 => {
      const [x, z] = [d.x + dx * u - dz * v, d.z + dz * u + dx * v];
      return [x, ground + terrain.bare(x, z) + up, z];
    };
    const n = Math.round(wide / 0.15);
    for (let i = 0; i < n; i++) {
      const v = -wide / 2 + (i + 0.5) * (wide / n);
      // Every row of two boards, their joint now here, now there.
      const joint = (i % 2 ? 0.7 : -0.6) + 0.1 * (own(i, 51) - 0.5);
      for (const [a, b] of [[-long / 2, joint - 0.004], [joint + 0.004, long / 2]]) this.board(at(a, v, h - 0.02), at(b, v, h - 0.02), (wide / n) * 0.94, 0.04, new THREE.Vector3(-dz, 0, dx));
    }
    const m = Math.round(ramp / 0.15);
    for (let i = 0; i < m; i++) {
      const v = -wide / 2 - (i + 0.5) * (ramp / m);
      const up = (h * (v + wide / 2 + ramp)) / ramp - 0.02;
      this.board(at(-long / 2, v, up), at(long / 2, v, up), (ramp / m) * 0.94, 0.036, new THREE.Vector3(-dz, 0, dx));
    }
    for (const u of [-long / 2 + 0.07, long / 2 - 0.07]) this.board(at(u, -wide / 2, h - 0.12), at(u, wide / 2, h - 0.12), 0.05, 0.16, new THREE.Vector3(dx, 0, dz), '#6f5f4c');
    this.board(at(-long / 2, wide / 2 - 0.02, h - 0.12), at(long / 2, wide / 2 - 0.02, h - 0.12), 0.05, 0.16, new THREE.Vector3(-dz, 0, dx), '#6f5f4c');
    // A rail along its back and one end.
    const posts: [number, number][] = [[-long / 2 + 0.1, wide / 2 - 0.1], [-long / 6, wide / 2 - 0.1], [long / 6, wide / 2 - 0.1], [long / 2 - 0.1, wide / 2 - 0.1]];
    for (const [u, v] of posts) {
      const f = at(u, v, 0);
      this.pole([f[0], f[1] - 0.3, f[2]], at(u, v, h + 1), 0.05, 0.045, POST, 9);
      this.solid(f[0], f[2], 0.06, h + 1);
    }
    for (const up of [h + 0.55, h + 0.95]) this.pole(at(-long / 2 - 0.05, wide / 2 - 0.1, up), at(long / 2 + 0.05, wide / 2 - 0.1, up), 0.04, 0.036, POST, 8);
    // The rack: for each bike two bars its front wheel stands between, from a foot on the planks back to the rail.
    for (const u of [-1.95, -0.65, 0.65, 1.95]) {
      for (const side of [-0.062, 0.062]) {
        this.pole(at(u + side, 1.02, h), at(u + side, 1.02, h + 0.5), 0.022, 0.02, POST, 7);
        this.pole(at(u + side, 1.0, h + 0.47), at(u + side, wide / 2 - 0.1, h + 0.47), 0.02, 0.02, POST, 7);
      }
    }
    this.pole(at(-2.3, 1.02, h + 0.03), at(2.3, 1.02, h + 0.03), 0.026, 0.026, POST, 7);
    this.pole(at(-long / 2 + 0.05, wide / 2 - 0.1, h + 0.47), at(long / 2 - 0.05, wide / 2 - 0.1, h + 0.47), 0.03, 0.03, POST, 8);
  }
}

/** Flat-sided wood being gathered: position, normal and colour, as the sheds' material takes them. */
class Solid {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];

  /** A side a, b, c, d facing `n`; `t0` and `t1`: its shade at a-b and at c-d. */
  quad(a: V3, b: V3, c: V3, d: V3, n: THREE.Vector3, base: THREE.Color, t0: number, t1 = t0, normals?: THREE.Vector3[]): void {
    const list = [a, b, c, d];
    const tones = [t0, t0, t1, t1];
    const flip = facing(a, b, c, n);
    for (const i of flip ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) this.corner(list[i], normals?.[i] ?? n, base, tones[i]);
  }

  tri(a: V3, b: V3, c: V3, n: THREE.Vector3, base: THREE.Color, tone: number): void {
    for (const p of facing(a, b, c, n) ? [a, b, c] : [a, c, b]) this.corner(p, n, base, tone);
  }

  private corner(p: V3, n: THREE.Vector3, base: THREE.Color, tone: number): void {
    this.pos.push(...p);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(...[base.r, base.g, base.b].map((v) => Math.max(0, Math.min(255, Math.round(v * tone * 255)))));
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 3, true));
    return g;
  }
}

/** Whether a, b, c run anticlockwise seen from where `n` points. */
function facing(a: V3, b: V3, c: V3, n: THREE.Vector3): boolean {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return (uy * vz - uz * vy) * n.x + (uz * vx - ux * vz) * n.y + (ux * vy - uy * vx) * n.z > 0;
}

/** Rings round every bit of it, for what must not grow there (Undergrowth.addBare): short pieces, `more` m past its edge. */
export function trailRings(more = 0.55): [number, number][][][] {
  const out: [number, number][][][] = [];
  for (const name of ['loop', 'side', 'back'] as const) {
    const line = trailLine(name);
    for (let s = 0; s < line.long; s += 5) {
      const ring: [number, number][] = [];
      const half = (v: number, side: number) => line.half + more + (line.bank(v) * side > 0 ? 1.1 : 0);
      for (const side of [1, -1]) {
        for (const u of side > 0 ? [0, 1.8, 3.6, 5.4] : [5.4, 3.6, 1.8, 0]) {
          const [x, z, dx, dz] = line.at(s + u);
          const t = side * half(s + u, side);
          ring.push([x - dz * t, z + dx * t]);
        }
      }
      out.push([ring]);
    }
  }
  out.push([landRing(more + 1.2)]); // (a stump stands wide)
  // Under the boardwalk's first metres, where it lies low.
  const climb = climbLine();
  for (let s = 1.5; s < 11; s += 2) {
    const side = (v: number, t: number): [number, number] => { const [x, z, dx, dz] = climb.at(v); return [x - dz * t, z + dx * t]; };
    const h = HALF_CLIMB + 0.3;
    out.push([[side(s, -h), side(s, h), side(s + 2.1, h), side(s + 2.1, -h)]]);
  }
  const d = startDeck();
  const { long, wide, ramp } = START_DECK;
  out.push([[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const [u, v] = [a * (long / 2 + 0.5), b < 0 ? -wide / 2 - ramp - 1.2 : wide / 2 + 0.5];
    return [d.x + d.dx * u - d.dz * v, d.z + d.dz * u + d.dx * v];
  })]);
  const q = QUAD_STAND;
  out.push([Array.from({ length: 12 }, (_, i) => [q.x + (q.r - 0.4) * Math.cos((i * Math.PI) / 6), q.z + (q.r - 0.4) * Math.sin((i * Math.PI) / 6)])]);
  return out;
}
