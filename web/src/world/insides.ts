import * as THREE from 'three';
import { registerDoors, WALK_INS } from '../../shared/homes.mjs';
import { addInsideNames } from '../i18n';
import { seatHeaders } from '../seat';
import { watch } from '../watch';
import type { BigMap } from '../ui/bigmap';
import type { Minimap } from '../ui/minimap';
import type { Outlook } from './behindWalls';
import type { World } from './collision';
import type { Doors } from './doors';
import { buildFixtures } from './furnishing';
import type { Glass } from './glass';
import { glass } from './glassLook';
import type { HomeAir } from './homeAir';
import type { HomeLocks } from './homeLocks';
import type { HomeRooms, HomeRoomsDeps, HomeRoomsSpec, Sight } from './homeRooms';
import type { DoorSpec, FixtureSpec, PropSpec, Prism, Room } from './houseData';
import { buildHouseMeshes } from './houseMeshes';
import type { IndoorLight } from './indoorLight';
import { loadProps } from './props';
import type { BakedRooms } from './roomBoxes';
import type { EndInside, WalkIn } from './walkIn';

/**
 * A home's inside, as the game server hands it out (server/homes.mjs: the answer to the right code, or GET /api/home/:id/inside
 * for a session that has the right): the walls, floors, rooms, doors, built-in furniture and fixed models, and the names of the
 * rooms and doors. The repository holds none of it. Until the pack comes, the page has only the shell (src/data/house_shell.json):
 * from outside the homes look the same, and nothing of their inside is drawn, walked in or hit.
 */
export interface InsidePack {
  id: string;
  prisms: Prism[];
  rooms?: Room[];
  doors: DoorSpec[];
  fixtures: FixtureSpec[];
  props: PropSpec[];
  /** The bungalow's upright roof panels, per roof (the roof's number in the shell's surroundings) */
  panels?: { roof: number; panels: { a: [number, number]; b: [number, number]; y0: number; ya: number; yb: number }[] }[];
  names?: { places?: Record<string, string>; doors?: Record<string, string> };
  /** Keys of shell blocks that this pack's own blocks stand in for (a slab with a stairwell for a solid one) */
  replaces?: string[];
  /** The starting pieces of furniture in this home ([item, x, y, z, yaw]) and the layout's restore number, for playing alone */
  furniture?: [string, number, number, number, number][];
  layoutRestore?: number;
  /** Its rooms were also made with their light (world/homeRooms.ts): true, or the ticket a page without a session asks for them with */
  lit?: true | string;
}

export interface InsideDeps {
  renderer: THREE.WebGLRenderer;
  /** The group the house is drawn in (hidden from far off) */
  home: THREE.Group;
  scene: THREE.Scene;
  world: World;
  doors: Doors;
  glass: Glass;
  /** The glass of the main house's windows and of the glass doors: clearer to an eye in its lit rooms */
  panes: THREE.Material[];
  locks: HomeLocks;
  minimap: Minimap;
  bigMap: BigMap;
  /** The shell's keyed blocks as meshes of their own, hidden once an inside replaces them */
  keyed: Map<string, THREE.Object3D>;
  /** The roofs of the surroundings (for the colour under a roof panel) */
  roofs: { ceiling?: string }[];
  /** A house walked into (world/walkIn.ts) by its home id, once the village has loaded it */
  walkIn: (id: string) => WalkIn | null;
  /** An inside has been installed (main.ts: indoors tests, the room names, the starting furniture alone) */
  installed: (pack: InsidePack) => void;
  /** What the homes' rooms with their light need (world/homeRooms.ts) */
  rooms: HomeRoomsDeps;
}

/** Metres from a home where its rooms with their light start to matter (as world/homeRooms.ts FETCH) */
const LIT_FROM = 230;
/** What a face of a window's glass holds back of the garden, seen from a lit room, and how much of the street it mirrors there: nothing, that is on its other side (the room itself is in it, world/homePanes.ts); of a string of lights three hundredths still stood in the sky as orange dots */
const CLEAR = 0.03;
const MIRRORED = 0;

/** Installs insides on the page, once for each home. */
export class Insides {
  private packs = new Map<string, InsidePack | EndInside & { id: string }>();
  private asked = new Set<string>();
  /** The walked-into houses' packs that came before their house was in, by home id */
  private pending = new Map<string, EndInside & { id: string }>();
  /** The walked-into houses that are in */
  private ready = new Set<string>();
  /** The homes whose rooms were also made with their light, by id; `rooms` once you came near on a preset that draws them */
  private lit = new Map<string, { spec: HomeRoomsSpec; rooms: HomeRooms | null; asked: boolean }>();

  /** What the panes hold back seen from outside */
  private readonly held: [THREE.Material, number][];
  /** When the glass last went on clearing (s) */
  private then = 0;

  constructor(private deps: InsideDeps) {
    this.held = deps.panes.map((m) => [m, m.opacity]);
  }

  /** The packs of the main house and the bungalow that are installed. */
  private houses(): InsidePack[] {
    return ['house', 'bungalow'].flatMap((id) => (this.packs.has(id) ? [this.packs.get(id) as InsidePack] : []));
  }

  /** The blocks of the installed insides of the main house and the bungalow. */
  prisms(): Prism[] {
    return this.houses().flatMap((p) => p.prisms);
  }

  /** The shell's blocks, the installed insides' in place of the ones they replace: for the zombies alone. */
  housePrisms(shell: Prism[]): Prism[] {
    const gone = new Set(this.houses().flatMap((p) => p.replaces ?? []));
    return [...shell.filter((p) => !(p.k && gone.has(p.k))), ...this.prisms()];
  }

  houseDoors(shell: DoorSpec[]): DoorSpec[] {
    return [...shell, ...this.houses().flatMap((p) => p.doors)];
  }

  rooms(): Room[] {
    return this.houses().flatMap((p) => p.rooms ?? []);
  }

  /** The starting furniture of the installed homes. */
  layout(): { id: string; layoutRestore: number; pieces: [string, number, number, number, number][] }[] {
    return this.houses().map((p) => ({ id: p.id, layoutRestore: p.layoutRestore ?? 0, pieces: p.furniture ?? [] }));
  }

  /** Home `id` is open to this page: install the pack it came with, or fetch it (the session has the right, or is the admin's). */
  async open(id: string, pack: unknown): Promise<void> {
    if (watch) return; // a view of the hall screen never loads a private inside (it goes on a beamer)
    if (this.packs.has(id)) return;
    let got = pack as InsidePack | null;
    if (!got) {
      if (this.asked.has(id)) return;
      this.asked.add(id);
      try {
        const r = await fetch(`/api/home/${id}/inside`, { credentials: 'same-origin', headers: seatHeaders });
        if (!r.ok) {
          this.asked.delete(id); // not yet (the right may still be on its way): the next welcome asks again
          return;
        }
        got = (await r.json()) as InsidePack;
      } catch {
        this.asked.delete(id);
        return;
      }
    }
    if (!got || got.id !== id || !Array.isArray(got.doors)) return;
    if (this.packs.has(id)) return; // installed while this was fetched (the code's own answer came first)
    if (!this.deps.locks.isOpen(id)) {
      this.asked.delete(id); // the right went while it was on its way (logged out): nothing of it is kept
      return;
    }
    this.install(got);
  }

  /**
   * Each frame: the rooms with their light of the homes that have them, near the eye, on Medium and up (`fine`), in place of
   * their plain inside. Their code comes with the first of them, so a phone and Low never fetch it. `look`: which way the eye looks.
   */
  update(eye: THREE.Vector3, night: number, fine: boolean, fill: IndoorLight, look?: THREE.Vector3): void {
    // From the street a pane goes dark by a sixth a face; from within a lit room the garden is as clear as it is.
    const within = this.inRooms;
    const now = performance.now() / 1000;
    const on = Math.min(6, Math.max(0, now - this.then) * 60); // sixtieths of a second since the last picture
    this.then = now;
    const step = (from: number, to: number, most: number) => from + THREE.MathUtils.clamp(to - from, -most * on, most * on);
    for (const [m, held] of this.held) m.opacity = step(m.opacity, within ? CLEAR : held, 0.02);
    glass.clear.value = step(glass.clear.value, within ? MIRRORED : 1, 0.05);
    glass.indoors.value = step(glass.indoors.value, within ? 0 : 1, 0.05);
    for (const h of this.lit.values()) {
      if (h.rooms) h.rooms.update(eye, night, fine, fill, look);
      else if (fine && !h.asked && h.spec.open() && Math.hypot(eye.x - h.spec.at[0], eye.z - h.spec.at[1]) < LIT_FROM) {
        h.asked = true;
        void import('./homeRooms').then((m) => (h.rooms = new m.HomeRooms(h.spec, this.deps.rooms)), () => (h.asked = false));
      }
    }
  }

  /** Home `id`'s rooms with their light, once they are there (world/homeRooms.ts): their air lights what players move. */
  litRooms(id: string): HomeRooms | null {
    return this.lit.get(id)?.rooms ?? null;
  }

  /** The light in the air of every home whose rooms have theirs now (world/homeAir.ts), for the furniture in them. */
  airs(): HomeAir[] {
    const out: HomeAir[] = [];
    for (const { rooms } of this.lit.values()) if (rooms?.air) out.push(rooms.air);
    return out;
  }

  /** That of the home in whose rooms (x, y, z) lies, or null. */
  airAt(x: number, y: number, z: number): HomeAir | null {
    for (const { rooms } of this.lit.values()) if (rooms?.holds(x, y, z)) return rooms.air;
    return null;
  }

  /** The room (x, y, z) lies in and whether what stands there is drawn now, or null: out of doors, or in a home whose rooms have no light of their own. */
  sightAt(x: number, y: number, z: number): Sight | null {
    for (const { rooms } of this.lit.values()) {
      const sight = rooms?.sightAt(x, y, z);
      if (sight) return sight;
    }
    return null;
  }

  /** The eye in a home's lit rooms: a place out of doors just before the satin glass it may see, or null (world/satinGlass.ts). */
  beforeSatin(eye: THREE.Vector3): THREE.Vector3 | null {
    for (const { rooms } of this.lit.values()) if (rooms?.room) return rooms.beforeSatin(eye);
    return null;
  }

  /** What an eye at (x, y, z) in a home's lit rooms sees of out of doors, or null: it is in none, or right before a window (world/hidden.ts). */
  outlook(x: number, y: number, z: number): Outlook | null {
    for (const { rooms } of this.lit.values()) {
      const out = rooms?.outlook(x, y, z);
      if (out) return out;
    }
    return null;
  }

  /** Whether the eye is in a home's rooms with their light: there the light has its own soft corners (lazyPasses.ts soften). */
  get inRooms(): boolean {
    for (const { rooms } of this.lit.values()) if (rooms?.room) return true;
    return false;
  }

  /** The lit rooms that show through the windows of the home nearest an eye outside, or null (aoReach.ts). */
  get lookedInto(): BakedRooms | null {
    let nearest: HomeRooms | null = null;
    for (const { rooms } of this.lit.values()) if (rooms?.baked && (!nearest || rooms.far < nearest.far)) nearest = rooms;
    return nearest?.baked ?? null;
  }

  /** How far the eye opens in a home's lit rooms, beside the game's own `exposure` there (world/roomEyes.ts); 1 anywhere else. */
  eyes(exposure: number): number {
    for (const { rooms } of this.lit.values()) if (rooms?.room) return rooms.eyes(exposure);
    return 1;
  }

  /** The home of `pack` may have rooms with their light: `at` its middle (x, z), `plain` draws its plain inside or not, `sheets` its upright glass indoors. */
  private addLit(pack: { id: string; lit?: true | string }, at: [number, number], plain: (on: boolean) => void, sheets: THREE.Mesh[] = []): void {
    const { doors, locks } = this.deps;
    if (!pack.lit) return;
    this.lit.set(pack.id, {
      spec: { id: pack.id, lit: pack.lit, at, open: () => locks.isOpen(pack.id), plain, leaf: (door, panel) => doors.leaf(door, panel), ajar: (door) => doors.ajar(door), sheets },
      rooms: null, asked: false,
    });
  }

  /** The village has loaded the walked-into house `id`: its inside goes in if it came before. */
  walkInReady(id: string): void {
    this.ready.add(id);
    const pack = this.pending.get(id);
    if (pack) this.installWalkIn(pack);
    this.pending.delete(id);
  }

  private install(pack: InsidePack): void {
    if (Object.hasOwn(WALK_INS, pack.id)) {
      const own = pack as unknown as EndInside & { id: string };
      this.packs.set(pack.id, own);
      if (this.ready.has(pack.id)) this.installWalkIn(own);
      else this.pending.set(pack.id, own);
      this.deps.installed(pack);
      return;
    }
    const d = this.deps;
    this.packs.set(pack.id, pack);
    registerDoors(pack.id, pack.doors.map((door) => door.id));
    const built = buildHouseMeshes(pack.prisms, d.renderer);
    d.home.add(built.group);
    d.world.addPrisms(pack.prisms);
    d.world.replaceKeyed(pack.replaces ?? []);
    for (const k of pack.replaces ?? []) {
      const mesh = d.keyed.get(k);
      if (mesh) mesh.visible = false;
    }
    d.glass.add(built.panes, (i, gone) => d.world.setPane(i, !gone));
    d.glass.add(d.doors.add(pack.doors, d.doors.group), (i, gone) => d.doors.setBroken(i, gone));
    d.locks.addData(pack.prisms, pack.doors);
    const fixtures = buildFixtures(pack.fixtures, d.world, `${pack.id}-`);
    if (fixtures) d.home.add(fixtures);
    const props = new THREE.Group();
    d.scene.add(props);
    loadProps(pack.props, props, d.world, `${pack.id}-`);
    // Where its rooms come with their light: all of it but the glass gives way to them.
    const plain = [...built.group.children.filter((m) => m.userData.glassIndex === undefined), ...(fixtures ? [fixtures] : []), props];
    this.addLit(pack, [4.5, 6], (on) => plain.forEach((o) => (o.visible = on)), [...built.panes.values()].filter((m) => m.userData.sheet));
    const panels = roofPanels(pack.panels ?? [], d.roofs);
    if (panels) d.home.add(panels);
    addInsideNames(pack.names);
    d.minimap.addInside(pack.prisms, pack.rooms ?? []);
    d.bigMap.addInside(pack.rooms ?? []);
    d.installed(pack);
  }

  private installWalkIn(pack: EndInside & { id: string }): void {
    const house = this.deps.walkIn(pack.id);
    if (!house) return;
    house.addInside(pack, this.deps.world, this.deps.doors, this.deps.glass);
    const { blocks, heights } = house.floors();
    this.deps.minimap.addBuilding(blocks, heights, (x, z) => house.contains(x, z));
    this.addLit(pack as EndInside & Pick<InsidePack, 'id' | 'lit'>, house.middle, (on) => house.plain(on));
  }
}

/** The bungalow's upright roof panels under the roof, in the colour of the roof's underside. */
function roofPanels(list: NonNullable<InsidePack['panels']>, roofs: { ceiling?: string }[]): THREE.Object3D | null {
  const group = new THREE.Group();
  for (const { roof, panels } of list) {
    const pos: number[] = [];
    for (const q of panels) {
      const v = [new THREE.Vector3(q.a[0], q.y0, q.a[1]), new THREE.Vector3(q.b[0], q.y0, q.b[1]), new THREE.Vector3(q.b[0], q.yb, q.b[1]), new THREE.Vector3(q.a[0], q.ya, q.a[1])];
      pos.push(...v[0].toArray(), ...v[1].toArray(), ...v[2].toArray(), ...v[0].toArray(), ...v[2].toArray(), ...v[3].toArray());
    }
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: roofs[roof]?.ceiling ?? '#e8e4dc', roughness: 0.9, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group.children.length ? group : null;
}
