import * as THREE from 'three';
import { fork, onShoot, shoot, tube, type Growth, type Shoot } from './treeSkeleton';

/**
 * The trees on Medium and up, by kind, built from leaf cards round real branches (world/leafCards.ts paints
 * the cards): oaks, limes and beeches with broad, lumpy crowns on a few big limbs; birches, narrow, their
 * twigs hanging; Lombardy poplars, tall narrow columns on a straight stem; spruces, a cone of drooping
 * fronds in tiers up a trunk that runs to the tip (the wood round the Sparrenhof); fruit trees in the
 * gardens, low and wide on a short trunk; and a magnolia, several grey limbs out of one foot (a model's own tree only).
 *
 * Each crown is made once per kind (two broad-leaved ones) in its own units, 1 across and `HEIGHT` up from
 * its middle, and every tree of that kind is a copy (an instance), turned, leaning and stretched to its size:
 * the ~4200 trees stay a few draw calls. In the tiles round the eye a crown has some 300 cards and its
 * branches show through the gaps; further off a crown has a third of that, in bigger cards (world/tiles.ts lod).
 *
 * Each card corner carries the crown's colour, darker the deeper it sits in the crown and towards its
 * underside (light comes in from outside and above), and a normal pointing out of the crown, not out of
 * the card: the light then falls on the crown as a whole, soft, lit on the sun's side.
 *
 * As the leaves fall, cards of bare twigs (a second atlas) take over the crown's outline, so a winter tree is a
 * fine haze of twigs round bowed, tapering limbs rather than a few sticks.
 *
 * Where each kind grows (`treeKind`): in the wood round the Sparrenhof spruces with the odd birch, but for oaks and
 * beeches with a few birches and spruces right round the café (Yoshi's photos); in the
 * other woods mostly broad-leaved trees with birches, poplars and a few spruces; along the roads and fields
 * the tall trees are partly poplars; in the gardens the small trees are partly fruit trees. All from the
 * tree's place, so everyone sees the same tree.
 */

/** The leaf atlas (world/leafCards.ts paints it): its size in pixels, and its four sprays, 2 x 2. */
export const ATLAS = 1024;
export const Spray = { Broad: 0, Birch: 1, Poplar: 2, Spruce: 3 } as const;
export type Spray = (typeof Spray)[keyof typeof Spray];
/** The bare twigs' atlas (world/leafCards.ts twigAtlas), laid out as the leaves': its four sprays, 2 x 2. */
export const Twig = { Broad: 0, Birch: 1, Fruit: 2, Poplar: 3 } as const;

/** The clipped hedges' atlas (world/leafCards.ts hedgeAtlas), laid out as the leaves': two sprigs of beech or hornbeam, one of privet, and a hawthorn's bare twigs. */
export const Sprig = { Beech: 0, Beech2: 1, Privet: 2, Bare: 3 } as const;

/** A spray's square in the atlas: u0, v0 (its corner) and its size, inset two texels so its neighbours don't bleed in. */
export function sprayRect(kind: number): [number, number, number] {
  const inset = 2 / ATLAS;
  return [(kind % 2) / 2 + inset, Math.floor(kind / 2) / 2 + inset, 0.5 - inset * 2];
}

/** The bark picture's halves in u (tools/bark.py): furrowed bark and birch, each once round without the gutters at its sides (32 of 2048). */
export const BARK_U: Record<'bark' | 'birch', [number, number]> = { bark: [1 / 64, 31 / 64], birch: [33 / 64, 63 / 64] };

export const Kind = { Broad: 0, Birch: 1, Poplar: 2, Spruce: 3, Fruit: 4, Magnolia: 5 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];
export const KINDS = 6;
/** Each kind's crown, half its height where its radius is 1. */
export const HEIGHT = [1.15, 1.7, 4, 2.6, 0.75, 0.8];
/** Where the trunk meets the crown (and the trunk's own copy ends), up from the crown's middle in its units. */
export const FORK = [-0.62, -1.0, -3.5, -2.35, -0.42, -0.7];
/** How thick the stem is where it leaves the trunk (radius, in the crown's units): the trunk's copy takes its girth from it (world/surroundings.ts). */
export const TOP = [0.04, 0.042, 0.075, 0.07, 0.058, 0.017];
/** The trunks' shapes: furrowed bark, a poplar's grey, a spruce's red-brown, a birch's white. */
export const TRUNK_OF = [0, 3, 1, 2, 0, 1];
export const TRUNKS = 4;

type V = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

class Parts {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  readonly radii: number[] = [];

  vertex(p: V, n: V, u: number, v: number, c: THREE.Color): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.radii.length) g.setAttribute('woodR', new THREE.Float32BufferAttribute(this.radii, 1));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** A crown's shape for the cards' light and shade: its outward normal at a point, and how deep in it the point lies (0 middle, 1 outside). */
interface Shape {
  normal(p: V): V;
  depth(p: V): number;
}

/** An ellipsoid crown, radius 1 across and `h` up, its normals as an ellipsoid's, flattened a little towards the vertical. */
function ellipsoid(h: number, lift = 0): Shape {
  return {
    normal: (p) => v3(p.x, (p.y - lift) / (h * h), p.z).normalize().lerp(UP, 0.12).normalize(),
    depth: (p) => Math.hypot(p.x, (p.y - lift) / h, p.z),
  };
}

/** A column or cone round the vertical axis: `radius(y)` across at each height. */
function column(h: number, radius: (y: number) => number): Shape {
  return {
    normal: (p) => {
      const out = v3(p.x, 0, p.z);
      if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
      out.normalize();
      // Slanting up where the column narrows upwards; tops face the sky.
      const slope = (radius(p.y - 0.05) - radius(p.y + 0.05)) / 0.1;
      return out.add(v3(0, Math.max(0, slope) * 0.8 + 0.25 + Math.max(0, p.y / h - 0.85) * 3, 0)).normalize();
    },
    depth: (p) => Math.hypot(p.x, p.z) / Math.max(0.05, radius(p.y)),
  };
}

/**
 * One card: a spray from `rect` of the atlas, its foot (where the twig is) at `base`, reaching `length` along
 * `along` and `width` across along `across`. Its corners take the crown's normal and a colour darker with depth.
 */
function card(out: Parts, base: V, along: V, across: V, length: number, width: number, rect: [number, number, number], colour: THREE.Color, shape: Shape, shade: (p: V, depth: number) => number): void {
  const half = across.clone().multiplyScalar(width / 2);
  const tip = along.clone().multiplyScalar(length);
  const corners = [base.clone().sub(half), base.clone().add(half), base.clone().add(half).add(tip), base.clone().sub(half).add(tip)];
  const [u0, v0, s] = rect;
  const uvs = [[u0, v0], [u0 + s, v0], [u0 + s, v0 + s], [u0, v0 + s]];
  const c = new THREE.Color();
  const first = corners.map((p, k) => out.vertex(p, shape.normal(p), uvs[k][0], uvs[k][1], c.copy(colour).multiplyScalar(shade(p, shape.depth(p)))));
  out.idx.push(first[0], first[1], first[2], first[0], first[2], first[3]);
}

/** A tapering branch from a to b, `sides` round, its bark from the bark atlas's `u` half, darker inside the crown. */
function branch(out: Parts, a: V, b: V, r0: number, r1: number, sides: number, u: [number, number], colour: THREE.Color, shade = 1): void {
  const axis = b.clone().sub(a);
  const length = axis.length();
  axis.normalize();
  const side = Math.abs(axis.y) > 0.9 ? v3(1, 0, 0) : UP.clone();
  const x = side.clone().cross(axis).normalize();
  const y = axis.clone().cross(x).normalize();
  const c = colour.clone().multiplyScalar(shade);
  const ring = (centre: V, r: number, v: number) =>
    Array.from({ length: sides + 1 }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      const n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
      return out.vertex(centre.clone().addScaledVector(n, r), n, u[0] + (u[1] - u[0]) * (i / sides), v, c);
    });
  const lo = ring(a, r0, 0);
  const hi = ring(b, r1, length * 3);
  for (let i = 0; i < sides; i++) out.idx.push(lo[i], lo[i + 1], hi[i + 1], lo[i], hi[i + 1], hi[i]);
}

const random = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

/** A unit vector at azimuth `a` and elevation `e` (radians). */
const heading = (a: number, e: number) => v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));

/** A random unit vector. */
const anyway = (rand: () => number) => {
  const y = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  return v3(Math.cos(a) * r, y, Math.sin(a) * r);
};

/** A direction across `along` for a card, turned at random about it. */
const crossing = (along: V, rand: () => number) => {
  const other = Math.abs(along.y) > 0.9 ? v3(1, 0, 0) : UP;
  const x = other.clone().cross(along).normalize();
  const y = along.clone().cross(x).normalize();
  const a = rand() * Math.PI;
  return x.multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)).normalize();
};

/** Wood thinner than this (its radius in the crown's units: some 5 cm on a tall tree) is only ever drawn as thin wood. */
export const FINE = 0.01;
/** And wood thicker than this only as solid wood on the near crowns: it stays a pixel wide as far off as they are drawn. */
const STOUT = 0.035;

/**
 * A crown's wood in two lists of triangles over the same corners: the solid wood and the thin. A branch under a pixel
 * across is blended over what is behind it (world/leafCards.ts barkMaterial), and may leave no depth: with it, the twigs
 * and trees behind it, drawn later, failed against it, and every wood was shot through with lines of bare sky that read
 * as frost. How far off that is goes by a branch's girth, so what lies between FINE and STOUT is in both lists, and the
 * two materials each draw their own part of it. On the far crowns any wood can be that thin.
 */
export function splitWood(whole: THREE.BufferGeometry, far: boolean): { solid: THREE.BufferGeometry | null; fine: THREE.BufferGeometry | null } {
  const r = whole.getAttribute('woodR');
  const index = whole.index;
  if (!r || !index) return { solid: whole, fine: null };
  const solid: number[] = [];
  const fine: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const girth = Math.max(r.getX(a), r.getX(b), r.getX(c));
    if (girth >= FINE) solid.push(a, b, c);
    if (girth < FINE || far || girth < STOUT) fine.push(a, b, c);
  }
  const part = (list: number[]) => {
    if (!list.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [name, at] of Object.entries(whole.attributes)) g.setAttribute(name, at);
    g.setIndex(index.array instanceof Uint32Array ? new THREE.Uint32BufferAttribute(list, 1) : new THREE.Uint16BufferAttribute(list, 1));
    g.boundingSphere = whole.boundingSphere;
    g.boundingBox = whole.boundingBox;
    return g;
  };
  return { solid: part(solid), fine: part(fine) };
}

export interface CardCrown {
  /** The leaf cards */
  cards: THREE.BufferGeometry;
  /** The limbs and twigs inside, in the bark's material (splitWood parts them) */
  branches: THREE.BufferGeometry | null;
  /**
   * The fine bare twigs as cards of their own (world/leafCards.ts twigCardMaterial), on the ends of the branches and
   * all over the crown's outside: shown as the leaves fall, so a bare crown keeps its outline as a haze of twigs.
   * None on a spruce.
   */
  twigs: THREE.BufferGeometry | null;
}

/**
 * The crown's geometry, drawn in towards the top of its trunk where cards reach past its design (1 across, HEIGHT
 * up): the copy's stretch then fits the tree, and the trunk still meets the limbs.
 */
function fitted(leaves: Parts, wood: Parts | null, kind: Kind): CardCrown {
  const fork = FORK[kind];
  let top = 0;
  let side = 0;
  for (let i = 0; i < leaves.pos.length; i += 3) {
    top = Math.max(top, leaves.pos[i + 1]);
    side = Math.max(side, Math.hypot(leaves.pos[i], leaves.pos[i + 2]));
  }
  const k = Math.min(1, (HEIGHT[kind] * 1.04 - fork) / (top - fork), 1.12 / side);
  for (const p of [leaves, wood]) {
    if (!p) continue;
    for (let i = 0; i < p.pos.length; i += 3) {
      p.pos[i] *= k;
      p.pos[i + 1] = fork + (p.pos[i + 1] - fork) * k;
      p.pos[i + 2] *= k;
    }
  }
  return { cards: leaves.geometry(), branches: wood?.geometry() ?? null, twigs: null };
}

const GREEN: Record<Kind, string> = {
  [Kind.Broad]: '#5f7442',
  [Kind.Birch]: '#7d8a48',
  [Kind.Poplar]: '#667a45',
  [Kind.Spruce]: '#37452f',
  [Kind.Fruit]: '#6a7a44',
  [Kind.Magnolia]: '#5e7440',
};
export const BARK: string[] = ['#8f8476', '#a7a49a', '#80614f', '#c6c1b8'];
/** The bare twigs' colour by kind: an oak's, lime's or beech's grey-brown, a birch's purple-brown, a fruit tree's, a poplar's. */
const TWIG: Record<Kind, string> = {
  [Kind.Broad]: '#56504a',
  [Kind.Birch]: '#4f413d',
  [Kind.Poplar]: '#5b5850',
  [Kind.Spruce]: '#56504a',
  [Kind.Fruit]: '#5a5148',
  [Kind.Magnolia]: '#6a655b',
};

/** The light and shade inside a crown: dark deep in it, a little darker underneath; `open` how much light gets in. */
function shading(h: number, open: number) {
  return (p: V, depth: number) => {
    const inner = THREE.MathUtils.smoothstep(depth, 0.25, 1.0);
    const under = THREE.MathUtils.smoothstep(p.y / h, -1.0, 0.6);
    return (open + (1 - open) * inner) * (0.78 + 0.22 * under);
  };
}

/** How a kind's leaves and bare twigs are laid on its wood, near the eye and further off. */
interface Dress {
  h: number;
  shape: Shape;
  /** The wood: the stem first */
  wood: Shoot[];
  /** Its stem's bark, and the thin wood's colour */
  bark: THREE.Color;
  barkU: [number, number];
  /** Wood thinner than this (radius) has the branches' bark, not the stem's (a birch's white stops where the stem does) */
  thin: number;
}

/** The wood as tubes: round where it is thick, three-sided where it is a finger across. `far`: the thick wood only. */
function woodOf(d: Dress, kind: Kind, far: boolean): Parts {
  const out = new Parts();
  const many = d.wood.filter((s) => s.level === 1).length > 12;
  const grey = new THREE.Color(TWIG[kind]).multiplyScalar(1.5); // the bark's picture is darker than the twigs' own
  const shade = shading(d.h, 0.7);
  const c = new THREE.Color();
  const light = (p: V) => shade(p, d.shape.depth(p));
  let n = 0;
  for (const s of d.wood) {
    // The far crown: the stem and the limbs, every other one where there are many, with one bend in each.
    if (far && (s.level > 1 || (s.level === 1 && many && n++ % 2))) continue;
    const own = s.level === 0 || d.barkU !== BARK_U.birch;
    const sides = far ? (s.level === 0 ? 4 : 3) : s.level === 0 ? 7 : s.level === 1 ? (many ? 4 : 5) : 3;
    const last = s.points.length - 1;
    const keep = !far ? null : s.level === 0 ? [0, last >> 2, last >> 1, last] : [0, last >> 1, last];
    const line = keep ? { ...s, points: keep.map((i) => s.points[i]), radii: keep.map((i) => s.radii[i]) } : s;
    tube(out, line, sides, own ? d.barkU : BARK_U.bark, (p, r) =>
      c.copy(own ? d.bark : grey).lerp(grey, own ? THREE.MathUtils.smoothstep(d.thin - r, 0, d.thin * 0.7) : 1)
        // The foot of the stem as light as the trunk under it, so the two meet without a step.
        .multiplyScalar(s.level === 0 ? THREE.MathUtils.lerp(1, light(p), THREE.MathUtils.smoothstep(p.y, d.wood[0].points[0].y, d.wood[0].points[0].y + 0.5)) : light(p)));
  }
  return out;
}

/** The skeletons, kept: the near and the far crown of a shape are dressed from the same one. */
const grown = new Map<string, Dress>();
function grownOnce(key: string, make: () => Dress): Dress {
  let d = grown.get(key);
  if (!d) grown.set(key, (d = make()));
  return d;
}

/**
 * Sprays of bare twigs along a shoot, each rooted on it and running on the way it runs: `at` the places (0 foot, 1 tip),
 * `size` across; `lean` how far they turn out of the crown, `hang` down to the ground.
 */
function twigsOn(out: Parts, s: Shoot, at: number[], size: number, kind: Kind, rect: [number, number, number], d: Dress, rand: () => number, lean: number, spread: number, hang = 0, slim = 1): void {
  const tone = new THREE.Color(TWIG[kind]);
  const shade = shading(d.h, 0.75);
  for (const t of at) {
    const { at: p, dir } = onShoot(s, t);
    const along = dir.clone().addScaledVector(d.shape.normal(p), lean).add(anyway(rand).multiplyScalar(t >= 0.99 ? spread * 0.4 : spread));
    if (hang) along.normalize().multiplyScalar(1 - hang).addScaledVector(UP, -hang);
    along.normalize();
    const k = size * (0.8 + rand() * 0.4);
    // Its foot a little back along the twig: the picture starts with bare wood there.
    card(out, p.clone().addScaledVector(along, -k * 0.04), along, crossing(along, rand), k, k * slim, rect, tone.clone().multiplyScalar(0.86 + rand() * 0.28), d.shape, shade);
  }
}

/**
 * A broad-leaved crown (oak, lime, beech) or a fruit tree's: limbs off a stem that runs on into the crown, branches off
 * those and branchlets to the crown's lumpy outline (world/treeSkeleton.ts), with sprays of fine twigs on them all, seen
 * as the leaves fall, and leaf cards in clumps at their ends. Two or three shapes: an oak's, wide on crooked limbs; a
 * lime's or a beech's, its limbs steeper and straighter.
 */
function broadCrown(seed: number, far: boolean, kind: typeof Kind.Broad | typeof Kind.Fruit, variant: number): CardCrown {
  const h = HEIGHT[kind];
  const fruit = kind === Kind.Fruit;
  const d = grownOnce(`${kind}|${variant}`, () => {
    const rand = random(seed);
    const phase = rand() * Math.PI * 2;
    const lobes = Array.from({ length: 8 }, (_, i) => heading(phase + i * 2.39996, -0.3 + rand() * 1.5));
    const e = v3();
    // The crown's outline: an ellipsoid with lumps where the limbs are, flatter underneath.
    const g: Growth = {
      rand,
      inside: (p) => {
        e.set(p.x, p.y / h, p.z);
        const l = e.length();
        if (l < 1e-4) return true;
        e.divideScalar(l);
        let r = 0.66;
        for (const q of lobes) r += 0.17 * Math.pow(Math.max(0, e.dot(q)), 6);
        return l <= r * (1 - 0.25 * Math.max(0, -e.y));
      },
    };
    const upright = variant === 1; // a beech or a lime: limbs climbing
    const wild = fruit ? 0.26 : upright ? 0.1 : 0.2;
    const foot = v3(0, FORK[kind] - 0.05, 0);
    const stem = shoot(g, foot, v3(0, 1, 0), fruit ? 0.75 : upright ? 1.55 : 1.3, TOP[kind], 0.007, 7, wild * 0.75, 0.06, 0);
    const limbs = fork(g, stem, {
      count: fruit ? 6 : upright ? 9 : 7, from: fruit ? 0.1 : 0.05, angle: fruit ? [1.15, 0.7] : upright ? [0.72, 0.4] : [1.12, 0.55], length: fruit ? [0.95, 0.5] : [1.15, 0.5],
      steps: 6, wander: wild, tropism: fruit ? 0.05 : 0.07, thick: 0.66, tip: 0.006, fill: 1, flat: fruit ? 0.1 : 0,
    });
    const branches = [...limbs.flatMap((s) => fork(g, s, {
      count: fruit ? 6 : 6, from: 0.2, angle: [0.95, 0.5], length: [0.55, 0.26], steps: 4, wander: wild * 1.15, tropism: 0.035, thick: 0.6, tip: 0.0032, fill: 1, flat: 0.15,
    })), ...fork(g, stem, { count: 4, from: 0.55, angle: [0.8, 0.4], length: [0.4, 0.2], steps: 4, wander: wild, tropism: 0.04, thick: 0.5, tip: 0.0032, fill: 1 }).map((s) => ({ ...s, level: 2 }))];
    const ends = branches.flatMap((s) => fork(g, s, { count: 4, from: 0.22, angle: [0.85, 0.45], length: [0.27, 0.14], steps: 1, wander: wild * 1.3, tropism: 0.03, thick: 0.6, tip: 0.0012, fill: 1.1 }));
    return { h, shape: ellipsoid(h), wood: [stem, ...limbs, ...branches, ...ends], bark: new THREE.Color(BARK[TRUNK_OF[kind]]), barkU: BARK_U.bark, thin: 0.022 };
  });
  const rand = random(seed + 7);
  const shape = d.shape;
  const shade = shading(h, 0.35);
  const leaves = new Parts();
  const twigs = new Parts();
  const rect = sprayRect(Spray.Broad);
  const twigRect = sprayRect(fruit ? Twig.Fruit : Twig.Broad);
  const green = new THREE.Color(GREEN[kind]);
  const size = far ? 0.6 : 0.38;
  const clump = (at: V, n: number) => {
    for (let i = 0; i < n; i++) {
      const base = at.clone().add(anyway(rand).multiplyScalar(size * 0.4)).multiplyScalar(0.96);
      const along = shape.normal(base).multiplyScalar(0.8).add(anyway(rand).multiplyScalar(0.55)).add(v3(0, 0.25, 0)).normalize();
      const s = size * (0.8 + rand() * 0.4);
      card(leaves, base.addScaledVector(along, -s * (far ? 0.8 : 0.3)), along, crossing(along, rand), s, s, rect, green.clone().multiplyScalar(0.88 + rand() * 0.24), shape, shade);
    }
  };
  for (const s of d.wood) {
    const tip = s.points[s.points.length - 1];
    if (s.level === 3) {
      if (far) continue;
      twigsOn(twigs, s, [rand() < 0.5 ? 1 : 0.7], fruit ? 0.36 : 0.33, kind, twigRect, d, rand, 0.2, 0.35);
      clump(tip, rand() < 0.6 ? 2 : 1);
    } else if (s.level === 2) {
      twigsOn(twigs, s, far ? [0.4, 0.95] : [1], far ? 0.46 : 0.34, kind, twigRect, d, rand, 0.25, 0.4);
      clump(tip, far ? 2 : 1);
      if (far) clump(onShoot(s, 0.45).at, 1);
    } else twigsOn(twigs, s, [1], far ? 0.5 : 0.36, kind, twigRect, d, rand, 0.1, 0.2);
  }
  return { cards: leaves.geometry(), branches: woodOf(d, kind, far).geometry(), twigs: twigs.geometry() };
}

/**
 * A birch: a white stem to the top, thin dark branches climbing from it and arching out, long fine whips hanging from
 * their outer halves, with small leaves or bare and purple-brown.
 */
function birchCrown(seed: number, far: boolean): CardCrown {
  const kind = Kind.Birch;
  const h = HEIGHT[kind];
  const d = grownOnce(`${kind}`, () => {
    const rand = random(seed);
    const g: Growth = { rand, inside: (p) => Math.hypot(p.x / 0.8, (p.y + 0.08) / (h * 0.94), p.z / 0.8) <= 1 };
    const stem = shoot(g, v3(0, FORK[kind] - 0.08, 0), v3(0, 1, 0), h * 1.5, TOP[kind], 0.005, 9, 0.07, 0.08, 0);
    const limbs = fork(g, stem, { count: 24, from: 0.06, angle: [0.95, 0.5], length: [0.85, 0.3], steps: 5, wander: 0.09, tropism: 0.02, thick: 0.4, tip: 0.0035, fill: 1 });
    const branches = limbs.flatMap((s) => fork(g, s, { count: 3, from: 0.35, angle: [0.7, 0.5], length: [0.36, 0.22], steps: 2, wander: 0.12, tropism: -0.14, thick: 0.6, tip: 0.0018, fill: 1.1 }));
    return { h, shape: ellipsoid(h, 0.1), wood: [stem, ...limbs, ...branches], bark: new THREE.Color(BARK[3]), barkU: BARK_U.birch, thin: 0.013 };
  });
  const rand = random(seed + 7);
  const shape = d.shape;
  const shade = shading(h, 0.45);
  const leaves = new Parts();
  const twigs = new Parts();
  const rect = sprayRect(Spray.Birch);
  const twigRect = sprayRect(Twig.Birch);
  const green = new THREE.Color(GREEN[kind]);
  const size = far ? 0.56 : 0.34;
  const hung = (at: V) => {
    const along = v3(0, -0.85, 0).addScaledVector(shape.normal(at), 0.4).add(anyway(rand).multiplyScalar(0.2)).normalize();
    const s = size * (0.85 + rand() * 0.35);
    // Hung from the top: its foot (the twig's start) up, the card running down from it.
    card(leaves, at, along, crossing(along, rand), s * 1.15, s * 0.85, rect, green.clone().multiplyScalar(0.9 + rand() * 0.2), shape, shade);
  };
  for (const s of d.wood) {
    if (s.level === 0) {
      twigsOn(twigs, s, [0.9, 0.96, 1], far ? 0.4 : 0.32, kind, twigRect, d, rand, 0.1, 0.3, 0, 0.7);
      for (const t of [0.8, 0.9, 1]) hung(onShoot(s, t).at.add(v3(0, size * 0.5, 0)));
    } else if (s.level === 1) {
      twigsOn(twigs, s, far ? [0.3, 0.55, 0.8, 1] : [0.5, 0.75, 1], far ? 0.44 : 0.4, kind, twigRect, d, rand, 0.15, 0.25, far ? 0.6 : 0.5, 0.8);
      for (const t of far ? [0.6, 1] : [0.35, 0.6, 0.85]) hung(onShoot(s, t).at);
    } else {
      if (far) continue;
      twigsOn(twigs, s, rand() < 0.6 ? [0.4, 1] : [0.8], 0.38, kind, twigRect, d, rand, 0.1, 0.25, 0.6, 0.75);
      for (const t of [0.3, 0.75]) hung(onShoot(s, t).at);
      if (rand() < 0.5) hung(s.points[s.points.length - 1]);
    }
  }
  return { cards: leaves.geometry(), branches: woodOf(d, kind, far).geometry(), twigs: twigs.geometry() };
}

/**
 * A magnolia: a handful of smooth grey limbs out of one short foot, leaning out from low down and rising, wider than it is
 * high. Its wood is sparse and thick to the end, every shoot turning up like the arm of a candlestick with a fat bud on it,
 * which stays all winter: real wood near the eye, with few cards of fine twigs. Its leaves are large.
 */
const SMOOTH: [number, number] = [36 / 64, 52 / 64]; // its bark: the pale even half of the bark's picture, in its own colour
function magnoliaCrown(seed: number, far: boolean): CardCrown {
  const kind = Kind.Magnolia;
  const h = HEIGHT[kind];
  const d = grownOnce(`${kind}`, () => {
    const rand = random(seed);
    // Broad from low down, a flat dome on top.
    const g: Growth = { rand, inside: (p) => Math.pow(Math.hypot(p.x, p.z) / 0.96, 2.2) + Math.pow(Math.abs(p.y) / h, 3) <= 1 };
    const stem = shoot(g, v3(0, FORK[kind] - 0.12, 0), v3(0.05, 1, 0.02), 0.26, 0.0225, 0.017, 3, 0.05, 0.05, 0); // thicker than its trunk, which stands inside it
    const limbs = fork(g, stem, { count: 7, from: 0.36, angle: [1.15, 0.3], length: [1.3, 1.3], steps: 8, wander: 0.24, tropism: 0.06, thick: 0.56, tip: 0.0024, fill: 1.02 });
    const branches = limbs.flatMap((s) => fork(g, s, { count: 6, from: 0.16, angle: [1.0, 0.5], length: [0.62, 0.28], steps: 4, wander: 0.27, tropism: 0.08, thick: 0.56, tip: 0.0021, fill: 1.03 }));
    const ends = branches.flatMap((s) => fork(g, s, { count: 5, from: 0.22, angle: [0.95, 0.5], length: [0.3, 0.16], steps: 2, wander: 0.17, tropism: 0.22, thick: 0.6, tip: 0.0014, fill: 1.06 }));
    const small = ends.flatMap((s) => fork(g, s, { count: rand() < 0.35 ? 2 : 1, from: 0.3, angle: [0.9, 0.6], length: [0.11, 0.07], steps: 1, wander: 0.1, tropism: 0.4, thick: 0.75, tip: 0.0012, fill: 1.2 }));
    // The buds: a shoot's last finger's length swells and comes to a point.
    for (const s of [...limbs, ...branches, ...ends, ...small]) {
      const n = s.points.length;
      const way = s.points[n - 1].clone().sub(s.points[n - 2]).normalize();
      const at = s.points[n - 1].clone();
      const size = 0.75 + rand() * 0.5;
      s.points.push(at.clone().addScaledVector(way, 0.0045 * size), at.clone().addScaledVector(way, 0.0125 * size));
      s.radii.push(0.0025 * size, 0.0003);
    }
    return { h, shape: ellipsoid(h), wood: [stem, ...limbs, ...branches, ...ends, ...small], bark: new THREE.Color('#847c6e'), barkU: SMOOTH, thin: 0.006 };
  });
  const rand = random(seed + 7);
  const shape = d.shape;
  const shade = shading(h, 0.4);
  const leaves = new Parts();
  const twigs = new Parts();
  const rect = sprayRect(Spray.Broad);
  const twigRect = sprayRect(Twig.Broad);
  const green = new THREE.Color(GREEN[kind]);
  const size = far ? 0.6 : 0.36;
  const clump = (at: V, n: number) => {
    for (let i = 0; i < n; i++) {
      const base = at.clone().add(anyway(rand).multiplyScalar(size * 0.35)).multiplyScalar(0.97);
      base.y = Math.max(base.y, -0.6 * h); // none in the grass
      const along = shape.normal(base).multiplyScalar(0.7).add(anyway(rand).multiplyScalar(0.55)).add(v3(0, 0.2, 0)).normalize();
      const s = size * (0.8 + rand() * 0.4);
      card(leaves, base.addScaledVector(along, -s * (far ? 0.75 : 0.45)), along, crossing(along, rand), s, s, rect, green.clone().multiplyScalar(0.86 + rand() * 0.28), shape, shade);
    }
  };
  for (const s of d.wood) {
    const tip = s.points[s.points.length - 1];
    if (s.level === 2) {
      twigsOn(twigs, s, far ? [0.35, 0.95] : [0.62, 1], far ? 0.42 : 0.13, kind, twigRect, d, rand, 0.2, 0.3);
      clump(tip, far ? 2 : 1);
      clump(onShoot(s, 0.5).at, 1);
    } else if (s.level === 3 && !far) clump(tip, 1);
  }
  return { cards: leaves.geometry(), branches: woodOf(d, kind, far).geometry(), twigs: twigs.geometry() };
}

/** A Lombardy poplar: a straight stem to the top, branches all the way up it, steep and close along it, each with its own: a narrow column, bare a broom. */
function poplarCrown(seed: number, far: boolean): CardCrown {
  const kind = Kind.Poplar;
  const h = HEIGHT[kind];
  const radius = (y: number) => {
    const t = THREE.MathUtils.clamp(y / h, -1, 1);
    return Math.sqrt(Math.max(0, 1 - t * t)) * (1.05 - 0.3 * t) * 0.95 + 0.05;
  };
  const d = grownOnce(`${kind}`, () => {
    const rand = random(seed);
    const g: Growth = { rand, inside: (p) => Math.abs(p.y) < h * 0.97 && Math.hypot(p.x, p.z) < radius(p.y) * 0.78 };
    const stem = shoot(g, v3(0, FORK[kind] - 0.1, 0), v3(0, 1, 0), h * 1.8, TOP[kind], 0.008, 10, 0.02, 0.08, 0);
    const limbs = fork(g, stem, { count: 38, from: 0.01, angle: [0.62, 0.4], length: [2.1, 0.7], steps: 5, wander: 0.07, tropism: 0.13, thick: 0.42, tip: 0.006, fill: 1.6 });
    const branches = limbs.flatMap((s) => fork(g, s, { count: 3, from: 0.25, angle: [0.5, 0.35], length: [0.8, 0.45], steps: 2, wander: 0.1, tropism: 0.12, thick: 0.6, tip: 0.003, fill: 1.3 }));
    return { h, shape: column(h, radius), wood: [stem, ...limbs, ...branches], bark: new THREE.Color(BARK[TRUNK_OF[kind]]), barkU: BARK_U.bark, thin: 0.03 };
  });
  const rand = random(seed + 7);
  const shape = d.shape;
  const shade = shading(h, 0.4);
  const leaves = new Parts();
  const twigs = new Parts();
  const rect = sprayRect(Spray.Poplar);
  const twigRect = sprayRect(Twig.Poplar);
  const green = new THREE.Color(GREEN[kind]);
  const size = far ? 0.95 : 0.55;
  const upright = (at: V) => {
    const along = v3(0, 0.85, 0).addScaledVector(shape.normal(at), 0.45).add(anyway(rand).multiplyScalar(0.25)).normalize();
    const s = size * (0.8 + rand() * 0.4);
    card(leaves, at.addScaledVector(along, -s * (far ? 0.6 : 0.3)), along, crossing(along, rand), s * 1.1, s * 0.85, rect, green.clone().multiplyScalar(0.88 + rand() * 0.24), shape, shade);
  };
  for (const s of d.wood) {
    if (s.level === 0) {
      twigsOn(twigs, s, [0.93, 1], 0.6, kind, twigRect, d, rand, 0.05, 0.15, 0, 0.7);
      upright(onShoot(s, 0.97).at);
    } else if (s.level === 1) {
      twigsOn(twigs, s, far ? [0.45, 0.95] : [0.7, 1], far ? 0.85 : 0.65, kind, twigRect, d, rand, 0.1, 0.15, 0, 0.75);
      for (const t of far ? [0.4, 0.75, 1] : [0.3, 0.55, 0.8, 1]) upright(onShoot(s, t).at);
    } else if (!far) {
      twigsOn(twigs, s, [0.8], 0.6, kind, twigRect, d, rand, 0.1, 0.2, 0, 0.75);
      upright(onShoot(s, 0.9).at);
      if (rand() < 0.4) upright(onShoot(s, 0.3).at);
    }
  }
  return { cards: leaves.geometry(), branches: woodOf(d, kind, far).geometry(), twigs: twigs.geometry() };
}

/**
 * A spruce: a stem to the tip and tiers of branches round it, longest at the bottom. Each branch carries its
 * fronds laid out flat along it, and a curtain of hanging shoots below them (from the side, a spruce's branches
 * look like that: a shelf with a fringe).
 */
function spruceCrown(seed: number, far: boolean): CardCrown {
  const rand = random(seed);
  const h = HEIGHT[Kind.Spruce];
  const radius = (y: number) => Math.pow(THREE.MathUtils.clamp((h - y) / (2 * h), 0, 1), 0.85);
  const shape = column(h, radius);
  const shade = shading(h, 0.3);
  const leaves = new Parts();
  const wood = far ? null : new Parts();
  const rect = sprayRect(Spray.Spruce);
  const green = new THREE.Color(GREEN[Kind.Spruce]);
  const bark = new THREE.Color(BARK[TRUNK_OF[Kind.Spruce]]);
  const foot = v3(0, FORK[Kind.Spruce] - 0.3, 0);
  wood && branch(wood, foot, v3(0, h, 0), 0.07, 0.008, 5, BARK_U.bark, bark, 0.75);
  // The leading shoot at the tip: two fronds crossed upright.
  for (const a of [0, Math.PI / 2]) {
    const across = v3(Math.cos(a), 0, Math.sin(a));
    card(leaves, v3(0, h * 0.62, 0), UP, across, h * 0.4, 0.42, rect, green, shape, shading(h, 0.3));
  }
  const tiers = far ? 12 : 22;
  const per = far ? 5 : 6;
  for (let i = 0; i < tiers; i++) {
    const y = -h + 0.05 + (i / tiers) * h * 1.92;
    const r = radius(y);
    for (let k = 0; k < per; k++) {
      const a = i * 2.39996 + (k / per) * Math.PI * 2 + rand() * 0.5;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const length = r * (0.8 + rand() * 0.34); // uneven: a spruce isn't turned on a lathe
      const droop = -0.15 - rand() * 0.15;
      const from = v3(0, y, 0);
      const end = from.clone().add(heading(a, droop).multiplyScalar(length));
      end.y += length * 0.12; // the tips turn up again
      // Every third tier's branches: inside the fronds the rest don't show.
      wood && i % 3 === 0 && branch(wood, from, end, 0.018, 0.004, 3, BARK_U.bark, bark, 0.65);
      const tangent = v3(-out.z, 0, out.x);
      const pieces = far ? 1 : Math.max(1, Math.round(length / 0.33));
      const step = length / pieces;
      for (let j = 0; j < pieces; j++) {
        const base = from.clone().lerp(end, j / pieces).addScaledVector(out, -step * 0.15);
        const along = end.clone().sub(from).normalize();
        const bank = tangent.clone().addScaledVector(UP, (rand() - 0.5) * 0.5).normalize();
        const s = step * 1.55;
        const tone = green.clone().multiplyScalar(0.88 + rand() * 0.24);
        card(leaves, base, along, bank, s, s * 0.95, rect, tone, shape, shade);
        // The hanging fringe under the shelf.
        if (!far || j === 0) {
          const hang = v3(0, -1, 0).addScaledVector(out, 0.35).normalize();
          const hb = base.clone().addScaledVector(along, s * 0.5);
          card(leaves, hb.addScaledVector(hang, -s * 0.1), hang, tangent, s * 0.7, s * 0.95, rect, tone.clone().multiplyScalar(0.85), shape, shade);
        }
      }
    }
  }
  return fitted(leaves, wood, Kind.Spruce);
}

/** A crown of a kind: `variant` picks one of the broad-leaved shapes; `far` the lighter version for further off. */
export function cardCrown(kind: Kind, variant: number, far: boolean): CardCrown {
  const seed = 1000 + kind * 7919 + variant * 104729;
  if (kind === Kind.Broad || kind === Kind.Fruit) return broadCrown(seed, far, kind, variant);
  if (kind === Kind.Birch) return birchCrown(seed, far);
  if (kind === Kind.Magnolia) return magnoliaCrown(seed, far);
  if (kind === Kind.Poplar) return poplarCrown(seed, far);
  return spruceCrown(seed, far);
}

/** A columnar conifer's height in its own units (its radius 1): the copy's stretch is its radius across and height / COLUMN_HEIGHT up. */
export const COLUMN_HEIGHT = 7;

/**
 * A columnar conifer (Leyland cypress, thuja) of the front gardens, from its foot (0) to its tip (COLUMN_HEIGHT): a
 * narrow cone, broadest a fifth of the way up, thick with small upright fronds all over, darker inside. No trunk: the
 * models keep their own short one at the foot. Inside the fronds stands a dark closed cone: such a tree is so dense that
 * no daylight comes through it, and with the sky between its fronds it read as a green flame.
 */
export function columnConifer(seed = 77): THREE.BufferGeometry {
  const rand = random(seed);
  const h = COLUMN_HEIGHT;
  // The street models' cones (tools/molenhoek.py conifer): their radius at each height, as a share of the widest.
  const profile = [[0, 0.75], [0.06, 0.9], [0.18, 1.0], [0.45, 0.85], [0.72, 0.55], [0.92, 0.22], [1, 0.02]];
  const radius = (y: number) => {
    const t = THREE.MathUtils.clamp(y / h, 0, 1);
    for (let i = 1; i < profile.length; i++) {
      if (t <= profile[i][0]) {
        const [t0, r0] = profile[i - 1];
        const [t1, r1] = profile[i];
        return r0 + ((r1 - r0) * (t - t0)) / (t1 - t0);
      }
    }
    return 0.02;
  };
  const shape = column(h, (y) => radius(y));
  const shade = (p: V, depth: number) => (0.3 + 0.7 * THREE.MathUtils.smoothstep(depth, 0.2, 1.0)) * (0.8 + 0.2 * THREE.MathUtils.smoothstep(p.y / h, 0, 0.7));
  const leaves = new Parts();
  const rect = sprayRect(Spray.Spruce);
  const green = new THREE.Color('#46532f');
  // Its closed inside, all of it one solid spot of the picture (the frond's own stem).
  const solid: [number, number] = [rect[0] + rect[2] * 0.5, rect[1] + rect[2] * 0.06];
  const rings: number[][] = [];
  for (let i = 0; i <= 7; i++) {
    const y = 0.1 + (i / 7) * (h - 0.9);
    rings.push(Array.from({ length: 7 }, (_, k) => {
      const a = ((k + (i % 2) / 2) / 7) * Math.PI * 2;
      const r = radius(y) * (0.6 + rand() * 0.14);
      const p = v3(Math.cos(a) * r, y, Math.sin(a) * r);
      return leaves.vertex(p, shape.normal(p), solid[0], solid[1], green.clone().multiplyScalar(0.5));
    }));
  }
  for (let i = 0; i < 7; i++) {
    for (let k = 0; k < 7; k++) {
      const [a, b, c, d] = [rings[i][k], rings[i][(k + 1) % 7], rings[i + 1][k], rings[i + 1][(k + 1) % 7]];
      leaves.idx.push(...(i % 2 ? [a, d, b, a, c, d] : [a, c, b, b, c, d]));
    }
  }
  // Small fronds, each its own way out and up; how far they stand out goes up and down round the tree, as branches do.
  for (let y = 0.16; y < h - 0.2; y += 0.15) {
    const r = radius(y);
    const around = Math.max(4, Math.round(r * 10));
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2 + y * 2.39996 + rand() * 0.5;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      const base = out.clone().multiplyScalar(r * (0.5 + 0.1 * Math.sin(a * 3 + y * 1.7) + rand() * 0.16)).setY(y - 0.16);
      const along = UP.clone().multiplyScalar(0.75).addScaledVector(out, 0.35 + rand() * 0.5).add(anyway(rand).multiplyScalar(0.3)).normalize();
      const s = Math.max(0.26, 0.56 * Math.min(1, r + 0.3)) * (0.75 + rand() * 0.5);
      card(leaves, base, along, crossing(along, rand), s, s * 0.8, rect, green.clone().multiplyScalar(0.8 + rand() * 0.4), shape, shade);
    }
  }
  // The tip.
  for (const a of [0, Math.PI / 2]) card(leaves, v3(0, h * 0.86, 0), UP, v3(Math.cos(a), 0, Math.sin(a)), h * 0.15, 0.4, rect, green, shape, shade);
  return leaves.geometry();
}

/**
 * A bush of the woods' undergrowth (bramble, holly, hazel, young beech) as leaf cards: 1 across, `height` high from
 * the ground, sprays standing out of a low dome, darker inside and underneath. Grey: each copy takes its colour.
 */
export function bushCards(height: number, n: number, seed: number): THREE.BufferGeometry {
  const rand = random(seed);
  const shape: Shape = {
    normal: (p) => v3(p.x, (p.y - height * 0.35) / (height * height * 4), p.z).normalize().lerp(UP, 0.3).normalize(),
    depth: (p) => Math.hypot(p.x / 0.5, (p.y - height * 0.45) / (height * 0.55), p.z / 0.5),
  };
  const shade = (p: V, depth: number) => (0.35 + 0.65 * THREE.MathUtils.smoothstep(depth, 0.1, 1.0)) * (0.7 + 0.3 * THREE.MathUtils.smoothstep(p.y / height, 0, 0.8));
  const leaves = new Parts();
  const rect = sprayRect(Spray.Broad);
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < n; i++) {
    // A foot inside the dome, the spray reaching out of it and up.
    const d = anyway(rand);
    d.y = Math.abs(d.y) * 0.9 + 0.1;
    d.normalize();
    const base = v3(d.x * 0.28 * rand(), height * (0.05 + 0.5 * d.y * rand()), d.z * 0.28 * rand());
    const along = v3(d.x, d.y * 1.2 + 0.3, d.z).add(anyway(rand).multiplyScalar(0.3)).normalize();
    const s = (0.35 + 0.25 * rand()) * Math.min(1, 0.5 + height);
    card(leaves, base, along, crossing(along, rand), s, s * 0.9, rect, white.clone().multiplyScalar(0.85 + rand() * 0.3), shape, shade);
  }
  return leaves.geometry();
}

/** How many shapes each kind has (the broad-leaved trees three, so neighbours differ). */
export const VARIANTS = [3, 1, 1, 1, 1, 1];

/**
 * A trunk of a kind, 1 high, from the ground to where it meets the crown: 0.1 across at its flared foot, 0.065
 * at its top, a little bent (a spruce's and a poplar's straight). Its bark repeats up it (world/leafCards.ts).
 * `near`: the one in the tiles round the eye, rounder, not quite round, its foot spreading into the ground in roots.
 */
export function cardTrunk(shape: number, near = false): THREE.BufferGeometry {
  const out = new Parts();
  const birch = shape === 3;
  const straight = shape === 1 || shape === 2;
  const sides = near ? 20 : 8;
  // Up it, closer together at the foot; the near one starts a little under the ground (on a slope one side shows).
  const rows = near ? [-0.03, 0, 0.012, 0.028, 0.05, 0.08, 0.13, 0.22, 0.4, 0.6, 0.8, 1] : [0, 1 / 6, 1 / 3, 1 / 2, 2 / 3, 5 / 6, 1];
  const colour = new THREE.Color(BARK[shape]);
  const u = birch ? BARK_U.birch : BARK_U.bark;
  const c = new THREE.Color();
  const roots = birch ? 0.18 : straight ? 0.35 : 0.75; // how far they reach, as a share of the trunk
  const at = (y: number, a: number): V => {
    let r = (0.1 - 0.035 * y) * (1 + 0.35 * Math.pow(1 - Math.max(0, y), 8));
    if (near) {
      const root = Math.pow(0.5 + 0.5 * Math.cos(5 * a + 0.9 * Math.sin(a + shape) + shape), 1.6);
      const low = Math.exp(-Math.max(0, y) / 0.035);
      const mid = Math.exp(-Math.max(0, y) / 0.16);
      r *= 1 + roots * root * (0.75 * low + 0.2 * mid) + 0.035 * (1 - y) * (Math.cos(2 * a + 1 + 2 * y) + 0.7 * Math.cos(3 * a + 2 - 3 * y));
    }
    const bend = straight ? 0 : 0.045 * Math.sin(y * Math.PI) * y; // back under the crown's stem at its top
    return v3(Math.cos(a) * r + bend, y, Math.sin(a) * r);
  };
  const rings = rows.map((y) => {
    // A birch's foot is dark and cracked (its black bark: world/leafCards.ts BIRCH_MARKS); any trunk is a little darker at the bottom (splashed, mossy).
    const foot = birch ? 0.7 + 0.3 * THREE.MathUtils.smoothstep(y, 0.02, 0.12) : 0.8 + 0.2 * THREE.MathUtils.smoothstep(y, 0, 0.15);
    c.copy(colour).multiplyScalar(foot);
    return Array.from({ length: sides + 1 }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      let n = v3(Math.cos(a), 0.04, Math.sin(a)).normalize();
      if (near) {
        const e = 0.004;
        n = at(Math.min(1, y + e), a).sub(at(y - e, a)).cross(at(y, a + 0.05).sub(at(y, a - 0.05))).normalize();
        // The trunk is stretched up several times over: the slope the foot has in the world, not in this squat copy of it.
        n.y *= 0.5;
        n.normalize();
      }
      return out.vertex(at(y, a), n, u[0] + (u[1] - u[0]) * (i / sides), y, c);
    });
  });
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < sides; i++) out.idx.push(rings[j][i], rings[j + 1][i], rings[j + 1][i + 1], rings[j][i], rings[j + 1][i + 1], rings[j][i + 1]);
  }
  return out.geometry();
}

/** A tree from the open data: where it stands, its height and crown radius (metres). */
export interface TreeSpot {
  x: number;
  z: number;
  h: number;
  r: number;
  /** Its kind when the data chooses it (a model's own trees, e.g. home 4's young birches), else by place */
  k?: number;
}

/** A number 0 to 1 from the tree's place and `n`, the same every time. */
export function spotHash(x: number, z: number, n: number): number {
  const v = Math.sin(x * (12.9898 + n) + z * (78.233 - n)) * 43758.5453;
  return v - Math.floor(v);
}

/** The Sparrenhof's wood: within this many metres of the café its trees are spruces. */
export const SPRUCE_WOOD: [number, number, number] = [638, 942, 320];
/**
 * Except right round the café, where Yoshi's photos (5 Nov 2026) show tall oaks and beeches with a few dark conifers:
 * within this many metres of the café's middle the wood is broad-leaved (BROAD_SHARE), fading into the spruces over
 * the last 40 m or so.
 */
export const CAFE_WOOD: [number, number, number] = [668, 957, 100];
/** The spruces' share of the trees there: in the Sparrenhof's wood and in the broad-leaved part round the café. */
const SPRUCE_SHARE = 0.86;
const CAFE_SPRUCE_SHARE = 0.15;

/** How far into the broad-leaved part round the café (x, z) is: 1 inside, 0 outside, a fade between. */
function cafeWood(x: number, z: number): number {
  return THREE.MathUtils.smoothstep(CAFE_WOOD[2] + 15 - Math.hypot(x - CAFE_WOOD[0], z - CAFE_WOOD[1]), 0, 40);
}

/**
 * The share of spruces among a wood's trees at a point, as GLSL (`p` a vec2 of x and z): for the woods' floor and the
 * light under the crowns (world/forestFloor.ts, groundShade.ts, duskShade.ts, grassTufts.ts), matching treeKind.
 */
export function spruceShareGlsl(p: string): string {
  const f = (v: number) => v.toFixed(1);
  const wood = `smoothstep(${f(SPRUCE_WOOD[2] + 10)}, ${f(SPRUCE_WOOD[2] - 40)}, distance(${p}, vec2(${f(SPRUCE_WOOD[0])}, ${f(SPRUCE_WOOD[1])})))`;
  const cafe = `smoothstep(0.0, 40.0, ${f(CAFE_WOOD[2] + 15)} - distance(${p}, vec2(${f(CAFE_WOOD[0])}, ${f(CAFE_WOOD[1])})))`;
  return `(${wood} * mix(${SPRUCE_SHARE.toFixed(2)}, ${CAFE_SPRUCE_SHARE.toFixed(2)}, ${cafe}))`;
}

/** Which kind a tree is: `wood` if it stands in a wood of the open data. */
export function treeKind(t: TreeSpot, wood: boolean): Kind {
  if (t.k !== undefined && t.k >= 0 && t.k < KINDS) return t.k as Kind;
  const roll = spotHash(t.x, t.z, 11);
  if (wood && Math.hypot(t.x - SPRUCE_WOOD[0], t.z - SPRUCE_WOOD[1]) < SPRUCE_WOOD[2]) {
    // Round the café about 70 % broad-leaved, 15 % birch, 15 % spruce; the rest of the wood spruces with the odd birch.
    if (spotHash(t.x, t.z, 13) < cafeWood(t.x, t.z)) return roll < 0.7 ? Kind.Broad : roll < 0.85 ? Kind.Birch : Kind.Spruce;
    return roll < SPRUCE_SHARE ? Kind.Spruce : roll < 0.95 ? Kind.Birch : Kind.Broad;
  }
  if (wood) return roll < 0.68 ? Kind.Broad : roll < 0.82 ? Kind.Birch : roll < 0.92 ? Kind.Poplar : Kind.Spruce;
  if (t.h >= 16) return roll < 0.3 ? Kind.Poplar : Kind.Broad;
  if (t.h >= 7.5) return roll < 0.2 ? Kind.Birch : roll < 0.3 ? Kind.Spruce : Kind.Broad;
  return roll < 0.45 ? Kind.Fruit : roll < 0.6 ? Kind.Birch : Kind.Broad;
}

/**
 * Where a tree's crown sits and how big it is, in metres: its middle's height over the tree's foot, its radius
 * across and its half-height (the copy's stretch: the radius across, and the half-height over the kind's
 * `HEIGHT`). `crownR`: the radius the open data's crown gets (world/surroundings.ts, after the spacing round the
 * house); `wood`: in a wood, where trees grow taller and narrower and lose their low branches.
 */
export function crownFit(kind: Kind, t: TreeSpot, crownR: number, wood: boolean): { middle: number; radius: number; half: number } {
  let radius: number;
  let half: number;
  if (kind === Kind.Poplar) {
    radius = THREE.MathUtils.clamp(t.h * 0.11, 1.2, 3.2);
    half = t.h * 0.44;
  } else if (kind === Kind.Spruce) {
    radius = THREE.MathUtils.clamp(t.h * (wood ? 0.15 : 0.19), 1.3, 4.4);
    half = t.h * (wood ? 0.3 : 0.44);
  } else if (kind === Kind.Birch) {
    radius = Math.min(crownR, Math.max(1.4, t.h * 0.2));
    half = Math.min(t.h * 0.36, radius * 2);
  } else if (kind === Kind.Fruit) {
    radius = THREE.MathUtils.clamp(crownR, 1.6, 4);
    half = Math.min(t.h * 0.38, radius * 0.8);
  } else if (kind === Kind.Magnolia) {
    radius = THREE.MathUtils.clamp(crownR, 1.6, 5);
    half = t.h / 2; // from the ground up
  } else {
    radius = crownR;
    half = Math.min(t.h * 0.75, Math.max(crownR * 2.2, t.h * 0.6)) * 0.6;
  }
  // The open data gives a spruce the crown of its bare tip: never narrower than a third of its height across.
  radius = Math.min(radius, kind === Kind.Spruce ? Math.max(crownR * 1.15, Math.min(t.h * 0.165, crownR * 2.2)) : crownR * 1.15);
  return { middle: t.h - half, radius, half };
}

/**
 * How a tree stands: its crown and its trunk (cardTrunk), of `t` with its foot at height `t.y`. Each turned its own way, a
 * little leaning, a little wider, narrower, taller or lower than the next. The crown turns about the top of its trunk, and
 * the trunk is measured by the crown as it is stretched here: before, by the crown as it was meant, and a tall birch or
 * poplar whose crown came out lower stood in two pieces, with the sky between them.
 */
export function treeStands(t: TreeSpot & { y: number }, kind: Kind, fit: ReturnType<typeof crownFit>): { crown: THREE.Matrix4; trunk: THREE.Matrix4 } {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (t.x * 7.3 + t.z * 3.1) % (Math.PI * 2));
  // Upright kinds (spruce, poplar) lean less than the spreading ones.
  const tilt = (spotHash(t.x, t.z, 3) - 0.5) * (kind === Kind.Spruce || kind === Kind.Poplar ? 0.05 : 0.14);
  const to = spotHash(t.x, t.z, 4) * 6.283;
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(to), 0, Math.sin(to)), tilt).multiply(turn);
  const size = new THREE.Vector3(fit.radius * (0.9 + 0.2 * spotHash(t.x, t.z, 1)), (fit.half / HEIGHT[kind]) * (0.94 + 0.12 * spotHash(t.x, t.z, 6)), fit.radius * (0.9 + 0.2 * spotHash(t.x, t.z, 2)));
  const fork = fit.middle + FORK[kind] * size.y;
  const middle = new THREE.Vector3(0, -FORK[kind] * size.y, 0).applyQuaternion(lean).add(new THREE.Vector3(t.x, t.y + fork, t.z));
  // The trunk as thick at its top as the stem that carries on in the crown (TOP; a trunk is 0.065 there), so the two meet
  // without a step; a spruce's as it was, which the tree huts are built round (tools/tree_huts.py).
  const girth = kind === Kind.Spruce ? Math.max(1, t.h / 6.5) * 0.85 : (fit.radius * TOP[kind]) / 0.065;
  return {
    crown: new THREE.Matrix4().compose(middle, lean, size),
    trunk: new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), turn, new THREE.Vector3(girth, Math.max(0.5, fork + 0.05), girth)),
  };
}
