import * as THREE from 'three';
import { isVeil, VEIL_ORDER } from './softCut';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Surroundings } from './houseData';
import { phone } from '../device';
import type { Horizon } from './behindWalls';
import { type Copies, FAR_SUN, gather, GLASS, NEAR, SEEN, sortCopies, Squares, SUN, take, WEDGE } from './copySquares';
import { FULL, holds, STEP, WALK, type Wedge, wedgeOf, widen } from './treeReach';
import { type Cells, drawInCells, drawInView, drawRest, LEAST, mergeInCells, plain, planesOf } from './viewCells';

/**
 * The surroundings in tiles of TILE metres, centred on the plot's middle (tools/build_house.py
 * cuts the ground covers, hedges and fences along the same lines), drawn with as few draw calls
 * as the ring alone took before the village came.
 *
 * The area is a strip from the house to the church of Smetlede, so the tiles are sorted along
 * that line (by `axial`), and each material is one mesh with the tiles in that order: the tiles
 * within the draw distance along the line are one run of it, drawn with one draw call (a draw
 * range). Trees, fence posts and street lamps are instanced shapes, their instances in the same
 * order. A tile is within reach when its nearest point is closer than the draw distance, which
 * follows the haze (the fog hides about 85% at 725 m); the run drawn goes from the first tile
 * within reach to the last (in a strip, the few between are mostly within reach too). This is
 * checked four times a second and after a jump, not per mesh per frame. The ring (loaded at the
 * start) and the village (loaded later) are two such sets. Small details (windows and doors,
 * gutters, cables, lamps, fence posts, solar panels) stop at DETAIL metres: a few pixels in the
 * haze there, and the most triangles for what they show. Trees come in two versions (world/cardTrees.ts on
 * Medium and up): the full ones round the eye, by the distance of the square they stand on (world/treeReach.ts), the lighter ones in the
 * rest of the shown tiles. Their shadows go by the tiles round the eye (within TREES metres).
 *
 * The sun's real-time shadow map covers a few dozen metres (world/sunShadow.ts), so in the shadow pass
 * each set's meshes draw only the tiles round the map's middle (shadowAt).
 *
 * Within the shown tiles a merged mesh draws only its cells in view, of the picture being made (world/viewCells.ts): your
 * eye's, a mirror's, the sun's for its shadow map. The copies of a repeated shape go by the square they stand on
 * (world/copySquares.ts), for the same pictures.
 */

/**
 * On a phone or tablet (a coarse pointer), the merged tiles' vertex colours and custom attributes leave the processor's
 * memory once the graphics chip has them: a phone's browser counts both, and the village's start ran out of memory on
 * an iPhone. After the upload nothing reads them: three's raycast (shots, walking into things) reads only the position,
 * the normal, the uvs and the index, which stay; the merged tiles are never merged, rebuilt or uploaded again (a preset
 * change only shows, hides or swaps materials; a lost context is not restored, main.ts says so on screen); their LOD
 * and shadow work only moves the draw range. Static, plain (not instanced, not interleaved) attributes only.
 */
const FREE_AFTER_UPLOAD = phone;
const KEEP_ON_CPU = new Set(['position', 'normal', 'uv', 'uv1']);
function dropArray(this: { array: unknown }): void {
  this.array = null;
}
/** A merged tile piece's arrays let go (its geometry object stays, empty): nothing draws or reads it after the merge. */
function dropArrays(g: THREE.BufferGeometry): void {
  g.setIndex(null);
  for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
}
/**
 * `sample`: each freed attribute's values at the first vertex, kept (a few numbers a mesh): a broken hedge's or fence's
 * new mesh takes them for the attributes it lacks (world/breakage.ts), as the block's own vertices had them.
 */
function freeAfterUpload(geometry: THREE.BufferGeometry, sample?: Record<string, THREE.TypedArray>): void {
  for (const [name, a] of Object.entries(geometry.attributes)) {
    if (KEEP_ON_CPU.has(name) || !(a instanceof THREE.BufferAttribute) || a instanceof THREE.InstancedBufferAttribute || a.usage !== THREE.StaticDrawUsage) continue;
    if (sample) sample[name] = a.array.slice(0, a.itemSize);
    a.onUpload(dropArray);
  }
}

export const TILE = 200;
const CX = 4.45;
const CZ = -3;
// The line from the plot's middle to the church (model coordinates).
const UX = (521.5 - CX) / Math.hypot(521.5 - CX, -744.2 - CZ);
const UZ = (-744.2 - CZ) / Math.hypot(521.5 - CX, -744.2 - CZ);
/** A tile's half length along the line. */
const HALF = (TILE / 2) * (Math.abs(UX) + Math.abs(UZ));
/** Metres along the line from the shadow map's middle: the tiles round it that the sun's shadow can reach. */
const SHADOW = 160;
/** Metres: the draw distance of small details. */
const DETAIL = 400;
/** And of what something simpler shows further off (Piece `close`): the window frames (world/windows.ts FRAMES_FAR, and the width of what sinks away). */
const CLOSE = 72;
/** The merged meshes in cells, only those in view drawn (world/viewCells.ts). In the dev build `?nocells` draws them whole, to compare. */
const CELLS = !(import.meta.env?.DEV && new URLSearchParams(location.search).has('nocells'));
/** Metres: the tiles that can hold a tree in full (Piece `lod`): the one you are in and those whose edge you are near. */
const TREES = 60;

/** The layer of what only the sun's shadow camera sees (Piece `shadowOnly`; world/sunShadow.ts lets its pass see it). */
export const SHADOW_LAYER = 1;
/** The layer of what only the sun's shadow pass draws, the reflections not either (Piece `castOnly`). */
export const CAST_LAYER = 2;

/** Where a point lies along the line from the house to the church (metres from the house). */
export function axial(x: number, z: number): number {
  return (x - CX) * UX + (z - CZ) * UZ;
}

/** The tile (i, j) that a point lies in, as a key. */
export function tileKey(x: number, z: number): string {
  return `${Math.floor((x - CX) / TILE + 0.5)},${Math.floor((z - CZ) / TILE + 0.5)}`;
}

/** The surroundings data sorted into tiles; poles stay one list (cables join poles of two tiles), each tile names its own. */
export interface TileData extends Omit<Surroundings, 'poles'> {
  /** Numbers of the poles that stand in this tile */
  poleIds: number[];
  /** The whole set the tile was cut from (its houses are looked up across the tiles: world/houseIndex.ts) */
  whole?: Surroundings;
}

export function splitTiles(data: Surroundings, poleOffset = 0): Map<string, TileData> {
  const tiles = new Map<string, TileData>();
  const tile = (x: number, z: number) => {
    const key = tileKey(x, z);
    let t = tiles.get(key);
    if (!t) {
      t = { roofs: [], trees: [], openings: [], posts: [], prisms: [], solar: [], wires: [], poleIds: [], whole: data };
      tiles.set(key, t);
    }
    return t;
  };
  const middle = (pts: [number, number][]) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    return [(x0 + x1) / 2, (z0 + z1) / 2] as const;
  };
  for (const p of data.prisms ?? []) tile(...middle(p.p[0])).prisms!.push(p);
  for (const r of data.roofs) tile(...middle(r.p)).roofs.push(r);
  for (const t of data.trees) tile(t.x, t.z).trees.push(t);
  for (const o of data.openings ?? []) tile((o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2).openings!.push(o);
  for (const p of data.posts ?? []) tile(p[0], p[1]).posts!.push(p);
  for (const s of data.solar ?? []) tile(...middle(s.q.map((q) => [q[0], q[2]] as [number, number]))).solar!.push(s);
  (data.poles ?? []).forEach((p, i) => tile(p.x, p.z).poleIds.push(poleOffset + i));
  // A cable goes with the tile of its first pole that this data has.
  const own = (i: number) => i - poleOffset >= 0 && i - poleOffset < (data.poles ?? []).length;
  for (const w of data.wires ?? []) {
    const p = data.poles![(own(w[0]) ? w[0] : w[1]) - poleOffset];
    tile(p.x, p.z).wires!.push(w);
  }
  return tiles;
}

/** One part of a tile: geometry merged per material, or one shape repeated (trees, posts, lamps). */
export interface Piece {
  material: THREE.Material;
  geometry: THREE.BufferGeometry;
  /** What a bullet hit on it looks and sounds like (a surface name) */
  tag: string;
  /** Throws a shadow */
  shadow: boolean;
  /** Copies of a shared shape, placed so; without: the geometry once, where it is */
  at?: THREE.Matrix4[];
  /** Drawn after the rest (glass) */
  order?: number;
  /** A small detail: drawn within DETAIL metres */
  small?: boolean;
  /** Drawn only within CLOSE metres: something else shows it further off (a window's frame, bar and sill) */
  close?: boolean;
  /** Drawn only into the sun's shadow map (a lighter stand-in's shadow for something drawn without one): on SHADOW_LAYER */
  shadowOnly?: boolean;
  /** Drawn only into the sun's shadow map, not in the reflections either (a trunk's or a post's shadow): on CAST_LAYER */
  castOnly?: boolean;
  /** Instanced only: 'near' drawn within reach (world/treeReach.ts), 'far' everywhere else in the shown tiles (two versions of the same trees) */
  lod?: 'near' | 'far';
  /** Where it comes from, for the checks (tools/dev/groundOverlap.mjs): 'road' for the streets in detail, else the open data */
  source?: string;
}

/** One mesh of a set and where each tile's part of it starts (vertices, indices or instances). */
interface Run {
  mesh: THREE.Mesh;
  offsets: number[];
  small?: boolean;
  close?: boolean;
  lod?: 'near' | 'far';
  /** Instanced: its copies, and how they lie in the mesh now */
  copies?: Laid;
}

/** A repeated shape's copies, and which of them the mesh holds: those of the picture to come first, the others after them. */
interface Laid extends Copies {
  /** Only copies on squares with these marks, and none of those (world/copySquares.ts) */
  need: number;
  not: number;
  /** Throws the sun's shadow and is in nobody's view: first come those in its near map, then those in the outer one */
  caster: boolean;
  /** The groups it holds, and where each belongs: 0 left out, 1 first, 2 second, 3 the rest */
  a: number;
  b: number;
  as: Uint8Array;
  /** The marks it was laid by (Squares.stamp) */
  stamp: number;
  /** How many copies lie first, how many up to and with the second, and how many there are in all */
  first: number;
  second: number;
  total: number;
  /** The rest lie after them, and the graphics chip has them (drawAll) */
  whole: boolean;
  /** Those in a reflection, drawn there in its place */
  glass: THREE.InstancedMesh | null;
}

interface TileSet {
  /** The tiles' middles along the line, sorted */
  at: number[];
  /** Each tile's square, and what stands on it reaching a little over its edge */
  boxes: THREE.Box3[];
  runs: Run[];
  /** The squares its copies stand on */
  squares: Squares;
  shown: [number, number];
  /** The tiles whose small details are shown */
  detail: [number, number];
  /** The tiles whose Piece `close` ones are */
  close: [number, number];
  /** The tiles whose trees are drawn in full (Piece `lod`) */
  trees: [number, number];
  /** Metres: the small details' reach in this set */
  detailReach: number;
  /** Metres: how far this set's tiles are drawn at most (the draw distance if that is nearer) */
  reach: number;
  /** Throws the sun's shadow also while the map stays on the house (addSet's `near`) */
  near: boolean;
  /** The tiles round the shadow map's middle, drawn into the map (shadowAt) */
  cast: [number, number];
}

const clip = new THREE.Matrix4();
const planes = new Float64Array(24);
/** One copy as a mesh of its own, for a ray, and what it hit there. */
const one = new THREE.Mesh();
const found: THREE.Intersection[] = [];

export class Tiles {
  /** The sets' meshes (casters for the ground's shading, targets for shots). */
  readonly group = new THREE.Group();
  /** Metres: beyond this a tile is hidden. */
  drawDistance = 725;
  private sets: TileSet[] = [];
  private tracked: { object: THREE.Object3D; box: THREE.Box3; reach: number }[] = [];
  /** The geometries the sets' meshes draw: never emptied as a merged piece (addSet's steps) */
  private drawn = new WeakSet<THREE.BufferGeometry>();
  private wait = 0;
  private last = new THREE.Vector3(Infinity, Infinity, Infinity);
  /** Where the eye was when the full trees were last picked out; null: every one in reach of its tile (showAll) */
  private eye: { x: number; z: number } | null = null;
  /** The wedge your view was last picked by (look); null: pick again. And the houses' walls it was picked with. */
  private wedge: Wedge | null = null;
  private walls: Horizon | null = null;
  private wallsMade = -1;
  /** The sun's maps' cameras (sunFrom), and what the near one and the outer one saw when their casters were picked. */
  private suns: [THREE.Camera, THREE.Camera] | null = null;
  private sunSaw = [new THREE.Matrix4(), new THREE.Matrix4()];
  /** Your view is being drawn: each of the sun's maps takes only its own casters */
  private picked = false;
  /** Something is being drawn without any copy (withoutCopies) */
  private bare = false;
  /** The copies in a reflection, shown only while it is drawn. */
  private glassGroup = new THREE.Group();
  /** Where the shadow map's middle lies along the line, and whether the map follows the eye (shadowAt) */
  private shadow = { axis: 0, follows: false };

  /**
   * A set of tiles (the ring, or the village): each material's pieces merged in tile order into
   * one mesh, each repeated shape into one instanced mesh. `near`: its meshes throw the sun's
   * shadow also while the map stays on the house (Low); the others only where the map follows the eye. `detailReach`: how far its small details are drawn (DETAIL unless given); `reach`: how far its
   * tiles are drawn at most (the draw distance unless given).
   */
  addSet(tiles: { key: string; pieces: Piece[] }[], near: boolean, detailReach = DETAIL, reach = Infinity): void {
    const steps = this.steps(tiles, near, detailReach, reach);
    while (!steps.next().done);
  }

  /**
   * addSet a material at a time, `between` awaited after each (the village's start): each material's tile pieces are
   * merged and let go before the next is, so the pieces and their merged copies are not all held at once, and the
   * collector can keep up (a phone's start ran out of memory with the village's sets merged in one go).
   */
  async addSetSoon(tiles: { key: string; pieces: Piece[] }[], near: boolean, between: () => Promise<unknown>, detailReach = DETAIL, reach = Infinity): Promise<void> {
    const steps = this.steps(tiles, near, detailReach, reach);
    // The frames between only on a phone (they make the start some 2 s longer); everywhere each material's pieces go
    // as soon as they are merged.
    while (!steps.next().done) if (FREE_AFTER_UPLOAD) await between();
  }

  private *steps(tiles: { key: string; pieces: Piece[] }[], near: boolean, detailReach: number, reach: number): Generator<void, void> {
    const order = tiles
      .map((t) => {
        const [i, j] = t.key.split(',').map(Number);
        return { ...t, at: axial(CX + i * TILE, CZ + j * TILE) };
      })
      .sort((a, b) => a.at - b.at);
    const n = order.length;
    const merged = new Map<string, { piece: Piece; per: THREE.BufferGeometry[][] }>();
    const shapes = new Map<string, { piece: Piece; per: THREE.Matrix4[][] }>();
    order.forEach((tile, i) => {
      for (const p of tile.pieces) {
        const key = `${p.material.uuid}|${p.shadow}|${p.small ?? false}|${p.close ?? false}|${p.lod ?? ''}|${p.shadowOnly ?? false}|${p.castOnly ?? false}|${p.at ? p.geometry.uuid : ''}`;
        const into = p.at ? shapes : merged;
        let e = into.get(key);
        if (!e) into.set(key, (e = { piece: p, per: Array.from({ length: n }, () => []) }));
        if (p.at) (e.per[i] as THREE.Matrix4[]).push(...p.at);
        else (e.per[i] as THREE.BufferGeometry[]).push(p.geometry);
      }
    });
    const boxes = order.map((t) => {
      const [i, j] = t.key.split(',').map(Number);
      return new THREE.Box3(new THREE.Vector3(CX + (i - 0.5) * TILE - 30, -30, CZ + (j - 0.5) * TILE - 30), new THREE.Vector3(CX + (i + 0.5) * TILE + 30, 80, CZ + (j + 0.5) * TILE + 30));
    });
    const set: TileSet = { at: order.map((t) => t.at), boxes, runs: [], squares: new Squares(), shown: [0, n - 1], detail: [0, n - 1], close: [0, n - 1], trees: [0, n - 1], detailReach, reach, near, cast: [0, -1] };
    this.castRange(set);
    const style = (mesh: THREE.Mesh, p: Piece) => {
      mesh.castShadow = p.shadow;
      mesh.receiveShadow = true;
      // A shadow cut of the material's own (world/leafCards.ts cardDepth: the leaf fall, the bare twigs).
      if (p.shadow && p.material.userData.depth) mesh.customDepthMaterial = p.material.userData.depth as THREE.Material;
      if (p.shadowOnly) mesh.layers.set(SHADOW_LAYER);
      else if (p.castOnly) mesh.layers.set(CAST_LAYER);
      mesh.renderOrder = p.order ?? (isVeil(p.material) ? VEIL_ORDER : 0);
      if (p.material.userData.noRay) mesh.raycast = () => {}; // light only (a porch lamp's pool): never in a shot's way
      mesh.userData.material = p.tag;
      mesh.userData.set = this.sets.length; // 0: the ring, 1: the village
      mesh.name = p.tag;
      mesh.userData.source = p.source ?? 'open data';
      this.group.add(mesh);
    };
    // How often each piece geometry is merged here: one shared by several pieces keeps its arrays.
    const uses = new Map<THREE.BufferGeometry, number>();
    for (const { per } of merged.values()) for (const geos of per) for (const g of geos) uses.set(g, (uses.get(g) ?? 0) + 1);
    for (const { piece, per } of merged.values()) {
      const list = per.flat();
      const size = (g: THREE.BufferGeometry) => g.index?.count ?? g.attributes.position.count;
      // In cells, only those in view drawn. Not what is blended (its triangles are drawn in the order they lie in, and one
      // seen from both sides is drawn twice), nor a few triangles.
      const cut = CELLS && !piece.material.transparent && list.reduce((s, g) => s + size(g), 0) >= LEAST * 3 && plain(list) ? mergeInCells(per) : null;
      const geometry = cut ? cut.geometry : list.length > 1 ? mergeGeometries(list) : list[0];
      if (list.length > 1) list.forEach((g) => g.dispose());
      const offsets = cut ? cut.offsets : [0];
      if (!cut) for (const geos of per) offsets.push(offsets[offsets.length - 1] + geos.reduce((s, g) => s + size(g), 0));
      // The merged pieces' arrays go now (the caller's lists of pieces still name their geometries).
      if (list.length > 1) for (const g of list) if (uses.get(g) === 1 && !this.drawn.has(g)) dropArrays(g);
      this.drawn.add(geometry);
      const mesh = new THREE.Mesh(geometry, piece.material);
      if (FREE_AFTER_UPLOAD) freeAfterUpload(geometry, (mesh.userData.sample = {}));
      style(mesh, piece);
      mesh.visible = false; // until the set is ranged (below): a frame between the steps draws none of it whole
      const run: Run = { mesh, offsets, small: piece.small, close: piece.close };
      set.runs.push(run);
      const cells: Cells | null = cut && cut.cells;
      if (cells) drawInCells(mesh, cells);
      if (mesh.castShadow) {
        // In the shadow pass only the tiles round the map's middle (and of those, the shown ones, and their cells the map takes in).
        mesh.onBeforeShadow = (_renderer, _object, _camera, sun) => {
          const shown = this.tilesOf(set, run);
          const a = Math.max(set.cast[0], shown[0]);
          const b = Math.min(set.cast[1], shown[1]);
          geometry.setDrawRange(offsets[a], b >= a ? offsets[b + 1] - offsets[a] : 0);
          if (cells) drawInView(mesh, cells, sun, true);
        };
        mesh.onAfterShadow = (renderer) => {
          if (cells) drawRest(renderer, mesh);
          this.range(set, run);
        };
      }
      yield;
    }
    const corners = order.map((tile): [number, number] => {
      const [i, j] = tile.key.split(',').map(Number);
      return [CX + (i - 0.5) * TILE, CZ + (j - 0.5) * TILE];
    });
    const place = (piece: Piece, copies: Copies) => {
      const mesh = new THREE.InstancedMesh(piece.geometry, piece.material, Math.max(1, copies.source.length / 16));
      this.drawn.add(piece.geometry);
      style(mesh, piece);
      mesh.visible = false;
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const caster = !!piece.shadowOnly || !!piece.castOnly;
      const laid: Laid = {
        ...copies, need: piece.lod === 'near' && !caster ? NEAR : 0, not: piece.lod === 'far' ? NEAR : 0, caster,
        a: 0, b: 0, as: new Uint8Array(copies.square.length), stamp: -1, first: 0, second: 0, total: 0, whole: false, glass: null,
      };
      const run: Run = { mesh, offsets: [], small: piece.small, close: piece.close, lod: piece.lod, copies: laid };
      set.runs.push(run);
      // What is in view is picked by the squares (look), so three.js needs no look of its own at all of them together.
      mesh.intersectsFrustum = () => mesh.count > 0 || (mesh.castShadow && !caster);
      if (!piece.material.userData.noRay) mesh.raycast = (ray, hits) => this.shoot(set, run, ray, hits);
      if (!mesh.castShadow) return;
      // Into each of the sun's maps those in it; a map drawn for something else (the start's warm-up) takes all.
      mesh.onBeforeShadow = (_renderer, _object, _camera, sun) => {
        if (set.cast[1] < set.cast[0]) mesh.count = 0;
        else mesh.count = !caster || !this.picked ? laid.total : sun === this.suns![0] ? laid.first : sun === this.suns![1] ? laid.second : laid.total;
      };
      mesh.onAfterShadow = () => {
        mesh.count = !this.picked ? laid.total : caster ? laid.second : laid.first;
      };
    };
    for (const { piece, per } of shapes.values()) {
      if (!piece.geometry.boundingBox) piece.geometry.computeBoundingBox();
      const copies = sortCopies(per, corners, TILE, piece.geometry.boundingBox!, set.squares);
      // What you see and what throws the shadow are two meshes, each with copies of its own (one on a phone).
      if (piece.shadow && !piece.shadowOnly && !piece.castOnly && !phone) {
        place({ ...piece, shadow: false }, copies);
        place({ ...piece, castOnly: true }, { ...copies, source: copies.source.slice() });
        set.runs[set.runs.length - 1].mesh.userData.twin = true;
      } else place(piece, copies);
    }
    this.sets.push(set);
    if (this.eye) set.squares.nearTo(this.eye.x, this.eye.z, FULL, NEAR);
    this.pickAgain();
    for (const run of set.runs) this.range(set, run);
    this.wait = 0;
    // The tiles' own pieces are merged now. The closures made here (each mesh's shadow hooks, a porch lamp's empty
    // raycast) keep this call's scope, and with it these maps and every tile's unmerged geometry: some 110 MB of arrays
    // on a phone's start, held for good (a heap snapshot's retainers). Let them go.
    merged.clear();
    shapes.clear();
    uses.clear();
  }

  /**
   * The shadow map's middle (world/sunShadow.ts), each frame: each set draws the tiles round it into the map.
   * `follows`: the map follows the eye (Medium and up); else it stays on the house and only the `near` sets throw.
   */
  shadowAt(x: number, z: number, follows: boolean): void {
    const axis = axial(x, z);
    if (Math.abs(axis - this.shadow.axis) < 1 && follows === this.shadow.follows) return;
    this.shadow.axis = axis;
    this.shadow.follows = follows;
    for (const set of this.sets) this.castRange(set);
  }

  private castRange(set: TileSet): void {
    if (!set.near && !this.shadow.follows) {
      set.cast = [0, -1];
      return;
    }
    const n = set.at.length;
    let a = 0;
    while (a < n && set.at[a] < this.shadow.axis - SHADOW - HALF) a++;
    let b = n - 1;
    while (b >= 0 && set.at[b] > this.shadow.axis + SHADOW + HALF) b--;
    set.cast = [a, b];
  }

  /** The tiles a run draws: its small details', its near ones', its full trees', or all shown. */
  private tilesOf(set: TileSet, run: Run): [number, number] {
    return run.lod === 'near' ? set.trees : run.close ? set.close : run.small ? set.detail : set.shown;
  }

  /** Show a run's part for the set's shown tiles. */
  private range(set: TileSet, run: Run): void {
    if (run.copies) {
      this.lay(set, run);
      (run.mesh as THREE.InstancedMesh).count = run.copies.total;
      run.mesh.visible = run.copies.total > 0;
      return;
    }
    const [a, b] = this.tilesOf(set, run);
    const start = b >= a ? run.offsets[a] : 0;
    const count = b >= a ? run.offsets[b + 1] - start : 0;
    run.mesh.visible = count > 0;
    run.mesh.geometry.setDrawRange(start, count);
  }

  /** Lay the copies a picture takes in their mesh, by their squares' marks now: those in your view, or a caster's in the sun's near map and then in the outer one. The rest follow only when something draws them all (drawAll). */
  private lay(set: TileSet, run: Run): void {
    const c = run.copies!;
    const [t0, t1] = this.tilesOf(set, run);
    const [a, b] = t1 >= t0 ? [c.tiles[t0], c.tiles[t1 + 1]] : [0, 0];
    const { marks, stamp } = set.squares;
    let same = a === c.a && b === c.b;
    if (same && stamp === c.stamp) return;
    c.stamp = stamp;
    const [first, second] = c.caster ? [SUN, FAR_SUN] : [SEEN, 0];
    let total = 0;
    for (let g = a; g < b; g++) {
      const m = marks[c.square[g]];
      const as = (m & c.need) !== c.need || m & c.not ? 0 : m & first ? 1 : m & second ? 2 : 3;
      if (as) total += c.from[g + 1] - c.from[g];
      if (as === c.as[g]) continue;
      c.as[g] = as;
      same = false;
    }
    if (same) return;
    c.a = a;
    c.b = b;
    c.total = total;
    const out = (run.mesh as THREE.InstancedMesh).instanceMatrix.array as Float32Array;
    c.first = gather(c, a, b, c.as, 1, out, 0);
    c.second = second ? gather(c, a, b, c.as, 2, out, c.first) : c.first;
    c.whole = c.second === total;
    // A phone's trees throw their shadow with the very copies you see: all of them are there.
    if (run.mesh.castShadow && !c.caster) this.rest(run);
    else this.send(run.mesh as THREE.InstancedMesh, c.second);
  }

  /** The rest of a run's copies after those of the picture, for what draws them all. */
  private rest(run: Run): void {
    const c = run.copies!;
    const im = run.mesh as THREE.InstancedMesh;
    if (!c.whole) gather(c, c.a, c.b, c.as, 3, im.instanceMatrix.array as Float32Array, c.second);
    c.whole = true;
    this.send(im, c.total);
  }

  /** The first `count` copies to the graphics chip with the next drawing. */
  private send(im: THREE.InstancedMesh, count: number): void {
    if (!count) return;
    im.instanceMatrix.clearUpdateRanges();
    im.instanceMatrix.addUpdateRange(0, count * 16);
    im.instanceMatrix.needsUpdate = true;
  }

  /** The sun's maps' cameras (world/sunShadow.ts): the one that follows you, and the outer one's. Their casters are picked with your view. */
  sunFrom(near: THREE.Camera, far: THREE.Camera): void {
    this.suns = [near, far];
  }

  /** Pick what the pictures take anew: copies have come or moved. */
  private pickAgain(): void {
    this.wedge = null;
    for (const m of this.sunSaw) m.elements[0] = Number.NaN;
  }

  /**
   * Just before the scene is drawn through your own eye: of the repeated shapes only the copies in its view and not behind
   * the houses (`walls` round your eye), and in the sun's maps only those in them. The view is picked a little wider, and
   * again when you have turned or walked out of that; what the houses hide goes with every step. lookAll() right after it.
   */
  look(camera: THREE.Camera, walls: Horizon | null = null): void {
    if (this.bare) return this.none();
    const now = wedgeOf(camera.matrixWorld.elements, camera.projectionMatrix.elements);
    const turned = !this.wedge || !holds(this.wedge, now);
    if (turned) this.wedge = widen(now);
    const moved = turned || walls !== this.walls || (walls !== null && walls.made !== this.wallsMade);
    this.walls = walls;
    this.wallsMade = walls ? walls.made : -1;
    this.suns?.forEach((s, i) => {
      clip.multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse);
      if (this.sunSaw[i].equals(clip)) return;
      this.sunSaw[i].copy(clip);
      // Its four sides: what stands before its near end throws a shadow into it too.
      planesOf(clip.elements, planes);
      for (const set of this.sets) set.squares.inView(planes, true, null, i ? FAR_SUN : SUN);
    });
    this.picked = !!this.suns;
    for (const set of this.sets) {
      if (turned) set.squares.inWedge(this.wedge!, WALK, WEDGE);
      if (moved) set.squares.before(walls, WEDGE, SEEN);
      for (const run of set.runs) {
        const c = run.copies;
        if (!c) continue;
        this.lay(set, run);
        (run.mesh as THREE.InstancedMesh).count = !c.caster ? c.first : this.picked ? c.second : c.total;
      }
    }
  }

  /**
   * Just before a reflection is drawn (a side of what the glass mirrors, or the puddles' mirror): the copies in its view
   * and not behind the houses (`walls` round its eye), in meshes of their own instead of yours. lookAll() right after it.
   */
  mirror(camera: THREE.Camera, walls: Horizon | null): void {
    this.none();
    if (this.bare) return;
    if (!this.glassGroup.parent) this.group.add(this.glassGroup);
    this.glassGroup.visible = true;
    planesOf(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements, planes);
    for (const set of this.sets) {
      set.squares.inView(planes, false, walls, GLASS);
      for (const run of set.runs) {
        const c = run.copies;
        if (!c) continue;
        const im = run.mesh as THREE.InstancedMesh;
        const [t0, t1] = this.tilesOf(set, run);
        // Those left out of reflections (world/reflections.ts) aren't shown now, nor on a layer it doesn't see.
        const on = im.visible && t1 >= t0 && camera.layers.test(im.layers) && (im.material as THREE.Material).visible;
        if (!on) {
          if (c.glass) c.glass.count = 0;
          continue;
        }
        const own = (c.glass ??= this.forGlass(im));
        // The lighter crowns that throw the near trees' shadow stand in for those trees here, only where those are.
        own.count = take(c, c.tiles[t0], c.tiles[t1 + 1], set.squares.marks, GLASS | (run.lod === 'near' ? NEAR : 0), c.not, own.instanceMatrix.array as Float32Array);
        this.send(own, own.count);
      }
    }
  }

  private forGlass(im: THREE.InstancedMesh): THREE.InstancedMesh {
    const own = new THREE.InstancedMesh(im.geometry, im.material, im.instanceMatrix.count);
    own.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    own.layers.mask = im.layers.mask;
    own.receiveShadow = im.receiveShadow;
    own.renderOrder = im.renderOrder;
    own.name = im.name;
    own.intersectsFrustum = () => own.count > 0;
    own.raycast = () => {};
    this.glassGroup.add(own);
    return own;
  }

  /** No copy at all in the picture to come. */
  private none(): void {
    this.picked = false;
    for (const set of this.sets) for (const run of set.runs) if (run.copies) (run.mesh as THREE.InstancedMesh).count = 0;
  }

  /** A picture is drawn: every shown copy counts again. */
  lookAll(): void {
    this.picked = false;
    this.glassGroup.visible = false;
    for (const set of this.sets) for (const run of set.runs) if (run.copies) (run.mesh as THREE.InstancedMesh).count = run.copies.total;
  }

  /** Just before the scene is drawn for something else (a bake, the grass's look from above): every shown copy, as it stands now. */
  drawAll(): void {
    if (this.bare) return this.none();
    this.lookAll();
    for (const set of this.sets) for (const run of set.runs) if (run.copies && !run.copies.whole) this.rest(run);
  }

  /** Draw something (`draw`) without the copies of trees, hedges, posts: a mirror indoors. */
  withoutCopies(draw: () => void): void {
    this.bare = true;
    try {
      draw();
    } finally {
      this.bare = false;
    }
  }

  /** What a ray hits of a run's copies: only of those on the squares it passes over (three.js asks every copy of the village). */
  private shoot(set: TileSet, run: Run, ray: THREE.Raycaster, hits: THREE.Intersection[]): void {
    const c = run.copies!;
    const { squares } = set;
    const { origin, direction } = ray.ray;
    one.geometry = run.mesh.geometry;
    one.material = run.mesh.material;
    for (let g = c.a; g < c.b; g++) {
      if (!c.as[g] || !squares.crossed(c.square[g], origin, direction, ray.near, ray.far)) continue;
      for (let k = c.from[g]; k < c.from[g + 1]; k++) {
        one.matrixWorld.fromArray(c.source, k * 16).premultiply(run.mesh.matrixWorld);
        one.raycast(ray, found);
        for (const hit of found) {
          hit.object = run.mesh;
          hit.instanceId = k;
          hits.push(hit);
        }
        found.length = 0;
      }
    }
  }

  /** Draw something (`draw`) without the copies of hedges, trees, posts: a mirror indoors (world/roomMirror.ts). */
  withoutCopies(draw: () => void): void {
    const hidden: THREE.Mesh[] = [];
    for (const set of this.sets) for (const { mesh } of set.runs) if ((mesh as THREE.InstancedMesh).isInstancedMesh && mesh.visible) hidden.push(mesh);
    for (const m of hidden) m.visible = false;
    try {
      draw();
    } finally {
      for (const m of hidden) m.visible = true;
    }
  }

  /**
   * The instances of the runs whose mesh `pick` takes, as made (every tile's, in tile order): `edit` changes their
   * matrices (world/breakage.ts: a broken hedge's sprigs hidden, a fence's posts knocked flat) and says whether it did;
   * those runs are shown again from them.
   */
  editInstances(pick: (mesh: THREE.InstancedMesh) => boolean, edit: (matrices: Float32Array, mesh: THREE.InstancedMesh) => boolean): void {
    for (const set of this.sets) {
      for (const run of set.runs) {
        const c = run.copies;
        if (!c || !pick(run.mesh as THREE.InstancedMesh) || !edit(c.source, run.mesh as THREE.InstancedMesh)) continue;
        // One that was knocked over reaches out of its square.
        const shape = run.mesh.geometry.boundingBox!;
        c.square.forEach((id, g) => {
          for (let k = c.from[g]; k < c.from[g + 1]; k++) set.squares.hold(id, shape, c.source, k * 16);
        });
        c.b = -1; // laid again
        this.pickAgain();
        this.range(set, run);
      }
    }
  }

  /** Something else that is hidden beyond the draw distance (the house, the bungalow), where it stands; or beyond `reach`, if nearer. */
  track(object: THREE.Object3D, box = new THREE.Box3().setFromObject(object), reach = Infinity): void {
    this.tracked.push({ object, box, reach });
    this.wait = 0;
  }

  /** Show what is within the draw distance of the eye: a few times a second, or at once after a jump. */
  update(dt: number, eye: THREE.Vector3): void {
    this.wait -= dt;
    if (this.wait > 0 && eye.distanceToSquared(this.last) < 30 * 30) return;
    this.wait = 0.25;
    this.last.copy(eye);
    for (const t of this.tracked) t.object.visible = t.box.distanceToPoint(eye) <= Math.min(t.reach, this.drawDistance);
    const within = (set: TileSet, reach: number): [number, number] => {
      let a = 0;
      while (a < set.boxes.length && set.boxes[a].distanceToPoint(eye) > reach) a++;
      let b = set.boxes.length - 1;
      while (b >= a && set.boxes[b].distanceToPoint(eye) > reach) b--;
      return [a, b];
    };
    const moved = !this.eye || Math.hypot(eye.x - this.eye.x, eye.z - this.eye.z) > STEP;
    if (moved) this.eye = { x: eye.x, z: eye.z };
    for (const set of this.sets) {
      if (moved) set.squares.nearTo(eye.x, eye.z, FULL, NEAR);
      const shown = within(set, Math.min(set.reach, this.drawDistance));
      const detail = within(set, Math.min(set.detailReach, set.reach, this.drawDistance));
      const close = within(set, Math.min(CLOSE, set.reach, this.drawDistance));
      const trees = within(set, Math.min(TREES, set.reach, this.drawDistance));
      const same = (p: [number, number], q: [number, number]) => p[0] === q[0] && p[1] === q[1];
      if (same(shown, set.shown) && same(detail, set.detail) && same(close, set.close) && same(trees, set.trees)) {
        if (moved) for (const run of set.runs) if (run.copies) this.range(set, run);
        continue;
      }
      set.shown = shown;
      set.detail = detail;
      set.close = close;
      set.trees = trees;
      for (const run of set.runs) this.range(set, run);
    }
  }

  /** Every tile shown (for working out the ground's shading); update() hides the far ones again. */
  showAll(): void {
    this.eye = null;
    for (const set of this.sets) {
      set.squares.nearTo(0, 0, Infinity, NEAR);
      set.shown = [0, set.at.length - 1];
      set.detail = [0, set.at.length - 1];
      set.close = [0, set.at.length - 1];
      set.trees = [0, set.at.length - 1];
      for (const run of set.runs) this.range(set, run);
    }
    this.wait = 0;
    this.last.set(Infinity, Infinity, Infinity);
  }

  /** How many tiles are shown now, of how many, and in how many meshes (draw calls at most). */
  get counts(): { shown: number; all: number; meshes: number } {
    let shown = 0;
    let all = 0;
    for (const s of this.sets) {
      shown += Math.max(0, s.shown[1] - s.shown[0] + 1);
      all += s.at.length;
    }
    return { shown, all, meshes: this.group.children.length };
  }
}
