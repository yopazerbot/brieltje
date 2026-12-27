import * as THREE from 'three';
import { surfaceOf } from '../footsteps';
import { lampColour, REACH, SLOTS } from './lampLight';
import { mood } from './mood';
import { PRINT_KINDS, PRINTS, printTiles, type PrintKind } from './printShapes';
import { shelterOn } from './shelterMap';
import { snowCover } from './snowCover';
import type { Trails } from './snowPaths';

/**
 * Prints in the snow: a shoe's under every foot that comes down (yours, the other players', the villagers', the zombies'), a dog's paws,
 * a horse's hooves, and the tread of every car and bike that rolls through it, right up to its wheel. While it snows they
 * fill up again in a few minutes; when it has stopped they stay until it melts, or until newer ones need their place. And
 * where people walk every day there are prints already when you come (`older`): the trails of whoever went before.
 *
 * As the big open-world games do it near the player, without their price: no ground pressed in, but a picture of the
 * print's relief laid on the snow (world/printShapes.ts), lit where it lies. The snow under it stays what it is, in every
 * light and shade: a print only says how much brighter or darker each spot of it is than flat snow would be (the light on
 * the leaning walls of the print over the light on flat snow, with the shadow its own edge throws on its floor in a low
 * sun), and the picture is multiplied by that. So it needs no colour of its own, and lies under a tree's shadow, beside a
 * lamp at night and in the haze as the ground does.
 *
 * All of them are one draw call of a few pixels each. Nothing is made before there is snow. Every page lays what it sees
 * itself, so nothing goes over the network.
 */

/** Who leaves them, each with a place of its own, so a car's tracks never wipe out yours: how many, and on a phone or Low. */
type Pool = 'players' | 'people' | 'wheels' | 'older';
const POOLS: Record<Pool, readonly [number, number]> = { players: [1100, 200], people: [1400, 90], wheels: [1000, 130], older: [1800, 0] };
/** Those where a new one takes the oldest one's place, in the shader's order. */
const ROUND: Pool[] = ['players', 'people', 'wheels'];
/** Seconds of snowfall until one is full again; while no snow falls their clock goes this much slower. */
const FILLS = 210;
const LYING = 0.04;
/** m over the ground, and m nearer to the eye than it lies (and so much more for each metre away), or a slope across it hides half of it. */
const LIFT = 0.012;
const PULL = [0.025, 0.006];
/** Metres from the eye: beyond it no print is laid; they fade out over the last FADE of it. The older ones lie nearer by. */
const FAR = 52;
const NEAR = 36; // the villagers'
const OLDER = 40;
const FADE = 11;
/** The older ones are laid out again once the eye is this far from where they were (m). */
const MOVED = 7;
/** The least snow that takes a print (0 to 1). */
const LEAST = 0.14;
/** A wheel's track lies in pieces: this long at most, straight on; a new one where it turns this much (rad). Farther than LEAP in one picture is no rolling. */
const PIECE = 1.1;
const BEND = 0.045;
/** And a new one once the ground between its ends lies this far off the straight line (m), looked at every so many metres: over the waves of the track in the woods a whole piece hung 6 cm in the air. */
const SAG = 0.012;
const LOOK = 0.2;
/** m to either side of a print's middle where the ground's slope across it is felt. */
const SIDE = 0.12;
const LEAP = 5;
/** m from a bike's middle to its wheels. */
const HALF_BIKE = 0.54;
/** `born` of an older one: no clock. */
const NEVER = -1e6;

const VERTEX_PARS = /* glsl */ `
attribute vec4 pAt;
attribute vec4 pLook;
attribute vec4 pLie;
attribute float pTilt;
uniform float printClock;
uniform vec3 printPools[ 3 ];
varying vec3 vPrint;
varying vec2 vPrintSize;
varying vec3 vAcross;
varying vec3 vAlong;
varying vec3 vPrintAt;
varying float vPrintK;`;

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler2DArray printMap;
uniform float snowCover;
uniform vec3 printLamp;
varying vec3 vPrint;
varying vec2 vPrintSize;
varying vec3 vAcross;
varying vec3 vAlong;
varying vec3 vPrintAt;
varying float vPrintK;
vec4 printHere;
vec2 printDx;
vec2 printDy;
vec3 printFlat;
vec3 printBent;
float printDeep;
// How much of a light from \`way\` the print's own edge keeps off its floor.
float printShade( vec3 way ) {
  vec3 l = vec3( dot( way, vAcross ), dot( way, vAlong ), dot( way, printFlat ) );
  if ( l.z <= 0.0 || printHere.b < 0.02 ) return 0.0;
  float run = max( length( l.xy ), 1e-3 );
  vec2 go = l.xy / ( run * vPrintSize );
  float dark = 0.0;
  for ( int i = 0; i < 4; i++ ) {
    float s = 0.008 + 0.019 * float( i ) + 0.004 * float( i * i );
    float there = textureGrad( printMap, vec3( vPrint.xy + go * s, vPrint.z ), printDx, printDy ).b; // (in a loop: its own mip level)
    dark = max( dark, clamp( ( ( printHere.b - there ) * printDeep - s * l.z / run ) * 160.0, 0.0, 1.0 ) );
  }
  return dark;
}`;

/** The sun's light on the print's own surface (directDiffuse) and on flat snow (directSpecular): the picture is their share. */
const LIGHT = /* glsl */ `
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Print
#define RE_IndirectDiffuse RE_IndirectDiffuse_Print
void RE_Direct_Print( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.directDiffuse += directLight.color * saturate( dot( printBent, directLight.direction ) ) * ( 1.0 - printShade( directLight.direction ) );
  reflectedLight.directSpecular += directLight.color * saturate( dot( geometryNormal, directLight.direction ) );
}
void RE_IndirectDiffuse_Print( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance;
}`;

/** Whether snow lies on that ground at all (its material: collision's): not on a floor, not on water. */
export function takesSnow(mat: string | undefined): boolean {
  return !/^(wood|tile|carpet|metal|water|swim)$/.test(surfaceOf(mat));
}

/** Whose foot it was last, where, and where they were then. */
interface Foot {
  x: number;
  z: number;
  left: boolean;
  was: [number, number] | null;
}
/** A wheel's piece of track now: from where, how far along the tread it began, its place in the pool (-1: none yet), how far it got and which way it went. */
interface Wheel {
  x: number;
  y: number;
  z: number;
  run: number;
  at: number;
  far: number;
  way: number | null;
  /** How steep the ground is across it, where the piece began and where it was looked at last, and how far on it is looked at again (m) */
  from: number;
  tilt: number;
  next: number;
}

export class SnowPrints {
  /** main.ts: the shaders made before the first one is drawn; the ground's height at a place, just over `y` at most */
  prepare: (o: THREE.Object3D) => Promise<unknown> = () => Promise.resolve();
  floor: (x: number, z: number, y: number) => number = (_x, _z, y) => y;
  /** And the open ground's there, whoever is above or below it */
  ground: (x: number, z: number) => number = () => 0;
  /** main.ts: where people walk every day, lines of x, z, x, z ...; fetched once there is snow */
  walks: (() => Promise<Trails>) | null = null;
  private mesh: THREE.Mesh | null = null;
  private at!: THREE.InstancedBufferAttribute;
  private look!: THREE.InstancedBufferAttribute;
  private lie!: THREE.InstancedBufferAttribute;
  private tilts!: THREE.InstancedBufferAttribute;
  private clock = { value: 0 };
  /** The first three pools: where each starts, how many it holds, whose place is next */
  private pools = { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] };
  private start: Record<Pool, number> = { players: 0, people: 0, wheels: 0, older: 0 };
  private next: Record<Pool, number> = { players: 0, people: 0, wheels: 0, older: 0 };
  private few = false;
  private feet = new WeakMap<object, Foot>();
  private wheels = new WeakMap<object, (Wheel | null)[]>();
  private rolling: (Wheel | null)[] = []; // whose piece each place in the wheels' pool is
  private trails: Trails | null = null;
  private asked = false;
  private laid = { x: Infinity, z: Infinity };

  /** `holder` carries them (the scene), `eye` is where they are seen from. */
  constructor(private holder: THREE.Object3D, private eye: THREE.Vector3) {}

  /** Snow lies deep enough for prints. */
  get on(): boolean {
    return snowCover.value > LEAST;
  }

  /** Fewer of them, on a phone and on Low (main.ts, by the preset). */
  set low(few: boolean) {
    if (few === this.few) return;
    this.few = few;
    this.drop();
  }

  /** Once a frame: the snow that falls fills them; with the snow gone they are gone too; the older ones follow the eye. */
  update(dt: number): void {
    if (!this.on) {
      if (this.mesh && snowCover.value < 0.02) this.drop();
      return;
    }
    this.clock.value += dt * (mood.snowing > 0.05 ? mood.snowing : LYING);
    if (this.few || !this.walks) return;
    if (!this.asked) {
      this.asked = true;
      void this.walks().then((trails) => (this.trails = trails), () => undefined);
    }
    if (this.trails && Math.hypot(this.eye.x - this.laid.x, this.eye.z - this.laid.z) > MOVED) this.older(this.trails);
  }

  /** Near enough to the eye to be seen. */
  near(x: number, z: number, far = FAR): boolean {
    return Math.hypot(x - this.eye.x, z - this.eye.z) < far;
  }

  /**
   * One print, its middle at (x, z) on the ground near `y`, pointing along `yaw` (a camera's: 0 looks along -z). `size`: of a
   * grown man's; `deep`: how deep, 1 as in fresh snow.
   */
  print(pool: Pool, kind: PrintKind, x: number, y: number, z: number, yaw: number, size = 1, left = false, deep = 1): void {
    if (!this.on || !this.near(x, z)) return;
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const half = (PRINTS[kind].long / 2) * size;
    const [a, b] = [this.floor(x - fx * half, z - fz * half, y), this.floor(x + fx * half, z + fz * half, y)];
    if (Math.abs(a - b) > 0.12 || Math.abs((a + b) / 2 - y) > 0.3) return; // half over an edge: no print there
    this.lay(this.take(pool), kind, x, (a + b) / 2, z, fx, fz, half, (b - a) / 2, size, left, 0, deep, this.clock.value, this.tilt(x, (a + b) / 2, z, fx, fz));
  }

  /**
   * How steep the ground lies across (fx, fz) at (x, y, z), metres up a metre to the right: a bank, a ditch's side. A kerb or
   * a step beside it is none: both sides have to say the same.
   */
  private tilt(x: number, y: number, z: number, fx: number, fz: number): number {
    const r = this.floor(x - fz * SIDE, z + fx * SIDE, y) - y, l = this.floor(x + fz * SIDE, z - fx * SIDE, y) - y;
    return Math.abs(r + l) < 0.035 ? Math.max(-1.2, Math.min(1.2, (r - l) / (2 * SIDE))) : 0;
  }

  /**
   * A foot of `who` came down, them being at (x, y, z), facing `yaw`: a print under that foot as it is drawn (the bones in
   * `root`), else a step to one side of their middle.
   */
  step(who: object, root: THREE.Object3D | null, x: number, y: number, z: number, yaw: number, size = 1): void {
    if (!this.on || !this.near(x, z)) return;
    let f = this.feet.get(who);
    if (!f) this.feet.set(who, (f = { x: Infinity, z: Infinity, left: false, was: null }));
    // The way they go: from where they were at the last step.
    const [vx, vz] = f.was && Math.hypot(x - f.was[0], z - f.was[1]) < 4 ? [x - f.was[0], z - f.was[1]] : [-Math.sin(yaw), -Math.cos(yaw)];
    f.was = [x, z];
    const bones = root?.visible ? bonesOf(root) : null;
    if (bones) {
      // The one that came down is the one ahead of the other (behind, walking backwards; to the side, sidestepping).
      const [l, r] = bones.map(([ankle, toe]) => ({ a: ankle.getWorldPosition(new THREE.Vector3()), t: toe.getWorldPosition(new THREE.Vector3()) }));
      const ahead = (l.a.x + l.t.x - r.a.x - r.t.x) * vx + (l.a.z + l.t.z - r.a.z - r.t.z) * vz;
      const left = Math.hypot(vx, vz) > 0.1 ? ahead > 0 : l.t.y < r.t.y;
      const { a, t } = left ? l : r;
      const [dx, dz] = [t.x - a.x, t.z - a.z];
      if (Math.hypot(dx, dz) > 0.03) {
        // The shoe's middle: about its ball, a little behind the toes' joint.
        const [px, pz] = [a.x + dx * 0.62, a.z + dz * 0.62];
        if (Math.hypot(px - f.x, pz - f.z) > 0.12) this.print('players', 'shoe', px, y, pz, Math.atan2(-dx, -dz), size, left);
        Object.assign(f, { x: px, z: pz, left });
        return;
      }
    }
    const left = !f.left;
    const side = (left ? -0.1 : 0.1) * size;
    const [px, pz] = [x + Math.cos(yaw) * side, z - Math.sin(yaw) * side];
    if (Math.hypot(px - f.x, pz - f.z) > 0.15) this.print('players', 'shoe', px, y, pz, yaw + (left ? 0.1 : -0.1), size, left);
    Object.assign(f, { x: px, z: pz, left });
  }

  /** Down from a jump: both feet side by side, a little deeper. */
  land(who: object, x: number, y: number, z: number, yaw: number, size = 1): void {
    for (const side of [-1, 1]) this.print('players', 'shoe', x + Math.cos(yaw) * side * 0.12 * size, y, z - Math.sin(yaw) * side * 0.12 * size, yaw - side * 0.12, size, side < 0, 1.15);
    this.feet.set(who, { x, z, left: true, was: [x, z] });
  }

  /**
   * A villager's foot comes down as the other one passes it (world/villagers.ts), them being at (x, y, z) and going along
   * `yaw`; a dog's paws, two at a time; a cyclist's wheels, each time they move on.
   */
  tread(who: object, kind: 'shoe' | 'paw' | 'bike', x: number, y: number, z: number, yaw: number, size: number, left: boolean): void {
    if (!this.on || !this.near(x, z, kind === 'bike' ? FAR : NEAR)) return;
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const side = left ? -1 : 1;
    if (kind === 'shoe') this.print('people', 'shoe', x - fz * side * 0.095 * size + fx * 0.05, y, z + fx * side * 0.095 * size + fz * 0.05, yaw - side * 0.12, size, left);
    else if (kind === 'paw') {
      for (const [ahead, s] of [[0.24, side], [-0.2, -side]]) this.print('people', 'paw', x + fx * ahead * size - fz * s * 0.06, y, z + fz * ahead * size + fx * s * 0.06, yaw + s * 0.05, size);
    } else this.bike(who, x, y, y, z, yaw, true);
  }

  /** Someone's bike at (x, z), its wheels at the heights `front` and `back`, going along `yaw`. `down`: on its wheels. */
  bike(who: object, x: number, front: number, back: number, z: number, yaw: number, down: boolean): void {
    if (!this.on) return;
    const [fx, fz] = [-Math.sin(yaw) * HALF_BIKE, -Math.cos(yaw) * HALF_BIKE];
    this.roll('bike', who, 0, x + fx, front, z + fz, !down);
    this.roll('bike', who, 1, x - fx, back, z - fz, !down);
  }

  /**
   * A car's four wheels as they touch the ground (world/car.ts): the back ones' tracks, and the front ones' where it turns
   * (straight on they lie under the back ones'). `up`: it is in the air.
   */
  car(who: object, wheels: readonly { x: number; y: number; z: number; mat: string | undefined }[], turning: boolean, up: boolean): void {
    if (!this.on) return;
    for (let i = 0; i < 4; i++) this.roll('tyre', who, i, wheels[i].x, wheels[i].y, wheels[i].z, up || (i < 2 && !turning) || !takesSnow(wheels[i].mat));
  }

  /**
   * Wheel `i` of `who` stands on the ground at (x, y, z) now: its track from where it was, right up to it. `up`: it left the
   * ground, the track breaks off.
   */
  roll(kind: 'tyre' | 'bike', who: object, i: number, x: number, y: number, z: number, up = false): void {
    if (!this.on) return;
    let all = this.wheels.get(who);
    if (!all) this.wheels.set(who, (all = []));
    let w = all[i];
    if (up || !this.near(x, z)) return void (all[i] = null);
    const anew = (from: Wheel | null, run: number, way: number | null): Wheel => ({ x: from ? from.x : x, y: from ? from.y : y, z: from ? from.z : z, run, at: -1, far: 0, way, from: from ? from.tilt : 0, tilt: from ? from.tilt : 0, next: 0 });
    if (!w) return void (all[i] = anew(null, 0, null));
    const [dx, dz] = [x - w.x, z - w.z];
    const d = Math.hypot(dx, dz);
    if (d < 0.04) return;
    if (d > LEAP + w.far || Math.abs(y - w.y) > 0.6 * d + 0.05) return void (all[i] = anew(null, 0, null));
    // Back over its own track, or round a bend: a new piece from where this one ended.
    const way = Math.atan2(-dx, -dz);
    const turned = w.way === null ? 0 : Math.abs(Math.atan2(Math.sin(way - w.way), Math.cos(way - w.way)));
    if (d < w.far - 0.03) return void (all[i] = anew(null, 0, null));
    if (w.at < 0 || this.rolling[w.at] !== w) {
      w.at = this.take('wheels') - this.start.wheels;
      this.rolling[w.at] = w;
    }
    const [mx, my, mz] = [(w.x + x) / 2, (w.y + y) / 2, (w.z + z) / 2];
    let hangs = false;
    if (d >= w.next) {
      if (!w.next) w.from = this.tilt(w.x, w.y, w.z, dx / d, dz / d);
      w.next = d + LOOK;
      w.tilt = this.tilt(x, y, z, dx / d, dz / d);
      hangs = d > LOOK && Math.abs(this.floor(mx, mz, my) - my) > SAG;
    }
    this.lay(this.start.wheels + w.at, kind, mx, my, mz, dx / d, dz / d, d / 2, (y - w.y) / 2, 1, false, w.run / PRINTS[kind].long, 1, this.clock.value, (w.from + w.tilt) / 2);
    w.far = d;
    w.way ??= d > 0.25 ? way : null;
    if (d > PIECE || hangs || (d > 0.3 && turned > BEND)) {
      const { long } = PRINTS[kind];
      w = all[i] = anew(null, (w.run + d) % (long * 64), way);
    }
  }

  /** The prints of whoever walked here before you came, round the eye. */
  private older(trails: Trails): void {
    this.laid = { x: this.eye.x, z: this.eye.z };
    const max = POOLS.older[0];
    if (!this.mesh) this.make();
    let i = this.start.older;
    for (const p of trails.near(this.eye.x, this.eye.z, OLDER, max)) {
      const kind = p.paw ? 'paw' : 'shoe';
      const [fx, fz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
      const half = (PRINTS[kind].long / 2) * p.size;
      if (p.y === undefined) {
        const [a, b] = [this.ground(p.x - fx * half, p.z - fz * half), this.ground(p.x + fx * half, p.z + fz * half)];
        p.y = (a + b) / 2;
        p.rise = Math.abs(a - b) < 0.1 ? (b - a) / 2 : NaN;
      }
      if (Number.isNaN(p.rise)) continue;
      this.lay(i++, kind, p.x, p.y, p.z, fx, fz, half, p.rise!, p.size, p.left, 0, p.deep, NEVER, 0, false);
    }
    for (const end = this.start.older + max; i < end; i++) this.look.setX(i, 0); // the rest of the pool: nothing
    for (const a of [this.at, this.look, this.lie, this.tilts]) {
      a.addUpdateRange(this.start.older * a.itemSize, max * a.itemSize);
      a.needsUpdate = true;
    }
  }

  /** The next place in a pool: the oldest one's. */
  private take(pool: Pool): number {
    if (!this.mesh) this.make();
    const i = this.next[pool];
    this.next[pool] = (i + 1) % POOLS[pool][this.few ? 1 : 0];
    this.pools.value[ROUND.indexOf(pool)].z = this.next[pool];
    if (pool === 'wheels') this.rolling[i] = null;
    return this.start[pool] + i;
  }

  private lay(i: number, kind: PrintKind, x: number, y: number, z: number, fx: number, fz: number, half: number, rise: number, size: number, left: boolean, from: number, deep: number, born: number, tilt: number, send = true): void {
    const { layer, wide, long } = PRINTS[kind];
    this.at.setXYZW(i, x, y + LIFT, z, Math.atan2(-fx, -fz));
    this.look.setXYZW(i, (wide / 2) * size * (left ? -1 : 1), half, layer, born);
    this.lie.setXYZW(i, rise, from, deep, long * size);
    this.tilts.setX(i, tilt);
    if (!send) return;
    for (const a of [this.at, this.look, this.lie, this.tilts]) {
      a.addUpdateRange(i * a.itemSize, a.itemSize);
      a.needsUpdate = true;
    }
  }

  private drop(): void {
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    const m = this.mesh.material as THREE.MeshStandardMaterial;
    (m.userData.map as THREE.Texture).dispose();
    m.dispose();
    this.mesh = null;
    this.feet = new WeakMap();
    this.wheels = new WeakMap();
    this.rolling = [];
    this.laid = { x: Infinity, z: Infinity };
  }

  private make(): void {
    const few = this.few ? 1 : 0;
    let max = 0;
    for (const p of Object.keys(POOLS) as Pool[]) {
      this.start[p] = max;
      this.next[p] = 0;
      max += POOLS[p][few];
    }
    ROUND.forEach((p, k) => this.pools.value[k].set(this.start[p], POOLS[p][few], 0));
    const [w, h] = few ? [64, 128] : [128, 256];
    const map = new THREE.DataArrayTexture(printTiles(w, h) as Uint8Array<ArrayBuffer>, w, h, PRINT_KINDS.length);
    map.wrapT = THREE.RepeatWrapping; // a strip goes on; the others have nothing at their edge
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.anisotropy = few ? 2 : 8;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const pool = (n = 4) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('pAt', (this.at = pool()));
    g.setAttribute('pLook', (this.look = pool()));
    g.setAttribute('pLie', (this.lie = pool()));
    g.setAttribute('pTilt', (this.tilts = pool(1)));
    g.instanceCount = max; // one without a width is nothing
    // What is there already, times what comes out of here.
    const m = new THREE.MeshStandardMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      fog: false, toneMapped: false,
    });
    m.name = 'snow prints';
    m.userData.map = map;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.printMap = { value: map };
      shader.uniforms.printClock = this.clock;
      shader.uniforms.printPools = this.pools;
      shader.uniforms.snowCover = snowCover;
      shader.uniforms.printLamp = { value: lampColour };
      shelterOn(shader);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
        .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
          float pFar = length( mvPosition.xyz );
          gl_Position = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - min( 0.5, ${PULL[0].toFixed(3)} / max( pFar, 0.05 ) + ${PULL[1].toFixed(3)} ) ), 1.0 );`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          float pS = sin( pAt.w ), pC = cos( pAt.w );
          vec3 pWay = vec3( - pS * pLook.y, pLie.x, - pC * pLook.y );
          vec3 pAlong = normalize( pWay );
          vec3 pAcross = vec3( pC, pTilt, - pS );
          vec3 objectNormal = cross( pAcross, pAlong );`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed = pAt.xyz + pAcross * position.x * abs( pLook.x ) + pWay * position.z;
          float pMirror = pLook.x < 0.0 ? -1.0 : 1.0;
          vPrint = vec3( position.x * pMirror * 0.5 + 0.5, pLie.y + ( position.z + 1.0 ) * pLook.y / pLie.w, pLook.z );
          vPrintSize = vec2( abs( pLook.x ) * 2.0, pLie.w );
          vAcross = ( viewMatrix * vec4( normalize( pAcross ) * pMirror, 0.0 ) ).xyz;
          vAlong = ( viewMatrix * vec4( pAlong, 0.0 ) ).xyz;
          vPrintAt = transformed;
          bool pOlder = pLook.w < ${(NEVER / 2).toFixed(1)};
          float pAge = pOlder ? 0.0 : clamp( ( printClock - pLook.w ) / ${FILLS.toFixed(1)}, 0.0, 1.0 );
          float pEnd = pOlder ? ${(OLDER - MOVED).toFixed(1)} : ${FAR.toFixed(1)};
          // The oldest of a pool, whose place is wanted soon, go softly.
          float pLast = 1.0;
          for ( int i = 0; i < 3; i ++ ) {
            float k = float( gl_InstanceID ) - printPools[ i ].x;
            if ( k >= 0.0 && k < printPools[ i ].y ) pLast = smoothstep( 0.0, 0.07, ( mod( k - printPools[ i ].z + printPools[ i ].y, printPools[ i ].y ) + 0.5 ) / printPools[ i ].y );
          }
          vPrintK = pLie.z * pLast * ( 1.0 - pAge * pAge ) * ( 1.0 - smoothstep( pEnd - ${FADE.toFixed(1)}, pEnd, distance( pAt.xyz, cameraPosition ) ) );`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${LIGHT}`)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          printHere = texture( printMap, vPrint );
          printDx = dFdx( vPrint.xy );
          printDy = dFdy( vPrint.xy );
          if ( printHere.a * vPrintK < 0.004 ) discard;
          printFlat = normal;
          printDeep = 0.032 * vPrintK;
          vec2 printLean = ( printHere.rg * 2.0 - 1.0 ) * min( vPrintK, 1.0 );
          printBent = normalize( vAcross * printLean.x + vAlong * printLean.y + normal * sqrt( max( 1.0 - dot( printLean, printLean ), 0.02 ) ) );`)
        .replace('#include <opaque_fragment>', /* glsl */ `
          vec3 printSky = reflectedLight.indirectDiffuse + iblIrradiance;
          float printIn = printHere.b * min( vPrintK, 1.0 );
          // A street lamp near by: what the print's lean takes of its light more or less than flat snow (world/lampLight.ts has that in the sky's).
          float printGain = 0.0;
          for ( int i = 0; i < ${SLOTS}; i ++ ) {
            if ( lampSpots[ i ].w <= 0.0 ) break;
            vec3 toLamp = lampSpots[ i ].xyz - vPrintAt;
            float d2 = dot( toLamp, toLamp );
            if ( d2 > ${(REACH * REACH).toFixed(1)} ) continue;
            vec3 way = ( viewMatrix * vec4( toLamp * inversesqrt( d2 ), 0.0 ) ).xyz;
            float fade = 1.0 - d2 * d2 * ${(1 / REACH ** 4).toExponential(4)};
            printGain += ( max( dot( printBent, way ), 0.0 ) * ( 1.0 - printShade( way ) ) - max( dot( printFlat, way ), 0.0 ) ) * lampSpots[ i ].w * fade * fade / ( d2 + 1.0 );
          }
          vec3 printLit = max( reflectedLight.directDiffuse + printSky * ( 1.0 - 0.42 * printIn ) + printLamp * printGain, vec3( 0.0 ) ) / max( reflectedLight.directSpecular + printSky, vec3( 1e-4 ) );
          // Pressed snow is a little darker and bluer; where it lies thin, the wet ground shows in the print.
          printLit *= mix( vec3( 1.0 ), vec3( 0.88, 0.915, 0.96 ), printIn ) * ( 1.0 - 0.5 * printIn * ( 1.0 - smoothstep( 0.3, 0.75, snowCover ) ) );
          float printThere = printHere.a * min( vPrintK * 3.0, 1.0 ) * smoothstep( ${LEAST.toFixed(2)}, ${(LEAST + 0.16).toFixed(2)}, snowCover ) * ( 1.0 - shelterOver( vPrintAt ).y );
          gl_FragColor = vec4( mix( vec3( 1.0 ), min( printLit, vec3( 1.7 ) ), printThere ), 1.0 );`);
    };
    m.customProgramCacheKey = () => 'snow prints';
    const mesh = (this.mesh = new THREE.Mesh(g, m));
    mesh.name = 'snow prints';
    mesh.frustumCulled = false; // they lie all over; one small draw call
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.userData.ignoreRay = true;
    mesh.raycast = () => {};
    mesh.visible = false;
    this.holder.add(mesh);
    void this.prepare(mesh).then(() => (mesh.visible = true));
  }
}

/** A figure's feet: left and right, each its ankle and its toes' joint. Looked up once. */
const known = new WeakMap<THREE.Object3D, [THREE.Object3D, THREE.Object3D][] | null>();
function bonesOf(root: THREE.Object3D): [THREE.Object3D, THREE.Object3D][] | null {
  let found = known.get(root);
  if (found && found.every(([a]) => inside(a, root))) return found;
  const at: Record<string, THREE.Object3D> = {};
  root.traverse((o) => {
    const name = /(Foot|Toe)(L|R)$/.exec(o.name)?.[0];
    if (name) at[name] ??= o;
  });
  found = at.FootL && at.ToeL && at.FootR && at.ToeR ? [[at.FootL, at.ToeL], [at.FootR, at.ToeR]] : null;
  known.set(root, found);
  return found;
}
/** Still part of that figure (a new look makes a new one in the same root). */
function inside(o: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === root) return true;
  return false;
}
