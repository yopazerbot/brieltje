import * as THREE from 'three';
import type { World } from './collision';
import type { DoorInSight, Doors } from './doors';
import type { Glass } from './glass';
import { groundLayers, RANK } from './groundLayers';
import type { CafeTerrace } from './cafeTerrace';
import { powerLeft, roomLight } from './power';
import { dayNow } from './season';
import type { Prism } from './houseData';
import type { IndoorLight } from './indoorLight';
import { loadWalkIn, type EndInside, type WalkIn } from './walkIn';
import { makeKeet, PUBLIC_WALK_INS, type Keet, type KeetDoor } from '../../shared/keet.mjs';
import { idle } from '../startWarm';

/**
 * The café at the church (In de Oude Keet, the name on its sign board): a house everyone walks into, without a code. It is
 * a walk-in as the private homes are (world/walkIn.ts), but public: its shell comes with the village, and so do its floors,
 * walls and doors (src/data/keet_rooms.json, tools/keet.py), plain; on a phone those go in once the game is playing. What one
 * sees in there are its rooms with their light (world/keetRooms.ts), which take the plain ones' place: for a start near the
 * church square, where most players start, before play begins. No lock, no lining, no home: shared/keet.mjs keeps its door ids and pane numbers
 * apart from every home's.
 *
 * During a Zombies game at the church its doors work as ever, and the zombies follow players in (shared/arenas.mjs
 * villageGround): a shut door one of them shoves open, on every page.
 */

/** The café's window panes' numbers (shared/keet.mjs), once its shell is in. */
const panes = new Set<number>();
/** Whether pane `i` is one of the café's: public, it breaks alone as together (main.ts glass.locked). */
export const isKeetPane = (i: number): boolean => panes.has(i);

/** The café as a walk-in, its rooms' plain blocks (`pack`: as a home's, public), and both as the server knows them. */
export interface KeetHouse {
  walk: WalkIn;
  pack: EndInside;
  whole: Keet;
}

/** The café's walk-in, once the village's town model (world/townCentre.ts) is in: its `shut` meshes stand in from afar. */
export async function loadKeet(renderer: THREE.WebGLRenderer, town: THREE.Object3D | undefined, clock: () => number, prepare: (o: THREE.Object3D) => Promise<unknown>, viewer: () => THREE.Vector3): Promise<KeetHouse | null> {
  if (!town) return null;
  const [shellFile, rooms] = await Promise.all([import('../data/keet_shell.json'), import('../data/keet_rooms.json')]);
  const shell = shellFile.default as unknown as { doors: { id: string }[]; outline: [number, number][]; panes: unknown[] };
  const whole = makeKeet(shell, rooms.default);
  openings = makeKeet(shell, { rooms: [], prisms: [], parts: [], fixtures: [], props: [], doors: [] }).doors;
  shell.panes.forEach((_, i) => panes.add(PUBLIC_WALK_INS.keet.glass + i));
  // Its outline claimed as a model's ground (world/groundLayers.ts), before the village's covers and the streets in detail
  // are cut: the lane's and the back street's surfaces that reached under the house (on the relief, which rises above the
  // floor at the back) give way to its floors, as under the homes' plots. Called before main.ts claims the models' ground.
  const [a, b, c, d] = shell.outline;
  const group = groundLayers.group();
  groundLayers.claim([a, b, c], RANK.model, group);
  groundLayers.claim([a, c, d], RANK.model, group);
  const walk = await loadWalkIn(renderer, { id: 'keet', model: town, village: 'outline', open: () => true, clock, prepare, viewer }).catch(() => null);
  return walk && { walk, pack: rooms.default as unknown as EndInside, whole };
}

/**
 * The café's plain rooms, after `after` (a phone's: the game playing) and a pause: their walls, floors and doors go in, their
 * new meshes hidden until their shaders are compiled (`prepare`), so walking in never waits for a compile. Resolves once
 * they are in, or have failed. `done`: the rooms' names and their floors in the world (for what counts as indoors), and
 * the café as a whole (the minimap's floor).
 */
export function keetRooms({ walk: keet, pack, whole }: KeetHouse, deps: { world: World; doors: Doors; glass: Glass; prepare: (o: THREE.Object3D) => Promise<unknown>; after: Promise<unknown>; done: (rooms: string[], floors: Prism[], keet: Keet) => void }): Promise<void> {
  // The rooms' one new shader now, behind the start screen, on a stand-in for their walls: built as play began, in the
  // first moments of a drop, it could hold the graphics driver up for a second and more.
  const early = new THREE.Group();
  keet.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.geometry.getAttribute('position')) return;
    const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const n = box.attributes.position.count;
    box.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    box.setAttribute('look', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    early.add(new THREE.Mesh(box, m.material));
  });
  if (early.children.length) void deps.prepare(early).catch(() => undefined);
  return deps.after.then(async () => {
    await idle(3000);
    const before = new Set<THREE.Object3D>();
    const empty = new Set<THREE.Object3D>();
    keet.group.traverse((o) => {
      before.add(o);
      if ((o as THREE.Mesh).isMesh && !(o as THREE.Mesh).geometry.getAttribute('position')) empty.add(o);
    });
    keet.addInside(pack, deps.world, deps.doors, deps.glass);
    // What is new to draw (the rooms' mesh, the inner doors): out of sight while its shaders compile on a stand-in.
    const fresh: THREE.Mesh[] = [];
    keet.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.visible && (empty.has(m) || !before.has(m))) fresh.push(m);
    });
    keet.group.updateMatrixWorld(true);
    const aside = new THREE.Group();
    for (const m of fresh) {
      m.visible = false;
      const proxy = new THREE.Mesh(m.geometry, m.material);
      proxy.matrixAutoUpdate = false;
      proxy.matrix.copy(m.matrixWorld);
      aside.add(proxy);
    }
    await deps.prepare(aside).catch(() => undefined);
    for (const m of fresh) m.visible = true;
    openings = whole.doors;
    deps.done(pack.rooms, whole.prisms.filter((p) => p.n) as unknown as Prism[], whole);
  }).catch(() => undefined); // no rooms: the café stays a lump with its doors and windows
}

/** The café as the zombies' grid takes it alone at the church (shared/keet.mjs), from its two public files, as the server reads them. */
export async function keetForZombies(): Promise<Keet> {
  const [shell, rooms] = await Promise.all([import('../data/keet_shell.json'), import('../data/keet_rooms.json')]);
  return makeKeet(shell.default, rooms.default);
}

/** The café's doors in the world, where their leaves stand shut (shared/keet.mjs): their openings. */
let openings: KeetDoor[] = [];
/** Those of the other public houses (world/cafeRooms.ts): one of two leaves from hinge to hinge */
const others: KeetDoor[] = [];
export function addDoorways(doors: { id: string; name: string; y0: number; y1: number; panels: { a: [number, number]; b: [number, number] }[] }[]): void {
  for (const d of doors) others.push({ ...d, panels: [{ ...d.panels[0], b: d.panels[1]?.a ?? d.panels[0].b }] } as unknown as KeetDoor);
}
const REACH = 2.6; // as world/doors.ts
const eye = new THREE.Vector3();
const ahead = new THREE.Vector3();
/**
 * A café door you look through, within reach, open or still on its way: its leaf is aside, edge-on or out of view (the front
 * door's against its reveal), so the doorway itself stands for it and Use swings it, as at its leaf. (While it swung shut the
 * key found neither, and a second press was lost.) Then the door's prompt, not the timed route's offer, has the prompt line
 * in the doorway (main.ts). Null otherwise.
 */
export function keetDoorway(camera: THREE.Camera, doors: Doors): DoorInSight | null {
  camera.getWorldPosition(eye);
  camera.getWorldDirection(ahead);
  let best: { d: KeetDoor; t: number } | null = null;
  for (let i = 0; i < openings.length + others.length; i++) {
    const d = openings[i] ?? others[i - openings.length];
    const [a, b] = [d.panels[0].a, d.panels[0].b];
    if (!doors.ajar(d.id) || Math.hypot(eye.x - (a[0] + b[0]) / 2, eye.z - (a[1] + b[1]) / 2) > REACH + 1) continue;
    // The ray against the doorway's upright rectangle: a to b, from the door's foot to its head.
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const den = ahead.x * ez - ahead.z * ex;
    if (Math.abs(den) < 1e-6) continue;
    const t = ((a[0] - eye.x) * ez - (a[1] - eye.z) * ex) / den;
    const s = ((a[0] - eye.x) * ahead.z - (a[1] - eye.z) * ahead.x) / den;
    const y = eye.y + ahead.y * t;
    if (t > 0 && t < REACH && s > 0.05 && s < 0.95 && y > d.y0 && y < d.y1 && (!best || t < best.t)) best = { d, t };
  }
  if (!best) return null;
  const { id, name } = best.d;
  return { id, name, open: doors.isOpen(id), locked: false, home: null, toggle: () => doors.swing(id, eye.setFromMatrixPosition(camera.matrixWorld)) };
}

/** The café's fill light indoors while its rooms are still plain: warmer than a home's, and dimmer (world/indoorLight.ts setPlace). */
const FILL = new THREE.Color('#f3d9b0');
const FILL_SCALE = 0.75;
/** Metres: how near its terrace is made (the church square, where a game starts, is in reach) */
const TERRACE = 160;
/** The two real lights (Medium and up, not on phones): over the bar and over the pool table, in the café's frame (u, height, v). */
const LAMPS: [number, number, number][] = [[2.5, 1.9, 9.25], [2.5, 1.7, 4.4]];
const LAMP_COLOR = '#ffc58a';
/** cd by day and at night, and how far each reaches (m) */
const LAMP_DAY = 3;
const LAMP_NIGHT = 6;
const LAMP_REACH = 6.5;
/** How strong their even rest is with the village's power gone (world/power.ts), beside the lamp's own light a metre away. */
const REST_EVEN = 0.8;
/** The panes' warm glow seen from the square at night, and the patch of light on the paving before the front window */
const PANE_GLOW = new THREE.Color('#ffb46a');
const PANE_NIGHT = 0.28;
const PATCH_NIGHT = 0.55;

/**
 * The café's life beside its rooms' own light (world/keetRooms.ts): on Medium and up two lights without shadows hang over the
 * bar and the pool table, for the people and what is played with there, lit only while you are inside. On Medium and up a
 * soft warm patch lies on the paving before the front window at night, and a terrace stands there. While its rooms are still
 * plain, its fill is warm and dim and its panes glow at night. No full-screen effect, nothing per lamp on Low or a phone.
 *
 * The two lights are in the scene only on Medium and up (setLights, at every change of the preset; never on Low or a
 * phone): every lit surface pays for a light in the scene, whatever its strength. Outside the café they have none.
 */
export class KeetLife {
  private lights: THREE.PointLight[] = [];
  private keet: WalkIn | null = null;
  private frame: { o: number[]; a: number; floor: number } | null = null;
  private glass: THREE.MeshStandardMaterial | null = null;
  private patch: THREE.Mesh | null = null;
  private lit = 0;
  private plain = true;
  /** Whether the eye was inside the café's outline at the last update */
  inside = false;

  private lightsOn = false;
  private lent = false;
  /** Its terrace on Medium and up (world/cafeTerrace.ts): made for a start within TERRACE metres of it, or the first time the eye is */
  private terrace: CafeTerrace | null = null;
  private lay: (() => Promise<void>) | null = null;

  constructor(private scene: THREE.Scene, private fill: IndoorLight) {
    for (let i = 0; i < LAMPS.length; i++) {
      const l = new THREE.PointLight(LAMP_COLOR, 0, LAMP_REACH, 2);
      l.castShadow = false;
      l.name = 'café lamp';
      this.lights.push(l);
    }
  }

  /**
   * Whether the two real lights are in the scene: on Medium and up, never on Low or a phone (main.ts, at every change of
   * the preset). Every lit surface pays for a light in the scene, so on Low they are not there at all; a change costs
   * one compile of the lit shaders, as a change of preset may.
   */
  setLights(on: boolean): void {
    if (on === this.lightsOn) return;
    this.lightsOn = on;
    for (const l of this.lights) {
      if (on) this.scene.add(l);
      else this.scene.remove(l);
    }
  }

  /**
   * The two lights for another place, for this frame, while nobody is in this café: over whoever plays or dances in the
   * Sparrenhof's hall (toys/hallLight.ts). `cd`: how strong each is; the next `update` has them back.
   */
  lend(at: readonly THREE.Vector3[], colours: readonly THREE.Color[], cd: readonly number[], reach: readonly number[]): void {
    if (!this.lightsOn || this.inside || !this.frame) return;
    this.lent = true;
    this.lights.forEach((l, i) => {
      l.position.copy(at[i]);
      l.color.copy(colours[i]);
      l.intensity = cd[i];
      l.distance = reach[i];
    });
  }

  /** Its terrace now, while the start still loads, for one near it at (x, z) (main.ts roomsByTheStart): done once it is there, or failed. */
  early(x: number, z: number): Promise<void> {
    return this.near(x, z) ? this.layTerrace() : Promise.resolve();
  }

  private near(x: number, z: number): boolean {
    return !!this.frame && Math.hypot(x - this.frame.o[0], z - this.frame.o[1]) < TERRACE;
  }

  private layTerrace(): Promise<void> {
    const lay = this.lay;
    this.lay = null; // once
    return lay ? lay().catch((e) => console.warn('café terrace', e)) : Promise.resolve();
  }

  /** The café's floors are in (main.ts): how to lay its terrace later. */
  roomsIn(prepare: (o: THREE.Object3D) => Promise<unknown>, world: World): void {
    const frame = this.frame;
    if (!frame) return;
    this.lay = async () => {
      const [{ CafeTerrace }, art] = await Promise.all([import('./cafeTerrace'), import('./cafeArt').then((m) => m.cafeArt(() => idle()))]);
      const terrace = new CafeTerrace(world, frame, (x, z) => world.groundAt(x, z, frame.floor + 0.5, 0).y, dayNow().m, art);
      await prepare(terrace.group).catch(() => undefined);
      this.scene.add(terrace.group);
      this.terrace = terrace;
    };
  }

  /** The café's world position of (u, height over its floor, v) in its own frame. */
  private at(u: number, h: number, v: number, out = new THREE.Vector3()): THREE.Vector3 {
    const { o, a, floor } = this.frame!;
    const c = Math.cos(a), s = Math.sin(a);
    return out.set(o[0] + u * c + v * s, floor + h, o[1] - u * s + v * c);
  }

  /** The two lights over its bar and its pool table. */
  private home(): void {
    this.lent = false;
    LAMPS.forEach(([u, h, v], i) => {
      const l = this.lights[i];
      this.at(u, h, v, l.position);
      l.color.set(LAMP_COLOR);
      l.distance = LAMP_REACH;
    });
  }

  /** The café's walk-in is in (main.ts): its frame, its glass, and the patch of light before it (`ground`: the height there). */
  async attach(keet: WalkIn, scene: THREE.Scene, ground: (x: number, z: number, from: number) => number): Promise<void> {
    const shell = (await import('../data/keet_shell.json')).default as unknown as { frame: { o: number[]; a: number; floor: number } };
    this.keet = keet;
    this.frame = shell.frame;
    this.home();
    // The café's own glass (world/walkIn.ts: one mesh of all its panes, its material its own): it glows at night.
    keet.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && m?.isMeshPhysicalMaterial && m.vertexColors && m.transparent) this.glass = m;
    });
    // The patch: 2.5 m along the front, 2 m out onto the square, before the front window (u 1.21 to 3.13), brightest at the wall.
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const img = g.createImageData(64, 64);
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const across = Math.sin((Math.PI * (x + 0.5)) / 64) ** 1.5;
        const out = (1 - (y + 0.5) / 64) ** 2; // y 0 at the wall
        const k = Math.round(255 * across * out);
        img.data.set([k, k, k, 255], (y * 64 + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const pos: number[] = [];
    const uv: number[] = [];
    const p = new THREE.Vector3();
    for (const [du, dv, tu, tv] of [[0, 0, 0, 0], [1, 0, 1, 0], [1, 1, 1, 1], [0, 0, 0, 0], [1, 1, 1, 1], [0, 1, 0, 1]]) {
      this.at(2.17 - 1.25 + 2.5 * du, 0, -0.05 - 2 * dv, p);
      p.y = ground(p.x, p.z, this.frame.floor + 0.5) + 0.03;
      pos.push(p.x, p.y, p.z);
      uv.push(tu, tv);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mat = new THREE.MeshBasicMaterial({ map, color: PANE_GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.opacity = 0;
    this.patch = new THREE.Mesh(geo, mat);
    this.patch.name = 'café window light';
    this.patch.userData.ignoreRay = true;
    this.patch.renderOrder = 3;
    this.patch.visible = false;
    this.patch.frustumCulled = false;
    scene.add(this.patch);
  }

  /** Whether its plain rooms are drawn, or those with their own light in their place (world/keetRooms.ts). */
  setPlain(on: boolean): void {
    this.plain = on;
  }

  /** Each frame: the eye, the night (0 to 1, world/mood.ts), and whether this preset may have the patch and the terrace (Medium and up, no phone). */
  update(dt: number, eye: THREE.Vector3, night: number, fine: boolean): void {
    if (!this.frame) return;
    if (this.lent) this.home();
    const inside = !!this.keet?.contains(eye.x, eye.z) && eye.y < this.frame.floor + 4;
    this.inside = inside;
    const lamps = night * powerLeft.value;
    this.fill.setPlace(inside ? FILL : null, FILL_SCALE * (0.12 + 0.88 * powerLeft.value));
    if (this.lay && fine && this.near(eye.x, eye.z)) void this.layTerrace();
    this.terrace?.update(fine, lamps);
    const on = inside && this.lightsOn;
    this.lit += ((on ? 1 : 0) - this.lit) * (1 - Math.exp(-dt * 3));
    if (this.lit < 0.01 && !on) this.lit = 0;
    const cd = this.lit * (LAMP_DAY + (LAMP_NIGHT - LAMP_DAY) * night) * roomLight();
    // With the power gone what is left of them is even and faint, near and far: else the lamps they hang in would seem to burn.
    const burn = Math.min(1, powerLeft.value * 6);
    for (const l of this.lights) [l.intensity, l.decay] = [cd * (REST_EVEN + (1 - REST_EVEN) * burn), 2 * burn];
    if (this.glass) this.glass.emissive.copy(PANE_GLOW).multiplyScalar(inside || !this.plain ? 0 : PANE_NIGHT * lamps); // behind the drawn rooms' panes their own lamps burn
    if (this.patch) {
      this.patch.visible = fine && lamps > 0.02;
      (this.patch.material as THREE.MeshBasicMaterial).opacity = PATCH_NIGHT * lamps;
    }
  }
}

