import * as THREE from 'three';
import { softCut } from './softCut';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { nextFrame } from '../pause';
import { CROWN_FROM, FIR_H, firRadius, limbAt, mipmaps, paintSpray, seeded, type Levels, type Limb } from './firShoot';
import { snowy } from './snowCover';

export { FIR_H, firRadius, seeded };

/**
 * The Christmas tree on the church square as a real Nordmann fir, the tree Flemish villages put up on their square
 * (world/christmas.ts places it and lights it): a straight trunk to the tip, whorls of near-level branches that
 * droop a little and lift at their ends, longest at the bottom, each branch a flat fan of shoots thick with glossy
 * dark needles, lighter at the tips. It stands in a wooden box of boards.
 *
 * The needles are cards: small pictures of a fir's shoot seen from above, cut out (alpha-tested, nothing blended),
 * some 2000 of them laid along the branches, out to their sides and hanging a little below them, and dark ones
 * hanging close round the trunk, over a dark core, so you can't see through the tree. The picture (one spray of twigs,
 * 512 px, in colour) is painted in code when the tree is built, nothing to download (world/firShoot.ts). Its smaller
 * copies (mipmaps) keep as much of it solid as up close, or a far tree would thin to a few specks (as world/leafCards.ts).
 * The garlands on the market's stalls (world/christmasMarket.ts) are the same cards on the same material.
 * Within 40 m, on Medium and up, a crown grown twig by twig on the same branches takes the place of these cards
 * (world/firFine.ts); they still throw its shadow. The lights among the needles light them at night (`firLights`).
 *
 * Each card corner carries a shade (darker deep in the crown and towards the trunk, lighter at the tips) and a
 * normal pointing out of the crown, not out of the card, so the light falls on the tree as one soft cone, the sun's
 * side lit. Snow lies on it in clumps where the cards face up (world/snowCover.ts, as the conifers).
 *
 * Draw calls: the needles (one, both sides), the trunk and its box (one), the baubles (two: glossy glass and matt).
 * Nothing in it is a real light; the bulbs on it are christmas.ts's glows.
 */

/** Pixels of the shoot's picture, square. */
const TEX = 512;
/** Where a card's picture is cut. */
export const CUT = 0.5;

/** The shoot's picture: one full spray, some 42 cm of it. */
function paintShoot(): Levels {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEX;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  paintSpray(c, 0, 0, TEX, TEX, TEX / 0.42, seeded(2412), { gap: 0.068, needle: 0.0215, fan: 1 });
  return mipmaps(c.getImageData(0, 0, TEX, TEX), CUT);
}

let shootTexture: THREE.DataTexture | null = null;
let material: THREE.MeshStandardMaterial | null = null;
let levels: Levels | null = null;

/** The shoot's picture painted ahead, in a frame of its own (some 60 ms). */
export async function paintFir(): Promise<void> {
  if (levels || shootTexture) return;
  await nextFrame(); // in a hidden tab, where no frame comes, at once (src/pause.ts)
  levels ??= paintShoot();
}

/** How strongly the small lights among the needles light them now (christmas.ts sets it, 0 by day). */
export const firLights = { value: 0 };

/** What a card of needles does with the light. `lamp`: GLSL, how much of the small lights reaches it. */
export function needles(shader: { fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, lamp = '0.85 * vColor.g * vColor.g'): void {
  shader.uniforms.firLights = firLights;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float firLights;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += ( diffuseColor.rgb + 0.015 ) * vec3( 1.0, 0.7, 0.4 ) * ( ${lamp} ) * firLights;`)
    // The same normal on both sides of a card: the crown's, not the card's face turned to the eye.
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\nnonPerturbedNormal = normal;\n#endif')
    // That normal says nothing of how a needle lies to the sun: against the light its gleam washed the green out.
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.5;\nmaterial.specularF90 = 0.12;');
}

/** The fir's needle cards' material, the same for the tree and the stalls' garlands (painted now if not ahead). */
export function firMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  if (!shootTexture) {
    levels ??= paintShoot();
    const t = new THREE.DataTexture(levels[0].data, TEX, TEX, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.mipmaps = levels;
    t.generateMipmaps = false;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    shootTexture = t;
  }
  const m = softCut(new THREE.MeshStandardMaterial({ map: shootTexture, alphaTest: CUT, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82 }));
  m.onBeforeCompile = (shader) => needles(shader);
  m.customProgramCacheKey = () => 'firCards';
  material = snowy(m, { amount: 0.85, steep: true });
  return material;
}

/** Cards of needles, each two segments (it can bend), gathered into one geometry. */
export class FirCards {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  /**
   * A card from `base` along `dir` (unit), `len` long and `width` wide, its face across `side` (unit, square to
   * dir); its tip bent by `bend` along the face's normal (negative: down). `shade` at the base and the tip, `out`
   * the normal for the light at each row (the crown's, see above).
   */
  card(base: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, len: number, width: number, bend: number, shade: [number, number], tint: THREE.Color, out: (p: THREE.Vector3) => THREE.Vector3): void {
    const n = new THREE.Vector3().crossVectors(side, dir).normalize();
    const first = this.pos.length / 3;
    const p = new THREE.Vector3();
    for (let row = 0; row < 3; row++) {
      const f = row / 2;
      const along = len * f;
      const drop = bend * f * f;
      const shadeAt = shade[0] + (shade[1] - shade[0]) * f;
      for (let col = 0; col < 2; col++) {
        const u = col;
        p.copy(base).addScaledVector(dir, along).addScaledVector(side, (u - 0.5) * width * (0.75 + 0.25 * f)).addScaledVector(n, drop);
        const o = out(p);
        this.pos.push(p.x, p.y, p.z);
        this.nor.push(o.x, o.y, o.z);
        this.uv.push(u, f);
        this.col.push(tint.r * shadeAt, tint.g * shadeAt, tint.b * shadeAt);
      }
    }
    for (let row = 0; row < 2; row++) {
      const a = first + row * 2;
      this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }

  /** The dark in the middle of the crown, so that you see no trunk and no sky through it: a rough cone, all of it one spot of the picture's twig. */
  core(): void {
    const [sides, rows, first] = [9, 11, this.pos.length / 3];
    for (let j = 0; j <= rows; j++) {
      const y = CROWN_FROM + 0.02 + (FIR_H - 0.95 - CROWN_FROM) * (j / rows);
      for (let i = 0; i <= sides; i++) {
        const a = ((i % sides) / sides) * Math.PI * 2, r = j === 0 ? 0.12 : firRadius(y) * (0.4 + 0.1 * Math.sin(a * 3 + j * 2.1)), shade = 0.1 + 0.05 * Math.sin(a * 2 + j * 1.7);
        this.pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
        this.nor.push(Math.cos(a) * 0.85, 0.3, Math.sin(a) * 0.85);
        this.uv.push(0.5, 0.3);
        this.col.push(shade, shade, shade);
        if (i < sides && j < rows) {
          const k = first + j * (sides + 1) + i;
          this.idx.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2);
        }
      }
    }
  }

  get count(): number {
    return this.idx.length / 12;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** The box of boards round the foot: its radius (to the boards' outside) and height. */
export const BOX_R = 0.95;
const BOX_H = 0.58;

/** Spots on the tree (in its own frame, the trunk's foot at the origin) for the lights and baubles. */
export interface FirSpots {
  /** Branch tips, outermost first along each branch: where a bulb or a bauble can hang */
  tips: THREE.Vector3[];
  /** The branches themselves: world/firFine.ts grows the crown on them that you see from close by */
  limbs: Limb[];
}

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

/** The crown's needle cards, in the tree's frame. */
function crown(rand: () => number, spots: FirSpots): THREE.BufferGeometry {
  const cards = new FirCards();
  const tint = new THREE.Color();
  // The light's normal: out of the cone and up, more up near the top.
  // The light's normal: out of the cone and up (more up near the top) on the branches' upper faces; flatter on the
  // side shoots and turned out and down on the hanging ones, which snow then leaves green (world/snowCover.ts).
  const facing = (up: number) => (p: THREE.Vector3) => {
    const r = Math.hypot(p.x, p.z) || 1;
    return v3((p.x / r) * 0.85, up + 0.3 * (p.y / FIR_H), (p.z / r) * 0.85).normalize();
  };
  const out = facing(0.5);
  const outSide = facing(0.12);
  const outLow = facing(-0.55);
  const tone = () => tint.setRGB(0.92 + rand() * 0.1, 0.95 + rand() * 0.1, 0.9 + rand() * 0.1);
  const dir = v3();
  const side = v3();
  const base = v3();
  const tip = v3();
  /** One branch from the trunk at height y, outwards at angle a, `reach` long, rising by `rise` at its tip. */
  const branch = (y: number, a: number, reach: number, rise: number, small: boolean) => {
    const out2 = v3(Math.cos(a), 0, Math.sin(a));
    const across = v3(-Math.sin(a), 0, Math.cos(a));
    const limb: Limb = { y, a, reach, rise, small };
    spots.limbs.push(limb);
    const at = (s: number, p: THREE.Vector3) => {
      const [far, up] = limbAt(limb, s);
      return p.set(out2.x * far, up, out2.z * far);
    };
    const n = Math.max(1, Math.round(reach / (small ? 0.32 : 0.26)));
    const cardLen = Math.min(0.5, Math.max(0.24, (reach / n) * 1.7));
    const deep = (s: number) => 0.5 + 0.5 * s; // darker towards the trunk
    const span = cardLen / reach;
    const last = Math.max(0.1, 1 - span);
    for (let i = 0; i < n; i++) {
      const s0 = n === 1 ? last : 0.1 + (last - 0.1) * (i / (n - 1));
      at(s0, base);
      at(Math.min(1, s0 + span), tip);
      dir.subVectors(tip, base).normalize();
      const roll = (rand() - 0.5) * 0.7;
      side.copy(across).applyAxisAngle(dir, roll);
      const s1 = s0 + span;
      const lift = y / FIR_H;
      cards.card(base, dir, side, cardLen * 1.08, cardLen * (1.15 + rand() * 0.25), -0.05 - rand() * 0.06 + lift * 0.05, [deep(s0) * 0.78, deep(s1) * (1.0 + rand() * 0.12)], tone(), out);
      // Side shoots fanning out from the branch's outer part, a little lower.
      if (s0 > 0.25) {
        for (const k of [-1, 1]) {
          if (small && rand() < 0.5) continue;
          const turn = k * (0.55 + rand() * 0.35);
          dir.copy(out2).applyAxisAngle(UP, turn);
          const down = 0.12 + rand() * 0.25;
          dir.y = (rise / reach) * 0.5 - down;
          dir.normalize();
          side.crossVectors(UP, dir).normalize().applyAxisAngle(dir, (rand() - 0.5) * 0.8);
          at(s0 + 0.1 * rand(), base);
          const l = cardLen * (0.72 + rand() * 0.36);
          cards.card(base, dir, side, l, l * 1.05, -0.04, [deep(s0) * 0.72, deep(s1) * (0.95 + rand() * 0.12)], tone(), outSide);
        }
      }
      // Below the lower two thirds' branches, shoots hanging out and down: from the side the tree reads full.
      if (!small && s0 > 0.4 && y < FIR_H * 0.75 && rand() < 0.75) {
        dir.copy(out2).applyAxisAngle(UP, (rand() - 0.5) * 0.6);
        dir.y = -(0.55 + rand() * 0.45);
        dir.normalize();
        side.crossVectors(UP, dir).normalize();
        at(s0 + 0.05, base);
        const l = cardLen * (0.85 + rand() * 0.35);
        cards.card(base, dir, side, l, l * 0.9, 0.03, [deep(s0) * 0.62, deep(s1) * 0.9], tone(), outLow);
      }
    }
    at(0.97, tip);
    spots.tips.push(tip.clone());
  };
  // The whorls, a year's growth apart, five or six branches each and a few smaller ones between.
  let y = CROWN_FROM + 0.05;
  while (y < FIR_H - 0.55) {
    const top = y / FIR_H;
    const count = top > 0.85 ? 5 : 6 + (rand() < 0.5 ? 1 : 0);
    const turn = rand() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const reach = firRadius(y) * (0.92 + rand() * 0.12);
      const rise = reach * (-0.16 + 0.75 * Math.pow(top, 1.4));
      branch(y, a, reach, rise, false);
    }
    const gap = 0.36 - top * 0.12 + (rand() - 0.5) * 0.05;
    for (let i = 0; i < 4; i++) {
      const yy = y + gap * (0.35 + rand() * 0.3);
      const reach = firRadius(yy) * (0.6 + rand() * 0.25);
      branch(yy, rand() * Math.PI * 2, reach, reach * (-0.1 + 0.6 * top), true);
    }
    // Dark shoots close round the trunk: nothing to see through.
    for (let i = 0; i < 6; i++) {
      const a = turn + ((i + 0.5) / 6) * Math.PI * 2;
      const r = firRadius(y) * (0.35 + rand() * 0.2);
      base.set(Math.cos(a) * r, y - 0.1, Math.sin(a) * r);
      dir.set(-Math.sin(a), 0, Math.cos(a));
      base.addScaledVector(dir, -0.3);
      const l = Math.max(0.3, Math.min(1, r * 1.5));
      cards.card(base, dir, side.set(0, 1, 0), l, Math.min(0.75, gap * 2.2), 0, [0.42, 0.5], tone(), outLow);
    }
    y += gap;
  }
  cards.core();
  // And over it, like tiles, shoots hanging close round the trunk: from beside the tree the dark is needles too.
  const drip = new THREE.Color(1, 1, 1), hang = v3(0, -1, 0);
  for (let i = 0; i < 132; i++) {
    const f = (i + 0.5) / 132, yy = CROWN_FROM + 0.55 + (FIR_H - 1.5 - CROWN_FROM) * f ** 1.25, a = i * 2.39996, r = firRadius(yy) * (0.42 + 0.13 * ((i * 0.618) % 1));
    const l = 0.55 + 0.35 * (1 - f), shade = 0.3 + 0.16 * ((i * 0.382) % 1);
    dir.set(Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35).normalize();
    side.set(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(hang, ((i * 0.731) % 1) - 0.5);
    cards.card(base.set(Math.cos(a) * r, yy, Math.sin(a) * r), dir, side, l, l * 1.05, 0.05, [shade * 0.7, shade * 1.35], drip, outLow);
  }
  // The leading shoot: a few upright cards round the trunk's tip, under the topper.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    dir.set(Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18).normalize();
    side.set(-Math.sin(a), 0, Math.cos(a));
    cards.card(base.set(0, FIR_H - 0.75, 0), dir, side, 0.75, 0.32, 0, [0.85, 1.12], tone(), out);
  }
  // Cut shoots laid in the box over the soil.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rand() * 0.4;
    dir.set(Math.cos(a), -0.05, Math.sin(a)).normalize();
    side.set(-Math.sin(a), 0, Math.cos(a));
    cards.card(base.set(Math.cos(a) * 0.12, BOX_H - 0.03, Math.sin(a) * 0.12), dir, side, BOX_R * 0.85, 0.5, -0.06, [0.75, 1.0], tone(), out);
  }
  return cards.geometry();
}

/** A box with its corners' colours, as part of a merged geometry. */
export function box(w: number, h: number, d: number, x: number, y: number, z: number, ry: number, colour: THREE.Color): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateY(ry);
  g.translate(x, y, z);
  return painted(g, colour);
}

/** A geometry with one colour on every corner, its texture coordinates dropped (for merging). */
export function painted(g: THREE.BufferGeometry, colour: THREE.Color): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([colour.r, colour.g, colour.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** The trunk and the box of boards it stands in. */
function wood(rand: () => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bark = new THREE.Color('#4a3527');
  parts.push(painted(new THREE.CylinderGeometry(0.03, 0.14, FIR_H - 0.3, 10, 1).translate(0, (FIR_H - 0.3) / 2, 0), bark));
  // Eight sides of upright boards, a rim along their top, a post at each corner: boards stained a warm brown.
  const sides = 8;
  const apothem = BOX_R * Math.cos(Math.PI / sides);
  const sideW = 2 * BOX_R * Math.sin(Math.PI / sides);
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    const ry = -a + Math.PI / 2;
    const ox = Math.cos(a);
    const oz = Math.sin(a);
    const boards = 3;
    for (let k = 0; k < boards; k++) {
      const t = ((k + 0.5) / boards - 0.5) * sideW;
      const c = new THREE.Color('#6a4a30').multiplyScalar(0.82 + rand() * 0.3);
      parts.push(box(sideW / boards - 0.012, BOX_H, 0.035, ox * (apothem - 0.02) - oz * t, BOX_H / 2, oz * (apothem - 0.02) + ox * t, ry, c));
    }
    parts.push(box(sideW + 0.03, 0.05, 0.11, ox * (apothem - 0.03), BOX_H + 0.02, oz * (apothem - 0.03), ry, new THREE.Color('#4f3523')));
    const p = ((i + 1) / sides) * Math.PI * 2;
    parts.push(box(0.08, BOX_H + 0.08, 0.08, Math.cos(p) * (BOX_R - 0.02), (BOX_H + 0.08) / 2, Math.sin(p) * (BOX_R - 0.02), -p, new THREE.Color('#43301f')));
  }
  // The soil inside, mostly under the cut shoots.
  parts.push(painted(new THREE.CylinderGeometry(apothem - 0.07, apothem - 0.07, 0.04, sides, 1).translate(0, BOX_H - 0.06, 0), new THREE.Color('#2f241b')));
  return mergeGeometries(parts)!;
}

/** A five-pointed star with depth, gold: the topper. Its front faces +x. */
function star(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? 0.13 : 0.32;
    if (i === 0) shape.moveTo(Math.sin(a) * r, Math.cos(a) * r);
    else shape.lineTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 2 });
  g.translate(0, 0, -0.025);
  g.rotateY(Math.PI / 2);
  return g;
}

export interface Fir {
  group: THREE.Group;
  /** The crown of needle cards (from close by, on Medium and up, world/firFine.ts takes its place) */
  needles: THREE.Mesh;
  /** The topper's material (it glows at night) and where its middle is, in the tree's frame */
  starMaterial: THREE.MeshStandardMaterial;
  starAt: THREE.Vector3;
  spots: FirSpots;
  /**
   * The baubles, numbered in the order they were chosen (the same on every page, from the seed): number `i` is
   * `glass`'s instance `i` below `glossyN`, else `dull`'s instance `i - glossyN`. `at`: each one's middle and radius,
   * in the tree's frame. World/baubleBreak.ts shoots them to pieces (shared/baubles.mjs: the server's side).
   */
  baubles: { glass: THREE.InstancedMesh; dull: THREE.InstancedMesh; glossyN: number; at: THREE.Vector4[] };
}

/**
 * Build the fir in its own frame (the trunk's foot at the origin): crown, trunk and box, baubles and topper. `face`:
 * the angle (radians, about up) the topper faces, from +x.
 */
export function buildFir(seed: number, face: number): Fir {
  const rand = seeded(seed);
  const group = new THREE.Group();
  group.name = 'christmas-fir';
  const spots: FirSpots = { tips: [], limbs: [] };
  const needles = new THREE.Mesh(crown(rand, spots), firMaterial());
  const trunk = new THREE.Mesh(wood(rand), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
  // Baubles: a modest number on the branch tips of the lower three quarters, big ones as on a village tree.
  // Glass: deep red and champagne, glossy; and matt gold and dark red.
  const glossy = new THREE.MeshStandardMaterial({ roughness: 0.14, metalness: 0.6 });
  const matt = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.35 });
  const ball = new THREE.SphereGeometry(1, 14, 10);
  const tips = spots.tips.filter((p) => p.y > 1.1 && p.y < FIR_H - 1.3);
  const chosen: THREE.Vector3[] = [];
  for (const p of tips) if (rand() < 0.42 && chosen.every((q) => q.distanceTo(p) > 0.55)) chosen.push(p);
  const glossyN = Math.ceil(chosen.length * 0.55);
  const glass = new THREE.InstancedMesh(ball, glossy, glossyN);
  const dull = new THREE.InstancedMesh(ball, matt, chosen.length - glossyN);
  const m = new THREE.Matrix4();
  const red = new THREE.Color('#7d0c12');
  const champagne = new THREE.Color('#cdbf9f');
  const gold = new THREE.Color('#b08a3e');
  const wine = new THREE.Color('#5e1016');
  const at: THREE.Vector4[] = [];
  chosen.forEach((p, i) => {
    const r = (0.06 + rand() * 0.025) * (1 + (1 - p.y / FIR_H) * 0.25);
    const pull = 0.92; // a little in from the very tip, under its needles
    m.makeScale(r, r, r).setPosition(p.x * pull, p.y - r - 0.06, p.z * pull);
    at.push(new THREE.Vector4(p.x * pull, p.y - r - 0.06, p.z * pull, r));
    if (i < glossyN) {
      glass.setMatrixAt(i, m);
      glass.setColorAt(i, i % 3 === 2 ? champagne : red);
    } else {
      const k = i - glossyN;
      dull.setMatrixAt(k, m);
      dull.setColorAt(k, k % 4 === 3 ? wine : gold);
    }
  });
  // The topper: a gold star on the leading shoot.
  const starMaterial = new THREE.MeshStandardMaterial({ color: '#e9c46a', metalness: 0.65, roughness: 0.28, emissive: new THREE.Color('#ffb347'), emissiveIntensity: 0.1 });
  const topper = new THREE.Mesh(star(), starMaterial);
  const starAt = v3(0, FIR_H + 0.25, 0);
  topper.position.copy(starAt);
  topper.rotation.y = -face;
  for (const o of [needles, trunk, glass, dull, topper]) {
    o.userData.ignoreRay = true;
    o.castShadow = o === needles || o === trunk;
    o.receiveShadow = true;
    group.add(o);
  }
  return { group, needles, starMaterial, starAt, spots, baubles: { glass, dull, glossyN, at } };
}
