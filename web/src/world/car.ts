import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { streetSpec } from '../../shared/streetCars.mjs';
import { DOOR_OPEN, streetLamp, streetModel } from './streetCar';
import CARS from '../../shared/car.json';
import { KNOCK } from '../../shared/bikeKnock.mjs';
import { truckSpec } from '../../shared/assaultFields.mjs';
import { FLAG_COLORS } from '../../shared/flagFields.mjs';
import { truckModel } from './truck';
import type { CarSample } from '../../shared/wire.mjs';
import { sway } from '../camWeight';
import { netClock, Track } from '../net/track';
import { AIR_GAP, CarBody, groundPlane, PITCH_MAX, rideHeight, ROLL_MAX, skid } from './carBody';
import { inSwing } from './carBoard';
import { crackSound, CarWear } from './carDamage';
import { G, MASS, surfaceGrip, tyreForces, YAW_INERTIA } from './carGrip';
import { CarLamps } from './carLights';
import { mirrorStreet } from './carPaint';
import { CarSound } from './carSound';
import type { Brush, Point, World } from './collision';
import { keptFile, type KeptFile } from './keptFile';
import { mood } from './mood';
import { leap, QUAD, QuadRig, shy, type Free, type Tune } from './quad';
import { Joints, laid, rattle, rush, type Tread, treadOf } from './roadFeel';
import { mustReplace } from './shaderText';
import { skidMarks } from './skidMarks';
import { blanket, blanketLies, blanketMaterial, blankets, blanketShape, topOf } from './snowBlanket';
import { snowOnCar } from './snowCover';
import type { WheelFx, WheelTouch } from './wheelFx';
import type { Body } from '../../shared/carCrash.mjs';

/**
 * The cars you can drive (shared/car.json): the black Tesla Model Y on our driveway, the blue
 * Model 3 at the bungalow, and a white Model Y and a red Model 3 in the bays by the church in
 * Smetlede. You get in with E (or Triangle) and drive with a camera behind the car; it stops
 * against the house, fences, trees and other players, and pushes through a hedge, held back hard; it
 * dents, scratches and gets muddy, and water holds it (world/carDamage.ts). In multiplayer one player drives
 * each car at a time and the others see it move (see game.mjs), drawn a little behind on the
 * server's clock between the states it sends (net/track.ts), so it drives smoothly for them and for
 * the passenger.
 *
 * The models are built in Blender from the cars' published sizes (tools/tesla_cars.py),
 * so they need no licence; both use the same material names, so each gets
 * the game's materials with its own paint. Their wheels are separate parts with their axle as
 * origin, so they roll and the front ones steer. Each model is fetched once: two cars of a kind
 * share its geometry.
 *
 * The village's cars are in the game (drawn, solid, within reach) once the village has loaded
 * (`ready`, set by main.ts); until then they wait at their parking spot's height. A car is drawn
 * within DRAW m of the eye.
 *
 * More Teslas can be spawned with /tesla (shared/car.json: placed; together the admin's, or a player's when the admin allows it, in
 * multiplayer, anyone's alone): each is one of these cars in a paint of its own, with a `kind`, and
 * is taken away again with dispose().
 */

/** `accel`: how it pulls away (m/s2, else the Teslas' ACCEL); the village's everyday cars also run on petrol (shared/streetCars.mjs). */
export type CarSpec = (typeof CARS.cars)[keyof typeof CARS.cars] & { accel?: number; quad?: boolean };
type Kind = keyof typeof CARS.placed.kinds;
/** The most placed Teslas at once. */
export const PLACED_MAX = CARS.placed.max;

/** A placed Tesla's spec (its base car's model, size and speeds in its own paint), standing at `at`; null for a kind the catalogue doesn't know. */
export function placedSpec(kind: string, at: { x: number; y: number; z: number; yaw: number }): CarSpec | null {
  // Attack and defend's spawn truck (shared/assaultFields.mjs, world/truck.ts), in its team's colour: never a spawnable kind.
  const truck = truckSpec(kind);
  if (truck) return { ...truck, paint: FLAG_COLORS[kind === 'truck-blue' ? 'blue' : 'red'], village: false, park: { x: at.x, y: at.y, z: at.z, yaw: at.yaw } };
  const street = streetSpec(kind); // one of the village's everyday cars (world/streetCar.ts)
  if (street) return { ...street, village: false, park: { x: at.x, y: at.y, z: at.z, yaw: at.yaw } };
  if (!Object.hasOwn(CARS.placed.kinds, kind)) return null;
  const k = CARS.placed.kinds[kind as Kind];
  const base = CARS.cars[k.base as keyof typeof CARS.cars];
  return { ...base, name: k.name, paint: k.paint, metal: k.metal, village: false, park: { x: at.x, y: at.y, z: at.z, yaw: at.yaw } };
}

export interface CarState {
  /** Which car (shared/car.json) */
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Front wheel angle (rad) */
  s: number;
  /** Who drives it, or null */
  driver: string | null;
  /** Who rides along in the passenger seat (multiplayer), or null */
  passenger?: string | null;
  /** A spawned Tesla: its kind (shared/car.json: placed) */
  kind?: string;
  /** One of Steal the flag's parked cars (server/flags.mjs): there only while it is played */
  flag?: boolean;
  /** Its dents and mud as its driver's page last sent them (world/carDamage.ts pack; server/game.mjs dent) */
  dm?: number[];
}

export interface DriveInput {
  throttle: number;
  brake: number;
  /** -1 left .. 1 right */
  steer: number;
  handbrake: boolean;
}

/**
 * A car hit something hard (world/crash.ts shows and sounds it): where on the plan and at what height, the
 * way out of what it hit, how fast it went into it (m/s), and what it was: the block's material, `tree`, or
 * a moving part's key (another car: car-<id>).
 */
export interface CrashHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  speed: number;
  what: string;
  /** It came down on the ground (`speed` m/s downwards, `what` the ground's material), no crash (world/crash.ts land) */
  land?: boolean;
  /** Landing: how far its wheels are from its middle, along and across (m) */
  wheels?: [number, number];
}

/** Something round the car can't drive through: a player, a tree trunk. */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
  /** A young tree (under 6 m): it gives a little, no bounce back, its crown shaken low (world/crash.ts) */
  young?: boolean;
  /** A young tree a car snaps at speed (world/breakage.ts): its number in the shared list (shared/smash.mjs) */
  piece?: number;
}

/**
 * Cars that run into each other (world/carCrashes.ts): with it the other cars are no walls to the one you drive but push
 * and are pushed. `begin` a frame at the wheel gives the car's body to fill in (null: cars are walls now, as in a match);
 * `meet` after each small step changes its speeds and place by what it touched.
 */
export interface Rams {
  soft(key: string): boolean;
  gives(b: Brush): boolean;
  begin(car: Car, vx: number, vz: number, dt: number): Body | null;
  meet(car: Car, dt: number, can: (x: number, z: number) => boolean): CrashHit | null;
}

/** A car in a pond or a ditch this frame (world/crash.ts water): where, the water's surface, its way and speed (m/s). */
export interface CarWater {
  x: number;
  z: number;
  level: number;
  fx: number;
  fz: number;
  speed: number;
  halfL: number;
  halfW: number;
  /** It just went in */
  enter: boolean;
}

/** What a car does to the world round it, shown by world/crash.ts (main.ts sets Car.fx). */
export interface CarFx {
  brush(h: CrashHit): void;
  water(w: CarWater): void;
  steam(x: number, y: number, z: number, k: number, dt: number): void;
}

const WHEELBASE = 2.89; // m
const WHEEL_R = 0.356;  // m
const ACCEL = 6;        // m/s2 from standstill at full throttle, less towards top speed
const BRAKE = 10.5;     // m/s2 asked of the brakes (ABS holds it to what the ground grips: world/carGrip.ts)
const REVERSE = 3;      // m/s2 backwards
const HANDBRAKE = 1;    // g asked of the front brakes with the handbrake, the wheel straight (less as you steer); the rear wheels lock
const REGEN = 1;        // m/s2: off the pedal, the motor slows the car (as a Tesla does)
const GRIP = 12;        // how fast sideways sliding dies out at a crawl (1/s)
const ESC = 6;          // 1/s: how fast the stability control brings a sliding car back (not while the handbrake is on)
const STEER = 0.62;     // rad, the front wheels at full lock (less at speed, see step())
// The feel of the drive (15 Nov 2026, DECISIONS.md), the numbers to tune it by, with BRAKE, STEER, REGEN,
// HANDBRAKE and ESC above.
const TYRE = 1.2;         // the tyres' grip on the ground, times (1: as before 15 Nov): sharper corners, shorter stops
const STEER_HALF = 11.5;  // m/s where the lock at speed is down to half (higher: more lock in town)
const STEER_FALL = 2.2;   // how fast the lock falls beyond that (higher: calmer flat out)
const STEER_IN = 12;      // 1/s: how fast the wheel turns in
const STICK_CURVE = 1.5;  // a stick's push to the wheel, softer round the middle (1: straight); keys are full or nothing
const REVERSE_HOLD = 0.35; // s the brake is held at a standstill before it drives backwards (a new press at rest: at once)
const SPIN_FROM = 2.5;    // rad of slide where a held handbrake stops swinging the car further round (about half round)
const SPIN_DAMP = 8;      // 1/s: how firmly it stops there
const CAM_FOLLOW = 5;     // 1/s: how fast the camera follows the car's heading
const CAM_SLIDE = 3.5;    // 1/s: and while it slides
const CAM_SWING = 2.5;    // rad/s: the fastest the camera swings round the car (about 140 degrees a second)
/** m the camera behind the car needs at least; with less it looks for room higher up. */
const CAM_ROOM = 3.6;
const CLEAR = 0.3;      // m: lower things (kerbs, paving, a step) don't stop the car
const SPIN_STEP = 0.3;  // rad: the most a wheel turns per frame on screen (faster, the spokes seem to stand or run back)
const SPIN_MOST = 3;    // rad/s a knock turns it at most
const DRAW = 250;       // m from the eye: further off a car isn't drawn (about 30 draw calls each; the village's parked cars go at 200 m)
const ROLL_H = 0.45;    // m: the height the body pitches and rolls about, between the axles and the sills
const TILT = 0.2;       // rad: the most the ground under the wheels tilts the car
// In the air (world/carBody.ts rideHeight): how far the wheels hang down on their springs (m), and the nose
// dropping a little as a real car's does off a ramp: towards NOSE (rad, nose down) at NOSE_RATE (1/s).
const HANG = 0.08;
const NOSE = -0.08;
const NOSE_RATE = 2.5;
/** The numbers a quad has otherwise (world/quad.ts QUAD), as a car has them. */
const CAR = { base: WHEELBASE, wheelR: WHEEL_R, steer: STEER, half: STEER_HALF, esc: ESC, hold: 1.15, tyre: TYRE, front: 0.5, banked: 0, knobs: 0, scrub: 0, slope: 0, aloft: 0, tilt: TILT, twist: 0.06, rise: 0.35, hang: HANG, back: 6.5, over: 1.4, room: CAM_ROOM, tip: 0 } satisfies Tune;
/** What the tyres give in the air: nothing. */
const AIRBORNE = { fx: 0, fy: 0, mz: 0, roll: 0, slideF: 0, slideR: 0 };
/** Ground the tyres don't squeal on or mark: grass, earth, gravel (the block's material name, or none for the bare ground). */
const ROUGH = /grass|lawn|meadow|field|earth|soil|mud|gravel|sand|hedge|leaves|moss|forest|wood_floor/i;
/** How hard the road's own unevenness knocks a wheel, by what it rolls on (world/roadFeel.ts). */
const JIGGLE = { asphalt: 0.02, concrete: 0.028, pavers: 0.045, clinker: 0.06, gravel: 0.1, soft: 0.13 } satisfies Record<Tread, number>;
/** m from the eye: further off the street under a car's axles isn't looked up, nor its joints heard. */
const HEARD = 30;

/** A model's scene, fetched and parsed once however many cars use it, again later when that fails (world/keptFile.ts); each car gets its own copy (sharing the geometry). */
const models = new Map<string, KeptFile<THREE.Group>>();
function modelCopy(url: string): Promise<THREE.Group> {
  if (url === 'proc:truck') return truckModel(); // in the camp's models (world/truck.ts), a fresh copy each time
  if (url.startsWith('proc:street-')) return streetModel(url); // the traffic's own models (world/streetCar.ts)
  let scene = models.get(url);
  if (!scene) models.set(url, (scene = keptFile(() => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).then((gltf) => gltf.scene))));
  return scene.when().then((s) => s.clone()); // the original keeps the model's material names (prepare reads them)
}

// The paint is each car's own (see prepare); the light bars glow; the windshield and front side windows
// are tinted glass you can just see the cabin through, the roof and the glass behind the front doors dark.
// The models carry the shade the car casts on itself as a colour per corner (tools/car_parts.py: bake_ao),
// which the opaque materials multiply in (vertexColors).
const shaded = { vertexColors: true } as const;
/** The clear covers of the lamps: what lies behind shows, the sky mirrors in them, more so the flatter you look along them. */
function lens(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#121316', roughness: 0.03, transparent: true, opacity: 0.2, depthWrite: false, envMapIntensity: 1.5 });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `diffuseColor.a = mix( diffuseColor.a, 1.0, 0.04 + 0.9 * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 4.0 ) );
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'car-lens';
  mirrorStreet(m);
  return m;
}
const MATERIALS: Record<string, THREE.Material> = {
  Glass: new THREE.MeshStandardMaterial({ color: '#07080a', roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.86, depthWrite: false, envMapIntensity: 1.6 }),
  GlassDark: new THREE.MeshStandardMaterial({ color: '#050607', roughness: 0.03, metalness: 0.3, transparent: true, opacity: 0.96, depthWrite: false, envMapIntensity: 1.6 }),
  Trim: new THREE.MeshStandardMaterial({ color: '#101112', roughness: 0.6, ...shaded }),
  Tyre: new THREE.MeshStandardMaterial({ color: '#121212', roughness: 0.9, ...shaded }),
  // The aero covers: graphite, the spokes' faces and the rim's edge lighter than the dish, both clearly lighter than the tyre.
  Rim: new THREE.MeshStandardMaterial({ color: '#6a6e76', roughness: 0.3, metalness: 0.75, ...shaded }),
  RimDark: new THREE.MeshStandardMaterial({ color: '#303237', roughness: 0.38, metalness: 0.5, ...shaded }),
  LightBar: new THREE.MeshStandardMaterial({ color: '#e4ecf5', roughness: 0.1, emissive: '#dfe9ff', emissiveIntensity: 2 }),
  LampGlass: new THREE.MeshStandardMaterial({ color: '#08090b', roughness: 0.05, metalness: 0.3 }),
  Lens: lens(),
  Gap: new THREE.MeshStandardMaterial({ color: '#000000', roughness: 0.9 }),
  Chrome: new THREE.MeshStandardMaterial({ color: '#e6e7ea', roughness: 0.05, metalness: 1 }),
  Disc: new THREE.MeshStandardMaterial({ color: '#7a7c80', roughness: 0.45, metalness: 0.85, ...shaded }),
  Caliper: new THREE.MeshStandardMaterial({ color: '#3a3b3e', roughness: 0.45, metalness: 0.3, ...shaded }),
  Interior: new THREE.MeshStandardMaterial({ color: '#1a1a1c', roughness: 0.8, ...shaded }),
  Screen: new THREE.MeshStandardMaterial({ color: '#0a0c10', roughness: 0.1, metalness: 0.2 }),
  Reflector: new THREE.MeshStandardMaterial({ color: '#8a0f12', roughness: 0.3 }),
  Plate: new THREE.MeshStandardMaterial({ color: '#e8e8e2', roughness: 0.5, ...shaded }),
  // Matt army paint whose colour (olive, the dirt, the shade) is all on the corners: the spawn truck (world/truck.ts).
  Drab: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.05, ...shaded }),
};
const taillight = () => new THREE.MeshStandardMaterial({ color: '#5a0a0d', roughness: 0.2, emissive: '#ff2020', emissiveIntensity: 0.5 });
/**
 * The panel gaps as lines ("GapLines" in a model): one pixel wide at any distance, where a groove in the body
 * narrower than a pixel breaks up into dots. Each car fades its own out further off (Car.update).
 */
const gapLine = (): THREE.LineBasicMaterial =>
  towardsEye(new THREE.LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0, depthWrite: false }));
/** The light bar as a line ("BarLine" in a model): it stays whole where the bar is thinner than a pixel. Car.update gives it the bar's colour. */
const barLine = (): THREE.LineBasicMaterial => towardsEye(new THREE.LineBasicMaterial({ color: '#e4ecf5' }));
function towardsEye(m: THREE.LineBasicMaterial): THREE.LineBasicMaterial {
  // Drawn a little towards the eye (2 cm, more further off, as the depth buffer grows coarser), so the body's
  // surface just round its groove can't hide it in places. Where it lies on the screen stays the same.
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      float gapD = length( mvPosition.xyz );
      mvPosition.xyz *= 1.0 - min( 0.5, ( 0.02 + 0.0004 * gapD * gapD ) / max( gapD, 0.1 ) );
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  m.customProgramCacheKey = () => 'car-gap-line';
  return m;
}
/** The parts that cast the car's shadow: the body, its glass and trim, the seats, the tyres. */
const SHADOW_PARTS = new Set(['Paint', 'Glass', 'GlassDark', 'Trim', 'Interior', 'Tyre', 'Drab', 'Street']);
/** m from the eye: further off a car shows its simple copy ("Far" in the model), nearer again its full model. */
const FAR_OUT = 60;
const FAR_IN = 50;

/**
 * The paint for the graphics preset: clear-coated on Medium and up (the sides mirror the street and the sky in
 * a second, sharp layer), on Low and on phones a plain one, a little glossier, that costs less per pixel.
 */
const cars = new Set<Car>();
let fineDetail = true;

/**
 * The line of roofs, hedges and trees a car's body mirrors: how much of it stands in the way looking along `dir` from
 * `at`, m from the car's middle plus a share of where it drives (0 open sky, 1 covered). Made up, not the real street:
 * 28 plots round the car, each a gable, a tree or a hedge, taken to stand some 18 m off, so they shift with the place
 * on the body. Where they would be finer than a few pixels they melt into one even edge. It is what makes paint read as lacquer: the
 * sky's light broken by a dark, ragged edge (the light cards and baked street cubes racing games use do the same).
 */
const SKYLINE = /* glsl */ `
varying vec2 vOnCar;
float skylineHash( float n ) { return fract( sin( mod( n, 28.0 ) * 127.1 + 11.7 ) * 4375.85 ); }
float skyline( vec3 dir, vec2 at, float soft ) {
	vec2 d = normalize( dir.xz + vec2( 1e-5, 0.0 ) );
	float turn = atan( d.y, d.x ) / 6.2831853 * 28.0 + dot( at, vec2( - d.y, d.x ) ) * 28.0 / ( 6.2831853 * 18.0 );
	float plot = floor( turn );
	float x = abs( fract( turn ) - 0.5 ) * 2.0;
	float kind = skylineHash( plot );
	float size = skylineHash( plot + 9.0 );
	float gable = ( 0.17 + 0.07 * size + 0.14 * ( 1.0 - x ) ) * ( 1.0 - smoothstep( 0.80, 0.90, x ) );
	float tree = ( 0.20 + 0.22 * size ) * sqrt( max( 0.0, 1.0 - x * x ) ) + 0.012 * sin( turn * 61.0 );
	float top = max( 0.07 + 0.02 * sin( turn * 9.0 ), kind < 0.5 ? gable : kind < 0.8 ? tree : 0.0 );
	float fine = length( fwidth( d ) ) * 28.0 / 6.2831853;
	top = mix( top, 0.19, smoothstep( 0.1, 0.5, fine ) );
	soft += 0.06 * smoothstep( 0.1, 0.5, fine );
	float up = dir.y / max( length( dir.xz ), 1e-3 );
	return 1.0 - smoothstep( top - soft, top + soft, up );
}
`;

/**
 * The paint mirrors the ground below the horizon darker than the sky above it, with the horizon's haze a bright
 * band between: the sky's light map (world/environment.ts) is bright all round, so without this a car's side
 * mirrored one even grey and looked matt. The band is as soft as the layer is rough. A few sums per pixel.
 */
export function horizonReflection(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOnCar;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      mat4 carPlace = modelMatrix;
      #ifdef USE_INSTANCING
        carPlace = modelMatrix * instanceMatrix;
      #endif
      // Back and forth over 36 m, so the line slides as it drives and never jumps.
      vOnCar = ( mat3( carPlace ) * transformed ).xz + abs( mod( carPlace[ 3 ].xz, 72.0 ) - 36.0 ) - 18.0;`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <envmap_physical_pars_fragment>',
      SKYLINE + mustReplace(
        THREE.ShaderChunk.envmap_physical_pars_fragment,
        /vec4 envMapColor = textureCubeUV\( envMap, envMapRotation \* reflectVec, roughness \);\s*return envMapColor\.rgb \* envMapIntensity;/,
        `vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			// Above the horizon the sky, lifted a little so the band at the horizon is the bright haze over it;
			// below it the ground, dark.
			vec3 skyVec = normalize( vec3( reflectVec.x, max( reflectVec.y, 0.15 ), reflectVec.z ) );
			vec3 sky = textureCubeUV( envMap, envMapRotation * skyVec, roughness ).rgb;
			float soft = 0.02 + 0.6 * roughness * roughness;
			float above = smoothstep( - soft, soft, reflectVec.y );
			vec3 seen = mix( envMapColor.rgb * 0.3, mix( sky, envMapColor.rgb, smoothstep( 0.15, 0.4, reflectVec.y ) ), above );
			seen *= 1.0 + 1.4 * exp( - pow( reflectVec.y / ( 0.04 + soft ), 2.0 ) ) * above;
			// What stands round the car, dark against that sky, sliding over the body as either moves.
			float stands = skyline( reflectVec, vOnCar, 0.012 + 0.5 * roughness );
			seen = mix( seen, sky * vec3( 0.30, 0.27, 0.23 ), stands * above * 0.85 );
			return seen * envMapIntensity;`,
        'what the paint of a car mirrors',
      ),
    );
  };
  m.customProgramCacheKey = () => 'car-paint-horizon';
}
for (const name of ['Glass', 'GlassDark']) mirrorStreet(MATERIALS[name] as THREE.MeshStandardMaterial);

/** Whether one of these cars stands or drives within `r` m of `at` (its paint mirrors the street: world/carPaint.ts). */
export function carWithin(at: THREE.Vector3, r: number): boolean {
  for (const c of cars) if (c.ready && Math.abs(c.x - at.x) < r && Math.abs(c.z - at.z) < r && Math.abs(c.y - at.y) < r) return true;
  return false;
}

/** The graphics preset changed (main.ts: applyQuality): `fine` on Medium and up, not on phones. */
export function setCarDetail(fine: boolean): void {
  fineDetail = fine;
  for (const c of cars) c.dress();
}

/**
 * A model's shape in one geometry (positions and normals), for a see-through copy of a
 * Tesla: a box of the car's size until the model is in, then `ready` runs once.
 */
const shapes = new Map<string, THREE.BufferGeometry>();
export function carShape(spec: { model: string; width: number; length: number; height: number }, ready: () => void): THREE.BufferGeometry {
  const have = shapes.get(spec.model);
  if (have) return have;
  if (!shapes.has(`${spec.model} box`)) {
    shapes.set(`${spec.model} box`, new THREE.BoxGeometry(spec.width, spec.height, spec.length).translate(0, spec.height / 2, 0));
    void modelCopy(spec.model).then((scene) => {
      scene.getObjectByName('Far')?.removeFromParent(); // the simple copy for far off is the same shape again
      scene.updateMatrixWorld(true);
      const parts: THREE.BufferGeometry[] = [];
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        let g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        if (g.index) g = g.toNonIndexed();
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        parts.push(g);
      });
      const merged = mergeGeometries(parts);
      parts.forEach((g) => g.dispose());
      if (!merged) return;
      shapes.set(spec.model, merged);
      ready();
    }, () => {});
  }
  return shapes.get(`${spec.model} box`)!;
}

// A disc over the spokes that fades in at speed: the wheels look like they spin fast instead of strobing.
const blurMaterial = () => new THREE.MeshStandardMaterial({ color: '#1d1e21', roughness: 0.45, metalness: 0.5, transparent: true, opacity: 0, depthWrite: false });

/** A blur disc on the outer face of a wheel's rim, sized from the rim itself. */
function blurDisc(wheel: THREE.Object3D, blurMat: THREE.Material): THREE.Mesh | null {
  wheel.updateMatrixWorld(true);
  const toWheel = wheel.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  wheel.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !/^Rim/.test(o.userData.part)) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox!.clone().applyMatrix4(toWheel.clone().multiply(o.matrixWorld)));
  });
  if (box.isEmpty()) return null;
  const r = Math.max(box.max.y, -box.min.y, box.max.z, -box.min.z) * 0.97;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32).rotateY(Math.PI / 2), blurMat);
  disc.position.x = box.max.x + 0.004;
  disc.userData.ignoreRay = true;
  return disc;
}

/** The model with the game's materials (and this car's paint, brake lights and wheel blur); its wheels, the front ones apart, and which way each one faces. */
function prepare(scene: THREE.Group, own: Record<string, THREE.Material>, blurMat: THREE.Material): { front: THREE.Object3D[]; wheels: { pivot: THREE.Object3D; flip: number }[] } {
  const front: THREE.Object3D[] = [];
  const wheels: { pivot: THREE.Object3D; flip: number }[] = [];
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      const name = (o.material as THREE.Material).name;
      if (!/^Street/.test(name)) o.material = own[name] ?? MATERIALS[name] ?? MATERIALS.Trim; // the everyday cars' shared ones stay
      o.userData.part = name;
      // Only the parts that make the shadow's outline cast one: the small ones flush with the body and
      // the wheels' insides (behind the tyre) would be 24 more draw calls a car in the shadow pass.
      o.castShadow = SHADOW_PARTS.has(name);
      o.userData.material = name === 'Glass' || name === 'GlassDark' || name === 'LampGlass' || name === 'Lens' || name === 'StreetGlass' ? 'black_glass' : 'steel'; // bullets spark off it
      if (name === 'Glass' || name === 'GlassDark' || name === 'StreetGlass') o.renderOrder = 1; // after the cabin behind it
      o.userData.vehicle = true; // bullet holes stay on it when it drives off (see Decals)
    } else if (o instanceof THREE.LineSegments) {
      o.material = (o.name === 'BarLine' ? own.BarLine : own.GapLines) ?? o.material; // the light bar's line, the panel gaps' lines
      o.raycast = () => {}; // no bullet or click stops on a line
    }
    // GLTF also names the tyre/rim material meshes Wheel_1..3. Animate only the axle parents:
    // rotating their children too cancels the mirrored left wheels' roll and doubles it on the right.
    if (/^Wheel_[FR][LR]$/.test(o.name)) {
      // The left wheels are turned round (their cover faces out), so they roll the other way about their own axle.
      o.rotation.reorder('YXZ'); // steer, then roll
      o.userData.baseYaw = o.rotation.y;
      wheels.push({ pivot: o, flip: Math.abs(o.rotation.y) > 1 ? -1 : 1 });
      if (/^Wheel_F/.test(o.name)) front.push(o);
    }
  });
  for (const w of wheels) {
    const disc = blurDisc(w.pivot, blurMat);
    if (disc) w.pivot.add(disc);
  }
  return { front, wheels };
}

/** A soft dark patch under the car, so it sits on the ground wherever it goes. */
function contactShadow(spec: CarSpec): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.filter = 'blur(10px)';
  g.fillStyle = 'rgba(0,0,0,0.8)';
  g.fillRect(14, 14, 36, 100);
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: '#000000' });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(spec.width + 0.9, spec.length + 0.9), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.01;
  m.userData.ignoreRay = true;
  return m;
}

const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Car {
  /** What the tyres throw up: smoke, dust, spray (main.ts sets it; world/wheelFx.ts). */
  static tyres: WheelFx | null = null;
  /** Where its four wheels touch the ground, each frame it rolls: their tracks in the snow, the grass under them (main.ts sets it; world/snowPrints.ts, treaders.ts). */
  static tracks: ((car: object, wheels: readonly WheelTouch[], turning: boolean, up: boolean, dt: number) => void) | null = null;
  /** Who stands about on foot (main.ts sets it): a door waits for whoever is in its way. */
  static onFoot: () => readonly { x: number; z: number }[] = () => [];
  /** A car hit something (yours as you drive it, the others' from how they stop): main.ts shows it (world/crash.ts). */
  static onCrash: (hit: CrashHit) => void = () => {};
  /** The leaves, water and steam a car throws (world/crash.ts carFx): main.ts sets it. */
  static fx: CarFx | null = null;
  /** Cars push each other (world/carCrashes.ts): main.ts sets it. */
  static rams: Rams | null = null;
  /** Its dents, scratches and mud, and how hedges and water hold it (world/carDamage.ts); none on the spawn truck. */
  readonly wear: CarWear | null = null;
  /** Its own glass's and trim's materials, which show its cracks, scrapes and mud (with wear) */
  private glass: THREE.MeshStandardMaterial[] = [];
  readonly group = new THREE.Group();
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Front wheel angle (rad) */
  steer = 0;
  /** How it drives and is looked at: as a car, or as a quad. */
  private get tune(): Tune {
    return this.spec.quad ? QUAD : CAR;
  }
  /** A quad's wishbones, springs and bars, and how its rider keeps their balance (world/quad.ts) */
  rig: QuadRig | null = null;
  /** How far the wheel is turned: 1 full left, -1 full right (world/carPeople.ts: the driver's hands go round with it). */
  get wheelTurn(): number {
    return this.steer / this.tune.steer;
  }
  /** You look out of it from its seat (world/carCockpit.ts): the street is heard through its shell. */
  inside = false;
  /** m/s2 along itself and to its right, as its body feels it (world/carCockpit.ts: the head's lean). */
  get pull(): [number, number] {
    return [this.along, this.speed * this.yawRate];
  }
  /** A pedal is down. */
  get pulling(): boolean {
    return this.pushing > 0.02;
  }
  /** m/s along its heading (negative backwards) */
  speed = 0;
  /** m/s up, at the wheel (world/carBody.ts rideHeight) */
  vy = 0;
  /** At the wheel, off the ground: its tyres hold nothing until it lands (world/carBody.ts rideHeight) */
  air = false;
  /** Someone else at the wheel (multiplayer), or null */
  driver: string | null = null;
  /** Who rides along in the passenger seat (multiplayer), or null */
  passenger: string | null = null;
  /** In the game: a village car once the village has loaded (main.ts), the others from the start */
  ready: boolean;
  /** At the wheel this frame it ran into the edge of the game (main.ts says so) */
  atEdge = false;
  /** Where it was put: its parking spot, or for a spawned Tesla where it was spawned */
  park: { x: number; y: number; z: number; yaw: number };
  private vx = 0;
  private vz = 0;
  /** rad/s it turns to the right (world/carGrip.ts: the tyres turn it, it isn't set by the steering alone) */
  private turn = 0;
  /** The pedals as the car takes them, eased in (a key is all or nothing) */
  private pedal = 0;
  private brakePedal = 0;
  /** m/s2 the tyres push it along itself and to its right, smoothed: the weight on the axles, and the body's lean */
  private ax = 0;
  private ay = 0;
  /** The grip under each wheel (world/carGrip.ts: surfaceGrip), from ground() */
  private grip = [1, 1, 1, 1];
  /** m/s the front and rear tyres slide past their grip (the marks and the squeal) */
  private slideF = 0;
  /** Where its four wheels touch, how they slide, and on what (world/wheelFx.ts); the time to the next bump in the road */
  private touch: WheelTouch[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, slip: 0, mat: undefined }));
  private nextBump = 0;
  /** What its tyres roll on, how hard an axle went over a joint in the slabs this frame (0..1), and whether it is near enough to ask */
  tread: Tread = 'asphalt';
  beat = 0;
  private joints = new Joints();
  private close = false;
  private slideR = 0;
  /** It hit something this frame (the body jolts from its speed change, not the tyres') */
  private crashed = false;
  private braking = false;
  /** The brake drives it backwards (it stood still on it long enough, or it was pressed anew at rest): see drive() */
  private reverse = false;
  private stood = 0; // s at a standstill with the brake held
  private brakeWas = false; // the brake held last frame
  private pushing = 0;
  private body = new THREE.Group();
  /** The wheels, out of the body: they stay on the ground while the body leans over them. */
  private chassis = new THREE.Group();
  private front: THREE.Object3D[] = [];
  private wheels: { pivot: THREE.Object3D; flip: number }[] = [];
  private lastSpeed = 0;
  // How it moves, from its own motion (world/carBody.ts): the body on its springs, and what makes it lean.
  private motion = new CarBody();
  private along = 0; // m/s2 along the car, smoothed
  private side = 0; // m/s sideways (> 0 to the right), smoothed
  private yawRate = 0; // rad/s, smoothed
  private lastX = 0;
  private lastZ = 0;
  private lastYaw = 0;
  private fresh = true; // just put somewhere: no motion to read from the last frame
  // The ground under the wheels: each wheel's spot (on the car: x right, z back; front left, front right,
  // rear left, rear right), the axles' spacing, each wheel's ground height last frame, and the plane they
  // make, smoothed (the twist is what the wheels' own springs take).
  private axle = { at: [[-0.82, -1.45], [0.82, -1.45], [-0.82, 1.42], [0.82, 1.42]], base: 2.87, track: 1.64, hub: [0, 0, 0, 0] };
  private under = [0, 0, 0, 0];
  private rise = [0, 0, 0, 0];
  private rough = [false, false, false, false];
  private ride = { pitch: 0, roll: 0, lift: 0, twist: 0 };
  private plane = { pitch: 0, roll: 0, lift: 0, twist: 0 };
  private still = 0; // frames it hasn't moved
  // Drawn in the air: the car you drive while it is (air), someone else's while its track is well over the ground;
  // how far its wheels hang (m); and for someone else's, its height last frame and its speed up from that (m/s).
  private flying = false;
  private hang = 0;
  private lastY = 0;
  private riseShown = 0;
  /** rad/s: the turn an off-centre knock gives it, dying away */
  private spinKick = 0;
  /** The hardest hit this frame at the wheel, for onCrash */
  private hit: CrashHit | null = null;
  private knock = 0; // s until the next thump over a kerb
  /** Where each tyre's skid mark got to, or null while it grips. */
  private trail: ({ x: number; y: number; z: number } | null)[] = [null, null, null, null];
  private noise: CarSound;
  /** The driver's door of the everyday cars (world/streetCar.ts): how far open it is, and where it goes (0 shut, 1 open) */
  private door: THREE.Object3D | null = null;
  private doorAt = 0;
  private doorTo = 0;
  private doorShut = 0; // s until it goes shut again by itself
  /** Moved by a scene (world/carJack.ts) instead of its driver or the server: where it is now */
  stage: { x: number; y: number; z: number; yaw: number; speed: number } | null = null;
  /** Sliding on by itself after a knock (world/carCrashes.ts): where it is now, ahead of the server's word */
  loose: { x: number; y: number; z: number; yaw: number; speed: number } | null = null;
  /** The car you drive as a body other cars push against, this frame (world/carCrashes.ts) */
  private ram: Body | null = null;
  private spin = 0;
  // Someone else drives it (or it stands where it was left): its states from the server, drawn a little behind.
  private track = new Track<null>([false, false, false, true, false], 10); // x, y, z, yaw, steer
  private pose = [0, 0, 0, 0, 0];
  // The camera behind the car.
  private camHeading = 0;
  private camYaw = 0;
  private camPitch = 0.22;
  private lookIdle = 0;
  private camBack = 0;
  private camUp = 0; // how much steeper it looks down for want of room behind the car
  private camSide = 0;
  private launch: Free = { y: 0, v: 0 }; // a quad's flight as it would go from here (world/quad.ts leap)
  private trunkShy = 1; // how near a trunk has the camera (a share of its distance), eased out again
  /** The view a little wider at speed (main.ts multiplies the player's field of view by it). */
  fovScale = 1;
  private halfL: number;
  private halfW: number;
  private key: string; // its moving block in the collision world
  private taillight = taillight();
  private gapLine = gapLine();
  private barLine = barLine();
  /** Its headlights and tail lights at night (world/carLights.ts) */
  private lamps: CarLamps;
  private blurMat = blurMaterial();
  private paint: THREE.MeshPhysicalMaterial;
  /** The paint on Low and on phones (setCarDetail) */
  private plainPaint: THREE.MeshStandardMaterial;
  /** How much of the snow that fell on it is still there (world/snowCover.ts: snowOnCar) */
  private snowLoad = { value: 1 };
  /** And on its windows: whoever gets in wipes them first */
  private snowGlass = { value: 1 };
  /** What lies on it (world/snowBlanket.ts), made when it is first seen in the snow; and it stands under a roof, looked at once a second */
  private blanket: THREE.Mesh | null | undefined;
  private roofed = false;
  private lookUp = 0;
  private gone = false;
  /** The full model (without its wheels, on the chassis) and the simple copy for far off, once loaded; which one shows. */
  private near: THREE.Object3D | null = null;
  private far: THREE.Object3D | null = null;
  private farOn = false;

  /** `kind`: a spawned Tesla (shared/car.json: placed), null for the game's own four. */
  constructor(private world: World, private trees: Obstacle[], readonly id: string, readonly spec: CarSpec, readonly kind: string | null = null) {
    ({ x: this.x, y: this.y, z: this.z, yaw: this.yaw } = spec.park);
    this.park = { ...spec.park };
    this.halfL = spec.length / 2;
    this.halfW = spec.width / 2;
    this.key = `car-${id}`;
    this.ready = !spec.village;
    this.group.userData.car = id; // /remove finds a spawned one by it
    this.group.add(this.body, this.chassis, contactShadow(spec));
    this.group.rotation.order = 'YXZ'; // its heading, then the ground's slope under it
    this.body.position.y = ROLL_H;
    const street = spec.model.startsWith('proc:street-');
    this.noise = new CarSound(spec.quad ? 'quad' : street);
    this.lamps = new CarLamps(street ? streetLamp() : (MATERIALS.LightBar as THREE.MeshStandardMaterial).clone(), spec.length, spec.width, ROLL_H, street ? 0 : 2);
    // Less metal than car.json's figure under the clear coat: the base keeps its colour, the coat does the mirroring.
    const paint = (this.paint = new THREE.MeshPhysicalMaterial({ color: spec.paint, metalness: spec.metal * 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2, vertexColors: true }));
    this.plainPaint = new THREE.MeshStandardMaterial({ color: spec.paint, metalness: spec.metal * 0.6, roughness: 0.18, envMapIntensity: 1.6, vertexColors: true });
    if (street) { // as the traffic's paint (world/traffic.ts), so it looks the same once it is yours
      Object.assign(paint, { roughness: 0.32, clearcoatRoughness: 0.05, envMapIntensity: 1.4 });
      Object.assign(this.plainPaint, { roughness: 0.25, envMapIntensity: 1.3 });
    }
    if (spec.quad) Object.assign(paint, { roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 1.2 }); // coloured plastic, no lacquer: no mirror of a low sun
    horizonReflection(paint);
    mirrorStreet(paint, Math.min(1, spec.metal * 2.2));
    horizonReflection(this.plainPaint);
    const own: Record<string, THREE.Material> = { Paint: paint, TailLight: this.taillight, LightBar: this.lamps.bar, GapLines: this.gapLine, BarLine: this.barLine };
    if (street || !spec.model.startsWith('proc:')) {
      const wear = (this.wear = new CarWear(this.halfL, this.halfW));
      const d = wear.damage;
      d.paint(paint);
      d.paint(this.plainPaint);
      snowOnCar(paint, this.snowLoad);
      snowOnCar(this.plainPaint, this.snowLoad);
      d.lamp(this.lamps.bar, false);
      d.lamp(this.taillight, true);
      this.lamps.lit = d.lamps;
      this.glass = (street ? [] : spec.quad ? ['Drab'] : ['Glass', 'GlassDark', 'Trim']).map((name) => {
        const shared = MATERIALS[name] as THREE.MeshStandardMaterial;
        const m = shared.clone();
        m.onBeforeCompile = shared.onBeforeCompile; // a clone loses its look's shader
        m.customProgramCacheKey = shared.customProgramCacheKey;
        const solid = name === 'Trim' || name === 'Drab';
        if (name === 'Drab') Object.assign(m, { roughness: 1, metalness: 0 }); // a quad's seat: matt vinyl, no flash in a low sun
        if (solid) d.paint(m); // the black cladding over the arches and along the sills: scraped and muddy too
        else d.glass(m);
        snowOnCar(m, this.snowLoad, solid ? this.snowLoad : this.snowGlass);
        own[name] = m;
        return m;
      });
    }
    cars.add(this);
    if (spec.quad && !fineDetail) this.waits = () => this.fetchModel(own);
    else this.fetchModel(own);
    this.update(0, true);
  }

  /** Its model still to be fetched: a quad's on a phone and on Low, once you come near (they stand in the wood, where few go). */
  private waits: (() => void) | null = null;
  /** Play has begun (main.ts): the start screen's own view of the village fetches none. */
  static inPlay = false;

  /** Fetches its model and puts it together, in its own paint and lamps (`own`). */
  private fetchModel(own: Record<string, THREE.Material>): void {
    const { spec } = this;
    const street = spec.model.startsWith('proc:street-');
    void modelCopy(spec.model).then((scene) => {
      if (this.gone) return;
      // The simple copy goes straight on the body, hidden until the car is far off; its lamps aren't the lamps' spots.
      const far = scene.getObjectByName('Far') ?? null;
      if (far) {
        far.removeFromParent();
        prepare(far as THREE.Group, own, this.blurMat);
        far.position.y = -ROLL_H;
        far.visible = false;
        this.body.add(far);
        this.far = far;
      }
      this.near = scene;
      const { front, wheels } = prepare(scene, own, this.blurMat);
      // The wheels move to the chassis, where they were on the model; their spots give the axles.
      scene.updateMatrixWorld(true);
      this.lamps.find(scene, -ROLL_H); // the scene sits ROLL_H under the body's origin (below)
      if (spec.quad) this.lamps.onRough((x, z, y) => this.world.groundAt(x, z, y, 0.6).y, this.halfL);
      for (const w of wheels) {
        this.chassis.add(w.pivot);
        w.pivot.matrixWorld.decompose(w.pivot.position, w.pivot.quaternion, w.pivot.scale);
        w.pivot.userData.baseYaw = w.pivot.rotation.y;
      }
      const corners = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
      const spot = (name: string) => wheels.find((w) => w.pivot.name === name)?.pivot.position;
      const at = corners.map(spot);
      for (const w of wheels) if (at.every((p) => p)) w.pivot.userData.corner = corners.indexOf(w.pivot.name);
      if (at.every((p) => p)) {
        const [fl, fr, rl] = at as THREE.Vector3[];
        this.axle = { at: at.map((p) => [p!.x, p!.z]), base: Math.abs(rl.z - fl.z), track: Math.abs(fr.x - fl.x), hub: at.map((p) => p!.y) };
        this.wear?.damage.axles(fl.z, rl.z);
      }
      if (street) this.ownGlass(scene);
      if (spec.quad) this.rig = new QuadRig(scene);
      this.wear?.damage.attach(scene); // the parts that dent: the body without its wheels and its far copy
      scene.position.y = -ROLL_H;
      this.body.add(scene);
      this.door = scene.getObjectByName('Door_L') ?? null;
      this.front = front;
      this.wheels = wheels;
      this.dress();
    }, () => {});
  }

  /** An everyday car's windows in a glass of its own, which can crack (the traffic's is shared: world/traffic.ts). */
  private ownGlass(scene: THREE.Object3D): void {
    let own: THREE.MeshStandardMaterial | null = null;
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.part !== 'StreetGlass') return;
      if (!own) {
        const shared = o.material as THREE.MeshStandardMaterial;
        own = shared.clone();
        own.onBeforeCompile = shared.onBeforeCompile; // a clone loses its look's shader
        own.customProgramCacheKey = shared.customProgramCacheKey;
        this.wear?.damage.glass(own);
        this.glass.push(own);
      }
      o.material = own;
    });
  }

  /** Its model is in: before that the traffic still draws it (world/traffic.ts setOut). */
  get shown(): boolean {
    return !!this.near;
  }

  /** The driver's door open or shut; with `s`, open and shut again after so many seconds. */
  openDoor(open: boolean, s = 0): void {
    if (this.spec.quad) return;
    if (open && !this.doorTo) this.noise.latch(this.x, this.y, this.z);
    this.doorTo = open ? 1 : 0;
    this.doorShut = open ? s : 0;
  }

  /** Whether someone stands where its driver's door swings, as who just got out by it does. */
  private doorway(): boolean {
    const [fx, fz] = this.forward;
    return Car.onFoot().some((p) => {
      const dx = p.x - this.x, dz = p.z - this.z;
      return inSwing(this.hingeAhead - (dx * fx + dz * fz), dx * fz - dz * fx - this.halfW);
    });
  }

  /** `d` m out from its driver's door: where someone must have stood whose figure isn't drawn. */
  doorSide(d: number): { x: number; z: number } {
    const [fx, fz] = this.forward;
    const r = -(this.halfW + 0.5 + d);
    return { x: this.x - fz * r, z: this.z + fx * r };
  }

  /** m from its middle forward to the driver's door's hinges. */
  get hingeAhead(): number {
    return this.door ? -this.door.position.z : this.spec.height > 2 ? 1.3 : 0.8;
  }

  /** The model's own frame as it stands now, drawn or not (world/carJack.ts). */
  frame(out: THREE.Matrix4): THREE.Matrix4 {
    this.body.updateWorldMatrix(true, false);
    return out.makeTranslation(0, -ROLL_H, 0).premultiply(this.body.matrixWorld);
  }

  private get forward(): [number, number] {
    return [-Math.sin(this.yaw), -Math.cos(this.yaw)];
  }

  /** The car's outline on the plan. */
  footprint(x = this.x, z = this.z, yaw = this.yaw): [number, number][] {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + fx * this.halfL * a - fz * this.halfW * b, z + fz * this.halfL * a + fx * this.halfW * b]);
  }

  /** How far a point on the plan is from the car's sides (0 inside it); out of reach while it isn't in the game yet. */
  distanceTo(x: number, z: number): number {
    if (!this.ready) return Infinity;
    const [fx, fz] = this.forward;
    const dx = x - this.x;
    const dz = z - this.z;
    return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - this.halfL), Math.max(0, Math.abs(-dx * fz + dz * fx) - this.halfW));
  }

  /** The model's own frame as drawn this frame (on its springs), or null while its full model isn't shown: where its people sit (world/carPeople.ts). */
  cabin(out: THREE.Matrix4): THREE.Matrix4 | null {
    if (!this.near || this.farOn || !this.group.visible) return null;
    this.body.updateWorldMatrix(true, false);
    return out.makeTranslation(0, -ROLL_H, 0).premultiply(this.body.matrixWorld);
  }

  /** A quad's frame as it is drawn this frame, for who rides it (world/quadPeople.ts): also far off, where a car's people are behind its dark glass. */
  saddle(out: THREE.Matrix4): THREE.Matrix4 | null {
    if (!this.near || !this.group.visible) return null;
    this.body.updateWorldMatrix(true, false);
    return out.makeTranslation(0, -ROLL_H, 0).premultiply(this.body.matrixWorld);
  }

  /** Where you stand after getting out: by your door (the driver's on the left, the passenger's on the right), else the other side, behind or in front. */
  exitSpot(passenger = false): { x: number; z: number } {
    const [fx, fz] = this.forward;
    const sides = passenger ? [this.halfW + 0.45, -(this.halfW + 0.45)] : [-(this.halfW + 0.45), this.halfW + 0.45];
    const spots = [[sides[0], 0.3], [sides[1], 0.3], [0, -(this.halfL + 0.5)], [0, this.halfL + 0.5]].map(([side, ahead]) => ({
      x: this.x + fx * ahead - fz * side,
      z: this.z + fz * ahead + fx * side,
    }));
    return spots.find((p) => this.world.boxFree(p.x, p.z, 0, 0.3, 0.3, this.y + 0.5, this.y + 1.8, this.key)) ?? spots[0];
  }

  /** You got in: the camera starts behind the car. */
  enter(): void {
    this.camHeading = this.yaw;
    this.camYaw = 0;
    this.camPitch = 0.22;
    this.track.clear();
  }

  /** You got out: it rolls to a stop where it is. */
  leave(): void {
    this.vx = this.vz = this.speed = this.spinKick = this.turn = this.pedal = this.brakePedal = this.slideF = this.slideR = 0; // a crash's turn ends with the drive
    this.braking = this.reverse = this.brakeWas = false;
    this.stood = 0;
    this.pushing = 0;
    // Left in the air (nobody drives it on): it stands on the ground under it.
    if (this.air) this.y = this.world.groundAt(this.x, this.z, this.y, CLEAR).y;
    this.vy = 0;
    this.air = false;
    this.track.clear(); // the server's next states start from here
  }

  /** Through a portal: standing still at (x, y, z) facing `yaw`, the camera behind it. */
  place(x: number, y: number, z: number, yaw: number): void {
    Object.assign(this, { x, y, z, yaw, steer: 0, speed: 0, vx: 0, vz: 0, vy: 0, air: false, turn: 0, pedal: 0, brakePedal: 0, lastSpeed: 0, spinKick: 0, braking: false, reverse: false, stood: 0, brakeWas: false, camHeading: yaw, camYaw: 0, fresh: true });
    this.motion.reset();
    this.track.clear();
    this.wear?.damage.repair(); // through a portal it comes out mended (the mud stays)
  }

  /**
   * Who sits in it, from the server (someone got in or out). With `snap` (joining), or when it is far
   * from where it is drawn (through a portal), it is there at once; otherwise the ticks move it.
   */
  setPose(s: CarState, snap = false): void {
    if (this.driver !== s.driver && !this.stage && !snap) this.openDoor(true, 0.7); // someone in or out by it
    this.driver = s.driver;
    this.passenger = s.passenger ?? null;
    if (s.dm) {
      this.wear?.damage.unpack(s.dm, snap); // its dents and mud as its driver's page sent them
      this.wear?.heard(s.dm);
    }
    if (snap || Math.hypot(s.x - this.x, s.z - this.z) > 10) {
      Object.assign(this, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, steer: s.s, speed: 0, vy: 0, air: false, spinKick: 0, turn: 0, fresh: true });
      this.motion.reset();
      this.track.clear();
    }
  }

  /** Where it was at the server's time `t` (a tick: someone else drives it, or it stands). */
  /** Out of this page's sight (driven into a home's garage it may not see into): not drawn until a state comes */
  away = false;
  /** A wreck taken away in a team match (world/vehicleWear.ts): not drawn, nothing to walk or drive into, until it is back */
  taken = false;

  sample(t: number, s: CarSample): void {
    if (this.away) {
      this.away = false;
      this.track.clear(); // back at the door: from there, no slide from where it was last seen
    }
    this.driver = s.driver;
    this.passenger = s.passenger;
    this.track.push(t, [s.x, s.y, s.z, s.yaw, s.s], null, false, !s.driver);
  }

  /** Where the server has it now: x, y, z, yaw; null when it hasn't told yet (world/carCrashes.ts). */
  serverPose(): readonly number[] | null {
    return this.track.at(netClock.time, this.pose) ? this.pose : null;
  }

  /** Something struck it at (x, z) at `speed` m/s: dented there (parked, the server's look follows), and it rocks on its springs. */
  struck(x: number, z: number, speed: number): void {
    const [fx, fz] = this.forward;
    const dx = x - this.x;
    const dz = z - this.z;
    this.wear?.damage.hit(-dx * fz + dz * fx, -(dx * fx + dz * fz), speed);
    const k = Math.min(1, speed / 10);
    if (speed > 1) this.motion.kick(0, 0.5 * k * (Math.random() - 0.5), 0.2 * k);
  }

  /** A crash it is in, shown and heard. */
  clash(hit: CrashHit): void {
    Car.onCrash(hit);
    this.noise.thump(this.x, this.y, this.z, Math.min(10, hit.speed));
  }

  /** Another player's car ran into the one you drive (world/carCrashes.ts shoved): (dx, dz) m/s and dw rad/s more. */
  shove(dx: number, dz: number, dw: number, hit: CrashHit): void {
    this.vx += dx;
    this.vz += dz;
    this.spinKick = Math.max(-SPIN_MOST, Math.min(SPIN_MOST, this.spinKick + dw));
    const [fx, fz] = this.forward;
    this.speed = this.vx * fx + this.vz * fz;
    this.struck(hit.x, hit.z, hit.speed);
    if (hit.speed > 2.5) Car.onCrash(hit);
  }

  /** One frame at the wheel; `others` are the players around. Returns how hard it hit something (m/s), 0 if it didn't. */
  drive(dt: number, input: DriveInput, others: Obstacle[]): number {
    const reach = 8 + this.spec.maxSpeed * dt;
    const near = [...others, ...this.trees.filter((o) => Math.abs(o.x - this.x) < reach && Math.abs(o.z - this.z) < reach)];
    const steps = Math.max(1, Math.ceil(dt * 120));
    // The brake stops the car and only then drives it backwards: held on through the stop for REVERSE_HOLD, or
    // let go and pressed again while it stands. Rolling, it never flips into reverse; rolling backwards it stays in.
    const v = Math.hypot(this.vx, this.vz);
    const brk = input.brake > 0.05;
    if (v >= 0.5) {
      this.reverse = this.speed < -0.5;
      this.stood = 0;
    } else if (input.throttle > 0.05) {
      this.reverse = false;
      this.stood = 0;
    } else if (brk) {
      if (!this.brakeWas || (this.stood += dt) >= REVERSE_HOLD) this.reverse = true;
    } else this.stood = 0;
    this.brakeWas = brk;
    let impact = 0;
    this.atEdge = false;
    this.hit = null;
    this.ram = Car.rams?.begin(this, this.vx, this.vz, dt) ?? null; // the cars near it, which it pushes
    const wear = this.wear;
    wear?.water(this.wheelSpots(), this.groundUnder, dt); // a pond or a ditch holds it back and may drown its motor (step)
    for (let i = 0; i < steps; i++) impact = Math.max(impact, this.step(dt / steps, input, near));
    this.crashed = impact > 1;
    const hit = this.hit as CrashHit | null; // step() keeps the hardest
    if (hit && hit.speed > 2.5) {
      Car.onCrash(hit);
      this.camBack -= Math.min(0.8, hit.speed * 0.06); // the camera lurches on with the car's weight, and eases back
    }
    if (wear) this.wore(wear, hit, dt, v);
    // The brake lights: braking, and standing on the brake or the handbrake.
    this.braking = (brk && !this.reverse) || (input.throttle > 0.05 && this.speed < -0.3) || !!input.handbrake;
    this.pushing = this.pedal || this.brakePedal; // as the car takes the pedals (eased in)
    // Its height: on the ground under it, or flying where that drops away (world/carBody.ts rideHeight). The ground
    // under its four wheels, their mean: a seam between two pieces of paving or a bump under one wheel moves it a
    // quarter as much, as the springs take it, where one sample under its middle threw it.
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    let floor = 0;
    let mat: string | undefined;
    for (const [lx, lz] of this.axle.at) {
      const g = this.world.groundAt(this.x + lx * c + lz * s, this.z - lx * s + lz * c, this.y, CLEAR);
      floor += g.y / 4;
      mat ??= g.mat;
    }
    const was = this.air;
    if (this.launch.y > this.y + 1 || this.launch.y < this.y - 1) [this.launch.y, this.launch.v] = [this.y, 0]; // put somewhere else
    const down = this.spec.quad ? leap(this, this.launch, floor, Math.max(0, this.speed) * Math.sin(this.ride.pitch), dt) : rideHeight(this, floor, dt);
    // Off a ramp it was still rising onto (its height a little behind the ground's): it flies from where it is drawn.
    if (this.air && !was && this.ride.lift > 0) {
      this.y += this.ride.lift;
      this.ride.lift = this.plane.lift = 0;
    }
    if (down > 0) this.landed(down, mat, true);
    return impact;
  }

  /** Where its four wheels are on the plan (world/carDamage.ts: the water under them). */
  private wheelSpots(): [number, number][] {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    return this.axle.at.map(([lx, lz]) => [this.x + lx * c + lz * s, this.z - lx * s + lz * c]);
  }

  /** The ground's height under the car at (x, z) (its wheels' ground). */
  private readonly groundUnder = (x: number, z: number): number => this.world.groundAt(x, z, this.y, CLEAR).y;

  /**
   * What this frame at the wheel did to it (world/carDamage.ts): the hardest hit dents and scratches it where it struck
   * (a hedge only scratches, a fence or a young tree half as much), sliding along something scratches it, the ground
   * and the water muddy it or wash it, and standing still on its own parking spot mends it. `v`: its speed (m/s).
   */
  private wore(wear: CarWear, hit: CrashHit | null, dt: number, v: number): void {
    wear.scrape = 0;
    if (hit && !hit.land) {
      const [fx, fz] = this.forward;
      const dx = hit.x - this.x;
      const dz = hit.z - this.z;
      const mx = -dx * fz + dz * fx; // on the model: to its right
      const mz = -(dx * fx + dz * fz); // and back along it
      const scale = /hedge/.test(hit.what) ? 0 : /fence/.test(hit.what) ? 0.5 : hit.what === 'sapling' ? 0.6 : 1;
      if (scale > 0) wear.damage.hit(mx, mz, hit.speed, scale);
      // Sliding along it: its speed past what it touches, not into it.
      const along = Math.sqrt(Math.max(0, v * v - hit.speed * hit.speed));
      if (along > 1.5) {
        wear.damage.scrape(mx, mz, along, dt, scale || 0.4);
        if (scale > 0) wear.scrape = along;
      }
    }
    wear.soil(dt, this.rough.filter(Boolean).length, v);
    wear.parked(dt, v < 0.3 && Math.hypot(this.x - this.park.x, this.z - this.park.z) < 1.5 && Math.abs(angle(this.yaw - this.park.yaw)) < 0.4);
  }

  /**
   * It came down on the ground (`mat`) at `speed` m/s: the body sinks on its springs by how hard (world/carBody.ts
   * land), a thump as loud, dust off gravel, earth or grass and a crunch when it lands hard (world/crash.ts land, by
   * onCrash). No damage: at the wheel it loses a little speed, at most 5 %. `local`: you drive it (else the others'
   * cars, landing on their track).
   */
  private landed(speed: number, mat: string | undefined, local: boolean): void {
    this.hang = 0; // its wheels are on the ground again
    if (speed < 1) return;
    this.motion.land(speed);
    this.noise.thump(this.x, this.y, this.z, speed);
    if (local) {
      const k = 1 - Math.min(0.05, 0.005 * speed);
      this.vx *= k;
      this.vz *= k;
      this.speed *= k;
    }
    const [fx, fz] = this.forward;
    Car.onCrash({ x: this.x, y: this.y + 0.1, z: this.z, nx: fx, nz: fz, speed, what: mat ?? '', land: true, wheels: [this.axle.base / 2, this.axle.track / 2] });
  }

  private free(x: number, z: number, yaw: number, others: Obstacle[]): boolean {
    // A hedge lets it in (world/carDamage.ts): a thin one all the way, a thick one only so far.
    const wear = this.wear;
    if (wear) wear.sawThick = false;
    const rams = this.ram ? Car.rams : null; // other cars give: they are met after the step (meet)
    const give = rams ? (b: Brush) => rams.gives(b) || !!wear?.give(b) : wear?.give;
    // Over a crest the ground between a quad's wheels stands higher than they do: nothing it runs into.
    const low = this.y + CLEAR + (this.spec.quad ? Math.max(0, Math.min(0.4, this.world.groundAt(x, z, this.y + 0.3, CLEAR).y - this.y)) : 0);
    if (!this.world.boxFree(x, z, yaw, this.halfL, this.halfW, low, this.y + this.spec.height, rams ? rams.soft : this.key, give)) return false;
    if (wear?.held(this.world, x, z, yaw, this.halfL, this.halfW, low, this.y + this.spec.height, rams ? rams.soft : this.key)) return false;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    return !others.some((o) => {
      const dx = o.x - x;
      const dz = o.z - z;
      const u = dx * fx + dz * fz;
      const w = -dx * fz + dz * fx;
      // A young tree that snaps at speed (world/breakage.ts) lets it through; it breaks after the step (CarWear.plough).
      return Math.hypot(u - Math.max(-this.halfL, Math.min(this.halfL, u)), w - Math.max(-this.halfW, Math.min(this.halfW, w))) < o.r && !(o.piece !== undefined && wear?.giveTree(o));
    });
  }

  /** Up against a trunk or a post with the throttle open, a quad works its way past on the nearer side: whoever only knows how to go forward never sits still. */
  private roundIt(dt: number, can: (x: number, z: number, yaw: number) => boolean): void {
    const [fx, fz] = this.forward;
    const first = this.steer > 0 ? -1 : 1; // the side it is steered to, of two as near
    for (let w = 0.15; w < 1.3; w += 0.15) for (const s of [first, -first]) {
      if (!can(this.x - fz * s * w + fx * 0.15, this.z + fx * s * w + fz * 0.15, this.yaw)) continue;
      const [x, z] = [this.x - fz * s * dt, this.z + fx * s * dt];
      if (can(x, z, this.yaw)) [this.x, this.z] = [x, z];
      return;
    }
  }

  private step(dt: number, input: DriveInput, others: Obstacle[]): number {
    let [fx, fz] = this.forward;
    const u = this.vx * fx + this.vz * fz; // along the car
    const side = -this.vx * fz + this.vz * fx; // to its right
    const speed = Math.abs(u);
    const max = this.spec.maxSpeed;
    // The pedals ease in over about a tenth of a second and let go a little faster: a key is all or
    // nothing, and a sudden full pull or full brake would jolt the car. A pad's triggers stay as pressed.
    const thr = Math.max(0, Math.min(1, input.throttle || 0));
    const brk = Math.max(0, Math.min(1, input.brake || 0));
    this.pedal += (thr - this.pedal) * (1 - Math.exp(-dt * (thr > this.pedal ? 12 : 14)));
    this.brakePedal += (brk - this.brakePedal) * (1 - Math.exp(-dt * (brk > this.brakePedal ? 20 : 18)));
    const hb = !!input.handbrake;

    // What the motors and brakes ask of the tyres (N); the tyres give what the ground grips (world/carGrip.ts).
    let drive = 0;
    let brake = 0;
    if (hb) {
      // The handbrake: the rear wheels lock, and the front ones brake as hard as ABS lets them (the motors
      // let go), less as you steer so the front still turns the car round.
      brake = HANDBRAKE * MASS * G * (1 - 0.9 * Math.min(1, Math.abs(input.steer)));
    } else {
      if (this.pedal > 0) {
        // Keep the same pull away from rest, easing to 35% power near the cap so the higher top speed is reachable.
        if (u < -0.3) brake += BRAKE * this.pedal * MASS;
        else drive += (this.spec.accel ?? ACCEL) * this.pedal * Math.max(0, 1 - 0.65 * (u / max) ** 2) * MASS;
      }
      if (this.brakePedal > 0) {
        if (u > 0.3 || !this.reverse) brake += BRAKE * this.brakePedal * MASS;
        else drive -= REVERSE * this.brakePedal * Math.max(0, 1 + u / this.spec.reverseSpeed) * MASS;
      }
      // Off both pedals: the motor slows it a little, fading out at a walk.
      if (this.pedal < 0.05 && this.brakePedal < 0.05) brake += REGEN * Math.min(1, Math.max(0, (speed - 1) / 3)) * MASS;
    }

    // Full lock at a crawl (4.3 m turning radius), about 5 m at 20 km/h, 6.5 m at 30 km/h and 16 m at 50 km/h:
    // sharp in the village streets, not twitchy flat out. The wheel turns in over about a twelfth of a second and
    // comes back to the middle a little faster, faster still at speed, as a car's wheel centres itself. A stick
    // pushed part way turns the wheel less than in proportion (STICK_CURVE), so small corrections stay small.
    const tune = this.tune;
    const lock = tune.steer / (1 + (speed / tune.half) ** STEER_FALL);
    const sx = Math.max(-1, Math.min(1, input.steer || 0));
    const want = -Math.sign(sx) * Math.abs(sx) ** STICK_CURVE * lock;
    const out = Math.abs(want) > Math.abs(this.steer) && want * this.steer >= 0;
    this.steer += (want - this.steer) * (1 - Math.exp(-dt * (out ? STEER_IN : Math.min(18, 12 + speed * 0.2))));
    const wear = this.wear;
    if (wear) {
      // Fast enough, what breaks (world/breakage.ts) lets it in and breaks after the step; slower, it holds (CarWear.give).
      wear.going = Math.hypot(this.vx, this.vz);
      wear.yaw = this.yaw;
    }
    const pull = wear?.damage.pull;
    const delta = pull ? pull - this.steer : -this.steer; // to the right (a bent front corner pulls a little to its side)

    // The tyres on what is under them (front wheels, rear wheels), less in water; a drowned motor gives less or nothing.
    const kept = wear?.gripKept ?? 1;
    // (On a bank that rises to the outside of its bend a quad leans on it: tune.banked.)
    const lean = tune.tyre * (1 + tune.banked * Math.max(0, -this.ride.roll * Math.sign(this.turn)));
    const bite = tune.knobs ? (g: number) => Math.min(0.95, tune.knobs + (1 - tune.knobs) * g) : (g: number) => g;
    const muF = (lean * (bite(this.grip[0]) + bite(this.grip[1])) * kept) / 2;
    const muR = (lean * (bite(this.grip[2]) + bite(this.grip[3])) * kept) / 2;
    if (wear) drive *= wear.motor;
    // In the air they hold nothing: no pull, no brakes, no steering; it flies on as it went, turning as it turned.
    const flying = this.air;
    const size = tune.base / WHEELBASE; // the tyres' sums are a car's: a shorter one turns as much quicker
    const t = flying ? AIRBORNE : tyreForces({ u, s: side, r: this.turn * size, delta, drive, brake, locked: hb, muF, muR, ax: this.ax, front: tune.front });
    // At a crawl the tyres can't slide: the car simply follows its front wheels (the sideways slide dies
    // out), blended into the tyres' own pushing and turning by 5 m/s.
    // (Its whole speed, not only along itself: a car sliding sideways in a handbrake turn is no crawl.)
    const moving = Math.hypot(u, side);
    const grips = flying ? 1 : Math.min(1, Math.max(0, (moving - 2) / 3));
    let du = ((grips * t.fx + (1 - grips) * t.roll) / MASS) * dt;
    if (tune.slope && !flying && moving > 1) du -= tune.slope * G * Math.sin(this.ride.pitch) * dt; // up a hill it slows, down it gains
    // Asked round a bend faster than its tyres hold, a quad slows down to what they do, whoever keeps the throttle open.
    if (tune.scrub && !flying && !hb && u > 3) du -= tune.scrub * Math.min(1, Math.max(0, (Math.abs(Math.tan(delta)) * u * u) / (tune.base * Math.min(muF, muR) * G) - 1)) * dt;
    const ds = (t.fy / MASS) * dt;
    // The brakes stop it, they don't push it back the other way.
    if ((u > 0 && u + du < 0 && drive >= 0) || (u < 0 && u + du > 0 && drive <= 0)) du = -u;
    const k = 1 - Math.exp(-dt * 10);
    this.ax += (t.fx / MASS - this.ax) * k;
    this.ay += (t.fy / MASS - this.ay) * k;
    this.slideF = t.slideF;
    this.slideR = t.slideR;

    // How fast it turns: what the tyres turn it by (at a crawl, the front wheels' way).
    const follow = (u / tune.base) * Math.tan(delta);
    let turn = this.turn + (t.mz / (YAW_INERTIA * size)) * dt;
    if (hb && !flying) {
      // A handbrake turn swings the car round as far as about half round, not on into a spin: past SPIN_FROM
      // of slide its turning dies away.
      const beta = Math.abs(Math.atan2(side, u));
      turn *= Math.exp(-dt * SPIN_DAMP * Math.min(1, Math.max(0, (beta - SPIN_FROM) / 0.5)));
    }
    if (!hb && !flying && moving > 5) {
      // The stability control: turning faster than the wheel asks (the back sliding out), or the other way,
      // it is brought back to what the tyres can hold. Not while the handbrake is on: that is the point of it.
      const most = (tune.hold * Math.min(muF, muR) * G) / moving;
      const asked = Math.max(-most, Math.min(most, follow));
      if (Math.abs(turn) > Math.abs(asked) + 0.05 || (turn * asked < 0 && Math.abs(turn) > 0.05)) turn += (asked - turn) * (1 - Math.exp(-dt * tune.esc));
    }
    // Off a jump the rider leans it round a little the way they steer, and it comes down that way: the bend behind the biggest one begins where it lands.
    if (flying && tune.aloft) turn += (Math.max(-tune.aloft, Math.min(tune.aloft, follow)) - turn) * (1 - Math.exp(-dt * 4));
    turn = grips * turn + (1 - grips) * follow;
    this.turn = turn;
    const yaw = angle(this.yaw - turn * dt + this.spinKick * dt);
    this.spinKick *= Math.exp(-dt * 3);
    // Its new speed: as the tyres push it (in the frame it had), or at a crawl turned with the car.
    const un = u + du;
    const sn = side + ds;
    const [gx, gz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const crawl = side * Math.exp(-dt * GRIP);
    let vx = grips * (fx * un - fz * sn) + (1 - grips) * (gx * un - gz * crawl);
    let vz = grips * (fz * un + fx * sn) + (1 - grips) * (gz * un + gx * crawl);
    if (flying && tune.aloft) {
      const [c, s] = [Math.cos(turn * dt * 0.8), Math.sin(turn * dt * 0.8)];
      [vx, vz] = [vx * c - vz * s, vz * c + vx * s];
    }
    // Rolling and air: it coasts to a stop (in the air only the air slows it). Never over its top speed, whichever way it goes.
    const v = Math.hypot(vx, vz);
    if (v > 1e-9) {
      const slow = Math.max(0, v - ((flying ? 0 : 0.4) + 0.0004 * v * v) * dt);
      const keep = Math.min(slow, max) / v;
      vx *= keep;
      vz *= keep;
      // In a hedge or in water: held back hard, more the faster (world/carDamage.ts).
      if (wear && !flying && (wear.brush > 0 || wear.wade > 0.03)) {
        const held = wear.holdBack(v * keep, dt) / (v * keep || 1);
        vx *= held;
        vz *= held;
      }
    }
    fx = gx;
    fz = gz;
    const x = this.x + vx * dt;
    const z = this.z + vz * dt;

    let impact = 0;
    // Already stuck in something (a door swung into it): let it drive out. The edge of the game
    // (shared/bounds.mjs) stops it like a wall, stuck or not.
    const stuck = !this.free(this.x, this.z, this.yaw, others);
    const from = { x: this.x, z: this.z, yaw: this.yaw };
    const fenced = (x: number, z: number, yaw: number) => this.world.boxInBounds(x, z, yaw, this.halfL, this.halfW, from);
    const can = (x: number, z: number, yaw: number, inBounds = fenced(x, z, yaw)) => inBounds && (stuck || this.free(x, z, yaw, others));
    const ahead = fenced(x, z, yaw);
    if (!ahead) this.atEdge = true;
    // Into something: a small bounce back off it (more the harder it hit), not a dead stop.
    // (Crash tests: a tenth to a seventh of the speed comes back; the rest goes into the crumple.)
    // A hedge, a wire fence or a young tree gives instead: no bounce back (what it hit: contact, just before).
    const back = (speed: number) => (speed > 2 && !(wear && /hedge|fence|sapling/.test(this.hit?.what ?? '')) ? 0.1 + Math.min(0.06, speed * 0.004) : 0);
    // Where it touched and what it is: looked for the way it was going (a wall at an angle is still ahead).
    const going = Math.hypot(vx, vz) || 1;
    const [tx, tz] = [vx / going, vz / going];
    if (can(x, z, yaw, ahead)) {
      Object.assign(this, { x, z, yaw });
    } else if (can(x, this.z, this.yaw)) {
      impact = Math.abs(vz); // slides along a wall
      this.contact(tx, tz, impact, others);
      this.x = x;
      vz *= -back(impact);
    } else if (can(this.x, z, this.yaw)) {
      impact = Math.abs(vx);
      this.contact(tx, tz, impact, others);
      this.z = z;
      vx *= -back(impact);
    } else {
      impact = Math.hypot(vx, vz);
      if (impact > 1e-3) this.contact(tx, tz, impact, others);
      const e = wear && /hedge|fence|sapling/.test(this.hit?.what ?? '') ? 0 : Math.max(0.15, back(impact));
      vx *= -e;
      vz *= -e;
    }
    // Struck off its middle (one corner against a post, a tree): it turns away from that side. Which
    // side is clear, a little further on with the car moved a little to its left or its right.
    if (impact > 2 && !stuck) {
      const [ox, oz] = [x - this.x, z - this.z];
      const [rx, rz] = [-fz, fx]; // to its right
      const left = this.free(this.x + ox - rx * 0.4, this.z + oz - rz * 0.4, this.yaw, others);
      const right = this.free(this.x + ox + rx * 0.4, this.z + oz + rz * 0.4, this.yaw, others);
      if (left !== right) this.spinKick += (right ? -1 : 1) * Math.sign(un || 1) * Math.min(1.1, impact * 0.07);
    }
    if (impact > 0 && !stuck && tune.aloft && this.pedal > 0.3 && going < 2) this.roundIt(dt, can);
    if (impact > 1) this.turn *= 0.3; // what it hit holds it: its own spin mostly stops (the knock above turns it)
    const ram = this.ram;
    if (ram) {
      // The other cars: it loses the speed it gives them, and turns by where they touched (world/carCrashes.ts).
      const w = this.spinKick - this.turn;
      Object.assign(ram, { x: this.x, z: this.z, yaw: this.yaw, vx, vz, w });
      const met = Car.rams!.meet(this, dt, (x, z) => fenced(x, z, this.yaw) && (stuck || this.free(x, z, this.yaw, others)));
      this.x = ram.x;
      this.z = ram.z;
      vx = ram.vx;
      vz = ram.vz;
      this.spinKick = Math.max(-SPIN_MOST, Math.min(SPIN_MOST, this.spinKick + ram.w - w));
      if (met) {
        impact = Math.max(impact, met.speed);
        if (met.speed > (this.hit?.speed ?? 0)) this.hit = met;
      }
    }
    wear?.brushAt(this.world, this.x, this.z, this.yaw, this.halfL, this.halfW, this.y + CLEAR, this.y + this.spec.height, this.key); // in a hedge now?
    // Through a hedge or a fence at speed: it breaks, and takes much of the car's speed (world/carDamage.ts plough).
    const through = wear?.plough(this.x, this.z, this.yaw, Math.hypot(vx, vz), others) ?? 1;
    if (through < 1) {
      vx *= through;
      vz *= through;
    }
    this.vx = vx;
    this.vz = vz;
    [fx, fz] = this.forward;
    this.speed = vx * fx + vz * fz;
    return impact;
  }

  /**
   * What it ran into going along (dx, dz) at `speed` m/s: where it touched (the edge of its box that way)
   * and what is there (a tree among `others`, else the block or moving part), kept when it is the hardest
   * this frame. A person in the way is no crash.
   */
  private contact(dx: number, dz: number, speed: number, others: Obstacle[]): void {
    if (speed <= (this.hit?.speed ?? 0)) return;
    const [fx, fz] = this.forward;
    const du = dx * fx + dz * fz;
    const dw = -dx * fz + dz * fx;
    const t = Math.min(Math.abs(du) > 1e-3 ? this.halfL / Math.abs(du) : Infinity, Math.abs(dw) > 1e-3 ? this.halfW / Math.abs(dw) : Infinity);
    const x = this.x + dx * t;
    const z = this.z + dz * t;
    const near = others.find((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.5);
    let what = '';
    if (near) {
      if (!this.trees.includes(near)) return;
      what = near.young ? 'sapling' : 'tree';
    } else {
      const lo = this.y + CLEAR;
      const hi = this.y + this.spec.height;
      const at = this.world.touching(x + dx * 0.25, z + dz * 0.25, lo, hi, 0.35, this.key) ?? this.world.touching(x + dx * 0.4, z + dz * 0.4, lo, hi, 0.9, this.key);
      what = at?.key ?? at?.mat ?? at?.name ?? '';
    }
    this.hit = { x, y: this.y + 0.55, z, nx: -dx, nz: -dz, speed, what };
  }

  /**
   * The camera behind the car. `turnX` and `turnY` (radians) look around it; when you
   * stop looking it swings back behind the car as you drive. It lags the body a little: it
   * drops back as the car speeds up and closes in as it brakes, swings out of a turn, rides
   * the bumps and leans a touch with the body; with speed it hangs further back and the view widens
   * (fovScale), most of it between 25 and 90 km/h, the speeds driven here (world/roadFeel.ts rush).
   * It looks a touch into a turn, and while the car slides it looks where the car goes.
   * It sways, leans and widens by the setting Camera movement (camWeight.ts sway): Off not at all.
   */
  chase(camera: THREE.PerspectiveCamera, dt: number, turnX: number, turnY: number, back = false): void {
    this.camYaw = angle(this.camYaw - turnX);
    this.camPitch = Math.max(-0.1, Math.min(1.1, this.camPitch + turnY));
    this.lookIdle = turnX || turnY ? 0 : this.lookIdle + dt;
    if (this.lookIdle > 1.5 && Math.abs(this.speed) > 1) {
      const k = 1 - Math.exp(-dt * 2);
      this.camYaw -= this.camYaw * k;
      this.camPitch += (0.22 - this.camPitch) * k;
    }
    // It follows the car's heading a little behind, looks a touch into the turn ahead of it, and while the
    // car slides it follows more the way the car goes than the way it points, so a spin doesn't whirl the view.
    const fast = Math.min(1, Math.max(0, (this.speed - 1) / 4));
    const slip = fast * Math.max(-1, Math.min(1, Math.atan2(this.side, Math.max(1, this.speed))));
    const into = sway.by * Math.max(-0.25, Math.min(0.25, 0.3 * this.yawRate)) * fast;
    const heading = this.yaw - 0.6 * slip + into;
    // Never swinging round faster than CAM_SWING: in a handbrake turn the car spins faster than a view
    // should, so the camera lags it a moment and comes round behind it as it slows.
    const swing = angle(heading - this.camHeading) * (1 - Math.exp(-dt * (CAM_FOLLOW - (CAM_FOLLOW - CAM_SLIDE) * Math.min(1, Math.abs(slip) * 3))));
    const most = CAM_SWING * Math.max(0, dt);
    this.camHeading += Math.max(-most, Math.min(most, swing));
    // Looking behind (C or R3 held): at once, as in the driving games; let go and it is behind the car again.
    const h = this.camHeading + this.camYaw + (back ? Math.PI : 0);
    const d = Math.min(Math.max(dt, 0), 0.1);
    const lag = 1 - Math.exp(-d * 3);
    const v = Math.abs(this.speed);
    const quick = rush(v);
    this.camBack += (0.5 * (this.motion.pitch / PITCH_MAX) + 0.95 * quick - this.camBack) * lag;
    this.camSide += (-0.3 * sway.by * (this.motion.roll / ROLL_MAX) - this.camSide) * lag;
    this.fovScale += (1 + 0.15 * sway.by * quick - this.fovScale) * (1 - Math.exp(-d * 2));
    const tune = this.tune;
    const dist = tune.back + this.camBack;
    // It rides the bumps a little, and dips with the body as the car lands (world/carBody.ts land).
    const target: Point = { x: this.x, y: this.y + this.ride.lift + tune.over + sway.by * (0.5 * this.motion.heave + 0.8 * this.motion.sink), z: this.z };
    const from = (pitch: number): Point => ({
      x: target.x + Math.sin(h) * Math.cos(pitch) * dist + Math.cos(h) * this.camSide,
      y: target.y + Math.sin(pitch) * dist,
      z: target.z + Math.cos(h) * Math.cos(pitch) * dist - Math.sin(h) * this.camSide,
    });
    const give = this.wear?.brush ? this.wear.give : undefined;
    const roomAt = (pitch: number) => this.world.clearance(target, from(pitch), this.key, give);
    // Its back to a wall or a garage door: from higher up, as far as that gives room, not from inside its own boot.
    let up = 0;
    if (roomAt(this.camPitch) * dist < tune.room) {
      let best = 0;
      for (let p = this.camPitch + 0.2; p < 1.25; p += 0.2) {
        const r = roomAt(p);
        if (r > best + 0.02) [best, up] = [r, p - this.camPitch];
        if (r * dist >= tune.room) break;
      }
    }
    this.camUp += (up - this.camUp) * (1 - Math.exp(-d * 6));
    const want = from(this.camPitch + this.camUp);
    // Something between the car and the camera (a wall, a hedge): come closer.
    // (Not the hedge it is pushing through: the camera would close in on the car inside it.)
    let k = Math.max(0.15, this.world.clearance(target, want, this.key, give) - 0.3 / dist);
    if (this.spec.quad) k = this.trunkShy = shy(this.trees, target, want, k, this.trunkShy, d); // among the trees
    camera.position.set(target.x + (want.x - target.x) * k, target.y + (want.y - target.y) * k, target.z + (want.z - target.z) * k);
    // Never under the ground there (a bank or a slope behind the car, the car in a ditch): a little over it, as a view
    // from under the ground shows the world upside down. The ground at most the car's roof high: not a roof over it.
    const floor = this.world.groundAt(camera.position.x, camera.position.z, target.y, 0).y + 0.3;
    if (camera.position.y < floor) camera.position.y = floor;
    camera.lookAt(target.x, target.y, target.z);
    camera.rotateZ(0.25 * sway.by * this.motion.roll);
  }

  /**
   * Every frame: follow the driver (`local`: you drive, or nobody does), then wheels, lean, lights,
   * its block and its sound; drawn when it is in the game and within DRAW m of `eye`.
   */
  update(dt: number, local: boolean, eye?: THREE.Vector3): void {
    const away = eye ? (this.x - eye.x) ** 2 + (this.z - eye.z) ** 2 : 0;
    this.close = local || away < HEARD * HEARD;
    if (this.waits && Car.inPlay && eye && (fineDetail || away < (DRAW + 70) ** 2)) {
      this.waits();
      this.waits = null;
    }
    this.group.visible = this.ready && !this.away && !this.taken && away < DRAW * DRAW;
    // Far off, the simple copy instead of the full model (a little nearer again before it swaps back).
    const farOn = !!this.far && away > (this.farOn ? FAR_IN * FAR_IN : FAR_OUT * FAR_OUT);
    if (farOn !== this.farOn && this.far && this.near) {
      this.farOn = farOn;
      this.far.visible = farOn;
      this.near.visible = !farOn;
      this.chassis.visible = !farOn;
    }
    if (this.gapLine) {
      // The panel gaps' lines: at full strength up to 12 m, gone at 30 m (a real gap is too fine to see there).
      const gap = 0.9 * Math.min(1, Math.max(0, (30 - Math.sqrt(away)) / 18));
      this.gapLine.opacity = gap;
      this.gapLine.visible = gap > 0.01;
    }
    if (!this.ready) {
      this.world.setMoving(this.key, null); // nothing to walk or drive into before it is there
      return;
    }
    if (this.door) {
      if (this.doorShut > 0 && (this.doorShut -= dt) <= 0) {
        if (Math.abs(this.speed) < 0.5 && this.doorway()) this.doorShut = 0.1; // shut once they have gone
        else this.doorTo = 0;
      }
      const go = Math.sign(this.doorTo - this.doorAt) * dt * (this.doorTo ? 3.4 : 2.8);
      this.doorAt = Math.abs(this.doorTo - this.doorAt) <= Math.abs(go) ? this.doorTo : this.doorAt + go;
      if (go && this.doorAt === 0) this.noise.thump(this.x, this.y, this.z, 1.6); // it falls shut
      this.door.rotation.y = -DOOR_OPEN * this.doorAt * this.doorAt * (3 - 2 * this.doorAt);
    }
    if (this.loose && !local && !this.stage) {
      // Pushed by you a moment ago: as this page works it out; the server's states are kept for the end (serverPose).
      this.braking = false;
      Object.assign(this, this.loose, { steer: 0 });
    } else if (this.stage) {
      const { x, y, z, yaw, speed } = this.stage;
      this.braking = speed < this.speed;
      Object.assign(this, { x, y, z, yaw, speed, steer: 0 });
      this.track.clear();
    } else if (!local && this.track.at(netClock.time, this.pose)) {
      const [x, y, z, yaw, steer] = this.pose;
      // Its speed along its heading from how far it moved this frame, smoothed for the wheels and the sound.
      const v = dt > 0 ? ((x - this.x) * -Math.sin(yaw) + (z - this.z) * -Math.cos(yaw)) / dt : 0;
      this.speed += (Math.max(-this.spec.reverseSpeed, Math.min(this.spec.maxSpeed, v)) - this.speed) * (1 - Math.exp(-dt * 8));
      this.braking = this.speed - this.lastSpeed < -3 * dt && Math.abs(this.speed) > 0.5;
      Object.assign(this, { x, y, z, yaw, steer });
    }
    if (this.group.visible) this.feel(dt, local);
    else {
      this.fresh = true; // back in sight, it starts afresh
      this.noise.update({ x: this.x, y: this.y, z: this.z, speed: 0, load: 0, regen: 0, skid: 0, rough: false, tread: 'asphalt' }); // and out of it, quiet
    }
    this.group.position.set(this.x, this.y + this.ride.lift, this.z);
    this.group.rotation.set(this.ride.pitch, this.yaw, this.ride.roll, 'YXZ');
    const tune = this.tune;
    const turnRate = Math.abs(this.speed) / tune.wheelR; // rad/s
    this.spin -= Math.sign(this.speed) * Math.min(turnRate * dt, SPIN_STEP);
    for (const w of this.wheels) w.pivot.rotation.x = this.spin * w.flip;
    this.blurMat.opacity = Math.min(0.92, Math.max(0, (turnRate - 12) / 25));
    this.blurMat.visible = this.blurMat.opacity > 0.02;
    for (const w of this.front) w.rotation.y = w.userData.baseYaw + this.steer;
    // Each wheel's spring takes the twist of the ground the car can't follow (front left and rear right one way).
    // In the air the wheels hang down on their springs.
    const twist = Math.max(-tune.twist, Math.min(tune.twist, this.ride.twist));
    this.hang += ((this.flying ? tune.hang : 0) - this.hang) * (1 - Math.exp(-Math.min(Math.max(dt, 0), 0.1) * 12));
    for (const w of this.wheels) {
      const i: number | undefined = w.pivot.userData.corner;
      if (i !== undefined) w.pivot.position.y = this.axle.hub[i] + (i === 0 || i === 3 ? twist : -twist) - this.hang;
    }
    // The body on its springs: back when it speeds up, forward when it brakes, out of a turn, knocked by kerbs,
    // sinking as it lands.
    this.body.position.y = ROLL_H + this.motion.heave + this.motion.sink;
    this.body.rotation.set(this.motion.pitch, 0, this.motion.roll);
    if (this.rig && this.group.visible && !this.farOn) this.rides(this.rig, dt, local);
    this.lastSpeed = this.speed;
    // Its lights: the brake lights as by day, and at night while someone drives it the headlights and tail lights.
    this.lamps.update(dt, this.group.visible, local || this.driver !== null, this.braking, this.taillight, this.body, this.group);
    if (this.barLine) this.barLine.color.copy(this.lamps.bar.emissive); // the light bar's line, lit with the bar
    this.world.setMoving(this.key, this.taken ? null : this.footprint(), this.y, this.y + this.spec.height);
  }

  /**
   * What the car's own motion does to it this frame (it is drawn): how it speeds up, slows down and
   * turns, from which the body leans (world/carBody.ts); the ground under its wheels; its skid marks
   * and its sound. The same for the car you drive and for those others drive (from their smoothed
   * track), so nothing of it goes over the network.
   */
  private feel(dt: number, local: boolean): void {
    if (!(dt > 0)) return;
    const d = Math.min(dt, 0.1);
    const dx = this.x - this.lastX;
    const dz = this.z - this.lastZ;
    const turned = angle(this.yaw - this.lastYaw);
    // Put somewhere new (a portal, joining, back in sight): nothing to read from the last frame.
    const jump = this.fresh || Math.hypot(dx, dz) > 3 + this.spec.maxSpeed * dt * 1.5;
    this.fresh = false;
    let along = 0;
    if (jump) {
      this.along = this.side = this.yawRate = this.riseShown = 0;
      this.motion.reset();
    } else {
      this.riseShown += ((this.y - this.lastY) / dt - this.riseShown) * (1 - Math.exp(-d * 12));
      const [fx, fz] = this.forward;
      const side = local ? -this.vx * fz + this.vz * fx : (-dx * fz + dz * fx) / dt;
      this.side += (side - this.side) * (1 - Math.exp(-d * 10));
      this.yawRate += (turned / dt - this.yawRate) * (1 - Math.exp(-d * 12));
      along = Math.max(-40, Math.min(40, (this.speed - this.lastSpeed) / dt));
      this.along += (along - this.along) * (1 - Math.exp(-d * 12));
    }
    // The pulls the body leans from. At the wheel, the tyres' own (sliding, the car turns faster than it is
    // pulled round); a crash jolts it by its speed change. Others' cars: from their smoothed track, the
    // speed times the turn (to the right: turning right turns the heading down).
    const across = local && !jump ? this.ay : -this.speed * this.yawRate;
    this.motion.step(dt, local && !jump && !this.crashed ? this.ax : this.along, across);
    this.knock = Math.max(0, this.knock - dt);
    this.still = Math.hypot(dx, dz) < 1e-3 && Math.abs(turned) < 1e-4 && Math.abs(this.y - this.lastY) < 1e-3 ? this.still + 1 : 0;
    if (local) this.flying = this.air;
    if (jump || this.still < 30) this.ground(dt, jump, local);
    else this.settle(dt); // standing still: it keeps the plane it found
    // Someone else's car stopping dead with something before it: it hit that, with a thump. With nothing there it only came
    // down off a jump, or its way was put right (a quad on the track left a white ball of a wall's dust behind each time).
    if (!local && along < -18 && this.knock <= 0) {
      this.knock = 0.4;
      // Its front (or back, reversing) went into something: what is there.
      const [fx, fz] = this.forward;
      const way = Math.sign(this.lastSpeed) || 1;
      const x = this.x + fx * way * this.halfL;
      const z = this.z + fz * way * this.halfL;
      const at = this.world.touching(x + fx * way * 0.3, z + fz * way * 0.3, this.y + CLEAR, this.y + this.spec.height, 0.4, this.key);
      const tree = this.trees.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.6);
      if (tree || at) {
        this.noise.thump(this.x, this.y, this.z, Math.min(10, -along / 4));
        Car.onCrash({ x, y: this.y + 0.55, z, nx: -fx * way, nz: -fz * way, speed: Math.min(20, -along / 6), what: tree ? 'tree' : at?.key ?? at?.mat ?? at?.name ?? '' });
      }
    }
    // How hard the tyres slide: at the wheel from the tyres themselves (world/carGrip.ts), from 0.4 m/s of
    // slide to all out at 4.4 m/s; others' cars from how they move.
    const slid = (m: number) => Math.min(1, Math.max(0, (m - 0.4) / 4));
    const slip = local ? { front: slid(this.slideF), rear: slid(this.slideR) } : skid(this.speed, this.side, this.along, across, false);
    this.marks(slip, jump || this.flying);
    this.rolls();
    this.snowed(dt, local || !!this.driver);
    if (Car.tracks && Math.abs(this.speed) + Math.abs(this.side) > 0.02) Car.tracks(this, this.touch, Math.abs(this.yawRate) * this.axle.base > 0.07 * Math.abs(this.speed) || Math.abs(this.side) > 0.4, jump || this.flying, dt);
    if (!jump && !this.flying && Math.abs(this.speed) + Math.abs(this.side) > 0.5) {
      for (let i = 0; i < 4; i++) this.touch[i].slip = i < 2 ? slip.front : slip.rear;
      Car.tyres?.roll(this, d, dx / dt, dz / dt, this.touch); // smoke, dust, spray (world/wheelFx.ts)
      this.jiggle(d);
    }
    let paved = 0;
    let rough = 0;
    for (let i = 0; i < 4; i++) {
      const s = i < 2 ? slip.front : slip.rear;
      if (this.rough[i]) rough = Math.max(rough, s);
      else paved = Math.max(paved, s);
    }
    const wear = this.wear;
    const worn = wear ? this.worn(wear, dt, local) : null;
    this.noise.update({
      ...worn,
      on: local || !!this.driver,
      x: this.x, y: this.y, z: this.z, speed: Math.abs(this.speed),
      load: local ? Math.min(1, this.pushing) : Math.min(1, Math.max(0, this.along / 5)),
      regen: Math.min(1, Math.max(0, (-this.along * Math.sign(this.speed)) / 6)),
      brake: !this.braking ? 0 : local ? Math.max(this.brakePedal, this.speed < 0 ? this.pedal : 0) : Math.min(1, Math.max(0, (-this.along * Math.sign(this.speed)) / 9)),
      skid: Math.max(paved, rough), rough: rough > paved || this.rough.filter(Boolean).length > 2,
      tread: this.tread, wet: mood.wet, snow: mood.snow,
      slide: local ? Math.max(this.slideF, this.slideR) : Math.abs(this.side),
      air: this.flying,
      inside: this.inside,
    });
    this.lastX = this.x;
    this.lastY = this.y;
    this.lastZ = this.z;
    this.lastYaw = this.yaw;
  }

  /**
   * Its wear this frame, drawn (world/carDamage.ts), the same for every car from how it moves: leaves thrown while it is
   * in a hedge, the water it throws, steam from a crumpled bonnet, the tick of a pane cracking, its dented shape kept
   * up; and for its sound, how it grinds, rustles and sloshes. Someone else's car: its hedge and its water found here.
   */
  private worn(wear: CarWear, dt: number, local: boolean): { scrape: number; brush: number; wade: number; dead: boolean } {
    const v = Math.abs(this.speed);
    const d = wear.damage;
    if (!local) {
      wear.water(this.wheelSpots(), this.groundUnder, dt, false);
      if (v > 0.3) wear.brushAt(this.world, this.x, this.z, this.yaw, this.halfL, this.halfW, this.y + CLEAR, this.y + this.spec.height, this.key);
      else wear.brush = 0;
    }
    d.wet(mood.wet);
    const [fx, fz] = this.forward;
    const way = Math.sign(this.speed) || 1;
    if (wear.leaves(dt, v)) {
      const along = way * this.halfL * 0.8;
      Car.fx?.brush({ x: this.x + fx * along, y: this.y + 0.5, z: this.z + fz * along, nx: fx * way, nz: fz * way, speed: v, what: 'hedge' });
    }
    const splash = wear.splash(dt, v);
    if (splash) Car.fx?.water({ x: this.x, z: this.z, level: wear.level, fx: fx * way, fz: fz * way, speed: v, halfL: this.halfL, halfW: this.halfW, enter: splash === 'in' });
    const steam = d.update(dt);
    if (steam > 0) {
      const ahead = this.halfL - 0.65;
      Car.fx?.steam(this.x + fx * ahead, this.y + this.ride.lift + 0.95, this.z + fz * ahead, steam, dt);
    }
    if (d.crackSound) {
      d.crackSound = false;
      crackSound(this.x, this.y + 1.1, this.z);
    }
    return {
      scrape: local ? wear.scrape : 0,
      brush: v > 0.3 ? wear.brush * Math.min(1, 0.15 + v / 6) : 0,
      wade: wear.wade > 0.05 ? Math.min(1, wear.wade / 0.5) * Math.min(1, v / 6) : 0,
      dead: local && wear.dead,
    };
  }

  /**
   * The ground under the four wheels: the plane the car tilts to, and a knock where one wheel's ground jumps. In
   * the air (`local`: the car you drive, from its own height; someone else's from its track, well over the ground
   * and down again when it is back on it) the body levels out of the ground's tilt, its nose drops a little, and
   * it lands.
   */
  private ground(dt: number, jump: boolean, local = true): void {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const step = [0, 0, 0, 0];
    let mat: string | undefined;
    for (let i = 0; i < 4; i++) {
      const [lx, lz] = this.axle.at[i];
      const g = this.world.groundAt(this.x + lx * c + lz * s, this.z - lx * s + lz * c, this.y, CLEAR);
      mat ??= g.mat;
      step[i] = g.y - this.under[i];
      this.under[i] = g.y;
      this.rise[i] = Math.max(-this.tune.rise, Math.min(this.tune.rise, g.y - this.y));
      this.rough[i] = !g.mat || ROUGH.test(g.mat);
      const t = this.touch[i];
      t.x = this.x + lx * c + lz * s;
      t.y = g.y;
      t.z = this.z - lx * s + lz * c;
      t.mat = g.mat;
      this.grip[i] = surfaceGrip(g.mat, mood.wet, mood.snow);
    }
    const p = groundPlane(this.rise, this.axle.base, this.axle.track);
    if (!local) {
      const was = this.flying;
      this.flying = !jump && (was ? -p.lift > 0.02 : -p.lift > AIR_GAP + 0.04);
      if (was && !this.flying) this.landed(Math.max(0, -this.riseShown), mat, false);
    }
    if (this.flying) {
      this.plane = { pitch: NOSE, roll: 0, lift: 0, twist: 0 };
      this.settle(dt, false, NOSE_RATE);
      return;
    }
    const tilt = this.tune.tilt;
    this.plane = { pitch: Math.max(-tilt, Math.min(tilt, p.pitch)), roll: Math.max(-tilt, Math.min(tilt, p.roll)), lift: p.lift, twist: p.twist };
    this.settle(dt, jump);
    // One wheel's ground jumps against the others' (a kerb, the edge of the paving), not a slope under all four.
    if (jump || Math.abs(this.speed) < 1) return;
    const mean = (step[0] + step[1] + step[2] + step[3]) / 4;
    let hard = 0;
    for (let i = 0; i < 4; i++) {
      const e = step[i] - mean;
      if (Math.abs(e) < 0.02 || Math.abs(e) > 0.4) continue;
      this.motion.kick((3 * e * (i < 2 ? 1 : -1)) / (this.axle.base / 2), (3 * e * (i % 2 ? 1 : -1)) / (this.axle.track / 2), 3 * e);
      hard = Math.max(hard, Math.abs(e));
    }
    if (hard > 0.04 && this.knock <= 0) {
      this.noise.thump(this.x, this.y, this.z, 20 * hard * Math.min(1, Math.abs(this.speed) / 8));
      this.knock = 0.25;
    }
  }

  /**
   * The car's tilt and height follow the ground's plane quickly (the tyres give a little); `now`: at once. `tilt`
   * (1/s): its tilt slower (in the air, where nothing under it turns it).
   */
  private settle(dt: number, now = false, tilt = 18): void {
    const k = now ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 18);
    const kt = now ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * tilt);
    const r = this.ride;
    const p = this.plane;
    r.pitch += (p.pitch - r.pitch) * kt;
    r.roll += (p.roll - r.roll) * kt;
    r.lift += (p.lift - r.lift) * k;
    r.twist += (p.twist - r.twist) * k;
  }

  /** A quad's moving parts and its rider's balance this frame; hard round a bend its inner wheels come up a little. */
  private rides(rig: QuadRig, dt: number, local: boolean): void {
    const across = local ? this.ay : -this.speed * this.yawRate;
    const up = rig.move(dt, { across: this.flying ? 0 : across, speed: this.speed, air: this.flying, y: this.y, pitch: this.ride.pitch, along: this.along, turn: this.steer }, this.tune.tip);
    this.group.rotation.z += up;
    this.group.position.y += Math.abs(Math.sin(up)) * (this.axle.track / 2);
    rig.place(this.body, this.wheels, ROLL_H);
  }

  /** The road's own unevenness, a wheel at a time: a little on asphalt, more on clinkers, most on grass and earth (JIGGLE). */
  private jiggle(dt: number): void {
    const v = Math.min(1, Math.abs(this.speed) / 14);
    this.nextBump -= dt * (4 + 8 * v);
    if (this.nextBump > 0 || v < 0.05) return;
    this.nextBump = 0.5 + Math.random();
    const i = Math.floor(Math.random() * 4);
    const k = JIGGLE[this.tread] * v * (Math.random() < 0.5 ? -1 : 1);
    this.motion.kick(i < 2 ? k : -k, i % 2 ? k : -k, k * 0.5);
  }

  /**
   * What its tyres roll on, and the beat of each axle over a joint between the slabs (world/roadFeel.ts): heard, and a
   * nudge to the body. Only for cars near by, as the street under each axle is looked up.
   */
  private rolls(): void {
    this.beat = 0;
    const v = Math.abs(this.speed);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    for (const axle of [0, 1] as const) {
      const z = this.axle.at[axle * 2][1];
      const mat = this.touch[axle * 2].mat;
      const on = this.close && mat === 'road' ? laid.roads?.at(this.x + z * s, this.z + z * c) ?? null : null;
      if (axle === 0) this.tread = on?.tread ?? treadOf(mat);
      if (!this.joints.over(axle, on) || this.flying || v < 1) continue;
      const k = 0.035 * Math.min(1, v / 14);
      this.motion.kick(axle ? -k : k, 0, 0.5 * k);
      this.noise.joint(v, axle === 1);
      this.beat = Math.min(1, v / 20);
    }
  }

  /** How the road under it shakes whoever sits in it (camWeight.ts road); null in the air. */
  get shakes(): { hard: number; rate: number } | null {
    return this.flying ? null : rattle(this.tread, Math.abs(this.speed));
  }

  /** The snow on it: the wind takes it off in some 250 m of driving, and once it stands it takes what falls again. */
  private snowed(dt: number, someone: boolean): void {
    const v = Math.abs(this.speed);
    const [body, glass] = [this.snowLoad, this.snowGlass];
    if ((this.lookUp -= dt) < 0) {
      this.lookUp = 1;
      this.roofed = blankets.roofed(this.x, this.y + this.spec.height, this.z);
    }
    if (mood.snow <= 0) body.value = glass.value = this.roofed ? 0 : 1; // the next snow falls on every car alike, but for one under a roof
    else if (v > 3) body.value = Math.max(0, body.value - (v * dt) / 250);
    else if (mood.snowing > 0.2 && !this.roofed) body.value = Math.min(1, body.value + dt / 300);
    glass.value = someone ? Math.max(0, glass.value - dt / 1.2) : v > 3 ? 0 : Math.min(body.value, mood.snowing > 0.2 && !this.roofed ? glass.value + dt / 300 : glass.value);
    const lies = blanketLies() && !!this.near && !!this.wear && !this.farOn && this.group.visible;
    if (lies && this.blanket === undefined) this.blanket = this.covered();
    if (this.blanket) this.blanket.visible = lies && this.blanket.userData.ready && body.value > 0.05 && !this.inside; // (from the seat you would see its torn edge round the windscreen; the bonnet stays white)
  }

  /** The blanket for this model, on its body. */
  private covered(): THREE.Mesh | null {
    const shape = blanketShape(this.spec.model, () => {
      this.body.updateWorldMatrix(true, true);
      const back = this.body.matrixWorld.clone().invert();
      const tops: ReturnType<typeof topOf>[] = [];
      this.near!.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const glass = /Glass/.test(`${(o.material as THREE.Material).name} ${o.userData.part ?? ''}`);
        tops.push(topOf(o.geometry, glass, new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld)));
      });
      return tops;
    });
    return shape && blanket(new THREE.Mesh(shape, blanketMaterial(this.snowLoad, this.snowGlass)), this.body);
  }

  /** Each sliding tyre on paving lays a strip of mark from where it was to where it is (world/skidMarks.ts). */
  private marks(slip: { front: number; rear: number }, jump: boolean): void {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    for (let i = 0; i < 4; i++) {
      const strength = i < 2 ? slip.front : slip.rear;
      if (jump || strength < 0.12 || this.rough[i]) {
        this.trail[i] = null;
        continue;
      }
      const [lx, lz] = this.axle.at[i];
      const x = this.x + lx * c + lz * s;
      const z = this.z - lx * s + lz * c;
      const y = this.under[i];
      const t = this.trail[i];
      if (!t) {
        this.trail[i] = { x, y, z };
        continue;
      }
      const len = Math.hypot(x - t.x, z - t.z);
      if (len < 0.3) continue;
      if (len < 4) skidMarks.lay(t.x, t.y, t.z, x, y, z, strength);
      t.x = x;
      t.y = y;
      t.z = z;
    }
  }

  /**
   * A placed Tesla taken away: out of the scene and the collision world, its own materials, shadow
   * patch and wheel blur let go (the model's geometry is shared with the other cars of its kind),
   * its sound stopped. Whoever was in it got out first (main.ts).
   */
  dispose(): void {
    this.gone = true;
    this.group.removeFromParent();
    this.world.setMoving(this.key, null);
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.userData.ignoreRay) return; // the shadow patch and the blur discs are this car's own
      o.geometry.dispose();
      const mat = o.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
    cars.delete(this);
    for (const m of [this.paint, this.plainPaint, this.taillight, this.blurMat, this.gapLine, this.barLine, ...(this.glass ?? [])]) m.dispose();
    (this.blanket?.material as THREE.Material | undefined)?.dispose();
    this.wear?.damage.dispose();
    this.lamps.dispose();
    this.noise.dispose();
  }

  /** The paint for the graphics preset (setCarDetail) on the body and its far copy. */
  dress(): void {
    const paint = fineDetail ? this.paint : this.plainPaint;
    this.plainPaint.color.copy(this.paint.color); // a colour set on `paint` (a check's grey) carries over
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.part === 'Paint') o.material = paint;
    });
  }

  /** It hit something (`strength` in m/s): a thump from where it is, and the body jolts. */
  bump(strength: number): void {
    this.noise.thump(this.x, this.y, this.z, strength);
    if (strength > 3) this.snowLoad.value = Math.max(0, this.snowLoad.value - strength / 14); // and it shakes the snow off
    const k = Math.min(1, strength / 10);
    this.motion.kick(0, 0.3 * k * (Math.random() - 0.5), 0.25 * k);
  }

  /** It knocked a bike aside at `speed` m/s (world/bike.ts struck): it drives on, KNOCK.keep of its speed (at least KNOCK.loss m/s off), with a bump. */
  nudge(speed: number): void {
    const v = Math.hypot(this.vx, this.vz);
    if (v > 0) {
      const k = Math.max(0, Math.min(KNOCK.keep, 1 - KNOCK.loss / v));
      this.vx *= k;
      this.vz *= k;
      this.speed *= k;
    }
    this.bump(Math.min(4, 1 + speed * 0.1));
  }
}
