import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ballSprigs } from './hedgeCards';
import { cardsBuilt } from './leafCards';
import type { Piece } from './tiles';

/**
 * The clipped box balls in pots either side of front doors (world/houseTrim.ts doorExtras says where): a tapered square
 * planter with a rim and earth in it, and a round, lumpy ball. On Medium and up the ball is covered in sprigs of small
 * leaves (world/hedgeCards.ts ballSprigs). Until 16 Dec 2026 each was a cube with a twenty-faced green solid on it, built
 * anew for each of some seven hundred doors; these are a few shapes, each copied.
 */

/** A pot: the middle of its foot on the ground, how wide it is, its ball's height for its width, its looks (0 to 1 each). */
export interface DoorPot { x: number; y: number; z: number; turn: number; size: number; tall: number; grey: boolean; pale: boolean }

const POT = ['#63402f', '#3a3d40'];
const LEAF = ['#1b2312', '#222916'];
/** The ball's radius, for a pot 1 wide. */
const BALL = 0.64;

function coloured(g: THREE.BufferGeometry, colour: (x: number, y: number, z: number) => THREE.Color): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) colour(p.getX(i), p.getY(i), p.getZ(i)).toArray(out, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.deleteAttribute('uv');
  return g;
}

/** The planter, 1 wide at its rim: a tapered box on the ground, a rim round its top, earth a little below it. */
function planter(colour: THREE.Color): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(1, 1.02, 1).translate(0, 0.51, 0);
  const p = body.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.1) p.setXYZ(i, p.getX(i) * 0.76, p.getY(i), p.getZ(i) * 0.76);
  body.scale(0.94, 1, 0.94);
  body.computeVertexNormals();
  const c = new THREE.Color();
  const rim = new THREE.BoxGeometry(1, 0.12, 1).translate(0, 1.04, 0);
  const earth = new THREE.PlaneGeometry(0.86, 0.86).rotateX(-Math.PI / 2).translate(0, 1.103, 0);
  return mergeGeometries([
    coloured(body, (_x, y) => c.copy(colour).multiplyScalar(0.62 + 0.34 * y)), // splashed and dark at its foot, under its rim in the shade
    coloured(rim, () => c.copy(colour)),
    coloured(earth, () => c.set('#2b2118')),
  ]);
}

/** The ball, 1 in radius: round, a little lumpy as clipping leaves it, dark below and in its hollows. */
function ball(colour: THREE.Color): THREE.BufferGeometry {
  // A phone (no sprigs) takes a coarser ball: 80 triangles (the twenty-faced one before it had 20; the round one 432).
  const g = cardsBuilt() ? new THREE.SphereGeometry(1, 18, 12) : new THREE.IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position');
  const lump = (x: number, y: number, z: number) => Math.sin(x * 7 + y * 3) * Math.sin(y * 8 - z * 2) * Math.sin(z * 7 + x * 2 + 1);
  for (let i = 0; i < p.count; i++) {
    const k = 1 + 0.045 * lump(p.getX(i), p.getY(i), p.getZ(i));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  const c = new THREE.Color();
  return coloured(g, (x, y, z) => c.copy(colour).multiplyScalar((0.72 + 0.28 * y) * (1 + 0.35 * lump(x, y, z))));
}

let shapes: { pots: THREE.BufferGeometry[]; balls: THREE.BufferGeometry[] } | null = null;

/** The pots of a tile as copied pieces; `material` coloured per corner (the window frames'), `ballMaterial` the same for the balls (world/surroundings.ts potBallMat). */
export function potPieces(pots: DoorPot[], material: THREE.Material, ballMaterial: THREE.Material): Piece[] {
  if (!pots.length) return [];
  shapes ??= { pots: POT.map((c) => planter(new THREE.Color(c))), balls: LEAF.map((c) => ball(new THREE.Color(c))) };
  const up = new THREE.Vector3(0, 1, 0);
  const put = (p: DoorPot, y: number, sx: number, sy: number) =>
    new THREE.Matrix4().compose(new THREE.Vector3(p.x, y, p.z), new THREE.Quaternion().setFromAxisAngle(up, p.turn), new THREE.Vector3(sx, sy, sx));
  const round = (p: DoorPot) => put(p, p.y + p.size * (1.1 + 0.42 * p.tall), p.size * BALL, p.size * BALL * p.tall);
  const inner = new THREE.Vector3(0.8, 0.8, 0.8);
  const out: Piece[] = [];
  const add = (geometry: THREE.BufferGeometry, at: THREE.Matrix4[], m = material) => at.length && out.push({ material: m, geometry, tag: 'concrete', shadow: cardsBuilt(), at, small: true });
  for (const k of [0, 1]) {
    add(shapes.pots[k], pots.filter((p) => p.grey === (k === 1)).map((p) => put(p, p.y, p.size, p.size)));
    // Under its sprigs the ball itself is the dark inside, a little smaller.
    add(shapes.balls[k], pots.filter((p) => p.pale === (k === 1)).map((p) => (cardsBuilt() ? round(p).scale(inner) : round(p))), ballMaterial);
  }
  if (cardsBuilt()) out.push({ ...ballSprigs(), tag: 'hedge', shadow: false, at: pots.map(round), lod: 'near' });
  return out;
}
