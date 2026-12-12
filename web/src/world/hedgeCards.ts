import * as THREE from 'three';
import type { Prism } from './houseData';
import { Spray, sprayRect } from './cardTrees';
import { cardsBuilt, leafCardMaterial } from './leafCards';
import { hedgeMean } from './hedgeLeaves';
import { reflectionSkips } from './reflections';
import { terrain } from './terrain';
import { HEDGE_KINDS, hedgeKind, hedgeYear } from './wind';

/**
 * Leaves sticking out of the clipped hedges on Medium and up: sprigs of the leaf cards (world/leafCards.ts) all
 * over their sides and along their tops, so a hedge's outline is ragged with leaves and its sides have depth,
 * instead of a box with a picture of leaves on it. The box stays, behind them, as the hedge's dense inside.
 *
 * Two small shapes, a patch of a hedge's side (a metre along and a metre up, its sprigs leaning out and up) and a
 * patch of its top (a metre along, the sprigs standing up out of it), each copied over every hedge: there are
 * kilometres of hedge, so the patches are drawn only in the tiles round the eye (world/tiles.ts Piece `lod`).
 */

/**
 * The sprigs' colour: that of the hedge's face behind them (its tint, world/houseMeshes.ts, times the average of its
 * leaves, world/hedgeLeaves.ts), divided by the broad spray's average grey (world/leafCards.ts paints it to 0.78), so a
 * sprig is the same green as the leaves it grows out of.
 */
const GREEN = new THREE.Color('#7fa06a').multiply(new THREE.Color().setRGB(...hedgeMean())).multiplyScalar(1 / 0.78);

let shapes: { side: THREE.BufferGeometry; top: THREE.BufferGeometry } | null = null;
// Hardly any light through them from behind: the face behind them doesn't glow either.
// One material per kind of hedge (world/wind.ts HEDGE_KINDS: beech brown, privet darker, hawthorn bare in the winter, as
// the hedge behind them), the same shader: the copies of a hedge's sprigs go with its kind.
const materials = HEDGE_KINDS.map((kind) => {
  const m = leafCardMaterial(0.04, 0.02, false, 0.12);
  hedgeYear(m, kind);
  reflectionSkips.materials.add(m); // the reflections leave the sprigs out (world/reflections.ts)
  return m;
});
/** Which of HEDGE_KINDS a block's kind falls in (world/wind.ts HEDGE_YEAR_GLSL's bands). */
const band = (kind: number) => (kind < 0.4 ? 0 : kind < 0.8 ? 1 : 2);

const random = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

/** A patch of sprigs: `n` cards from `foot()` along `lean()`, `size` across, normals leaning out of the hedge. */
function patch(n: number, seed: number, foot: (r: () => number) => THREE.Vector3, lean: (r: () => number, at: THREE.Vector3) => THREE.Vector3, size: number, normal: THREE.Vector3): THREE.BufferGeometry {
  const rand = random(seed);
  const broad = sprayRect(Spray.Broad);
  const narrow = sprayRect(Spray.Poplar);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const at = foot(rand);
    const along = lean(rand, at).normalize();
    const other = Math.abs(along.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const across = other.cross(along).normalize().applyAxisAngle(along, (rand() - 0.5) * 2.4);
    const k = size * (0.8 + rand() * 0.4);
    const half = across.multiplyScalar(k / 2);
    const tip = along.multiplyScalar(k);
    const corners = [at.clone().sub(half), at.clone().add(half), at.clone().add(half).add(tip), at.clone().sub(half).add(tip)];
    // Alternate dense sprays with finer upright twigs; both already share the same leaf atlas.
    const [u0, v0, s] = i % 3 === 0 ? broad : narrow;
    const uvs = [[u0, v0], [u0 + s, v0], [u0 + s, v0 + s], [u0, v0 + s]];
    const first = pos.length / 3;
    // Darker at the sprig's foot, deep in the hedge, and lower down; its tip as light as the face's outer leaves
    // (lighter than the face's average, which takes in the shade between them).
    const tone = 0.85 + rand() * 0.3;
    corners.forEach((p, k2) => {
      pos.push(p.x, p.y, p.z);
      nor.push(normal.x, normal.y, normal.z);
      uv.push(uvs[k2][0], uvs[k2][1]);
      c.copy(GREEN).multiplyScalar(tone * (k2 < 2 ? 1.35 : 2.3) * (0.8 + 0.2 * Math.min(1, Math.max(0, p.y))));
      col.push(c.r, c.g, c.b);
    });
    idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * The two patches, in their own space: x along the hedge (0 to 1), y up, z out of its side (the side patch, y 0 to
 * 1 up the side) or across its top (the top patch, z -0.5 to 0.5 across, y 0 on the top).
 */
function patches(): { side: THREE.BufferGeometry; top: THREE.BufferGeometry } {
  // Small sprigs (leaves of 2 to 4 cm, as on the face) whose foot is a few centimetres inside the hedge and which
  // lean out only a little, mostly up and sideways along the face: their tips stand 3 to 8 cm proud of it, as the
  // shoots of a hedge clipped a few weeks ago. They take the face's own normal, so they are lit as the face is.
  shapes ??= {
    side: patch(24, 4711, (r) => new THREE.Vector3(r(), r() * 0.94, -0.06), (r) => new THREE.Vector3((r() - 0.5) * 1.1, 0.45 + r() * 0.5, 0.2 + r() * 0.3), 0.27, new THREE.Vector3(0, 0.1, 1).normalize()),
    // Shoots near a shoulder grow out across it. Those in the middle rise just above the clipped crown.
    top: patch(18, 815, (r) => new THREE.Vector3(r(), -0.1, (r() - 0.5) * 0.72), (r, at) => new THREE.Vector3((r() - 0.5) * 1.4, 0.45 + r() * 0.35, at.z * 2.4 + (r() - 0.5) * 0.4), 0.24, new THREE.Vector3(0, 1, 0)),
  };
  return shapes;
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
  const shape = patches();
  return materials.flatMap((material, k) => {
    const { side, top } = hedgeCardPlaces(hedges.filter((p) => band(hedgeKind(p)) === k));
    return [
      ...(side.length ? [{ material, geometry: shape.side, at: side }] : []),
      ...(top.length ? [{ material, geometry: shape.top, at: top }] : []),
    ];
  });
}

/** The same as one mesh of its own (the main house's hedges, outside the tiles). */
export function hedgeCardMesh(prisms: Prism[]): THREE.Object3D {
  const group = new THREE.Group();
  for (const { material: m, geometry, at } of hedgeCardPieces(prisms)) {
    const mesh = new THREE.InstancedMesh(geometry, m, at.length);
    at.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.receiveShadow = true;
    mesh.userData.material = 'hedge';
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
