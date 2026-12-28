import * as THREE from 'three';
import { anyPaint, GUN_PAINT, onPaintball, paintball } from '../paintball';
import { sound } from '../sound';
import { windAt } from './wind';
import { Decals } from './decals';
import { Particles, type Spawn } from './particles';
import { Splashes } from './splashes';
import { splatSound, Splats, type Paint } from './splats';
import { flashSheet, glowDot, HOLE, PARTICLE } from './sprites';
import { waterLevel } from './water';
import { drawn } from './rayShown';
import { LaserBeams } from './laserBeam';
import { mood } from './mood';

/**
 * Impact bursts that depend on what was hit: dust and chips from plaster and
 * brick, sparks from metal, splinters from wood, chips from tiles, earth from
 * grass, a spout from water. Also the rocket's smoke trail and its explosion (a flash, a fireball,
 * rolling smoke, debris, embers, a ring of dust and a scorch mark), muzzle
 * flashes, shell casings and the puff where a player is hit. All particles
 * come from the shared pools in particles.ts. (Bullet tracers were removed at
 * Yoshi's request: with several players shooting they filled the screen.)
 *
 * In paintball (paintball.ts) the same calls draw paint instead (splats.ts):
 * your paintballs fly and splat where they land, figures get paint on them,
 * the cannon fires a big paint ball and a blast is a burst of colours. No
 * flashes, fire, smoke, casings, bullet holes or blood.
 */

/** Where a paintball's paint sticks on a figure: its body part (`on`), not the hit box round it; `scale` is the figure's size. */
export interface Spot {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  on: THREE.Object3D;
  scale: number;
}

const UP = new THREE.Vector3(0, 1, 0);

type Kind = 'dust' | 'sparks' | 'wood' | 'earth' | 'chips' | 'fur' | 'cloth';

const KIND: Record<string, Kind> = {
  steel: 'sparks', rail: 'sparks', alu: 'sparks', alu_out: 'sparks', alu_in: 'sparks', brass: 'sparks', champagne: 'sparks', mirror: 'sparks', black_glass: 'sparks',
  oak: 'wood', walnut: 'wood', floor_wood: 'wood', stair: 'wood', cladding: 'wood', old_wood: 'wood',
  grass: 'earth', hedge: 'earth', nb_hedge: 'earth', cat: 'fur', cloth: 'cloth', curtain: 'cloth', nb_roof: 'chips', fence: 'sparks',
  floor_tile: 'chips', terrazzo: 'chips', ceramic: 'chips', rust_tile: 'chips', pink_tile: 'chips', microcement: 'chips', floor_bath: 'chips', stone: 'chips', old_floor: 'chips',
};

/** No mark stays on these: they move, or give way. */
const UNMARKED = new Set(['cat', 'cloth', 'curtain']);
/** Nor on the loose things (world/looseProps.ts): the hole would hang in the air once a bin has rolled off. */
const marked = (material: string, on?: THREE.Object3D) => !UNMARKED.has(material) && !on?.name.startsWith('loose-');

/** Dust colour per surface (brick and plaster dust differ); others fall back to pale plaster. */
const DUST: Record<string, string> = {
  brick: '#d9cbb0', claustra: '#d9cbb0', nb_wall: '#b88468', old_brick: '#e6dccb', concrete: '#c9c4ba', road: '#cfcac0', terrace: '#c9c4ba', paving: '#c9c4ba',
  bluestone: '#5d6369', pave_light: '#d6d2ca', pave_warm: '#d2c6b4', pave_grey: '#b4b2ac', gravel: '#cdbfa6', track: '#a8916f', pool_water: '#3e9fbe', pole: '#bdb9b1',
  straw: '#b7a069', terracotta: '#b0684a', field_soil: '#b39a78', field_dark: '#7d644c', bed_soil: '#6b543d', field_crop: '#7f8458', forest: '#5d5640',
  nb_red: '#b06a52', nb_brown: '#8e6450', nb_yellow: '#cdb48e', nb_white: '#e6e0d4', nb_grey: '#a39c93', nb_dark: '#4b4a49', kerb: '#d0ccc4',
};

const color = (c: string) => new THREE.Color(c);
/** The colour of the dust that comes off a surface (a stone thrown at it: world/hurler.ts), and whether that is earth or leaves. */
export const dustOf = (material: string): { colour: string; earth: boolean } => (KIND[material] === 'earth' ? { colour: '#8a7b5c', earth: true } : { colour: DUST[material] ?? '#ddd6ca', earth: false });
/** Dry earth kicked up by a hoof (hoofDust). */
const HOOF_DUST = color('#b4a284');
/** The laser rifle's light: a cold cyan (its core is drawn nearly white). */
const LASER = new THREE.Color('#3fc6ff');

interface Rocket {
  mesh: THREE.Group;
  from: THREE.Vector3;
  dir: THREE.Vector3;
  length: number;
  travelled: number;
  speed: number;
  onArrive?: () => void;
  /** The paint cannon's ball: drops of paint behind it instead of fire and smoke */
  paint: boolean;
}

interface Casing {
  i: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  life: number;
  bounces: number;
  len: number;
  r: number;
  shell: boolean;
}

/** Casing sizes in metres (length, radius) and whether it is a plastic shotgun shell. */
const CASING: Record<string, { len: number; r: number; shell?: boolean }> = {
  pistol: { len: 0.019, r: 0.0048 },
  rifle: { len: 0.045, r: 0.0055 },
  shotgun: { len: 0.065, r: 0.0105, shell: true },
  sniper: { len: 0.07, r: 0.0065 },
};

/** Where a casing leaves each gun, from its grip (m: right, up, back; the barrel is along -z), on a gun someone holds. */
const PORT: Record<string, [number, number, number]> = {
  pistol: [0.014, 0.037, -0.05], rifle: [0.017, 0.05, -0.035], shotgun: [0.02, 0.048, -0.085], sniper: [0.019, 0.05, -0.035],
};
/** Casings lying about at once; on Low a few (few pixels each, but a draw and a sound each). */
const CASINGS = 40;
const CASINGS_LOW = 8;

let flashTexture: THREE.CanvasTexture | null = null;
const flashMats: THREE.MeshBasicMaterial[] = [];
/** The flash's planes by size, shared by every flash of that size (every figure carries one per gun): never disposed */
const flashPlanes = new Map<number, { star: THREE.PlaneGeometry; side: THREE.PlaneGeometry }>();
// A paint gun has no flash: every muzzle flash (yours and the others') shares these materials, so hiding them hides all.
onPaintball((on) => flashMats.forEach((m) => (m.visible = !on)));

/**
 * A muzzle flash: a ball of burning gas facing down the barrel, two crossed flames along it and a soft glow round it,
 * `size` metres long. Hidden until `fire()`, which gives each shot its own turn and size. `fire(false)`, for quick shots:
 * a smaller flame without the glow, which fills half the picture seen from behind the gun (world/shotLight.ts).
 * The barrel points along -z.
 */
export function muzzleFlash(size: number): THREE.Group & { fire(glows?: boolean): void } {
  flashTexture ??= flashSheet();
  if (!flashMats.length) {
    // Brighter than white: the flash lights up past the tone curve, like a real one.
    for (const u0 of [0, 0.5]) {
      const map = flashTexture.clone();
      map.repeat.set(0.5, 1);
      map.offset.set(u0, 0);
      flashMats.push(new THREE.MeshBasicMaterial({ map, color: new THREE.Color(3.2, 2.6, 1.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, visible: !paintball.on }));
    }
  }
  if (flashMats.length < 3) flashMats.push(new THREE.MeshBasicMaterial({ map: glowDot(), color: new THREE.Color(0.75, 0.36, 0.13), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
  const group = new THREE.Group() as THREE.Group & { fire(glows?: boolean): void };
  let planes = flashPlanes.get(size);
  if (!planes) {
    planes = { star: new THREE.PlaneGeometry(size * 0.75, size * 0.75), side: new THREE.PlaneGeometry(size, size * 0.5).translate(size / 2, 0, 0).rotateY(Math.PI / 2) }; // the flames from the muzzle forwards
    planes.star.userData.shared = planes.side.userData.shared = true; // a figure's dispose leaves them (net/avatars.ts remove)
    flashPlanes.set(size, planes);
  }
  const star = new THREE.Mesh(planes.star, flashMats[0]);
  const side = planes.side;
  const flames = [0, Math.PI / 2].map((roll) => {
    const m = new THREE.Mesh(side, flashMats[1]);
    m.rotation.z = roll;
    return m;
  });
  const turn = new THREE.Group();
  // The glow: the same plane, wider, just ahead of the star.
  const glow = new THREE.Mesh(planes.star, flashMats[2]);
  glow.scale.setScalar(3.4);
  glow.position.z = -size * 0.12;
  turn.add(star, glow, ...flames);
  group.add(turn);
  group.traverse((o) => {
    o.userData.ignoreRay = true;
    o.castShadow = false;
  });
  group.visible = false;
  group.fire = (glows = true) => {
    glow.visible = glows;
    turn.rotation.z = Math.random() * Math.PI * 2;
    const s = (0.75 + Math.random() * 0.5) * (glows ? 1 : 0.75);
    turn.scale.set(s, s, 0.8 + Math.random() * 0.5);
    star.rotation.z = Math.random() * Math.PI * 2;
  };
  return group;
}

export class Effects {
  readonly particles = new Particles();
  readonly splats: Splats;
  /** Drops and rings on the ponds and ditches (world/splashes.ts) */
  readonly splashes: Splashes;
  /** The laser rifle's beams (world/laserBeam.ts) */
  readonly beams: LaserBeams;
  private group = new THREE.Group();
  private rockets: Rocket[] = [];
  private rocketBody = new THREE.CylinderGeometry(0.045, 0.045, 0.55, 8).rotateX(Math.PI / 2);
  private rocketMat = new THREE.MeshStandardMaterial({ color: '#4a4d3a', roughness: 0.7 });
  private paintBall = new THREE.SphereGeometry(0.13, 14, 10);
  private paintMat = new THREE.MeshStandardMaterial({ color: GUN_PAINT.bazooka, roughness: 0.25 });
  private casings: Casing[] = [];
  private casingMesh: THREE.InstancedMesh;
  private nextCasing = 0;
  private s: Spawn = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 0.1, size1: 0.1,
    c0: new THREE.Color(), c1: new THREE.Color(), alpha: 1, cell: 0, drag: 0, gravity: 0, spin: 0, stretch: 0,
  };
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private ray = new THREE.Raycaster();

  constructor(
    private scene: THREE.Scene,
    private decals: Decals,
    /** Height of the ground or floor under (x, z), looking down from y */
    private groundAt: (x: number, z: number, y: number) => number,
  ) {
    scene.add(this.group, this.particles.group);
    this.splats = new Splats(scene);
    this.splashes = new Splashes(scene, this.particles);
    this.beams = new LaserBeams(scene);
    // Rays from a paint blast also meet sprites (name tags, health bars), which three.js only tests with a camera; they are no wall anyway.
    this.ray.camera = new THREE.PerspectiveCamera();
    // Casings: one instanced cylinder (brass, or red for shotgun shells), lying along x.
    const geo = new THREE.CylinderGeometry(1, 1, 1, 8).rotateZ(Math.PI / 2);
    this.casingMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.9, roughness: 0.3 }), CASINGS);
    this.casingMesh.setColorAt(0, new THREE.Color('#c9a35c')); // colours per casing from the start
    this.casingMesh.count = 0;
    this.casingMesh.frustumCulled = false;
    this.casingMesh.userData.ignoreRay = true;
    this.casingMesh.raycast = () => {};
    this.group.add(this.casingMesh);
  }

  /** Set the shared spawn record for the next particles. */
  private at(p: THREE.Vector3): Spawn {
    const s = this.s;
    s.x = p.x;
    s.y = p.y;
    s.z = p.z;
    s.spin = 0;
    s.stretch = 0;
    s.ground = undefined;
    s.torn = false;
    s.drag = 0;
    s.gravity = 0;
    return s;
  }

  /** `n` particles thrown out around `normal`: speed and how wide the cone is (0 straight out, 1 any way). */
  private throw(p: THREE.Vector3, normal: THREE.Vector3, n: number, speed: number, cone: number, set: (s: Spawn, k: number) => void, add = false): void {
    for (let k = 0; k < n; k++) {
      const s = this.at(p);
      const v = speed * (0.4 + Math.random() * 0.8);
      s.vx = (normal.x + (Math.random() - 0.5) * 2 * cone) * v;
      s.vy = (normal.y + (Math.random() - 0.5) * 2 * cone) * v;
      s.vz = (normal.z + (Math.random() - 0.5) * 2 * cone) * v;
      set(s, k);
      this.particles.spawn(s, add);
    }
  }

  /** A bullet hit a surface: a hole with the surface's look, and a burst of what it is made of. */
  /** `size`: the hole's, of the usual one (a shotgun pellet's is small, a sniper's bullet's large). */
  impact(point: THREE.Vector3, normal: THREE.Vector3, material: string, on?: THREE.Object3D, size = 1): void {
    if (material === 'water') return this.splashes.shot(point); // a pond or ditch: a spout and a ring, no hole
    if (marked(material, on)) this.decals.add(point, normal, Decals.look(material), (Decals.look(material) === HOLE.earth ? 0.1 : 0.08) * size, on);
    const kind = KIND[material] ?? 'dust';
    const dust = color(DUST[material] ?? '#ddd6ca');
    const p = point.clone().addScaledVector(normal, 0.02);
    const puffs = (n: number, c: THREE.Color, size: number, alpha = 0.55) =>
      this.throw(p, normal, n, 0.8, 0.5, (s) => {
        Object.assign(s, { life: 0.7 + Math.random() * 0.6, size0: size * 0.3, size1: size, alpha, cell: PARTICLE.puff, drag: 3, gravity: -0.1, spin: (Math.random() - 0.5) * 2 });
        s.c0.copy(c);
        s.c1.copy(c).multiplyScalar(0.85);
      });
    const debris = (n: number, c: THREE.Color, size: number, speed: number) =>
      this.throw(p, normal, n, speed, 0.7, (s) => {
        Object.assign(s, { life: 0.5 + Math.random() * 0.4, size0: size, size1: size * 0.8, alpha: 1, cell: PARTICLE.chip, drag: 0.5, gravity: 9.8, spin: (Math.random() - 0.5) * 30 });
        s.c0.copy(c);
        s.c1.copy(c);
      });
    switch (kind) {
      case 'sparks':
        this.throw(p, normal, 12, 5, 0.8, (s) => {
          Object.assign(s, { life: 0.15 + Math.random() * 0.25, size0: 0.012, size1: 0.006, alpha: 1, cell: PARTICLE.glow, gravity: 9.8, stretch: 0.06 });
          s.c0.setRGB(4, 2.6, 1);
          s.c1.setRGB(2.5, 0.6, 0.1);
        }, true);
        this.throw(p, normal, 1, 0, 0, (s) => {
          Object.assign(s, { life: 0.06, size0: 0.15, size1: 0.1, alpha: 1, cell: PARTICLE.glow });
          s.c0.setRGB(3, 2.4, 1.6);
          s.c1.copy(s.c0);
        }, true);
        puffs(2, color('#b8b8b8'), 0.25, 0.35);
        break;
      case 'wood':
        debris(9, color('#a87a4c'), 0.02, 2.2);
        puffs(3, color('#c8a982'), 0.25, 0.4);
        break;
      case 'earth':
        debris(9, color('#4a3d28'), 0.03, 2);
        puffs(4, color('#8a7b5c'), 0.35, 0.5);
        break;
      case 'chips':
        debris(10, color('#f2efe9'), 0.016, 2.6);
        puffs(3, color('#e6e2da'), 0.22, 0.4);
        break;
      case 'fur':
        // A cartoon puff of fur, no blood.
        puffs(8, color('#e8b070'), 0.3, 0.7);
        this.throw(p, normal, 6, 1, 1, (s) => {
          Object.assign(s, { life: 1 + Math.random() * 0.5, size0: 0.05, size1: 0.04, alpha: 0.9, cell: PARTICLE.wisp, drag: 2.5, gravity: 0.6, spin: 3 });
          s.c0.set('#f0c080');
          s.c1.set('#d89850');
        });
        break;
      case 'cloth':
        puffs(4, color('#8d8b86'), 0.18, 0.35); // the dust in it
        break;
      default:
        debris(7, dust.clone().multiplyScalar(0.8), 0.016, 2.4);
        puffs(6, dust, 0.32);
    }
  }

  /** One soft puff or chip at `p` moving at `v`, from colour `c0` to `c1` (world/wheelFx.ts: what a car's tyres throw up). */
  drift(p: THREE.Vector3, v: THREE.Vector3, c0: THREE.Color, c1: THREE.Color, set: Pick<Spawn, 'life' | 'size0' | 'size1' | 'alpha' | 'cell' | 'drag' | 'gravity' | 'spin' | 'ground'>): void {
    const s = this.at(p);
    s.vx = v.x;
    s.vy = v.y;
    s.vz = v.z;
    Object.assign(s, set);
    s.c0.copy(c0);
    s.c1.copy(c1);
    this.particles.spawn(s, false);
  }

  /** A hoof at a gallop on dry ground (world/horseFeel.ts): `n` low puffs of dry earth, thrown back and out, slow to settle. */
  hoofDust(at: THREE.Vector3, n: number): void {
    this.throw(at, UP, n, 0.9, 1, (s) => {
      Object.assign(s, { ground: at.y - 0.05, life: 0.9 + Math.random() * 0.7, size0: 0.25, size1: 0.95, alpha: 0.3, cell: PARTICLE.puff, drag: 2.5, gravity: -0.05, spin: (Math.random() - 0.5) * 1.5 });
      s.vy *= 0.35;
      s.c0.copy(HOOF_DUST);
      s.c1.copy(HOOF_DUST).multiplyScalar(0.9);
    });
  }

  /** Down from a height on `material`, `hard` 0..1 (shared/falls.mjs): a low ring of its dust, powder on snow; on wet ground hardly any. */
  landed(at: THREE.Vector3, material: string | undefined, hard: number): void {
    const snow = mood.snow > 0.4;
    const kind = KIND[material ?? 'grass'] ?? 'dust';
    const dust = color(snow ? '#eef2f6' : material ? DUST[material] ?? (kind === 'earth' ? '#8d7c5e' : '#cfc8bc') : '#a08d6b');
    const dry = snow ? 1 : 1 - 0.85 * Math.min(1, mood.wet * 1.4);
    const n = Math.round((7 + 15 * hard) * (snow ? 1.3 : dry));
    const turn = Math.random() * 6.283;
    for (let k = 0; k < n; k++) {
      const s = this.at(at);
      const a = turn + ((k + Math.random() * 0.6) / n) * 6.283;
      const v = (1.1 + 1.6 * hard) * (0.55 + 0.6 * Math.random());
      s.x += Math.cos(a) * 0.16;
      s.y += 0.04;
      s.z += Math.sin(a) * 0.16;
      s.vx = Math.cos(a) * v;
      s.vy = 0.12 + 0.3 * Math.random();
      s.vz = Math.sin(a) * v;
      Object.assign(s, { ground: at.y - 0.03, life: 0.7 + 0.8 * Math.random(), size0: 0.12, size1: 0.45 + 0.5 * hard, alpha: 0.2 + 0.14 * hard, cell: PARTICLE.puff, drag: 2.6, gravity: -0.04, spin: (Math.random() - 0.5) * 1.6 });
      s.c0.copy(dust);
      s.c1.copy(dust).multiplyScalar(0.92);
      this.particles.spawn(s, false);
    }
  }

  /** One of your shots hit a surface: a hole and a burst (impact), or in paintball a splat where the paintball lands. */
  shot(point: THREE.Vector3, normal: THREE.Vector3, material: string, on?: THREE.Object3D, size = 1): void {
    if (!paintball.on || material === 'water') return this.impact(point, normal, material, on, size); // paint sinks
    this.splats.landing(point, (paint, dir) => {
      if (marked(material, on)) this.splats.add(point, normal, paint.color, paint.size, on, dir);
      this.splash(point, normal, paint.color, paint.size);
      splatSound(point);
    });
  }

  /** The paintball for one pellet of your shot, from the gun to where it hit (paintball only). */
  paintShot(from: THREE.Vector3, to: THREE.Vector3, paint: Paint): void {
    this.splats.ball(from, to, paint);
  }

  /** A cat, clown or strongman hit: a cartoon puff, or in paintball a splash and paint on them (`spot`). */
  puff(point: THREE.Vector3, spot?: Spot): void {
    if (paintball.on) this.painted(point, spot);
    else this.impact(point, UP, 'cat');
  }

  /**
   * A zombie hit (world/zombies.ts) by a shot going `way`: dry dust out of its clothes (`dust`), no blood (that is world/blood.ts, for 16 and older); in paintball
   * a splash where the paintball lands (the zombie paints its own spot on itself).
   */
  zombieHit(point: THREE.Vector3, way?: THREE.Vector3): void {
    if (paintball.on) return this.painted(point);
    this.dust(point, way);
  }

  /**
   * Dust a shot going `way` knocks out of someone's clothes at `point`: back to where it came from, and a few crumbs of earth
   * that fall. Over in a third of a second: what hung there longer read as a stain on whoever it was, once they went on.
   */
  private dust(point: THREE.Vector3, way?: THREE.Vector3): void {
    const back = way ? new THREE.Vector3(-way.x, 0.25 - way.y, -way.z) : UP;
    this.throw(point.clone(), back, 4, 1.7, 0.5, (s) => {
      Object.assign(s, { life: 0.2 + Math.random() * 0.15, size0: 0.05, size1: 0.2, alpha: 0.4, cell: PARTICLE.puff, drag: 5, gravity: 0.4, spin: (Math.random() - 0.5) * 3 });
      s.c0.set('#b9ae99');
      s.c1.set('#958a76');
    });
    this.throw(point.clone(), back, 5, 1.6, 0.8, (s) => {
      Object.assign(s, { life: 0.3 + Math.random() * 0.25, size0: 0.014, size1: 0.01, alpha: 1, cell: PARTICLE.chip, drag: 0.5, gravity: 9.8, spin: (Math.random() - 0.5) * 30 });
      s.c0.set('#75695a');
      s.c1.set('#5f5548');
    });
  }

  /**
   * A shot or a swipe that went `way` into someone, with blood on (world/blood.ts: the evening's part for sixteen and older
   * and its tick; never in paintball): a few dark red drops on along the way and a little back, over in half a second.
   */
  blood(point: THREE.Vector3, way: THREE.Vector3): void {
    if (paintball.on) return;
    const p = point.clone();
    this.throw(p, way, 2, 1.3, 0.3, (s) => {
      Object.assign(s, { life: 0.14 + Math.random() * 0.1, size0: 0.05, size1: 0.2, alpha: 0.42, cell: PARTICLE.puff, drag: 6, gravity: 1, spin: (Math.random() - 0.5) * 3 });
      s.c0.set('#5c0d09');
      s.c1.set('#3a0906');
    });
    const drops = (dir: THREE.Vector3, n: number, speed: number) => this.throw(p, dir, n, speed, 0.45, (s) => {
      Object.assign(s, { life: 0.28 + Math.random() * 0.25, size0: 0.02, size1: 0.012, alpha: 1, cell: PARTICLE.glow, drag: 0.8, gravity: 9.8 });
      s.c0.set('#6a0f0a');
      s.c1.set('#470a06');
    });
    drops(way, 9, 3.4);
    drops(new THREE.Vector3(-way.x, 0.3 - way.y, -way.z), 4, 1.6);
  }

  /** A row of stakes worn through by the zombies (world/rewards.ts): splinters and a little dust where a stake stood. */
  splinters(point: THREE.Vector3): void {
    this.throw(point.clone(), UP, 7, 2.2, 0.9, (s) => {
      Object.assign(s, { life: 0.6 + Math.random() * 0.5, size0: 0.03, size1: 0.025, alpha: 1, cell: PARTICLE.chip, drag: 0.5, gravity: 9.8, spin: (Math.random() - 0.5) * 30 });
      s.c0.set('#a87a4c');
      s.c1.set('#8a6238');
    });
    this.throw(point.clone(), UP, 2, 0.5, 0.6, (s) => {
      Object.assign(s, { life: 0.7 + Math.random() * 0.5, size0: 0.1, size1: 0.4, alpha: 0.4, cell: PARTICLE.puff, drag: 3, gravity: -0.1, spin: (Math.random() - 0.5) * 2 });
      s.c0.set('#c8a982');
      s.c1.set('#b09070');
    });
  }

  /** A zombie beaten in paintball: it vanishes in a big puff of paint. */
  vanish(point: THREE.Vector3): void {
    const c = new THREE.Color(anyPaint());
    this.throw(point.clone(), UP, 10, 1.6, 1, (s) => {
      Object.assign(s, { life: 0.45 + Math.random() * 0.35, size0: 0.25, size1: 1.1, alpha: 0.8, cell: PARTICLE.puff, drag: 4, gravity: -0.4, spin: (Math.random() - 0.5) * 3 });
      s.c0.copy(c);
      s.c1.set(anyPaint());
    });
    this.splash(point, UP, c, 0.6);
    splatSound(point);
  }

  /** Paint where a paintball hit a figure, once it gets there: a splash, its sound and a blob on the body part. */
  private painted(point: THREE.Vector3, spot?: Spot): void {
    this.splats.landing(point, (paint, dir) => {
      this.splash(point, dir.clone().negate(), paint.color, paint.size);
      // Big enough to see on a player, not a sheet of paint on a giant: it grows with the root of the figure's size.
      if (spot) this.splats.stick(spot.point, spot.normal, spot.on, paint.color, Math.min(0.32, paint.size * 0.62) * Math.sqrt(spot.scale));
      splatSound(point);
    });
  }

  /** Drops of paint thrown off a splat, and a quick spray, `size` the splat's (m). */
  splash(point: THREE.Vector3, normal: THREE.Vector3, c: THREE.Color, size: number): void {
    const p = this.v.copy(point).addScaledVector(normal, 0.03).clone();
    this.throw(p, normal, 1, 0, 0, (s) => {
      Object.assign(s, { life: 0.2, size0: size * 0.4, size1: size * 1.3, alpha: 0.7, cell: PARTICLE.puff, drag: 6 });
      s.c0.copy(c);
      s.c1.copy(c);
    });
    this.throw(p, normal, Math.round(6 + size * 20), 2.6, 0.9, (s) => {
      Object.assign(s, { life: 0.35 + Math.random() * 0.35, size0: 0.02 + size * 0.06, size1: 0.015, alpha: 1, cell: PARTICLE.glow, drag: 1, gravity: 9.8 });
      s.c0.copy(c);
      s.c1.copy(c).multiplyScalar(0.8);
    });
  }

  /**
   * Where a bullet going `way` hit a player: the same dust, no blood here either (a dark red mist hung in the air beside
   * them; for 16 and older: world/blood.ts); in paintball a splash and a blob of paint on them (`spot`).
   */
  hit(point: THREE.Vector3, spot?: Spot, way?: THREE.Vector3): void {
    if (paintball.on) return this.painted(point, spot);
    this.dust(way ? point.clone().addScaledVector(way, 0.1) : point, way); // what a shot meets is a little wider than the figure
  }

  /**
   * A bullet you can see fly: a short bright streak from `from` to `to`, faster than the eye follows
   * but slow enough to show which way the fire goes. Nothing for a shot at something close by.
   */
  tracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const d = this.v.copy(to).sub(from);
    const len = d.length();
    if (len < 8) return;
    const speed = 280;
    d.multiplyScalar(speed / len);
    const s = this.at(from);
    s.vx = d.x;
    s.vy = d.y;
    s.vz = d.z;
    Object.assign(s, { life: len / speed, size0: 0.03, size1: 0.03, alpha: 0.9, cell: PARTICLE.glow, stretch: 0.02 });
    s.c0.set('#ffe6a8');
    s.c1.set('#ffb25a');
    this.particles.spawn(s, true);
  }

  /** The sniper rifle's bullet on its way: the stretch it went this frame, as a bright streak that is gone the next. */
  bullet(from: THREE.Vector3, to: THREE.Vector3, dt: number): void {
    const life = Math.max(0.016, dt);
    const s = this.at(from);
    s.vx = (to.x - from.x) / life;
    s.vy = (to.y - from.y) / life;
    s.vz = (to.z - from.z) / life;
    Object.assign(s, { life, size0: 0.035, size1: 0.035, alpha: 0.9, cell: PARTICLE.glow, stretch: 0.012 });
    s.c0.set('#fff0c4');
    s.c1.set('#ffc070');
    this.particles.spawn(s, true);
  }

  /**
   * A laser rifle's shot (weapon.ts): its beam from the emitter `from` to where it ended, `to`, a glow at the
   * emitter, and, when it ended on a surface (`hit`), what the heat does there (laserHit). In paintball the
   * "light tagger": a beam in `paint` (the team's or the gun's colour) and a glow of it where it lands, no scorch.
   * `own`: from the gun in your own hands, drawn small and close to your eye: its emitter's glow as small.
   */
  laser(from: THREE.Vector3, to: THREE.Vector3, hit?: { normal: THREE.Vector3; material: string; on?: THREE.Object3D }, paint?: string, own = false): void {
    const c = paintball.on ? color(paint ?? GUN_PAINT.laser) : LASER;
    this.beams.fire(from, to, c);
    const k = own ? 0.12 : 1;
    this.throw(from, UP, 1, 0, 0, (s) => {
      Object.assign(s, { life: 0.07, size0: 0.09 * k, size1: 0.05 * k, alpha: 1, cell: PARTICLE.glow });
      s.c0.copy(c).multiplyScalar(2.2);
      s.c1.copy(c);
    }, true);
    if (hit) this.laserHit(to, hit.normal, hit.material, hit.on, c);
  }

  /**
   * Where a laser's beam ended on a surface: a white-hot flash, then a small scorch mark with a spot on it that
   * glows orange and cools to dark red over a second or so, a thread of smoke, sparks off metal, a few embers off
   * anything else; on water a hiss of steam and a ring, no mark; in the rain a puff of steam off the hot spot too.
   * In paintball a glow in the beam's colour that fades, and nothing else.
   */
  laserHit(point: THREE.Vector3, normal: THREE.Vector3, material: string, on?: THREE.Object3D, c: THREE.Color = LASER): void {
    const p = point.clone().addScaledVector(normal, 0.012);
    if (paintball.on) {
      this.throw(p, normal, 1, 0, 0, (s) => {
        Object.assign(s, { life: 0.55, size0: 0.16, size1: 0.1, alpha: 1, cell: PARTICLE.glow });
        s.c0.copy(c).multiplyScalar(2.2);
        s.c1.copy(c).multiplyScalar(0.3);
      }, true);
      this.throw(p, normal, 6, 1.4, 0.8, (s) => {
        Object.assign(s, { life: 0.3 + Math.random() * 0.25, size0: 0.03, size1: 0.01, alpha: 1, cell: PARTICLE.glow, drag: 2 });
        s.c0.copy(c).multiplyScalar(1.8);
        s.c1.copy(c);
      }, true);
      return;
    }
    const steam = (n: number, size: number, alpha: number) =>
      this.throw(p, UP, n, 0.5, 0.4, (s) => {
        Object.assign(s, { life: 0.9 + Math.random() * 0.6, size0: size * 0.3, size1: size, alpha, cell: PARTICLE.wisp, drag: 2.5, gravity: -0.6, spin: (Math.random() - 0.5) * 2 });
        s.c0.set('#f2f4f6');
        s.c1.set('#dfe3e6');
      });
    if (material === 'water') {
      steam(7, 0.55, 0.42);
      this.splashes.ring(point.x, point.y, point.z, 0.35, 1, 0.3);
      return;
    }
    if (marked(material, on)) this.decals.add(point, normal, HOLE.scorch, 0.07, on);
    // The flash where the beam struck, then the hot spot cooling.
    this.throw(p, normal, 1, 0, 0, (s) => {
      Object.assign(s, { life: 0.06, size0: 0.2, size1: 0.12, alpha: 1, cell: PARTICLE.glow });
      s.c0.copy(c).multiplyScalar(2.4);
      s.c1.copy(c);
    }, true);
    this.throw(p, normal, 1, 0, 0, (s) => {
      Object.assign(s, { life: 1.3 + Math.random() * 0.4, size0: 0.055, size1: 0.035, alpha: 1, cell: PARTICLE.glow });
      s.c0.setRGB(2.6, 1.0, 0.25);
      s.c1.setRGB(0.3, 0.035, 0.0);
    }, true);
    if ((KIND[material] ?? 'dust') === 'sparks') {
      this.throw(p, normal, 10, 4.5, 0.8, (s) => {
        Object.assign(s, { life: 0.15 + Math.random() * 0.25, size0: 0.011, size1: 0.005, alpha: 1, cell: PARTICLE.glow, gravity: 9.8, stretch: 0.06 });
        s.c0.setRGB(3.6, 2.6, 1.4);
        s.c1.setRGB(2.2, 0.6, 0.1);
      }, true);
    } else {
      this.throw(p, normal, 4, 1.6, 0.7, (s) => {
        Object.assign(s, { life: 0.3 + Math.random() * 0.35, size0: 0.012, size1: 0.006, alpha: 1, cell: PARTICLE.glow, gravity: 6, drag: 1 });
        s.c0.setRGB(3, 1.3, 0.3);
        s.c1.setRGB(1.2, 0.2, 0.0);
      }, true);
    }
    this.throw(p, UP, 1, 0.3, 0.3, (s) => {
      Object.assign(s, { life: 1 + Math.random() * 0.5, size0: 0.04, size1: 0.22, alpha: 0.2, cell: PARTICLE.wisp, drag: 2, gravity: -0.4, spin: 1 });
      s.c0.set('#9a9894');
      s.c1.set('#c4c2bc');
    });
    if (mood.wet > 0.35) steam(3, 0.3, 0.28); // rain on the hot spot
  }

  /** A laser's beam went through a pane: a hot spot glows on the glass a moment, no crack. */
  laserPane(point: THREE.Vector3): void {
    if (paintball.on) return;
    this.throw(point, UP, 1, 0, 0, (s) => {
      Object.assign(s, { life: 0.45, size0: 0.06, size1: 0.04, alpha: 1, cell: PARTICLE.glow });
      s.c0.setRGB(2.2, 1.5, 0.8);
      s.c1.setRGB(0.4, 0.08, 0.0);
    }, true);
  }

  /**
   * The laser rifle venting its heat (weapon.ts): a breath of steam out of the shroud at `at`. `k`: its size, of a
   * real gun's (the one in your own hands is drawn at about a fifth of its size, close to your eye).
   */
  laserVent(at: THREE.Vector3, k = 1): void {
    if (paintball.on) return;
    this.throw(at, UP, 1, 0.35 * k, 0.5, (s) => {
      Object.assign(s, { life: 0.6 + Math.random() * 0.4, size0: 0.03 * k, size1: 0.16 * k, alpha: 0.35, cell: PARTICLE.wisp, drag: 2.5, gravity: -0.5 * k, spin: 1.5 });
      s.c0.set('#f4f7fa');
      s.c1.set('#dde1e6');
    });
    // The heat glowing in the slots it leaves by.
    this.throw(at, UP, 1, 0.08 * k, 0.4, (s) => {
      Object.assign(s, { life: 0.22, size0: 0.05 * k, size1: 0.025 * k, alpha: 1, cell: PARTICLE.glow });
      s.c0.setRGB(2.4, 0.75, 0.15);
      s.c1.setRGB(0.6, 0.08, 0.0);
    }, true);
  }

  /** A horse's breath in the cold (world/horses.ts onBreath), out of its nostrils at `at` along `way`; `hard`: 0 at rest to 1 at a gallop. */
  breath(at: THREE.Vector3, way: THREE.Vector3, hard: number): void {
    const wind = windAt(at.x, at.z);
    this.throw(at, way, 2, 0.5 + 0.9 * hard, 0.35, (s) => {
      s.vx += wind.x * 0.3;
      s.vz += wind.z * 0.3;
      Object.assign(s, { life: 0.7 + Math.random() * 0.5, size0: 0.035, size1: 0.22 + 0.1 * hard, alpha: 0.13 + 0.05 * hard, cell: PARTICLE.wisp, drag: 2.6, gravity: -0.25, spin: 0.8 });
      s.c0.set('#eef1f4');
      s.c1.set('#dfe4e9');
    });
  }

  /** One thin wisp off something hot (a turret's barrel, world/gear/turretView.ts), or steam where rain falls on it. */
  warmWisp(at: THREE.Vector3, steam: boolean, size: number): void {
    const wind = windAt(at.x, at.z);
    this.throw(at, UP, 1, 0.12, 0.5, (s) => {
      s.vx += wind.x * 0.3;
      s.vz += wind.z * 0.3;
      Object.assign(s, { life: 1.1 + Math.random() * 0.7, size0: 0.035 * size, size1: 0.30 * size, alpha: steam ? 0.26 : 0.17, cell: PARTICLE.wisp, drag: 1.4, gravity: -0.42, spin: (Math.random() - 0.5) * 2 });
      s.c0.set(steam ? '#e6eaee' : '#cfcac2');
      s.c1.set(steam ? '#d4dade' : '#b9b5ae');
    });
  }

  /** A little smoke where a gun went off. */
  muzzleSmoke(at: THREE.Vector3): void {
    const wind = windAt(at.x, at.z);
    this.throw(at, new THREE.Vector3(0, 0.3, 0), 2, 0.4, 0.6, (s) => {
      s.vx += wind.x * 0.45; // the breeze carries it off
      s.vz += wind.z * 0.45;
      Object.assign(s, { life: 0.8 + Math.random() * 0.4, size0: 0.06, size1: 0.35, alpha: 0.22, cell: PARTICLE.wisp, drag: 2, gravity: -0.3, spin: 1 });
      s.c0.set('#d8d4cc');
      s.c1.set('#c4c0b8');
    });
  }

  /**
   * A damaged car's or helicopter's smoke (world/vehicleWear.ts): one puff rising from `at`, carried by the breeze.
   * `dark` 0 to 1: grey from a hurt engine to black over a fire. No light: the shared particles only.
   */
  vehicleSmoke(at: THREE.Vector3, dark: number, size = 1): void {
    const wind = windAt(at.x, at.z);
    this.throw(at, UP, 1, 0.9, 0.35, (s) => {
      s.vx += wind.x * 0.6;
      s.vz += wind.z * 0.6;
      Object.assign(s, { life: 2.4 + Math.random() * 1.8, size0: 0.45 * size, size1: (2.6 + 1.6 * dark) * size, alpha: 0.45 + 0.35 * dark, cell: PARTICLE.puff, drag: 1.2, gravity: -1.1, spin: (Math.random() - 0.5) * 0.8 });
      s.c0.set(dark > 0.5 ? '#26221f' : '#6d6862');
      s.c1.set(dark > 0.5 ? '#4f4a45' : '#a29d96');
    });
  }

  /** A burning vehicle's flame licking up from `at` (world/vehicleWear.ts): short, additive, its colour far under 65504. */
  vehicleFlame(at: THREE.Vector3, size = 1): void {
    this.throw(at, UP, 1, 1.6, 0.25, (s) => {
      const hot = 0.8 + Math.random() * 0.4;
      Object.assign(s, { life: 0.4 + Math.random() * 0.35, size0: 0.85 * size, size1: 0.2 * size, alpha: 0.9, cell: PARTICLE.puff, drag: 2, gravity: -3, spin: (Math.random() - 0.5) * 4 });
      s.c0.setRGB(3 * hot, 1.4 * hot, 0.35 * hot);
      s.c1.setRGB(1.2, 0.25, 0.04);
    }, true);
  }

  /** The child-friendly look: a blob of paint dripping off a "hit" vehicle (world/vehicleWear.ts), in `color`. */
  paintDrip(at: THREE.Vector3, color: THREE.Color): void {
    this.throw(at, UP, 1, 0.6, 0.6, (s) => {
      Object.assign(s, { life: 0.7 + Math.random() * 0.4, size0: 0.14, size1: 0.1, alpha: 1, cell: PARTICLE.chip, drag: 0.4, gravity: 9.8, spin: (Math.random() - 0.5) * 6 });
      s.c0.copy(color);
      s.c1.copy(color);
    });
  }

  /** A bazooka rocket from `from` to `to` with a smoke trail (in paintball the cannon's paint ball); `onArrive` when it gets there. */
  rocket(from: THREE.Vector3, to: THREE.Vector3, speed: number, onArrive?: () => void): void {
    const mesh = new THREE.Group();
    const paint = paintball.on;
    mesh.add(paint ? new THREE.Mesh(this.paintBall, this.paintMat) : new THREE.Mesh(this.rocketBody, this.rocketMat));
    mesh.traverse((o) => (o.userData.ignoreRay = true));
    mesh.position.copy(from);
    mesh.lookAt(to);
    this.group.add(mesh);
    this.rockets.push({ mesh, from: from.clone(), dir: to.clone().sub(from).normalize(), length: from.distanceTo(to), travelled: 0, speed, onArrive, paint });
  }

  /**
   * Paintball's blast (a paint balloon, the cannon's ball): a burst of paint in every colour,
   * drops raining down and splats on the ground and the walls round it. No flash, fire or smoke,
   * and far fewer big see-through particles than the explosion (they cost pixels).
   */
  private paintBlast(point: THREE.Vector3, scale: number): void {
    const b = this.particles.budget * scale;
    const n = (k: number) => Math.max(1, Math.round(k * b));
    const k = scale;
    const colors = Array.from({ length: 4 }, () => new THREE.Color(anyPaint()));
    // A cloud of spray, quick to clear.
    this.throw(point, UP, n(14), 3 * k, 0.9, (s, i) => {
      Object.assign(s, { life: 0.45 + Math.random() * 0.35, size0: 0.6 * k, size1: 2.4 * k, alpha: 0.75, cell: PARTICLE.puff, drag: 4, gravity: 1.5, spin: (Math.random() - 0.5) * 2 });
      s.c0.copy(colors[i % 4]);
      s.c1.copy(colors[i % 4]);
    });
    // Drops thrown up and out, falling back.
    this.throw(point, UP, n(46), 7 * k, 1, (s, i) => {
      Object.assign(s, { life: 0.9 + Math.random() * 0.7, size0: 0.05 + Math.random() * 0.08, size1: 0.04, alpha: 1, cell: PARTICLE.glow, drag: 0.6, gravity: 9.8 });
      s.c0.copy(colors[i % 4]);
      s.c1.copy(colors[i % 4]).multiplyScalar(0.8);
    });
    // On the ground: a big splat in the middle and smaller ones round it, each in its own colour.
    const ground = this.groundAt(point.x, point.z, point.y + 0.2);
    if (point.y - ground < 1.5) {
      this.splats.add(new THREE.Vector3(point.x, ground + 0.01, point.z), UP, colors[0], 2.6 * k);
      for (let i = 1; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = (1 + Math.random() * 1.4) * k;
        const x = point.x + Math.cos(a) * d;
        const z = point.z + Math.sin(a) * d;
        this.splats.add(new THREE.Vector3(x, this.groundAt(x, z, point.y + 0.2) + 0.01, z), UP, colors[i % 4], (0.6 + Math.random() * 0.6) * k);
      }
    }
    // On walls and ceilings round it (a balloon against the house, the cannon's ball on a wall):
    // a splat where each of five rays from it meets one, bigger the closer it is.
    const reach = 1.8 * k;
    [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].forEach(([x, y, z], i) => {
      this.v.set(x, y, z);
      this.ray.set(point.clone().addScaledVector(this.v, -0.15), this.v);
      this.ray.far = reach + 0.15;
      const hit = this.ray.intersectObjects(this.scene.children, true).find((h) => drawn(h.object) && h.face && !h.object.userData.ignoreRay && !h.object.userData.player && h.object.userData.clown === undefined && h.object.userData.cat === undefined && h.object.userData.glassIndex === undefined);
      if (!hit) return;
      const normal = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld);
      this.splats.add(hit.point, normal, colors[(i + 1) % 4], 0.5 * k + (1 - hit.distance / this.ray.far) * reach, hit.object);
    });
    splatSound(point, true);
  }

  /**
   * A rocket's explosion: flash, lumps of fire, smoke, debris, embers, earth thrown up, dust along the ground and a scorch
   * mark. In paintball a burst of paint. `flash`: how large its flash may be, 0 for none (world/blastLight.ts decides, for
   * the eyes). A few large lumps, not many small ones: every one of them is see-through and drawn over the last.
   */
  explosion(point: THREE.Vector3, scale = 1, flash = 1): void {
    if (paintball.on) return this.paintBlast(point, scale);
    const b = this.particles.budget * scale;
    const up = new THREE.Vector3(0, 1, 0);
    const n = (k: number) => Math.max(1, Math.round(k * b));
    const k = scale; // a grenade's blast is smaller than a rocket's
    // In a pond or a ditch (a grenade rolled in): water thrown up, no fire, dust or scorch; a dull flash only when shallow.
    const level = waterLevel(point.x, point.z);
    if (level !== null && point.y < level + 0.6) {
      const depth = Math.max(0, level - point.y);
      this.splashes.blast(point.x, level, point.z, scale, depth);
      if (depth < 0.4) {
        this.throw(new THREE.Vector3(point.x, level + 0.2, point.z), up, 1, 0, 0, (s) => {
          Object.assign(s, { life: 0.1, size0: 3 * k, size1: 4 * k, alpha: 0.6, cell: PARTICLE.glow });
          s.c0.setRGB(2.4, 2, 1.5);
          s.c1.setRGB(1.2, 0.8, 0.4);
        }, true);
      }
      return;
    }
    // Everything soft fades out down to the ground under it: cut off flat by the street it showed as squares.
    const ground = this.groundAt(point.x, point.z, point.y + 0.2);
    const about = () => 0.6 + Math.random() * 0.8, lump = () => PARTICLE.billow + (Math.random() < 0.5 ? 1 : 0);
    // Flash: a hot core and a wide faint halo (not on Low), a tenth of a second.
    for (const [size, alpha] of flash > 0 ? [[3.4, 1], [9, 0.3]].slice(0, this.particles.budget <= 0.5 ? 1 : 2) : []) {
      this.throw(point, up, 1, 0, 0, (s) => {
        Object.assign(s, { ground: ground - 0.9, life: 0.12, size0: size * 0.75 * k * flash, size1: size * k * flash, alpha, cell: PARTICLE.glow });
        s.c0.setRGB(5, 4, 2.6);
        s.c1.setRGB(3, 1.6, 0.6);
      }, true);
    }
    // Fire: white hot in the middle and gone at once; round it lumps thrown out hard, stopped by the air, yellow to a dark red.
    this.throw(point, up, n(5), 4 * k, 0.9, (s) => {
      Object.assign(s, { ground, torn: true, life: 0.25 + Math.random() * 0.2, size0: 1.6 * k, size1: 3.6 * k, alpha: 1, cell: lump(), drag: 6, gravity: -2, spin: (Math.random() - 0.5) * 4 });
      s.c0.setRGB(5, 3.4, 1.6);
      s.c1.setRGB(2.6, 0.9, 0.18);
    }, true);
    this.throw(point, up, n(15), 12 * k, 1.1, (s) => {
      const q = about() * k;
      Object.assign(s, { ground, torn: true, life: 0.45 + Math.random() * 0.6, size0: 1.2 * q, size1: 3.8 * q, alpha: 1, cell: lump(), drag: 5.5, gravity: -3, spin: (Math.random() - 0.5) * 3 });
      const hot = 0.7 + Math.random() * 0.6;
      s.c0.setRGB(5 * hot, 2.2 * hot, 0.55 * hot);
      s.c1.setRGB(0.9, 0.1, 0.02);
    }, true);
    // Smoke: black over the fire, rolling up out of it, greyer as it spreads; it stays a few seconds.
    this.throw(point, up, n(13), 6 * k, 1, (s) => {
      const q = about() * k;
      Object.assign(s, { ground, life: 2.6 + Math.random() * 3, size0: 1.6 * q, size1: 7 * q, alpha: 0.9, cell: lump(), drag: 2.2, gravity: -0.8, spin: (Math.random() - 0.5) * 0.8 });
      s.c0.set('#2c2824');
      s.c1.set('#9d968d');
    });
    // Debris: dark chunks thrown up and falling back.
    this.throw(point, up, n(30), 10, 1, (s) => {
      Object.assign(s, { life: 1 + Math.random() * 0.9, size0: 0.04 + Math.random() * 0.09, size1: 0.05, alpha: 1, cell: PARTICLE.chip, drag: 0.3, gravity: 9.8, spin: (Math.random() - 0.5) * 20 });
      s.c0.set('#2c2824');
      s.c1.copy(s.c0);
    });
    // Embers: bright streaks.
    this.throw(point, up, n(36), 14, 1.1, (s) => {
      Object.assign(s, { life: 0.5 + Math.random() * 0.9, size0: 0.045, size1: 0.02, alpha: 1, cell: PARTICLE.glow, drag: 0.9, gravity: 9.8, stretch: 0.04 });
      s.c0.setRGB(5, 2.8, 0.9);
      s.c1.setRGB(2, 0.4, 0.05);
    }, true);
    // On the ground: earth thrown up in a crown and falling back, dust rolling out low to all sides, and a scorch mark.
    if (point.y - ground < 1.5) {
      const low = new THREE.Vector3(point.x, ground + 0.3, point.z);
      this.throw(low, up, n(9), 8 * k, 0.55, (s) => {
        Object.assign(s, { ground, life: 0.7 + Math.random() * 0.7, size0: 0.4 * k, size1: (1.5 + Math.random()) * k, alpha: 0.8, cell: lump(), drag: 1.6, gravity: 7, spin: (Math.random() - 0.5) * 3 });
        s.c0.set('#63564a');
        s.c1.set('#a99d8b');
      });
      for (let i = 0, m = n(14); i < m; i++) {
        const a = (i / m) * Math.PI * 2 + Math.random() * 0.3;
        this.throw(low, new THREE.Vector3(Math.cos(a), 0.06, Math.sin(a)), 1, 13 * k, 0.1, (s) => {
          Object.assign(s, { ground, life: 1.4 + Math.random() * 1.2, size0: 0.8 * k, size1: 3.8 * k, alpha: 0.6, cell: PARTICLE.puff, drag: 3, gravity: -0.15, spin: 0.5 });
          s.c0.set('#8f8470');
          s.c1.set('#bdb3a2');
        });
      }
      this.decals.add(new THREE.Vector3(point.x, ground + 0.01, point.z), up, HOLE.scorch, 3 * k);
    }
  }

  /**
   * A spent casing flies out of the gun, bounces with a tinkle and lies a few seconds: out of the port of the gun a
   * figure holds (`gun`: yours filmed from behind, someone else's), or out of the one in your own hands, to the right of
   * the camera; `aim` 0..1: aimed, that one sits in the middle of the view. `along`: how fast who fired it moves.
   */
  /** A rifle's case thrown from `pos` at `vel`: a turret's (world/gear/turretView.ts). */
  brass(pos: THREE.Vector3, vel: THREE.Vector3): void {
    this.throwCase(pos.clone(), vel.clone(), { len: 0.045, r: 0.006 });
  }

  casing(camera: THREE.Camera, w: string, aim: number, gun: THREE.Object3D | null = null, along?: { x: number; z: number }): void {
    const spec = CASING[w];
    if (!spec || paintball.on) return; // a paint gun throws nothing out
    const turn = gun ? gun.getWorldQuaternion(new THREE.Quaternion()) : camera.quaternion;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(turn);
    const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(turn);
    const pos = gun ? gun.localToWorld(new THREE.Vector3(...PORT[w]))
      : camera.getWorldPosition(new THREE.Vector3()).addScaledVector(right, 0.13 - 0.1 * aim).addScaledVector(upv, -0.1 + 0.05 * aim).addScaledVector(fwd, 0.4);
    const vel = right.multiplyScalar(1.6 + Math.random() * 0.8).addScaledVector(upv, 1.4 + Math.random() * 0.6).addScaledVector(fwd, -0.3 + Math.random() * 0.4);
    if (along) vel.add(this.v.set(along.x, 0, along.z)); // it leaves a gun on the move with its speed
    this.throwCase(pos, vel, spec);
  }

  private throwCase(pos: THREE.Vector3, vel: THREE.Vector3, spec: { len: number; r: number; shell?: boolean }): void {
    const i = this.nextCasing;
    this.nextCasing = (this.nextCasing + 1) % (this.particles.budget < 1 ? CASINGS_LOW : CASINGS);
    this.casings = this.casings.filter((c) => c.i !== i);
    this.casings.push({
      i, pos, vel, rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
      spin: new THREE.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30), life: 9, bounces: 0, len: spec.len, r: spec.r, shell: !!spec.shell,
    });
    this.casingMesh.count = Math.max(this.casingMesh.count, i + 1);
    this.casingMesh.setColorAt(i, color(spec.shell ? '#a3302a' : '#c9a35c'));
    this.casingMesh.instanceColor!.needsUpdate = true;
  }

  /** The sound of a casing landing: a small high ring (brass) or a dull tap (a plastic shell). */
  private tink(at: THREE.Vector3, shell: boolean, loud: number): void {
    const ctx = sound.context();
    const dest = ctx && sound.at(at.x, at.y, at.z, 1);
    if (!ctx || !dest) return;
    const t = ctx.currentTime;
    for (const f of shell ? [700, 1150] : [3900 + Math.random() * 500, 6100 + Math.random() * 700]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.05 * loud, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + (shell ? 0.05 : 0.12));
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + 0.15);
    }
  }

  update(dt: number): void {
    this.splashes.update(dt);
    this.beams.update(dt);
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.travelled = Math.min(r.length, r.travelled + r.speed * dt);
      r.mesh.position.copy(r.from).addScaledVector(r.dir, r.travelled);
      const tail = this.v.copy(r.mesh.position).addScaledVector(r.dir, -0.35);
      if (r.paint) {
        // The paint ball spins and drips: drops of its paint fall behind it.
        r.mesh.rotation.z += dt * 12;
        this.throw(tail, UP, Math.random() < this.particles.budget ? 2 : 1, 0.8, 1, (s) => {
          Object.assign(s, { life: 0.5 + Math.random() * 0.4, size0: 0.05, size1: 0.03, alpha: 1, cell: PARTICLE.glow, drag: 1, gravity: 9.8 });
          s.c0.copy(this.paintMat.color);
          s.c1.copy(this.paintMat.color);
        });
      } else {
        this.throw(tail, r.dir, 1, 0, 0, (s) => {
          Object.assign(s, { life: 0.07, size0: 0.45, size1: 0.3, alpha: 1, cell: PARTICLE.glow });
          s.c0.setRGB(5, 3, 1.2);
          s.c1.copy(s.c0);
        }, true);
        const back = r.dir.clone().negate();
        this.throw(tail, back, Math.random() < this.particles.budget ? 2 : 1, 0.6, 0.6, (s) => {
          Object.assign(s, { life: 1.2 + Math.random() * 0.8, size0: 0.15, size1: 0.9, alpha: 0.45, cell: PARTICLE.puff, drag: 2, gravity: -0.3, spin: (Math.random() - 0.5) * 2 });
          s.c0.set('#d0ccc4');
          s.c1.set('#a8a49c');
        });
      }
      if (r.travelled >= r.length) {
        r.mesh.removeFromParent();
        this.rockets.splice(i, 1);
        r.onArrive?.();
      }
    }
    this.particles.update(dt);
    this.splats.update(dt);

    // Casings: fly, bounce off the floor a couple of times, lie still, then go.
    for (let k = this.casings.length - 1; k >= 0; k--) {
      const c = this.casings[k];
      c.life -= dt;
      if (c.life <= 0) {
        this.m.makeScale(0, 0, 0);
        this.casingMesh.setMatrixAt(c.i, this.m);
        this.casings.splice(k, 1);
        continue;
      }
      if (c.bounces < 3) {
        c.vel.y -= 9.81 * dt;
        c.pos.addScaledVector(c.vel, dt);
        c.rot.x += c.spin.x * dt;
        c.rot.y += c.spin.y * dt;
        c.rot.z += c.spin.z * dt;
        const floor = this.groundAt(c.pos.x, c.pos.z, c.pos.y + 0.1) + c.r;
        if (c.pos.y < floor) {
          c.pos.y = floor;
          if (c.vel.y < -0.6) this.tink(c.pos, c.shell, Math.min(1, -c.vel.y / 3));
          c.vel.y = -c.vel.y * 0.35;
          c.vel.x *= 0.55;
          c.vel.z *= 0.55;
          c.spin.multiplyScalar(0.5);
          if (++c.bounces >= 3 || c.vel.y < 0.3) {
            // Settled: lying on its side.
            c.bounces = 3;
            c.rot.set(0, c.rot.y, 0);
          }
        }
      }
      this.q.setFromEuler(c.rot);
      this.m.compose(c.pos, this.q, this.v.set(c.len, c.r, c.r));
      this.casingMesh.setMatrixAt(c.i, this.m);
    }
    this.casingMesh.instanceMatrix.needsUpdate = true;
  }
}

