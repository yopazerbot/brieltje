import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sound } from '../sound';
import { beat } from './carSound';
import { mood } from './mood';
import { Joints, laid, rolling, type Tread } from './roadFeel';
import { horizonReflection } from './car';
import { mirrorStreet } from './carPaint';
import { blanket, blanketLies, blanketMaterial, blankets, blanketShape, topOf } from './snowBlanket';
import { snowOnCar } from './snowCover';
import { boxSpots, carLights, pointsOf, spotsFrom, type LampSpots } from './carLights';
import { makeRoute, onRoute, pointAt, poseAt, streetOf, scheduled, speedAt, STREET, streetId, streetKind, STREET_ORDER, STREET_PAINTS, type Route } from '../../shared/streetCars.mjs';
import type { World } from './collision';
import { CarBody } from './carBody';
import { brakeFor, sightFor, speedFor } from './driverSight';
import type { WheelFx, WheelTouch } from './wheelFx';
import { finished, streetSource, type StreetParts } from './streetCar';
import { CAST_LAYER } from './tiles';
import { hangSpares } from './warmShaders';

/**
 * The traffic on the village's roads and the cars parked on the drives (tools/roads.py writes the
 * routes and the spots to web/src/data/roads.json; the cars are our own Blender models,
 * tools/traffic_cars.py: a hatchback, an estate and a van, each at three levels of detail). Within a
 * few metres (Medium and up, not on phones: a file of its own, fetched once the rest is in) a car has
 * every gap, slat and lamp unit; within `near` a fifth of those triangles; further a simple copy. It
 * has clear-coated paint (Medium and up), glass that mirrors the sky with the cabin behind it, lamps
 * behind clear lenses; the shade it casts on itself is in its corners' colours.
 *
 * The moving cars run on the server's shared clock, like the cats and the horses: each route has a
 * timetable (made here from its points and the highest speed at each: slower in bends, at junctions
 * and in the village centre), and every player sees a car at the same spot without anything being
 * sent. A car stops for whoever stands or drives in its lane ahead (each browser for what it sees;
 * the server doesn't know about them; a parked car never holds it up) and for another car of the traffic, waits, honks after a few
 * seconds, and afterwards drives a little faster until it is back on its timetable. Routes through
 * the village drive on past the edge of the map, where the haze hides them, and come back after a
 * wait. They are solid for walking and driving into, and bullets spark off them.
 *
 * Parked cars are instanced: per model the paint, the glass (near only) and the rest, near and far,
 * and the wheels of the near ones; only those within reach of the eye, refreshed a few times a second.
 * They are solid blocks. Their shadow in the sun's map comes from the simple model, near ones too,
 * drawn only into that map (CAST_LAYER, as the trees' trunks and the posts: Medium and up). A moving
 * car far off takes the simple model too, whose wheels are part of it.
 */

/** Something a car stops for: a circle on the plan. */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
  /** Waited for without a honk (a helicopter set down on the road for a game: nobody to honk at) */
  quiet?: boolean;
}

/** A player's car (car.ts), for the traffic to stop behind. */
export interface OtherCar {
  /** Nobody drives it: it only stops them standing in the middle of their lane */
  empty?: boolean;
  x: number;
  z: number;
  yaw: number;
  spec: { length: number; width: number };
}

interface RoadsData {
  routes: { loop: boolean; legs: { p: number[]; v: number[] }[]; gap: number; cars: [string, string, number][] }[];
  parked: [number, number, number, number, number][];
}

const KINDS = STREET_ORDER;
type Kind = (typeof KINDS)[number];
/** One of the village's own cars next to you, as you can take it (main.ts): parked, or driving by at `v` m/s. */
export interface StreetNear {
  id: string;
  kind: string;
  /** m from you to its outline */
  d: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Of the traffic: how fast, and where on its route (the server works its place out from that) */
  move: { v: number; leg: number; s: number } | null;
}
const PAINTS = STREET_PAINTS;
const ACCEL = 1.5; // m/s2, a calm driver
const SIGHT = 450; // m: how far the traffic is drawn
const SIGHT_LOW = 200; // on Low: more cars about (16 since 23 Dec 2026), about as many drawn as before
const LOOK = 2.5; // m between the points ahead where it looks for someone in its lane (world/driverSight.ts: how far)
const CATCH_UP = 0.25; // at most this much faster than its timetable while it is behind
const NEAR_SOLID = 90; // m from the eye: within this a moving car is a block in the collision world
const NEAR_SOUND = 70; // m: its engine and tyres are heard within this
const NEAR_JOINT = 35; // m: ... and its wheels over the joints of the slabs
/** The parts drawn see-through, and how much of what is behind each hides (tools/car_build.py has the same) */
const SEE_THROUGH: Record<string, number> = { Glass: 0.62, GlassDark: 0.9, Lens: 0.14, TailLens: 0.55 };
const GLASS = 0.06; // the far model's glass: its share of the paint colour (it is in the paint mesh, so tinted dark)

/** A car's meshes but its wheels, at one level of detail. */
interface Parts {
  paint: THREE.BufferGeometry;
  /** The windows and the lamps' lenses, drawn see-through over what is behind them */
  glass: THREE.BufferGeometry;
  rest: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  /** The headlights (they glow at night) */
  lamp: THREE.BufferGeometry;
}

interface Model extends Parts {
  /** Everything there is, for within a few metres, once it is in (fetchClose) */
  close: Parts | null;
  /** Where its headlights and tail lights are (world/carLights.ts) */
  spots: LampSpots;
  /** Seen from afar: a tenth of the triangles, the glass in the paint, the lamps and plain wheels in the rest */
  far: { paint: THREE.BufferGeometry; rest: THREE.BufferGeometry };
  axles: [number, number];
  track: number;
  wheel: number;
  length: number;
  width: number;
  height: number;
}

interface Mover {
  route: Route;
  phase: number;
  model: Model;
  group: THREE.Group;
  /** On the road's slope: the wheels, and the body on its springs */
  frame: THREE.Group;
  motion: CarBody;
  /** rad/s it turns, smoothed */
  turnRate: number;
  touch: WheelTouch[];
  body: THREE.Group;
  wheels: THREE.Object3D[];
  front: THREE.Object3D[];
  tail: THREE.MeshStandardMaterial;
  /** Its paint: clear-coated (Medium and up) and plain (Low and phones) */
  paints: [THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial];
  /** Its paint, rest, tail light, headlight and glass meshes */
  parts: THREE.Mesh[];
  /** It brakes or stands waiting (its brake lights are on) */
  brake: boolean;
  /** Its slot for its lights at night (world/carLights.ts) */
  slot: number;
  /** Its level of detail: 0 everything, 1 near, 2 the simple model */
  level: number;
  leg: number;
  s: number;
  v: number;
  spin: number;
  hidden: boolean;
  /** m to whatever it stops for ahead, or Infinity */
  gap: number;
  /** The car of the traffic it waits for, if it is one */
  blocker: Mover | null;
  /** Its number: of two cars waiting for each other the lower goes first */
  id: number;
  waited: number;
  /** Honks when it has waited this long */
  honkAt: number;
  /** It waits for something quiet (Obstacle.quiet), or behind a car that does: no honk */
  quiet: boolean;
  key: string;
  solid: boolean;
  /** Where it is now, for the others to stop behind */
  x: number;
  z: number;
  yaw: number;
  y: number;
  kind: string;
  /** Taken by a player (setOut); then `away` until its place on the road is out of sight */
  out: boolean;
  away: boolean;
  audio: { at: PannerNode; engine: OscillatorNode; hum: GainNode; road: GainNode; filter: BiquadFilterNode; tyres: BiquadFilterNode; src: AudioBufferSourceNode } | null;
  /** What its tyres roll on, and its axles over the slabs' joints (world/roadFeel.ts): near the eye */
  tread: Tread;
  joints: Joints;
}

/**
 * The geometry of one material's part of a model, each vertex in `color` (linear) times the shade baked into
 * the model's corners, and with the part's roughness and metalness (`finish`, see finished). `alpha`: how much of
 * what is behind it it hides (the glass; the other materials don't read it).
 */
function coloured(g: THREE.BufferGeometry, matrix: THREE.Matrix4, color: THREE.Color, alpha: number, finish: [number, number]): THREE.BufferGeometry {
  const { position, normal, color: shade } = g.attributes; // packed in the file (meshopt): read value by value
  const n = position.count;
  const p = new Float32Array(n * 3);
  const d = new Int8Array(n * 4);
  const c = new Uint16Array(n * 4);
  const f = new Uint8Array(n * 4);
  const v = new THREE.Vector3();
  const turn = new THREE.Matrix3().getNormalMatrix(matrix);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(p, i * 3);
    v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().multiplyScalar(127);
    d.set([Math.round(v.x), Math.round(v.y), Math.round(v.z)], i * 4);
    const s = shade ? shade.getX(i) : 1;
    c.set([color.r * s * 65535, color.g * s * 65535, color.b * s * 65535, alpha * 65535], i * 4);
    f.set([finish[0] * 255, finish[1] * 255], i * 4);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(d, 4, true));
  out.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
  out.setAttribute('finish', new THREE.BufferAttribute(f, 4, true));
  out.setIndex([...(g.index ? (g.index.array as Iterable<number>) : Array.from({ length: n }, (_, i) => i))]);
  return out;
}

const merge = (list: THREE.BufferGeometry[]) => (list.length ? mergeGeometries(list) : new THREE.BufferGeometry());

/** A car's paint: clear-coated, the sides mirroring the sky over a darker ground (world/car.ts), for Medium and up. */
function coatedPaint(color: THREE.ColorRepresentation = '#ffffff'): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, color, roughness: 0.32, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 });
  horizonReflection(m);
  mirrorStreet(m, 0.7);
  snowOnCar(m); // the parked ones: the snow blows off those that drive
  return m;
}

/** The paint for Low and phones, and for every car far off: one layer, a little glossier. */
function plainPaint(color: THREE.ColorRepresentation = '#ffffff'): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, color, roughness: 0.25, metalness: 0.3, envMapIntensity: 1.3 });
  horizonReflection(m);
  snowOnCar(m);
  return m;
}

/**
 * The windows and the lenses: each part's own colour and alpha in its corners. Real glass mirrors more the flatter you
 * look along it, whatever its tint (Fresnel), so there it also hides more of what is behind it.
 */
function glassPaint(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'StreetGlass', vertexColors: true, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.5 });
  horizonReflection(m);
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float gpFacing = saturate( dot( normal, normalize( vViewPosition ) ) );
      diffuseColor.a = mix( diffuseColor.a, 1.0, 0.04 + 0.9 * pow( 1.0 - gpFacing, 4.0 ) );
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'traffic-glass';
  mirrorStreet(m);
  snowOnCar(m);
  return m;
}

/** The soft dark patch under a car (a blurred rectangle), shared by all of them. */
function shadowMaterial(): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.filter = 'blur(5px)';
  g.fillStyle = 'rgba(0,0,0,0.75)';
  g.fillRect(7, 7, 18, 50);
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: '#000000' });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  return mat;
}

let noise: AudioBuffer | null = null;
function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise?.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

/**
 * The sound, once the page has been clicked or tapped: an audio context made before that starts
 * suspended (the browsers' autoplay rule), so these sounds don't make it.
 */
export function audio(): AudioContext | null {
  return (navigator.userActivation?.hasBeenActive ?? true) ? sound.context() : null;
}

/** A short two-tone horn from (x, y, z). */
function honk(x: number, y: number, z: number): void {
  const c = audio();
  const at = sound.at(x, y, z, 6);
  if (!c || !at) return;
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
  g.gain.setValueAtTime(0.12, t + 0.32);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1800;
  for (const hz of [415, 523]) {
    const o = c.createOscillator();
    o.type = 'square';
    o.frequency.value = hz;
    o.connect(f);
    o.start(t);
    o.stop(t + 0.42);
  }
  f.connect(g).connect(at);
}

export class Traffic {
  readonly group = new THREE.Group();
  private offset = Date.now() / 1000 - performance.now() / 1000; // shared clock minus local, in seconds
  private models = new Map<Kind, Model>();
  private wheelGeo = new THREE.BufferGeometry();
  private wheelClose: THREE.BufferGeometry | null = null;
  private fetching = false;
  private rest = finished(new THREE.MeshStandardMaterial({ name: 'Street', vertexColors: true, roughness: 0.6, metalness: 0.1 }));
  /** The moving cars' headlights: as the rest by day, glowing at night */
  private lampMat = finished(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, emissive: '#ffdcaa', emissiveIntensity: 0 }));
  /** Tinted glass you can just see the cabin through, mirroring the sky (as the Teslas', world/car.ts) */
  private glassMat = glassPaint();
  /** The parked cars' paint: near in full (clear-coated or plain by the preset), far always plain */
  /** What the tyres throw up (main.ts; world/wheelFx.ts) */
  tyres: WheelFx | null = null;
  private parkedPaint: [THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial] = [coatedPaint(), plainPaint()];
  /** Clear-coated paint (Medium and up, not on phones): roadLife sets it each frame */
  fine = true;
  private dressed = true;
  private shadow = shadowMaterial();
  private plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private movers: Mover[] = [];
  private parked: { kind: number; matrix: THREE.Matrix4; color: THREE.Color; x: number; y: number; z: number; yaw: number; paint: string; wheels: THREE.Matrix4[]; patch: THREE.Matrix4; out: boolean; under?: boolean }[] = [];
  /** The first parked car's block in the collision world */
  private blocks = 0;
  private outs = '';
  /** Per model, close by, near and far (kind * 3 + level); the glass not far */
  private parkedMeshes: { paint: THREE.InstancedMesh; rest: THREE.InstancedMesh; glass: THREE.InstancedMesh | null }[] = [];
  /** Per model, close by and near (kind * 2 + level), what lies on the parked cars when it has snowed (world/snowBlanket.ts), made with the first snow */
  private blankets: (THREE.InstancedMesh | null)[] = [];
  /** Per model, the parked cars' shadow: the simple model, only in the sun's map (not on Low and phones) */
  private parkedCasters: THREE.InstancedMesh[] = [];
  private casterMat = new THREE.MeshBasicMaterial();
  /** The wheels close by and near (far ones are in the simple model) */
  private parkedWheels: THREE.InstancedMesh[] = [];
  private parkedShadows: THREE.InstancedMesh | null = null;
  private wait = 0;
  private last = 0; // the shared clock at the last update
  private lastEye = new THREE.Vector3(Infinity, 0, Infinity);
  private p = { x: 0, z: 0 };
  private q = { x: 0, z: 0 };
  /** m from the eye within which parked cars are drawn (less on Low and phones) */
  reach = 200;
  /** m: closer than this a car is drawn in full, with its wheels; further, the simple model */
  near = 60;
  /** m: closer than this with everything there is (0 on Low and phones, which never fetch it) */
  close = 0;
  /** Contact shadows under the cars (not on Low and phones) */
  shadows = true;

  constructor(private world: World, private groundAt: (x: number, z: number) => number, private roadAt: (x: number, z: number) => number) {
  }

  /** Line up with the server's clock (ms since 1970), so all players see the cars in the same place. */
  setClock(serverMs: number): void {
    this.offset = serverMs / 1000 - performance.now() / 1000;
  }

  private get now(): number {
    return performance.now() / 1000 + this.offset;
  }

  /** A file of models: a node's parts by material, in vertex colours (the paint white, to be tinted) with their finish. */
  private async read(url: string) {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    return (name: string) => {
      const parts: Record<string, THREE.BufferGeometry[]> = {};
      const node = gltf.scene.getObjectByName(name);
      node?.updateWorldMatrix(true, true);
      node?.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const wheel = name.startsWith('wheel');
        const close = name.endsWith('_close');
        const far = name.endsWith('_far') && mat.name in SEE_THROUGH; // in with the paint
        // The gaps between the panels in the paint, in a dark shade of its own colour: black ones break into dots.
        const color = mat.name === 'Gap' && !wheel ? new THREE.Color().setScalar(close ? 0.06 : 0.45) : mat.name === 'Paint' ? new THREE.Color(1, 1, 1) : far ? new THREE.Color(GLASS, GLASS, GLASS * 1.15) : mat.color;
        (parts[mat.name] ??= []).push(coloured(mesh.geometry, mesh.matrixWorld, color, far ? 1 : SEE_THROUGH[mat.name] ?? 1, [mat.roughness, mat.metalness]));
      });
      const pick = (...names: string[]) => merge(names.flatMap((n) => parts[n] ?? []));
      /** Every part but these */
      const others = (...names: string[]) => pick(...Object.keys(parts).filter((n) => !names.includes(n)));
      const seeThrough = Object.keys(SEE_THROUGH);
      const all = (): Parts => ({ paint: pick('Paint', 'Gap'), glass: pick(...seeThrough), rest: others('Paint', 'Gap', 'Tail', 'Lamp', ...seeThrough), tail: pick('Tail'), lamp: pick('Lamp') });
      return { node, pick, others, all };
    };
  }

  /** The full models, once, for the cars close by: after the rest is in, and only where they are drawn. */
  private async fetchClose(): Promise<void> {
    if (this.fetching || !this.parkedMeshes.length) return;
    this.fetching = true;
    try {
      const partsOf = await this.read('/models/traffic_close.glb');
      const wheel = partsOf('wheel_close').others();
      for (const [k, kind] of KINDS.entries()) {
        const parts = partsOf(`${kind}_close`).all();
        this.models.get(kind)!.close = parts;
        const { paint, rest, glass } = this.parkedMeshes[k * 3];
        paint.geometry = parts.paint;
        rest.geometry = merge([parts.rest, parts.tail, parts.lamp]);
        glass!.geometry = parts.glass;
      }
      this.parkedWheels[0].geometry = wheel;
      this.wheelClose = wheel;
      this.wait = 0;
    } catch {
      // Without them the cars close by stay the near ones.
    }
  }

  /** How a car this far off is drawn: 0 everything, 1 near, 2 the simple model. */
  private levelAt(d: number): number {
    return d < this.close && this.wheelClose ? 0 : d < this.near ? 1 : 2;
  }

  /** The models and the routes (fetched now), the parked cars and their blocks. */
  async load(data: RoadsData): Promise<void> {
    const partsOf = await this.read('/models/traffic.glb');
    this.wheelGeo = partsOf('wheel').others();
    for (const kind of KINDS) {
      const { node, all } = partsOf(kind);
      const far = partsOf(kind + '_far');
      const parts = all();
      if (!node) continue;
      const u = node.userData as { axles: number[]; track: number; wheel: number; length: number; width: number; height: number };
      this.models.set(kind, {
        ...parts,
        close: null,
        spots: spotsFrom(pointsOf(parts.lamp), pointsOf(parts.tail), boxSpots(u.length, u.width)),
        far: { paint: far.pick('Paint', ...Object.keys(SEE_THROUGH)), rest: far.others('Paint', ...Object.keys(SEE_THROUGH)) },
        axles: [-u.axles[0], -u.axles[1]], // the nose is at +y in Blender, -z here
        track: u.track,
        wheel: u.wheel,
        length: u.length,
        width: u.width,
        height: u.height,
      });
    }
    if (!this.wheelGeo.attributes.position || this.models.size < KINDS.length) return;
    streetSource((kind) => this.partsFor(kind));
    this.addRoutes(data.routes);
    this.addParked(data.parked);
    // A car that drives by far off takes the plain paint. The parked ones wear it as many copies: another shader (0.4 s at a landing).
    hangSpares(this.group, new THREE.Mesh(this.models.get(KINDS[0])!.paint, this.parkedPaint[1]));
  }

  /** A model's shapes for a car somebody drives (world/streetCar.ts): everything there is where that is drawn at all. */
  private async partsFor(kind: Kind): Promise<StreetParts> {
    if (this.close > 0) await this.fetchClose();
    const m = this.models.get(kind)!;
    const g = (this.close > 0 && m.close) || m;
    return { paint: g.paint, rest: g.rest, glass: g.glass, tail: g.tail, lamp: g.lamp, wheel: (g === m.close && this.wheelClose) || this.wheelGeo, far: m.far, restMat: this.rest, glassMat: this.glassMat, axles: m.axles, track: m.track, wheelR: m.wheel };
  }

  /**
   * The village's cars players have now (their ids, shared/streetCars.mjs): not drawn here, nothing to bump into, until
   * they are back. One of the traffic comes back on its route where you don't see it appear.
   */
  setOut(ids: readonly string[]): void {
    const key = ids.join();
    if (key === this.outs) return;
    this.outs = key;
    const out = new Set(ids);
    this.parked.forEach((p, n) => {
      const o = out.has(streetId('parked', n));
      if (o === p.out) return;
      p.out = o;
      this.world.setSolid(this.blocks + n, !o);
      this.wait = 0;
    });
    this.movers.forEach((c, n) => {
      const o = out.has(streetId('traffic', n));
      if (o && !c.out) this.hide(c);
      if (!o && c.out) c.away = true;
      c.out = o;
    });
  }

  /** The village's car nearest to you that you can take now: parked within `reach` m, or driving by slowly enough. */
  nearest(x: number, z: number, feet: number, reach: number): StreetNear | null {
    let best: StreetNear | null = null;
    const far = (o: { x: number; z: number; yaw: number }, length: number, width: number) => {
      const fx = -Math.sin(o.yaw);
      const fz = -Math.cos(o.yaw);
      const dx = x - o.x;
      const dz = z - o.z;
      return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - length / 2), Math.max(0, Math.abs(-dx * fz + dz * fx) - width / 2));
    };
    for (const [n, p] of this.parked.entries()) {
      if (p.out || Math.abs(p.x - x) > 6 || Math.abs(p.z - z) > 6 || Math.abs(p.y - feet) > 1) continue;
      const m = this.models.get(KINDS[p.kind])!;
      const d = far(p, m.length, m.width);
      if (d < reach && (!best || d < best.d)) best = { id: streetId('parked', n), kind: streetKind(KINDS[p.kind], p.paint), d, x: p.x, y: p.y, z: p.z, yaw: p.yaw, move: null };
    }
    for (const [n, c] of this.movers.entries()) {
      if (c.hidden || c.out || c.v > STREET.jackSpeed || Math.abs(c.y - feet) > 1.2) continue;
      const d = far(c, c.model.length, c.model.width);
      if (d < STREET.jackReach && (!best || d < best.d)) best = { id: streetId('traffic', n), kind: c.kind, d, x: c.x, y: c.y, z: c.z, yaw: c.yaw, move: { v: c.v, leg: c.leg, s: c.s } };
    }
    return best;
  }

  /** Whether one of the village's cars is within `r` m of `at` (its paint mirrors the street: world/carPaint.ts). */
  within(at: THREE.Vector3, r: number): boolean {
    const by = (o: { x: number; y: number; z: number }) => Math.abs(o.x - at.x) < r && Math.abs(o.z - at.z) < r && Math.abs(o.y - at.y) < r;
    return this.parked.some((p) => !p.out && by(p)) || this.movers.some((c) => !c.hidden && !c.out && by(c));
  }

  /** The village's cars with their middle within `r` m along x and z, parked and driving (world/carCrashes.ts). */
  around(x: number, z: number, r: number): StreetNear[] {
    const list: StreetNear[] = [];
    const by = (o: { x: number; z: number }) => Math.abs(o.x - x) < r && Math.abs(o.z - z) < r;
    for (const [n, p] of this.parked.entries()) {
      if (!p.out && by(p)) list.push({ id: streetId('parked', n), kind: streetKind(KINDS[p.kind], p.paint), d: 0, x: p.x, y: p.y, z: p.z, yaw: p.yaw, move: null });
    }
    for (const [n, c] of this.movers.entries()) {
      if (!c.hidden && !c.out && by(c)) list.push({ id: streetId('traffic', n), kind: c.kind, d: 0, x: c.x, y: c.y, z: c.z, yaw: c.yaw, move: { v: c.v, leg: c.leg, s: c.s } });
    }
    return list;
  }

  /** Whether (x, z) lies where the traffic drives: a car left there goes back sooner (shared goesBack). */
  inLane(x: number, z: number): boolean {
    return onRoute(new Set(this.movers.map((c) => c.route)), x, z);
  }

  /** Car `n` of the traffic as it drives here now, for the people in it and for stopping it; null while it isn't on the road. */
  mover(n: number): { body: THREE.Object3D; kind: string; x: number; y: number; z: number; yaw: number; v: number; near: boolean } | null {
    const c = this.movers[n];
    return c && !c.hidden ? { body: c.body, kind: c.kind, x: c.x, y: c.y, z: c.z, yaw: c.yaw, v: c.v, near: c.group.visible && c.level < 2 } : null;
  }

  /** Where car `id` of the traffic stands once it has rolled on `m` metres; null when it isn't on the road. */
  stopsAt(id: string, m: number): { x: number; y: number; z: number; yaw: number } | null {
    const at = streetOf(id);
    const c = at?.what === 'traffic' ? this.movers[at.n] : null;
    if (!c || c.hidden) return null;
    const p = poseAt(c.route.legs[c.leg], c.s + m);
    return { ...p, y: this.roadAt(p.x, p.z) };
  }

  /** A parked car's own place; null for one of the traffic. */
  homeOf(id: string): { x: number; z: number; yaw: number } | null {
    const at = streetOf(id);
    return at?.what === 'parked' ? this.parked[at.n] ?? null : null;
  }

  /** Each car of the traffic near enough to be drawn in full, as it drives now: what it runs into (world/looseMovers.ts). */
  eachDriving(fn: (n: number, x: number, y: number, z: number, yaw: number, length: number, width: number) => void): void {
    this.movers.forEach((c, n) => {
      if (!c.hidden && !c.out && c.group.visible && c.level < 2) fn(n, c.x, c.y, c.z, c.yaw, c.model.length, c.model.width);
    });
  }

  get moverCount(): number {
    return this.movers.length;
  }

  private addRoutes(routes: RoadsData['routes']): void {
    for (const r of routes) {
      const route = makeRoute(r);
      for (const [kind, paint, phase] of r.cars) {
        const model = this.models.get(kind as Kind)!;
        const group = new THREE.Group();
        const frame = new THREE.Group(); // on the road's slope, with the wheels; the body leans on it, on its springs
        const body = new THREE.Group();
        frame.add(body);
        group.add(frame);
        body.rotation.order = 'YXZ';
        const paints: Mover['paints'] = [coatedPaint(paint), plainPaint(paint)];
        const tail = new THREE.MeshStandardMaterial({ color: '#7a1010', roughness: 0.3, emissive: '#ff2020', emissiveIntensity: 0.15 });
        const meshes = [
          new THREE.Mesh(model.paint, paints[this.fine ? 0 : 1]),
          new THREE.Mesh(model.rest, this.rest),
          new THREE.Mesh(model.tail, tail),
          new THREE.Mesh(model.lamp, this.lampMat),
          new THREE.Mesh(model.glass, this.glassMat),
        ];
        for (const m of meshes) {
          m.castShadow = true;
          m.receiveShadow = true;
          m.userData.material = 'steel'; // bullets spark off it
          m.userData.vehicle = true; // their holes go with it (see Decals)
          body.add(m);
        }
        meshes[3].castShadow = false; // too small for a shadow of its own, and a draw call less there
        meshes[4].castShadow = false; // the sun shines in through the windows
        meshes[4].userData.material = 'black_glass';
        const wheels: THREE.Object3D[] = [];
        const front: THREE.Object3D[] = [];
        for (const [k, az] of model.axles.entries()) {
          for (const side of [-1, 1]) {
            const pivot = new THREE.Group();
            pivot.position.set((side * model.track) / 2, model.wheel, az);
            pivot.rotation.order = 'YXZ';
            const w = new THREE.Mesh(this.wheelGeo, this.rest);
            w.scale.setScalar(model.wheel / 0.32);
            if (side < 0) w.rotation.y = Math.PI; // the rim's face outwards
            w.castShadow = true;
            w.userData.ignoreRay = true;
            pivot.add(w);
            frame.add(pivot);
            wheels.push(pivot);
            if (k === 0) front.push(pivot);
          }
        }
        const patch = new THREE.Mesh(this.plane, this.shadow);
        patch.scale.set(model.width + 0.7, 1, model.length + 0.7);
        patch.position.y = 0.03;
        patch.userData.ignoreRay = true;
        patch.renderOrder = 2;
        group.add(patch);
        group.visible = false;
        this.group.add(group);
        this.movers.push({
          route, phase, model, group, frame, body, motion: new CarBody(), turnRate: 0, touch: [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, slip: 0, mat: 'road' })), wheels, front, tail, paints, parts: meshes, level: 1, leg: -1, s: 0, v: 0, spin: 0, hidden: true, gap: Infinity, blocker: null, id: this.movers.length, waited: 0, honkAt: 3, quiet: false,
          key: `traffic-${this.movers.length}`, solid: false, x: 0, z: 0, yaw: 0, y: 0, kind: streetKind(kind as Kind, paint), out: false, away: false, audio: null, tread: 'asphalt', joints: new Joints(), brake: false, slot: carLights.reserve(),
        });
      }
    }
  }

  private addParked(list: RoadsData['parked']): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const blocks = [];
    for (const [x, z, yaw, kind, paint] of list) {
      const model = this.models.get(KINDS[kind])!;
      const y = this.groundAt(x, z);
      q.setFromAxisAngle(up, yaw);
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      const outwards = [new THREE.Quaternion().setFromAxisAngle(up, Math.PI), new THREE.Quaternion()]; // the rim's face outwards
      const wheels = model.axles.flatMap((az) => [-1, 1].map((side) => {
        const sc = model.wheel / 0.32;
        return matrix.clone().multiply(m.compose(new THREE.Vector3((side * model.track) / 2, model.wheel, az), outwards[side < 0 ? 0 : 1], new THREE.Vector3(sc, sc, sc)));
      }));
      const patch = new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.03, z), q, new THREE.Vector3(model.width + 0.7, 1, model.length + 0.7));
      this.parked.push({ kind, matrix, color: new THREE.Color(PAINTS[paint]), x, y, z, yaw, paint: PAINTS[paint], wheels, patch, out: false });
      // A block to walk and drive into, its outline the car's.
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const hl = model.length / 2 - 0.05;
      const hw = model.width / 2 - 0.02;
      const ring = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]): [number, number] => [x + fx * hl * a - fz * hw * b, z + fz * hl * a + fx * hw * b]);
      blocks.push({ m: 'car', y0: y + 0.2, y1: y + model.height - 0.05, p: [ring], n: 'Car' });
    }
    this.blocks = this.world.addPrisms(blocks);
    const count = (k: number) => Math.max(1, this.parked.filter((p) => p.kind === k).length);
    this.parkedMeshes = KINDS.flatMap((kind, k) => {
      const model = this.models.get(kind)!;
      // Close by the near one's shapes until the full ones are in (fetchClose).
      return [model, model, model.far].map((g) => {
        const near = g === model;
        const paint = new THREE.InstancedMesh(g.paint, this.parkedPaint[near && this.fine ? 0 : 1], count(k));
        paint.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count(k) * 3), 3);
        const rest = new THREE.InstancedMesh(near ? merge([model.rest.clone(), model.tail.clone(), model.lamp.clone()]) : g.rest, this.rest, count(k));
        const glass = near ? new THREE.InstancedMesh(model.glass, this.glassMat, count(k)) : null;
        for (const mesh of [paint, rest, glass]) {
          if (!mesh) continue;
          mesh.count = 0;
          mesh.receiveShadow = true;
          mesh.userData.material = mesh === glass ? 'black_glass' : 'steel';
          this.group.add(mesh);
        }
        return { paint, rest, glass };
      });
    });
    this.casterMat.visible = this.fine;
    this.parkedCasters = KINDS.map((kind, k) => {
      const far = this.models.get(kind)!.far;
      const whole = merge([far.paint, far.rest]);
      const shape = new THREE.BufferGeometry().setAttribute('position', whole.getAttribute('position')).setIndex(whole.index);
      const mesh = new THREE.InstancedMesh(shape, this.casterMat, count(k));
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.layers.set(CAST_LAYER);
      mesh.userData.ignoreRay = true;
      this.group.add(mesh);
      return mesh;
    });
    this.parkedWheels = [0, 1].map(() => new THREE.InstancedMesh(this.wheelGeo, this.rest, this.parked.length * 4 || 1));
    for (const mesh of this.parkedWheels) {
      mesh.userData.ignoreRay = true;
      mesh.receiveShadow = true;
    }
    this.parkedShadows = new THREE.InstancedMesh(this.plane, this.shadow, this.parked.length || 1);
    this.parkedShadows.userData.ignoreRay = true;
    this.parkedShadows.renderOrder = 2;
    for (const mesh of [...this.parkedWheels, this.parkedShadows]) {
      mesh.count = 0;
      this.group.add(mesh);
    }
    this.lastEye.set(Infinity, 0, Infinity);
    this.wait = 0;
  }

  /** The snow on a model's parked cars. */
  private blanketFor(kind: Kind, level: number, most: number): THREE.InstancedMesh | null {
    const { paint, rest, glass } = this.models.get(kind)!;
    const shape = blanketShape(`parked-${kind}-${level}`, () => [topOf(paint), topOf(rest), topOf(glass, true)], level ? 0.09 : undefined);
    return shape && blanket(new THREE.InstancedMesh(shape, blanketMaterial(), most), this.group);
  }

  /** The parked cars within reach of the eye into their instanced meshes: near ones in full, with wheels. */
  private refreshParked(eye: THREE.Vector3): void {
    const counts = this.parkedMeshes.map(() => 0);
    const casts = this.parkedCasters.map(() => 0);
    const snows = KINDS.flatMap(() => [0, 0]);
    const lies = blanketLies();
    if (lies && this.blankets.length < snows.length) { // one model at a time, so no picture waits for all of them
      const k = this.blankets.length / 2;
      this.blankets.push(...[0, 1].map((level) => this.blanketFor(KINDS[k], level, this.parkedCasters[k].instanceMatrix.count)));
    }
    const wheels = [0, 0];
    let shadows = 0;
    for (const p of this.parked) {
      if (p.out) continue;
      const d2 = (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2;
      if (d2 > this.reach ** 2) continue;
      const level = this.levelAt(Math.sqrt(d2));
      const k = p.kind * 3 + level;
      const { paint, rest, glass } = this.parkedMeshes[k];
      const i = counts[k]++;
      paint.setMatrixAt(i, p.matrix);
      paint.setColorAt(i, p.color);
      rest.setMatrixAt(i, p.matrix);
      glass?.setMatrixAt(i, p.matrix);
      this.parkedCasters[p.kind].setMatrixAt(casts[p.kind]++, p.matrix);
      if (level < 2) for (const w of p.wheels) this.parkedWheels[level].setMatrixAt(wheels[level]++, w);
      if (level < 2 && lies && !(p.under ??= blankets.roofed(p.x, p.y + this.models.get(KINDS[p.kind])!.height, p.z))) this.blankets[p.kind * 2 + level]?.setMatrixAt(snows[p.kind * 2 + level]++, p.matrix);
      if (this.shadows) this.parkedShadows!.setMatrixAt(shadows++, p.patch);
    }
    // An empty one is hidden: no draw call for it.
    const show = (mesh: THREE.InstancedMesh, n: number) => {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (n) mesh.computeBoundingSphere();
    };
    this.parkedMeshes.forEach(({ paint, rest, glass }, k) => {
      show(paint, counts[k]);
      show(rest, counts[k]);
      if (glass) show(glass, counts[k]);
      if (paint.instanceColor) paint.instanceColor.needsUpdate = true;
    });
    this.parkedCasters.forEach((mesh, k) => show(mesh, casts[k]));
    this.blankets.forEach((mesh, k) => mesh && show(mesh, mesh.userData.ready ? snows[k] : 0));
    this.parkedWheels.forEach((mesh, level) => show(mesh, wheels[level]));
    show(this.parkedShadows!, shadows);
  }

  /**
   * Every frame: each car along its timetable, stopping for what is in its lane (`obstacles`: the
   * players; `cars`: the players' cars); the parked cars near the eye now and then.
   */
  update(dt: number, eye: THREE.Vector3, obstacles: Obstacle[], cars: OtherCar[], far: number): void {
    if (this.fine !== this.dressed) {
      // The graphics preset changed: clear-coated paint on Medium and up, plain on Low and phones.
      this.dressed = this.fine;
      this.casterMat.visible = this.fine; // the parked cars' shadow: Medium and up, as the posts' (world/surroundings.ts)
      this.parkedMeshes.forEach(({ paint }, k) => {
        if (k % 3 < 2) paint.material = this.parkedPaint[this.fine ? 0 : 1];
      });
      for (const c of this.movers) c.parts[0].material = c.paints[this.fine && c.level < 2 ? 0 : 1];
    }
    if (this.close > 0) void this.fetchClose();
    this.wait -= dt;
    if (this.parked.length && (this.wait <= 0 || eye.distanceToSquared(this.lastEye) > 400)) {
      this.wait = 0.4;
      this.lastEye.copy(eye);
      this.refreshParked(eye);
    }
    if (!this.movers.length) return;
    // The cars go by the clock, not the frame's (capped) time: slow frames don't put them behind.
    const now = this.now;
    const step = this.last ? Math.min(1, Math.max(0, now - this.last)) : dt;
    this.last = now;
    // What the cars stop for: people, the players' cars (two circles each) and each other.
    const circles: (Obstacle & { own?: Mover })[] = [...obstacles];
    for (const c of cars) {
      const fx = -Math.sin(c.yaw);
      const fz = -Math.cos(c.yaw);
      if (c.empty) {
        circles.push({ x: c.x, z: c.z, r: 0.5, quiet: true });
        continue;
      }
      const r = c.spec.width / 2;
      const d = c.spec.length / 2 - r;
      circles.push({ x: c.x + fx * d, z: c.z + fz * d, r }, { x: c.x - fx * d, z: c.z - fz * d, r });
    }
    for (const c of this.movers) {
      if (c.hidden) continue;
      const fx = -Math.sin(c.yaw);
      const fz = -Math.cos(c.yaw);
      const r = c.model.width / 2;
      const d = c.model.length / 2 - r;
      circles.push({ x: c.x + fx * d, z: c.z + fz * d, r, own: c }, { x: c.x - fx * d, z: c.z - fz * d, r, own: c });
    }
    // In steps of at most 0.1 s, so a long frame (a hitch) doesn't carry a car past what it stops for.
    const n = Math.ceil(step / 0.1) || 1;
    for (let k = 0; k < n; k++) for (const c of this.movers) this.step(c, step / n, eye, circles, far);
    this.lights();
  }

  private step(c: Mover, dt: number, eye: THREE.Vector3, circles: (Obstacle & { own?: Mover })[], far: number): void {
    if (c.out) return;
    const plan = scheduled(c.route, c.phase, this.now);
    if (!plan) {
      this.hide(c);
      c.away = false;
      return;
    }
    const leg = c.route.legs[plan.leg];
    if (c.away) {
      const at = pointAt(leg, plan.s, this.p);
      if (Math.hypot(at.x - eye.x, at.z - eye.z) < 130) return; // it was taken and is back: not out of thin air before your eyes
      c.away = false;
    }
    // How far it is behind its timetable (round a loop, the way round to it).
    let behind = plan.s - c.s;
    if (leg.loop) behind = (((behind % leg.length) + leg.length) % leg.length + 5) % leg.length - 5;
    const seen = Math.hypot(c.x - eye.x, c.z - eye.z) < 200;
    if (plan.leg !== c.leg || c.hidden || behind < -1 || (behind > 400 && !seen)) {
      // A new leg (or it just came into being, or fell far behind out of sight): where the timetable has it.
      c.leg = plan.leg;
      c.s = plan.s;
      c.v = plan.v;
      c.waited = 0;
      behind = 0;
    }
    // How fast it wants to go: its timetable's speed here, a little more while it is behind.
    let want = speedAt(leg, c.s) * (1 + Math.min(CATCH_UP, behind / 40));
    // Someone or something in its lane ahead (near a point of its path): stop 2 m short of it.
    const half = c.model.width / 2;
    let gap = Infinity;
    let who: Mover | null = null;
    let quiet = false;
    const sight = sightFor(c.v, c.model.length);
    for (let m = LOOK; m <= sight && gap === Infinity; m += LOOK) {
      const ahead = pointAt(leg, c.s + m, this.p);
      for (const o of circles) {
        if (o.own === c) continue;
        const dx = o.x - ahead.x;
        const dz = o.z - ahead.z;
        if (dx * dx + dz * dz < (half + o.r + 0.25) ** 2) {
          const g = Math.hypot(o.x - c.x, o.z - c.z) - c.model.length / 2 - o.r;
          if (g < gap) {
            gap = g;
            who = o.own ?? null;
            quiet = !!o.quiet || !!o.own?.quiet;
          }
        }
      }
    }
    // Two cars of the traffic in each other's way at a junction: the one with the lower number goes.
    if (who && who.blocker === c && c.id < who.id) gap = Infinity;
    c.blocker = gap < Infinity ? who : null;
    c.quiet = gap < Infinity && quiet;
    if (gap < Infinity) want = Math.min(want, speedFor(gap));
    const before = c.v;
    c.v = want > c.v ? Math.min(want, c.v + ACCEL * 1.4 * dt) : Math.max(want, c.v - brakeFor(c.v, gap) * dt);
    c.s += Math.min(c.v * dt, Math.max(0, behind)); // never ahead of its timetable
    c.s = leg.loop ? c.s % leg.length : Math.min(c.s, leg.length);
    c.gap = gap;
    // Waiting for someone: honk after 3 s, and every 10 s after.
    if (c.v < 0.3 && gap < 12) {
      c.waited += dt;
      if (c.waited > c.honkAt) {
        c.honkAt += 10;
        if (!c.quiet && Math.hypot(c.x - eye.x, c.z - eye.z) < 120) honk(c.x, this.roadAt(c.x, c.z) + 0.8, c.z);
      }
    } else if (c.v > 1) {
      c.waited = 0;
      c.honkAt = 3;
    }

    // Where it is and which way it faces: along the path from a little behind to a little ahead.
    const a = pointAt(leg, c.s - 1.6, this.p);
    const ax = a.x, az = a.z;
    const b = pointAt(leg, c.s + 1.6, this.q);
    const x = (ax + b.x) / 2;
    const z = (az + b.z) / 2;
    const yaw = Math.atan2(-(b.x - ax), -(b.z - az));
    const turn = Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw));
    c.x = x;
    c.z = z;
    const wasHidden = c.hidden;
    c.yaw = wasHidden ? yaw : c.yaw + turn;
    const dist = Math.hypot(x - eye.x, z - eye.z);
    c.hidden = false;
    c.group.visible = dist < Math.min(far, this.fine ? SIGHT : SIGHT_LOW);
    // On the slope: the body's height and pitch from the road under its axles.
    const fx = -Math.sin(c.yaw);
    const fz = -Math.cos(c.yaw);
    const wb = c.model.axles[1] - c.model.axles[0];
    const yf = this.roadAt(x + (fx * wb) / 2, z + (fz * wb) / 2);
    const yr = this.roadAt(x - (fx * wb) / 2, z - (fz * wb) / 2);
    const y = (yf + yr) / 2;
    c.y = y;
    if (c.group.visible) {
      const level = this.levelAt(dist - (dist > this.near ? 10 : 0));
      if (level !== c.level) {
        c.level = level;
        const far = level === 2;
        const g = level === 0 ? c.model.close! : c.model;
        c.parts[0].geometry = far ? c.model.far.paint : g.paint;
        c.parts[0].material = c.paints[far || !this.fine ? 1 : 0];
        c.parts[1].geometry = far ? c.model.far.rest : g.rest;
        c.parts[2].geometry = g.tail;
        c.parts[3].geometry = g.lamp;
        c.parts[4].geometry = g.glass;
        for (const m of c.parts.slice(2)) m.visible = !far; // the simple model has its lamps in the rest and its glass in the paint
        for (const w of c.wheels) {
          w.visible = !far; // and plain wheels of its own
          (w.children[0] as THREE.Mesh).geometry = level === 0 ? this.wheelClose! : this.wheelGeo;
        }
      }
      c.group.position.set(x, y, z);
      c.group.rotation.y = c.yaw;
      const accel = dt > 0 ? (c.v - before) / dt : 0;
      c.frame.rotation.x = Math.atan2(yf - yr, wb);
      // On its springs, as the cars you drive (world/carBody.ts): the nose up as it pulls away and down as it brakes, out of a bend.
      if (wasHidden || !(dt > 0)) {
        c.motion.reset();
        c.turnRate = 0;
      } else {
        c.turnRate += (turn / dt - c.turnRate) * (1 - Math.exp(-Math.min(dt, 0.1) * 8));
        c.motion.step(dt, Math.max(-8, Math.min(8, accel)) * 1.4, -c.v * c.turnRate);
        if (Math.random() < dt * 5) c.motion.kick((Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.03); // the road's unevenness
      }
      c.body.rotation.set(c.motion.pitch, 0, c.motion.roll);
      c.body.position.y = c.motion.heave;
      if (this.tyres && c.v > 3 && dist < 70) {
        for (let i = 0; i < 4; i++) {
          const out = ((i % 2 ? 1 : -1) * c.model.track) / 2;
          const back = -c.model.axles[i < 2 ? 0 : 1];
          Object.assign(c.touch[i], { x: x + fx * back - fz * out, y, z: z + fz * back + fx * out });
        }
        this.tyres.roll(c, dt, fx * c.v, fz * c.v, c.touch); // spray on a wet road (world/wheelFx.ts)
      }
      c.spin -= (c.v * dt) / c.model.wheel;
      const steer = Math.max(-0.5, Math.min(0.5, (turn / Math.max(0.05, c.v * dt)) * wb));
      for (const w of c.wheels) w.rotation.x = c.spin;
      for (const w of c.front) w.rotation.y = c.v > 0.2 ? steer : w.rotation.y;
      c.brake = accel < -0.8 || (c.v < 0.3 && gap < 12);
      c.tail.emissiveIntensity = c.brake ? 1.6 + 0.4 * carLights.night : 0.15 + 0.9 * carLights.night; // brighter at night
    }
    // A block for walking and driving into, near the eye.
    const solid = dist < NEAR_SOLID;
    if (solid) {
      const hl = c.model.length / 2;
      const hw = c.model.width / 2;
      this.world.setMoving(c.key, [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]): [number, number] => [x + fx * hl * p - fz * hw * q, z + fz * hl * p + fx * hw * q]), y + 0.2, y + c.model.height);
    } else if (c.solid) this.world.setMoving(c.key, null);
    c.solid = solid;
    this.hum(c, dist, y);
  }

  /** At night the moving cars drive with their lights on: the headlights glow, with their glows and pools (world/carLights.ts). */
  private lights(): void {
    const night = carLights.night;
    this.lampMat.emissiveIntensity = 2.5 * night;
    for (const c of this.movers) {
      if (night < 0.01 || !c.group.visible) {
        carLights.hide(c.slot);
        continue;
      }
      c.body.updateWorldMatrix(true, false);
      carLights.show(c.slot, c.body.matrixWorld, c.body.matrixWorld, c.model.spots, night, night * (c.brake ? 1 : 0.4));
    }
  }

  private hide(c: Mover): void {
    if (c.hidden) return;
    c.hidden = true;
    c.group.visible = false;
    c.leg = -1;
    if (c.solid) this.world.setMoving(c.key, null);
    c.solid = false;
    this.hum(c, Infinity, 0);
  }

  /** A petrol engine's low drone that rises with speed, and tyres on the road; only near the eye. */
  private hum(c: Mover, dist: number, y: number): void {
    if (dist > NEAR_SOUND + 20) {
      if (c.audio) {
        c.audio.engine.stop();
        c.audio.src.stop();
        c.audio.at.disconnect();
        c.audio = null;
      }
      return;
    }
    if (dist > NEAR_SOUND && !c.audio) return;
    const ctx = audio();
    if (!ctx) return;
    if (!c.audio) {
      // A plain stereo panner (not the game's HRTF one): it plays all the time it is near, so cheap.
      const at = ctx.createPanner();
      at.panningModel = 'equalpower';
      at.distanceModel = 'inverse';
      at.refDistance = 5;
      at.rolloffFactor = 1.1;
      at.maxDistance = 120;
      at.positionX.value = c.x;
      at.positionY.value = y + 0.5;
      at.positionZ.value = c.z;
      at.connect(sound.outside()!); // muffled through the walls indoors (sound.ts)
      const engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 220;
      const hum = ctx.createGain();
      hum.gain.value = 0;
      engine.connect(filter).connect(hum).connect(at);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx);
      src.loop = true;
      const tyres = ctx.createBiquadFilter();
      tyres.type = 'lowpass';
      tyres.frequency.value = 600;
      const road = ctx.createGain();
      road.gain.value = 0;
      src.connect(tyres).connect(road).connect(at);
      engine.start();
      src.start();
      c.audio = { at, engine, hum, road, filter, tyres, src };
    }
    const a = c.audio;
    const t = ctx.currentTime;
    a.at.positionX.setTargetAtTime(c.x, t, 0.05);
    a.at.positionY.setTargetAtTime(y + 0.5, t, 0.05);
    a.at.positionZ.setTargetAtTime(c.z, t, 0.05);
    // Second gear in town: about 1500 to 2500 rpm, four cylinders.
    const rpm = 900 + Math.min(1, c.v / 14) * 1700;
    a.engine.frequency.setTargetAtTime((rpm / 60) * 2, t, 0.15);
    a.filter.frequency.setTargetAtTime(180 + c.v * 12, t, 0.2);
    const fade = Math.min(1, (NEAR_SOUND + 20 - dist) / 20);
    a.hum.gain.setTargetAtTime(0.05 * fade, t, 0.2);
    // Its tyres by what they roll on, and each axle's knock over a joint between two slabs.
    if (laid.roads && dist < NEAR_JOINT) {
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
      for (const axle of [0, 1] as const) {
        const back = c.model.axles[axle];
        const on = laid.roads.at(c.x - fx * back, c.z - fz * back);
        if (axle === 0) c.tread = on?.tread ?? 'asphalt';
        if (c.joints.over(axle, on) && c.v > 1) beat(a.at, c.v, axle === 1, 0.8);
      }
    }
    const r = rolling(c.tread, c.v, mood.wet, mood.snow);
    a.tyres.frequency.setTargetAtTime(r.cut * (1 + 0.6 * mood.wet), t, 0.2);
    a.road.gain.setTargetAtTime((r.rush + 0.5 * r.hiss) * fade, t, 0.2);
  }

  /** The moving cars where they are now: position and heading. */
  get cars(): { x: number; z: number; yaw: number; length: number; width: number }[] {
    return this.movers.filter((c) => !c.hidden).map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, length: c.model.length, width: c.model.width }));
  }

  /** The village's cars within `r` m of (x, z), parked and driving: their outlines on the ground, for the minimap. */
  outlines(x: number, z: number, r: number): { ring: [number, number][]; y: number }[] {
    const out: { ring: [number, number][]; y: number }[] = [];
    const add = (o: { x: number; y: number; z: number; yaw: number }, length: number, width: number) => {
      if (Math.abs(o.x - x) > r || Math.abs(o.z - z) > r) return;
      const [s, c] = [Math.sin(o.yaw), Math.cos(o.yaw)];
      const at = (side: number, on: number): [number, number] => [o.x - s * on * length + c * side * width, o.z - c * on * length - s * side * width];
      out.push({ ring: [at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)], y: o.y });
    };
    for (const p of this.parked) {
      const m = p.out ? undefined : this.models.get(KINDS[p.kind]);
      if (m) add(p, m.length, m.width);
    }
    for (const c of this.movers) if (!c.hidden && !c.out) add(c, c.model.length, c.model.width);
    return out;
  }

  /** How many cars are drawn now: moving, parked. */
  get counts(): { moving: number; parked: number } {
    return { moving: this.movers.filter((c) => c.group.visible).length, parked: this.parkedMeshes.reduce((a, m) => a + m.paint.count, 0) };
  }
}
