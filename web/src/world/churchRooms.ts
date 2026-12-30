import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './collision';
import type { Doors } from './doors';
import { hitBoxMaterial } from './hitBox';
import type { DoorSpec, Prism } from './houseData';
import { prismGeometry, surfaceMaterial } from './houseMeshes';
import { fetchRooms, picture } from './cafeRooms';
import type { ChurchLife, MovingPart } from './churchLife';
import type { ChurchHead, ChurchLook } from './churchLook';
import { ChurchSight, empty, roomOf } from './churchSight';
import type { IndoorLight } from './indoorLight';
import { addDoorways } from './keet';
import { powerLeft } from './power';
import { dayNow, seasonOn } from './season';
import { SUN_GONE } from './sunIn';
import { idle } from '../startWarm';
import { CAST_LAYER } from './tiles';
import { drawInCells, drawInView, drawRest, mergeInCells } from './viewCells';
import CHURCH_GROUND from '../data/church_ground.json';
import type { Church } from '../../shared/church.mjs';

/**
 * The inside of the village church (Yoshi, 24 Dec 2026: "And make the church interior move the heli staircase"): the nave,
 * the transept with its crib at Christmas, the choir, two sacristies, the organ loft, and in the tower the stairs up past
 * the clock's works and the bells to the roof walk and the helicopters' deck. Public, as the two cafés: no code.
 *
 * It works as the Sparrenhof does (world/cafeRooms.ts): the rooms are a file of their own with their light worked out
 * beforehand (tools/church_rooms.py, church_inside.py, church_pack.py), fetched when you come near while playing and
 * unrolled in a worker; until they are in, the church is a solid block with its doors shut. What it looks like, the
 * coloured windows above all, is in world/churchLook.ts; what moves and what you can do there in world/churchLife.ts.
 *
 * The way up to the roof is a part of the game, so when the rooms can't be fetched the church opens all the same, with plain
 * blocks for its floors, stairs and walls. On a phone the rooms come only when you stand before the door: everyone starts
 * on the church square.
 *
 * Its windows in their colours are seen from out of doors at any distance once the rooms have been in: before that the church's
 * own plain panes stand there (until 30 Dec 2026 beyond NEAR as well: from the air the glass changed as one flew in).
 *
 * Only the rooms that show are drawn (world/churchSight.ts), each in cells (world/viewCells.ts). Its windows are coloured: one
 * doesn't look through them. While nothing of the outdoors shows, the sun's shadow maps stay as they are (`still`).
 */

/** Metres from its middle: the rooms are drawn, fetched, and on a phone let go again; from the front door: fetched on a phone */
const NEAR = 75;
const FETCH = 230;
const LEAVE = 160;
const DOORSTEP = 24;
/** Metres from a room: its small things are drawn, for who is in the church and from out of doors */
const SMALL = 15;
const SMALL_OUT = 7;
/** Metres: this close to a shut door the room behind it is drawn too, for the gaps round its leaf */
const GAPS = 5;
/** The tower's storeys, one deep well: metres over the ground between the foot, the clock, the stairs over it and the bells */
const STOREYS = [3.3, 8.4, 12.4];
const CLOCK = 1, BELLS = 3;
/** Metres from the front door the sun comes in by it; and how far apart the sun's maps, else at rest, are drawn as one walks in there */
const BEAM = 14;
const AFRESH = 8;
/** Seconds before rooms that could not be fetched are asked for again, and how often */
const AGAIN = 15;
const TRIES = 3;
/** The clear midwinter sun (world/winterSun.ts), and its colour at noon */
const WINTER_SUN = 8.6;
const NOON = new THREE.Color('#ffe3bf');
/** Its windows at night from further off than its rooms are drawn: the lamps behind them */
const GLOW = new THREE.Color('#ffa552');
const GLOW_NIGHT = 0.55;
/** People in it (and your hands) stand in this light (world/indoorLight.ts), as strong as a home's times the number */
const FILL = new THREE.Color('#f2dfc4');
const FILL_DAY = 0.62;
const FILL_NIGHT = 0.42;
/** The names of what stands and lies inside (shared/church.json) */
const INSIDE = /^church-(?!roof|cover|rail|pad|entry|wall)/;
/** What moves in the tower and the porch comes with the doors' leaves in the file, under names of its own */
const MOVES = '@';

export interface ChurchDeps {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  world: World;
  doors: Doors;
  sun: THREE.DirectionalLight;
  /** The height of the flat ground the relief is measured from */
  base: number;
  phone: boolean;
  /** Compiles what hangs in a group of its own, beside the game (main.ts precompile) */
  prepare: (o: THREE.Object3D) => Promise<unknown>;
  /** Resolves once the graphics chip has done what it was given (startWarm.ts) */
  chipDone: () => Promise<unknown>;
  /** Nothing is fetched before this: the game playing */
  after: Promise<unknown>;
  /** Meshes for shots to be found in quickly (world/shotRaycast.ts) */
  shots: (o: THREE.Object3D) => void;
  /** It can be walked into from now on */
  opened: (church: ChurchRooms) => void;
  /** What moves in it, and what one can do there */
  life: ChurchLife;
}

/** One version of the rooms, as drawn: the full one, or Low's. */
interface Drawn {
  fine: boolean;
  head: ChurchHead;
  look: ChurchLook;
  group: THREE.Group;
  /** Drawn after all that is solid in there: glassware, the beams of light */
  clear: THREE.Group;
  /** Its windows from out of doors, drawn at any distance; the tower's among them only where its rooms aren't drawn */
  windows: THREE.Group;
  tower: THREE.Mesh;
  rooms: { all: THREE.Mesh[]; small: THREE.Mesh[] }[];
  /** The doors' leaves, with the rooms on either side */
  leaves: { mesh: THREE.Mesh; outer: boolean; rooms: number[] }[];
  beams: THREE.Mesh[];
  parts: MovingPart[];
  /** The small candles' flames hang in it */
  flames: THREE.Group;
  /** Keeps the sun out of the rooms, in the sun's maps only */
  walls: THREE.Mesh;
  sight: ChurchSight;
  /** The plan (along the church, up, across) in the world */
  plan: THREE.Matrix4;
}

/** A mesh's triangles by storey, each with its own corners; null for one without any. */
function storeys(g: THREE.BufferGeometry, heights: readonly number[]): (THREE.BufferGeometry | null)[] {
  const index = g.index!.array, at = g.attributes.position.array;
  const lists: number[][] = [...heights, 0].map(() => []);
  for (let i = 0; i < index.length; i += 3) {
    const y = (at[index[i] * 3 + 1] + at[index[i + 1] * 3 + 1] + at[index[i + 2] * 3 + 1]) / 3;
    lists[heights.filter((h) => h < y).length].push(index[i], index[i + 1], index[i + 2]);
  }
  return lists.map((list) => {
    if (!list.length) return null;
    const to = new Int32Array(at.length / 3).fill(-1), from: number[] = [];
    const own = Uint32Array.from(list, (v) => (to[v] < 0 ? (to[v] = from.push(v) - 1) : to[v]));
    const out = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(own, 1));
    for (const [name, a] of Object.entries(g.attributes)) {
      const all = a.array as THREE.TypedArray, size = a.itemSize;
      const some = new (all.constructor as new (n: number) => THREE.TypedArray)(from.length * size);
      from.forEach((v, k) => { for (let c = 0; c < size; c++) some[k * size + c] = all[v * size + c]; });
      out.setAttribute(name, new THREE.BufferAttribute(some, size, a.normalized));
    }
    return out;
  });
}

export class ChurchRooms {
  /** Whether the eye is in it, and in which of its rooms ('' outside) */
  inside = false;
  room = '';
  private readonly middle: THREE.Vector3;
  private readonly front: THREE.Vector3;
  private readonly corner: THREE.Vector3;
  /** Seen from afar: the shut doors; and the plain windows, until the coloured ones are in */
  private readonly shut: THREE.Mesh[] = [];
  private readonly panes: THREE.Mesh[] = [];
  /** Its walls and roofs, drawn from outside only */
  private readonly shell: THREE.Mesh[] = [];
  private readonly panels = new Map<string, THREE.Object3D>();
  private readonly doorGroup = new THREE.Group();
  /** Solid until the rooms are in: these blocks (the world's numbers) */
  private readonly lumps: number[];
  private installed = false;
  private drawn: Drawn | null = null;
  private job: Promise<void> | null = null;
  private failed = 0;
  private again = 0;
  private playing = false;
  private near: boolean | null = false;
  private last = -1;
  private readonly at = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  /** The plan to the picture */
  private readonly clip = new THREE.Matrix4();
  /** Whether nothing of the outdoors shows, and where the eye was when the sun's maps were last drawn since */
  private quiet = false;
  private readonly mapped = new THREE.Vector3(Infinity, 0, 0);

  /** `model`: the church's outside. Its blocks are in the world already, but for what stands there at Christmas only. */
  constructor(readonly church: Church, model: THREE.Object3D, private readonly deps: ChurchDeps) {
    const p = church.point([-2, 0, 0]), f = church.point([-19, 0, 0]);
    this.middle = new THREE.Vector3(p.x, church.floor, p.z);
    this.front = new THREE.Vector3(f.x, church.floor, f.z);
    this.corner = model.position.clone();
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if ((m.material as THREE.Material).userData?.shut) this.shut.push(m);
      if (m.name === 'church_glass') this.panes.push(m);
      if (/^church_(brick|slate|stone|trim)$/.test(m.name)) this.shell.push(m);
    });
    // Under its floors the ground for walking lies lower: the relief comes up through them at the back.
    const { rings, under } = CHURCH_GROUND;
    deps.world.addDips(rings.map((r) => ({ name: 'church floor', rim: r as [number, number][], bottom: r as [number, number][], depth: under, low: church.floor - deps.base })));
    if (seasonOn(dayNow()).christmas) deps.world.addPrisms(church.seasonal, () => true);
    const first = deps.world.addPrisms(church.fill, () => true);
    this.lumps = church.fill.map((_, i) => first + i);
    this.doorGroup.name = 'church doors';
    this.doorGroup.visible = false;
    deps.scene.add(this.doorGroup);
    void deps.after.then(() => (this.playing = true));
  }

  /** Where it is indoors: the names of all one stands on in there, and its floors, each as high as its room (shared/parking.mjs). */
  get indoors(): { names: string[]; floors: Prism[] } {
    const names = [...new Set(this.church.prisms.map((p) => p.n ?? '').filter((n) => INSIDE.test(n)))];
    return { names, floors: this.church.rooms.map((r) => ({ m: 'floor_tile', n: r.name, y0: r.y - 0.1, y1: r.y, top: r.top, p: [r.p] }) as unknown as Prism) };
  }

  /** Its name, for someone whose feet are on one of its floors at (x, z). */
  level(x: number, z: number, feet: number): string | null {
    return this.installed && this.church.contains(x, z) && feet > this.church.floor - 0.4 && feet < this.church.floor + 12.3 ? 'church' : null;
  }

  /** The height of its floor at (x, z), or null outside it. */
  floorAt(x: number, z: number): number | null {
    return this.installed && this.church.contains(x, z) ? this.church.floor : null;
  }

  /** The doors and the floors go in, once: from now on it can be walked into. */
  private open(): void {
    const { world, doors } = this.deps;
    this.installed = true;
    const specs = this.church.doors as unknown as DoorSpec[];
    let k = this.doorGroup.children.length;
    // The game's own leaves are unseen: the drawn ones hang in them.
    doors.add(specs, this.doorGroup, () => hitBoxMaterial);
    addDoorways(this.church.doors);
    for (const d of specs) d.panels.forEach((_, i) => this.panels.set(`${d.id}/${i}`, this.doorGroup.children[k++]));
    for (const i of this.lumps) world.setSolid(i, false);
    this.deps.opened(this);
  }

  /** The rooms can't be had: its blocks as they are walked on, so the way up is there all the same. */
  private plain(): void {
    if (this.installed) return;
    this.open();
    const by = new Map<string, THREE.BufferGeometry[]>();
    for (const p of this.church.prisms) {
      if (!INSIDE.test(p.n ?? '')) continue;
      const of = p.m === 'carpet' ? 'oak' : p.m;
      by.set(of, [...(by.get(of) ?? []), prismGeometry(p)]);
    }
    for (const [m, geos] of by) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), surfaceMaterial(m, this.deps.renderer));
      mesh.receiveShadow = true;
      this.doorGroup.add(mesh);
    }
    // The backs of its walls and roofs as well, or one looks out through them.
    const plaster = new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 1, side: THREE.BackSide });
    const backs = this.shell.map((m) => {
      const back = new THREE.Mesh(m.geometry, plaster);
      back.receiveShadow = true;
      back.userData.ignoreRay = true;
      return back;
    });
    void this.deps.prepare(new THREE.Group().add(...backs)).catch(() => undefined).then(() => backs.forEach((b, i) => this.shell[i].add(b)));
  }

  /** Its rooms while the start still loads, for one beside it at (x, z) (main.ts roomsByTheStart): done once they are in, or failed. */
  early(x: number, z: number, fine: boolean): Promise<void> {
    if (Math.hypot(x - this.middle.x, z - this.middle.z) >= FETCH) return Promise.resolve();
    this.playing = true;
    return (this.job ??= this.bring(fine));
  }

  private bring(fine: boolean): Promise<void> {
    return this.load(fine).catch((e) => {
      this.failed++;
      this.again = performance.now() / 1000 + AGAIN;
      console.warn('church', e);
      if (this.failed >= TRIES) this.plain();
    }).finally(() => (this.job = null));
  }

  /** Fetch and build a version of the rooms, and put it in the place of the one there is. */
  private async load(fine: boolean): Promise<void> {
    const { renderer, prepare, chipDone, phone, scene } = this.deps;
    const pause = () => idle(phone ? 400 : undefined);
    const low = fine ? '' : '_low';
    const [{ bunchGeometry, shellGeometry }, { hitOf }, { ChurchLook, stained }, got, lamps, day, seen, way, glass, art] = await Promise.all([
      import('./cafeRoomsLook'),
      import('./cafeRoomsPack'),
      import('./churchLook'),
      fetchRooms({ url: `/models/church_inside${low}.bin`, christmas: seasonOn(dayNow()).christmas }),
      picture(`/models/church_lamps${low}.webp`),
      picture(`/models/church_day${low}.webp`),
      fine ? picture('/models/church_seen.webp') : null,
      fine ? picture('/models/church_way.webp') : null,
      picture(`/models/church_glass${low}.webp`),
      picture(`/models/church_art${low}.webp`),
    ]);
    const head = got.head as ChurchHead;
    for (const t of [glass, art]) stained(t, renderer);
    const look = new ChurchLook(head, { lamps, day, seen, way, glass, art }, this.corner);
    const group = new THREE.Group();
    const clear = new THREE.Group();
    group.name = 'church rooms';
    clear.name = 'church glassware';
    group.position.copy(this.corner);
    clear.position.copy(this.corner);
    clear.renderOrder = 1;
    const mesh = (g: THREE.BufferGeometry, use: Parameters<ChurchLook['rooms']['material']>[0], hit: string | null, shade = false) => {
      const m = new THREE.Mesh(g, look.rooms.material(use));
      m.castShadow = shade && fine;
      m.receiveShadow = fine;
      if (hit) m.userData.material = hit;
      else m.userData.ignoreRay = true;
      if (hit && use === 'things') m.userData.materialAt = (corner: number) => hitOf(head, g.attributes.more.array[corner * 4 + 2]); // a room's things are one mesh
      m.visible = false;
      return m;
    };
    const shells = head.shell.map((s, i) => shellGeometry(s, i));
    const sight = new ChurchSight(head.through, head.seen.map((s) => [s[0], s[2]] as const));
    const celled = (g: THREE.BufferGeometry, use: Parameters<typeof mesh>[1], hit: string | null, shade = false) => {
      const { geometry, cells } = mergeInCells([[g]]);
      const m = mesh(geometry, use, hit, shade);
      drawInCells(m, cells);
      if (m.castShadow) {
        m.onBeforeShadow = (_r, _o, _c, sun) => drawInView(m, cells, sun, true);
        m.onAfterShadow = (r) => drawRest(r, m);
      }
      return m;
    };
    /** A room's things: the tower's a mesh a storey. */
    const things = (g: THREE.BufferGeometry, room: number, ...how: [Parameters<typeof mesh>[1], string | null, boolean?]) => {
      if (head.rooms[room] !== 'tower') return [celled(g, ...how)];
      return storeys(g, STOREYS).flatMap((part, storey) => {
        if (!part) return [];
        const m = celled(part, ...how);
        m.userData.storey = storey;
        return [m];
      });
    };
    // The game's own sun comes in by the front door and the tower's openings alone: only what stands there throws its shadow.
    const sunny = new Set(['porch', 'tower']);
    const rooms: Drawn['rooms'] = [];
    for (const [i, r] of got.rooms.entries()) {
      const all = [mesh(shells[i], 'shell', 'plaster')];
      const small: THREE.Mesh[] = [];
      if (r.big) all.push(...things(bunchGeometry(r.big), i, 'things', 'wood', sunny.has(head.rooms[i])));
      if (r.cut) all.push(...things(bunchGeometry(r.cut), i, 'cut', null));
      if (r.small) small.push(...things(bunchGeometry(r.small), i, 'things', 'wood'));
      if (r.glass) small.push(mesh(bunchGeometry(r.glass), 'glass', null));
      for (const m of [...all, ...small]) (m.material === look.rooms.material('glass') ? clear : group).add(m);
      rooms.push({ all, small });
      await pause();
    }
    // The outside's own faces are too thin to keep that sun out: plain boxes, as thick as the walls, with the same openings.
    const boxes = this.church.sun.map((p) => prismGeometry(p).translate(-this.corner.x, -this.corner.y, -this.corner.z));
    const walls = new THREE.Mesh(mergeGeometries(boxes), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    walls.castShadow = fine;
    walls.layers.set(CAST_LAYER);
    walls.userData.ignoreRay = true;
    walls.name = 'church walls for the sun';
    group.add(walls);
    const glazed = look.glass(), panes = glazed.rooms;
    for (const m of panes) ((m.material as THREE.Material).transparent ? clear : group).add(m);
    const windows = new THREE.Group();
    windows.name = 'church windows';
    windows.position.copy(this.corner);
    windows.add(glazed.outside, glazed.tower);
    for (const m of [...panes, ...windows.children]) m.userData.ignoreRay = true;
    const beams = look.beams();
    for (const m of beams) clear.add(m);
    const leaves: (Drawn['leaves'][number] & { key: string })[] = [];
    const parts: MovingPart[] = [];
    for (const l of got.leaves) {
      if (!l.door.startsWith(MOVES)) {
        const outer = l.door === 'church-front';
        const m = mesh(bunchGeometry(l.bunch), outer ? 'outdoors' : 'things', null, true);
        m.raycast = () => {}; // a leaf's own block is found (world/doors.ts)
        leaves.push({ mesh: m, outer, rooms: head.through.filter((o) => o[8] === l.door).flatMap((o) => [o[0], o[1]]), key: `${l.door}/${l.panel}` });
        continue;
      }
      // Hung where the file has it, in its own frame: along its width, up, and towards its front.
      const [, room, u, y, d, turn] = head.places.find((p) => p[7] === l.door && (p[8] ?? 0) === l.panel)!;
      const m = celled(bunchGeometry(l.bunch), 'things', null);
      m.raycast = () => {};
      if (head.rooms[room] === 'tower') m.userData.storey = STOREYS.filter((h) => h < y).length;
      const a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const [ux, uz] = head.u, [dx, dz] = head.d;
      const hung = new THREE.Group();
      hung.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(c * ux + s * dx, 0, c * uz + s * dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(s * ux - c * dx, 0, s * uz - c * dz))
        .setPosition(head.corner[0] + u * ux + d * dx, y + head.floor, head.corner[1] + u * uz + d * dz));
      hung.add(m);
      group.add(hung);
      parts.push({ kind: l.door.slice(MOVES.length), which: l.panel, mesh: m, room });
    }
    const flames = new THREE.Group();
    group.add(flames);
    for (const g of [group, clear, windows]) g.updateMatrixWorld(true);
    await pause();
    // Its shaders on stand-ins, then its pictures onto the graphics chip a piece at a time: no frame waits for them.
    const aside = new THREE.Group();
    const seenUse = new Set<THREE.Material>();
    for (const m of [...rooms.flatMap((r) => [...r.all, ...r.small]), ...leaves.map((l) => l.mesh), ...panes, glazed.outside, ...beams]) {
      if (seenUse.has(m.material as THREE.Material)) continue;
      seenUse.add(m.material as THREE.Material);
      const proxy = new THREE.Mesh(m.geometry, m.material);
      proxy.receiveShadow = m.receiveShadow;
      aside.add(proxy);
    }
    const burning = this.deps.life.makeFlames(head);
    aside.add(burning);
    await prepare(aside).catch(() => undefined);
    flames.add(burning);
    for (const t of [lamps, day, seen, way, glass, art]) {
      if (!t) continue;
      renderer.initTexture(t);
      await pause();
    }
    const casts = (m: THREE.Mesh) => m.material !== look.rooms.material('cut');
    await look.castOnce(renderer, rooms.map((r) => ({ casts: r.all.filter(casts), rest: [...r.all.filter((m) => !casts(m)), ...r.small] })), { idle: pause, done: chipDone });
    if (!this.installed) this.open();
    const old = this.drawn;
    for (const l of leaves) this.panels.get(l.key)?.add(l.mesh);
    const plan = new THREE.Matrix4().makeBasis(new THREE.Vector3(head.u[0], 0, head.u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(head.d[0], 0, head.d[1])).setPosition(this.corner);
    this.drawn = { fine, head, look, group, clear, windows, tower: glazed.tower, rooms, leaves, beams, parts, flames, walls, sight, plan };
    scene.add(group, clear, windows);
    this.near = null; // neither yet: the next frame says what shows
    this.last = -1;
    if (old) this.drop(old);
    this.deps.life.attach(parts, look, burning, head);
    if (!phone) this.deps.shots(group);
  }

  private drop(d: Drawn): void {
    this.deps.life.detach(d.look);
    for (const o of [d.group, d.clear, d.windows]) {
      o.removeFromParent();
      o.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
    }
    for (const l of d.leaves) {
      l.mesh.removeFromParent();
      l.mesh.geometry.dispose();
    }
    d.look.dispose();
  }

  /** (x, y, z) along the church, over the model's ground, and across it to the north. */
  private inPlan(x: number, y: number, z: number, head: ChurchHead, out: THREE.Vector3): THREE.Vector3 {
    const dx = x - this.corner.x, dz = z - this.corner.z;
    return out.set(dx * head.u[0] + dz * head.u[1], y - this.corner.y, dx * head.d[0] + dz * head.d[1]);
  }

  /**
   * Each frame: where you look from, how much night it is, whether this preset has the full rooms; `fill`: the light its
   * people stand in, set after the church café's (world/keet.ts KeetLife.update), which sets a home's back.
   */
  update(dt: number, camera: THREE.Camera, night: number, fine: boolean, fill: IndoorLight, now = performance.now() / 1000): void {
    const eye = camera.position;
    const far = Math.hypot(eye.x - this.middle.x, eye.z - this.middle.z);
    const soon = this.deps.phone ? Math.hypot(eye.x - this.front.x, eye.z - this.front.z) < DOORSTEP || (this.installed && far < DOORSTEP) : far < FETCH;
    if (this.playing && soon && !this.job && this.failed < TRIES && now > this.again && this.drawn?.fine !== fine) {
      this.job = this.bring(fine);
    }
    if (this.deps.phone && far > LEAVE && this.drawn && !this.job) {
      this.drop(this.drawn);
      this.drawn = null;
    }
    const d = this.drawn;
    const near = this.installed && far < NEAR;
    this.doorGroup.visible = near;
    const mine = !!d && near;
    if (mine !== this.near || !d) {
      this.near = mine;
      for (const m of this.shut) m.visible = !near;
      for (const m of this.panes) m.visible = !d;
      if (d) {
        d.group.visible = d.clear.visible = mine;
        d.tower.visible = !mine;
      }
    }
    if (!d || !mine) {
      this.room = '';
      this.last = -1;
      this.quiet = false;
      this.inside = near && this.church.contains(eye.x, eye.z) && eye.y < this.church.floor + 8;
      d?.look.evening(night);
      for (const m of this.panes) (m.material as THREE.MeshStandardMaterial).emissive.copy(GLOW).multiplyScalar(GLOW_NIGHT * night * (0.3 + 0.7 * powerLeft.value));
      return;
    }
    const { head, look, sight } = d;
    const { x: u, y, z: n } = this.inPlan(eye.x, eye.y, eye.z, head, this.at);
    const here = (this.last = roomOf(head, this.last, u, y, n));
    this.room = here < 0 ? '' : head.rooms[here];
    this.inside = here >= 0;
    d.group.renderOrder = this.inside ? -1 : 2; // from outside after the walls that hide it, from inside before all else
    this.doorGroup.renderOrder = d.group.renderOrder;
    for (const l of d.leaves) if (l.outer) l.mesh.material = look.rooms.material(this.inside ? 'things' : 'outdoors');
    camera.updateWorldMatrix(true, false);
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(d.plan);
    const ajar = (id: string) => this.deps.doors.isOpen(id) || this.moving(id);
    sight.look(this.clip.elements, here, u, y, n, (id) => ajar(id) || (this.inside && this.away(id, eye) < GAPS));
    // From out there one sees the bells through the belfry, and the clock's works by the small panes over the front door.
    const shows = (m: THREE.Mesh) => {
      const { storey } = m.userData;
      return storey === undefined || this.inside || storey === BELLS || (storey === CLOCK && u < -18);
    };
    d.rooms.forEach((r, i) => {
      const order = sight.rooms.indexOf(i);
      const [, , , u0, u1, d0, d1] = head.seen[i];
      const off = Math.hypot(Math.max(u0 - u, 0, u - u1), Math.max(d0 - n, 0, n - d1));
      r.all.forEach((m, k) => {
        m.visible = order >= 0 && shows(m);
        m.renderOrder = order * 2 + (k ? 0 : 1); // the nearest room first, what stands in it before its walls
      });
      for (const m of r.small) {
        m.visible = order >= 0 && off < (this.inside ? SMALL : SMALL_OUT) && shows(m);
        m.renderOrder = order * 2;
      }
    });
    for (const p of d.parts) p.mesh.visible = sight.rooms.includes(p.room) && shows(p.mesh);
    for (const l of d.leaves) l.mesh.visible = l.outer || l.rooms.some((i) => sight.rooms.includes(i));
    const tower = head.rooms.indexOf('tower');
    d.flames.visible = sight.rooms.includes(head.rooms.indexOf('transept'));
    // In the sun's maps: the walls while one looks into a room, the stairs and the bells only for who is among them.
    d.walls.visible = this.inside || sight.rooms.some((i) => i !== tower);
    for (const m of d.rooms[tower].all) m.castShadow = fine && here === tower && m.material === look.rooms.material('things');
    // The sun behind the windows shines as the game's does: with the clouds, lower and redder towards the evening.
    const { sun } = this.deps;
    this.way.copy(sun.position).sub(sun.target.position).normalize();
    const share = Math.min(1, sun.intensity / WINTER_SUN) * (1 - night) * THREE.MathUtils.smoothstep(this.way.y, 0.02, 0.2);
    this.tint.copy(sun.color);
    this.tint.r /= NOON.r;
    this.tint.g /= NOON.g;
    this.tint.b /= NOON.b;
    look.day(night, share, this.inside ? 1 : 1 - THREE.MathUtils.smoothstep(far, 26, 40), this.tint);
    look.tick(now);
    for (const m of d.beams) m.visible = this.inside && share > 0.02 && this.room !== 'tower' && !this.room.startsWith('sac');
    // One light for the whole church; a grid of it as the homes have (world/homeAir.ts), with its own numbers in the head, would go here.
    if (this.inside) fill.setPlace(FILL, (FILL_DAY + (FILL_NIGHT - FILL_DAY) * night) * (0.35 + 0.65 * powerLeft.value));
    // The sun itself falls in at the front door alone: low in the morning, while it and the porch's stand open.
    const beam = share > SUN_GONE && this.way.x * head.u[0] + this.way.z * head.u[1] < 0.02 && ajar('church-front') && ajar('church-porch')
      && Math.hypot(eye.x - this.front.x, eye.z - this.front.z) < BEAM;
    this.quiet = this.inside && here !== tower && !beam && empty(sight.parts[head.rooms.length]) && !sight.rooms.includes(head.rooms.indexOf('porch'));
    if (!this.quiet) this.mapped.setX(Infinity);
    this.deps.life.update(eye, this.inside);
    void dt;
  }

  /** Whether the sun's maps may stay as they are: in here, with nothing in the picture of what stands or moves out of doors. */
  still(eye: THREE.Vector3): boolean {
    if (!this.quiet) return false;
    if (this.mapped.distanceTo(eye) < AFRESH) return true;
    this.mapped.copy(eye);
    return false;
  }

  /** Metres from (x, z) to a door. */
  private away(id: string, eye: THREE.Vector3): number {
    const p = this.panels.get(`${id}/0`);
    return p ? Math.hypot(p.position.x - eye.x, p.position.z - eye.z) : Infinity;
  }

  /** Whether a door is still on its way (shutting): then one sees past it. */
  private moving(id: string): boolean {
    const p = this.panels.get(`${id}/0`);
    const spec = this.church.doors.find((q) => q.id === id)?.panels[0];
    if (!p || !spec) return false;
    const turn = p.rotation.y + Math.atan2(spec.b[1] - spec.a[1], spec.b[0] - spec.a[0]);
    return Math.abs(Math.sin(turn / 2)) > 0.01;
  }
}
