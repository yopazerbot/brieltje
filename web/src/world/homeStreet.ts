import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Prism, Surroundings } from './houseData';
import { tintedMaterial } from './houseMeshes';
import { snowOnModel } from './snowCover';
import { wetOnModel } from './wetGround';
import { glassOnModel } from './glassLook';
import { loadTexture, setSharpness } from './textureFiles';
import { terrain } from './terrain';
import type { Tiles } from './tiles';
import data from '../data/homestreet.json';

/**
 * The houses round the two portals at home, our own Blender models (tools/homestreet/houses.py,
 * web/public/models/homestreet.glb): the corner house across the lane from the main house with its link
 * and barn, the house over the side road, the two new-builds past the junction, the bungalow's neighbour
 * with its conservatory, fence and gate, and the bungalow's roof trim and front terrace. They take the place
 * of the blocks built from the open data for those buildings, which are no longer drawn (withoutModelled)
 * but stay for walking into; what was added round them (pillars, fences, a garden wall, logs) gets blocks
 * of its own.
 *
 * Each cluster (round the main house, round the bungalow) is one mesh per material: brick, render,
 * timber, roof tiles (our textures, tools/homestreet/textures.py, or the game's plaster), glass, and the
 * trim (frames, sills, gutters, fences, coloured per corner). Every corner also carries ambient
 * occlusion baked in Blender, so reveals, eaves and wall feet are shaded at no cost here. Beyond
 * DETAIL metres the trim is hidden: the walls, roofs and glass stay. Beyond the draw distance a cluster
 * is hidden like the tiles (Tiles.track).
 */

interface Cluster {
  origin: [number, number];
  replace: [number, number][][];
  /** Outlines of open-data paving or fields no longer drawn (a terrace of ours lies there, a meadow reaches there) */
  clear: [number, number][][];
  blocks: Prism[];
  /** Fields whose crop the photos show otherwise than the farmers' declarations: the field holding `at` takes `c` */
  crops?: { at: [number, number]; c: string }[];
}
const CLUSTERS = (data as unknown as { clusters: Record<string, Cluster> }).clusters;
/** m: beyond this from a trim mesh's box (frames, gutters, fences, the fields' posts and wires) it is hidden */
const DETAIL = 150;

const inside = (x: number, z: number, ring: [number, number][]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
/** Metres from (x, z) to the outline's edges. */
const edgeDistance = (x: number, z: number, ring: [number, number][]) => {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
};
/**
 * Every point inside one of a cluster's outlines (or within 35 cm of an edge): the outlines can be concave,
 * and one open-data block can cover a house and its annexes, each an outline of its own.
 */
const modelled = (pts: readonly (readonly number[])[]) =>
  Object.values(CLUSTERS).some((c) =>
    pts.every((p) => c.replace.some((r) => inside(p[0], p[p.length - 1], r) || edgeDistance(p[0], p[p.length - 1], r) < 0.35)),
  );
const isBuilding = (p: Prism) => p.m.startsWith('nb_') && p.m !== 'nb_hedge';
const PAVING = new Set(['pave_light', 'pave_warm', 'pave_grey', 'gravel']);
const FIELDS = new Set(['field_soil', 'field_dark', 'field_crop']);
/** A paving or field block lying wholly inside one of the outlines cleared for a terrace of ours or a meadow. */
const cleared = (p: Prism) =>
  (PAVING.has(p.m) || FIELDS.has(p.m)) &&
  Object.values(CLUSTERS).some((c) => c.clear.some((r) => p.p[0].every(([x, z]) => inside(x, z, r) || edgeDistance(x, z, r) < 0.35)));

/**
 * The crops the photos show (tools/homestreet/houses.py `crops`): every piece of the field holding the point (its pieces
 * share their rows, `r`) takes the crop, so the shader's rows and the nursery's young trees follow it. In place, once,
 * before anything reads the fields. The trees stay as they are: the server's zombies walk round the same trunks.
 */
function photoCrops(prisms: Prism[] | undefined): void {
  for (const { at, c } of Object.values(CLUSTERS).flatMap((cl) => cl.crops ?? [])) {
    const field = (prisms ?? []).find((p) => FIELDS.has(p.m) && inside(at[0], at[1], p.p[0]));
    const rows = field?.r?.join();
    if (!field || !rows) continue;
    for (const p of prisms ?? []) {
      if (!FIELDS.has(p.m) || p.r?.join() !== rows) continue;
      p.c = c;
      p.m = 'field_crop';
    }
  }
}

/**
 * Split the surroundings: what stays drawn from the open data, and the buildings our models replace
 * (their walls, roofs, windows and solar panels). Collision keeps using the full data.
 */
export function withoutModelled(s: Surroundings): { kept: Surroundings; removed: Surroundings } {
  photoCrops(s.prisms);
  if (OFF) return { kept: s, removed: { roofs: [], trees: [] } };
  type Pts = readonly (readonly number[])[];
  const gone = <T,>(list: T[] | undefined, at: (t: T) => Pts) => (list ?? []).filter((t) => modelled(at(t)));
  const stays = <T,>(list: T[] | undefined, at: (t: T) => Pts) => (list ?? []).filter((t) => !modelled(at(t)));
  const far: Pts = [[Infinity, Infinity]];
  const prismAt = (p: Prism) => (isBuilding(p) || p.m === 'concrete' ? p.p[0] : far);
  const keep = (p: Prism) => !modelled(prismAt(p)) && !cleared(p);
  const roofAt = (r: Surroundings['roofs'][number]) => r.p;
  type Opening = NonNullable<Surroundings['openings']>[number];
  // A window sits on the wall: step 30 cm inwards from it to test.
  const openingAt = (o: Opening): Pts => [[(o.a[0] + o.b[0]) / 2 - o.n[0] * 0.3, (o.a[1] + o.b[1]) / 2 - o.n[1] * 0.3]];
  type Solar = NonNullable<Surroundings['solar']>[number];
  const solarAt = (q: Solar): Pts => q.q.map((v) => [v[0], v[2]]);
  return {
    kept: {
      ...s,
      prisms: (s.prisms ?? []).filter(keep),
      roofs: stays(s.roofs, roofAt),
      openings: stays(s.openings, openingAt),
      solar: stays(s.solar, solarAt),
    },
    removed: {
      roofs: gone(s.roofs, roofAt),
      trees: [],
      prisms: (s.prisms ?? []).filter((p) => !keep(p)),
      openings: gone(s.openings, openingAt),
      solar: gone(s.solar, solarAt),
    },
  };
}

/** Development only: ?nohomestreet leaves the open-data houses as they were (for measuring what the models cost). */
const OFF = import.meta.env.DEV && new URLSearchParams(location.search).has('nohomestreet');

export class HomeStreet {
  readonly group = new THREE.Group();
  /** Resolves once the models are in place (or failed to load: then the open-data blocks are drawn again). */
  readonly ready: Promise<void>;
  /** Blocks for walking and driving into: the pillars, fences and walls added round the models. */
  readonly blocks: Prism[] = OFF ? [] : Object.values(CLUSTERS).flatMap((c) => c.blocks);
  /** The trim meshes and their boxes in the world: the fields' posts lie 150 m from the cluster's middle */
  private detail: { mesh: THREE.Object3D; box: THREE.Box3; wire: boolean }[] = [];
  /** Whether the fields' wires are drawn: not on Low, where lines of 2 cm break into dashes (setWires) */
  private wiresOn = true;
  private wait = 0;
  /** Our own textures, and one of the game's whose sharpness (anisotropy, set by the graphics preset) they follow */
  private own: THREE.Texture[] = [];
  private reference: THREE.Texture | null = null;
  /** Development: the open-data buildings drawn again, to swap with the models when measuring (showModels) */
  private openData: THREE.Object3D[] | null = null;

  /** `restore`: draw these open-data buildings after all (the models didn't load). */
  constructor(private tiles: Tiles, private renderer: THREE.WebGLRenderer, ground: number, private removed: Surroundings, private restore: (s: Surroundings) => void) {
    this.group.name = 'homeStreet';
    const tex = (name: string, color: boolean) => {
      const t = loadTexture(name, color, renderer); // KTX2 or WebP, as everywhere (world/textureFiles.ts)
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = this.level();
      this.own.push(t);
      return t;
    };
    // The game's plaster: its texture follows the graphics preset's sharpness, and ours follow it (update).
    this.reference = tintedMaterial('plaster', '#ffffff', renderer).map;
    const brickNormal = tex('hs_brick_normal', false);
    const own = (color: string, normal: THREE.Texture, rough: number) =>
      new THREE.MeshStandardMaterial({ map: tex(color, true), normalMap: normal, roughness: rough, vertexColors: true });
    const shared = (name: string, normalScale: number) => {
      const m = tintedMaterial(name, '#ffffff', renderer);
      m.vertexColors = true;
      m.normalScale.setScalar(normalScale);
      return m;
    };
    // Made on first use: a cluster without a material doesn't fetch its textures.
    const make: Record<string, () => THREE.Material> = {
      hs_brick_red: () => own('hs_brick_red_color', brickNormal, 0.9),
      hs_brick_buff: () => own('hs_brick_buff_color', brickNormal, 0.88),
      hs_wood: () => own('hs_wood_color', tex('hs_wood_normal', false), 0.85),
      hs_tiles: () => own('hs_tiles_color', tex('hs_tiles_normal', false), 0.92),
      hs_render: () => shared('plaster', 0.35),
      hs_pave: () => shared('pavers', 0.8),
      hs_slab: () => shared('terrace', 0.8),
      // Opaque, dark and glossy, as the open-data houses' windows: from outside, glass mostly mirrors the sky.
      hs_glass: () => new THREE.MeshStandardMaterial({ name: 'hs_glass', vertexColors: true, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.6 }),
      hs_trim: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12 }),
      hs_trim_wood: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }),
      hs_trim_leaves: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }),
    };
    const mats = new Map<string, THREE.Material>();
    const material = (name: string) => {
      if (!mats.has(name)) mats.set(name, (make[name] ?? make.hs_trim)());
      return mats.get(name)!;
    };
    const tags: Record<string, string> = {
      hs_brick_red: 'nb_red', hs_brick_buff: 'nb_brown', hs_wood: 'cladding', hs_tiles: 'nb_roof', hs_render: 'plaster',
      hs_pave: 'pave_light', hs_slab: 'paving', hs_glass: 'black_glass', hs_trim: 'steel',
      hs_trim_wood: 'old_wood', hs_trim_leaves: 'nb_hedge', hs_trim_wire: 'steel',
    };
    if (OFF) {
      this.ready = Promise.resolve();
      return;
    }
    this.ready = new GLTFLoader()
      .loadAsync('/models/homestreet.glb')
      .then((gltf) => {
        for (const root of [...gltf.scene.children]) {
          const [x, z] = (root.userData.origin as [number, number] | undefined) ?? [0, 0];
          root.position.set(x, ground + terrain.height(x, z), z);
          root.updateMatrixWorld(true);
          root.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const name = (mesh.material as THREE.Material).name;
            (mesh.material as THREE.Material).dispose();
            mesh.material = material(name);
            mesh.userData.material = tags[name] ?? 'stone';
            mesh.receiveShadow = true;
            mesh.castShadow = name !== 'hs_glass' && (name === 'hs_trim_leaves' || !name.startsWith('hs_trim'));
            if (mesh.userData.detail || name === 'hs_trim') this.detail.push({ mesh, box: new THREE.Box3().setFromObject(mesh), wire: name === 'hs_trim_wire' });
          });
          snowOnModel(root); // the terraces take the snow (the rest has its bake's)
          wetOnModel(root); // and the rain
          glassOnModel(root); // their windows mirror the street (world/glassLook.ts)
          this.group.add(root);
          tiles.track(root); // each cluster hidden beyond the draw distance on its own
        }
        tiles.group.add(this.group); // a caster for the ground's shading, a target for shots
      })
      .catch(() => restore(removed)); // missing: the open-data buildings are drawn as before
  }

  /**
   * Development only: show the models (true) or the open-data buildings they replace (false), in the same page,
   * to measure what they cost. The open-data ones come back as a tile set of their own.
   */
  showModels(on: boolean): void {
    if (!import.meta.env.DEV) return;
    if (!this.openData) {
      const before = new Set(this.tiles.group.children);
      this.restore(this.removed);
      this.openData = this.tiles.group.children.filter((c) => !before.has(c) && c !== this.group);
    }
    for (const m of this.openData) {
      if (on) m.removeFromParent();
      else this.tiles.group.add(m);
    }
    this.group.visible = on;
  }

  /** The fields' wires on or off (off on Low: main.ts, with the preset). */
  setWires(on: boolean): void {
    this.wiresOn = on;
    this.wait = 0;
  }

  /** A few times a second: the trim only near it. */
  update(dt: number, eye: THREE.Vector3): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.25;
    for (const d of this.detail) d.mesh.visible = (this.wiresOn || !d.wire) && d.box.distanceToPoint(eye) < DETAIL;
    const level = this.level();
    // Set on the chip's texture, nothing uploaded again; still loading: it uploads with this level once it is in.
    for (const t of this.own) setSharpness(t, level, this.renderer);
  }

  /** The game's sharpness, as set on its plaster (world/textureFiles.ts setSharpness keeps it in userData). */
  private level(): number {
    return this.reference ? (this.reference.userData.anisotropy ?? this.reference.anisotropy) : 1;
  }
}
