import * as THREE from 'three';
import { along, findWay, Flight, type FreeAt, heading, type Spot, type TopAt } from './airWay';
import { BIRD_FORMS } from './birdKinds';
import { BIRD_POSE, birdShape, type Joints } from './birdShape';
import { house } from './houseData';
import { mood } from './mood';
import { atRoost } from './outNow';

/**
 * Birds round the main house and the bungalow: sparrows in the hedges, blackbirds and a robin on
 * the lawns, wood pigeons on the roof edges and ridges, starlings on the cables, magpies in the
 * field next door. Each sits somewhere it would (a hedge top, a ridge, a cable, the lawn), hops
 * and pecks, now and then flies to another spot, and takes off when you come close or a shot is
 * fired near it; sparrows and starlings go together. None ever flies through a house or in by an
 * open door (world/airWay.ts).
 *
 * As it gets dark they go to roost, one after the other: the small ones slip into a hedge, the
 * others leave for the trees further off. By night there is none; they come out as it gets light.
 *
 * Each species has its own shape and colours (world/birdShape.ts, world/birdKinds.ts), one instanced mesh each (six draw
 * calls in all, no shadows). They beat their wings in bursts and rest in between: the pigeons, starlings and magpies glide,
 * the small ones shut their wings and bound along. Before they land they flare; sitting, they look about in quick turns of
 * the head and bow to peck. The vertex shader poses them, so the CPU only places each bird: about 30 matrices a frame, and
 * nothing at all when you are far from both gardens. This is decoration that only you see: every player has their own birds.
 */

type V3 = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Where birds of a flock may sit: along a line (a roof's edge, a ridge, or a cable sagging `sag`
 * metres in its middle), along a hedge (whatever its height; nowhere where none stands), on the
 * ground in a rectangle, on a point, or up in a tree. Never where something else stands: `Birds.spot`.
 */
type Perch = { line: [V3, V3]; sag?: number; hedge?: true } | { area: [number, number, number, number] } | { point: V3; tree?: true };

interface Species {
  /** How big its hops and steps are, against a sparrow's */
  scale: number;
  /** Wing beats a second; s of beating and of resting by turns (0: it beats all the way), on open wings or (`bounds`) with them shut */
  flap: number;
  burst: number;
  rest: number;
  bounds?: true;
  /** Flying speed, m/s */
  speed: number;
  /** Walks on the ground instead of hopping */
  walks?: boolean;
  /** Its feathers' shine */
  rough: number;
}

const SPECIES = {
  sparrow: { scale: 1, flap: 13, burst: 0.5, rest: 0.16, bounds: true, speed: 7, rough: 0.9 },
  blackbird: { scale: 1.6, flap: 9, burst: 0.8, rest: 0.18, bounds: true, speed: 8, rough: 0.6 },
  robin: { scale: 0.95, flap: 13, burst: 0.45, rest: 0.15, bounds: true, speed: 7, rough: 0.9 },
  pigeon: { scale: 2.6, flap: 4.6, burst: 1.6, rest: 0.7, speed: 11, walks: true, rough: 0.75 },
  starling: { scale: 1.35, flap: 11, burst: 0.7, rest: 0.4, speed: 10, walks: true, rough: 0.5 },
  magpie: { scale: 2.2, flap: 6, burst: 1, rest: 0.35, speed: 9, walks: true, rough: 0.45 },
} satisfies Record<string, Species>;
type Kind = keyof typeof SPECIES;

interface FlockSpec {
  kind: Kind;
  count: number;
  perches: Perch[];
  /** Takes off when you are this close (m) */
  flee: number;
  /** Seconds between flights to another spot, roughly */
  restless: number;
  /** The flock goes together */
  together?: boolean;
  /** Which garden it belongs to (only birds near you move) */
  site: 0 | 1;
  /** Where it spends the night: hedges it slips into, or trees some way off */
  roost: Perch[];
}

const SITES = [v3(4.45, 0, -3), v3(85, 0, 192)];
const AWAKE = [180, 140]; // m from a garden's middle: closer than this its birds are drawn and move

/** Along a hedge, from (x0, z0) to (x1, z1). */
const hedge = (x0: number, z0: number, x1: number, z1: number): Perch => ({ line: [v3(x0, 0, z0), v3(x1, 0, z1)], hedge: true });
/** How high a hedge is, over the ground (m), and how far a bird's own place may lie off the top of what stands there: over it, or in it */
const HEDGE = [0.6, 2.6];
const OFF = [0.45, 0.22];

/** The ridge of a gable or hip roof of the surroundings (as world/surroundings.ts builds it), a few cm up for the ridge tiles. */
function ridge(r: (typeof house.surroundings & {})['roofs'][number]): [V3, V3] | null {
  if (r.shape === 'shed') return null;
  const c = r.p.map(([x, z]) => new THREE.Vector2(x, z));
  if (!r.fixed && !r.windows && !r.gableWindows && c[0].distanceTo(c[1]) < c[1].distanceTo(c[2])) c.push(c.shift()!);
  const half = c[3].clone().sub(c[0]).multiplyScalar(0.5);
  let a = c[0].clone().add(half);
  let b = c[1].clone().add(half);
  if (r.shape === 'hip') {
    const along = b.clone().sub(a);
    const cut = Math.min(half.length(), along.length() / 2 - 0.2);
    along.normalize().multiplyScalar(cut);
    a = a.add(along);
    b = b.sub(along);
  }
  return [v3(a.x, r.ridge + 0.06, a.y), v3(b.x, r.ridge + 0.06, b.y)];
}

/**
 * The top of a gable roof at (x, z), -Infinity beside it. The bungalow's own is drawn but not among the World's roofs (you walk
 * about under it: world/modelRoofs.ts), and what flies must keep out of it too.
 */
export function gableTop(r: (typeof house.surroundings & {})['roofs'][number]): TopAt {
  const [a, b, , d] = r.p;
  const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], d[0] - a[0], d[1] - a[1]];
  const [u2, v2] = [ux * ux + uz * uz, vx * vx + vz * vz];
  return (x, z) => {
    const u = ((x - a[0]) * ux + (z - a[1]) * uz) / u2;
    const v = ((x - a[0]) * vx + (z - a[1]) * vz) / v2;
    return u < 0 || u > 1 || v < 0 || v > 1 ? -Infinity : r.y + (r.ridge - r.y) * (1 - Math.abs(2 * v - 1));
  };
}
/** The bungalow's roof in the data */
export const bungalowRoof = () => house.surroundings?.roofs.find((f) => Math.hypot(f.p[0][0] - 83.34, f.p[0][1] - 197.19) < 0.5 && f.ceiling);

/** The upper cable between two poles, from a tenth of the way to nine tenths, with its sag (as world/surroundings.ts draws it). */
function cable(i: number, j: number): Perch[] {
  const poles = house.surroundings?.poles ?? [];
  const a = poles[i];
  const b = poles[j];
  if (!a || !b) return [];
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const at = (t: number) => {
    const ya = (a.y ?? house.ground) + 8.85;
    const yb = (b.y ?? house.ground) + 8.85;
    const ax = a.x + a.arm[0] * 0.13;
    const az = a.z + a.arm[1] * 0.13;
    const bx = b.x + b.arm[0] * 0.13;
    const bz = b.z + b.arm[1] * 0.13;
    return v3(ax + (bx - ax) * t, ya + (yb - ya) * t - span * 0.012 * 4 * t * (1 - t) + 0.02, az + (bz - az) * t);
  };
  // Between t = 0.1 and 0.9 the parabola sags 0.64 of its full sag below the straight line.
  return [{ line: [at(0.1), at(0.9)], sag: 0.64 * span * 0.012 }];
}

/** m from a garden's middle to the trees its bigger birds roost in, and how high up a crown (a part of the tree) */
const CROWNS = [32, 75];
const UP_CROWN = 0.62;
/** s to slip into a hedge, and m down into it */
const SLIP = 0.4;
const DEEP = 0.34;

/** The flocks, from the house data where it has the places (roofs, poles), by hand for the hedges and lawns. */
export function flocks(): FlockSpec[] {
  const roofs = house.surroundings?.roofs ?? [];
  const near = (x: number, z: number, r: number) =>
    roofs.filter((f) => Math.hypot(f.p[0][0] - x, f.p[0][1] - z) < r).map(ridge).filter((l): l is [V3, V3] => !!l).map((line) => ({ line }));
  const bungalow = bungalowRoof();
  const hedges = [hedge(11.65, -22.4, 11.65, 16.3), hedge(-2.75, -22.4, -2.75, 16.3), hedge(-2.5, -22.85, 11.4, -22.85)];
  // The main house's flat roofs: the top roof's edges at 9.15 m, the rims of the lower roofs at 6.25 m.
  const roofEdges: Perch[] = [
    { line: [v3(0.1, 9.15, 3.05), v3(8.9, 9.15, 3.05)] },
    { line: [v3(0.1, 9.15, 8.1), v3(8.9, 9.15, 8.1)] },
    { line: [v3(0.05, 9.15, 3.1), v3(0.05, 9.15, 8.05)] },
    { line: [v3(0.1, 6.27, 0.05), v3(8.9, 6.27, 0.05)] },
    { line: [v3(0.1, 6.27, 11.97), v3(8.9, 6.27, 11.97)] },
  ];
  const bungalowHedges = [hedge(90.9, 207.91, 96.1, 209.49)]; // (the gardens' own: world/ringPlots.ts)
  const crowns = SITES.map((s) => (house.surroundings?.trees ?? []).filter((t) => {
    const d = Math.hypot(t.x - s.x, t.z - s.z);
    return d > CROWNS[0] && d < CROWNS[1] && t.h > 6;
  }).map((t): Perch => ({ point: v3(t.x, t.y + t.h * UP_CROWN, t.z), tree: true })));
  const small = [hedges, bungalowHedges];
  const all: Omit<FlockSpec, 'roost'>[] = [
    // The main house
    { kind: 'sparrow', count: 6, site: 0, flee: 4, restless: 18, together: true,
      perches: [...hedges, { area: [4.2, 13.2, 8.8, 16.6] }, { area: [-2.2, 0.5, -0.9, 10] }, { area: [-2.2, -22.2, 10.9, -16.5] }] },
    { kind: 'blackbird', count: 2, site: 0, flee: 5, restless: 40,
      perches: [{ area: [-2.0, -22.0, 10.8, -16.2] }, { area: [4.8, -15.5, 10.8, -7.0] }, hedges[2], roofEdges[0], roofEdges[3]] },
    { kind: 'robin', count: 1, site: 0, flee: 3, restless: 30,
      perches: [{ area: [2.0, -13.5, 4.5, -10.6] }, { area: [-2.2, -14.0, 0.2, -6.0] }, hedge(11.65, -9, 11.65, -2)] },
    { kind: 'pigeon', count: 3, site: 0, flee: 6, restless: 70, perches: [...roofEdges.slice(0, 3), ...near(4.45, -3, 45), { area: [3.8, 13.0, 9.0, 16.8] }] },
    { kind: 'starling', count: 7, site: 0, flee: 5, restless: 45, together: true, perches: [...cable(35, 42), ...cable(15, 35)] },
    { kind: 'magpie', count: 2, site: 0, flee: 9, restless: 35, perches: [{ area: [-40, -24, -8, 10] }, { area: [-40, -60, -10, -30] }, hedges[1]] },
    // The bungalow
    { kind: 'sparrow', count: 5, site: 1, flee: 4, restless: 18, together: true,
      perches: [...bungalowHedges, { area: [89.5, 198.5, 95.5, 205.5] }] },
    { kind: 'blackbird', count: 2, site: 1, flee: 5, restless: 40,
      perches: [{ area: [76, 199.5, 90, 205.5] }, { area: [92, 196, 95.5, 204] }, { line: [v3(83.6, 2.92, 197.3), v3(91.4, 2.92, 191.0)] }] },
    { kind: 'robin', count: 1, site: 1, flee: 3, restless: 30, perches: [{ area: [88.5, 196.5, 92.5, 200.5] }, ...bungalowHedges] },
    { kind: 'pigeon', count: 2, site: 1, flee: 6, restless: 70,
      perches: [...(bungalow ? [{ line: ridge(bungalow)! }] : []), { point: v3(85.85, 6.92, 186.91) }, ...near(85, 192, 40)] },
  ];
  return all.map((f) => ({ ...f, roost: f.kind === 'pigeon' || f.kind === 'starling' || f.kind === 'magpie' ? crowns[f.site] : [...small[f.site], ...crowns[f.site]] }));
}

interface Bird {
  spec: FlockSpec;
  flock: Bird[];
  mesh: number;
  slot: number;
  pos: V3;
  yaw: number;
  pitch: number;
  scale: number;
  perch: Perch;
  /** In the air: its way, when it took off and how long it flies */
  flight: Flight | null;
  t0: number;
  dur: number;
  /** Wings out (0 folded .. 1 out), where their beat is (in turns), and until when it beats or rests */
  wings: number;
  beat: number;
  resting: boolean;
  turnAt: number;
  /** How hard it brakes (0 to 1), how far it bows (radians), and which way it looks and is about to look */
  flare: number;
  bow: number;
  look: number;
  lookTo: number;
  nextLook: number;
  /** A hop, peck or turn under way, or slipping into a hedge or out of it: what, since when, how long, from and to */
  act: 'hop' | 'peck' | 'turn' | 'in' | 'out' | null;
  a0: number;
  aDur: number;
  from: V3;
  to: V3;
  yaw0: number;
  yaw1: number;
  nextAct: number;
  nextMove: number;
  /** Take off at this time: after a flock mate, to land beside it on `join` (at `to`), or else away from `threat` */
  fleeAt: number;
  threat: V3;
  join: Perch | null;
  /** Found no way out of where it sits: looks again after this time */
  stuck: number;
  /** How late it goes to roost (0 to 1); on its way there; there, unseen */
  bed: number;
  retiring: boolean;
  asleep: boolean;
}

const HALF_PI = Math.PI / 2;
const _at: Spot = { x: 0, y: 0, z: 0 };
const _way: Spot = { x: 0, y: 0, z: 0 };

export class Birds {
  readonly group = new THREE.Group();
  private birds: Bird[] = [];
  private meshes: THREE.InstancedMesh[] = [];
  /** Wings out, their beat, the flare and the bow of each; and which way it looks */
  private poses: THREE.InstancedBufferAttribute[] = [];
  private looks: THREE.InstancedBufferAttribute[] = [];
  private joints: Joints[] = [];
  private time = { value: 0 };
  private awake = [false, false];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private s = new THREE.Vector3();

  private readonly top: TopAt;

  /** `top`: the top of what stands highest at a place; `free`: whether nothing stands in a box (world/airWay.ts) */
  constructor(private groundY: (x: number, z: number) => number, top: TopAt, private free: FreeAt) {
    const bungalow = bungalowRoof();
    const own = bungalow ? gableTop(bungalow) : () => -Infinity;
    this.top = (x, z) => Math.max(top(x, z), own(x, z));
    // Only where there is something to sit on: a hedge that isn't there (a phone has none by the bungalow), a ridge inside the
    // house beside it, are no place for a bird.
    const specs = flocks().map((f) => ({ ...f, perches: f.perches.filter((p) => this.spot(p)), roost: f.roost.filter((p) => this.spot(p)) })).filter((f) => f.perches.length);
    const kinds = Object.keys(SPECIES) as Kind[];
    for (const kind of kinds) {
      const sp: Species = SPECIES[kind];
      const count = specs.filter((f) => f.kind === kind).reduce((n, f) => n + f.count, 0);
      const { geometry: geo, joints } = birdShape(BIRD_FORMS[kind], true);
      const [pose, look] = [4, 1].map((n) => new THREE.InstancedBufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute);
      geo.setAttribute('aFly', pose);
      geo.setAttribute('aLook', look);
      const mesh = new THREE.InstancedMesh(geo, this.material(sp, joints), count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < count; i++) mesh.setColorAt(i, new THREE.Color().setScalar(0.88 + 0.24 * Math.random())); // no two quite alike
      mesh.frustumCulled = false; // they move about: the box of all of them isn't kept up to date
      mesh.userData.ignoreRay = true;
      this.meshes.push(mesh);
      this.poses.push(pose);
      this.looks.push(look);
      this.joints.push(joints);
      this.group.add(mesh);
    }
    const used = kinds.map(() => 0);
    for (const spec of specs) {
      const flock: Bird[] = [];
      const k = kinds.indexOf(spec.kind);
      for (let i = 0; i < spec.count; i++) {
        const perch = spec.perches[Math.floor(Math.random() * spec.perches.length)];
        const pos = this.spot(perch) ?? v3(SITES[spec.site].x, -50, SITES[spec.site].z);
        const b: Bird = {
          spec, flock, mesh: k, slot: used[k]++, pos, yaw: Math.random() * Math.PI * 2, pitch: 0,
          scale: SPECIES[spec.kind].scale * (0.92 + Math.random() * 0.16), perch,
          flight: null, t0: 0, dur: 0, wings: 0, beat: Math.random(), resting: false, turnAt: 0, flare: 0, bow: 0, look: 0, lookTo: 0, nextLook: Math.random() * 2, act: null, a0: 0, aDur: 0, from: pos.clone(), to: pos.clone(), yaw0: 0, yaw1: 0,
          nextAct: Math.random() * 2, nextMove: 5 + Math.random() * spec.restless * 2, fleeAt: Infinity, threat: v3(0, 0, 0), join: null,
          stuck: 0, bed: Math.random(), retiring: false, asleep: false,
        };
        if ('line' in perch) b.yaw = this.across(perch.line, b.yaw);
        flock.push(b);
        this.birds.push(b);
      }
    }
    for (const b of this.birds) this.place(b);
  }

  /** The species' material: lit like everything else, posed in the vertex shader (world/birdShape.ts). */
  private material(sp: Species, joints: Joints): THREE.Material {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: sp.rough, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.birdWing = { value: new THREE.Vector4(...joints.wing) };
      shader.uniforms.birdTurns = { value: new THREE.Vector4(...joints.turns) };
      shader.uniforms.birdUpright = { value: joints.upright };
      const pose = (what: string, way: number) => `birdPose(${what}, aOpen, birdWing, birdTurns, birdUpright, aFly, 1.0, aLook, ${way.toFixed(1)})`;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aOpen;\nattribute vec4 aFly;\nattribute float aLook;\nuniform vec4 birdWing;\nuniform vec4 birdTurns;\nuniform float birdUpright;\n${BIRD_POSE}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nobjectNormal = ${pose('objectNormal', 0)};`)
        .replace('#include <begin_vertex>', `vec3 transformed = ${pose('position', 1)};`);
    };
    mat.customProgramCacheKey = () => 'gardenBird';
    return mat;
  }

  /** A random spot on a perch (near `around` along a line, for a flock landing together), on top of what stands there; null when it finds none. */
  spot(p: Perch, around?: V3): V3 | null {
    for (let i = 0; i < 12; i++) {
      const at = this.pointOn(p, i < 8 ? around : undefined);
      if ('tree' in p) return at;
      const top = this.top(at.x, at.z);
      if ('hedge' in p) {
        const high = top - this.groundY(at.x, at.z);
        if (high < HEDGE[0] || high > HEDGE[1]) continue;
        at.y = top + 0.01;
        return at;
      }
      // In the open air there is only a cable to sit on.
      if (top - at.y < OFF[1] && ('sag' in p || at.y - top < OFF[0])) return at;
    }
    return null;
  }

  private pointOn(p: Perch, around?: V3): V3 {
    if ('point' in p) return p.point.clone();
    if ('line' in p) {
      const [a, b] = p.line;
      let t = Math.random();
      if (around) {
        const ab = b.clone().sub(a);
        const len = ab.length();
        t = THREE.MathUtils.clamp(around.clone().sub(a).dot(ab) / (len * len) + ((Math.random() - 0.5) * 2.2) / len, 0, 1);
      }
      const at = a.clone().lerp(b, t);
      at.y -= (p.sag ?? 0) * 4 * t * (1 - t);
      return at;
    }
    const [x0, z0, x1, z1] = p.area;
    let x = x0 + Math.random() * (x1 - x0);
    let z = z0 + Math.random() * (z1 - z0);
    if (around) {
      x = THREE.MathUtils.clamp(around.x + (Math.random() - 0.5) * 2.5, x0, x1);
      z = THREE.MathUtils.clamp(around.z + (Math.random() - 0.5) * 2.5, z0, z1);
    }
    return v3(x, this.groundY(x, z), z);
  }

  /** Facing across a line (as birds sit on a cable or a ridge), on the side nearer the heading. */
  private across([a, b]: [V3, V3], heading: number): number {
    const along = Math.atan2(b.x - a.x, b.z - a.z);
    const one = along + HALF_PI;
    const d = Math.atan2(Math.sin(heading - one), Math.cos(heading - one));
    return Math.abs(d) < HALF_PI ? one : one + Math.PI;
  }

  /** Fly from where it is to a spot on `perch`; false: a house is in the way on every side, and it stays. */
  private fly(b: Bird, perch: Perch, to: V3): boolean {
    const way = findWay(this.top, { x: b.pos.x, y: b.pos.y, z: b.pos.z }, to, this.free);
    if (!way) return false;
    b.flight = new Flight(way);
    b.t0 = this.time.value;
    b.dur = Math.max(0.7, b.flight.long / SPECIES[b.spec.kind].speed);
    b.perch = perch;
    b.act = null;
    Object.assign(b, { resting: false, turnAt: b.t0 + 0.8, bow: 0, beat: 0, lookTo: 0 }); // off with a few deep beats, from the wings up
    return true;
  }

  /** Away from `threat`: the best of a few spots of the flock's perches it can get to, not too far. */
  private flee(b: Bird, threat: V3): void {
    if (this.time.value < b.stuck) return;
    const spots: { perch: Perch; at: V3; score: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const perch = b.spec.perches[Math.floor(Math.random() * b.spec.perches.length)];
      const at = this.spot(perch);
      const d = at?.distanceTo(b.pos) ?? 0;
      if (!at || d < 3 || d > 45) continue;
      spots.push({ perch, at, score: at.distanceTo(threat) - d * 0.3 });
    }
    const best = spots.sort((p, q) => q.score - p.score).find((s) => this.fly(b, s.perch, s.at));
    if (!best) {
      b.stuck = this.time.value + 0.5;
      return;
    }
    if (!b.spec.together) return;
    // The rest of the flock close by follows within a moment, to land beside it.
    for (const o of b.flock) {
      if (o === b || o.flight || o.asleep || o.retiring || o.pos.distanceTo(b.pos) > 5) continue;
      o.fleeAt = this.time.value + 0.05 + Math.random() * 0.35;
      o.threat.copy(threat);
      o.to.copy(best.at);
      o.join = best.perch;
    }
  }

  /** A shot or a blast at `at`: every bird within `radius` takes off at once. */
  scare(at: V3, radius: number): void {
    for (const b of this.birds) {
      if (b.flight || b.asleep || !this.awake[b.spec.site] || b.pos.distanceTo(at) > radius) continue;
      b.fleeAt = this.time.value + Math.random() * 0.25;
      b.threat.copy(at);
      b.join = null; // each finds its own way out
    }
  }

  update(dt: number, eye: V3): void {
    this.time.value += dt;
    const now = this.time.value;
    const was = this.awake;
    this.awake = SITES.map((s, i) => eye.distanceTo(s) < AWAKE[i]);
    let any = false;
    for (const b of this.birds) {
      const s = b.spec.site;
      if (!this.awake[s]) continue;
      // You have just come near: by night they are all at their roost, by day none is.
      if (!was[s]) this.settle(b, atRoost(mood.night, b.bed, false));
      if (b.asleep && !atRoost(mood.night, b.bed, true)) this.rise(b);
      if (b.asleep) continue;
      any = true;
      if (b.flight) this.flying(b, now, dt);
      else this.perched(b, now, dt, eye);
      this.place(b);
    }
    this.group.visible = any;
    if (!any) return;
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
    for (const a of [...this.poses, ...this.looks]) a.needsUpdate = true;
  }

  /** Put it where it is by night (`asleep`), or on a perch by day, without a flight. */
  private settle(b: Bird, asleep: boolean): void {
    if (asleep) {
      const perch = b.spec.roost[Math.floor(Math.random() * b.spec.roost.length)];
      const at = perch && this.spot(perch);
      if (at) {
        b.perch = perch;
        b.pos.copy(at);
        if ('hedge' in perch) b.pos.y -= DEEP;
      }
      this.vanish(b);
    } else if (b.asleep || b.retiring) {
      Object.assign(b, { asleep: false, retiring: false, flight: null, act: null, wings: 0, pitch: 0, flare: 0, bow: 0 });
      b.perch = b.spec.perches[Math.floor(Math.random() * b.spec.perches.length)];
      b.pos.copy(this.spot(b.perch) ?? b.pos);
      b.nextMove = this.time.value + 5 + Math.random() * b.spec.restless;
    }
  }

  private vanish(b: Bird): void {
    Object.assign(b, { asleep: true, retiring: false, flight: null, act: null, wings: 0, fleeAt: Infinity, join: null });
    this.place(b);
  }

  /** To its roost: the nearest hedge it has a way to, or one of the trees. Without either it is gone where it sits. */
  private retire(b: Bird): void {
    const spots = b.spec.roost.flatMap((perch) => {
      const at = this.spot(perch, b.pos);
      return at ? [{ perch, at, far: at.distanceTo(b.pos) + ('tree' in perch ? 100 : 0) }] : []; // a hedge before any tree
    }).sort((p, q) => p.far - q.far);
    // Not all of them to the one nearest tree.
    const some = spots[0] && 'tree' in spots[0].perch ? spots.slice(0, 6).sort(() => Math.random() - 0.5) : spots.slice(0, 6);
    if (some.some((s) => (s.at.distanceTo(b.pos) < 0.5 ? this.slip(b, 'in') : this.fly(b, s.perch, s.at)))) b.retiring = true;
    else this.vanish(b);
  }

  /** Light again: out of its hedge where it went in, or from its tree back to the garden. */
  private rise(b: Bird): void {
    const tree = 'tree' in b.perch;
    if (tree) {
      if (this.time.value < b.stuck) return;
      const perch = b.spec.perches[Math.floor(Math.random() * b.spec.perches.length)];
      const to = this.spot(perch);
      if (!to || !this.fly(b, perch, to)) {
        b.stuck = this.time.value + 1;
        return;
      }
      b.wings = 1;
    }
    b.asleep = b.retiring = false;
    b.nextMove = this.time.value + 1 + Math.random() * 12;
    if ('hedge' in b.perch) this.slip(b, 'out');
  }

  /** Down into the hedge it sits on, or up out of it. */
  private slip(b: Bird, act: 'in' | 'out'): boolean {
    Object.assign(b, { act, a0: this.time.value, aDur: SLIP });
    b.from.copy(b.pos);
    if (act === 'in') b.to.copy(b.pos).setY(b.pos.y - DEEP);
    else {
      b.to.copy(b.pos).setY(b.pos.y + DEEP);
      b.nextAct = this.time.value + SLIP + 0.5 + Math.random();
    }
    return true;
  }

  /** After a mate of its flock, to land beside where that one went (`to`). */
  private follow(b: Bird, perch: Perch): void {
    const at = this.spot(perch, b.to);
    if (at) this.fly(b, perch, at);
  }

  private flying(b: Bird, now: number, dt: number): void {
    const { way } = b.flight!;
    const s = Math.min(1, (now - b.t0) / b.dur);
    const t = b.flight!.at(s);
    const { x, y, z } = along(way, t, _at);
    b.pos.set(x, y, z);
    heading(way, t, _way);
    const flat = Math.hypot(_way.x, _way.z);
    if (flat > 1e-3 * Math.abs(_way.y)) b.yaw = Math.atan2(_way.x, _way.z); // straight up it keeps the way it looks
    b.pitch = THREE.MathUtils.clamp(-Math.atan2(_way.y, flat) * 0.6, -0.5, 0.5);
    const left = b.dur - (now - b.t0);
    const sp: Species = SPECIES[b.spec.kind];
    // Up in front, tail spread, deep beats: to push off, and to brake over the last half second.
    b.flare = Math.max(THREE.MathUtils.smoothstep(-left, -0.5, -0.12), 0.45 * (1 - THREE.MathUtils.smoothstep(now - b.t0, 0.1, 0.45)));
    if (sp.rest && now > b.turnAt) {
      b.resting = !b.resting && left > 0.8 + sp.rest;
      b.turnAt = now + (b.resting ? sp.rest : sp.burst) * (0.7 + 0.6 * Math.random());
    }
    const shut = b.resting && !!sp.bounds;
    b.wings = THREE.MathUtils.clamp(b.wings + dt * (shut ? -22 : 16), shut ? 0.12 : 0, 1);
    // A glide holds the wings where they are level, a quarter into the beat; it beats on to there first.
    const on = Math.min(0.3, dt * sp.flap * (1 + 0.25 * b.flare));
    const to = b.resting && !shut ? (1.2501 - b.beat) % 1 : 1; // (a hair past it, or rounding would start another beat)
    b.beat = (b.beat + Math.min(to, on)) % 1;
    if (s < 1) return;
    // Landed: face across a line, otherwise on as it flew; settle before doing anything.
    b.flight = null;
    b.pitch = 0;
    if (b.retiring && 'tree' in b.perch) {
      this.vanish(b); // among the branches
      return;
    }
    if ('line' in b.perch) b.yaw = this.across(b.perch.line, b.yaw);
    b.nextAct = now + 0.5 + Math.random();
    b.nextMove = now + b.spec.restless * (0.5 + Math.random());
  }

  private perched(b: Bird, now: number, dt: number, eye: V3): void {
    b.wings = Math.max(0, b.wings - dt * 6);
    b.flare = Math.max(0, b.flare - dt * 5);
    if (now > b.nextLook) {
      b.lookTo = (Math.random() - 0.5) * 2.2;
      b.nextLook = now + 0.35 + Math.random() ** 2 * 3;
    }
    b.look += THREE.MathUtils.clamp((b.act === 'peck' ? 0 : b.lookTo) - b.look, -dt * 13, dt * 13); // in quick turns, then still
    if (b.act === 'in' || b.act === 'out') {
      const f = Math.min(1, (now - b.a0) / b.aDur);
      b.pos.lerpVectors(b.from, b.to, f * f * (3 - 2 * f));
      if (f < 1) return;
      const [act] = [b.act, (b.act = null)];
      if (act === 'in') this.vanish(b);
      return;
    }
    if (atRoost(mood.night, b.bed, b.retiring)) {
      if (b.retiring && 'hedge' in b.perch) this.slip(b, 'in');
      else this.retire(b);
      return;
    }
    b.retiring = false;
    // Too close: off, away from you. A flock mate's or a shot's alarm: off after the moment set.
    if (now >= b.fleeAt) {
      b.fleeAt = Infinity;
      if (!b.join) this.flee(b, b.threat);
      else if (b.to.distanceTo(b.pos) > 2) this.follow(b, b.join); // already beside it, or no way there: stays
      b.join = null;
      return;
    }
    if (eye.distanceTo(b.pos) < b.spec.flee) {
      this.flee(b, eye);
      return;
    }
    // Now and then to another spot (a flock goes together).
    if (now > b.nextMove) {
      const perch = b.spec.perches[Math.floor(Math.random() * b.spec.perches.length)];
      const to = this.spot(perch);
      if (to && to.distanceTo(b.pos) > 2 && to.distanceTo(eye) > b.spec.flee * 1.5 && this.fly(b, perch, to)) {
        if (b.spec.together) {
          for (const o of b.flock) {
            if (o === b || o.flight || o.asleep || o.retiring) continue;
            o.fleeAt = now + 0.1 + Math.random() * 0.8;
            o.to.copy(to);
            o.join = perch;
          }
        }
      } else b.nextMove = now + 3;
      return;
    }
    // Hops, pecks and turns.
    if (b.act) {
      const f = Math.min(1, (now - b.a0) / b.aDur);
      if (b.act === 'hop') {
        b.pos.lerpVectors(b.from, b.to, f);
        if (!(SPECIES[b.spec.kind] as Species).walks) b.pos.y += Math.sin(f * Math.PI) * 0.045 * b.scale;
        else b.bow = Math.sin(f * Math.PI) * 0.14; // its head nods with each step
      } else if (b.act === 'peck') b.bow = Math.sin(f * Math.PI) ** 0.6 * this.joints[b.mesh].bow * ('area' in b.perch ? 1 : 0.55);
      else b.yaw = b.yaw0 + (b.yaw1 - b.yaw0) * f;
      if (f >= 1) {
        b.act = null;
        b.bow = 0;
      }
      return;
    }
    if (now < b.nextAct) return;
    const ground = 'area' in b.perch;
    const r = Math.random();
    b.a0 = now;
    if (ground && r < 0.45) {
      const walks = (SPECIES[b.spec.kind] as Species).walks;
      const step = (walks ? 0.22 : 0.1 + Math.random() * 0.15) * b.scale;
      const [x0, z0, x1, z1] = (b.perch as { area: [number, number, number, number] }).area;
      const x = b.pos.x + Math.sin(b.yaw) * step;
      const z = b.pos.z + Math.cos(b.yaw) * step;
      if (x > x0 && x < x1 && z > z0 && z < z1 && this.top(x, z) - this.groundY(x, z) < OFF[1]) {
        b.act = 'hop';
        b.aDur = walks ? 0.45 : 0.16;
        b.from.copy(b.pos);
        b.to.set(x, this.groundY(x, z), z);
      } else this.turn(b, Math.PI * (0.6 + Math.random() * 0.8));
    } else if (r < (ground ? 0.75 : 0.3)) {
      b.act = 'peck';
      b.aDur = ground ? 0.3 : 0.5;
    } else this.turn(b, ground ? (Math.random() - 0.5) * 3 : 'line' in b.perch && Math.random() < 0.5 ? Math.PI : (Math.random() - 0.5) * 1.2);
    b.nextAct = now + (ground ? 0.3 + Math.random() * 1.6 : 1.5 + Math.random() * 4);
  }

  private turn(b: Bird, by: number): void {
    b.act = 'turn';
    b.aDur = 0.12 + Math.abs(by) * 0.05;
    b.yaw0 = b.yaw;
    b.yaw1 = b.yaw + by;
  }

  /** Its matrix and pose into its species' mesh. */
  private place(b: Bird): void {
    this.e.set(b.pitch, b.yaw, 0);
    this.q.setFromEuler(this.e);
    this.s.setScalar(b.asleep ? 0 : b.scale / SPECIES[b.spec.kind].scale);
    this.m.compose(b.pos, this.q, this.s);
    this.meshes[b.mesh].setMatrixAt(b.slot, this.m);
    this.poses[b.mesh].setXYZW(b.slot, b.wings, b.beat, b.flare, b.bow);
    this.looks[b.mesh].setX(b.slot, b.look);
  }

  /** Birds that are sitting near a point, for their songs: where, and which kind. */
  sitting(at: V3, radius: number): { pos: V3; kind: Kind }[] {
    return this.birds.filter((b) => !b.flight && !b.asleep && this.awake[b.spec.site] && b.pos.distanceTo(at) < radius).map((b) => ({ pos: b.pos, kind: b.spec.kind }));
  }
}

export type BirdKind = Kind;
