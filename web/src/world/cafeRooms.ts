import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './collision';
import type { Doors } from './doors';
import type { Glass } from './glass';
import { clearGlass } from './glassLook';
import { hitBoxMaterial } from './hitBox';
import type { DoorSpec, Prism } from './houseData';
import { prismGeometry, surfaceMaterial } from './houseMeshes';
import { CafeSounds, prepareCafeSounds } from './cafeSounds';
import type { CafeRoomsLook, LookExtra } from './cafeRoomsLook';
import type { Bunch, CafeFiles, Unpacked } from './cafeRoomsPack';
import { faces, type Opening, roomsSeen } from './cafeRoomsSight';
import type { IndoorLight } from './indoorLight';
import { addDoorways } from './keet';
import { powerLeft } from './power';
import { dayNow, seasonOn } from './season';
import { idle } from '../startWarm';
import type { GroundCuts } from './terrain';
import { CAST_LAYER } from './tiles';
import { type Cells, drawInView, drawRest } from './viewCells';
import SPARRENHOF_GROUND from '../data/sparrenhof_ground.json';
import type { Cafe } from '../../shared/sparrenhof.mjs';

/**
 * A café whose rooms were made with their light worked out beforehand: the Sparrenhof (Yoshi, 24 Dec 2026: "Can we make
 * sparrenhof interior enterable as well?"; tools/sparrenhof_rooms.py). A public house everyone walks into, as the café by
 * the church tower (world/keet.ts).
 *
 * Its outside (a model of its own) has real openings, with glass and doors in them that are only seen from afar (`shut`).
 * The rooms (some 2.5 MB; 1 MB for Low and phones) are fetched the first time you come near while playing, unrolled in a worker
 * (world/cafeRoomsWorker.ts) and their shaders made ready beside the game; until they are in, the café is a solid block with
 * its doors shut. Then its doors, its breakable panes and its floors are there, and the server knows them all along
 * (shared/sparrenhof.mjs).
 *
 * Only the rooms in sight are drawn (world/cafeRoomsSight.ts), none from beyond NEAR metres, and of what stands in them only
 * the things in view (world/viewCells.ts). From the street, through a window, a chair is a hand high: there Low's things and
 * its doors' leaves stand in for the full ones, a fifth of the triangles in the same colours and light, without shadows and
 * without the glasses (STREET).
 */

/** Which café: the names of its files in /models and its blocks' mark, its name on the screen, and which drawn room each named floor belongs to. */
export interface CafeSpec {
  id: string;
  name: string;
  rooms: Record<string, string>;
  /** The ground cut out from under its rooms, those rooms' rings, and how far under the floor the ground for walking lies */
  ground: { groundCuts: GroundCuts; rings: number[][][]; under: number };
  /** m from its middle: its rooms are fetched (FETCH when left out) */
  fetch?: number;
  /** Its number for the villagers who sit in it (tools/cafe_people.py) */
  people: number;
  /** How much brighter its lamps look through the windows from a dark street than from within (1: the same) */
  glow?: number;
  /** How much of the night its windows and outer doors hold back from who stands in its lit rooms (0 to 1; left out: nothing) */
  dusk?: number;
  /** Where its sounds come from, along the front, over the floor and into the building (m): a clock, a stove, tables with glasses, a billiard; and in which rooms the voices are */
  sounds: { clock?: Spot; stove?: Spot; tables: Spot[]; balls?: Spot; talk: string[] };
  /** What its things and walls are of that no other café has */
  look?: () => Promise<LookExtra>;
}
type Spot = [number, number, number];
export const SPARRENHOF: CafeSpec = {
  id: 'sparrenhof',
  name: 'Café Sparrenhof',
  rooms: { Bar: 'bar', Lounge: 'lounge', Restaurant: 'restaurant', 'Party hall': 'hall', 'Back passage': 'passage', Toilet: 'toilets', 'Café kitchen': 'kitchen' },
  ground: SPARRENHOF_GROUND,
  people: 2,
  sounds: { stove: [-0.45, 0.5, 7.05], tables: [[1.55, 0.8, 1.12], [4.15, 1.1, 7.1], [9.6, 0.8, 2.92], [8.45, 0.8, 12.2], [12, 0.8, 12.05]], talk: ['bar', 'lounge', 'restaurant'] },
};
/** The voices' share in its other rooms */
const TALK_FAR = 0.25;
/** Metres: this close to a shut door the room behind it is drawn too, for the gaps round its leaf */
const GAPS = 5;
/** Its windows at night from further off than its rooms are drawn: the lamps behind them */
const GLOW = new THREE.Color('#ffb46a');
const GLOW_NIGHT = 0.34;

/** Metres from its middle: the rooms are drawn, fetched, and on a phone let go again */
const NEAR = 60;
const FETCH = 230;
const LEAVE = 420;
/** Metres from a room: its small things (glasses, plates, what lies on the shelves) are drawn */
const SMALL = 13;
/** Metres from a room's walls, with the eye outside: from here on Low's things stand in for the full ones; and how much nearer before they change back */
const STREET = 7;
const SLACK = 1;
/** Metres from the café: how far off the sun on its floors is still drawn, and where that starts to go */
const SUN_FAR = 26;
const SUN_NEAR = 16;
/** The clear midwinter sun the light was worked out for (world/winterSun.ts), and where it stood (tools/sparrenhof_inside.py SUN) */
const WINTER_SUN = 8.6;
const SUN = new THREE.Vector3(0.56, 0.27, 0.784).normalize();
/** What its walls' own blocks are made of, and those that close its rooms over their ceilings (tools/sparrenhof.py `block`) */
const WALLS = 'nb_white';
/** How fast the eye gets used to it on the way in and out, a second (as main.ts lets the picture's exposure go) */
const EYE = 1.5;
/** Seconds before a café that could not be fetched is asked for again */
const AGAIN = 20;
/** The people in it are lit by this (world/indoorLight.ts), as strong as a home's times the number: its lamps by day, and at night */
const FILL = new THREE.Color('#f6dcb4');
const FILL_DAY = 0.8;
const FILL_NIGHT = 0.62;

export interface CafeDeps {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  world: World;
  doors: Doors;
  glass: Glass;
  sun: THREE.DirectionalLight;
  /** The height of the flat ground the relief is measured from */
  base: number;
  phone: boolean;
  /** Compiles what hangs in a group of its own, beside the game (main.ts precompile) */
  prepare: (o: THREE.Object3D) => Promise<unknown>;
  /** Nothing is fetched before this: the game playing */
  after: Promise<unknown>;
  /** Meshes for shots to be found in quickly (world/shotRaycast.ts) */
  shots: (o: THREE.Object3D) => void;
  /** Its rooms can be walked into from now on */
  opened: (cafe: CafeRooms) => void;
  /** Whether anyone is in café number `cafe` now (world/villagers.ts) */
  people: (cafe: number) => boolean;
  /** Its doors and panes as seen from afar, when its outside is part of a bigger model (world/cornerCafe.ts) */
  shut?: THREE.Mesh[];
  /** Its rooms are drawn in the place of a walk-in's plain inside (world/keetRooms.ts) */
  house?: House;
}

/** A house that is walked into already (world/walkIn.ts): its doors, panes and floors are there without the drawn rooms, `ready` once they are in. */
export interface House {
  ready: Promise<unknown>;
  /** Its plain inside, drawn or not */
  plain: (on: boolean) => void;
}

interface Room {
  /** Its shell, its big things and what is cut or see-through; its small things */
  all: THREE.Mesh[];
  small: THREE.Mesh[];
  /** The full things, and Low's that stand in for them from the street (none on Low). The big ones of those throw the shadows for both, whichever is drawn */
  full: THREE.Mesh[];
  light: THREE.Mesh[];
  shade: THREE.Mesh | null;
  glass: THREE.Mesh | null;
  street: boolean;
}

/** A door's leaf in the game's own: the full one, and Low's for the street */
interface Leaf {
  mesh: THREE.Mesh;
  light: THREE.Mesh | null;
  outer: boolean;
  /** It stands by the door and doesn't swing (cafeRoomsPack.ts STILL) */
  still: boolean;
  room: number;
  door: string;
  /** The openings it hangs in, and its panes */
  ways: Opening[];
  glass: THREE.Object3D[];
}

/** One version of the rooms, as drawn: the full one, or Low's. */
interface Drawn {
  fine: boolean;
  look: CafeRoomsLook;
  group: THREE.Group;
  /** Drawn last of all that is see-through in there */
  glassware: THREE.Group;
  rooms: Room[];
  leaves: Leaf[];
  head: Unpacked['head'];
}

/** The doors' panes are drawn as they were: they aren't this version's (a walk-in's own). */
const panesBack = (d: Drawn): void => d.leaves.forEach((l) => l.glass.forEach((g) => (g.layers.mask = 1)));

/** A picture of the rooms' light, its bytes as they were written. */
export async function picture(url: string): Promise<THREE.Texture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const map = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(map);
  t.flipY = false;
  t.generateMipmaps = false; // the light has no detail to shimmer
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.onUpdate = () => {
    map.close();
    t.onUpdate = null;
  };
  return t;
}

/**
 * A room's things in one mesh: only those in the picture are drawn, or none while its `userData.on` is false (it throws its
 * shadow then, or is only on its way to the graphics chip). Shots find the whole of it.
 */
function inView(m: THREE.Mesh, cells: Cells): void {
  const g = m.geometry;
  const whole = (renderer: THREE.WebGLRenderer) => {
    drawRest(renderer, m);
    g.setDrawRange(0, Infinity);
  };
  m.onBeforeRender = (_renderer, _scene, camera) => {
    if (m.userData.on) drawInView(m, cells, camera);
    else g.setDrawRange(0, 0);
  };
  m.frustumCulled = false; // until its corners are on the graphics chip
  m.onAfterRender = (renderer) => {
    whole(renderer);
    m.userData.sent = m.frustumCulled = true;
  };
  m.onBeforeShadow = (_renderer, _object, _camera, sun) => drawInView(m, cells, sun, true);
  m.onAfterShadow = whole;
}

/** The rooms' files, fetched and unrolled: in a worker, or on the page where there is none. */
export async function fetchRooms(files: CafeFiles): Promise<Unpacked> {
  try {
    const worker = new Worker(new URL('./cafeRoomsWorker.ts', import.meta.url), { type: 'module' });
    try {
      return await new Promise<Unpacked>((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<{ got?: Unpacked; failed?: string }>) => (e.data.got ? resolve(e.data.got) : reject(new Error(e.data.failed)));
        worker.onerror = () => reject(new Error('worker'));
        const here = (url: string) => new URL(url, location.href).href;
        worker.postMessage({ ...files, url: here(files.url), low: files.low && here(files.low) });
      });
    } finally {
      worker.terminate();
    }
  } catch {
    return (await import('./cafeRoomsPack')).openCafe(files);
  }
}

export class CafeRooms {
  /** Whether the eye is in it, and in which of its rooms */
  inside = false;
  room = '';
  private readonly middle = new THREE.Vector3();
  private readonly corner = new THREE.Vector3();
  private readonly shut: THREE.Mesh[] = [];
  private readonly outer = new Set<string>();
  /** The doors' own leaves, by door and panel: the drawn ones hang in them */
  private readonly panels = new Map<string, THREE.Object3D>();
  /** Gives a walk-in's leaves their own wood back */
  private readonly undo: (() => void)[] = [];
  private readonly doorGroup = new THREE.Group();
  private readonly windows = new THREE.Group();
  /** Solid until the rooms are in: these blocks (the world's numbers) */
  private readonly lumps: number[];
  private installed = false;
  private drawn: Drawn | null = null;
  /** tools/dev: false draws the full things from the street too, as from inside */
  standIns = true;
  private job: Promise<void> | null = null;
  private failed = 0;
  private again = 0;
  private playing = false;
  private near = false;
  private last = -1;
  /** Its rooms in sight, by their numbers, the nearest first */
  private seen: number[] = [];
  private glow = 1;
  private readonly dusk = { value: 0 };
  private readonly at = new THREE.Vector3();
  private readonly sunWay = new THREE.Vector3();
  private readonly sounds = new CafeSounds();

  /** `model`: the café's outside, or only its place. Its blocks are in the world already; `lumps`: those that fill its rooms until they are in. */
  constructor(readonly spec: CafeSpec, readonly cafe: Cafe, private readonly model: THREE.Object3D, private readonly deps: CafeDeps) {
    const ring = cafe.outlines.flat();
    for (const [x, z] of ring) this.middle.add(this.at.set(x / ring.length, 0, z / ring.length));
    this.middle.y = cafe.floor;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).userData?.shut) this.shut.push(m);
    });
    this.shut.push(...(deps.shut ?? []));
    for (const d of cafe.doors) if (d.panels.some((p) => p.outside)) this.outer.add(d.id);
    // Under its floors the ground for walking lies lower: the relief comes up to them, and through them at the back.
    const { rings, under } = spec.ground;
    deps.world.addDips(rings.map((r) => ({ name: `${spec.id} floor`, rim: r as [number, number][], bottom: r as [number, number][], depth: under, low: cafe.floor - deps.base })));
    const first = deps.world.addPrisms(cafe.fill);
    this.lumps = cafe.fill.map((_, i) => first + i);
    this.doorGroup.name = `${spec.id} doors`;
    this.windows.name = `${spec.id} windows`;
    this.doorGroup.visible = this.windows.visible = false;
    deps.scene.add(this.doorGroup, this.windows);
    void deps.after.then(() => (this.playing = true));
  }

  /** Whether its rooms are in and near enough to be drawn. */
  get shown(): boolean {
    return this.near;
  }

  /** How one of its rooms (its name in the file) is seen now: not at all, from the street with Low's things in it, or whole. */
  sight(room: string): 'none' | 'street' | 'whole' {
    const i = this.near && this.drawn ? this.drawn.head.rooms.indexOf(room) : -1;
    return i < 0 || !this.seen.includes(i) ? 'none' : this.drawn!.rooms[i].street ? 'street' : 'whole';
  }

  /** Its own blocks (not the tree huts' and what else is the place's), for the minimap's floor. */
  get blocks(): Prism[] {
    return this.cafe.prisms.filter((p) => p.lm === this.spec.id) as Prism[];
  }

  /** Its name, for someone whose feet are on its ground floor at (x, z). */
  level(x: number, z: number, feet: number): string | null {
    const y = this.floorAt(x, z);
    return y !== null && feet > y - 0.3 && feet < y + 2.3 ? this.spec.name : null;
  }

  /** The height of its floor at (x, z), or null outside it. */
  floorAt(x: number, z: number): number | null {
    return this.installed && this.cafe.contains(x, z) ? this.cafe.floor : null;
  }

  /** The doors, the panes and the floors go in, once: from now on it can be walked into. */
  private open(): void {
    const { world, doors, glass, renderer } = this.deps;
    this.installed = true;
    // The panes: all in one mesh, made again when one breaks, with an unseen stand-in each for shots to find.
    const blocks = this.blocks.filter((p) => Number.isInteger(p.glass));
    const clear = (g: THREE.BufferGeometry) => g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).map((_, i) => (i % 4 === 3 ? 0.03 : 1)), 4));
    const pane = blocks.map((p) => clear(prismGeometry({ m: 'glass', y0: p.y0, y1: p.y1, p: p.p })));
    const material = clearGlass(surfaceMaterial('glass', renderer).clone() as THREE.MeshPhysicalMaterial, undefined, undefined, this.dusk);
    Object.assign(material, { vertexColors: true, opacity: 1, forceSinglePass: true });
    const all = new THREE.Mesh(new THREE.BufferGeometry(), material);
    all.renderOrder = 1;
    all.userData.ignoreRay = true;
    const broken = new Set<number>();
    const draw = () => {
      all.geometry.dispose();
      const left = pane.filter((_, i) => !broken.has(blocks[i].glass!));
      all.geometry = left.length ? mergeGeometries(left) : new THREE.BufferGeometry();
    };
    draw();
    this.windows.add(all);
    const found = new Map<number, THREE.Mesh>();
    blocks.forEach((p, i) => {
      const m = new THREE.Mesh(pane[i], hitBoxMaterial);
      m.userData.glassIndex = p.glass;
      found.set(p.glass!, m);
      this.windows.add(m);
    });
    glass.add(found, (i, gone) => {
      world.setPane(i, !gone);
      if (gone) broken.add(i);
      else broken.delete(i);
      draw();
    });
    // The doors: the game's own leaves, unseen but for their glass, with the drawn ones in them.
    const specs = this.cafe.doors as unknown as DoorSpec[];
    const from = this.doorGroup.children.length;
    const leaf = (dusk?: { value: number }) => Object.assign(clearGlass(surfaceMaterial('glass', renderer).clone() as THREE.MeshPhysicalMaterial, undefined, undefined, dusk), { opacity: 0.03, forceSinglePass: true }); // as the windows', without their colour per corner
    const within = leaf(), street = this.spec.dusk ? leaf(this.dusk) : within;
    for (const d of specs) {
      const pane = d.panels.some((p) => p.outside) ? street : within;
      glass.add(doors.add([d], this.doorGroup, (m) => (m.transparent ? pane : hitBoxMaterial)), (i, gone) => doors.setBroken(i, gone));
    }
    addDoorways(this.cafe.doors);
    let k = from;
    for (const d of specs) d.panels.forEach((_, i) => this.panels.set(`${d.id}/${i}`, this.doorGroup.children[k++]));
    for (const i of this.lumps) world.setSolid(i, false);
    this.deps.opened(this);
  }

  /**
   * The rooms in the place of a walk-in's plain inside: its floors, panes and doors stay as they are. The leaves' own wood
   * goes on being found by shots and hands, unseen; the drawn ones hang in them.
   */
  private moveIn(house: House): void {
    this.installed = true;
    for (const d of this.cafe.doors) d.panels.forEach((_, i) => {
      const leaf = this.deps.doors.leaf(d.id, i);
      if (!leaf) return;
      this.panels.set(`${d.id}/${i}`, leaf);
      leaf.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || (m.material as THREE.Material).transparent) return;
        const was = m.material;
        m.material = hitBoxMaterial;
        this.undo.push(() => (m.material = was));
      });
    });
    house.plain(false);
  }

  /** And out again: a phone far away lets them go. */
  private moveOut(house: House): void {
    this.installed = false;
    for (const back of this.undo.splice(0)) back();
    house.plain(true);
  }

  /** Its rooms while the start still loads, for one beside it at (x, z) (main.ts roomsByTheStart): done once they are in, or failed. */
  early(x: number, z: number, fine: boolean): Promise<void> {
    if (Math.hypot(x - this.middle.x, z - this.middle.z) >= (this.spec.fetch ?? FETCH)) return Promise.resolve();
    this.playing = true;
    return (this.job ??= this.bring(fine));
  }

  private bring(fine: boolean): Promise<void> {
    return this.load(fine).catch((e) => {
      this.failed++; // it stays as it was: shut, or in the version there is
      this.again = performance.now() / 1000 + AGAIN;
      console.warn(this.spec.id, e);
    }).finally(() => (this.job = null));
  }

  /** Fetch and build a version of the rooms, and put it in the place of the one there is. */
  private async load(fine: boolean): Promise<void> {
    const { renderer, prepare, phone } = this.deps;
    const pause = () => idle(phone ? 400 : undefined);
    const { id } = this.spec;
    const low = fine ? '' : '_low';
    const [{ bunchGeometry, shellGeometry, CafeRoomsLook }, { hitOf }, got, lamps, day, seen, way, art, extra] = await Promise.all([
      import('./cafeRoomsLook'),
      import('./cafeRoomsPack'),
      fetchRooms({ url: `/models/${id}_inside${low}.bin`, low: fine ? `/models/${id}_inside_low.bin` : undefined, christmas: seasonOn(dayNow()).christmas }),
      picture(`/models/${id}_lamps${low}.webp`),
      picture(`/models/${id}_day${low}.webp`),
      fine ? picture(`/models/${id}_seen.webp`) : null,
      fine ? picture(`/models/${id}_way.webp`) : null,
      fine ? import('./cafeArt').then((m) => m.cafeArt(pause)) : null,
      this.spec.look?.() ?? null,
    ]);
    const { head } = got;
    const [cx, cz] = [this.model.position.x + head.corner[0], this.model.position.z + head.corner[1]];
    this.corner.set(cx, this.cafe.floor, cz);
    const look = new CafeRoomsLook(head, { lamps, day, seen, way, art }, this.corner, extra);
    const group = new THREE.Group();
    const glassware = new THREE.Group();
    group.name = `${id} rooms`;
    glassware.name = `${id} glassware`;
    group.position.copy(this.model.position);
    glassware.position.copy(this.model.position);
    glassware.renderOrder = -1; // before the windows' panes, whichever side you look from
    const mesh = (g: THREE.BufferGeometry, use: Parameters<CafeRoomsLook['material']>[0], hit: string | null, shade: boolean) => {
      const m = new THREE.Mesh(g, look.material(use));
      m.name = `${id} ${use}`;
      m.castShadow = shade && fine;
      m.receiveShadow = fine;
      if (hit) m.userData.material = hit;
      else m.userData.ignoreRay = true;
      if (hit && use === 'things') m.userData.materialAt = (corner: number) => hitOf(head, g.attributes.more.array[corner * 4 + 2]); // a room's things are one mesh
      m.visible = false;
      return m;
    };
    const shells = head.shell.map((s, i) => shellGeometry(s, i));
    const rooms = got.rooms.map((r, i) => {
      const room: Room = { all: [mesh(shells[i], 'shell', 'plaster', false)], small: [], full: [], light: [], shade: null, glass: null, street: false };
      const { all, small } = room;
      const light = got.street?.[i];
      const things = (b: Bunch, of: 'full' | 'light', shade: boolean) => {
        const m = mesh(bunchGeometry(b), 'things', 'wood', shade);
        if (fine) inView(m, b.cells);
        room[of].push(m);
        return m;
      };
      if (r.big) all.push(things(r.big, 'full', !light?.big));
      if (light?.big) all.push((room.shade = things(light.big, 'light', true)));
      if (r.cut) all.push(mesh(bunchGeometry(r.cut), 'cut', null, false));
      if (r.net) all.push(mesh(bunchGeometry(r.net), 'glass', null, false)); // net curtains, seen from the street too
      if (r.small) small.push(things(r.small, 'full', false));
      if (light?.small) small.push(things(light.small, 'light', false));
      if (r.glass) small.push((room.glass = mesh(bunchGeometry(r.glass), 'glass', null, false)));
      for (const m of [...all, ...small]) (m.material === look.material('glass') ? glassware : group).add(m);
      return room;
    });
    // The walls and ceilings of every room keep the sun out of the others, drawn or not: once more, for the shadow alone.
    // With them the solid blocks one walks into, as thick as real walls: without those the sun came in along every edge.
    // The café's own shadow on the ground is theirs too.
    const unlit: THREE.Mesh[] = [];
    if (fine) {
      const bare = (g: THREE.BufferGeometry) => new THREE.BufferGeometry().setAttribute('position', g.attributes.position).setIndex(g.index);
      const thick = this.blocks.filter((p) => p.m === WALLS).map((p) => bare(prismGeometry(p).translate(-this.model.position.x, -this.model.position.y, -this.model.position.z)));
      const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      for (const part of [shells.map(bare), thick]) {
        const walls = new THREE.Mesh(mergeGeometries(part), unseen);
        walls.castShadow = true;
        walls.layers.set(CAST_LAYER);
        walls.userData.ignoreRay = true;
        walls.name = `${id} walls for the sun`;
        group.add(walls);
        unlit.push(walls);
      }
    }
    const leaves = got.leaves.map((l) => {
      const outer = this.outer.has(l.door);
      const leaf = (b: Bunch, shade: boolean) => {
        const m = mesh(bunchGeometry(b), outer ? 'outdoors' : 'things', null, shade);
        m.raycast = () => {}; // the leaf's own block is found (world/doors.ts)
        return m;
      };
      return { mesh: leaf(l.bunch, true), light: l.street && leaf(l.street, outer), outer, still: l.panel < 0, room: l.room, door: l.door, key: `${l.door}/${l.panel}`, ways: head.through.filter((o) => o[8] === l.door), glass: [] as THREE.Object3D[] };
    });
    group.updateMatrixWorld(true);
    glassware.updateMatrixWorld(true);
    await pause();
    // Its shaders on stand-ins, then its pictures and corners onto the graphics chip a piece at a time: no frame waits for them.
    const aside = new THREE.Group();
    const seenUse = new Set<THREE.Material>();
    for (const m of [...rooms.flatMap((r) => [...r.all, ...r.small]), ...leaves.map((l) => l.mesh), ...unlit]) {
      if (seenUse.has(m.material as THREE.Material)) continue;
      seenUse.add(m.material as THREE.Material);
      const proxy = new THREE.Mesh(m.geometry, m.material);
      proxy.receiveShadow = m.receiveShadow;
      aside.add(proxy);
    }
    await prepare(aside).catch(() => undefined);
    for (const t of [lamps, day, seen, way, art]) {
      if (!t) continue;
      renderer.initTexture(t);
      await pause();
    }
    const { house } = this.deps;
    await house?.ready;
    if (!this.installed) house ? this.moveIn(house) : this.open();
    const old = this.drawn;
    for (const l of leaves) {
      const panel = this.panels.get(l.key);
      panel?.traverse((o) => void (((o as THREE.Mesh).material as THREE.Material | undefined)?.transparent && l.glass.push(o)));
      (l.still ? group : panel)?.add(l.mesh, ...(l.light ? [l.light] : []));
    }
    this.drawn = { fine, look, group, glassware, rooms, leaves, head };
    const { clock, stove, tables, balls, talk } = this.spec.sounds;
    const spot = ([u, h, d]: Spot) => new THREE.Vector3(cx + u * head.u[0] + d * head.d[0], this.cafe.floor + h, cz + u * head.u[1] + d * head.d[1]);
    this.sounds.place({ clock: clock && spot(clock), stove: stove && spot(stove), tables: tables.map(spot), balls: balls && spot(balls), talk: () => (talk.includes(this.room) ? 1 : TALK_FAR) });
    prepareCafeSounds();
    this.deps.scene.add(group, glassware);
    this.last = -1;
    if (old) this.drop(old);
    if (!phone) this.deps.shots(group);
  }

  private drop(d: Drawn): void {
    panesBack(d);
    d.group.removeFromParent();
    d.glassware.removeFromParent();
    for (const o of [d.group, d.glassware]) o.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
    for (const m of d.leaves.flatMap((l) => (l.light ? [l.mesh, l.light] : [l.mesh]))) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    d.look.dispose();
  }

  /** The eye's place along the front, across it and over the floor. */
  private inPlan(eye: THREE.Vector3, head: Unpacked['head'], out: THREE.Vector3): THREE.Vector3 {
    const x = eye.x - this.corner.x, z = eye.z - this.corner.z;
    return out.set(x * head.u[0] + z * head.u[1], eye.y - this.cafe.floor, x * head.d[0] + z * head.d[1]);
  }

  /** The name of the room at (x, y, z), or ''. */
  private roomAt(x: number, y: number, z: number): string {
    if (y < this.cafe.floor - 0.3 || y > this.cafe.floor + 5.5) return '';
    for (const r of this.cafe.rooms) {
      let hit = false;
      const p = r.p[0];
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
      if (hit) return this.spec.rooms[r.n ?? ''] ?? '';
    }
    return '';
  }

  /**
   * Each frame: where the eye is, how much night it is, whether this preset has the full rooms; `fill`: the light its
   * people stand in, set after the church café's (world/keet.ts KeetLife.update), which sets a home's back.
   */
  update(dt: number, eye: THREE.Vector3, night: number, fine: boolean, fill: IndoorLight, now = performance.now() / 1000): void {
    const far = Math.hypot(eye.x - this.middle.x, eye.z - this.middle.z);
    if (this.playing && far < (this.spec.fetch ?? FETCH) && !this.job && this.failed < 5 && now > this.again && this.drawn?.fine !== fine) {
      this.job = this.bring(fine);
    }
    if (this.deps.phone && far > LEAVE && this.drawn && !this.job) {
      this.drop(this.drawn);
      this.drawn = null;
      if (this.deps.house) this.moveOut(this.deps.house);
    }
    const d = this.drawn;
    const near = !!d && far < NEAR;
    if (near !== this.near) {
      this.near = near;
      this.doorGroup.visible = this.windows.visible = near;
      for (const m of this.shut) m.visible = !near;
      if (d) d.group.visible = d.glassware.visible = near;
      if (d && !near) panesBack(d);
    }
    this.room = near ? this.roomAt(eye.x, eye.y, eye.z) : '';
    this.inside = near && (this.room !== '' || (this.cafe.contains(eye.x, eye.z) && eye.y > this.cafe.floor - 0.3 && eye.y < this.cafe.floor + 2.6));
    this.sounds.update(dt, this.inside, eye, () => this.deps.people(this.spec.people));
    if (!d || !near) {
      for (const m of this.shut) if (!(m.material as THREE.Material).userData.dull) (m.material as THREE.MeshStandardMaterial).emissive.copy(GLOW).multiplyScalar(GLOW_NIGHT * night * powerLeft.value);
      return;
    }
    if (this.inside) fill.setPlace(FILL, (FILL_DAY + (FILL_NIGHT - FILL_DAY) * night) * (0.12 + 0.88 * powerLeft.value));

    const { head } = d;
    const p = this.inPlan(eye, head, this.at);
    const here = this.room ? head.rooms.indexOf(this.room) : this.inside ? this.last : -1;
    this.last = here;
    const middles = head.seen.map((s) => [s[0], s[2]]);
    const seen = roomsSeen(head.through, middles, here, p.x, p.z, (id) => this.deps.doors.isOpen(id) || this.moving(id) || (this.inside && this.away(id, eye) < GAPS));
    this.seen = seen;
    let sending = false;
    d.rooms.forEach((r, i) => {
      const order = seen.indexOf(i);
      const [, , , u0, u1, d0, d1, top] = head.seen[i];
      const off = Math.hypot(Math.max(u0 - p.x, 0, p.x - u1), Math.max(d0 - p.z, 0, p.z - d1));
      r.street = this.standIns && !!r.shade && !this.inside && Math.hypot(off, Math.max(p.y - top, 0)) > STREET - (r.street ? SLACK : 0);
      r.all.forEach((m, k) => {
        m.visible = order >= 0;
        m.renderOrder = order * 2 + (k ? 0 : 1); // the nearest room first, what stands in it before its walls
      });
      for (const m of r.small) {
        m.visible = order >= 0 && off < SMALL;
        m.renderOrder = order * 2;
      }
      if (!d.fine) return;
      // The full things go to the graphics chip a mesh a frame, before they are looked at: no frame waits for them at a door.
      for (const m of r.full) {
        const on = (m.userData.on = m.visible && !r.street);
        m.visible = on || (!sending && !m.userData.sent);
        sending ||= !on && m.visible;
      }
      for (const m of r.light) {
        m.userData.on = m.visible && r.street;
        m.userData.ignoreRay = !r.street; // a shot finds what is drawn
        m.visible &&= r.street || m === r.shade;
      }
      if (r.shade) r.shade.castShadow = !r.street;
      if (r.glass) r.glass.visible &&= !r.street;
    });
    d.group.renderOrder = this.inside ? -1 : 2; // from outside after the walls that hide it, from inside before all else
    this.doorGroup.renderOrder = d.group.renderOrder;
    const { sun } = this.deps;
    const way = this.sunWay.copy(sun.position).sub(sun.target.position).normalize();
    const share = Math.min(1, sun.intensity / WINTER_SUN) * (1 - night) * Math.max(0, way.dot(SUN)) ** 3;
    const sunny = this.inside ? 1 : 1 - THREE.MathUtils.smoothstep(far, SUN_NEAR, SUN_FAR);
    const patches = seen.length > 0 && share * sunny > 0; // the sun is on a floor in sight
    const [su, sd] = [way.x * head.u[0] + way.z * head.u[1], way.x * head.d[0] + way.z * head.d[1]].map((v) => v * 1e3);
    for (const l of d.leaves) {
      const street = !!l.light && d.rooms[l.room].street;
      // Shut between rooms you don't look into, or in a wall turned away from you: nothing of it shows.
      const ajar = this.deps.doors.isOpen(l.door) || this.moving(l.door);
      const before = this.inside || l.ways.some((o) => o[1] < 0 && faces(o, middles[o[0]], p.x, p.z));
      const on = !l.ways.length || ajar || (l.outer && before) || l.ways.some((o) => seen.includes(o[0]) || seen.includes(o[1]));
      l.mesh.visible = on && !street;
      if (l.light) l.light.visible = on && street;
      // On the far side its shadow falls in there: only where the sun would come in by it and its floor is seen.
      if (l.light) l.light.castShadow = l.outer && (ajar || before || (patches && l.ways.some((o) => seen.includes(o[0]) && faces(o, middles[o[0]], p.x + su, p.z + sd))));
      // The panes of a door in there, or of one on the far side, aren't made out through a window (not `visible`: a broken pane's is its own).
      for (const g of l.glass) g.layers.mask = on && (!street || (l.outer && before)) ? 1 : 0;
      if (l.outer) for (const m of [l.mesh, l.light]) if (m) m.material = d.look.material(this.inside && !l.still ? 'things' : 'outdoors');
    }
    this.glow += ((this.inside ? 1 : 1 + ((this.spec.glow ?? 1) - 1) * night) - this.glow) * (1 - Math.exp(-dt * EYE));
    this.dusk.value += ((this.inside ? (this.spec.dusk ?? 0) * night * powerLeft.value : 0) - this.dusk.value) * (1 - Math.exp(-dt * EYE));
    d.look.day(night, share, sunny, this.glow);
    d.look.tick(now);
  }

  /** Metres from (x, z) to a door. */
  private away(id: string, eye: THREE.Vector3): number {
    const p = this.panels.get(`${id}/0`);
    return p ? Math.hypot(p.position.x - eye.x, p.position.z - eye.z) : Infinity;
  }

  /** Whether a door is still on its way (shutting): then one sees past it. */
  private moving(id: string): boolean {
    const p = this.panels.get(`${id}/0`);
    const spec = this.cafe.doors.find((q) => q.id === id)?.panels[0];
    if (!p || !spec) return false;
    const turn = p.rotation.y + Math.atan2(spec.b[1] - spec.a[1], spec.b[0] - spec.a[0]);
    return Math.abs(Math.sin(turn / 2)) > 0.01;
  }
}
