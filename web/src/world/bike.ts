import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import BIKES from '../../shared/bike.json';
import { FLAG_BIKES } from '../../shared/flagFields.mjs';
import { answerGuess, bendShare, clearSpot, fallEnd, KNOCK, KNOCK_HOME_MS, knockBike, sweptHit, tumblePose, type Bend, type Fall } from '../../shared/bikeKnock.mjs';
import { boxesOverlap, boxPoints } from '../../shared/parking.mjs';
import { trailAt } from '../../shared/trail.mjs';
import type { BikeSample } from '../../shared/wire.mjs';
import { sway } from '../camWeight';
import { netClock, Track } from '../net/track';
import type { Body, Pose } from '../net/swat';
import { newBar, type Bar } from '../net/grip';
import type { Obstacle } from './car';
import type { Brush, Point, World } from './collision';
import { behind } from './behindWalls';
import { SADDLE_FAST, SADDLE_NEAR, Saddling, type BikeSeat, type Stood } from './bikeBoard';
import { FIRM, soilOf, Tail, TAIL, type Soil } from './bikeGround';
import { BODY, RiderBody } from './bikeBody';
import { AS_TOLD, BEND, Damped, Lean, leanFor, legsAt, scrubs, sharpest } from './bikeLean';
import { Effort, gearAt, NARROW, sprintShare } from './bikeRider';
import type { Rubs } from './bikeVoices';
import { BikeSound, ringBell } from './bikeSound';
import { pedalTilt, STAND, StandFoot } from './bikeStand';
import { alongside, pivoted, WALL, walkedRound } from './bikeWalls';
import { WHEELS, Wheels } from './bikeWheels';
import { mood } from './mood';
import { helmet } from './helmet';
import { before } from './quad';
import { BikeLamp } from './bikeLamp';
import { RiderEyes, SPOTS, Tremble, type Spot as Eyes } from './riderEyes';
import { heldBack, lowered, MTB, postAt, shockAt, Springs, swung, type BikeKind, type MtbMarks } from './mtb';
import { knock } from './propSound';
import { Joints, laid, rattle, type Tread, treadOf } from './roadFeel';
import { skidMarks } from './skidMarks';
import { waterLevel } from './water';
import type { WheelFx, WheelTouch } from './wheelFx';

/**
 * Bikes you can ride (shared/bike.json): one against the side wall of the main house, one at the
 * bungalow, and a few in racks by the portals in the village (the church, the school, Molenhoek
 * and the Sparrenhof). You get on with the Use key next to one and ride with the camera close
 * behind you: W (or R2, or the stick forward) pedals up to 25 km/h, a little faster downhill and
 * slower uphill (the relief, world/terrain.ts, under the two wheels), with Shift out of the saddle
 * and up to 40 (world/bikeRider.ts), S brakes and, standing,
 * walks it back; A and D steer and the bike leans into the turn. The jump key rings the bell. It
 * stops against walls, hedges, trees and people like a car, but it is narrow: it goes through
 * gates and along paths. Nobody gets hurt by it. Use again gets you off on the left; it stays on
 * its stand where you leave it.
 *
 * In multiplayer the server keeps who rides which bike (game.mjs): your position updates are the
 * bike's, and the others draw it from the server's ticks a little behind (net/track.ts), working
 * out from how it moves how it leans, steers, rolls and is pedalled, with your figure on it
 * pedalling (net/swat.ts). Like a car, a bike keeps you out of the fighting.
 *
 * The model is our own (tools/bike.py, web/public/models/bike.glb), its moving parts apart: the
 * frame, the fork and bars (turning about the steering axis), the wheels, the crank, the pedals
 * (kept level) and the stand. Every bike's part is one instance of one mesh, painted per vertex
 * (the paint tinted per bike), so all the bikes together are ten draws.
 *
 * A car driven into a bike nobody rides doesn't stop: the bike tips over, or is thrown aside and
 * lies on its side (shared/bikeKnock.mjs, `struck`). Alone that is where it lies; together it is a
 * guess at once, and the server's 'bike' message with `knock` gives the place (the fall bends to it,
 * or the bike stands back up when none comes). Getting on a lying bike stands it up. One left lying
 * unused goes back to its spot after KNOCK_HOME_MS (together the server sends it). A standing bike is
 * in the way of people walking and of other bikes, not of cars; a lying one is in nobody's way.
 *
 * The mountain bikes at the track in the woods (`kind` 'mtb' in shared/bike.json) are ridden and drawn by the same code with
 * numbers, a height, springs and a rider's stance of their own (world/mtb.ts); their model comes in when one is near.
 */

export interface BikeState {
  /** Which bike (shared/bike.json) */
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Who rides it, or null */
  rider: string | null;
  /** Knocked over by a car: 1 lying on its right side, -1 on its left, 0 (or missing) standing */
  lie?: number;
}

/**
 * A knocked bike's fall under way (shared/bikeKnock.mjs tumblePose), `t` ms of `ms` gone (below 0: held, the car not yet
 * there as this page draws it); `y0` the ground it stood on; `bend` the server's correction of this page's guess;
 * `heard` its clank played.
 */
interface Falling extends Fall {
  ms: number;
  t: number;
  y0: number;
  bend: Bend | null;
  heard: boolean;
}

/** Where a bike is or goes: lying (`lie` 1 or -1) or standing (0). */
interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  lie: number;
}

/** s: alone, a bike due back on its spot while something stands there tries again this much later */
const HOME_RETRY = 3;

export interface PedalInput {
  /** 0..1: pedalling */
  throttle: number;
  /** 0..1: braking, then walking it back */
  brake: number;
  /** -1 left .. 1 right */
  steer: number;
  /** The sprint key: out of the saddle, all the legs have (world/bikeRider.ts) */
  sprint?: boolean;
}

type Spec = { paint: string; village: boolean; park: { x: number; y: number; z: number; yaw: number }; kind?: string };

const G = 9.81;
const WB = 1.12; // m between the axles (tools/bike.py)
const WHEEL_R = 0.349; // m: 28 inch, 40 mm tyres
const GEAR = [2.1, 2.9] as const; // wheel turns per turn of the cranks: its hub's lowest gear and its highest (bikeRider.ts gearAt)
const CRANK = 0.17; // m: the cranks' length (tools/bike.py)
const PEDAL = BIKES.pedalSpeed; // m/s: pedalling adds nothing past 25 km/h
const MAX = BIKES.maxSpeed; // m/s: the most at all, downhill
const BACK = 1; // m/s: walking it back
const ACCEL = 2.2; // m/s2 the most pedalling gives, pulling away
const POWER = 450; // W a rider puts in, briskly: 25 km/h in about six seconds
const SPRINT = BIKES.sprintSpeed; // m/s: a sprint adds nothing past 40 km/h
const SPRINT_ACCEL = 3.8; // m/s2: its first strokes
const SPRINT_POWER = 1400; // W, standing on the pedals: 25 km/h in about two seconds and 40 in under six
const MASS = 95; // kg, rider and bike
const DRAG = 0.0035; // 1/m: the air, times v squared
const BRAKE = 5; // m/s2 with the brakes pulled all the way, on dry paving
const TURN_SLOW = 1.4; // rad/s: walking it round, standing
const LEAN_MAX = 0.62; // rad: as far as it goes over, 7 m round at 25 km/h and 18 at 40
const PARK_LEAN = -0.09; // rad: on its stand, leaning a little to the left
// The stand's leg from its pivot, down and out to the left (tools/bike.py stand(), in the GLB's axes), and folded up
// back along the chainstay: riding, it turns from the one to the other.
const STAND_DOWN = new THREE.Vector3(-0.15, -0.285, 0.05).normalize();
const STAND_UP = new THREE.Vector3(-0.035, 0.03, 0.3).normalize();
const FOLD = new THREE.Quaternion().setFromUnitVectors(STAND_DOWN, STAND_UP);
const NO_TURN = new THREE.Quaternion();
const CLEAR = 0.2; // m: kerbs and steps lower than this it rides over
const RIDER_H = 1.75; // m: the box it fills with its rider
const HALF_L = BIKES.length / 2;
const HALF_W = BIKES.width / 2;
const DRAW = 160; // m from the eye: further off a bike isn't drawn
const SPIN_STEP = 0.3; // rad: the most a wheel turns per frame on screen (faster, the spokes seem to stand)
const CRANK_STEP = 0.45; // rad: and the cranks (110 turns a minute at 30 pictures a second)
const HIPS = 0.927; // m: the figures' hip joints over their own floor, where they stay on a bike
const SIT_UP = 0.05; // m: those joints over the saddle's top (they were 0.18 over it: a rider hung over the saddle and reached no pedal)
const CAM_PITCH = 0.24;
/** The most down the big ramp and through the air after it (m/s): what the ramp was measured with, inside the server's room for a mountain bike. */
const RAMP_MAX = 14;
/** The big ramp's rails and the two posts at its foot lead a bike (shared/bigRamp.mjs guided): no wall to its box. */
const RAIL = (b: Brush) => b.name === 'ramprail' || b.name === 'ramppost';
const RAMP = (b: Brush) => !!b.name?.startsWith('ramp');
/** Steal the flag's bikes, in their team's colour (shared/flagFields.mjs) */
const BLUE_PAINT = '#1f4f8f';
const RED_PAINT = '#9a1c22';
// A bike on its side rests on its bars and a pedal, its middle this far up (m), and is lifted with its lean past a ridden one's.
const LIE_LIFT = 0.2;
const LIFT_FROM = Math.cos(0.6);
const LIFT_PER = LIE_LIFT / (LIFT_FROM - Math.cos(KNOCK.lie));
const PARTS = ['FramePaint', 'Frame', 'ForkPaint', 'Steer', 'WheelF', 'WheelR', 'Crank', 'PedalL', 'PedalR', 'Stand'] as const;

/** The city bikes, in the same words as the mountain bikes' (world/mtb.ts). */
const CITY: BikeKind = {
  model: '/models/bike.glb', parts: PARTS, painted: ['FramePaint', 'ForkPaint'], shadows: ['FramePaint', 'Frame', 'WheelF', 'WheelR'],
  wb: WB, wheel: WHEEL_R, gear: GEAR, crank: CRANK, sole: 0.014, pedal: PEDAL, max: MAX, accel: ACCEL, power: POWER, brake: BRAKE,
  sprint: { top: SPRINT, accel: SPRINT_ACCEL, power: SPRINT_POWER }, stands: { y: 1.075, back: 0.17, lean: 1 },
  slope: 0.3, lean: LEAN_MAX, tips: [16, 10], parked: PARK_LEAN, far: 3.6, farther: 0.07, over: 1.7,
};

const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/**
 * The speed pedalling keeps up on a `slope` (rise per metre, + uphill): 25 km/h on the flat, a tenth
 * less up a 1.2 % rise (the gentle roads between the church and Molenhoek), a tenth more down it;
 * at most a third less or more. The rider's effort stays the same; the hill changes what it buys.
 */
export function pedalCap(slope: number): number {
  return PEDAL * (1 - clamp(slope * 8, -0.3, 0.35));
}
/** Bike `k`'s pace on the ground it is on (bikeGround.ts). */
const paceOf = (k: Bike, slope: number): number => ((pedalCap(slope) * k.kind.pedal) / PEDAL) * k.soil.pace;
/** The same at a sprint: a hill does to it what it does to pedalling, and soft ground slows it (bikeRider.ts). */
const sprintCap = (k: Bike, slope: number): number => Math.min(k.kind.max, (pedalCap(slope) / PEDAL) * k.kind.sprint.top * sprintShare(k.tread, k.trail));

/** The model's parts, each in its own space with the game's colours on its points, and where each sits on the bike. */
interface Rig {
  geometry: Record<string, THREE.BufferGeometry>;
  rest: Record<string, THREE.Matrix4>;
  /** A mountain bike's: where its back triangle and shock turn */
  marks: MtbMarks | null;
  /** The steering's rest matrix inverted: what turns with the bars is turned about the axis */
  steerInv: THREE.Matrix4;
  saddle: THREE.Vector3;
  grips: [THREE.Vector3, THREE.Vector3];
  bb: THREE.Vector3;
}

/** A part's meshes in one geometry, in the part's own space, each material's colour painted on its points (the paint white). */
function partGeometry(node: THREE.Object3D): THREE.BufferGeometry {
  const toNode = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const parts: THREE.BufferGeometry[] = [];
  node.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    let g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toNode, o.matrixWorld));
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = new THREE.Color((o.material as THREE.MeshStandardMaterial).color);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) rgb.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    parts.push(g);
  });
  const merged = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

/** All bikes of one kind that are drawn: a mesh a part, those near enough in a row from the first (`rows`), the others cost nothing. */
interface Fleet {
  kind: BikeKind;
  rig: Rig | null;
  meshes: Record<string, THREE.InstancedMesh>;
  rows: (Bike | null)[];
  /** How many are drawn this frame */
  n: number;
  asked: boolean;
}

async function loadRig(kind: BikeKind, light: boolean): Promise<Rig> {
  const gltf = await new GLTFLoader().loadAsync(light && kind === MTB ? kind.model.replace('.glb', '_light.glb') : kind.model);
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const node = (name: string) => {
    const o = scene.getObjectByName(name);
    if (!o) throw new Error(`${kind.model} has no ${name}`);
    return o;
  };
  const geometry: Rig['geometry'] = {};
  const rest: Rig['rest'] = {};
  for (const p of kind.parts) {
    const n = node(p);
    geometry[p] = partGeometry(n);
    rest[p] = n.matrixWorld.clone();
  }
  const at = (name: string) => node(name).getWorldPosition(new THREE.Vector3());
  const marks = kind === MTB ? { pivot: at('Pivot'), shockA: at('ShockA'), shockB: at('ShockB'), arm: at('WheelR').sub(at('Pivot')) } : null;
  return {
    geometry, rest, marks, steerInv: rest.Steer.clone().invert(),
    saddle: at('Saddle'), grips: [at('GripL'), at('GripR')], bb: new THREE.Vector3().setFromMatrixPosition(rest.Crank),
  };
}

/** One bike: where it is, how it moves and leans, and who rides it. */
class Bike {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** m/s along its heading (negative: walked back) */
  speed = 0;
  /** The bars' angle (rad, + to the left) */
  steer = 0;
  /** Its lean (rad, + to the right), and that without its rider's foot on the ground (bikeStand.ts) */
  lean = PARK_LEAN;
  bend = PARK_LEAN;
  /** Yours: how far into a bend it is, the sharpest one there is at its speed (rad/s), and what is left of the lean you found it with */
  readonly bends = new Lean();
  sharp = 0;
  over = 0;
  /** What the ground does to it, its back wheel stepping out (bikeGround.ts); how hard its brakes are pulled (0..1), and whether the legs can push, leant over as it is */
  readonly soil: Soil = { ...FIRM };
  readonly tail = new Tail();
  brakes = 0;
  legs = 1;
  /** m/s2 it gains, or loses */
  gains = 0;
  /** s since it last touched a wall (world/bikeWalls.ts), and how loud it rubs along one (0..1) */
  touched = 9;
  scrapes = 0;
  /** The wall it goes along: at its right (1) or its left (-1); 0: none */
  wall = 0;
  /** Where its back tyre last laid its mark, while it does */
  mark: { x: number; y: number; z: number } | null = null;
  /** Someone else's: how it turns (rad/s) as of its newest state, which is drawn a moment from now, and where that goes on to; that state */
  ahead = 0;
  newest = { t: NaN, yaw: 0, rate: 0 };
  /** Nose up (rad), from the ground under its wheels */
  pitch = 0;
  /** How far its wheels have turned: the front one, and the back one, which a hard brake can hold still */
  spin = 0;
  spinR = 0;
  crank = 0;
  /** The stand: 0 down, 1 folded up */
  fold = 0;
  /** On the big ramp's planks (shared/bigRamp.mjs); down its run and in the flight after it; where that flight began */
  led = false;
  ramp = false;
  from: { x: number; z: number } | null = null;
  /** Its place in the meshes this frame, while it is drawn (Bikes.row) */
  row = 0;
  rider: string | null = null;
  /** In the game: a village bike once the village has loaded, the others from the start */
  ready: boolean;
  /** Knocked over: 1 lying on its right side, -1 on its left, 0 standing */
  lie = 0;
  /** The ground between its wheels (m), as last asked */
  line = 0;
  /** Its fall under way, or null */
  fall: Falling | null = null;
  /** m it is up in the air, thrown */
  hop = 0;
  /** Lying: the ground's slope across it (Bikes.across), for the place it was worked out at */
  readonly side = { x: NaN, z: NaN, yaw: NaN, v: 0 };
  /** When it was last knocked (Bikes' clock, s) */
  knockedAt = -Infinity;
  /** Alone: since when it has lain unused (the first knock since it stood on its spot or was ridden; s), or null */
  homeFrom: number | null = null;
  /**
   * Together: when the page guessed a knock the server has not answered yet (s), 0 for none; where it stood (or where
   * an earlier fall was taking it) before; and the server's latest word on it meanwhile (its ticks)
   */
  guess = 0;
  saved: Spot | null = null;
  told: Spot | null = null;
  /** Pedalled this frame (the cranks turn), else it rolls on the freewheel */
  pedalling = false;
  /** Its rider's sprint, and whether they are at it this frame (bikeRider.ts) */
  readonly effort = new Effort();
  /** Its rider's knees, back and head (world/bikeBody.ts) */
  readonly body = new RiderBody();
  sprints = false;
  /** The ground under it: its rise along the bike (per metre), and which line of the track in the woods it is (null: none) */
  slope = 0;
  trail: string | null = null;
  /** What its tyres roll on, and how hard a wheel went over a joint in the slabs this frame (world/roadFeel.ts) */
  tread: Tread = 'asphalt';
  beat = 0;
  readonly joints = new Joints();
  readonly key: string;
  readonly park: { x: number; y: number; z: number; yaw: number };
  readonly track = new Track<null>([false, false, false, true], 10); // x, y, z, yaw
  readonly pose = [0, 0, 0, 0];
  readonly noise = new BikeSound();
  readonly paint: THREE.Color;
  lastX = 0;
  lastY = 0;
  lastZ = 0;
  lastYaw = 0;
  lastSpeed = 0;
  yawRate = 0;
  fresh = true;
  /** The bike's own matrix this frame, and where its rider sits, holds on and pedals (world) */
  readonly matrix = new THREE.Matrix4();
  readonly steerMatrix = new THREE.Matrix4();
  readonly saddle = new THREE.Vector3();
  readonly up = new THREE.Vector3(0, 1, 0);
  readonly grips: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  /** The same grips to close the hands round: they run back along the bike, the palms on them from outside and above */
  readonly bars: [Bar, Bar] = [newBar(), newBar()];
  /** Where the balls of its rider's feet go: the pedals' tops, the left one on the ground when it stands; and how far each heel is up (rad) */
  readonly pedals: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  readonly tilt: [number, number] = [0, 0];
  readonly foot = new StandFoot();
  readonly kind: BikeKind;
  /** A mountain bike's height, springs and rider's stance (world/mtb.ts) */
  readonly springs: Springs | null;
  /** A city bike's two wheels, each at its own height (world/bikeWheels.ts) */
  readonly wheels: Wheels | null;
  /** The hips of a rider standing on its pedals (world) */
  readonly hips = new THREE.Vector3();
  shown = false;
  /** Out of this page's sight (ridden into, or left in, a home it may not see into): not drawn until a state comes */
  away = false;

  constructor(readonly id: string, readonly spec: Spec, readonly index: number) {
    ({ x: this.x, y: this.y, z: this.z, yaw: this.yaw } = spec.park);
    this.park = { ...spec.park };
    this.key = `bike-${id}`;
    this.ready = !spec.village;
    this.kind = spec.kind === 'mtb' ? MTB : CITY;
    this.springs = this.kind === MTB ? new Springs() : null;
    this.wheels = this.springs ? null : new Wheels();
    this.lean = this.bend = this.kind.parked;
    this.paint = new THREE.Color(spec.paint);
  }

  get forward(): [number, number] {
    return [-Math.sin(this.yaw), -Math.cos(this.yaw)];
  }

  /** Its outline on the plan. */
  footprint(): [number, number][] {
    const [fx, fz] = this.forward;
    return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [this.x + fx * HALF_L * a - fz * HALF_W * b, this.z + fz * HALF_L * a + fx * HALF_W * b]);
  }

  /** How far a point on the plan is from its outline (0 inside); out of reach until it is in the game. */
  distanceTo(x: number, z: number): number {
    if (!this.ready) return Infinity;
    const [fx, fz] = this.forward;
    const dx = x - this.x;
    const dz = z - this.z;
    return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - HALF_L), Math.max(0, Math.abs(-dx * fz + dz * fx) - HALF_W));
  }
}

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _r = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _h = new THREE.Vector3();
const _ball = new THREE.Sphere();
/** Metres round its middle (0.5 m up) a bike takes, whichever way it lies. */
const AROUND = 1.4;
const _sl = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const POSE = { x: 0, z: 0, yaw: 0, lean: 0, hop: 0 };

export class Bikes {
  readonly group = new THREE.Group();
  /** The bike you ride, or null */
  mounted: string | null = null;
  /** Riding this frame it ran into the edge of the game (main.ts says so) */
  atEdge = false;
  /** You came down this frame from the big ramp, so many metres past its lip (main.ts says so); 0: no */
  flew = 0;
  /** Where a bike's wheels stand, each frame of one near by: its tracks in the snow (main.ts) */
  onRoll: ((bike: object, x: number, front: number, back: number, z: number, yaw: number, down: boolean) => void) | null = null;
  /** What the tyres throw up (world/wheelFx.ts), the cars' own; null: nothing */
  tyres: WheelFx | null = null;
  private touch: [WheelTouch, WheelTouch] = [{ x: 0, y: 0, z: 0, slip: 0, mat: undefined }, { x: 0, y: 0, z: 0, slip: 0, mat: undefined }];
  private bikes: Bike[];
  private byId = new Map<string, Bike>();
  private fleets = new Map<BikeKind, Fleet>();
  /** Seen from the rider's own eyes (V) */
  eyes = false;
  private head = new RiderEyes();
  private tremble = new Tremble();
  private lamp = new BikeLamp((x, z, y) => this.world.groundAt(x, z, y, 0.6).y);
  private eyeBars: [Bar, Bar] = [newBar(), newBar()];
  /** Your hips from the bike (m: ahead, up, to the right), as last drawn: the eyes go with the bike of this frame */
  private hipsAt = { ahead: -0.35, up: 1.06, side: 0 };
  /** The mountain bikes' simple model (Low, a phone: main.ts) */
  light: () => boolean = () => false;
  private material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 });
  /** Rubber and plastic: the same shader, without the shine */
  private dull = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.1 });
  // Your figure on the bike you ride (the others' figures are posed by net/avatars.ts from seat()).
  private own: Body | null = null;
  private ownRoot = new THREE.Group();
  /** You on your way onto the bike or off it, and while you ride (bikeBoard.ts) */
  private saddling: { k: Bike; way: Saddling } | null = null;
  // The camera close behind you.
  private camHeading = 0;
  private camYaw = 0;
  private camPitch = CAM_PITCH;
  /** Looking up (rad) from your own eyes, as on foot: the mouse up looks up */
  private eyeTilt = 0;
  private lookIdle = 0;
  private camRoll = 0;
  /** A mountain bike's height as the camera follows it: a jump shows as one */
  private camY = NaN;
  /** The camera nearer under the brakes, further off as it pulls away (a share of its distance) */
  private readonly camGives = new Damped();
  private readonly heard: Rubs = { slips: 0, scrapes: 0, brakes: 0, push: 0, own: false };
  /** How near a wall or a trunk has the camera, eased out again (share of its distance); and how far (rad) it stands to the open side along a wall */
  private camNear = 1;
  private readonly camOff = new Damped();
  /** The view a little wider at speed (main.ts multiplies the player's field of view by it). */
  fovScale = 1;
  /** s: the bikes' own clock (update's frames), for the knocks */
  private clock = 0;
  /** Together (joined a server): the server's word on a knock is the last; alone the page's */
  private together = false;
  /** The car at the wheel in the last frame `struck` saw: its block's key and place */
  private lastCar: { key: string; x: number; z: number; yaw: number; at: number } | null = null;
  /** ms a knocked bike lies unused before it goes back to its spot, alone (shared/bikeKnock.mjs; the dev tools shorten it) */
  homeMs = KNOCK_HOME_MS;

  /** `figure`: your own figure, as the others see it (net/avatars.ts figure). */
  constructor(private world: World, private trees: Obstacle[], private figure: () => Body) {
    // Steal the flag's bikes too (shared/flagFields.mjs), in their team's colour: out of the game until its game parks them.
    const game = Object.entries(FLAG_BIKES).map(([id, k]) => [id, { paint: k.team === 'blue' ? BLUE_PAINT : RED_PAINT, village: true, park: k.park }] as const);
    this.bikes = [...Object.entries(BIKES.bikes), ...game].map(([id, spec], i) => new Bike(id, spec, i));
    for (const k of this.bikes) this.byId.set(k.id, k);
    this.group.add(this.ownRoot);
    this.ownRoot.rotation.order = 'YXZ';
    this.ownRoot.visible = false;
    for (const kind of new Set(this.bikes.map((k) => k.kind))) this.fleets.set(kind, { kind, rig: null, meshes: {}, rows: [], n: 0, asked: false });
    this.fetchModel(this.fleets.get(CITY)!);
  }

  /** A kind's model: the city bikes' at once, the mountain bikes' when one of them is near. */
  private fetchModel(fleet: Fleet): void {
    if (fleet.asked) return;
    fleet.asked = true;
    const { kind } = fleet;
    void loadRig(kind, this.light()).then((rig) => {
      fleet.rig = rig;
      const mine = this.bikes.filter((k) => k.kind === kind);
      const n = mine.length;
      for (const p of kind.parts) {
        const mesh = new THREE.InstancedMesh(rig.geometry[p], kind === MTB && /Wheel|Post|Pedal|Lower/.test(p) ? this.dull : this.material, n);
        mesh.name = `bike-${p}`;
        mesh.intersectsFrustum = (frustum) => this.inView(kind, frustum as THREE.Frustum); // spread over the map: bike by bike, not their bounds
        mesh.castShadow = kind.shadows.includes(p);
        mesh.userData.ignoreRay = true; // shots go through (and the bikes take no paint)
        mesh.raycast = () => {};
        for (let i = 0; i < n; i++) mesh.setMatrixAt(i, ZERO);
        if (kind.painted.includes(p)) mine.forEach((k, i) => mesh.setColorAt(i, k.paint));
        mesh.count = 0;
        fleet.meshes[p] = mesh;
        this.group.add(mesh);
      }
    }, () => {});
  }

  /** The village's bikes are in the game (main.ts, once the village has loaded). */
  villageReady(): void {
    this.villageIn = true;
    for (const k of this.bikes) k.ready = Object.hasOwn(FLAG_BIKES, k.id) ? this.parked.has(k.id) : !this.off.has(k.id);
  }

  private villageIn = false;
  /** Steal the flag's bikes parked now (server/flags.mjs): only those are in the game. */
  private parked = new Set<string>();
  /** The village's own bikes out of play while Steal the flag runs, now and as last set (to bring them back) */
  private off = new Set<string>();
  private offBefore = new Set<string>();
  /** The sides of Steal the flag swapped: its bikes in the other team's colour */
  private swapped = false;

  /**
   * Steal the flag's bikes in the game (`ids`, from its view), the others out and back on their spots; the village's own
   * bikes out of play for it (`off`) out too; `swapped`: the sides swapped, each bike in the colour of the team now at
   * its base.
   */
  setGameBikes(ids: readonly string[], off: readonly string[] = [], swapped = false): void {
    this.parked = new Set(ids);
    this.off = new Set(off);
    if (swapped !== this.swapped) {
      this.swapped = swapped;
      for (const k of this.bikes) {
        const spec = FLAG_BIKES[k.id];
        if (!spec) continue;
        k.paint.set((spec.team === 'blue') !== swapped ? BLUE_PAINT : RED_PAINT);
      }
      for (const f of this.fleets.values()) f.rows.length = 0; // painted again as they are drawn
    }
    for (const k of this.bikes) {
      if (!Object.hasOwn(FLAG_BIKES, k.id) && !this.off.has(k.id) && !this.offBefore.has(k.id)) continue;
      const ready = this.villageIn && (Object.hasOwn(FLAG_BIKES, k.id) ? this.parked.has(k.id) : !this.off.has(k.id));
      if (ready === k.ready) continue;
      k.ready = ready;
      if (!ready && k.id !== this.mounted) {
        k.rider = null;
        this.put(k, k.park.x, k.park.y, k.park.z, k.park.yaw, 0);
      }
    }
    this.offBefore = new Set(this.off);
  }

  /** The bike you ride: where it is and how fast it goes. */
  get ridden(): { x: number; y: number; z: number; yaw: number; speed: number; most: number; id: string; kind: 'city' | 'mtb'; air: number } | null {
    const k = this.mounted ? this.byId.get(this.mounted) : undefined;
    return k ? { x: k.x, y: k.y, z: k.z, yaw: k.yaw, speed: k.speed, most: k.kind.max, id: k.id, kind: k.springs ? 'mtb' : 'city', air: k.springs?.air ?? 0 } : null;
  }

  /** Every bike being ridden that is drawn, yours and the others': for their splashes and what they knock over. */
  riders(): { x: number; y: number; z: number; yaw: number; id: string }[] {
    return this.bikes.filter((k) => k.ready && (k.id === this.mounted || (k.rider !== null && k.shown))).map((k) => ({ x: k.x, y: k.y, z: k.z, yaw: k.yaw, id: k.id }));
  }

  /** The bike within reach of where you stand (its outline within reach, at your height), with who rides it; null for none. */
  nearest(x: number, z: number, feet: number): { id: string; rider: string | null; kind: 'city' | 'mtb' } | null {
    let best: Bike | null = null;
    let bd = BIKES.reach;
    for (const k of this.bikes) {
      if (k.away || Math.abs(feet - k.y) > 1) continue; // out of sight (inside a home this page may not see into): not offered
      const d = k.distanceTo(x, z);
      if (d < bd) [best, bd] = [k, d];
    }
    return best ? { id: best.id, rider: best.rider, kind: best.springs ? 'mtb' : 'city' } : null;
  }

  /** Someone gets on or off a bike (`mine`: you do) */
  onSaddle: (at: { x: number; y: number; z: number }, up: boolean, mine: boolean) => void = () => {};
  private riddenBy(k: Bike, name: string | null): void {
    if (k.rider !== name && k.shown) this.onSaddle(k, !!name, false);
    if (k.rider !== name) k.bends.rest(), (k.ahead = 0);
    k.rider = name;
  }

  /** You are on bike `id` (alone right away; together once the server says so): the stand up, the camera behind. `stood`: where you stand. */
  mount(id: string, me: string, stood?: Stood): void {
    const k = this.byId.get(id);
    if (!k) return;
    this.mounted = id;
    this.saddling = { k, way: new Saddling(this.seatOf(k), stood ?? k, !stood || Math.hypot(stood.x - k.x, stood.z - k.z) > SADDLE_NEAR) };
    k.rider = me;
    this.onSaddle(k, true, true);
    k.speed = 0;
    k.track.clear();
    k.springs?.rest();
    k.wheels?.rest();
    k.effort.rest();
    k.body.rest();
    k.bends.rest();
    k.tail.rest();
    k.brakes = 0;
    this.camY = NaN;
    this.camGives.rest(0);
    this.standUp(k); // a lying one stands up as you get on
    this.camHeading = k.yaw;
    this.camYaw = 0;
    this.camPitch = CAM_PITCH;
    this.fovScale = 1;
    if (!this.own) {
      this.own = this.figure();
      this.ownRoot.add(this.own.root);
    }
    this.ownRoot.visible = true;
  }

  /** You are getting off: your figure on foot waits until you stand. */
  get leaving(): boolean {
    return !this.mounted && !!this.own && !!this.saddling && !this.saddling.way.ends;
  }

  /** Your figure on the bike, or on its way off it. */
  get rider(): THREE.Object3D | null {
    return this.own?.root ?? null;
  }

  private noOwn(): void {
    this.saddling = null;
    this.ownRoot.visible = false;
    if (!this.own) return;
    this.ownRoot.remove(this.own.root);
    this.own.dispose?.();
    this.own = null;
  }

  /** Off the bike, on its left (else its right, behind or in front): where you stand, facing its way. Null when not riding. */
  dismount(): { x: number; y: number; z: number; yaw: number } | null {
    const k = this.mounted ? this.byId.get(this.mounted) : undefined;
    this.mounted = null;
    if (!k || Math.abs(k.speed) > SADDLE_FAST) this.noOwn(); // off a bike that rolls: on your feet at once
    if (!k) return null;
    k.rider = null;
    this.onSaddle(k, false, true);
    k.speed = 0;
    k.track.clear(); // the server's next states start from here
    // Its right is (-fz, fx) on the plan: a negative `side` is its left.
    const [fx, fz] = k.forward;
    const spots = [[-0.75, -0.1], [0.75, -0.1], [0, -(HALF_L + 0.5)], [0, HALF_L + 0.5]].map(([side, ahead]) => ({
      x: k.x - fz * side + fx * ahead,
      z: k.z + fx * side + fz * ahead,
    }));
    const free = spots.find((p) => this.world.boxFree(p.x, p.z, 0, 0.3, 0.3, k.y + 0.4, k.y + 1.8, k.key)) ?? spots[0];
    return { x: free.x, y: k.y, z: free.z, yaw: k.yaw };
  }

  /**
   * The others' bikes as the server has them (joining: `snap`, there at once; or one got on or off, was knocked
   * over by a car: `knock`, it falls there; or went back to its spot).
   */
  setAll(list: BikeState[], me: string, snap = false, knock?: { ms?: unknown; v?: unknown }): void {
    if (snap) this.together = true;
    for (const s of list) {
      const k = typeof s?.id === 'string' ? this.byId.get(s.id) : undefined;
      if (!k || ![s.x, s.y, s.z, s.yaw].every(Number.isFinite)) continue;
      if (k.id === this.mounted && s.rider === me) continue; // yours: you move it
      this.riddenBy(k, typeof s.rider === 'string' ? s.rider : null);
      const lie = s.lie === 1 || s.lie === -1 ? s.lie : 0;
      if (k.rider) this.standUp(k);
      else if (knock && lie) {
        const ms = typeof knock.ms === 'number' && knock.ms > 0 ? Math.min(knock.ms, 3000) : 600;
        // Held by the track's delay: others' cars are drawn that far behind, so bumper and bike meet on this page too
        // (none at your own wheel: your car is drawn where it is).
        const hold = this.driving() ? 0 : clamp(netClock.delay, 0, 400);
        this.fallTo(k, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, lie }, ms, typeof knock.v === 'number' ? knock.v : 0, false, hold);
        continue;
      }
      if (snap || Math.hypot(s.x - k.x, s.z - k.z) > 10 || (!k.rider && lie !== k.lie && !k.fall)) this.put(k, s.x, s.y, s.z, s.yaw, lie);
    }
  }

  /** A tick's bikes (shared/wire.mjs): where each was at the server's time. */
  /** Bikes gone out of this page's sight (ridden into, or left in, a home it may not see into): not drawn until a state comes. */
  outOfSight(ids: string[]): void {
    for (const id of ids) {
      const k = this.byId.get(id);
      if (k && k.id !== this.mounted) k.away = true;
    }
  }

  receive(list: BikeSample[], st: number, me: string): void {
    for (const s of list) {
      const k = this.byId.get(s.id);
      if (!k || (k.id === this.mounted && s.rider === me)) continue;
      if (k.away) {
        k.away = false;
        this.put(k, s.x, s.y, s.z, s.yaw, s.lie); // back at the door: from there, no slide from where it was last seen
      }
      this.riddenBy(k, s.rider);
      if (s.rider) this.standUp(k);
      else if (k.guess) {
        k.told = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, lie: s.lie }; // kept for a guess the server doesn't take up
        continue;
      } else if (k.fall) continue; // its fall plays out
      else if (s.lie || k.lie) {
        // Lying where the server has it (one who joined, or missed the fall): no sliding there along the track.
        if (s.lie !== k.lie || Math.hypot(s.x - k.x, s.z - k.z) > 0.05) this.put(k, s.x, s.y, s.z, s.yaw, s.lie);
        continue;
      }
      const t = st - s.age, was = k.newest, gone = (t - was.t) / 1000;
      if (!(gone <= 0)) {
        const rate = gone > 0.02 && gone < 0.3 ? angle(s.yaw - was.yaw) / gone : 0;
        k.ahead = rate + clamp(rate - was.rate, -0.5, 0.5);
        k.newest = { t, yaw: s.yaw, rate };
      }
      k.track.push(t, [s.x, s.y, s.z, s.yaw], null, false, !s.rider);
    }
  }

  /** Back alone: nobody else rides any more; each bike stays where it is. */
  reset(): void {
    this.together = false;
    for (const k of this.bikes) if (k.id !== this.mounted) {
      k.rider = null;
      k.track.clear();
      k.guess = 0;
      k.saved = k.told = null;
      if ((k.lie || k.fall) && k.homeFrom === null) k.homeFrom = this.clock; // lying from the server: its time counts from leaving
    }
  }

  /** At the wheel this frame or the last (struck saw the car). */
  private driving(): boolean {
    return !!this.lastCar && this.clock - this.lastCar.at <= 0.3;
  }

  /**
   * Each frame at the wheel (main.ts, after car.drive): the car's box from where it was last frame to where it is
   * now against every bike nobody rides; one in the way falls at once (shared/bikeKnock.mjs, with this page's idea
   * of where it may lie: `indoors` from main.ts). Alone that is where it lies; together a guess the server's
   * answer corrects. Returns the car's speed if it knocked one (main.ts: it loses a little and bumps), else 0.
   */
  struck(car: { id: string; x: number; y: number; z: number; yaw: number; spec: { length: number; width: number } }, dt: number, indoors: (x: number, z: number) => boolean): number {
    const key = `car-${car.id}`;
    const last = this.lastCar;
    this.lastCar = { key, x: car.x, z: car.z, yaw: car.yaw, at: this.clock };
    // Not the last frame's (got in again, another car): no drive to sweep yet. (One frame moves the clock 0.25 s at most.)
    if (!last || last.key !== key || !(dt > 0) || this.clock - last.at > 0.3) return 0;
    const dx = car.x - last.x;
    const dz = car.z - last.z;
    const d = Math.hypot(dx, dz);
    if (!(d > 0) || d > 10) return 0; // put somewhere (a portal, a reset): no drive
    const v = Math.min(KNOCK.top, d / dt);
    if (v < KNOCK.min) return 0;
    const box = { halfL: car.spec.length / 2, halfW: car.spec.width / 2 };
    let hardest = 0;
    for (const k of this.bikes) {
      if (!k.ready || k.rider || Math.abs(k.y - car.y) > KNOCK.height || this.clock - k.knockedAt < KNOCK.again / 1000) continue;
      const at = sweptHit(box, last, car, { x: k.x, z: k.z, yaw: k.yaw, halfL: HALF_L, halfW: HALF_W });
      if (!at) continue;
      const rest = knockBike(k, at, (dx / d) * v, (dz / d) * v, (x, z, yaw) => this.spotOk(x, z, yaw, k.y, key, indoors));
      if (!rest) continue;
      this.fallTo(k, rest, rest.ms, rest.v, true);
      hardest = Math.max(hardest, rest.v);
    }
    return hardest;
  }

  /**
   * Whether a knocked bike may lie at (x, z) turned `yaw` (as the server's server/bikeHits.mjs spotOk, with what the
   * page knows): inside the edge, off the portals and the start places, out of the locked homes (clearSpot), not
   * indoors or in the water, clear of walls, hedges, fences and the other cars (`skip`: the one that hit it).
   */
  private spotOk(x: number, z: number, yaw: number, near: number, skip: string, indoors: (x: number, z: number) => boolean): boolean {
    const { halfL, halfW } = KNOCK;
    const y = this.world.groundAt(x, z, near + 0.3, 0).y;
    const edge = this.world.bounds;
    return (!edge || edge.boxInside(x, z, yaw, halfL, halfW)) && clearSpot(x, z, y, yaw)
      && !boxPoints(x, z, yaw, halfL, halfW, 0.5).some(([px, pz]) => indoors(px, pz) || waterLevel(px, pz) !== null)
      && this.world.boxFree(x, z, yaw, halfL, halfW, y + 0.3, y + 1.0, skip);
  }

  /**
   * Bike `k` goes to `to` over `ms`: knocked by a car at `v` m/s (lying on `to.lie`'s side), or with `lie` 0 back up on
   * its wheels (v 0). `guess`: this page's own knock (alone final; together the server's answer is awaited, and the
   * server's answer while the page's guess still falls bends the fall to it). `hold` ms before it starts.
   */
  private fallTo(k: Bike, to: Spot | { x: number; z: number; yaw: number; lie: number }, ms: number, v: number, guess: boolean, hold = 0): void {
    const lie = to.lie === 1 || to.lie === -1 ? to.lie : 0;
    const f = k.fall;
    if (!guess && k.guess) {
      k.guess = 0;
      k.saved = k.told = null;
      const answer = answerGuess(f, f ? f.t / f.ms : 1, { x: k.x, z: k.z, yaw: k.yaw, lie: k.lie }, { x: to.x, z: to.z, yaw: to.yaw, lie });
      if (answer === 'there') return; // where the page put it
      if (answer !== 'go') {
        f!.bend = answer.bend; // still falling the page's way: the difference made up over the rest of the fall
        return;
      }
      v = 0; // elsewhere: it slides there, no new throw
      hold = 0;
      ms = 300 + 110 * Math.hypot(to.x - k.x, to.z - k.z);
    }
    if (guess && this.together) {
      k.guess = this.clock;
      // Where it stood, or where a fall still under way was taking it: what it goes back to if the server doesn't agree.
      k.saved = f ? { ...fallEnd(f), y: k.y } : { x: k.x, y: k.y, z: k.z, yaw: k.yaw, lie: k.lie };
      k.told = null;
    }
    k.fall = { from: { x: k.x, z: k.z, yaw: k.yaw, lean: k.lean }, to: { x: to.x, z: to.z, yaw: to.yaw, lie }, v, ms: Math.max(50, ms), t: -hold, y0: k.y, bend: null, heard: false };
    if (lie) {
      k.knockedAt = this.clock;
      if (k.homeFrom === null) k.homeFrom = this.clock;
    }
    k.speed = 0;
    k.track.clear();
  }

  /** One frame of a falling bike: its pose from tumblePose (and the server's bend), the ground under it; at the end it lies (or stands). */
  private tumble(k: Bike, dt: number): void {
    const f = k.fall!;
    f.t += dt * 1000;
    if (f.t < 0) return; // held: the car isn't there yet as this page draws it
    if (!f.heard) {
      f.heard = true;
      if (f.v > 0) knock('metal', k.x, k.y + 0.6, k.z, Math.min(8, 1.5 + f.v * 0.3));
    }
    const u = Math.min(1, f.t / f.ms);
    const p = tumblePose(f, u, POSE);
    const s = bendShare(f.bend, u);
    const x = p.x + (f.bend ? f.bend.dx * s : 0);
    const z = p.z + (f.bend ? f.bend.dz * s : 0);
    const yaw = p.yaw + (f.bend ? f.bend.dyaw * s : 0);
    Object.assign(k, { x, z, yaw: angle(yaw), lean: p.lean, hop: p.hop, y: this.world.groundAt(x, z, f.y0 + 0.3, 0).y });
    if (u < 1) return;
    k.fall = null;
    k.lie = f.to.lie;
    k.lean = k.lie * KNOCK.lie;
    k.hop = 0;
    if (!k.lie) k.homeFrom = null; // back up on its wheels
    if (f.v > 0) knock('metal', k.x, k.y + 0.2, k.z, Math.min(5, 1 + f.v * 0.15)); // it lands
  }

  /** Put bike `k` there at once, standing (`lie` 0) or lying (on the ground where this page has it). */
  private put(k: Bike, x: number, y: number, z: number, yaw: number, lie: number): void {
    const flat = lie === 1 || lie === -1 ? lie : 0;
    Object.assign(k, { x, z, yaw, speed: 0, fresh: true, lie: flat, fall: null, guess: 0, saved: null, told: null, hop: 0 });
    k.y = flat ? this.world.groundAt(x, z, y + 0.3, 0).y : y;
    k.lean = flat ? flat * KNOCK.lie : PARK_LEAN;
    if (!flat) k.homeFrom = null;
    k.track.clear();
  }

  /** Ridden: on its wheels again (the lean eases back up in feel), and stays where it is left. */
  private standUp(k: Bike): void {
    k.lie = 0;
    k.fall = null;
    k.guess = 0;
    k.saved = k.told = null;
    k.hop = 0;
    k.homeFrom = null;
  }

  /** Alone: whether something stands on bike `k`'s spot (a car or a ridden bike, you, another bike), so it can't go back yet. */
  private spotTaken(k: Bike, eye: { x: number; z: number }): boolean {
    const p = k.park;
    if (this.world.touching(p.x, p.z, p.y + 0.3, p.y + 1.5, HALF_L, k.key)?.key) return true;
    if (Math.hypot(eye.x - p.x, eye.z - p.z) < 1.2) return true;
    const box = { x: p.x, z: p.z, yaw: p.yaw, halfL: HALF_L, halfW: HALF_W };
    return this.bikes.some((o) => o !== k && o.ready && Math.abs(o.y - p.y) < 2 && boxesOverlap(box, { x: o.x, z: o.z, yaw: o.yaw, halfL: HALF_L, halfW: HALF_W }));
  }

  /** Your bell, at your bike. */
  bell(): void {
    const k = this.mounted ? this.byId.get(this.mounted) : undefined;
    if (k) ringBell(k.x, k.y + 1, k.z);
  }

  /** Someone else's bell (the server's 'bell'), at their bike as it is drawn. */
  ring(id: string): void {
    const k = this.byId.get(id);
    if (k?.ready) ringBell(k.x, k.y + 1, k.z);
  }

  /** Where a player's figure sits on the bike they ride (drawn this frame), or null when they ride none. */
  seat(name: string): BikeSeat | null {
    for (const k of this.bikes) {
      if (k.rider !== name || k.id === this.mounted || !k.shown) continue;
      return this.seatOf(k);
    }
    return null;
  }

  /**
   * One frame riding: pedal, brake, steer (`input`), with the slope under the wheels; it stops
   * against the world and `others` (players). Returns how hard it hit something (m/s), 0 if not.
   */
  ride(dt: number, input: PedalInput, others: Obstacle[]): number {
    this.flew = 0;
    const k = this.mounted ? this.byId.get(this.mounted) : undefined;
    if (!k || !(dt > 0)) return 0;
    const reach = 4 + k.kind.max * dt;
    const near = [...others, ...this.trees.filter((o) => Math.abs(o.x - k.x) < reach && Math.abs(o.z - k.z) < reach)];
    // The slope under the wheels: the rise from the back wheel to the front one.
    const [fx, fz] = k.forward;
    if (k.springs || !k.wheels) return this.rideMtb(k, k.springs!, dt, input, near);
    const front = this.world.groundAt(k.x + fx * WB / 2, k.z + fz * WB / 2, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
    const back = this.world.groundAt(k.x - fx * WB / 2, k.z - fz * WB / 2, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
    const slope = clamp((front - back) / WB, -0.3, 0.3);
    const steps = Math.max(1, Math.ceil(dt * 120));
    let impact = 0;
    this.atEdge = false;
    this.press(k, dt, input, slope);
    for (let i = 0; i < steps; i++) impact = Math.max(impact, this.step(k, dt / steps, input, near, slope));
    k.pedalling = this.pedals(k, input, slope);
    this.stands(k, k.wheels, dt);
    k.y = (k.wheels.y[0] + k.wheels.y[1]) / 2;
    k.speed -= Math.sign(k.speed) * Math.min(Math.abs(k.speed), 0.1 * (k.wheels.hit[0] + k.wheels.hit[1])); // a kerb costs a little
    if (impact > 1.5) k.noise.thump(k.x, k.y, k.z, impact);
    return impact;
  }

  /** A city bike's wheels on the ground under them (world/bikeWheels.ts). */
  private stands(k: Bike, w: Wheels, dt: number): void {
    const [fx, fz] = k.forward, at = (d: number) => this.world.groundAt(k.x + fx * d, k.z + fz * d, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
    const front = at(WB / 2);
    w.step(dt, k.speed, front, at(-WB / 2), k.speed > 0.5 ? at(WB / 2 + WHEELS.ahead) : front);
  }

  /** The sprint key and the legs this frame: a sprint while they push, not braking, and not rolling faster than legs go. */
  private press(k: Bike, dt: number, input: PedalInput, slope: number, flies = false): void {
    k.sprints = !!input.sprint && input.throttle > 0.05 && input.brake <= 0.05 && k.speed > -0.1 && k.speed < sprintCap(k, slope) + 0.6 && !flies;
    k.effort.press(dt, k.sprints);
  }

  /** Whether the legs go round. After a sprint they do so without pushing, until it is back at its pace; not where a hill has it roll faster. */
  private pedals(k: Bike, input: PedalInput, slope: number): boolean {
    const cap = paceOf(k, slope);
    return k.legs > (k.pedalling ? 0.35 : 0.6) && k.brakes < 0.3 && input.throttle > 0.05 && k.speed > -0.1 && k.speed < (k.sprints || slope > -0.025 ? Math.max(cap, sprintCap(k, slope)) : cap) + 0.3;
  }

  /** Off the big ramp's lip and down again: how far, for whoever wants to know (`flew`). */
  private flight(k: Bike, m: Springs): void {
    if (m.air > 0.05) k.from ??= this.world.led(k.x, k.z, k.y, k.yaw, 0)?.run ? null : { x: k.x, z: k.z };
    else if (k.from) {
      this.flew = Math.hypot(k.x - k.from.x, k.z - k.from.z);
      k.from = null;
      k.ramp = false;
    } else if (!k.led && m.air === 0) k.ramp = false; // (not in the first steps off the lip: it is flying already)
  }

  /** The ground under a mountain bike's two wheels at (x, z), as a height and a slope along `yaw`. */
  private under(k: Bike, x: number, z: number, yaw: number): [number, number] {
    const [fx, fz] = [(-Math.sin(yaw) * k.kind.wb) / 2, (-Math.cos(yaw) * k.kind.wb) / 2];
    const front = this.world.groundAt(x + fx, z + fz, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
    const back = this.world.groundAt(x - fx, z - fz, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
    return [(front + back) / 2, (front - back) / k.kind.wb];
  }

  /** The jump key on a mountain bike: a hop (true); a city bike has a bell instead. */
  hop(): boolean {
    const k = this.mounted ? this.byId.get(this.mounted) : undefined;
    k?.springs?.hop();
    return !!k?.springs;
  }

  /** One frame on a mountain bike: as `ride`, with its height from world/mtb.ts, so it leaves the ground over a lip. */
  private rideMtb(k: Bike, m: Springs, dt: number, input: PedalInput, near: Obstacle[]): number {
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    let impact = 0;
    let slope = 0;
    m.landed = 0;
    this.atEdge = false;
    // How the ground banks: a bend on the outside of a bank turns in sharper, so the speed can stay.
    const [fx, fz] = k.forward;
    const right = this.world.groundAt(k.x - fz * 0.4, k.z + fx * 0.4, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
    const left = this.world.groundAt(k.x + fz * 0.4, k.z - fx * 0.4, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
    const bank = clamp((right - left) / 0.8, -1.2, 1.2); // + rises to its right: helps a bend to the left
    this.press(k, dt, input, k.slope, m.air > 0.05);
    for (let i = 0; i < steps; i++) {
      slope = clamp(this.under(k, k.x, k.z, k.yaw)[1], -k.kind.slope, k.kind.slope);
      const flies = m.air > 0.05;
      impact = Math.max(impact, this.step(k, h, flies ? { throttle: 0, brake: 0, steer: input.steer * (k.ramp ? 0.07 : 0.35) } : k.ramp && k.speed > 3 ? { ...input, steer: input.steer * 0.07 } : input, near, flies ? 0 : slope, bank, flies ? FIRM : k.soil));
      const [line, along] = this.under(k, k.x, k.z, k.yaw);
      k.y = m.rise(k.y, line, clamp(along, -k.kind.slope, k.kind.slope), k.speed, h);
      if (k.ramp) this.flight(k, m);
    }
    k.pedalling = m.air < 0.05 && this.pedals(k, input, slope);
    if (m.landed > 0) {
      k.noise.land(k.x, k.y, k.z, m.landed);
      k.speed *= 1 - clamp((m.landed - 2.5) * 0.045, 0, 0.3); // flat on the ground it costs speed, on a slope down hardly any
    }
    if (impact > 1.5) k.noise.thump(k.x, k.y, k.z, impact);
    return Math.max(impact, m.landed * 0.5);
  }

  private free(k: Bike, x: number, z: number, yaw: number, others: Obstacle[]): boolean {
    // Over a crest the ground between a mountain bike's wheels stands higher than they do: nothing it runs into.
    const crest = k.springs ? clamp(this.world.groundAt(x, z, k.y + CLEAR + 0.2, CLEAR + 0.2).y - k.y, 0, 0.35) : 0;
    if (!this.world.boxFree(x, z, yaw, HALF_L, HALF_W, k.y + crest + CLEAR, k.y + RIDER_H, k.key, RAIL)) return false;
    if (!k.springs && this.world.led(x, z, k.y, yaw, 0)?.run) return false; // a city bike stops where the big ramp goes down
    if (k.springs && this.under(k, x, z, yaw)[0] - k.y > 0.24) return false; // a step in the ground (the end of a ramp from below): no riding up it
    // A standing bike is only in the way of people and bikes (a car knocks it aside): its block is a walking one, so here.
    for (const o of this.bikes) {
      if (k.led || o === k || !o.ready || o.rider || o.lie || o.fall || Math.abs(o.y - k.y) > 1.1 || Math.abs(o.x - x) > 2.5 || Math.abs(o.z - z) > 2.5) continue;
      if (boxesOverlap({ x, z, yaw, halfL: HALF_L, halfW: HALF_W }, { x: o.x, z: o.z, yaw: o.yaw, halfL: HALF_L, halfW: HALF_W })) return false;
    }
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    return !others.some((o) => {
      const dx = o.x - x;
      const dz = o.z - z;
      const u = dx * fx + dz * fz;
      const w = -dx * fz + dz * fx;
      return Math.hypot(u - clamp(u, -HALF_L, HALF_L), w - clamp(w, -HALF_W, HALF_W)) < o.r;
    });
  }

  /** `bank`: how the ground rises to its right (a mountain bike's: it turns in sharper on the outside of a banked bend); `soil`: what the ground does to it. */
  private step(k: Bike, dt: number, input: PedalInput, others: Obstacle[], slope: number, bank = 0, soil: Readonly<Soil> = k.soil): number {
    const c = k.kind;
    let v = k.speed;
    // Pedalling: a rider's power (more pull at a crawl), easing off towards 25 km/h on the flat (less
    // uphill, more downhill: pedalCap), none past it. Gravity along the slope on top. At a sprint more of
    // all three, as far as it is in the legs (bikeRider.ts); let go, it rolls out to its pace.
    // Who stopped in the bottom of the big ramp gets out of it, slowly: over the lip, or back up.
    if (k.ramp && slope > 0 && v < 3 && input.throttle > 0) slope *= 0.3;
    let a = -G * slope;
    const hard = k.effort.push * (k.trail === 'side' ? NARROW : 1);
    const along = paceOf(k, slope);
    const cap = along + Math.max(0, sprintCap(k, slope) - along) * hard;
    const pull = c.accel + (c.sprint.accel - c.accel) * hard, power = c.power + (c.sprint.power - c.power) * hard;
    // Leant right over the legs stop: a pedal would touch the ground. (On a bank it leans with the ground.)
    const helps = () => Math.max(0, -bank * Math.sign(k.bends.path));
    k.legs = legsAt(Math.max(0, Math.abs(leanFor(v, k.bends.path * k.sharp)) - Math.atan(helps())));
    if (input.throttle > 0 && v < cap + 0.15) a += k.legs * input.throttle * Math.min(pull, power / (MASS * Math.max(v, 1))) * Math.min(1, (cap + 0.15 - v) / 0.35);
    a -= Math.sign(v) * (soil.roll + DRAG * v * v + scrubs(v, k.bends.path, helps()) + TAIL.cost * Math.abs(k.tail.out));
    // The brakes come on as a hand closes, and bite as the ground lets them.
    k.brakes += (input.brake - k.brakes) * (1 - Math.exp(-dt * (input.brake > k.brakes ? 10 : 18)));
    if (v > 0.15) a -= c.brake * soil.bite * k.brakes * (k.tail.locked ? TAIL.left : 1);
    else if (input.brake > 0 && v > -BACK) a -= 1.5 * input.brake; // standing: walking it back
    const was = v;
    v += a * dt;
    if (was > 0 && v < 0 && input.brake > 0 && was > 0.15) v = 0; // braking stops it; walking back is a new start
    // Standing or at a crawl with nothing pressed: a foot goes down (it doesn't roll off by itself).
    if (input.throttle <= 0 && input.brake <= 0 && Math.abs(v) < 0.4) v *= Math.exp(-dt * 6);
    v = clamp(v, -BACK, k.ramp ? RAMP_MAX : Math.max(c.max, k.speed - 3 * dt));
    // It leans into the bend, and its path follows (bikeLean.ts): sharp round a gate, steady along a road.
    // (Along a wall no further into it than there is room: steered that way it rubs on, upright.)
    let steer = input.steer;
    if (k.wall) {
      const [fx, fz] = k.forward, room = WALL.near.findIndex((d) => !this.free(k, k.x - fz * k.wall * d, k.z + fx * k.wall * d, k.yaw, others));
      if (room < 0) k.wall = 0;
      else if (steer * k.wall > 0) {
        steer *= WALL.leans[room];
        if (!room) {
          v -= Math.min(Math.max(v, 0), WALL.presses * dt);
          k.scrapes = Math.max(k.scrapes, 0.5 * clamp(v / 6, 0, 1));
        }
      }
    }
    k.bends.step(dt, steer, v, c.tips);
    k.sharp = sharpest(v, c.wb, c.lean, soil.hold, helps());
    let rate = -k.bends.path * k.sharp * Math.sign(v);
    if (Math.abs(v) < 0.5) rate -= k.bends.path * TURN_SLOW * (1 - Math.abs(v) / 0.5); // walked round, standing
    // The way it goes; and its nose, further into the bend while the back wheel slides (bikeGround.ts), the bars held against that.
    let way = k.yaw - k.tail.out + rate * dt;
    way += k.tail.step(dt, v, k.bends.path * clamp(1 - 2 * helps(), 0, 1), k.brakes, soil);
    k.steer = clamp(k.bends.bars(v, rate, c.wb) - 0.8 * k.tail.out, -BEND.lock, BEND.lock);
    const yaw = angle(way + k.tail.out);
    const x = k.x - Math.sin(way) * v * dt;
    const z = k.z - Math.cos(way) * v * dt;
    // Already in something (a door swung into it): let it ride out. The edge of the game stops it like a wall.
    const stuck = !this.free(k, k.x, k.z, k.yaw, others);
    const from = { x: k.x, z: k.z, yaw: k.yaw };
    const fenced = (x: number, z: number, yaw: number) => this.world.boxInBounds(x, z, yaw, HALF_L, HALF_W, from);
    const can = (x: number, z: number, yaw: number, inBounds = fenced(x, z, yaw)) => inBounds && (stuck || this.free(k, x, z, yaw, others));
    const ahead = fenced(x, z, yaw);
    if (!ahead) this.atEdge = true;
    let impact = 0;
    k.touched += dt;
    if (can(x, z, yaw, ahead)) Object.assign(k, { x, z, yaw });
    else {
      // Off it with the back wheel still there, or at a slant along it, rubbing (bikeWalls.ts); head-on it stops, and only
      // turns where it stands.
      const off = pivoted(x, z, k.yaw, yaw, v < 0 ? -HALF_L : HALF_L, can);
      const on = !off && v > 0 ? alongside(k, way, yaw, v, dt, k.touched, -input.steer, HALF_L, can) : null;
      if (off) Object.assign(k, off);
      else if (on) {
        Object.assign(k, { x: on.x, z: on.z, yaw: angle(on.yaw), touched: 0, wall: on.wall });
        ({ v, impact } = on);
        k.scrapes = Math.max(k.scrapes, Math.min(1, v / 6));
      } else {
        impact = Math.abs(v);
        v = 0;
        if (can(k.x, k.z, yaw)) k.yaw = yaw;
        else if (input.steer && input.throttle > 0) Object.assign(k, walkedRound(k, k.yaw, yaw, can));
        if (impact > WALL.jolt) this.jolt(k, impact);
      }
    }
    k.speed = v;
    // On the big ramp: never off its edge, and down its run straight along the middle.
    const led = this.world.led(k.x, k.z, k.y, k.yaw, dt);
    k.led = !!led || this.world.onRamp(k.x, k.z, k.y);
    if (led) {
      k.x = led.x;
      k.z = led.z;
      if (!Number.isNaN(led.way)) k.yaw = angle(k.yaw + angle(led.way - k.yaw) * (1 - Math.exp(-dt * (led.run ? 3 : 6) * Math.min(1, Math.abs(k.speed) / 1.5))));
      if (led.run && k.springs) k.ramp = true;
    }
    return impact;
  }

  /** Stopped dead against something at `v` m/s: the back wheel comes up, the fork goes in and the rider onto the bars. */
  private jolt(k: Bike, v: number): void {
    k.wheels?.kick(v);
    k.springs?.knock(v);
    k.body.thrown(v);
  }

  /**
   * The camera close behind you. `turnX` and `turnY` (radians) look around; when you stop looking
   * it swings back behind the bike as you ride. It leans a little with the bike and the view widens a
   * touch at speed, by the setting Camera movement (camWeight.ts sway): Off not at all.
   */
  chase(camera: THREE.PerspectiveCamera, dt: number, turnX: number, turnY: number, back = false): void {
    const k = this.mounted ? this.byId.get(this.mounted) : undefined;
    if (!k) return;
    this.camYaw = angle(this.camYaw - turnX);
    if (this.eyes) this.eyeTilt = clamp(this.eyeTilt + turnY, -1.1, 0.85);
    else this.camPitch = clamp(this.camPitch + turnY, -0.15, 1.1);
    this.lookIdle = turnX || turnY ? 0 : this.lookIdle + dt;
    if (this.lookIdle > 1.5 && Math.abs(k.speed) > 0.8) {
      const f = 1 - Math.exp(-dt * 2);
      this.camYaw -= this.camYaw * f;
      this.camPitch += (CAM_PITCH - this.camPitch) * f;
      this.eyeTilt -= this.eyeTilt * f;
    }
    // Behind the bike, and as it tips into a bend a touch ahead of it: the view goes round with it instead of after it.
    const round = clamp(-0.31 * k.bends.tip * k.sharp, -0.4, 0.4) * clamp(k.speed / 2, 0, 1) * sway.by;
    this.camHeading += angle(k.yaw + round - this.camHeading) * (1 - Math.exp(-Math.min(dt, 0.1) * (4 - 10 * Math.min(0.26, Math.abs(this.camOff.at)))));
    // Along a wall it stands to the open side, not over the eaves, and comes round after you as you leave it.
    this.camOff.to(-0.26 * k.wall * clamp(k.speed / 3, 0, 1), 4, Math.min(dt, 0.1));
    const h = this.camHeading + this.camOff.at + this.camYaw + (back ? Math.PI : 0); // C or R3 held: behind you at once (as in a car)
    // Over the rider's head: the road ahead shows above it.
    const race = sway.by * k.effort.up; // at a sprint a little lower and wider
    const tilt = this.camPitch - 0.07 * race;
    this.camGives.to(0.016 * sway.by * clamp(k.gains, -6, 4), 5, Math.min(dt, 0.1));
    const dist = (k.kind.far + k.kind.farther * Math.abs(k.speed)) * (1 + this.camGives.at);
    const soft = 1 - Math.exp(-Math.min(dt, 0.1) * 7); // (a kerb and a root are the wheels', not the view's)
    this.camY = Number.isNaN(this.camY) || Math.abs(k.y - this.camY) > 3 ? k.y : this.camY + (k.y - this.camY) * soft;
    const target: Point = { x: k.x, y: this.camY + k.kind.over, z: k.z };
    const want: Point = {
      x: target.x + Math.sin(h) * Math.cos(tilt) * dist,
      y: target.y + Math.sin(tilt) * dist,
      z: target.z + Math.cos(h) * Math.cos(tilt) * dist,
    };
    // Something between you and the camera (a wall, a hedge): it comes closer.
    const wall = Math.max(0.12, this.world.clearance(target, want, k.key, k.led || k.ramp ? RAMP : undefined) - 0.3 / dist);
    let c = wall;
    if (k.springs) for (const o of this.trees) c = Math.min(c, before(o, target, want)); // among the trees: never in a trunk
    this.camNear += (c - this.camNear) * (1 - Math.exp(-Math.min(dt, 0.1) * (c < this.camNear ? 16 : 2.5))); // out again softly
    c = Math.max(0.12, Math.min(this.camNear, wall, c + 0.12));
    camera.position.set(target.x + (want.x - target.x) * c, target.y + (want.y - target.y) * c, target.z + (want.z - target.z) * c);
    // And beside a wall not with its nose in the bricks. (Nearer it is over your own bike's block.)
    if (c * dist > 1 && !k.led && !k.ramp) this.world.resolve(camera.position, camera.position.y - 0.12, 0.3, 0, 0.32);
    // Over the ground behind: a bank, a jump's far side.
    if (k.springs) camera.position.y = Math.max(camera.position.y, this.world.groundAt(camera.position.x, camera.position.z, k.y + (k.led ? 4 : 1), 0.3).y + (k.led ? 1.1 : 0.45));
    camera.lookAt(target.x, target.y, target.z);
    this.camRoll += (-0.25 * sway.by * k.bend - this.camRoll) * (1 - Math.exp(-Math.min(dt, 0.1) * 4));
    const quick = 1 - Math.exp(-Math.max(0, Math.abs(k.speed) - 2.5) / 4);
    this.fovScale += (1 + 0.06 * sway.by * quick + 0.05 * race - this.fovScale) * (1 - Math.exp(-Math.min(dt, 0.1) * 2));
    camera.rotateZ(this.camRoll);
    if (this.eyes && this.own && (this.saddling?.way.sits ?? false)) {
      // From the rider's own eyes (V): over the hips as they are drawn, the head keeping its own balance (riderEyes.ts).
      const h = this.hipsAt;
      const [fx, fz] = k.forward;
      const spot = k.springs ? SPOTS.mtb : SPOTS.bike;
      this.head.place(camera, dt, { x: k.x + fx * h.ahead - fz * h.side, y: k.y + h.up, z: k.z + fz * h.ahead + fx * h.side, yaw: k.yaw, pitch: k.pitch, roll: k.lean },
        { yaw: this.camYaw + 0.28 * sway.by * k.body.head[0], tilt: this.eyeTilt, back }, spot, sway.by <= 0); // (round the bend, as their head goes)
      this.fovScale = Math.max(this.fovScale, spot.wide);
    } else this.head.rest();
  }

  /**
   * Every frame: the others' bikes where their ticks put them, then each bike's lean, bars, wheels,
   * cranks and stand from how it moves, its block in the collision world and its sound; drawn
   * within DRAW m of `eye` once in the game. Then your figure on yours, pedalling, or on its way off it to where you
   * stand (`you`; null: not on your feet).
   */
  update(dt: number, eye: THREE.Vector3, you: Stood | null = null): void {
    if (dt > 0) this.clock += Math.min(dt, 0.25);
    if (this.eyes) this.tremble.step(dt, this.shakes, sway.by);
    for (const f of this.fleets.values()) f.n = 0; // how many are drawn
    for (const k of this.bikes) {
      const mine = k.id === this.mounted;
      if (!k.ready) {
        this.world.setMoving(k.key, null);
        this.world.setMoving(k.key, null, 0, 0, true);
        continue;
      }
      // Knocked over: its fall. Together, a guess the server didn't take up within a second (it found no hit, or not yet
      // again) eases to where the server's ticks have it, else to where it stood: never left in mid-fall, never snapped.
      if (k.fall) this.tumble(k, dt);
      if (k.guess && this.clock - k.guess > 1) {
        const s = k.told ?? k.saved;
        k.guess = 0;
        k.saved = k.told = null;
        if (s) this.fallTo(k, s, 300 + 110 * Math.min(8, Math.hypot(s.x - k.x, s.z - k.z)), 0, false);
      }
      // Alone, one left lying unused since its first knock goes back to its own spot (together the server sends it there);
      // while something stands on the spot it waits a little.
      if (!this.together && k.lie && !k.rider && !k.fall && k.homeFrom !== null && this.clock - k.homeFrom > this.homeMs / 1000) {
        if (this.spotTaken(k, eye)) k.homeFrom += HOME_RETRY;
        else this.put(k, k.park.x, k.park.y, k.park.z, k.park.yaw, 0);
      }
      if (!mine && !k.fall && !(k.lie && !k.rider) && k.track.at(netClock.time, k.pose)) {
        const [x, y, z, yaw] = k.pose;
        const v = dt > 0 ? ((x - k.x) * -Math.sin(yaw) + (z - k.z) * -Math.cos(yaw)) / dt : 0;
        k.speed += (clamp(v, -BACK, k.kind.max * 1.3) - k.speed) * (1 - Math.exp(-dt * 8));
        Object.assign(k, { x, y, z, yaw });
      }
      if (!mine && !k.rider) k.speed *= Math.exp(-dt * 4); // standing: settles at once
      this.feel(k, dt, mine);
      k.shown = !k.away && (k.x - eye.x) ** 2 + (k.z - eye.z) ** 2 < DRAW * DRAW;
      if (k.shown) {
        const fleet = this.fleets.get(k.kind)!;
        this.fetchModel(fleet);
        this.row(k, fleet, fleet.n++);
        this.place(k);
        k.noise.update({ x: k.x, y: k.y, z: k.z, speed: Math.abs(k.speed), coasting: !k.pedalling && !!k.rider, tread: k.tread, wet: mood.wet, snow: mood.snow, air: !!k.springs && k.y - k.line > 0.05, rubs: this.rubs(k, mine, eye) }, dt);
      } else k.noise.stop();
      // Its block: ridden, in everyone's way (yours isn't in your own); standing, only in the way of people walking
      // (and of bikes: free), a car knocks it aside; lying, in nobody's way.
      const stands = !k.rider && !k.lie && !k.fall;
      this.world.setMoving(k.key, k.rider ? k.footprint() : null, k.y, k.y + RIDER_H);
      this.world.setMoving(k.key, stands ? k.footprint() : null, k.y, k.y + 1.1, true);
    }
    for (const f of this.fleets.values()) {
      for (const m of Object.values(f.meshes)) {
        m.count = f.n;
        m.visible = f.n > 0;
        m.instanceMatrix.needsUpdate = f.n > 0;
      }
    }
    this.poseOwn(dt, eye, you);
    const mine = this.mounted && !this.light() ? this.byId.get(this.mounted) : undefined;
    this.lamp.update(dt, mine?.ready && !mine.fall ? mine : null, !!mine?.springs);
  }

  /** What a bike's motion does to it this frame: lean, bars, wheels, cranks, stand; the same for yours and the others'. */
  private feel(k: Bike, dt: number, mine: boolean): void {
    if (!(dt > 0)) return;
    const d = Math.min(dt, 0.1);
    const ease = (rate: number) => 1 - Math.exp(-d * rate);
    const turned = angle(k.yaw - k.lastYaw);
    const c = k.kind;
    const jump = k.fresh || Math.hypot(k.x - k.lastX, k.z - k.lastZ) > 3 + c.max * dt * 1.5;
    k.fresh = false;
    if (jump) k.springs?.rest(), k.wheels?.rest(), k.effort.rest(), k.body.rest(), k.bends.rest(), k.tail.rest();
    if (jump) k.yawRate = 0;
    else k.yawRate += (turned / dt - k.yawRate) * ease(10);
    const v = k.speed;
    if (!mine) {
      // The others': the back wheel from where its nose points and where it goes, the bars from the turn, the pedals turning
      // while it speeds up or holds its speed.
      const dx = k.x - k.lastX, dz = k.z - k.lastZ, gone = !jump && Math.hypot(dx, dz) > 0.02 && !!k.rider;
      k.tail.watch(dt, gone ? angle(k.yaw - Math.atan2(-dx, -dz)) : 0, gone && !(k.springs && k.springs.air > 0.05) ? (k.lastSpeed - v) / dt : 0, v);
      k.steer += (clamp(Math.atan((k.yawRate * c.wb) / Math.max(Math.abs(v), 1.5)) - 0.8 * k.tail.out, -BEND.lock, BEND.lock) - k.steer) * ease(8);
      const cap = paceOf(k, k.slope);
      k.legs = legsAt(k.bend);
      k.effort.watch(dt, k.y, k.soil.roll + DRAG * v * v, { v, cap, pulls: Math.min(c.accel, c.power / (MASS * Math.max(v, 1))) });
      k.sprints = !!k.rider && !k.fall && k.effort.sprints && !(k.springs && k.y - k.line > 0.05);
      k.pedalling = !!k.rider && k.legs > (k.pedalling ? 0.35 : 0.6) && v > 0.5 && v - k.lastSpeed > -0.6 * dt && v < (k.sprints || k.slope > -0.025 ? sprintCap(k, k.slope) : cap) + 0.5 && !(k.springs && k.springs.air > 0.05);
    }
    // Standing with someone on it: on their left foot (bikeStand.ts).
    if (k.rider && !k.fall) k.foot.move(d, v, k.lastSpeed, k, (x, z) => this.world.groundAt(x, z, k.y + CLEAR, CLEAR).y);
    else k.foot.clear();
    // Leaning into the turn as much as the speed and the turn ask: yours a moment before its path, someone else's as their
    // newest state has it, a tenth of a second before it is drawn there. On its stand when nobody rides it.
    // (Turning right the heading goes down: a negative yaw rate leans it right.)
    // Knocked over: falling, its lean is the fall's; lying, on its side, turned with the ground across it.
    if (!k.fall) {
      // A mountain bike has no stand: out of its rack it is laid on its left side, its chain up.
      const laidDown = !!k.springs && !k.rider && !k.lie && Math.hypot(k.x - k.park.x, k.z - k.park.z) > 0.5;
      if (k.rider) {
        if (!mine) k.bends.step(d, -leanFor(v, k.ahead), 0, AS_TOLD);
        k.bend = clamp(mine ? leanFor(v, k.bends.tip * k.sharp) : k.bends.tip, -c.lean - 0.2, c.lean + 0.2) + (k.over -= k.over * ease(6));
      } else {
        const want = k.lie || laidDown ? (k.lie || -1) * KNOCK.lie + this.across(k) : c.parked;
        k.over = k.bend = k.lean + (want - k.lean) * ease(k.lie ? 12 : 3);
      }
      k.lean = k.bend - STAND.lean * k.foot.rests; // and onto the foot on the ground
    }
    k.fold += ((k.rider || k.lie || k.fall ? 1 : 0) - k.fold) * ease(k.rider || k.fall ? 10 : 4);
    const turn = (v / c.wheel) * dt;
    const spun = Math.sign(turn) * Math.min(Math.abs(turn), SPIN_STEP);
    k.spin -= spun;
    if (!k.tail.locked) k.spinR -= spun;
    const strokes = k.pedalling ? Math.min(Math.abs(turn) / gearAt(c.gear, v), CRANK_STEP) : 0;
    if (k.pedalling) k.crank -= Math.sign(turn) * strokes;
    // Rolling, the pedals level, the outer one down through a bend; standing, the right one up to push off with.
    if (Math.abs(v) > 0.8) k.crank = k.body.cranks(k.crank, k.pedalling, k.bend, d);
    else if (!k.pedalling) k.crank += k.foot.brings(k.crank, d);
    // Out of the saddle for a sprint, as long as the legs push, and up a steep hill.
    k.effort.feel(d, (k.sprints && k.legs > 0.4) || k.body.climbs, k.crank, strokes / dt, k.bend, k.foot.rests);
    k.gains = jump ? 0 : clamp((v - k.lastSpeed) / dt, -9, 6);
    k.body.feel(d, { v, gains: k.gains, bend: k.rider && !k.fall ? k.bend : 0, turns: mine ? -k.bends.tip * k.sharp : k.ahead, slope: k.slope, pedals: k.pedalling, up: k.effort.up, fat: !!k.springs });
    // The nose up or down with the ground under the wheels.
    const [fx, fz] = k.forward;
    if (k.shown || mine) {
      const front = this.world.groundAt(k.x + fx * c.wb / 2, k.z + fz * c.wb / 2, k.y + CLEAR + 0.2, CLEAR + 0.2);
      const back = this.world.groundAt(k.x - fx * c.wb / 2, k.z - fz * c.wb / 2, k.y + CLEAR + 0.2, CLEAR + 0.2).y;
      const line = k.line = (front.y + back) / 2;
      const flies = !!k.springs && k.y - line > 0.05;
      k.slope = clamp((front.y - back) / c.wb, -c.slope, c.slope);
      if (!flies) k.trail = front.name === 'Trail' ? trailAt(k.x, k.z)?.line ?? 'ramp' : null;
      const lies = Math.atan2(front.y - back, c.wb);
      if (!k.springs) {
        // Ridden, its nose goes as its two wheels do: up a kerb first the one, then the other.
        const w = k.rider && !k.fall ? k.wheels : null;
        if (w && (!mine || Number.isNaN(w.y[0]))) {
          this.stands(k, w, dt);
          const y = (w.y[0] + w.y[1]) / 2;
          if (Math.abs(y - k.y) < 0.3) k.y = y; // (told twenty times a second, a kerb was a ramp)
        }
        k.pitch += (clamp(w ? Math.atan2(w.y[0] - w.y[1], c.wb) : lies, -0.35, 0.35) - k.pitch) * ease(w ? 30 : 12);
      } else {
        // In the air the nose follows the way it flies, and near the ground the ground it comes down on.
        const vy = (k.y - k.lastY) / dt;
        const near = clamp((k.y - line) / 0.5, 0, 1);
        const flown = clamp(Math.atan2(vy, Math.max(4, Math.abs(v))) * 0.7, -0.5, 0.45);
        k.pitch += ((flies ? lies + (flown - lies) * near : clamp(lies, -0.75, 0.75)) - k.pitch) * ease(flies ? 6 : 16);
        k.springs.feel(d, flies ? k.y : line, [front.y, back], v, !!k.rider, k.pedalling, front.mat !== 'road' && front.mat !== 'paving', clamp((front.y - back) / c.wb, -1, 1), k.effort.up, k.gains);
      }
      this.rolls(k, flies ? undefined : front.mat);
      if (k.wheels && k.rider) for (const axle of [0, 1] as const) this.knocks(k, k.wheels.hit[axle], axle);
      if (!flies) soilOf(k.tread, k.trail, mood.wet, mood.snow, !!k.springs, k.soil);
      this.scuffs(k, dt, flies || jump || !!k.fall || !k.rider ? null : back, front.mat);
      this.onRoll?.(k, k.x, front.y, back, k.z, k.yaw, !k.fall && !k.lie && !flies);
    }
    k.lastX = k.x;
    k.lastY = k.y;
    k.lastZ = k.z;
    k.lastYaw = k.yaw;
    k.lastSpeed = v;
    k.scrapes *= Math.exp(-d * 9);
  }

  /** What its tyres roll on, and the knock of each wheel over a joint between the slabs (world/roadFeel.ts). `mat`: the ground's. */
  private rolls(k: Bike, mat: string | undefined): void {
    const v = Math.abs(k.speed);
    const [fx, fz] = k.forward;
    k.beat = 0;
    for (const axle of [0, 1] as const) {
      const d = axle ? -k.kind.wb / 2 : k.kind.wb / 2;
      const on = mat === 'road' && v > 0.5 ? laid.roads?.at(k.x + fx * d, k.z + fz * d) ?? null : null;
      if (axle === 0) k.tread = on?.tread ?? treadOf(mat);
      if (!k.joints.over(axle, on) || v < 1 || k.fall) continue;
      k.noise.joint(v, axle === 1);
      k.beat = Math.min(1, v / 8);
    }
  }

  /** One of a city bike's wheels knocked up a kerb or dropped off one, at `hit` m/s: heard, and felt by its rider. */
  private knocks(k: Bike, hit: number, axle: 0 | 1): void {
    if (!(hit > WHEELS.felt)) return;
    k.noise.kerb(hit, axle === 1);
    k.beat = Math.max(k.beat, Math.min(1, hit / 2.4));
  }

  /** What its tyres do to the ground they are on (`y`; null: on none): the mark of a back wheel that slides, and dust, clods, spray or powder. */
  private scuffs(k: Bike, dt: number, y: number | null, mat: string | undefined): void {
    const slip = y === null ? 0 : k.tail.slips, half = k.kind.wb / 2;
    if (y === null || Math.abs(k.speed) < 0.5) return void (k.mark = null);
    const [fx, fz] = k.forward, [front, rear] = this.touch;
    Object.assign(rear, { x: k.x - fx * half, y, z: k.z - fz * half, slip, mat });
    Object.assign(front, { x: k.x + fx * half, y: y + k.slope * k.kind.wb, z: k.z + fz * half, slip: 0, mat });
    this.tyres?.roll(k, dt, fx * k.speed, fz * k.speed, this.touch, 0.42);
    // On a lawn and in the snow there is no line to see (the wheels' tracks in the snow are main.ts's).
    if (slip < 0.15 || (k.tread === 'soft' && !k.trail) || mood.snow > 0.4) return void (k.mark = null);
    const m = k.mark;
    if (!m) return void (k.mark = { x: rear.x, y, z: rear.z });
    const long = Math.hypot(rear.x - m.x, rear.z - m.z);
    if (long < 0.2) return;
    const loose = k.tread === 'gravel' || !!k.trail;
    if (long < 2) skidMarks.lay(m.x, m.y, m.z, rear.x, y, rear.z, slip * (loose ? 0.5 : 0.9) * (1 - 0.6 * mood.wet), loose ? 0.075 : 0.045);
    Object.assign(m, { x: rear.x, y, z: rear.z });
  }

  /** How the road shakes you on the bike you ride (camWeight.ts road): harder than in a car, there are no springs under you. */
  get shakes(): { hard: number; rate: number } | null {
    const k = this.mounted ? this.byId.get(this.mounted) : undefined;
    return k ? rattle(k.tread, 2.2 * Math.abs(k.speed)) : null;
  }

  /** How hard one of its wheels went over a joint this frame (0..1). */
  get beat(): number {
    return (this.mounted ? this.byId.get(this.mounted)?.beat : 0) ?? 0;
  }

  /** What a ridden bike near the `eye` is heard to do besides rolling (world/bikeVoices.ts). */
  private rubs(k: Bike, mine: boolean, eye: THREE.Vector3): Rubs | null {
    if (!k.rider || k.fall || Math.hypot(k.x - eye.x, k.z - eye.z) > 30) return null;
    const push = k.pedalling ? (0.3 + 0.7 * k.effort.up) * (0.5 + 0.5 * Math.abs(Math.cos(k.crank))) : 0;
    return Object.assign(this.heard, { slips: k.tail.slips, scrapes: k.scrapes, brakes: k.brakes, push, own: mine });
  }

  /** Each of the bike's parts where it is this frame, and where its rider sits, holds on and pedals. */
  private place(k: Bike): void {
    // Leaning past a ridden bike's most (knocked over, falling or lying), it is lifted onto its bars and pedal; in the air thrown.
    const lean = Math.abs(angle(k.lean));
    const lift = Math.max(0, LIFT_FROM - Math.cos(lean)) * LIFT_PER + k.hop;
    const shaken = this.eyes && k.id === this.mounted ? this.tremble : null; // seen from its saddle the road is in the bars
    k.matrix.compose(_v.set(k.x, k.y + lift + (k.springs?.sink ?? 0) + (shaken?.up ?? 0), k.z), _q.setFromEuler(_e.set(k.pitch + (k.springs?.nod ?? 0), k.yaw, -k.lean - k.effort.rock, 'YXZ')), _s);
    k.up.set(0, 1, 0).applyQuaternion(_q);
    const fleet = this.fleets.get(k.kind)!;
    const rig = fleet.rig;
    if (!rig) return;
    const set = (p: string, m: THREE.Matrix4) => fleet.meshes[p]?.setMatrixAt(k.row, m);
    set('FramePaint', _m.multiplyMatrices(k.matrix, rig.rest.FramePaint));
    set('Frame', _m.multiplyMatrices(k.matrix, rig.rest.Frame));
    // The steering: about the head tube's axis (the part's own y).
    k.steerMatrix.multiplyMatrices(k.matrix, rig.rest.Steer).multiply(_n.makeRotationY(k.steer + (shaken?.turn ?? 0)));
    set('Steer', k.steerMatrix);
    // What turns with the bars, from its rest place: the front wheel, the grips.
    const bars = _n.copy(k.steerMatrix).multiply(rig.steerInv);
    if (k.springs && rig.marks) this.placeSprung(k, k.springs, rig, rig.marks, set);
    else {
      set('ForkPaint', k.steerMatrix);
      set('WheelF', _m.multiplyMatrices(bars, rig.rest.WheelF).multiply(_r.makeRotationX(k.spin)));
    }
    k.grips[0].copy(rig.grips[0]).applyMatrix4(bars);
    k.grips[1].copy(rig.grips[1]).applyMatrix4(bars);
    k.bars.forEach((b, i) => {
      const s = i ? 1 : -1;
      b.at.copy(k.grips[i]);
      if (k.springs) {
        // Its grips lie across: the fingers over them from behind, the palms on them from above.
        b.palm.set(-s * 0.12, -0.8, -0.58).transformDirection(bars);
        b.along.set(s * 0.1, -0.58, -0.8).transformDirection(bars);
        return;
      }
      b.palm.set(-s * 0.75, -0.66, 0).transformDirection(bars);
      b.along.set(s * 0.66, -0.75, 0).transformDirection(bars);
    });
    if (!k.springs) set('WheelR', _m.multiplyMatrices(k.matrix, rig.rest.WheelR).multiply(_n.makeRotationX(k.spinR)));
    set('Crank', _m.multiplyMatrices(k.matrix, rig.rest.Crank).multiply(_n.makeRotationX(k.crank)));
    // The pedals go round with the cranks and stay level.
    const c = Math.cos(k.crank);
    const s = Math.sin(k.crank);
    PEDALS.forEach((p, i) => {
      const r = rig.rest[p];
      _v.setFromMatrixPosition(r).sub(rig.bb);
      const y = _v.y * c - _v.z * s;
      const z = _v.y * s + _v.z * c;
      _v.set(rig.bb.x + _v.x, rig.bb.y + y, rig.bb.z + z);
      _m.makeTranslation(_v.x, _v.y, _v.z).premultiply(k.matrix);
      set(p, _m);
      k.pedals[i].setFromMatrixPosition(_m).addScaledVector(k.up, k.kind.sole);
      k.tilt[i] = pedalTilt(-z / k.kind.crank, y / k.kind.crank);
    });
    k.foot.blend(k.pedals[0]);
    k.tilt[0] += (STAND.heel - k.tilt[0]) * k.foot.rests;
    if (!k.springs) set('Stand', _m.multiplyMatrices(k.matrix, rig.rest.Stand).multiply(_n.makeRotationFromQuaternion(_q.slerpQuaternions(NO_TURN, FOLD, k.fold))));
    k.saddle.copy(rig.saddle);
    const w = k.springs, push = k.effort;
    if (w) lowered(k.saddle, w.drop);
    if (w || push.up > 0) {
      // Someone standing on the pedals: over the bike's middle by their own balance, not turned with its nose nor swung
      // with it at a sprint; out to the high side as it leans under them.
      const p = k.pitch * (k.pitch > 0 ? 0.65 : 0.55);
      const [fx, fz] = k.forward;
      const up = (w ? w.hipY + w.sink + w.give : k.kind.stands.y) + push.bob, back = w ? w.hipBack : k.kind.stands.back;
      const ahead = -back * Math.cos(p) - up * Math.sin(p), high = up * Math.cos(p) - back * Math.sin(p);
      const side = Math.sin(k.lean) * (high - 0.1) + push.side;
      k.hips.set(k.x + fx * ahead - fz * side, k.y + 0.1 + (high - 0.1) * Math.cos(k.lean), k.z + fz * ahead + fx * side);
      heldBack(k.hips, k.grips);
    }
    k.saddle.applyMatrix4(k.matrix);
  }

  /** A mountain bike's parts that move with its springs: the fork's legs and both wheels, the back triangle, the shock, the saddle's post. */
  private placeSprung(k: Bike, w: Springs, rig: Rig, marks: MtbMarks, set: (p: string, m: THREE.Matrix4) => void): void {
    // The fork's legs slide up along the steering axis (the part's own y), the wheel in them.
    const slide = _sl.copy(k.steerMatrix).multiply(_r.makeTranslation(0, w.comp[0] * 1.09, 0));
    set('Lower', slide);
    slide.multiply(rig.steerInv);
    set('WheelF', _m.multiplyMatrices(slide, rig.rest.WheelF).multiply(_r.makeRotationX(k.spin)));
    for (const p of ['SwingPaint', 'Swing', 'WheelR'] as const) {
      swung(marks, rig.rest[p], w.comp[1], _m).premultiply(k.matrix);
      if (p === 'WheelR') _m.multiply(_r.makeRotationX(k.spinR));
      set(p, _m);
    }
    set('Shock', shockAt(marks, w.comp[1], _m).premultiply(k.matrix));
    set('Post', postAt(rig.rest.Post, w.drop, _m).premultiply(k.matrix));
  }

  /** A lying bike: the slope of the ground across it (rad, rising to its right lessens a lean to the right), when drawn. */
  private across(k: Bike): number {
    if (!k.shown) return 0;
    const c = k.side;
    if (c.x === k.x && c.z === k.z && c.yaw === k.yaw) return c.v; // it lies still: worked out once where it lies
    const [fx, fz] = k.forward;
    const right = this.world.groundAt(k.x - fz * 0.4, k.z + fx * 0.4, k.y + 0.3, 0.3).y;
    const left = this.world.groundAt(k.x + fz * 0.4, k.z - fx * 0.4, k.y + 0.3, 0.3).y;
    Object.assign(c, { x: k.x, z: k.z, yaw: k.yaw, v: clamp(-Math.atan2(right - left, 0.8), -0.4, 0.4) });
    return c.v;
  }

  /** Whether a picture has any of them in view, a sun's map too; asked for each of their parts. */
  private inView(kind: BikeKind, frustum: THREE.Frustum): boolean {
    if (behind.all) return true; // before you play each part is drawn, so that its shader is ready
    const { walls } = behind;
    return this.bikes.some((k) => k.shown && k.kind === kind && frustum.intersectsSphere(_ball.set(_v.set(k.x, k.y + 0.5, k.z), AROUND))
      && !(walls && walls.hides(k.x - AROUND, k.z - AROUND, k.x + AROUND, k.z + AROUND, k.y + 0.5 + AROUND)));
  }

  /** Bike `k` takes place `i` in its kind's meshes this frame, in its own colour. */
  private row(k: Bike, fleet: Fleet, i: number): void {
    k.row = i;
    if (!fleet.rig || fleet.rows[i] === k) return;
    fleet.rows[i] = k;
    for (const p of k.kind.painted) {
      const mesh = fleet.meshes[p];
      mesh.setColorAt(i, k.paint);
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  /**
   * Where a rider's figure goes on bike `k`: hips on the saddle, leaning with it; feet on the pedals, hands on the grips.
   * Standing, off the saddle to the left, onto the foot on the ground.
   */
  private seatOf(k: Bike): BikeSeat {
    const rests = k.foot.rests;
    const [fx, fz] = k.forward;
    const root = _v.copy(k.saddle).addScaledVector(k.up, SIT_UP - STAND.slide[1] * rests + (k.wheels?.bump ?? 0));
    root.x += (fz * STAND.slide[0] + fx * STAND.slide[2]) * rests;
    root.z += (-fx * STAND.slide[0] + fz * STAND.slide[2]) * rests;
    // Up on the pedals (a mountain bike's over rough ground, anyone's at a sprint): the hips where their own balance has them.
    const w = k.springs?.stand ?? k.effort.up;
    const wide = k.springs ? 0.3 * w * (1 - 0.7 * k.effort.up) : 0.08 * w;
    if (w > 0) root.lerp(k.hips, w);
    // From the hips down to the figure's floor, as the figure itself is turned (its nose goes up and down less than the
    // bike's, and it leans into a bend a little less).
    const pitch = k.pitch * (1 - 0.7 * w), roll = -k.lean + k.bend * (1 - BODY.leans[k.springs ? 1 : 0]);
    root.add(_h.set(0, -HIPS, 0).applyEuler(_e.set(pitch, k.yaw, roll, 'YXZ')));
    const knees: [number, number] = [Math.max(wide, k.body.out[0]), Math.max(wide, k.body.out[1])];
    return {
      x: k.saddle.x, y: k.saddle.y, z: k.saddle.z, yaw: k.yaw - Math.PI, roll, pitch,
      root: { x: root.x, y: root.y, z: root.z }, bike: { lean: (k.springs?.bow ?? 0.3 + (k.kind.stands.lean - 0.3) * w) + k.body.over, out: knees[0] + knees[1] > 0.005 ? knees : undefined, head: k.body.head, pedals: k.pedals, tilt: k.tilt, stands: rests, grips: k.grips, bars: k.bars, helmet: k.springs ? helmet(`#${k.paint.getHexString()}`) : undefined, at: { x: k.x, y: k.y, z: k.z, yaw: k.yaw, v: k.speed } },
    };
  }

  /** Your figure on the bike you ride, posed as the others see you. */
  private poseOwn(dt: number, eye: THREE.Vector3, you: Stood | null): void {
    const s = this.saddling;
    if (!s || !this.own || !this.fleets.get(s.k.kind)!.rig) return;
    if (!this.mounted && (!you || s.way.ends)) return this.noOwn();
    const seat = this.mounted ? s.way.on(dt, this.seatOf(s.k)) : s.way.off(dt, you!);
    const yaw = seat.yaw + Math.PI;
    this.ownRoot.position.set(seat.root.x, seat.root.y, seat.root.z);
    this.ownRoot.rotation.set(seat.pitch ?? 0, yaw, seat.roll ?? 0, 'YXZ');
    const eyes = this.eyes && !!this.mounted && s.way.sits, spot: Eyes = s.k.springs ? SPOTS.mtb : SPOTS.bike;
    if (eyes) {
      const { k } = s, [fx, fz] = k.forward;
      const off = _v.set(0, HIPS, 0).applyEuler(this.ownRoot.rotation), hips = _h.copy(this.ownRoot.position).add(off);
      this.head.settle(hips, k.grips, k.yaw, k.pitch, spot);
      // At a sprint the bars swing under you, not your eyes with them.
      const swung = Math.sin(k.effort.rock) * (k.grips[0].y - k.y) * 0.8 * (1 - this.head.bow);
      hips.x += fz * swung;
      hips.z -= fx * swung;
      this.ownRoot.position.copy(hips).sub(off);
      this.ownRoot.position.y -= this.head.keeps(hips.y); // (the eyes go by the hips themselves, below: not by this)
      const dx = hips.x - k.x, dz = hips.z - k.z;
      // Your wrists lower and further back: from up here the cuffs would hide your hands.
      const lower = spot.wrists[0] * (1 - this.head.bow), behind = spot.wrists[1] * (1 - this.head.bow);
      k.bars.forEach((b, i) => {
        const o = this.eyeBars[i];
        o.at.copy(b.at);
        o.along.copy(b.along).addScaledVector(k.up, lower).addScaledVector(_v.set(fx, 0, fz), behind);
        o.palm.copy(b.palm).addScaledVector(k.up, -lower);
      });
      Object.assign(this.hipsAt, { ahead: dx * fx + dz * fz, up: hips.y - k.y, side: dz * fx - dx * fz });
    }
    this.ownRoot.visible = s.way.sits || Math.hypot(eye.x - seat.root.x, eye.y - seat.root.y - 1.6, eye.z - seat.root.z) > 0.6; // (not round your own eyes)
    const pose: Pose = {
      speed: 0, forward: 0, side: 0, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol',
      yaw, air: 0, vy: 0, seat: yaw, far: eye.distanceTo(s.k.saddle), bike: eyes ? { ...seat.bike, bars: this.eyeBars, lean: this.head.leans(seat.bike.lean ?? 0.3, spot, seat.pitch) } : seat.bike, headless: eyes, arms: eyes ? this.head.arms(spot) : null,
    };
    this.own.animate(dt, pose);
  }
}

const PEDALS = ['PedalL', 'PedalR'] as const;

