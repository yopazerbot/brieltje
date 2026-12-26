import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { World } from './collision';
import type { Doors } from './doors';
import { fixtureGroup } from './furnishing';
import type { Glass } from './glass';
import type { DipSpec, DoorSpec, FixtureSpec, Prism, Ring, VillageData } from './houseData';
import { prismGeometry, surfaceMaterial } from './houseMeshes';
import { clearGlass } from './glassLook';
import { hitBoxMaterial } from './hitBox';
import type { GroundCuts } from './terrain';
import { ITEMS } from './furnishing';
import { addPets, type PetSpec, type Pets } from './pets';
import { bandsOf, WALK_INS } from '../../shared/homes.mjs';
import { PUBLIC_WALK_INS } from '../../shared/keet.mjs';
import { addInsideNames } from '../i18n';

/**
 * A house you can walk into: the end house of the new terrace at Molenhoek (in its street model), and the brick house on
 * Kapellenhoek (a model of its own). Each one's outside (src/data/<id>_shell.json) is public; its inside (an `EndInside`)
 * is private data that arrives with the home's right (world/insides.ts) and is added with `addInside`. Its
 * walls, floors, ceilings, stair and fittings are blocks (one mesh per surface, the
 * plain-coloured ones in one with their colour per vertex), its furniture the catalogue's pieces or
 * simple shapes in that style, its doors the house's door system and its windows breakable panes.
 *
 * It is drawn only within NEAR metres. Further off the street model's own panes and front door
 * stand in its openings (meshes of their own in the model, `shut`), so from afar it costs nothing
 * but its blocks for walking into, which only the spots near it ever look at.
 *
 * The sun's real-time shadow only covers the main house, so here the sun would light floors and
 * walls through the roof: the inside's surfaces take no direct sun (sunless), only the sky's and
 * the room's light, which world/indoorLight.ts makes warmer and stronger indoors.
 *
 * The end house's floor stands about 16 cm above the pavement in front, with a stone step at the front door. The
 * ground is cut out under the house and its garden, as for a pond, and a dip sets the ground for
 * walking there at the lawn's height, so the floors are what you stand on. The garden's lawn lies at
 * the floor's level, inside its fences, above the relief at the back, where it falls away (the street
 * model has the fences on gravel boards that take up the step, its terrace and its shed), drawn in
 * the ground's own material, which takes its look from where it lies. The brick house's plot is levelled the same way.
 *
 * What stands in for its inside until the inside comes: the end house keeps the village's plain block of it; the brick
 * house and the friends' house have their shell's `solids` (the house as lumps, and the slabs under its roofs). The
 * friends' house stands on the relief, its floor over the grass: it has no dip, no lawn and no ground cut out. Those of the lumps that fill the
 * inside go when the inside comes, whose own walls, floors, ceilings and roof slabs close the house again; the roof
 * slabs stay. While the home is locked a plain dark lining stands just inside its outer walls, so a pane without a
 * curtain shows no sky through the empty house.
 */
const NEAR = 60;
/** The end house's windows' numbers for breaking them (shared/homes.mjs WALK_INS). */
export const WALK_IN_GLASS = WALK_INS.molenhoek_end.glass;
/** A shell's solids from this high above the floor on are its roofs' slabs: they stay when the inside comes. */
const ROOF_SLABS = 3.3;

/** The shells, by home id (fetched with the village, never before). */
const SHELLS: Record<string, () => Promise<{ default: unknown }>> = {
  molenhoek_end: () => import('../data/molenhoek_end_shell.json'),
  kapellenhoek_home: () => import('../data/kapellenhoek_home_shell.json'),
  friends_house: () => import('../data/friends_house_shell.json'),
  molenhoek_home: () => import('../data/molenhoek_home_shell.json'),
  keet: () => import('../data/keet_shell.json'), // the café at the church: public, no home (world/keet.ts)
};

/** Which house to walk into, and how. */
export interface WalkInSpec {
  /** The home's id (shared/homes.mjs) */
  id: 'molenhoek_end' | 'kapellenhoek_home' | 'friends_house' | 'molenhoek_home' | 'keet';
  /** The model whose `shut` meshes (its panes and outside doors) stand in the openings from afar; null: none */
  model: THREE.Object3D | null;
  /**
   * The village's blocks of the house: 'molenhoek_end3' (the end house: the street model's plain block, which stands in
   * until the inside comes, and its plot's covers), or 'outline' (every block inside the shell's outline goes; the
   * shell's solids stand in)
   */
  village: 'molenhoek_end3' | 'outline';
  /** Whether the home is open to this player (src/world/homeLocks.ts): the lining shows only while it is not */
  open: () => boolean;
  /** Seconds on the shared clock (the same for every player), for its pets' rounds (world/pets.ts) */
  clock: () => number;
  /** Compiles a new part's shaders before it shows (main.ts precompile) */
  prepare?: (o: THREE.Object3D) => Promise<unknown>;
  /** Where this page's own camera is (its pets look at the player, never at another camera that draws the house) */
  viewer: () => THREE.Vector3;
}

interface Block {
  m: string;
  c?: string;
  y0: number;
  y1: number;
  p: Ring[];
  n?: string;
  /** 0: not walked into (drawn only) */
  s?: number;
  /** 0: not drawn (walked into only) */
  v?: number;
}

/** The end house's inside, as its pack carries it (the private molenhoek_end_inside.json). */
export interface EndInside {
  rooms: string[];
  prisms: Block[];
  parts: (string | number | number[][])[][];
  fixtures: FixtureSpec[];
  props: { model: string; x: number; y: number; z: number; yaw: number }[];
  /** The inside doors (and the outside ones the shell does not have), in the house's own frame */
  doors: DoorSpec[];
  /** Pets that live there (world/pets.ts), in the house's own frame */
  pets?: PetSpec[];
  /** Its rooms' names in the other language (i18n.ts addInsideNames: the repository holds none) */
  names?: { places?: Record<string, string>; doors?: Record<string, string>; en?: Record<string, string> };
}

/** The public shell. */
interface Shell {
  frame: { o: [number, number]; a: number; floor: number };
  centre: [number, number];
  outline: [number, number][];
  levels: { id: string; name: string; floor: number }[];
  /** The outside doors (the front door and the sliding door to the terrace) */
  doors: DoorSpec[];
  panes: { p: Ring[]; y0: number; y1: number; matte?: number }[];
  groundCuts: GroundCuts;
  /** The ground for walking set at the lawn's height (none for a house that stands on the relief) */
  dip?: DipSpec;
  /** The garden inside its fences, at the lawn's height (world x, z); none for a house whose garden lies on the relief */
  lawn?: { p: [number, number][]; y: number };
  /** The house's plot: the village's ground covers, hedges and fences in it give way to the garden */
  plot: [number, number][];
  /** The house as lumps for walking into until its inside comes, and its roofs' slabs (world x, z; the game's heights) */
  solids?: { p: Ring[]; y0: number; y1: number }[];
}

/** Patterns of the plain mesh (see patterns()). */
const PATTERN = { none: 0, tiles: 1, screed: 2, bath: 3, oak: 4, paint: 5, planks: 6, check: 7 };

/**
 * Each surface: the pattern the shader draws it with (no textures: every surface of the inside is in one mesh, one
 * draw), its roughness, its tint where a block gives none, and what it is walked and hit on as (its footsteps).
 */
const SURFACES: Record<string, { pattern: number; rough: number; tint: string; hit: string }> = {
  wall: { pattern: PATTERN.paint, rough: 0.9, tint: '#f4f1ec', hit: 'plaster' },
  ceiling: { pattern: PATTERN.paint, rough: 0.9, tint: '#f7f5f1', hit: 'plaster' },
  wood: { pattern: PATTERN.planks, rough: 0.6, tint: '#c9b79f', hit: 'floor_wood' },
  oak: { pattern: PATTERN.oak, rough: 0.5, tint: '#d9ad78', hit: 'stair' },
  tile: { pattern: PATTERN.tiles, rough: 0.42, tint: '#b3b4b3', hit: 'floor_tile' },
  concrete: { pattern: PATTERN.screed, rough: 0.8, tint: '#9a9b99', hit: 'concrete' },
  bath: { pattern: PATTERN.bath, rough: 0.3, tint: '#ededeb', hit: 'floor_bath' },
  c: { pattern: PATTERN.none, rough: 0.62, tint: '#efede8', hit: 'plaster' },
  cement: { pattern: PATTERN.check, rough: 0.55, tint: '#b9a888', hit: 'floor_tile' }, // the café's old cement tiles
};

const sunlessCache = new WeakMap<THREE.Material, THREE.Material>();
/** The lights' shader without the directional light's part (the sun: its light and its shadow map's lookups). */
export const NO_SUN = (() => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const start = chunk.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const end = chunk.indexOf('#endif', chunk.indexOf('#pragma unroll_loop_end', start));
  return start < 0 || end < 0 ? chunk : chunk.slice(0, start) + chunk.slice(end + '#endif'.length);
})();

/**
 * The sky's light without its reflection: the plain mesh's walls, floors and worktops reflect the light the sky
 * gives them (as rough surfaces do), not a picture of the sky, which indoors would be wrong anyway. One lookup in
 * the sky's map a pixel instead of two.
 */
const ROUGH_SKY = `
#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  iblIrradiance += getIBLIrradiance( geometryNormal );
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  radiance += iblIrradiance * RECIPROCAL_PI;
#endif
`;

/**
 * The material without the sun's direct light (the sky's and the room's still light it); the same
 * one for every use of a material. Glass and other see-through materials stay as they are.
 */
export function sunless<T extends THREE.Material>(m: T, patterned = false): T {
  const std = m as unknown as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial || m.transparent) return m;
  if (!patterned && sunlessCache.has(m)) return sunlessCache.get(m) as T;
  const s = m.clone();
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  s.onBeforeCompile = (shader, renderer) => {
    before.call(s, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', NO_SUN);
    if (patterned) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', ROUGH_SKY);
      patterns(shader);
    }
  };
  s.customProgramCacheKey = () => `${key}|sunless${patterned ? '|patterns' : ''}`;
  if (!patterned) sunlessCache.set(m, s);
  return s;
}

const singleCache = new WeakMap<THREE.Material, THREE.Material>();
/**
 * See-through glass in one pass: three.js draws a two-sided see-through mesh twice (its back faces, then its
 * front), which a thin closed pane doesn't need.
 */
function onePass(m: THREE.Material): THREE.Material {
  if (!m.transparent || m.side !== THREE.DoubleSide || m.forceSinglePass) return m; // (a clone would lose what its shader adds)
  let s = singleCache.get(m);
  if (!s) {
    s = m.clone();
    s.forceSinglePass = true;
    singleCache.set(m, s);
  }
  return s;
}

/**
 * The plain mesh's patterns, drawn in the shader (no texture): large grey floor tiles of 80 cm with a thin joint,
 * each a shade of its own; the garage's screed; small tiles; oak planks; the oak of
 * the stair and the worktops in its grain; faint clouds on the paint; all softly clouded but the plain parts. The
 * pattern and the roughness come per vertex (`look`). The floor's joints line up with the inside faces of the front
 * and the free side wall.
 */
function patterns(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.lampGlow = lampGlow;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 look;\nvarying vec2 vLook;\nvarying vec2 vTileUv;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLook = look;\nvTileUv = uv;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vLook;\nvarying vec2 vTileUv;\nuniform float lampGlow;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vLook.y;')
    // A lit lamp (the café's bulbs and opal shades, `look` below zero: no pattern): it glows in its own colour, most
    // where it faces you and less towards its edges, as lit opal glass does; a shade (-2) at a third of a bulb's, so
    // one close by keeps its shape instead of burning flat white.
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vLook.x < -0.5) totalEmissiveRadiance += diffuseColor.rgb * lampGlow * (vLook.x < -1.5 ? 0.33 : 1.0) * (0.35 + 0.65 * abs(dot(normal, normalize(vViewPosition))));')
    .replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      if (vLook.x > 0.5) {
        vec2 p = vTileUv;
        float cloud = 0.5 + 0.25 * sin(p.x * 2.3 + sin(p.y * 1.7)) * sin(p.y * 2.9 + sin(p.x * 1.3)) + 0.12 * sin(p.x * 9.1 + p.y * 7.3) * sin(p.y * 8.7 - p.x * 5.9);
        diffuseColor.rgb *= vLook.x > 4.5 && vLook.x < 5.5 ? 0.985 + 0.03 * cloud : 0.96 + 0.08 * cloud;
        if (vLook.x > 6.5) {
          // old cement tiles of 20 cm in a two-tone check (the café's): every other one darker, a thin joint
          vec2 q = (p - vec2(0.1)) / 0.2;
          vec2 f = (0.5 - abs(fract(q) - 0.5)) * 0.2;
          float d = min(f.x, f.y);
          float joint = 1.0 - smoothstep(0.0012, 0.0012 + max(fwidth(d), 1e-4) * 1.5, d);
          float id = fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= mix(1.0, 0.68, mod(floor(q.x) + floor(q.y), 2.0)) * (0.97 + 0.05 * id) * mix(1.0, 0.72, joint);
        } else if (vLook.x > 5.5) {
          // planks 19 cm wide and 1.2 m long, their ends staggered row by row, each a shade of its own
          float row = floor(p.y / 0.19);
          float x = p.x / 1.2 + fract(row * 0.37);
          vec2 f = vec2((0.5 - abs(fract(x) - 0.5)) * 1.2, (0.5 - abs(fract(p.y / 0.19) - 0.5)) * 0.19);
          float d = min(f.x, f.y);
          float joint = 1.0 - smoothstep(0.001, 0.001 + max(fwidth(d), 1e-4) * 1.5, d);
          float id = fract(sin(dot(vec2(row, floor(x)), vec2(12.9898, 78.233))) * 43758.5453);
          float grain = 0.5 + 0.5 * sin(p.x * 23.0 + 3.0 * sin(p.y * 31.0 + p.x * 1.3));
          diffuseColor.rgb *= (0.9 + 0.14 * id) * (0.95 + 0.06 * grain) * mix(1.0, 0.7, joint);
        } else if (vLook.x > 4.5) {
          // paint: the clouds alone, faint
        } else if (vLook.x > 3.5) {
          float grain = sin(p.x * 41.0 + 2.6 * sin(p.y * 2.3 + p.x * 0.7)) * 0.5 + 0.5;
          diffuseColor.rgb *= 0.9 + 0.08 * grain + 0.04 * sin(p.y * 13.0 + p.x * 3.0);
        } else if (vLook.x < 1.5 || vLook.x > 2.5) {
          bool bath = vLook.x > 2.5;
          vec2 size = bath ? vec2(0.6, 0.3) : vec2(0.8);
          vec2 q = (p - (bath ? vec2(0.0) : vec2(-0.40, 0.40))) / size;
          vec2 f = (0.5 - abs(fract(q) - 0.5)) * size; // metres to the joints across and along
          float d = min(f.x, f.y);
          float aa = max(fwidth(d), 1e-4);
          float joint = 1.0 - smoothstep(0.0016, 0.0016 + aa * 1.5, d);
          float id = fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= (bath ? 0.99 + 0.02 * id : 0.965 + 0.07 * id) * mix(1.0, bath ? 0.8 : 0.62, joint);
        }
      }`,
    );
}

/**
 * A colour per vertex for a geometry (made non-indexed so parts merge with blocks), and its `look`: the pattern
 * and roughness the plain mesh draws it with.
 */
function painted(g: THREE.BufferGeometry, hex: string, look: [number, number] = [PATTERN.none, 0.62]): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
  const c = new THREE.Color(hex);
  const colors = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const looks = new Float32Array(geo.attributes.position.count * 2);
  for (let i = 0; i < looks.length; i += 2) looks.set(look, i);
  geo.setAttribute('look', new THREE.BufferAttribute(looks, 2));
  return geo;
}

/**
 * How brightly the café's lamps glow (world/keet.ts sets it: more at night). Shared by every walk-in's plain mesh, but
 * only the café's lamp parts have the `look` that reads it (`LAMPS`); a home has none, so it looks as it did.
 */
export const lampGlow = { value: 1.5 };
/** The café's lamp parts by their colour (tools/keet_fittings.py BULB and OPAL), lit: a bulb's `look` -1, a shade's -2. */
const LAMPS = new Map([['#ffd9a0', -1], ['#efe6cf', -2]]);
const lit = (g: THREE.BufferGeometry, look: number): THREE.BufferGeometry => {
  const looks = g.getAttribute('look') as THREE.BufferAttribute | undefined;
  if (looks) for (let i = 0; i < looks.count; i++) looks.setX(i, look);
  return g;
};

/** One of the café's parts, glowing if it is a lamp's (also for world/cafeLook.ts). */
export function litPart(p: (string | number | number[][])[]): THREE.BufferGeometry {
  const look = p.map((v) => (typeof v === 'string' ? LAMPS.get(v.toLowerCase()) : undefined)).find((v) => v !== undefined);
  return look !== undefined ? lit(part(p), look) : part(p);
}

const UP = new THREE.Vector3(0, 1, 0);

/** The simple shapes of private-src/tools/molenhoek_end_inside.py (box, rod, lathe, oval, beam, curtain), in the house's own frame. */
export function part(p: (string | number | number[][])[]): THREE.BufferGeometry {
  const n = (i: number) => p[i] as number;
  switch (p[0]) {
    case 'b': { // box: x y z (bottom), w h d, yaw
      const g = new THREE.BoxGeometry(n(4), n(5), n(6)).translate(0, n(5) / 2, 0).rotateY(n(7)).translate(n(1), n(2), n(3));
      const look = SURFACES[String(p[9])] ?? SURFACES.c; // its surface (oak), else plain
      return painted(g, p[8] as string, [look.pattern, look.rough]);
    }
    case 'r': { // rod from a to b
      const a = new THREE.Vector3(n(1), n(2), n(3));
      const b = new THREE.Vector3(n(4), n(5), n(6));
      const dir = b.clone().sub(a);
      const g = new THREE.CylinderGeometry(n(7), n(7), dir.length(), n(9), 1, true);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      return painted(g, p[8] as string);
    }
    case 'l': { // lathe: a profile of (radius, height) round a vertical axis
      const pts = (p[4] as number[][]).map(([r, h]) => new THREE.Vector2(r, h));
      return painted(new THREE.LatheGeometry(pts, n(6)).translate(n(1), n(2), n(3)), p[5] as string);
    }
    case 'e': { // an oval slab: radii across x and z, height
      const g = new THREE.CylinderGeometry(1, 1, n(6), 32).scale(n(4), 1, n(5)).translate(n(1), n(2) + n(6) / 2, n(3));
      return painted(g, p[7] as string);
    }
    case 'k': { // a beam from a to b, w across and h high
      const a = new THREE.Vector3(n(1), n(2), n(3));
      const b = new THREE.Vector3(n(4), n(5), n(6));
      const x = b.clone().sub(a);
      const len = x.length();
      x.normalize();
      const z = x.clone().cross(UP);
      if (z.lengthSq() < 1e-6) z.set(1, 0, 0);
      z.normalize();
      const y = z.clone().cross(x).normalize();
      const g = new THREE.BoxGeometry(len, n(8), n(7));
      g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
      return painted(g, p[9] as string);
    }
    case 's': { // a curtain from (x0, z0) to (x1, z1), folds of depth amp, both sides
      const [x0, z0, x1, z1, y0, y1, amp, folds] = [1, 2, 3, 4, 5, 6, 7, 8].map(n);
      const len = Math.hypot(x1 - x0, z1 - z0);
      const tx = (x1 - x0) / len;
      const tz = (z1 - z0) / len;
      const segs = folds * 6;
      const pos: number[] = [];
      const at = (k: number, y: number) => {
        const u = k / segs;
        const off = amp * Math.sin(u * folds * Math.PI * 2);
        return [x0 + tx * len * u - tz * off, y, z0 + tz * len * u + tx * off];
      };
      for (let k = 0; k < segs; k++) {
        const [a, b, c, d] = [at(k, y0), at(k + 1, y0), at(k + 1, y1), at(k, y1)];
        pos.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c);
      }
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return painted(g, p[9] as string);
    }
  }
  return new THREE.BufferGeometry();
}

export interface WalkIn {
  /** Its inside near it, nothing from afar (added to the scene) */
  readonly group: THREE.Object3D;
  /** The names of its rooms (indoors there) */
  readonly rooms: string[];
  /** Whether a block of the village data is the one it replaces (its plain block and roof) */
  replaces(p: Prism): boolean;
  /** Whether a block of the village data is the plain block of the house itself: it stays in the world for walking until the inside comes */
  standIn(p: Prism): boolean;
  /** Where the ground is cut out under it (its terrace too), for the ground's pieces */
  readonly groundCuts: GroundCuts;
  /** Its outside doors in the house's door system and its windows with the other panes (the shell) */
  install(world: World, doors: Doors, glass: Glass): void;
  /** The village's plain blocks of the house (their numbers in the world) that the inside's walls take the place of */
  holdStandIns(indices: number[]): void;
  /** The brick house: the village's ground covers in its plot give way (before the village's tiles are built), as its garden lies level */
  clearPlot(village: VillageData): void;
  /** Its inside has come: its walls and floors for walking into, furniture, inner doors */
  addInside(pack: EndInside, world: World, doors: Doors, glass: Glass): void;
  /** Its outline seen from above (world x, z) */
  readonly outline: [number, number][];
  /** Its middle (x, z) */
  readonly middle: [number, number];
  /** Its inside's walls, floors and furniture are drawn, or not: while its rooms with their light are (world/homeRooms.ts) */
  plain(on: boolean): void;
  /** Whether (x, z) lies inside it */
  contains(x: number, z: number): boolean;
  /** The brick house: whether (x, z) lies in its levelled plot (what stood there for the old house goes); never for the end house */
  inPlot(x: number, z: number): boolean;
  /** Whether (x, z) lies in it or in its garden, inside the garden's fences */
  encloses(x: number, z: number): boolean;
  /** The garden's lawn at the floor's level, in the ground's material (`material`: the ground's own) */
  lawn(material: THREE.Material): THREE.Mesh;
  /** Its ground floor's height when (x, z) lies inside it */
  floorAt(x: number, z: number): number | null;
  /** The floor's name for feet at that height inside it, else null */
  level(x: number, z: number, feet: number): string | null;
  /** Its walls and floors in the world and how high its floors lie, for the minimap (ui/minimap.ts addBuilding): nothing before its inside is in */
  floors(): { blocks: Prism[]; heights: number[] };
}

/** How far (x, z) lies from the outline's edges. */
function edgeDistance(x: number, z: number, ring: [number, number][]): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const dx = ring[i][0] - ax;
    const dz = ring[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

const middleOf = (r: Ring): [number, number] => [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length];

function inside(x: number, z: number, ring: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** A ring moved inwards by `d` (each edge along its normal; the rings here are simple, with square corners). */
function insetRing(ring: [number, number][], d: number): [number, number][] {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  const s = area > 0 ? 1 : -1;
  const n = ring.length;
  const lines = ring.map((p, i) => {
    const q = ring[(i + 1) % n];
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = (-(q[1] - p[1]) / L) * s;
    const nz = ((q[0] - p[0]) / L) * s;
    return { p: [p[0] + nx * d, p[1] + nz * d], t: [(q[0] - p[0]) / L, (q[1] - p[1]) / L] };
  });
  return lines.map((b, i) => {
    const a = lines[(i + n - 1) % n];
    const den = a.t[0] * b.t[1] - a.t[1] * b.t[0];
    if (Math.abs(den) < 1e-9) return [b.p[0], b.p[1]] as [number, number];
    const k = ((b.p[0] - a.p[0]) * b.t[1] - (b.p[1] - a.p[1]) * b.t[0]) / den;
    return [a.p[0] + a.t[0] * k, a.p[1] + a.t[1] * k] as [number, number];
  });
}

/**
 * The plain dark lining of a locked home: walls just inside its outer ones and a lid under each floor's ceiling, from its
 * bands (shared/homes.mjs, 20 cm inside the outer faces) moved in to 45 cm. World coordinates. Drawn unlit, from inside.
 */
function lining(id: string, floor: number): THREE.Mesh {
  const pos: number[] = [];
  for (const b of bandsOf(id)) {
    const ring = insetRing(b.ring as [number, number][], 0.25);
    const y0 = Math.max(b.y0, floor - 0.05);
    const y1 = Math.min(b.y1, y0 + 2.75);
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % ring.length];
      pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
    }
    const lid = new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, y1, 0);
    const p = lid.toNonIndexed().attributes.position;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#17171a', side: THREE.DoubleSide }));
  mesh.name = 'walk-in lining';
  mesh.userData.ignoreRay = true;
  mesh.raycast = () => {};
  return mesh;
}

/**
 * A house to walk into, once the village is in (`spec`: which, its model). Its shell is public: the outside doors, the
 * windows, the lawn, the ground cut out under it. Its inside (walls, floors, furniture, inner doors) comes later with
 * the home's right (`addInside`, see world/insides.ts), and is not in the repository.
 */
export async function loadWalkIn(renderer: THREE.WebGLRenderer, spec: WalkInSpec): Promise<WalkIn> {
  const data = (await SHELLS[spec.id]()).default as Shell;
  const model = spec.model;
  const range = WALK_INS[spec.id as keyof typeof WALK_INS] ?? PUBLIC_WALK_INS[spec.id as keyof typeof PUBLIC_WALK_INS];
  const { o, a, floor } = data.frame;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const toWorld = ([x, z]: [number, number]): [number, number] => [o[0] + x * c + z * s, o[1] - x * s + z * c];
  const turn = ([x, z]: [number, number]): [number, number] => [x * c + z * s, -x * s + z * c];
  const [cx, cz] = data.centre;

  // Near: the shell in the house's own frame (the inside joins it in addInside), and the doors (placed in the world by the door system).
  const lod = new THREE.LOD();
  lod.position.set(cx, floor, cz);
  const near = new THREE.Group();
  near.position.set(-cx, -floor, -cz);
  const local = new THREE.Group();
  local.position.set(o[0], floor, o[1]);
  local.rotation.y = a;
  const outDoors = new THREE.Group(); // the front door and the sliding door to the terrace
  const inDoors = new THREE.Group(); // the inside doors: drawn only from inside or close to the house
  near.add(local, outDoors, inDoors);
  lod.addLevel(near, 0);
  lod.addLevel(new THREE.Object3D(), NEAR);
  lod.name = 'walk-in';
  lod.userData.indoors = true; // its doors' leaves stand in a mirror that sees no window too (main.ts outdoorsAside)

  // Blocks and shapes of the inside: one mesh, coloured per vertex, its patterns drawn in the shader (empty until the inside comes).
  const solid: THREE.BufferGeometry[] = [];
  const fixed: THREE.BufferGeometry[] = [];
  const plain = new THREE.Mesh(new THREE.BufferGeometry(), sunless(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), true));
  plain.name = 'walk-in:plain';
  plain.userData.material = 'plaster';
  // Its depth first, without colour: then each pixel of it is shaded once, by the surface in front, and not also
  // by the walls, rooms and floor behind it that one draw would otherwise shade in whatever order they come.
  const early = new THREE.Mesh(plain.geometry, new THREE.MeshBasicMaterial({ colorWrite: false }));
  early.name = 'walk-in:depth';
  early.renderOrder = -1;
  early.userData.ignoreRay = true;
  local.add(early, plain);

  // The windows: all the glass in one mesh (a mesh a pane would be some twenty draws), made again when a pane
  // breaks or is mended. Each pane has a stand-in that isn't drawn, for shots
  // and blasts to find and for breaking (world/glass.ts hides it).
  const panes = new Map<number, THREE.Mesh>();
  const paneGeos = data.panes.map((p) => prismGeometry({ m: 'glass', y0: p.y0, y1: p.y1, p: p.p }));
  const broken = new Set<number>();
  // The glass's own see-through and colour per vertex: clear as the house's windows, the side light frosted. The brick
  // house's panes fill their whole openings, its model's frames and glazing bars outside them: a pale sheet over those
  // drew a second, washed-out set of bars from inside, so its glass is only a faint sheen.
  const clearAlpha = spec.village === 'outline' ? 0.03 : 0.18;
  const tinted = (g: THREE.BufferGeometry, matte: boolean) => {
    const rgba = matte ? [0.87, 0.87, 0.88, 0.86] : [1, 1, 1, clearAlpha];
    const c = new Float32Array(g.attributes.position.count * 4);
    for (let i = 0; i < c.length; i += 4) c.set(rgba, i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    return g;
  };
  paneGeos.forEach((g, i) => tinted(g, !!data.panes[i].matte));
  const glassMat = clearGlass(surfaceMaterial('glass', renderer).clone() as THREE.MeshPhysicalMaterial); // a clone loses the look's shader: again (world/glassLook.ts)
  glassMat.vertexColors = true;
  glassMat.opacity = 1;
  glassMat.forceSinglePass = true; // a thin closed pane needs no second pass (see onePass)
  const glassAll = new THREE.Mesh(new THREE.BufferGeometry(), glassMat);
  let bare = false; // its rooms with their light are drawn in place of the plain inside
  const furniture: THREE.Object3D[] = [];
  const drawGlass = () => {
    const live = [...(bare ? [] : fixed), ...paneGeos.filter((_, i) => !broken.has(i))];
    glassAll.geometry.dispose();
    glassAll.geometry = live.length ? mergeGeometries(live) : new THREE.BufferGeometry();
  };
  drawGlass();
  glassAll.renderOrder = 1;
  glassAll.userData.ignoreRay = true; // shots find the stand-ins (and pass the shower's screen)
  local.add(glassAll);
  paneGeos.forEach((geo, i) => {
    const pane = new THREE.Mesh(geo, hitBoxMaterial); // unseen: a stand-in for shots
    pane.userData.glassIndex = range.glass + i;
    panes.set(range.glass + i, pane);
    local.add(pane);
  });

  // Far off, the model's own panes and front door in the openings; near, none.
  model?.updateMatrixWorld(true);
  const centre = new THREE.Vector3(cx, floor, cz);
  const shut: THREE.Mesh[] = [];
  model?.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).userData.shut) shut.push(mesh);
  });
  for (const mesh of shut) {
    const parent = mesh.parent!;
    const swap = new THREE.LOD();
    swap.position.copy(parent.worldToLocal(centre.clone()));
    mesh.position.sub(swap.position);
    parent.add(swap);
    swap.addLevel(new THREE.Object3D(), 0);
    swap.addLevel(mesh, NEAR);
  }

  // For walking into: the blocks in the world, the panes apart (they break).
  const world = (b: { p: Ring[]; y0: number; y1: number }, m: string, n?: string): Prism => ({
    m, y0: b.y0 + floor, y1: b.y1 + floor, p: b.p.map((r) => r.map((q) => toWorld(q))), ...(n ? { n } : {}),
  });
  const paneBlocks = data.panes.map((p) => world(p, 'glass'));
  // Door glass counts from the house's own number (shared/homes.mjs WALK_INS): the shell's doors first, then the
  // inside's (the same on every computer).
  let glassNo = range.doorGlass;
  const inFrame = (list: DoorSpec[]): DoorSpec[] => list.map((d) => ({
    ...d,
    y0: d.y0 + floor,
    y1: d.y1 + floor,
    panels: d.panels.map((p) => ({ ...p, a: toWorld(p.a), b: toWorld(p.b), ...(p.slide ? { slide: turn(p.slide) } : {}), ...(p.glass ? { glassNo: glassNo++ } : {}) })),
  }));
  const doorSpecs = inFrame(data.doors);
  // The shell's solids (the brick house): those that fill the inside stand in until it comes; the roofs' slabs stay.
  // A lump fills the inside: it starts below the roofs and covers the middle of the upper floor (the wing's and the
  // main roof's slabs do neither).
  const solids = (data.solids ?? []).map((b) => ({ m: 'nb_red', y0: b.y0, y1: b.y1, p: b.p }) as Prism);
  const top = bandsOf(spec.id).at(-1)?.ring ?? [];
  // A house with no bands (the café: no home) takes its shell's middle.
  const mid: [number, number] = top.length ? [top.reduce((t, q) => t + q[0], 0) / top.length, top.reduce((t, q) => t + q[1], 0) / top.length] : [cx, cz];
  const fills = solids.map((b) => b.y0 < floor + ROOF_SLABS && inside(mid[0], mid[1], b.p[0]));
  let firstSolid = -1;
  const liner = spec.village === 'outline' && top.length ? lining(spec.id, floor) : null; // none for a house with no bands (the café)
  // The friends' houses throw their own shadow (world/houseFine.ts): with one shut the sun mustn't come through it either.
  if (liner) liner.castShadow = spec.id === 'friends_house' || spec.id === 'molenhoek_home';
  if (liner) near.add(liner);

  const outline = data.outline;
  // What is drawn first: from outside the street model's walls, so their depth turns away the inside behind them
  // before it is shaded; from inside the inside, so its walls turn away the world beyond them. three.js sorts by
  // each mesh's origin, which for the merged inside is a corner of the house, so it is set here per frame.
  let fromInside: boolean | null = null;
  const eye = new THREE.Vector3();
  const lodUpdate = lod.update.bind(lod);
  lod.update = (camera: THREE.Camera) => {
    lodUpdate(camera);
    camera.getWorldPosition(eye);
    const now = inside(eye.x, eye.z, outline) && eye.y < floor + 6.2;
    if (now !== fromInside) {
      fromInside = now;
      local.renderOrder = outDoors.renderOrder = inDoors.renderOrder = now ? -1 : 2; // a group's order comes first in the sort
    }
    // Seen through the glass front door from the street: closer than 3 m only, the hall's doors looked open from further off.
    inDoors.visible = now || edgeDistance(eye.x, eye.z, outline) < 15;
    if (liner) liner.visible = !spec.open();
    // Its pets, once a frame (this runs for every camera that draws it: a reflection's or a shadow's too, whose place
    // the dog's look must never follow): drawn near only, they move only then.
    const t = performance.now();
    if (pets && t - petsAt > 4) {
      pets.update(Math.min(0.1, (t - petsAt) / 1000));
      petsAt = t;
    }
  };
  let pets: Pets | null = null;
  let petsAt = performance.now();
  const mine = (p: Prism) => {
    const r = p.p[0];
    const mx = r.reduce((t, q) => t + q[0], 0) / r.length;
    const mz = r.reduce((t, q) => t + q[1], 0) / r.length;
    return inside(mx, mz, outline);
  };
  const contains = (x: number, z: number) => inside(x, z, outline);
  // The village's ground covers, hedges and fences in the plot (world/streetModel.ts marks them): neither drawn nor
  // walked on, as the garden lies at the floor's level, not on the relief they follow.
  const inPlot = (p: Prism) => {
    const r = p.p[0];
    const mx = r.reduce((t, q) => t + q[0], 0) / r.length;
    const mz = r.reduce((t, q) => t + q[1], 0) / r.length;
    return inside(mx, mz, data.plot) || edgeDistance(mx, mz, data.plot) < 0.3;
  };
  const rooms: string[] = [];
  let walls: Prism[] = [];
  let standIns: number[] = [];
  const look = (m: THREE.Material) => (m.transparent ? onePass(m) : sunless(m));
  const outside = (d: DoorSpec) => d.panels.some((p) => p.outside);
  const outlined = spec.village === 'outline';
  return {
    group: lod,
    rooms,
    groundCuts: data.groundCuts,
    // The brick house: every block of the village (or of the street model it stood in) inside its outline.
    replaces: (p) => (outlined ? p.d === undefined && mine(p) : p.lm === 'molenhoek_end3' && (p.d === undefined ? mine(p) : inPlot(p))),
    standIn: (p) => !outlined && p.lm === 'molenhoek_end3' && p.d === undefined && mine(p),
    holdStandIns(indices) {
      standIns = indices;
    },
    clearPlot(village) {
      if (!outlined) return; // the end house's covers are marked by world/streetModel.ts
      // A cover with its middle or a corner in the plot: the garden lies at the floor's level, not on the relief.
      village.prisms = (village.prisms ?? []).filter(
        (p) => p.d === undefined || /hedge|fence/.test(p.m) || !(inside(...middleOf(p.p[0]), data.plot) || p.p[0].some(([x, z]) => inside(x, z, data.plot))),
      );
    },
    install(w, doors, glass) {
      if (data.dip) w.addDips([data.dip]);
      if (solids.length) firstSolid = w.addPrisms(solids);
      const first = w.addPrisms(paneBlocks);
      glass.add(panes, (i, gone) => {
        w.setSolid(first + i - range.glass, !gone);
        if (gone) broken.add(i - range.glass);
        else broken.delete(i - range.glass);
        drawGlass();
      });
      glass.add(doors.add(doorSpecs, outDoors, look), (i, gone) => doors.setBroken(i, gone));
    },
    addInside(pack, w, doors, glass) {
      // The surfaces and shapes of the inside, in one mesh.
      for (const b of pack.prisms) {
        if (b.v === 0) continue;
        const g = prismGeometry({ m: b.m, y0: b.y0, y1: b.y1, p: b.p });
        if (b.m === 'glassfix') {
          fixed.push(tinted(g, false));
          continue;
        }
        const spec = SURFACES[b.m] ?? SURFACES.c;
        solid.push(painted(g, b.c ?? spec.tint, [spec.pattern, spec.rough]));
      }
      for (const p of pack.parts) solid.push(spec.id === 'keet' ? litPart(p) : part(p)); // the café's bulbs and shades glow
      plain.geometry.dispose();
      plain.geometry = early.geometry = mergeGeometries(solid);
      drawGlass();

      // Furniture: the catalogue's pieces, in the house's own frame (the brick house's only of the kinds the catalogue has:
      // one not there yet is left out). No shadows from them: the sun's would fall only inside, where it is not drawn (see sunless).
      const known = new Set(ITEMS.map((item) => item.id));
      const pieces = fixtureGroup(outlined ? pack.fixtures.filter((f) => known.has(f.item)) : pack.fixtures, (m) => sunless(m), false);
      if (pieces) {
        // Seen once its shaders are made, beside the game: shown at once, the game stood still for a second as the code opened the door.
        const hung = new THREE.Group().add(pieces);
        hung.visible = !spec.prepare;
        void spec.prepare?.(hung).catch(() => undefined).then(() => (hung.visible = true));
        local.add(hung);
        furniture.push(pieces);
        pieces.visible = !bare;
      }
      // Its pets (their model is fetched only now, with the inside).
      if (pack.pets?.length) pets = addPets(local, pack.pets, spec.clock, spec.viewer, { look: (m) => sunless(m), prepare: spec.prepare });

      // The toilets (our own model, tools/toilet.py), glossy, into the plain mesh once they come.
      if (pack.props.length) {
        void new GLTFLoader().loadAsync('/models/toilet.glb').then((gltf) => {
          gltf.scene.updateMatrixWorld(true);
          const parts = [...solid];
          gltf.scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const color = '#' + (mesh.material as THREE.MeshStandardMaterial).color.getHexString(THREE.SRGBColorSpace);
            for (const p of pack.props) {
              const at = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z).multiply(mesh.matrixWorld);
              parts.push(painted(mesh.geometry.clone().applyMatrix4(at), color, [PATTERN.none, 0.2]));
            }
          });
          plain.geometry.dispose();
          plain.geometry = early.geometry = mergeGeometries(parts);
        }, () => {}); // no model: no toilets
      }

      // For walking into: the blocks in the world, in place of the village's plain block of the house.
      const blocks = pack.prisms.filter((b) => b.s !== 0 && b.m !== 'glassfix').map((b) => world(b, SURFACES[b.m]?.hit ?? 'plaster', b.n));
      blocks.push(...pack.prisms.filter((b) => b.m === 'glassfix').map((b) => world(b, 'glass')));
      w.addPrisms(blocks);
      walls = [...blocks, ...paneBlocks];
      for (const i of standIns) w.setSolid(i, false);
      if (firstSolid >= 0) fills.forEach((fill, i) => fill && w.setSolid(firstSolid + i, false));
      const specs = inFrame(pack.doors);
      glass.add(doors.add(specs.filter(outside), outDoors, look), (i, gone) => doors.setBroken(i, gone));
      glass.add(doors.add(specs.filter((d) => !outside(d)), inDoors, look), (i, gone) => doors.setBroken(i, gone));
      inDoors.traverse((o) => (o.castShadow = false)); // inside, nothing takes the sun's shadow
      rooms.push(...pack.rooms);
      addInsideNames(pack.names, spec.id); // its rooms' English names: for this home only
    },
    outline,
    middle: [cx, cz],
    plain(on) {
      bare = !on;
      for (const o of [plain, early, ...furniture]) o.visible = on;
      drawGlass(); // with or without the inside's own fixed glass
    },
    contains,
    inPlot: (x, z) => outlined && inside(x, z, data.plot),
    encloses: (x, z) => contains(x, z) || (!!data.lawn && inside(x, z, data.lawn.p)),
    lawn(material) {
      const lawn = data.lawn ?? { p: [], y: floor };
      const shape = new THREE.Shape(lawn.p.map(([x, z]) => new THREE.Vector2(x, -z)));
      // As the ground's pieces: positions in the world, texture coordinates (x, -z) in metres.
      const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, lawn.y, 0);
      const mesh = new THREE.Mesh(g, material);
      mesh.name = 'end house lawn';
      mesh.receiveShadow = true;
      mesh.renderOrder = 1; // as the ground
      mesh.userData.material = 'grass';
      return mesh;
    },
    floorAt: (x, z) => (contains(x, z) ? floor : null),
    level(x, z, feet) {
      if (!contains(x, z)) return null;
      let name = data.levels[0].name;
      for (const lv of data.levels) if (feet - floor >= lv.floor - 0.3) name = lv.name;
      return name;
    },
    floors: () => ({ blocks: walls, heights: data.levels.map((lv) => floor + lv.floor) }),
  };
}
