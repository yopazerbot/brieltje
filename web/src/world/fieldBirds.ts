import * as THREE from 'three';
import { sound } from '../sound';
import { BIRD_FORMS, DRAKE, HEN } from './birdKinds';
import { BIRD_POSE, birdShape, type Form, type Joints } from './birdShape';
import { mood } from './mood';
import { atRoost } from './outNow';
import { terrain } from './terrain';

/**
 * Birds over the countryside, all made in code and moved by their vertex shader on one clock:
 *
 * - rooks and jackdaws wheeling over the fields in loose flocks, flapping and gliding;
 * - crows feeding on the bare fields (tools/countryside.py says where), pecking and looking round.
 *   Come within about 25 m and the group flies up cawing, circles a while and lands again;
 *   As it gets dark they and the rooks leave for their roost far away, and they are back when it is light.
 *   Two of the groups are black-headed gulls, which spend the winter on the fields here;
 * - mallards on the ponds and the wider ditches, paddling slowly round, now and then upending to
 *   feed with their tails in the air, quacking when you are near.
 *
 * Each flock, group and pond is a draw call of its own, made only when it is in view: with the full shapes
 * (world/birdShape.ts) close by, light ones further off. The processor has a few distance checks a frame and the moment
 * a group took off. Purely for the look, so each player's own clock.
 */

const CAW_GAP = 0.35;
/** To the roost and back: m/s, and s until they are out of sight (their flocks are drawn to 700 m) */
const AWAY = 15;
const GONE = 64;
/** m from the eye within which the birds have their full shape (not on Low) */
const NEAR = 45;
/** Which of the feeding groups are gulls */
const GULLS = [1, 4];

/** Browsers keep sound off until the first click or key: no sounds (nor an audio context) before. */
export const awake = (): boolean => (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;

/** A shape with its instances' numbers, for one flock: `each` are shared between the near one and the far one. */
function many(form: Form, fine: boolean, each: Record<string, THREE.InstancedBufferAttribute>): { geometry: THREE.InstancedBufferGeometry; joints: Joints } {
  const { geometry: one, joints } = birdShape(form, fine);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(one.index);
  for (const [name, a] of Object.entries({ ...one.attributes, ...each })) geometry.setAttribute(name, a);
  geometry.instanceCount = Object.values(each)[0].count;
  return { geometry, joints };
}

const ROTATIONS = `
  mat3 bRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
  mat3 bRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
  mat3 bRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }`;

/**
 * A shader for the birds in the air and on the ground: where each is comes from its numbers and the clock. `beats`: how often
 * its wings beat a second (a rook 2.5, a gull 3).
 */
function birdMaterial(time: { value: number }, roost: { value: THREE.Vector4 }, joints: Joints, beats: number, rough: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.birdTime = time;
    shader.uniforms.roost = roost;
    shader.uniforms.birdBeats = { value: beats };
    shader.uniforms.birdBow = { value: joints.bow };
    shader.uniforms.birdWing = { value: new THREE.Vector4(...joints.wing) };
    shader.uniforms.birdTurns = { value: new THREE.Vector4(...joints.turns) };
    shader.uniforms.birdUpright = { value: joints.upright };
    const pose = (what: string, way: number) => `birdPose(${what}, aOpen, birdWing, birdTurns, birdUpright, fly, strong, look, ${way.toFixed(1)})`;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aOpen; // its wings spread (world/birdShape.ts)
        attribute vec4 home; // flock: its middle and size; crow: where it feeds and which way it faces
        attribute vec4 bird; // its own number, flock (0) or crow (1), when it took off, its size
        uniform float birdTime;
        uniform float birdBeats;
        uniform float birdBow;
        uniform vec4 birdWing;
        uniform vec4 birdTurns;
        uniform float birdUpright;
        ${BIRD_POSE}
        uniform vec4 roost; // on their way to it: which way it lies (x, z), seconds since they left, and 1 leaving, -1 coming back, 0 neither
        ${ROTATIONS}
        // How far off they are so many seconds from now; no two leave at the same moment, nor in the same direction.
        vec3 awayAt(float later, float s) {
          float gone = max(0.0, roost.z + later * roost.w - 3.0 * s);
          return ${AWAY.toFixed(1)} * gone * vec3(roost.x - roost.y * 0.12 * (s - 0.5), 0.06, roost.y + roost.x * 0.12 * (s - 0.5));
        }
        vec3 flockAt(float t, float s) {
          // The flock wheels round its middle and drifts; each bird keeps its own place in it, loosely.
          vec3 c = home.xyz + vec3(home.w * cos(t * 0.11), 5.0 * sin(t * 0.21), home.w * 0.7 * sin(t * 0.11))
            + vec3(40.0 * sin(t * 0.013), 0.0, 40.0 * cos(t * 0.017));
          return c + vec3(7.0 * sin(t * 0.5 + s * 6.3), 2.5 * sin(t * 0.7 + s * 3.1), 7.0 * cos(t * 0.43 + s * 4.7)) * (0.5 + s);
        }
        vec3 crowAt(float t, float s, out float air) {
          float f = t - bird.z;
          air = (f > 0.0 && f < 34.0) ? smoothstep(0.0, 2.5, f) * (1.0 - smoothstep(27.0, 34.0, f)) : 0.0;
          air = max(air, smoothstep(0.0, 4.0, roost.z)); // up before they go, down again once they are back
          vec3 c = home.xyz + vec3(12.0 * cos(s * 6.0), 0.0, 12.0 * sin(s * 6.0));
          float a = f * 0.33 + s * 6.28;
          vec3 circling = c + vec3((16.0 + 8.0 * s) * cos(a), 9.0 + 4.0 * s, (16.0 + 8.0 * s) * sin(a));
          return mix(home.xyz, circling, air);
        }
        float glance(float k, float s) { return 1.8 * fract(sin(k * 12.9898 + s * 78.233) * 43758.5453) - 0.9; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float s = bird.x;
        float air = 1.0;
        vec3 at, ahead;
        if (bird.y < 0.5) {
          at = flockAt(birdTime, s) + awayAt(0.0, s);
          ahead = flockAt(birdTime + 0.15, s) + awayAt(0.15, s);
        } else {
          float air2;
          at = crowAt(birdTime, s, air) + awayAt(0.0, s + 1.4);
          ahead = crowAt(birdTime + 0.15, s, air2) + awayAt(0.15, s + 1.4);
        }
        vec3 v = ahead - at;
        float flying = step(0.02, air);
        float yaw = flying > 0.5 ? atan(v.x, v.z) : home.w + 0.4 * sin(birdTime * 0.3 + s * 9.0);
        float climb = flying > 0.5 ? atan(v.y, length(v.xz) + 1e-3) : 0.0;
        // On the ground: a few quick pecks, then it stands and looks about, its head turning in jerks.
        float peck = (1.0 - flying) * pow(max(0.0, sin(birdTime * 4.6 + s * 30.0)), 4.0) * step(0.1, sin(birdTime * 0.31 + s * 50.0));
        float when = birdTime * 0.8 + s * 17.0;
        float look = (1.0 - step(0.01, peck)) * mix(glance(floor(when) - 1.0, s), glance(floor(when), s), smoothstep(0.0, 0.12, fract(when)));
        // In the air it beats and glides by turns; taking off and landing it beats hard, and it brakes over the last metres.
        float since = birdTime - bird.z;
        float down = bird.y * max(step(20.0, since) * step(since, 34.0), step(roost.w, -0.5)) * smoothstep(0.3, 0.05, air) * flying;
        float strong = mix(1.15, 0.25 + 0.75 * smoothstep(-0.2, 0.3, sin(birdTime * 0.9 + s * 13.0)), smoothstep(0.1, 0.9, air));
        vec4 fly = vec4(smoothstep(0.0, 0.03, air), fract(birdTime * birdBeats * (0.92 + 0.16 * s) + s * 7.0), down, birdBow * peck);
        mat3 bRot = bRotY(yaw) * bRotX(-climb) * bRotZ(flying * -0.25 * sign(sin(s * 7.0)));
        objectNormal = bRot * ${pose('objectNormal', 0)};`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = bRot * (${pose('position', 1)} * bird.w) + at;`,
      );
  };
  mat.customProgramCacheKey = () => 'birds';
  return mat;
}

/** A call, made in code: a crow's hoarse, falling "kraa", or a gull's higher, thinner "kree-ar" that bends up first. */
function caw(at: THREE.Vector3, when = 0, gull = false): void {
  if (!awake()) return;
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y, at.z, 8);
  if (!ctx || !dest) return;
  const t = ctx.currentTime + when;
  const len = (0.28 + Math.random() * 0.12) * (gull ? 1.25 : 1);
  const f0 = (520 + Math.random() * 160) * (gull ? 1.7 : 1);
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t);
  if (gull) o.frequency.exponentialRampToValueAtTime(f0 * 1.3, t + len * 0.35);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.72, t + len);
  // Hoarseness: the tone's loudness rattles quickly.
  const rasp = ctx.createOscillator();
  rasp.type = 'square';
  rasp.frequency.value = 70 + Math.random() * 30;
  const raspGain = ctx.createGain();
  raspGain.gain.value = 0.45;
  const g = ctx.createGain();
  g.gain.value = 0.55;
  rasp.connect(raspGain).connect(g.gain);
  const throat = ctx.createBiquadFilter();
  throat.type = 'bandpass';
  throat.Q.value = 3;
  throat.frequency.value = gull ? 2700 : 1300;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.45, t + 0.03);
  env.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(throat).connect(g).connect(env).connect(dest);
  o.start(t);
  rasp.start(t);
  o.stop(t + len + 0.05);
  rasp.stop(t + len + 0.05);
}

/** Calls from a spot: n caws in a row. */
export function caws(at: THREE.Vector3, n: number, gulls = false): void {
  for (let i = 0; i < n; i++) caw(at, i * (CAW_GAP + Math.random() * 0.25), gulls);
}

/** A flock over the fields, or a group feeding on them (`feeds`): where, its birds' numbers, and its two shapes. */
interface Flock {
  at: THREE.Vector3;
  feeds: boolean;
  gulls: boolean;
  /** When it was last sent up, and its birds' numbers: the third of each when that one took off */
  flushed: number;
  bird: THREE.InstancedBufferAttribute;
  near: THREE.Mesh;
  far: THREE.Mesh;
}

export class Birds {
  readonly group = new THREE.Group();
  /** On Low: the light shapes only */
  low = false;
  private time = { value: 0 };
  private flocks: Flock[] = [];
  private sphere = new THREE.Sphere();
  /** Which way their roost lies, s since they left for it (GONE: there), and whether they are on the way there or back */
  private readonly roost = { value: new THREE.Vector4(-0.62, -0.785, 0, 0) };
  private was = 0;

  /** `flocks`: middles of the flocks over the fields; `crows`: where groups feed [x, z, how many]. */
  constructor(flocks: [number, number][], crows: [number, number, number][], ground: number) {
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const materials = new Map<boolean, THREE.Material>();
    const add = (at: THREE.Vector3, feeds: boolean, gulls: boolean, home: number[], bird: number[]) => {
      const each = { home: new THREE.InstancedBufferAttribute(new Float32Array(home), 4), bird: new THREE.InstancedBufferAttribute(new Float32Array(bird), 4) };
      const [near, far] = [true, false].map((fine) => {
        const { geometry, joints } = many(gulls ? BIRD_FORMS.gull : BIRD_FORMS.crow, fine, each);
        if (!materials.has(gulls)) materials.set(gulls, birdMaterial(this.time, this.roost, joints, gulls ? 3 : 2.6, gulls ? 0.8 : 0.42));
        const mesh = new THREE.Mesh(geometry, materials.get(gulls));
        mesh.frustumCulled = false; // placed by the shader; drawn when the flock is in view (update)
        mesh.raycast = () => {};
        this.group.add(mesh);
        return mesh;
      });
      this.flocks.push({ at, feeds, gulls, flushed: -1000, bird: each.bird, near, far });
    };
    for (const [x, z] of flocks) {
      const y = ground + terrain.height(x, z) + 34;
      const [home, bird]: number[][] = [[], []];
      for (let i = 0; i < 28; i++) {
        home.push(x, y, z, 50);
        bird.push(rand(), 0, -1000, 0.78 + rand() * 0.25); // jackdaws among the rooks
      }
      add(new THREE.Vector3(x, y, z), false, false, home, bird);
    }
    crows.forEach(([x, z, n], k) => {
      const [home, bird]: number[][] = [[], []];
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const d = 1 + rand() * 9;
        const cx = x + Math.cos(a) * d;
        const cz = z + Math.sin(a) * d;
        home.push(cx, ground + terrain.height(cx, cz), cz, rand() * Math.PI * 2);
        bird.push(rand(), 1, -1000, 0.94 + rand() * 0.12);
      }
      add(new THREE.Vector3(x, ground + terrain.height(x, z), z), true, GULLS.includes(k), home, bird);
    });
  }

  /** Every frame: the clock, which flocks are in view, and a group that you come near flies up. */
  update(eye: THREE.Vector3, frustum: THREE.Frustum): void {
    const now = performance.now() / 1000;
    this.time.value = now;
    // To their roost as it gets dark, back as it gets light; a page that begins by night has them there.
    const r = this.roost.value;
    const asleep = atRoost(mood.night, 0.5, r.w > 0 || r.z >= GONE);
    const leaving = asleep && r.z === 0 && this.was > 0;
    const pace = asleep && mood.night > 0.85 ? 6 : 1; // night all at once (it was picked by hand): nobody sees them hurry
    r.z = this.was ? THREE.MathUtils.clamp(r.z + (asleep ? pace : -1) * Math.min(0.1, now - this.was), 0, GONE) : asleep ? GONE : 0;
    r.w = r.z === 0 || r.z === GONE ? 0 : asleep ? 1 : -1;
    this.was = now;
    const off = AWAY * r.z;
    for (const f of this.flocks) {
      const { at } = f;
      const flat = Math.hypot(eye.x - at.x, eye.z - at.z);
      if (f.feeds && leaving && flat < 250) caws(at.clone().setY(at.y + 4), 4, f.gulls);
      // Where the flock is now (the shader's own sums for its middle).
      const c = f.feeds ? this.sphere.center.copy(at) : this.sphere.center.set(at.x + 50 * Math.cos(now * 0.11) + 40 * Math.sin(now * 0.013), at.y + 5 * Math.sin(now * 0.21), at.z + 35 * Math.sin(now * 0.11) + 40 * Math.cos(now * 0.017));
      c.set(c.x + r.x * off, c.y + 0.06 * off, c.z + r.y * off);
      this.sphere.radius = (f.feeds ? 45 : 25) + off * 0.15;
      const away = c.distanceTo(eye);
      const seen = r.z < GONE && away - this.sphere.radius < (f.feeds ? 350 : 700) && frustum.intersectsSphere(this.sphere);
      const near = !this.low && away < NEAR;
      f.near.visible = seen && near;
      f.far.visible = seen && !near;
      if (!f.feeds || r.z > 0 || now - f.flushed < 40 || flat > 25 || eye.y - at.y > 20) continue;
      f.flushed = now;
      const arr = f.bird.array as Float32Array;
      for (let i = 0; i < f.bird.count; i++) arr[i * 4 + 2] = now + Math.random() * 0.6;
      f.bird.needsUpdate = true;
      caws(at.clone().setY(at.y + 2), 3 + Math.floor(Math.random() * 3), f.gulls);
    }
  }

  /** The crows' feeding spots (for calls from afar). */
  get spots(): THREE.Vector3[] {
    return this.flocks.filter((f) => f.feeds && !f.gulls).map((f) => f.at);
  }
}

/** A duck floats this deep (m of its belly under water). */
const AFLOAT = 0.053;
/** m from a pond within which its ducks are drawn, and have their full shape (not on Low) */
const DUCKS = [160, 40];

/** Ducks paddling round on a pond: where each is comes from its pond, its number and the clock. */
function duckMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.duckTime = time;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 drake; // his colours and hers
        attribute vec3 hen;
        attribute vec4 pond; // its middle, the water's height, the room on it
        attribute vec4 duck; // its own number, drake (1) or duck (0)
        uniform float duckTime;
        varying vec3 vDuckColor;
        ${ROTATIONS}
        vec2 paddle(float t, float s) {
          float turn = (s > 0.5 ? 1.0 : -1.0) * (0.05 + 0.05 * s);
          float a = t * turn + s * 6.28;
          float r = pond.w * (0.3 + 0.6 * (0.5 + 0.5 * sin(t * 0.031 + s * 17.0)));
          return pond.xz + r * vec2(cos(a), sin(a));
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float s = duck.x;
        vec2 here = paddle(duckTime, s);
        vec2 next = paddle(duckTime + 0.5, s);
        float yaw = atan(next.x - here.x, next.y - here.y);
        // Now and then it upends to feed: tail up, head under.
        float upend = smoothstep(0.93, 0.97, sin(duckTime * 0.15 + s * 9.0));
        mat3 dRot = bRotY(yaw) * bRotX(upend * 1.75 + 0.03 * sin(duckTime * 1.9 + s * 4.0));
        objectNormal = dRot * objectNormal;
        vDuckColor = duck.y > 0.5 ? drake : hen;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = dRot * (position - vec3(0.0, ${AFLOAT}, 0.0)) + vec3(here.x, pond.y + 0.01 + 0.008 * sin(duckTime * 1.7 + s * 5.0), here.y);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDuckColor;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vDuckColor;');
  };
  mat.customProgramCacheKey = () => 'ducks';
  return mat;
}

/** A quack, made in code: a short nasal buzz that drops. */
function quack(at: THREE.Vector3, when: number): void {
  if (!awake()) return;
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y, at.z, 3);
  if (!ctx || !dest) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(420, t);
  o.frequency.exponentialRampToValueAtTime(250, t + 0.16);
  const nose = ctx.createBiquadFilter();
  nose.type = 'bandpass';
  nose.Q.value = 4;
  nose.frequency.setValueAtTime(1500, t);
  nose.frequency.exponentialRampToValueAtTime(900, t + 0.16);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.6, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(nose).connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.2);
}

export class Ducks {
  readonly group = new THREE.Group();
  /** On Low: the light shapes only */
  low = false;
  private time = { value: 0 };
  private ponds: { at: THREE.Vector3; room: number; near: THREE.Mesh; far: THREE.Mesh }[] = [];
  private sphere = new THREE.Sphere();
  private quackIn = 6;

  /** `ponds`: [x, z, room, water height, how many] each. */
  constructor(ponds: [number, number, number, number, number][]) {
    let seed = 5;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const material = duckMaterial(this.time);
    const hens = [true, false].map((fine) => birdShape(HEN, fine).geometry.attributes.color);
    for (const [x, z, room, y, n] of ponds) {
      const pond: number[] = [];
      const duck: number[] = [];
      // In pairs: a drake and a duck with nearly the same number keep together.
      for (let i = 0; i < n; i++) {
        const s = i % 2 ? duck[duck.length - 4] + 0.004 : rand();
        pond.push(x, y, z, room);
        duck.push(s, i % 2 ? 0 : 1, 0, 0);
      }
      const each = { pond: new THREE.InstancedBufferAttribute(new Float32Array(pond), 4), duck: new THREE.InstancedBufferAttribute(new Float32Array(duck), 4) };
      const [near, far] = [true, false].map((fine, k) => {
        const { geometry } = many(DRAKE, fine, each);
        geometry.setAttribute('drake', geometry.attributes.color);
        geometry.setAttribute('hen', hens[k]);
        for (const unused of ['color', 'aOpen']) geometry.deleteAttribute(unused);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false; // placed by the shader; drawn when the pond is near and in view (update)
        mesh.raycast = () => {};
        this.group.add(mesh);
        return mesh;
      });
      this.ponds.push({ at: new THREE.Vector3(x, y, z), room, near, far });
    }
  }

  update(dt: number, eye: THREE.Vector3, frustum: THREE.Frustum): void {
    this.time.value = performance.now() / 1000;
    // Beyond about 160 m a duck is a pixel or two: only near ponds in view are drawn.
    for (const p of this.ponds) {
      const away = p.at.distanceTo(eye);
      const seen = away < DUCKS[0] && frustum.intersectsSphere(this.sphere.set(p.at, p.room + 1));
      const near = !this.low && away < DUCKS[1];
      p.near.visible = seen && near;
      p.far.visible = seen && !near;
    }
    this.quackIn -= dt;
    if (this.quackIn > 0) return;
    this.quackIn = 7 + Math.random() * 14;
    const near = this.ponds.find((p) => p.at.distanceTo(eye) < 35);
    if (near) {
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) quack(near.at, i * (0.22 + i * 0.03));
    }
  }
}
