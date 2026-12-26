import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seatHeaders } from '../seat';
import { idle } from '../startWarm';
import { bunchGeometry, CafeRoomsLook, shellGeometry } from './cafeRoomsLook';
import type { Bunch } from './cafeRoomsPack';
import type { Outlook } from './behindWalls';
import { roomsSeen, wider, type Opening as Passage } from './cafeRoomsSight';
import { mirrorsIn } from './flatMirrors';
import { glass } from './glassLook';
import { hitBoxMaterial } from './hitBox';
import { HomeAir } from './homeAir';
import { tellTime } from './homeClock';
import { homeLook, homeSurfaces } from './homeLook';
import { paneMirrors, type PaneMirrors } from './homePanes';
import { powerLeft } from './power';
import { shadowLeaf, shadowWalls } from './shadowWalls';
import { openRooms, PICTURES, type HomeHead, type Picture } from './homeRoomsFile';
import type { Unrolled } from './homeRoomsWorker';
import type { IndoorLight } from './indoorLight';
import { roomEyes } from './roomEyes';
import { roomBoxes, type BakedRooms } from './roomBoxes';
import { Glimpses } from './roomGlimpse';
import { mirrorUniforms, RoomMirror, type HomeMirrors, type RoomMirrorDeps } from './roomMirror';
import { satinGlass } from './satinGlass';
import { dayNow, seasonOn } from './season';
import { SUN_GONE } from './sunIn';
import { sunlit, type Opening } from './sunlitCells';
import { drawInCells, drawInView, LEAST, mergeInCells, type Cells } from './viewCells';

/**
 * A home's rooms with their light worked out beforehand, for any home that opens with a code (Medium and up; never on a phone
 * or on Low, which keep the home's plain inside). They take the place of that plain inside where it is drawn; what is walked
 * into, the doors and the panes stay the home's own.
 *
 * What a home needs: its file (tools/home_rooms.py, home_light.py and home_pack.py, from the home's own private tool), named
 * in shared/insideData.mjs ROOM_FILES. The server then says `lit` in the home's pack and hands the file out to the same
 * players as the pack (GET /api/home/:id/rooms). world/insides.ts makes one of these for it.
 *
 * The file is private: fetched with the page's own session and kept in memory only. The moment the home is no longer open to
 * this player all of it goes: the bytes, the meshes, the pictures.
 *
 * Which rooms are drawn, their look and their light are the café Sparrenhof's (world/cafeRooms*.ts), with the homes' own
 * materials (world/homeLook.ts); the light on people and on furniture that can be moved comes from the air (world/homeAir.ts).
 */
export interface HomeRoomsSpec {
  id: string;
  /** What the home's pack said: true, or the ticket of a page without a session */
  lit: true | string;
  /** Its middle (x, z) in the world */
  at: [number, number];
  /** Whether it is open to this player now (world/homeLocks.ts) */
  open: () => boolean;
  /** Its plain inside is drawn (true) or gives way to these rooms */
  plain: (on: boolean) => void;
  /** The door system's leaf of a door (world/doors.ts), in which the drawn one hangs; null: not there */
  leaf: (door: string, panel: number) => THREE.Object3D | null;
  /** Whether that door lets one see through now: open, or on its way */
  ajar: (door: string) => boolean;
  /** The upright sheets of glass that stand in its rooms (a screen, a glass wall by the stairs): the rooms mirror in them */
  sheets?: THREE.Mesh[];
}

export interface HomeRoomsDeps {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  /** Compiles what hangs in a group of its own, beside the game (main.ts precompile) */
  prepare: (o: THREE.Object3D) => Promise<unknown>;
  /** Meshes for shots to be found in quickly (world/shotRaycast.ts) */
  shots: (o: THREE.Object3D) => void;
  /** What the flat mirrors in there need to show the room and you (world/roomMirror.ts), and `insert`: among the passes drawn before the scene */
  mirror?: Omit<RoomMirrorDeps, 'scene'> & { insert: (pass: RoomMirror) => void };
}

/** Metres from its middle: the rooms are drawn, and fetched */
const NEAR = 60;
const FETCH = 230;
/** Metres from a room: its small things are drawn, and what stands in it at all (its walls and its light go on to NEAR) */
const SMALL = 14;
const THINGS = 28;
/** Metres from the home: how far off the sun on its floors is still drawn, and where that starts to go */
const SUN_FAR = 30;
const SUN_NEAR = 20;
/** The clear midwinter sun the light was worked out for (world/winterSun.ts), and where it stood (tools/home_light.py SUN) */
const WINTER_SUN = 8.6;
const SUN = new THREE.Vector3(0.56, 0.27, 0.784).normalize();
/** How far the lamps are on by day in a file that doesn't say so for each room (`byDay`); at dusk they all come on */
const LAMPS_DAY = 0.16;
/** In the evening, how much brighter the lamps in there stand for an eye outside, where the picture takes in that much less light (main.ts `wanted`, 2.2 times) and the glass holds a third back: through a window the room is as light as from within; and how fast that comes and goes a second, as the picture's own exposure */
const FROM_OUTSIDE = 4;
const USED = 1.5;
/** Metres along the look at which the eye takes the light it gets used to */
const AHEAD = [1.2, 2.4, 3.6, 4.8];
/** The hemisphere light people stand in is this strong for a home (world/indoorLight.ts HEMI) */
const HOME_FILL = 1.8;
const AGAIN = 20;
/** Metres: satin glass further off than this isn't worth a picture of the street; and how far before it that is taken */
const SATIN = 9;
const STEP = 1.5;

/** One of its rooms, whether what stands in it is drawn now, and whether it throws a shadow: only for an eye that is in the home while the sun shines in */
export interface Sight {
  room: number;
  seen: boolean;
  shade: boolean;
}

interface Drawn {
  look: CafeRoomsLook;
  air: HomeAir;
  group: THREE.Group;
  /** Drawn last of all that is see-through in there */
  glassware: THREE.Group;
  /** Of each room its walls and what stands in it, its small things, and what of it the sun reaches, for the shadow alone */
  rooms: { all: THREE.Mesh[]; small: THREE.Mesh[]; shade: THREE.Mesh | null }[];
  /** The drawn leaves, and what puts the door system's own back as they were */
  leaves: THREE.Mesh[];
  /** What the windows mirror of the rooms */
  panes: PaneMirrors;
  undo: (() => void)[];
  head: HomeHead;
  /** How much of each room shows through what it is seen through */
  glimpses: Glimpses;
  /** Its openings a little wider all round, first with the satin glass as clear as the rest, then with it as matt as it is. And its four corners in the world (x, z) */
  lookout: [Passage[], Passage[]];
  corners: number[];
  /** Each room as boxes, and the rooms in view for an eye outside */
  boxes: number[][][];
  into: BakedRooms;
}

function pictureOf(map: ImageBitmap): THREE.Texture {
  const t = new THREE.Texture(map);
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.onUpdate = () => {
    map.close();
    t.onUpdate = null;
  };
  return t;
}

/** The file unrolled: in a worker, or on the page where there is none. */
async function unroll(bytes: Uint8Array<ArrayBuffer>, home: string, christmas: boolean, signal: AbortSignal): Promise<Unrolled> {
  try {
    const worker = new Worker(new URL('./homeRoomsWorker.ts', import.meta.url), { type: 'module' });
    try {
      return await new Promise<Unrolled>((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<{ out?: Unrolled; failed?: string }>) => (e.data.out ? resolve(e.data.out) : reject(new Error(e.data.failed)));
        worker.onerror = () => reject(new Error('worker'));
        signal.addEventListener('abort', () => reject(new Error('shut')), { once: true });
        worker.postMessage({ bytes, home, christmas });
      });
    } finally {
      worker.terminate();
    }
  } catch (e) {
    if (signal.aborted) throw e;
    const { got, pictures, volume } = await openRooms(bytes, home, christmas);
    const maps = await Promise.all(PICTURES.map((k) => createImageBitmap(pictures[k], { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
    return { got, volume, pictures: Object.fromEntries(PICTURES.map((k, i) => [k, maps[i]])) as Record<Picture, ImageBitmap> };
  }
}

/** A room's faces as the sun's shadow map gets them (world/shadowWalls.ts). */
function thickened(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const { at, index } = shadowWalls(g.attributes.position.array, g.attributes.normal.array, g.index!.array);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)).setIndex(new THREE.BufferAttribute(index, 1));
}

/** How thick a door's leaf is (m) */
const LEAF = 0.04;
/** A leaf without glass as that map gets it, in place of all its mouldings. */
function boarded(leaf: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!leaf.boundingBox) leaf.computeBoundingBox();
  const { min, max } = leaf.boundingBox!;
  const { at, index } = shadowLeaf(min.x, max.x, min.y, max.y, LEAF);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)).setIndex(new THREE.BufferAttribute(index, 1));
}

const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
/** A mesh for the sun's shadow map alone: nothing of it goes into a picture. */
function forShadow(g: THREE.BufferGeometry, name: string): THREE.Mesh {
  const m = new THREE.Mesh(g, unseen);
  m.name = name;
  m.castShadow = true;
  m.userData.ignoreRay = true;
  m.onBeforeRender = () => void g.setDrawRange(0, -1);
  m.onBeforeShadow = () => void g.setDrawRange(0, Infinity);
  return m;
}

function within(ring: number[], u: number, d: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if (ring[i + 1] > d !== ring[j + 1] > d && u < ((ring[j] - ring[i]) * (d - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i]) hit = !hit;
  }
  return hit;
}

/** One picture for the mirrors of every home: made with the first home that has any. */
let oneMirror: RoomMirror | null = null;
function glassFor(scene: THREE.Scene, deps: NonNullable<HomeRoomsDeps['mirror']>): RoomMirror {
  if (!oneMirror) deps.insert((oneMirror = new RoomMirror({ ...deps, scene })));
  return oneMirror;
}

export class HomeRooms {
  /** The room the eye is in, by the name its tool gave it; '' outside them */
  room = '';
  /** Whether what stands in each of its rooms is drawn now: the furniture that can be moved goes by it too (world/furnishing.ts) */
  private sights: Sight[] = [];
  /** The light that comes at the head there (irradiance, its strongest colour) */
  private bright = 0;
  /** Its flat mirrors (world/roomMirror.ts) */
  private mirrors: HomeMirrors | null = null;
  private bytes: Uint8Array<ArrayBuffer> | null = null;
  private drawn: Drawn | null = null;
  private job: Promise<void> | null = null;
  private stop: AbortController | null = null;
  private failed = 0;
  private again = 0;
  private near = false;
  /** Metres from the eye to the home's middle */
  far = Infinity;
  /** 1 for an eye outside, 0 for one in there, and on its way between them after a doorstep */
  private out = 1;
  private then = 0;
  private readonly corner = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private readonly before = new THREE.Vector3();

  constructor(readonly spec: HomeRoomsSpec, private readonly deps: HomeRoomsDeps) {}

  /** Whether they are drawn in place of the home's plain inside. */
  get on(): boolean {
    return !!this.drawn;
  }

  /** The light in its air, for furniture that can be moved (`air.lit(material)`); null while the rooms are not drawn. */
  get air(): HomeAir | null {
    return this.drawn?.air ?? null;
  }

  /** What shows of them through the windows, for an eye outside (world/roomBoxes.ts); null from within, from afar, or while they are not drawn. */
  get baked(): BakedRooms | null {
    return this.near && !this.room ? this.drawn?.into ?? null : null;
  }

  /** The room (x, y, z) in the world lies in, for whoever draws something there; null: in none of them, or they are not drawn. */
  sightAt(x: number, y: number, z: number): Sight | null {
    const head = this.drawn?.head;
    return head ? this.sights[this.roomAt(this.along(x, y, z, head), head)] ?? null : null;
  }

  /** Whether (x, y, z) in the world lies in one of its rooms, while they are drawn. */
  holds(x: number, y: number, z: number): boolean {
    const head = this.drawn?.head;
    return !!head && this.roomAt(this.along(x, y, z, head), head) >= 0;
  }

  /**
   * What an eye at (x, y, z) in one of its rooms sees of out of doors, past the windows and the doors that stand open: the
   * rest of it needn't be drawn (world/hidden.ts). Null: it is in none of them, or they are not drawn. Satin glass lets
   * nothing through once it has the look it has from inside, a third of a second after the doorstep.
   */
  outlook(x: number, y: number, z: number): Outlook | null {
    const d = this.near ? this.drawn : null;
    if (!d) return null;
    const { head } = d;
    const matt = glass.indoors.value < 0.01;
    const lookout = d.lookout[matt ? 1 : 0];
    const p = this.along(x, y, z, head);
    const { x: u, y: h, z: v } = p;
    const here = this.roomAt(p, head, true);
    if (here < 0) return null;
    const { u: U, d: D } = head;
    const mirrored = U[0] * D[1] - U[1] * D[0] < 0; // the rooms' own angles go the other way round
    const ways: number[][] = [];
    let all = false;
    roomsSeen(lookout, head.seen.map((s) => [s[0], s[2]]), here, u, v, this.spec.ajar, h, (start, wide, low) => {
      all ||= wide > 6.2;
      const way = (a: number) => [Math.cos(a) * U[0] + Math.sin(a) * D[0], Math.cos(a) * U[1] + Math.sin(a) * D[1]];
      ways.push(mirrored ? [...way(start + wide), ...way(start), low] : [...way(start), ...way(start + wide), low]);
    });
    if (all) return null; // right before a window
    return { ways, corners: d.corners, doors: lookout.reduce((n, o, i) => (o[8] && this.spec.ajar(o[8]) ? (n * 31 + i + 1) | 0 : n), matt ? 1 : 0) };
  }

  /**
   * The eye in its rooms: a place out of doors, a step before the satin glass nearest it, of the rooms that are drawn now; null
   * where there is none. The street is drawn from there for what shows through (world/satinGlass.ts).
   */
  beforeSatin(eye: THREE.Vector3): THREE.Vector3 | null {
    const head = this.room ? this.drawn?.head : null;
    if (!head) return null;
    const { x: eu, y: ey, z: ed } = this.along(eye.x, eye.y, eye.z, head);
    let nearest = SATIN;
    let got: THREE.Vector3 | null = null;
    for (const [a, b, u0, d0, u1, d1, y0, y1, , , satin] of head.through) {
      const room = a >= 0 ? a : b;
      if (!satin || !this.sights[room]?.seen) continue;
      const u = (u0 + u1) / 2, d = (d0 + d1) / 2, y = Math.min((y0 + y1) / 2, y0 + 1.5);
      const far = Math.hypot(u - eu, d - ed, y - ey);
      if (far > nearest) continue;
      nearest = far;
      // Out of doors: away from the middle of its room.
      const wide = Math.hypot(u1 - u0, d1 - d0) || 1;
      const [nu, nd] = [(d1 - d0) / wide, -(u1 - u0) / wide];
      const step = (u - head.seen[room][0]) * nu + (d - head.seen[room][2]) * nd < 0 ? -STEP : STEP;
      got = this.before.set(u + nu * step, y, d + nd * step);
    }
    if (!got) return null;
    const { x: u, y, z: d } = got;
    return got.set(this.corner.x + u * head.u[0] + d * head.d[0], this.corner.y + y, this.corner.z + u * head.u[1] + d * head.d[1]);
  }

  /** A place in the world along the rooms' own axes: u, height, d. */
  private along(x: number, y: number, z: number, head: HomeHead): THREE.Vector3 {
    const a = x - this.corner.x, b = z - this.corner.z;
    return this.at.set(a * head.u[0] + b * head.u[1], y - this.corner.y, a * head.d[0] + b * head.d[1]);
  }

  /** From those axes to the world. */
  private axes(head: HomeHead): THREE.Matrix4 {
    const { u, d } = head;
    return new THREE.Matrix4().set(u[0], 0, d[0], this.corner.x, 0, 1, 0, this.corner.y, u[1], 0, d[1], this.corner.z, 0, 0, 0, 1);
  }

  /** How far the eye opens in there, beside the game's own `exposure` (main.ts); 1 outside them. */
  eyes(exposure: number): number {
    return this.room ? roomEyes(this.bright, exposure) : 1;
  }

  private async fetched(signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
    const { id, lit } = this.spec;
    const res = await fetch(`/api/home/${id}/rooms`, { credentials: 'same-origin', cache: 'no-store', signal, headers: { ...seatHeaders, ...(typeof lit === 'string' ? { 'X-Briel-Rooms': lit } : {}) } });
    if (!res.ok) throw new Error(`${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  private async load(signal: AbortSignal): Promise<void> {
    const { renderer, prepare } = this.deps;
    const { id } = this.spec;
    const still = () => {
      if (signal.aborted || !this.spec.open()) throw new Error('shut');
    };
    const bytes = this.bytes ?? (await this.fetched(signal));
    still();
    this.bytes = bytes;
    const [surfaces, { got, pictures, volume }] = await Promise.all([homeSurfaces(renderer), unroll(bytes, id, seasonOn(dayNow()).christmas, signal)]);
    still();
    const { head } = got;
    const home = new THREE.Vector3(head.origin[0], head.ground, head.origin[1]);
    this.corner.set(home.x + head.corner[0], home.y, home.z + head.corner[1]);
    const [lamps, day, way, seen] = (['lamps', 'day', 'way', 'seen'] as const).map((k) => pictureOf(pictures[k]));
    const mirrors: HomeMirrors = { list: [], uniforms: mirrorUniforms(), axes: this.axes(head), seen: (room) => !!this.room && !!this.sights[room]?.seen, frame: (room, camera) => glimpses.frame(room, camera), seesOut: (room, camera) => glimpses.mirror(room, camera) };
    const look = new CafeRoomsLook(head, { lamps, day, seen, way, art: null }, this.corner, homeLook(id, surfaces, head.palette.map((p) => head.kinds[p[1]]), renderer, mirrors.uniforms));
    const air = new HomeAir(head, volume, this.corner, look.strengths, id);
    const group = new THREE.Group();
    const glassware = new THREE.Group();
    group.name = `${id} rooms`;
    glassware.name = `${id} glassware`;
    group.position.copy(home);
    glassware.position.copy(home);
    glassware.renderOrder = -1; // before the windows' panes, whichever side you look from
    group.userData.indoors = glassware.userData.indoors = true; // in the picture of a mirror that sees no window too (main.ts)
    const mesh = (g: THREE.BufferGeometry, use: Parameters<CafeRoomsLook['material']>[0], hit: string | null) => {
      const m = new THREE.Mesh(g, look.material(use));
      m.receiveShadow = true;
      if (hit) m.userData.material = hit;
      else m.userData.ignoreRay = true;
      m.visible = false;
      return m;
    };
    // What stands in a room, in cells: only those in the picture are drawn (world/viewCells.ts), and of those only what shows
    // through the windows and doors the room is seen through (world/roomGlimpse.ts).
    const glimpses = new Glimpses(head.through, head.seen, this.corner, head.u, head.d, this.spec.ajar);
    const things = (b: Bunch, room: number) => {
      const g = bunchGeometry(b);
      const { geometry, cells } = mergeInCells([[g]]);
      geometry.boundingBox = g.boundingBox;
      geometry.boundingSphere = g.boundingSphere;
      const m = mesh(geometry, 'things', 'wood');
      if (b.index.length < LEAST * 3) return { m, cells };
      drawInCells(m, cells);
      m.onBeforeRender = (r, _scene, camera) => drawInView(m, cells, glimpses.through(room, camera, r.info.render.frame));
      return { m, cells };
    };
    // Of what stands there, the sun's shadow map gets only what the sun can reach through a window (world/sunlitCells.ts).
    const { u: U, d: D, corner: C } = head;
    const flat = (u: number, d: number): [number, number] => [C[0] + u * U[0] + d * D[0], C[1] + u * U[1] + d * D[1]];
    const openings = head.through.filter((t) => t[0] < 0 || t[1] < 0).map((t): Opening => [...flat(t[2], t[3]), ...flat(t[4], t[5]), t[6], t[7]]);
    const shaded = ({ geometry: g }: THREE.Mesh, cells: Cells) => {
      const index = sunlit(g.index!.array as Uint16Array | Uint32Array, cells, SUN, openings);
      if (!index) return null;
      const part = new THREE.BufferGeometry().setAttribute('position', g.attributes.position).setIndex(new THREE.BufferAttribute(index, 1));
      part.boundingBox = g.boundingBox;
      part.boundingSphere = g.boundingSphere;
      return forShadow(part, `${id} things for the sun`);
    };
    const shells = head.shell.map((s, i) => shellGeometry(s, i));
    const rooms: Drawn['rooms'] = [];
    const silver = head.kinds.indexOf('mirror');
    for (const [i, r] of got.rooms.entries()) {
      for (const b of [r.big, r.small]) if (b) mirrors.list.push(...mirrorsIn(b, i, (k) => head.palette[k]?.[1] === silver, home));
      const all = [mesh(shells[i], 'shell', 'plaster')];
      const small: THREE.Mesh[] = [];
      const big = r.big && things(r.big, i);
      const shade = big && shaded(big.m, big.cells);
      if (big) all.push(big.m);
      if (r.cut) all.push(mesh(bunchGeometry(r.cut), 'cut', null));
      if (r.small) small.push(things(r.small, i).m);
      if (r.glass) small.push(mesh(bunchGeometry(r.glass), 'glass', null));
      for (const m of [...all, ...small]) (m.material === look.material('glass') ? glassware : group).add(m);
      if (shade) group.add(shade);
      rooms.push({ all, small, shade });
      await idle(); // a room's cells a frame
    }
    // The walls, floors and ceilings of every room keep the sun out of the others, drawn or not: once more, for the shadow alone.
    const walls = forShadow(mergeGeometries(shells.map(thickened)), `${id} walls for the sun`);
    group.add(walls);
    const leaves = got.leaves.map((l) => {
      const m = mesh(bunchGeometry(l.bunch), 'things', null);
      m.raycast = () => {}; // the leaf's own block is found (world/doors.ts)
      // Drawn while a room beside it is seen (an outer door has one, and its own leaf stands whole under this inner half).
      const beside = head.through.filter((t) => t[8] === l.door).flatMap((t) => [t[0], t[1]]).filter((room) => room >= 0);
      m.userData.beside = beside.length ? beside : null;
      if (!head.through.some((t) => t[8] === l.door && (t[9] || t[0] < 0 || t[1] < 0))) {
        const board = forShadow(boarded(m.geometry), `${id} leaf for the sun`);
        board.raycast = () => {};
        m.add(board);
      }
      return { mesh: m, door: l.door, panel: l.panel };
    });
    const roomOf = (p: THREE.Vector3) => this.roomAt(this.along(p.x, p.y, p.z, head), head);
    const panes = paneMirrors(head, look.mirror, this.spec.leaf, this.spec.sheets, roomOf, satinGlass());
    if (panes.windows.length) glassware.add(...panes.windows);
    group.updateMatrixWorld(true);
    glassware.updateMatrixWorld(true);
    const drop = () => {
      for (const o of [group, glassware]) o.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
      for (const l of leaves) l.mesh.traverse((m) => (m as THREE.Mesh).geometry.dispose());
      panes.dispose();
      look.dispose();
      air.dispose();
    };
    try {
      await idle();
      still();
      // Its shaders on stand-ins, then its pictures onto the graphics chip a piece at a time: no frame waits for them.
      const aside = new THREE.Group();
      const seenUse = new Set<THREE.Material>();
      for (const m of [...rooms.flatMap((r) => [...r.all, ...r.small]), ...leaves.map((l) => l.mesh), walls, ...(panes.windows.length ? panes.windows : panes.doors.slice(0, 1).map((p) => p.mesh))]) {
        if (seenUse.has(m.material as THREE.Material)) continue;
        seenUse.add(m.material as THREE.Material);
        const proxy = new THREE.Mesh(m.geometry, m.material);
        proxy.receiveShadow = true;
        aside.add(proxy);
      }
      await prepare(aside).catch(() => undefined);
      for (const t of [surfaces.oak, surfaces.relief, lamps, day, way, seen]) {
        renderer.initTexture(t);
        await idle();
      }
      still();
    } catch (e) {
      drop();
      throw e;
    }
    const undo: (() => void)[] = [];
    for (const l of leaves) {
      const panel = this.spec.leaf(l.door, l.panel);
      if (!panel) continue;
      // The door's own leaf goes on being found by shots and hands, unseen; its glass stays. An outer door's stays whole: only
      // its inner half, a hair thicker, is drawn over it.
      if (!panel.userData.outer) panel.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || (m.material as THREE.Material).transparent) return;
        const was = m.material;
        m.material = hitBoxMaterial;
        undo.push(() => (m.material = was));
      });
      panel.add(l.mesh);
    }
    for (const p of [...panes.doors, ...panes.sheets]) p.leaf.add(p.mesh);
    const boxes = head.areas.map((floors, i) => roomBoxes(floors, head.floors[i], head.seen[i][7]));
    const plan = head.areas.flat(), us = plan.flatMap((r) => r.filter((_, i) => !(i & 1))), ds = plan.flatMap((r) => r.filter((_, i) => i & 1));
    const [u0, u1, d0, d1] = [Math.min(...us), Math.max(...us), Math.min(...ds), Math.max(...ds)];
    const corners = [[u0, d0], [u1, d0], [u1, d1], [u0, d1]].flatMap(([u, d]) => [this.corner.x + u * head.u[0] + d * head.d[0], this.corner.z + u * head.u[1] + d * head.d[1]]);
    this.drawn = { look, air, group, glassware, rooms, leaves: leaves.map((l) => l.mesh), panes, undo, head, glimpses, lookout: [wider(head.through), wider(head.through, true)], corners, boxes, into: { to: this.axes(head).invert(), boxes: [] } };
    this.sights = rooms.map((_, room) => ({ room, seen: false, shade: false }));
    if (this.deps.mirror && mirrors.list.length) {
      this.mirrors = mirrors;
      glassFor(this.deps.scene, this.deps.mirror).add(mirrors);
    }
    this.near = false;
    group.visible = glassware.visible = false;
    this.deps.scene.add(group, glassware);
    this.deps.shots(group);
  }

  /** The rooms go and the home's plain inside is back. */
  private drop(): void {
    const d = this.drawn;
    if (!d) return;
    this.drawn = null;
    this.room = '';
    this.spec.plain(true);
    if (this.mirrors) oneMirror?.remove(this.mirrors);
    this.mirrors = null;
    for (const l of d.leaves) {
      l.removeFromParent();
      l.traverse((m) => (m as THREE.Mesh).geometry.dispose());
    }
    for (const f of d.undo) f();
    for (const o of [d.group, d.glassware]) {
      o.removeFromParent();
      o.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
    }
    d.panes.dispose();
    d.look.dispose();
    d.air.dispose();
  }

  /** All of it goes, the file too: the home is not (or no longer) open to this player. */
  shut(): void {
    this.stop?.abort();
    this.stop = null;
    this.drop();
    this.bytes = null;
    this.failed = 0;
  }

  /** Which of its rooms (u, height, d) lies in, or -1. `own`: between its own walls, not beside them. */
  private roomAt(p: THREE.Vector3, head: HomeHead, own = false): number {
    const find = (u: number, d: number) => head.rooms.findIndex((_, i) => p.y > head.floors[i] - 0.3 && p.y < head.seen[i][7] + 0.05 && head.areas[i].some((r) => within(r, u, d)));
    const here = find(p.x, p.z);
    if (here >= 0 || own) return here;
    // In a doorway's or a window's thickness: the room next to it.
    for (const [a, b] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) {
      const i = find(p.x + a, p.z + b);
      if (i >= 0) return i;
    }
    return -1;
  }

  /** Each frame: where the eye is, how much night it is, whether this preset draws them; `fill`: the light people stand in; `look`: which way the eye looks. */
  update(eye: THREE.Vector3, night: number, fine: boolean, fill: IndoorLight, look?: THREE.Vector3, now = performance.now() / 1000): void {
    if (!this.spec.open()) {
      if (this.bytes || this.drawn || this.job) this.shut();
      return;
    }
    const far = (this.far = Math.hypot(eye.x - this.spec.at[0], eye.z - this.spec.at[1]));
    if (!fine) {
      if (this.stop) this.stop.abort();
      this.drop();
      return;
    }
    if (!this.drawn && !this.job && far < FETCH && this.failed < 3 && now > this.again) {
      const stop = (this.stop = new AbortController());
      this.job = this.load(stop.signal).catch((e) => {
        if (stop.signal.aborted) return;
        this.failed++; // the plain inside stays
        this.again = performance.now() / 1000 + AGAIN;
        console.warn(`${this.spec.id} rooms`, e);
      }).finally(() => {
        this.job = null;
        if (this.stop === stop) this.stop = null;
      });
    }
    const d = this.drawn;
    if (!d) return;
    const near = far < NEAR;
    if (near !== this.near) {
      this.near = near;
      this.spec.plain(!near);
      d.group.visible = d.glassware.visible = near;
    }
    if (!near) {
      this.room = '';
      for (const s of this.sights) s.seen = false;
      d.panes.inside(false);
      return;
    }
    const { head } = d;
    const p = this.along(eye.x, eye.y, eye.z, head);
    const here = this.roomAt(p, head);
    this.room = here >= 0 ? head.rooms[here] : '';
    const inside = here >= 0;
    d.glimpses.stand(eye, p.x, p.z, here);
    const seen = roomsSeen(head.through, head.seen.map((s) => [s[0], s[2]]), here, p.x, p.z, this.spec.ajar, p.y);
    d.into.boxes = inside ? [] : seen.flatMap((i) => d.boxes[i]);
    const { sun } = this.deps;
    const way = this.way.copy(sun.position).sub(sun.target.position).normalize();
    const share = Math.min(1, sun.intensity / WINTER_SUN) * (1 - night) * Math.max(0, way.dot(SUN)) ** 3;
    const shade = inside && share > SUN_GONE; // from outside nobody sees the shadow of a chair on the floor
    d.rooms.forEach((r, i) => {
      const order = seen.indexOf(i);
      const [, , , u0, u1, d0, d1] = head.seen[i];
      const off = Math.hypot(Math.max(u0 - p.x, 0, p.x - u1), Math.max(d0 - p.z, 0, p.z - d1));
      const stands = (this.sights[i].seen = order >= 0 && off < THINGS);
      this.sights[i].shade = shade;
      if (r.shade) r.shade.visible = shade && stands;
      r.all.forEach((m, k) => {
        m.visible = k ? stands : order >= 0;
        m.renderOrder = order * 2 + (k ? 0 : 1); // the nearest room first, what stands in it before its walls
      });
      for (const m of r.small) {
        m.visible = order >= 0 && off < SMALL;
        m.renderOrder = order * 2;
      }
    });
    d.group.renderOrder = inside ? -1 : 2; // from outside after the walls that hide it, from inside before all else
    for (const l of d.leaves) {
      const beside = l.userData.beside as number[] | null;
      l.visible = !beside || beside.some((i) => seen.includes(i));
      l.castShadow = shade && !l.children.length;
      for (const board of l.children) board.visible = shade;
    }
    d.panes.inside(inside);
    const evening = THREE.MathUtils.smoothstep(night, 0.05, 0.5);
    const lit = head.byDay ? evening : LAMPS_DAY + (1 - LAMPS_DAY) * evening;
    this.out += ((inside ? 0 : 1) - this.out) * (1 - Math.exp(-USED * Math.min(1, Math.max(0, now - this.then))));
    this.then = now;
    d.look.day(night, share, inside ? 1 : 1 - THREE.MathUtils.smoothstep(far, SUN_NEAR, SUN_FAR), lit, head.open, 1 + (FROM_OUTSIDE - 1) * evening * this.out);
    d.look.tick(now);
    tellTime();
    d.panes.evening(evening * powerLeft.value);
    if (inside) {
      const at = (x: number, y: number, z: number) => {
        const c = d.air.lightAt(x, y, z, this.tint);
        return Math.max(c.r, c.g, c.b, 1e-4);
      };
      // The eye gets used to what it looks at, not to the spot it stands on: from beside a window into a dim hall it opens.
      let [sum, n] = [Math.log(at(eye.x, eye.y - 0.4, eye.z)), 1];
      if (look)
        for (const far of AHEAD) {
          const [x, y, z] = [eye.x + look.x * far, eye.y + look.y * far, eye.z + look.z * far];
          if (!this.holds(x, y, z)) break; // a wall, or out of a window
          sum += Math.log(at(x, y, z));
          n++;
        }
      this.bright = Math.exp(sum / n);
      const bright = at(eye.x, eye.y - 0.4, eye.z);
      fill.setPlace(this.tint.multiplyScalar(1 / bright), Math.min(1.6, bright / HOME_FILL));
    }
  }
}
