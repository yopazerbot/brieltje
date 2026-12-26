import * as THREE from 'three';
import type { Prism } from './houseData';
import { Sprig, sprayRect } from './cardTrees';
import { cardsBuilt, leafCardMaterial } from './leafCards';
import { hedgeMean } from './hedgeLeaves';
import { reflectionSkips } from './reflections';
import { terrain } from './terrain';
import { HEDGE_KINDS, hedgeKind, hedgeYear } from './wind';

/**
 * The leaves of the clipped hedges on Medium and up: sprigs of leaf cards (world/leafCards.ts hedgeAtlas) all over their
 * sides and tops, close enough together that they are the hedge you see: overlapping leaves with dark gaps between
 * them, an uneven face, a ragged top. The box stays, behind them, as the hedge's dense inside. Until 16 Dec 2026 the
 * sprigs were a tree's sprays, a few to a metre, and a hedge read as a brown box with feathers stuck on it.
 *
 * Small shapes, a patch of a hedge's side (a metre along and a metre up, its sprigs leaning out and up) and a patch of
 * its top (a metre along, short shoots growing out of it, the odd long one), with beech's leaves or privet's, each copied
 * over every hedge: there are kilometres of hedge, so the patches are drawn only in the tiles round the eye
 * (world/tiles.ts Piece `lod`), and fewer of their sprigs from some fifteen metres on (`hcSprig`).
 */

/**
 * The sprigs' colour: that of the hedge's face behind them (its tint, world/houseMeshes.ts, times the average of its
 * leaves, world/hedgeLeaves.ts), divided by the sprigs' average grey (world/leafCards.ts paints them to 0.78), so a
 * sprig is the same green as the leaves it grows out of.
 */
const HEDGE_GREEN = new THREE.Color('#7fa06a');
const GREEN = HEDGE_GREEN.clone().multiply(new THREE.Color().setRGB(...hedgeMean())).multiplyScalar(1 / 0.78);

interface Shapes { side: THREE.BufferGeometry; top: THREE.BufferGeometry; ball: THREE.BufferGeometry }
const shapes = new Map<'beech' | 'privet', Shapes>();

/** Drop most of the sprigs further off (the face behind them has their colour), and give a hawthorn its bare twigs in the winter. */
function thinned(m: THREE.MeshStandardMaterial, bare: boolean): void {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.hcBare = { value: bare ? 1 : 0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float hcSprig;\nuniform float hcBare;')
      .replace('#include <project_vertex>', `#ifdef USE_INSTANCING
        float hcFar = distance((modelMatrix * instanceMatrix[3]).xz, cameraPosition.xz);
        // The last ones go one by one before their patch does (world/treeReach.ts FULL).
        if (hcSprig > mix(1.0, 0.3, smoothstep(14.0, 55.0, hcFar)) * (1.0 - smoothstep(47.0, 60.0, hcFar))) transformed = vec3(0.0);
        #endif
        #include <project_vertex>`)
      // Hawthorn drops its leaves: the same cards show twigs (the atlas's last square) while the date has it bare.
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef USE_MAP
        if (hcBare > 0.5 && hcSprig < hedgeYear.y) vMapUv.x += 0.5;
        #endif`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|sprigs`;
}

// Hardly any light through them from behind: the face behind them doesn't glow either.
// One material per kind of hedge (world/wind.ts HEDGE_KINDS: beech brown, privet darker, hawthorn bare in the winter, as
// the hedge behind them), the same shader: the copies of a hedge's sprigs go with its kind.
const materials = HEDGE_KINDS.map((kind, i) => {
  const m = leafCardMaterial(0.015, 0.012, false, 0.16, 1, true);
  hedgeYear(m, kind);
  thinned(m, i === 2);
  reflectionSkips.materials.add(m); // the reflections leave the sprigs out (world/reflections.ts)
  return m;
});
/** Which of HEDGE_KINDS a block's kind falls in (world/wind.ts HEDGE_YEAR_GLSL's bands). */
const band = (kind: number) => (kind < 0.4 ? 0 : kind < 0.8 ? 1 : 2);

const random = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

export interface Grow {
  foot: THREE.Vector3;
  along: THREE.Vector3;
  size: number;
  /** The face's own way out there: the light on the sprig is mostly the face's */
  out: THREE.Vector3;
  /** 0 in the hedge's shade to 1 at its face */
  light: number;
}

/** A patch of `n` sprigs, each as `grow` says. */
function patch(n: number, seed: number, rects: [number, number, number][], grow: (r: () => number, i: number) => Grow): THREE.BufferGeometry {
  const rand = random(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const own: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const normal = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const { foot: at, along, size, out, light } = grow(rand, i);
    along.normalize();
    // The card's face turned towards the way out of the hedge, give or take: its leaves are seen, not its edge.
    const across = along.clone().cross(out).normalize().applyAxisAngle(along, (rand() - 0.5) * 1.7);
    const faced = across.clone().cross(along);
    if (faced.dot(out) < 0) faced.negate();
    const k = size * (0.8 + rand() * 0.4);
    const half = across.multiplyScalar(k / 2);
    const tip = along.clone().multiplyScalar(k);
    const corners = [at.clone().sub(half), at.clone().add(half), at.clone().add(half).add(tip), at.clone().sub(half).add(tip)];
    const [u0, v0, s] = rects[i % rects.length];
    const uvs = [[u0, v0], [u0 + s, v0], [u0 + s, v0 + s], [u0, v0 + s]];
    const first = pos.length / 3;
    // Darker at the sprig's foot, deep in the hedge; some redder or paler than others.
    const tone = (0.78 + rand() * 0.44) * (0.6 + 0.4 * light);
    const warm = (rand() - 0.5) * 0.16;
    normal.copy(out).multiplyScalar(1.3).add(faced).addScaledVector(along, 0.35).normalize();
    const seed01 = rand();
    corners.forEach((p, k2) => {
      pos.push(p.x, p.y, p.z);
      nor.push(normal.x, normal.y, normal.z);
      uv.push(uvs[k2][0], uvs[k2][1]);
      c.copy(GREEN).multiplyScalar(tone * (k2 < 2 ? 0.8 : 2.35));
      col.push(c.r * (1 + warm), c.g, c.b * (1 - warm));
      own.push(seed01);
    });
    idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('hcSprig', new THREE.Float32BufferAttribute(own, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * A kind's patches, in their own space: x along the hedge (0 to 1), y up, z out of its side (the side patch, y 0 to
 * 1 up the side) or across its top (the top patch, z -0.5 to 0.5 across, y 0 on the top); and a clipped ball's, 1 in radius.
 */
function patches(of: 'beech' | 'privet'): Shapes {
  let made = shapes.get(of);
  if (made) return made;
  const rects = of === 'beech' ? [sprayRect(Sprig.Beech), sprayRect(Sprig.Beech2)] : [sprayRect(Sprig.Privet)];
  const size = of === 'beech' ? 0.21 : 0.18;
  const side = new THREE.Vector3(0, 0.15, 1).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  made = {
    // Rooted a few centimetres inside the face, some deeper than others, mostly lying along it, every way but down: their
    // tips stand 1 to 8 cm proud of it, as the shoots of a hedge clipped in the autumn.
    side: patch(64, 4711, rects, (r, i) => {
      const deep = r();
      return {
        // On a jittered grid, so no metre of hedge has a bare patch: 8 along, 8 up.
        foot: new THREE.Vector3(((i % 8) + r()) / 8, ((Math.floor(i / 8) + r()) / 8) * 0.98 - 0.05, 0.025 - 0.055 * deep),
        along: new THREE.Vector3((r() - 0.5) * 1.9, -0.2 + r() * 1.1, 0.1 + r() * 0.5),
        size, out: side, light: 1 - deep,
      };
    }),
    // The top: short shoots lying over it, those at its edges out over them, and here and there a longer one standing up.
    top: patch(54, 815, rects, (r, i) => {
      const z = ((i % 6) + r()) / 6 - 0.5;
      const long = i % 13 === 5;
      return {
        foot: new THREE.Vector3((Math.floor(i / 6) + r()) / 9, -0.035 - r() * 0.04, z * 0.94),
        along: new THREE.Vector3((r() - 0.5) * 2, long ? 1.1 : 0.12 + r() * 0.4, z * 2 + (r() - 0.5) * 1.2),
        size: size * (long ? 1 : 0.85), out: up, light: 0.5 + 0.5 * r(),
      };
    }),
    // A box ball: sprigs all round it, close, so its outline is leaves and not the ball inside.
    ball: patch(170, 2203, rects, (r, i) => {
      const y = 1 - (2 * (i + 0.5)) / 170;
      const a = i * 2.39996 + r() * 0.5;
      const out = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
      const way = new THREE.Vector3(r() - 0.5, r() - 0.2, r() - 0.5).multiplyScalar(1.5);
      way.addScaledVector(out, 0.3 - way.dot(out)); // lying over the ball, its tip a little off it
      return { foot: out.clone().multiplyScalar(0.98 + 0.08 * r()).addScaledVector(way.clone().normalize(), -0.2), along: way, size: 0.46, out, light: 0.35 + 0.4 * (y + 1) * 0.5 + 0.25 * r() };
    }),
  };
  shapes.set(of, made);
  return made;
}

/** The copies of the patches over a set of hedge blocks (their outline on the map, from y0 to y1, over the relief if draped). */
export function hedgeCardPlaces(prisms: Prism[]): { side: THREE.Matrix4[]; top: THREE.Matrix4[] } {
  const side: THREE.Matrix4[] = [];
  const top: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3();
  const z = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  for (const p of prisms) {
    const ring = p.p[0] as [number, number][];
    if (ring.length < 3) continue;
    const height = p.y1 - p.y0;
    if (height < 0.4) continue;
    // A block draped over the relief has its heights over the ground there (world/houseMeshes.ts).
    const lift = (x: number, z: number) => (p.d ? terrain.height(x, z) : 0);
    const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length;
    const cz = ring.reduce((s, q) => s + q[1], 0) / ring.length;
    let longest = 0;
    let width = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bz - az);
      longest = Math.max(longest, len);
      width = Math.min(width, len);
      if (len < 0.3) continue;
      // Out of the hedge: across the edge, away from its middle.
      z.set(bz - az, 0, -(bx - ax)).normalize();
      if (z.x * ((ax + bx) / 2 - cx) + z.z * ((az + bz) / 2 - cz) < 0) z.negate();
      x.crossVectors(up, z);
      const forward = x.x * (bx - ax) + x.z * (bz - az) > 0;
      const [sx, sz] = forward ? [ax, az] : [bx, bz];
      const n = Math.max(1, Math.round(len));
      const rows = Math.max(1, Math.round((height - 0.15) / 0.9));
      const l = len / n;
      const h = (height - 0.15) / rows;
      basis.makeBasis(x, up, z);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < rows; j++) {
          // The one patch is copied a metre at a time, and side by side its sprigs lined up in rows. So each copy
          // is its own: about half of them mirrored end to end (by its place, so a hedge is the same every visit),
          // each a little taller or shorter and standing out a little more or less. The cards are drawn from both
          // sides, so a mirrored copy shows as well.
          const pick = Math.abs(Math.sin(sx * 12.9898 + sz * 78.233 + i * 37.719 + j * 91.17) * 43758.5453) % 1;
          const flip = pick < 0.5;
          const tall = 0.88 + ((pick * 7.31) % 1) * 0.24;
          const out = 0.8 + ((pick * 13.7) % 1) * 0.45;
          const m = basis.clone().scale(new THREE.Vector3(flip ? -l : l, h * tall, out));
          const px = sx + x.x * l * (flip ? i + 1 : i);
          const pz = sz + x.z * l * (flip ? i + 1 : i);
          const mx = sx + x.x * l * (i + 0.5);
          const mz = sz + x.z * l * (i + 0.5);
          m.setPosition(px, p.y0 + 0.15 + h * j + lift(mx, mz), pz);
          side.push(m);
        }
      }
    }
    // Along the top, down the middle of the hedge's long way.
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < longest - 1e-6) continue;
      x.set(bx - ax, 0, bz - az).normalize();
      z.crossVectors(x, up);
      // The middle line: from this long edge in by half the width, towards the hedge's middle.
      const inward = z.x * (cx - ax) + z.z * (cz - az) > 0 ? 1 : -1;
      const ox = ax + z.x * inward * (width / 2);
      const oz = az + z.z * inward * (width / 2);
      const n = Math.max(1, Math.round(len));
      const l = len / n;
      basis.makeBasis(x, up, z);
      for (let k = 0; k < n; k++) {
        // As the sides: about half mirrored end to end, each a little taller or shorter.
        const pick = Math.abs(Math.sin(ox * 12.9898 + oz * 78.233 + k * 53.117) * 43758.5453) % 1;
        const flip = pick < 0.5;
        const m = basis.clone().scale(new THREE.Vector3(flip ? -l : l, 0.8 + ((pick * 7.31) % 1) * 0.5, Math.max(0.3, width)));
        const px = ox + x.x * l * (flip ? k + 1 : k);
        const pz = oz + x.z * l * (flip ? k + 1 : k);
        m.setPosition(px, p.y1 + lift(ox + x.x * l * (k + 0.5), oz + x.z * l * (k + 0.5)), pz);
        top.push(m);
      }
      break;
    }
  }
  return { side, top };
}

/** Whether a mesh draws hedge sprigs (world/breakage.ts hides those in a gap a car broke). */
export const isSprigs = (mesh: THREE.Mesh): boolean => materials.includes(mesh.material as THREE.MeshStandardMaterial);

/** The sprigs over these hedge blocks as instanced pieces for the tiles (drawn in the tiles round the eye). */
export function hedgeCardPieces(prisms: Prism[]): { material: THREE.Material; geometry: THREE.BufferGeometry; at: THREE.Matrix4[] }[] {
  const hedges = prisms.filter((p) => p.m === 'hedge' || p.m === 'nb_hedge');
  if (!hedges.length || !cardsBuilt()) return []; // never shown on a phone: not built there
  return materials.flatMap((material, k) => {
    const { side, top } = hedgeCardPlaces(hedges.filter((p) => band(hedgeKind(p)) === k));
    if (!side.length && !top.length) return [];
    const shape = patches(k === 0 ? 'beech' : 'privet');
    return [
      ...(side.length ? [{ material, geometry: shape.side, at: side }] : []),
      ...(top.length ? [{ material, geometry: shape.top, at: top }] : []),
    ];
  });
}

/** The leaves round clipped box balls (the pots at front doors, world/doorPots.ts), each placed by a matrix that takes a ball of radius 1 to its own. */
export const ballSprigs = (): { material: THREE.Material; geometry: THREE.BufferGeometry } => ({ material: materials[1], geometry: patches('privet').ball });

/** `n` of privet's sprigs grown as `grow` says (the plants of the beds, world/plantShapes.ts), and what they are drawn with. */
export const plantSprigs = (n: number, seed: number, grow: (r: () => number, i: number) => Grow): THREE.BufferGeometry => patch(n, seed, [sprayRect(Sprig.Privet)], grow);
export const sprigMaterial = (): THREE.Material => materials[1];

let tuft: { geometry: THREE.BufferGeometry; material: THREE.Material; green: THREE.Color } | undefined;
/**
 * Four sprigs round one spot, for greenery of any shape (world/greenLeaves.ts): its middle at the origin, z out of the
 * surface, y up it. A material of its own, its colour set per copy: that over `green` is what a copy's colour is times.
 */
export function leafTuft(): NonNullable<typeof tuft> {
  if (tuft) return tuft;
  const material = leafCardMaterial(0.015, 0.012, false, 0.16, 1, true);
  hedgeYear(material, HEDGE_KINDS[1]);
  thinned(material, false);
  reflectionSkips.materials.add(material);
  const geometry = patch(4, 977, [sprayRect(Sprig.Beech2), sprayRect(Sprig.Privet)], (r, i) => {
    const deep = r();
    return {
      foot: new THREE.Vector3(((i % 2) - 0.5) * 0.12 + (r() - 0.5) * 0.06, ((i >> 1) - 0.5) * 0.12 + (r() - 0.5) * 0.06 - 0.05, 0.02 - 0.04 * deep),
      along: new THREE.Vector3((r() - 0.5) * 1.8, -0.25 + r() * 1.1, 0.12 + r() * 0.45),
      size: 0.19, out: new THREE.Vector3(0, 0.15, 1).normalize(), light: 1 - deep,
    };
  });
  return (tuft = { geometry, material, green: HEDGE_GREEN });
}

/** The street models' own hedges (world/streetModel.ts): green all year, as their boxes are, so all of them privet's. */
export function greenHedgeCards(prisms: Prism[]): THREE.Object3D | null {
  if (!prisms.length) return null;
  const { side, top } = hedgeCardPlaces(prisms);
  const shape = patches('privet');
  return meshes([{ material: materials[1], geometry: shape.side, at: side }, { material: materials[1], geometry: shape.top, at: top }]);
}

/** The same as one mesh of its own (the main house's hedges, outside the tiles). */
export const hedgeCardMesh = (prisms: Prism[]): THREE.Object3D => meshes(hedgeCardPieces(prisms));

function meshes(pieces: { material: THREE.Material; geometry: THREE.BufferGeometry; at: THREE.Matrix4[] }[]): THREE.Object3D {
  const group = new THREE.Group();
  for (const { material: m, geometry, at } of pieces) {
    const mesh = new THREE.InstancedMesh(geometry, m, at.length);
    at.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.receiveShadow = true;
    mesh.userData.material = 'hedge';
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
