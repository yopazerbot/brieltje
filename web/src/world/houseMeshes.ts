import * as THREE from 'three';
import { isVeil, softCut, VEIL_ORDER } from './softCut';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Prism } from './houseData';
import { solidNormals } from './normals';
import { terrain } from './terrain';
import { hedgeKind, rustle } from './wind';
import sizes from '../../public/textures/sizes.json';
import { textureNormalScale } from './surfaceFinish';
import { loadTexture, setSharpness, textureReady } from './textureFiles';
import { reliefOf, roughFromPicture } from './texturePictures';
import { HEDGE_ROUGH, HEDGE_TILE, hedgeTexture } from './hedgeLeaves';
import { noGlare } from './noGlare';
import { snowy } from './snowCover';
import { clearGlass, glass as streetGlass, usesProbe } from './glassLook';
import { claimOf, clipDiagonal, clipToBox, coverPieces, coverRank, groundLayers, markClaimed, RANK, takeCoverCuts, type CoverAsk, type Pt } from './groundLayers';
import { evenConcrete } from './concreteTone';
import { openwork } from './openwork';
import { slatBlock } from './slats';

export { clipDiagonal, clipToBox };

/** Real-world width of each texture tile in metres (from Poly Haven, or our own brick). */
const TILE: Record<string, number> = sizes;

interface MatSpec {
  tex?: string;
  /** Texture has only a colour map (our generated ones) */
  colorOnly?: boolean;
  emissive?: string;
  tint?: string;
  rough?: number;
  metal?: number;
  normalScale?: number;
  rotate?: boolean; // turn the texture 90 degrees (vertical planks)
  /** Another colour map over the same normal and roughness maps (`tex`) */
  color?: string;
  /** No roughness map: `rough` everywhere */
  evenRough?: boolean;
}

const SPECS: Record<string, MatSpec> = {
  // The main house's slim, nearly white brick in grey joints (tools/house_brick.py), laid by hand on Medium and up (ownBrick)
  brick: { tex: 'house_brick', rough: 0.92, evenRough: true, normalScale: 1 },
  plaster: { tex: 'plaster', tint: '#f4f1ec', normalScale: 0.35 },
  ceiling: { tex: 'plaster', tint: '#f7f5f1', normalScale: 0.25 },
  floor_tile: { tex: 'floor_tile', tint: '#e6e4e0', normalScale: 0.6 }, // stone tiles of 60 x 120 in mixed warm greys
  floor_wood: { tex: 'floor_wood', tint: '#cccdd6', normalScale: 0.6 }, // greige, a touch darker than the laminate photo
  floor_bath: { tex: 'floor_bath', tint: '#ededeb', normalScale: 0.6 },
  terrace: { tex: 'floor_tile', tint: '#c3c1bd', normalScale: 0.8 }, // the same tiles outside: brighter, they went white in the sun
  paving: { tex: 'microcement', tint: '#d6d4d0', normalScale: 0.6 }, // the main house's drive and paths: smooth light concrete, poured in panels (tools/garden.py)
  road: { tex: 'road_concrete', tint: '#c9c3b5', normalScale: 1 }, // Briel: pale old concrete (orthophoto); the streets' own (world/roadDetail.ts)
  // What the aerial photo shows around the neighbours' houses (tools/street.py)
  pave_light: { tex: 'pavers', tint: '#cdc9c2', normalScale: 0.8 }, // light grey concrete pavers
  pave_warm: { tex: 'pavers', tint: '#cbbfae', normalScale: 0.8 }, // beige pavers
  // Grey concrete clinkers in stretcher bond: Smetlede's church square and main street. Street View showed them dark;
  // Yoshi's photos of 5 November show a light warm grey (sunlit about 165/160/143), so lighter and a little warmer.
  pave_grey: { tex: 'clinker', tint: '#c2bdb1', normalScale: 0.8 },
  pave_walk: { tex: 'street_pavers', tint: '#a39f96', normalScale: 1 }, // the streets' pavements (world/roadDetail.ts): plain grey concrete pavers, tinted per street
  gravel: { tex: 'gravel', tint: '#d6cab5' },
  track: { tex: 'gravel', tint: '#b7a184' }, // the wheel ruts of the field tracks
  bed_soil: { tex: 'gravel', tint: '#58442f' }, // the bark on the front gardens' beds (world/frontGardens.ts)
  pool_water: { tint: '#3e9fbe', rough: 0.04, metal: 0.1 },
  pole: { tex: 'concrete', tint: '#c8cbc5', normalScale: 0.6 }, // the concrete poles along the road: weathered grey as on Street View (3 Dec 2026)
  // The fields round about, as the aerial photo shows them (tools/street.py)
  field_soil: { tex: 'field', tint: '#d9c6a6' }, // light ploughed soil
  field_dark: { tex: 'field', tint: '#9c8064' }, // darker, damp soil
  field_crop: { tex: 'field', tint: '#9aa070' }, // crops and nursery rows: green over soil
  forest: { tex: 'field', tint: '#6e6648' }, // the floor of the woods: leaf litter
  concrete: { tex: 'concrete', tint: '#e8e4dc', normalScale: 0.5 },
  cladding: { tex: 'cladding' }, // vertical slats (generated)
  slats: { tex: 'stair', tint: '#a99b9a', normalScale: 0.5 }, // wood in real slats (world/slats.ts), a shade each per corner
  glass_edge: { tint: '#a7c8bb', rough: 0.2 }, // the polished top of a glass railing: green, as thick glass is seen along it
  plinth: { tex: 'plaster', tint: '#cdc8be', normalScale: 0.3 }, // smooth light render under the facing brick
  stair: { tex: 'stair', tint: '#e8d8c4' },
  hedge: { tex: 'hedge', tint: '#7fa06a', normalScale: 1.5 },
  bed: { tex: 'gravel', tint: '#58442f', rough: 1, evenRough: true }, // bark mulch in the planted borders (tools/garden.py)
  roof: { tint: '#3b3c3e', rough: 0.85 },
  nb_wall: { tex: 'brick', tint: '#c48a72', normalScale: 1.0 }, // neighbours: red-brown brick
  // Neighbours' houses (tools/facades.py): standard bricks in the street's colours
  nb_red: { tex: 'nb_brick', tint: '#b5644c' },
  nb_brown: { tex: 'nb_brick', tint: '#8e5a44' },
  nb_yellow: { tex: 'nb_brick', tint: '#d4b88f' },
  nb_white: { tex: 'nb_brick', tint: '#f2eee6', normalScale: 0.6 },
  nb_grey: { tex: 'nb_brick', tint: '#a39c93' },
  nb_dark: { tex: 'nb_brick', tint: '#4b4a49' }, // anthracite or black brick, blue-stone plinths
  nb_roof: { tint: '#45403c', rough: 0.9 },
  nb_hedge: { tex: 'hedge', tint: '#7fa06a', normalScale: 1.5 }, // between gardens
  kerb: { tex: 'concrete', tint: '#dcd8d0', normalScale: 0.5 }, // concrete edge strip along the road
  // The streets in detail (world/roadDetail.ts): concrete slabs, asphalt and concrete tiles, tinted per vertex
  rd_concrete: { tex: 'road_concrete', tint: '#c9c3b5', normalScale: 1 },
  rd_asphalt: { tex: 'asphalt', tint: '#7b7872', normalScale: 1 },
  rd_tiles: { tex: 'terrace', tint: '#bdbab2', normalScale: 0.7 },
  // The old bungalow down the lane (tools/old_house.py)
  old_brick: { tex: 'brick', tint: '#f6efe2', normalScale: 1.0 },
  old_plinth: { tex: 'brick', tint: '#6e5a50', normalScale: 1.0 },
  old_plaster: { tex: 'plaster', tint: '#f1ece2', normalScale: 0.35 },
  old_ceiling: { tex: 'plaster', tint: '#f4f1ea', normalScale: 0.25 },
  old_floor: { tex: 'floor_tile', tint: '#d9cbb3', normalScale: 0.6 },
  old_wood: { tex: 'floor_wood', tint: '#e8d6bd', normalScale: 0.6 }, // upper floor boards and the stair
  old_stone: { tint: '#e6e1d6', rough: 0.85 },
  old_frame: { tint: '#f3f1ec', rough: 0.5 },
  old_roof_flat: { tint: '#3d3a38', rough: 0.9 },
  rail: { tint: '#1f2124', rough: 0.4, metal: 0.8 },
  // Fittings and finishes
  oak: { tex: 'stair', tint: '#f6ead8', normalScale: 0.4 },
  walnut: { tex: 'stair', tint: '#8c5b3e', normalScale: 0.4 },
  veneer: { tex: 'stair', tint: '#d7d6ff', normalScale: 0.4 }, // rosy wood veneer: the oak photo made pinker
  terracotta: { tint: '#b4624a', rough: 0.55 },
  terrazzo: { tex: 'terrazzo', colorOnly: true, rough: 0.35 },
  rust_tile: { tex: 'rust_tile', normalScale: 0.8 }, // terracotta tiles, 7.5 x 30 cm upright, a paler glaze in bands
  microcement: { tex: 'microcement', normalScale: 0.4 }, // warm grey micro-cement on walls and floors
  pink_tile: { tex: 'floor_bath', tint: '#ecd2c6', normalScale: 0.5 },
  pink: { tint: '#d9b6a7', rough: 0.6 },
  stone: { tint: '#ece8e1', rough: 0.35 },
  bluestone: { tex: 'concrete', tint: '#6b7177', rough: 0.7, normalScale: 0.4 }, // window sills in Belgian blue hardstone
  ceramic: { tint: '#f7f6f2', rough: 0.15 },
  black_glass: { tint: '#0c0c0e', rough: 0.15, metal: 0 },
  steel: { tint: '#9ea3a8', rough: 0.3, metal: 1 },
  alu: { tint: '#4d4a46', rough: 0.45, metal: 0.6 },
  alu_out: { tint: '#45322e', rough: 0.5, metal: 0.3 }, // window frames outside: RAL 8017 chocolate brown
  alu_in: { tint: '#f1ece1', rough: 0.5, metal: 0.05 }, // window frames inside: RAL 9010 white
  brass: { tint: '#c9a35c', rough: 0.28, metal: 1 },
  champagne: { tint: '#ecc88f', rough: 0.4, metal: 0.5 }, // light gold anodised metal: the frames of the stair's glass
  mirror: { tint: '#e9eef2', rough: 0.02, metal: 1 },
  niche: { tint: '#c79a6a', emissive: '#ffcf8f', rough: 0.6 },
};

const cache = new Map<string, THREE.Texture>();
/** The renderer the cache's textures were made for: setAnisotropy sets their sharpness on its chip. */
let made: THREE.WebGLRenderer | null = null;

/**
 * At full size and as plain pixels the textures take about 290 MB of graphics memory, more than many
 * phones give a page, and a phone that runs out drops the 3D view. So they come as KTX2 files that
 * stay compressed on the chip, or, where the browser can't use those, as WebP files at half size on
 * phones and tablets (world/textureFiles.ts).
 */
function texture(name: string, kind: 'color' | 'normal' | 'rough', renderer: THREE.WebGLRenderer, rotate = false): THREE.Texture {
  const key = `${name}_${kind}_${rotate}`;
  let t = cache.get(key);
  made = renderer;
  if (!t) {
    // The hedges' leaves are painted in code (world/hedgeLeaves.ts), with no roughness picture.
    const hedge = name === 'hedge' && kind !== 'rough';
    t = hedge ? hedgeTexture(kind) : loadTexture(`${name}_${kind}`, kind === 'color', renderer);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    // UVs are in metres; one texture tile covers TILE metres.
    const s = 1 / (hedge ? HEDGE_TILE : TILE[name] ?? 2);
    t.repeat.set(s, s);
    if (rotate) {
      t.center.set(0.5, 0.5);
      t.rotation = Math.PI / 2;
    }
    cache.set(key, t);
  }
  return t;
}

/**
 * A texture of this cache at another tile size (`tile` metres; the town's houses, world/townCentre.ts): the same
 * picture, fetched and kept on the graphics chip once. The copy shares the picture (three keeps one texture on the
 * chip per picture and settings) and takes the rest (format, mip levels) once the picture is in. It stays in the
 * cache, so its sharpness follows the preset with the others.
 */
export function sharedTexture(name: string, kind: 'color' | 'normal' | 'rough', renderer: THREE.WebGLRenderer, tile: number): THREE.Texture {
  const base = texture(name, kind, renderer);
  if (tile === (TILE[name] ?? 2)) return base;
  const key = `${name}_${kind}_${tile} m`;
  let t = cache.get(key);
  if (!t) {
    const copy = base.clone();
    copy.repeat.setScalar(1 / tile);
    void textureReady(base).then((ok) => {
      if (!ok) return;
      copy.copy(base);
      // KTX2: set on the texture itself as its picture came (world/textureFiles.ts adopt), which copy() leaves out.
      (copy as { isCompressedTexture?: boolean }).isCompressedTexture = (base as { isCompressedTexture?: boolean }).isCompressedTexture;
      copy.onUpdate = base.onUpdate; // whichever of the two is drawn first uploads the picture, and frees its levels
      copy.repeat.setScalar(1 / tile);
      // Drawn from now on, without marking the shared picture for another upload (needsUpdate would): the base's
      // load marked it already, and once it is on the chip its levels are freed (world/textureFiles.ts).
      copy.version++;
    });
    cache.set(key, copy);
    t = copy;
  }
  return t;
}

/**
 * Texture sharpness at grazing angles; part of the graphics preset. Set on the chip's textures themselves, nothing
 * uploaded again (world/textureFiles.ts setSharpness); one still loading uploads with this level once it is in.
 */
export function setAnisotropy(level: number): void {
  if (!made) return;
  for (const t of cache.values()) setSharpness(t, level, made);
}

/**
 * A welded wire fence panel in dark green (as sold for garden fences here): wires drawn on a
 * canvas, 5 cm apart upright and 20 cm across, used as a cut-out. One tile is 1 m.
 */
function fenceMaterial(): THREE.Material {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  for (let x = 0; x < 256; x += 12.8) g.fillRect(Math.round(x), 0, 2, 256);
  for (let y = 0; y < 256; y += 51.2) g.fillRect(0, Math.round(y), 256, 3);
  const alpha = new THREE.CanvasTexture(c);
  alpha.wrapS = alpha.wrapT = THREE.RepeatWrapping;
  alpha.anisotropy = 4;
  return softCut(new THREE.MeshStandardMaterial({ color: '#2f4538', alphaMap: alpha, alphaTest: 0.5, roughness: 0.6, metalness: 0.3 }), 'veil');
}

const materials = new Map<string, THREE.Material>();

/** The material for a surface name, shared by everything that uses that name. */
export function surfaceMaterial(name: string, renderer: THREE.WebGLRenderer): THREE.Material {
  let m = materials.get(name);
  if (!m) {
    m = makeMaterial(name, renderer);
    materials.set(name, m);
  }
  return m;
}

/**
 * The flat roofs: their name's material, but taking the snow (world/snowCover.ts). Their own material, not the shared
 * one: an inside (world/insides.ts) builds its blocks with the shared materials, and its floors must stay clean.
 */
const FLAT_ROOFS = new Set(['roof', 'old_roof_flat']);
const roofs = new Map<string, THREE.Material>();
function roofMaterial(name: string, renderer: THREE.WebGLRenderer): THREE.Material {
  let m = roofs.get(name);
  if (!m) roofs.set(name, (m = snowy(makeMaterial(name, renderer))));
  return m;
}

/** The lawn's roughness: one value, no picture (it was even all over). */
const LAWN_ROUGH = 0.82;

/** A material with one of the textures, tinted (roof tiles per house, for example). */
export function tintedMaterial(tex: string, tint: string, renderer: THREE.WebGLRenderer, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: tint, roughness: 1, side });
  evenConcrete(mat.color, tex);
  mat.map = texture(tex, 'color', renderer);
  mat.normalMap = texture(reliefOf(tex), 'normal', renderer);
  if (tex === 'hedge') noGlare(mat).roughness = HEDGE_ROUGH;
  else if (roughFromPicture(tex)) mat.roughnessMap = texture(reliefOf(tex), 'rough', renderer);
  else mat.roughness = LAWN_ROUGH; // the cemetery's grass
  mat.normalScale.setScalar(textureNormalScale(tex));
  return mat;
}

function makeMaterial(name: string, renderer: THREE.WebGLRenderer): THREE.Material {
  if (name === 'fence') return fenceMaterial();
  if (name === 'glass') {
    // It mirrors the street and lets through what it does not reflect (world/glassLook.ts). Nearly black, so what it holds
    // back (a sixth: double glazing) goes dark: in a pale colour the pane itself caught the daylight and stood before every
    // room as fog, and before the garden seen from inside.
    return clearGlass(new THREE.MeshPhysicalMaterial({
      color: '#10181a',
      roughness: 0.03,
      metalness: 0,
      transparent: true,
      opacity: 0.16,
      envMapIntensity: 1.25,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
  }
  const spec = SPECS[name] ?? SPECS.plaster;
  const mat = new THREE.MeshStandardMaterial({
    color: spec.tint ?? '#ffffff',
    roughness: spec.rough ?? 1,
    metalness: spec.metal ?? 0,
  });
  evenConcrete(mat.color, spec.color ?? spec.tex);
  if (spec.tex) {
    mat.map = texture(spec.color ?? spec.tex, 'color', renderer, spec.rotate);
    if (!spec.colorOnly) {
      mat.normalMap = texture(spec.tex, 'normal', renderer, spec.rotate);
      if (spec.tex === 'hedge') noGlare(mat).roughness = HEDGE_ROUGH;
      else if (!spec.evenRough) mat.roughnessMap = texture(spec.tex, 'rough', renderer, spec.rotate);
      const n = spec.normalScale ?? textureNormalScale(spec.tex);
      mat.normalScale.set(n, n);
    }
  }
  if (spec.emissive) {
    mat.emissive.set(spec.emissive);
    mat.emissiveIntensity = 1.2;
  }
  if (name === 'bluestone') {
    // The sills' tops lie level with the bottom of the plaster window reveals, which flickered through them in
    // white patches. Pulled a little forward in depth, the sill always wins (nothing else uses this material).
    Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  }
  if (name === 'slats') mat.vertexColors = true;
  if (name === 'hedge' || name === 'nb_hedge') rustle(mat); // their leaves tremble in the wind (world/wind.ts)
  return mat;
}

/**
 * UVs in world metres, so textures keep their real size and brick courses
 * line up across separate blocks (for example a wall and the lintel above it).
 */
function worldUV(y0: number): THREE.UVGenerator {
  return {
    generateTopUV(_g, v, a, b, c) {
      return [a, b, c].map((i) => new THREE.Vector2(v[i * 3], v[i * 3 + 1]));
    },
    generateSideWallUV(_g, v, a, b, c, d) {
      const [ax, ay] = [v[a * 3], v[a * 3 + 1]];
      const [bx, by] = [v[b * 3], v[b * 3 + 1]];
      const alongX = Math.abs(ay - by) < Math.abs(ax - bx);
      return [a, b, c, d].map((i) => new THREE.Vector2(alongX ? v[i * 3] : v[i * 3 + 1], y0 + v[i * 3 + 2]));
    },
  };
}

/** Even-odd test across an outline and its holes. */
function insideRings(x: number, z: number, rings: [number, number][][]): boolean {
  let hit = false;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const zi = ring[i][1];
      const xj = ring[j][0];
      const zj = ring[j][1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
  }
  return hit;
}

/** Thin ground covers that lie just over the grass: kept on the ground's own surface (hugGround). */
const HUGGING = new Set(['pave_light', 'pave_warm', 'pave_walk', 'gravel', 'track', 'bed_soil', 'road', 'forecourt']);
/**
 * The woods' floor, laid square by square on the grass's own grid and its diagonals, as the church square's clinkers:
 * draped only every 16 m it lay up to 30 cm off the grass's 4 m grid, the lawn rose through the leaf litter in green
 * patches and the grass blades and the woods' plants, on the grass's surface, stood over it or sank in. (The fields
 * still lie every 16 m: on the grid too, their pieces would hold some 24 MB more over the whole map; the woods' 12.)
 */
const ON_GRID = new Set(['forest']);
/**
 * The fields: still laid every 16 m, but each piece halved again where the ground under it bends, down to the grass's
 * own squares (hugField), and only there: finely along the field's edge, coarsely inside it. Laid whole they lay up to
 * 30 cm off the grass along their edges (the lawn rose through, or the field's edge floated over the verge); cut on
 * the grass's grid everywhere they would hold some 19 to 24 MB more.
 */
const FIELD_HUG = new Set(['field_soil', 'field_dark', 'field_crop']);

/** A piece's corner from hugGround: x, z and its weights on the triangle's three corners. */
export type Hug = [number, number, number, number, number];

/**
 * A triangle on the plan, laid on the relief `lift` metres (per corner) over the ground, in as few pieces as keep it
 * close to the ground's own surface (world/terrain.ts: 4 m squares, each split corner to corner). The ground is
 * flat between its grid lines and diagonals, so cut along them the triangle follows it exactly; most triangles lie on
 * ground that is near enough a plane and stay whole. `emit` gets each piece's corners, with their weights on the
 * triangle's corners to share out what else they carry (the lift, the texture, the colour). A triangle stays whole
 * while the ground rises less than `tol` over its plane and falls less than `float` under it. True if it stayed whole.
 */
export function hugGround(t: [number, number][], lift: [number, number, number], emit: (piece: Hug[]) => void, tol = 0.01, float = 0.05): boolean {
  // Plain numbers and index loops here: called for every piece of every ground cover and field at the start, its small
  // arrays were among the start's biggest makers of garbage (a phone's start ran out of memory).
  const ax = t[0][0], az = t[0][1], bx = t[1][0], bz = t[1][1], cx = t[2][0], cz = t[2][1];
  const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(det) < 1e-9) return true; // no area on the plan
  const step = terrain.step;
  const gx0 = terrain.x0 + Math.floor((Math.min(ax, bx, cx) - terrain.x0) / step) * step;
  const gz0 = terrain.z0 + Math.floor((Math.min(az, bz, cz) - terrain.z0) / step) * step;
  const x1 = Math.max(ax, bx, cx);
  const z1 = Math.max(az, bz, cz);
  const whole: Hug[] = [[ax, az, 1, 0, 0], [bx, bz, 0, 1, 0], [cx, cz, 0, 0, 1]];
  // Within one square, on one side of its diagonal, the ground is one plane: the triangle lies on it whole (it would
  // come out as its own one piece below, its corners off the plane by rounding only).
  if (x1 <= gx0 + step && z1 <= gz0 + step) {
    const da = ax - gx0 - (az - gz0);
    const db = bx - gx0 - (bz - gz0);
    const dc = cx - gx0 - (cz - gz0);
    if ((da > 0 && db > 0 && dc > 0) || (da < 0 && db < 0 && dc < 0)) {
      emit(whole);
      return true;
    }
  }
  const ya = terrain.height(ax, az) + lift[0];
  const yb = terrain.height(bx, bz) + lift[1];
  const yc = terrain.height(cx, cz) + lift[2];
  // The pieces' corners are kept as clipped; their weights are worked out again only when the triangle is cut (most
  // stay whole), with the same sums, so the pieces are the same to the last bit.
  const pieces: Pt[][] = [];
  let above = 0; // the most the ground rises over the triangle's plane: it would show through
  let below = 0; // the most it falls away under it: the cover floats a little there
  for (let gx = gx0; gx < x1; gx += step) {
    for (let gz = gz0; gz < z1; gz += step) {
      const box = clipToBox(t, gx, gz, gx + step, gz + step);
      if (box.length < 3) continue;
      for (let side = 1; side >= -1; side -= 2) {
        const piece = clipDiagonal(box, gx, gz, side);
        if (piece.length < 3) continue;
        for (let k = 0; k < piece.length; k++) {
          const x = piece[k][0];
          const z = piece[k][1];
          const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
          const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
          const l3 = 1 - l1 - l2;
          // How far the ground's surface (with the lift) is from the whole triangle's plane here.
          const hug = terrain.height(x, z) + lift[0] * l1 + lift[1] * l2 + lift[2] * l3;
          const d = hug - (ya * l1 + yb * l2 + yc * l3);
          above = Math.max(above, d);
          below = Math.max(below, -d);
        }
        pieces.push(piece);
      }
    }
  }
  if (above <= tol && below <= float) {
    emit(whole);
    return true;
  }
  for (const piece of pieces) {
    emit(
      piece.map((p): Hug => {
        const x = p[0];
        const z = p[1];
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
        const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
        return [x, z, l1, l2, 1 - l1 - l2];
      }),
    );
  }
  return false;
}

/** Whether the side a to b lies on the outline `rings`: just beside its middle, one side is outside. */
function onOutline(a: Pt, b: Pt, rings: [number, number][][]): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1e-6) return false;
  const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [nx, nz] = [((b[1] - a[1]) / len) * 0.05, (-(b[0] - a[0]) / len) * 0.05];
  return !insideRings(mx + nx, mz + nz, rings) || !insideRings(mx - nx, mz - nz, rings);
}

/**
 * A field's triangle on the ground (FIELD_HUG), as few pieces as keep it right: whole if it lies close enough, else
 * halved across its longest side and each half tried again, down to the grass's own squares, which hugGround cuts
 * exactly. `edge` says which of its sides (ab, bc, ca) lie on the field's outline: a triangle at the edge must lie on
 * the grass (rising less than 2 cm, floating less than 4 cm over it), one inside only must keep the lawn under it
 * (it lies 3 cm over the lawn: the ground rises less than 2.5 cm over it) and may float over a hollow, where nothing
 * shows.
 */
function hugField(t: Pt[], edge: [boolean, boolean, boolean], emit: (piece: Hug[]) => void): void {
  const atEdge = edge[0] || edge[1] || edge[2];
  const pieces: Hug[][] = [];
  const [a, b, c] = t;
  const sides = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])];
  const longest = Math.max(...sides);
  if (hugGround(t, [0, 0, 0], (piece) => pieces.push(piece), atEdge ? 0.02 : 0.025, atEdge ? 0.04 : 0.3) || longest < terrain.step * 1.5) {
    for (const piece of pieces) emit(piece);
    return;
  }
  // Halved across its longest side: the halves keep their outer sides' marks; the new side lies inside.
  const k = sides.indexOf(longest);
  const [p, q, r] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]];
  const [e0, e1, e2] = [edge[k], edge[(k + 1) % 3], edge[(k + 2) % 3]];
  const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  hugField([p, m, r], [e0, false, e2], emit);
  hugField([m, q, r], [e0, e1, false], emit);
}

/**
 * One surface per spot (world/groundLayers.ts): the rank and first group a draped cover's top is cut by (it goes where
 * nothing that beats it lies), or undefined for one that isn't cut.
 */
function ownLayer(p: Prism): [number, number] | undefined {
  const rank = coverRank(p.m);
  return claimOf(p) ?? (rank !== undefined && p.y1 - p.y0 <= 0.15 ? [rank, Infinity] : undefined);
}

/**
 * A draped cover's cuts, to be worked out ahead (world/groundCutter.ts) exactly as drapedGeometry would cut it, or
 * null for a block that isn't cut so.
 */
export function coverAsk(p: Prism): CoverAsk | null {
  const own = p.d ? ownLayer(p) : undefined; // drapedGeometry's blocks (prismGeometry)
  if (!own) return null;
  const precise = p.m === 'pave_grey' || ON_GRID.has(p.m);
  return { tris: outlineTriangles(p, true), cell: precise ? terrain.step : p.d!, precise, rank: own[0], group: own[1] };
}

/**
 * A block out on the relief (p.d metres): its outline triangulated, every triangle cut along
 * the grid (so no piece is bigger than a square) and each corner lifted onto the ground; a
 * hedge or fence also gets its sides, in pieces of at most a square, lifted the same way.
 */
function drapedGeometry(p: Prism): THREE.BufferGeometry {
  // The square's clinkers sit only 2 cm above the grass and must follow the ground's diagonals. So must every other
  // hard cover laid on the grass (pavers, gravel, the streets' surfaces and their fills): draped only at its own
  // corners and every 8 m, the grass's 4 m grid rose through it on a bump and showed as green patches with hard
  // edges. Those are cut further where the ground isn't flat enough under a piece (hugGround), and only there.
  const precise = p.m === 'pave_grey' || ON_GRID.has(p.m);
  const field = FIELD_HUG.has(p.m);
  const hug = HUGGING.has(p.m) || p.m.startsWith('pf:') || field;
  const own = ownLayer(p);
  const cell = precise ? terrain.step : p.d!;
  const pos: number[] = [];
  const uv: number[] = [];
  const up = (x: number, z: number, y: number) => [x, y + terrain.height(x, z), z];
  // Its cuts worked out ahead in the ground's worker (world/groundCutter.ts), if they were: the same pieces, in order.
  const ahead = own ? takeCoverCuts(p) : undefined;
  // Each triangle of the outline is a group of its own (claimPrism): one that overlaps an earlier one (an outline
  // that crosses itself) gives way there.
  coverPieces(outlineTriangles(p), cell, precise, terrain, (h, fi) => {
    const pieces = !own ? [h] : ahead ? ahead.next(h) : groundLayers.cut(h, own[0], own[1] + fi);
    for (const polygon of pieces) {
      for (let k = 1; k + 1 < polygon.length; k++) {
        let [a, b, c] = [polygon[0], polygon[k], polygon[k + 1]];
        if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) [b, c] = [c, b]; // facing up
        if (hug) {
          const lay = (piece: Hug[]) => {
            for (let j = 1; j + 1 < piece.length; j++) {
              for (const v of [piece[0], piece[j], piece[j + 1]]) {
                pos.push(...up(v[0], v[1], p.y1));
                uv.push(v[0], -v[1]);
              }
            }
          };
          if (field) hugField([a, b, c], [onOutline(a, b, p.p), onOutline(b, c, p.p), onOutline(c, a, p.p)], lay);
          else hugGround([a, b, c], [p.y1, p.y1, p.y1], lay);
          continue;
        }
        for (const v of [a, b, c]) {
          pos.push(...up(v[0], v[1], p.y1));
          uv.push(v[0], -v[1]);
        }
      }
    }
  });
  ahead?.done();
  if (p.y1 - p.y0 > 0.15) {
    for (const ring of p.p) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1e-4) continue;
        // Facing out: away from the inside of the outline.
        const nx = (b[1] - a[1]) / len;
        const nz = -(b[0] - a[0]) / len;
        const mx = (a[0] + b[0]) / 2;
        const mz = (a[1] + b[1]) / 2;
        const flip = insideRings(mx + nx * 0.005, mz + nz * 0.005, p.p);
        const steps = Math.max(1, Math.ceil(len / cell));
        const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
        for (let s = 0; s < steps; s++) {
          const f0 = s / steps;
          const f1 = (s + 1) / steps;
          let q0: [number, number] = [a[0] + (b[0] - a[0]) * f0, a[1] + (b[1] - a[1]) * f0];
          let q1: [number, number] = [a[0] + (b[0] - a[0]) * f1, a[1] + (b[1] - a[1]) * f1];
          if (flip) [q0, q1] = [q1, q0];
          const quad = [up(q0[0], q0[1], p.y0), up(q1[0], q1[1], p.y0), up(q1[0], q1[1], p.y1), up(q0[0], q0[1], p.y1)];
          for (const k of [0, 2, 1, 0, 3, 2]) {
            pos.push(...quad[k]);
            uv.push(alongX ? quad[k][0] : quad[k][2], quad[k][1]);
          }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return solidNormals(g); // cutting along the grid leaves slivers with no area
}

/**
 * Claim the low covers among `prisms` (the open data's paving, roads, gravel and fields) on the plan, each by its
 * material's rank (world/groundLayers.ts), before any of them is built: where two overlap, the one that beats the
 * other is drawn and the other is cut away there. Claimed in the order given, so of one rank the first wins.
 */
export function claimCovers(prisms: Prism[], ground: number): void {
  for (const p of prisms) {
    if (claimOf(p)) continue;
    const rank = coverRank(p.m);
    if (p.d !== undefined) {
      if (rank !== undefined && p.y1 - p.y0 <= 0.15) claimPrism(p, rank);
      continue;
    }
    // A low block standing on the ground (a stone terrace, a pool's water): over the covers round it.
    const [x, z] = p.p[0][0];
    const top = p.y1 - ground - terrain.height(x, z);
    if (p.y1 - p.y0 < 0.3 && top > -0.05 && top < 0.2) claimPrism(p, RANK.block);
  }
}

/**
 * Claim a block's outline on the plan for a surface of `rank` (world/groundLayers.ts), each of its triangles a group of
 * its own, in the order drapedGeometry builds them: an outline that crosses itself overlaps itself there.
 */
export function claimPrism(p: Prism, rank: number): void {
  const faces = outlineTriangles(p, p.d !== undefined); // a draped one's again when it is built
  const first = groundLayers.group(faces.length);
  faces.forEach((t, k) => groundLayers.claim(t, rank, first + k));
  markClaimed(p, rank, first);
}

/** Claimed blocks' outlines in triangles, kept from their claim until they are built (drapedGeometry) */
const outlines = new WeakMap<Prism, Pt[][]>();

/**
 * A block's outline in triangles on the plan, as the claim and the build both take it. `keep`: remember them for the
 * build (claimPrism); the build takes them (and lets them go) or works them out again.
 */
export function outlineTriangles(p: Prism, keep = false): Pt[][] {
  const known = outlines.get(p);
  if (known) {
    if (!keep) outlines.delete(p);
    return known;
  }
  const contour = p.p[0].map(([x, z]) => new THREE.Vector2(x, z));
  const holes = p.p.slice(1).map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
  const all = [...contour, ...holes.flat()];
  const tris = THREE.ShapeUtils.triangulateShape(contour, holes).map((face) => face.map((i): Pt => [all[i].x, all[i].y]));
  if (keep) outlines.set(p, tris);
  return tris;
}

let clippedHedge: typeof import('./clippedHedge').clippedHedge | undefined;
/** Load the desktop hedge profile and soften the leaf relief on its sunlit shoulders. */
export async function prepareClippedHedges(renderer: THREE.WebGLRenderer): Promise<void> {
  const shape = await import('./clippedHedge').catch(() => undefined);
  if (!shape) return;
  clippedHedge = shape.clippedHedge;
  const leaves = blockMaterial('nb_hedge', renderer).material as THREE.MeshStandardMaterial;
  leaves.normalScale.setScalar(0.45);
  leaves.roughness = 0.95;
}

/** A block's geometry: extruded, or draped over the relief (p.d). UVs in metres. `steps`: rows of side faces up the extrusion. */
export function prismGeometry(p: Prism, steps = 1): THREE.BufferGeometry {
  const hedge = p.m === 'nb_hedge' && p.d ? clippedHedge?.(p, p.d, terrain.height) : undefined;
  const geo = hedge ?? (p.d ? drapedGeometry(p) : extruded(p, steps));
  if (p.m === 'hedge' || p.m === 'nb_hedge') {
    // The hedge's kind, the same on every corner, for its colour through the year (world/wind.ts hedgeKind).
    const kind = hedgeKind(p);
    geo.setAttribute('hedgeKind', new THREE.BufferAttribute(new Uint8Array(geo.attributes.position.count).fill(Math.round(kind * 255)), 1, true));
  }
  return geo;
}

function extruded(p: Prism, steps: number): THREE.BufferGeometry {
  // The plan's z axis becomes the shape's -y so that, after tilting the
  // extrusion upright, x and z land where they are on the plan.
  const toShapePts = (ring: [number, number][]) => ring.map(([x, z]) => new THREE.Vector2(x, -z));
  const shape = new THREE.Shape(toShapePts(p.p[0]));
  for (const hole of p.p.slice(1)) shape.holes.push(new THREE.Path(toShapePts(hole)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: p.y1 - p.y0,
    steps,
    bevelEnabled: false,
    curveSegments: 1,
    UVGenerator: worldUV(p.y0),
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, p.y0, 0);
  geo.clearGroups();
  return solidNormals(geo); // an outline with a repeated or an in-line corner gives triangles with no area
}

/** A mesh's `row` (four normalized bytes a corner) that says its paving is new: the grass stops at its edge, no blade stands on it (world/grassTufts.ts). */
const NEW_PAVING = [0, 0, -127, 0];

let laying: Promise<typeof import('./houseBrick')> | undefined;
/** The main house's brick laid by hand on Medium and up, not on phones (world/houseBrick.ts, fetched the first time); on Low it is its picture alone. */
export function ownBrick(on: boolean, renderer: THREE.WebGLRenderer): void {
  if (on) laying ??= import('./houseBrick');
  laying?.then((b) => b.houseBrick(surfaceMaterial('brick', renderer) as THREE.MeshStandardMaterial, on)).catch(() => undefined);
}

/**
 * One sheet of clear glass indoors (a block with `sheet`): a room on both sides, and often a second sheet behind it. As a
 * window (opacity 0.18, double glazing's reflection, both faces drawn) two sheets in a row let a third of the stair
 * behind them through and read as white fog. This one has hardly a tint and one surface's reflection a face, so it shows
 * by what it mirrors, more the flatter it is seen, and by its edge.
 */
function sheetGlass(): THREE.Material {
  return clearGlass(new THREE.MeshPhysicalMaterial({
    color: '#dfeff5',
    roughness: 0.03,
    metalness: 0,
    transparent: true,
    opacity: 0.03,
    envMapIntensity: 1,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), 0.04, streetGlass.indoors);
}

/**
 * Satin glass: the daylight comes through it, its picture doesn't. From outside a pale sheet with a room's dimness behind it
 * (paler, it read as a white board), at night the glow of the lamps in there. To an eye in a home's lit rooms
 * (world/insides.ts) it is the street behind it run together into soft patches (the picture the windows mirror, taken as you
 * came in): sky, a hedge, a wall, dimmer than through clear glass.
 */
function satinGlass(): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ color: '#8f9d9b', roughness: 0.3, transparent: true, opacity: 0.84, envMapIntensity: 1.2, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      satinOutside: streetGlass.indoors, satinNight: streetGlass.night, satinFine: streetGlass.fine,
      satinStreet: streetGlass.probe, satinFrom: streetGlass.probeAt, satinOn: streetGlass.probeOn,
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float satinOutside; uniform float satinNight; uniform float satinFine; uniform samplerCube satinStreet; uniform vec3 satinFrom; uniform float satinOn;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        #ifdef ENVMAP_TYPE_CUBE_UV
        {
          gl_FragColor.rgb += vec3( 0.34, 0.2, 0.095 ) * satinNight * satinFine * satinOutside;
          vec3 way = ( vec4( - geometryViewDir, 0.0 ) * viewMatrix ).xyz;
          vec3 behind = textureCubeUV( envMap, envMapRotation * way, 0.55 ).rgb * envMapIntensity;
          if ( satinOn > 0.5 && satinOutside < 1.0 ) {
            vec3 at = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz - satinFrom;
            vec3 side = normalize( vec3( - way.z, 1e-4, way.x ) ), up = cross( side, way ), street = vec3( 0.0 );
            for ( int i = 0; i < 9; i ++ ) {
              float a = float( i ) * 2.4, far = sqrt( float( i ) / 9.0 ) * 0.17;
              vec3 to = way + side * cos( a ) * far + up * sin( a ) * far;
              to = sign( to ) * max( abs( to ), vec3( 1e-4 ) );
              vec3 wall = max( ( vec3( - 18.0, - 3.0, - 18.0 ) - at ) / to, ( vec3( 18.0, 40.0, 18.0 ) - at ) / to );
              street += min( textureLod( satinStreet, at + to * max( min( min( wall.x, wall.y ), wall.z ), 0.0 ), 3.0 ).rgb, vec3( 20.0 ) );
            }
            behind = mix( street / 9.0, behind, smoothstep( 12.0, 18.0, max( abs( at.x ), abs( at.z ) ) ) );
          }
          behind = behind * vec3( 0.62, 0.65, 0.64 ) * ( 1.0 - 0.5 * satinNight ) + vec3( 0.022, 0.0165, 0.011 ) * satinNight; // and the lamps' light its etched face throws back
          gl_FragColor = mix( vec4( behind + totalSpecular * 0.15, 0.985 ), gl_FragColor, satinOutside );
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'satin glass';
  usesProbe(m);
  return m;
}

/**
 * Build one merged mesh per material: a handful of draw calls for the whole
 * house. Window panes stay separate meshes so they can break one by one;
 * each remembers its block number in `userData.glassIndex`. `shell`: the outside of a home (src/data/house_shell.json),
 * whose flat roofs take the snow; never an inside.
 */
export function buildHouseMeshes(prisms: Prism[], renderer: THREE.WebGLRenderer, shell = false): { group: THREE.Group; panes: Map<number, THREE.Mesh> } {
  const byMat = new Map<string, THREE.BufferGeometry[]>();
  const group = new THREE.Group();
  const panes = new Map<number, THREE.Mesh>();
  const glass = makeMaterial('glass', renderer);
  const satin = satinGlass();
  let sheet: THREE.Material | null = null;
  prisms.forEach((p, i) => {
    if (p.m === 'glass') {
      if (p.sheet) sheet ??= sheetGlass();
      const pane = new THREE.Mesh(prismGeometry(p), p.matte ? satin : p.sheet ? sheet! : glass);
      pane.userData.glassIndex = p.glass ?? i;
      if (p.sheet) pane.userData.sheet = true;
      pane.renderOrder = 1;
      panes.set(p.glass ?? i, pane);
      group.add(pane);
      return;
    }
    // Slats and open brickwork are built from their block (world/slats.ts, openwork.ts), the latter in the walls' own brick.
    // The bushes in the garden's borders are a mesh of their own: the real plants take their place (world/frontPlants.ts).
    const made = p.slats ? 'slats' : p.m === 'claustra' ? 'brick' : p.n === 'shrub' ? 'shrub' : p.m;
    const list = byMat.get(made) ?? [];
    list.push(p.slats ? slatBlock(p.slats, p.p[0], p.y0, p.y1) : p.m === 'claustra' ? openwork(p) : prismGeometry(p));
    byMat.set(made, list);
  });
  for (const [m, geos] of byMat) {
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, shell && FLAT_ROOFS.has(m) ? roofMaterial(m, renderer) : surfaceMaterial(m === 'shrub' ? 'hedge' : m, renderer));
    mesh.userData.material = m === 'slats' ? 'cladding' : m === 'shrub' ? 'hedge' : m; // what a shot hits, and what is walked on
    mesh.name = m;
    if (m === 'paving') merged.setAttribute('row', new THREE.Int8BufferAttribute(new Int8Array(merged.attributes.position.count * 4).map((_, i) => NEW_PAVING[i % 4]), 4, true));
    if (isVeil(mesh.material)) mesh.renderOrder = VEIL_ORDER;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { group, panes };
}

/**
 * Surfaces of the surroundings that share a texture and differ only in tint (the neighbours'
 * bricks, the fields, the pavers, gravel and ruts, concrete): one material each, with the tint
 * per vertex, so a tile of the surroundings is a handful of draw calls instead of one per colour.
 * The first name of each family stands for it where a bullet hits (its dust and sound).
 */
const FAMILIES: Record<string, string[]> = {
  nb_brick: ['nb_red', 'nb_brown', 'nb_yellow', 'nb_white', 'nb_grey', 'nb_dark'],
  field: ['field_soil', 'field_dark', 'field_crop', 'forest'],
  pavers: ['pave_light', 'pave_warm'],
  walk: ['pave_walk'],
  clinker: ['pave_grey'],
  gravel: ['gravel', 'track'],
  bark: ['bed_soil'],
  concrete: ['pole', 'concrete'],
  rdconcrete: ['rd_concrete'],
  rdasphalt: ['rd_asphalt'],
  rdtiles: ['rd_tiles'],
};
const FAMILY_OF = new Map(Object.entries(FAMILIES).flatMap(([family, names]) => names.map((n) => [n, family] as const)));
const families = new Map<string, THREE.MeshStandardMaterial>();
/**
 * The surroundings' own materials, apart from the house's (the tiles are drawn in batches, and a
 * material shared with an ordinary mesh would switch shader programs back and forth every frame).
 */
const outside = new Map<string, THREE.Material>();

/**
 * The material a surroundings block is drawn with, the colour its vertices carry (white when the
 * material has its own tint) and the name that stands for it. Shared by every tile.
 */
export function blockMaterial(name: string, renderer: THREE.WebGLRenderer): { material: THREE.Material; tint: THREE.Color; tag: string } {
  const family = FAMILY_OF.get(name);
  if (!family) {
    let own = outside.get(name);
    // The village's flat roofs (nb_roof) take the snow: these materials are only ever outside (an inside has its own).
    if (!own) outside.set(name, (own = name === 'nb_roof' ? snowy(makeMaterial(name, renderer)) : makeMaterial(name, renderer)));
    return { material: own, tint: new THREE.Color(1, 1, 1), tag: name };
  }
  let mat = families.get(family);
  if (!mat) {
    const first = SPECS[FAMILIES[family][0]];
    mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: first.rough ?? 1, metalness: first.metal ?? 0, vertexColors: true });
    evenConcrete(mat.color, first.tex);
    mat.map = texture(first.tex!, 'color', renderer);
    mat.normalMap = texture(first.tex!, 'normal', renderer);
    mat.roughnessMap = texture(first.tex!, 'rough', renderer);
    const n = first.normalScale ?? textureNormalScale(first.tex!);
    mat.normalScale.set(n, n);
    if (family === 'nb_brick') mat.userData.brick = true; // laid with its own mortar on the houses (world/brickSurface.ts)
    if (family === 'bark') {
      // Of its own, not the gravel's: loose bark doesn't shine in a low sun, and Low leaves it out (world/frontPlants.ts).
      mat.roughnessMap = null;
      mat.envMapIntensity = 0.35;
    }
    families.set(family, mat);
  }
  return { material: mat, tint: new THREE.Color(SPECS[name].tint ?? '#ffffff'), tag: FAMILIES[family][0] };
}

/** The surroundings' ground covers (the road, fields, pavers, gravel, the streets' surfaces), for the ground's shading. */
export function groundFamilies(renderer: THREE.WebGLRenderer): THREE.MeshStandardMaterial[] {
  return ['road', 'field_soil', 'pave_light', 'pave_walk', 'gravel', 'rd_concrete', 'rd_asphalt', 'rd_tiles'].map((n) => blockMaterial(n, renderer).material as THREE.MeshStandardMaterial);
}

/** A colour on every vertex of a geometry (for the family materials), a byte per channel. */
export function paint(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const colors = new Uint8Array(g.attributes.position.count * 3);
  const rgb = [c.r, c.g, c.b].map((v) => Math.round(Math.min(1, v) * 255));
  for (let i = 0; i < colors.length; i += 3) colors.set(rgb, i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  return g;
}

/**
 * Grass for the whole surroundings, with the real-size lawn texture, a little less green than the photo
 * (in the low sun the texture's own green turns to a golf course). No roughness map: its place among the sixteen
 * textures a surface may read went to the clumps (world/lawnClumps.ts).
 */
export function grassMaterial(renderer: THREE.WebGLRenderer): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: '#d4cfc8', roughness: LAWN_ROUGH });
  mat.map = texture('grass', 'color', renderer);
  mat.normalMap = texture('grass', 'normal', renderer);
  mat.normalScale.setScalar(textureNormalScale('grass'));
  return mat;
}
