import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mood } from '../mood';
import { loadFile } from '../textureFiles';

/**
 * The parts of the Zombies game's gear (tools/gear.py, public/models/gear/) and how they are drawn, for Medium and up:
 * the set `gear` (the turret, the claymore, the music box and the rewards of the street) and the set `wood` (the rows of
 * stakes). A set is one atlas and one material. Everything of a set that is out is one GearBatch: a list of parts with
 * where each stands, made again each time something moves, drawn at once (three's BatchedMesh), each part with a lighter
 * copy for further off. What stands still a while further off (a row of stakes, a turret's legs) is made into one piece
 * of its own: one draw instead of twenty.
 *
 * What a part looks like at the moment goes along in its colour, which is read as four numbers: how far it is painted
 * (paintball's pink), how much it glows, the glow's hue (GLOW), and how open it stands to rain and snow.
 */

export type GearSet = 'gear' | 'wood';
/** A glow's hue: hot steel, or a lamp's green, amber, red, white. Past 1.5: lit a little in its own colours. On wood, under 1.5: how worn it is. */
export const GLOW = { heat: 0, green: 0.25, amber: 0.5, red: 0.75, white: 1 } as const;
const BASE = '/models/gear';
const PINK = new THREE.Color('#ff5fa2');

/** The weather on all of them: wet, snow lying, frost. */
const sky = { gearWet: { value: 0 }, gearSnow: { value: 0 }, gearFrost: { value: 0 } };
/** Each frame. */
export function gearWeather(): void {
  sky.gearWet.value = mood.wet;
  sky.gearSnow.value = mood.snow;
  sky.gearFrost.value = Math.max(0, mood.night - 0.4) * 1.6 * Math.min(1, mood.snow * 3) * (1 - mood.wet);
}

export interface Kit {
  /** Every part with its lighter copies: [near, middle, far] */
  parts: Map<string, THREE.BufferGeometry[]>;
  material: THREE.MeshStandardMaterial;
}

const kits = new Map<GearSet, Promise<Kit | null>>();

/** Fetch a set (once); null when it can't be fetched. */
export function loadKit(set: GearSet, renderer: THREE.WebGLRenderer): Promise<Kit | null> {
  let k = kits.get(set);
  if (!k) kits.set(set, (k = fetchKit(set, renderer).catch(() => null)));
  return k;
}

async function fetchKit(set: GearSet, renderer: THREE.WebGLRenderer): Promise<Kit | null> {
  const map = (kind: string, colour: boolean) => {
    const got = loadFile(`${BASE}/${set}_${kind}.ktx2`, `${BASE}/${set}_${kind}.webp`, colour, renderer, { flipY: false });
    got.texture.anisotropy = 4;
    return got;
  };
  const [color, normal, orm] = [map('color', true), map('normal', false), map('orm', false)];
  const [gltf, ...ok] = await Promise.all([new GLTFLoader().loadAsync(`${BASE}/${set}.glb`), color.ready, normal.ready, orm.ready]);
  if (!ok.every(Boolean)) return null;
  const parts = new Map<string, THREE.BufferGeometry[]>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const [, name, level] = /^(.*?)(?:_([12]))?$/.exec(m.name)!;
    const list = parts.get(name) ?? [];
    list[Number(level ?? 0)] = plain(m.geometry, m.matrixWorld);
    parts.set(name, list);
  });
  for (const list of parts.values()) for (const k of [1, 2]) list[k] ??= list[k - 1];
  const material = new THREE.MeshStandardMaterial({ map: color.texture, normalMap: normal.texture, roughnessMap: orm.texture, metalnessMap: orm.texture, roughness: 1, metalness: 1 });
  material.name = `gear-${set}`;
  dress(material, set === 'wood');
  return { parts, material };
}

/** A part's numbers as plain floats, in metres (the file packs them small). */
function plain(g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = a.getComponent(i, k);
    out.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
  }
  out.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index!.array), 1));
  out.applyMatrix4(m);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** The paint, the glow and the weather, in the standard material. */
function dress(m: THREE.MeshStandardMaterial, wood: boolean): void {
  m.userData.colorAlpha = true; // the fourth number says how much of the weather a part gets (web/leanThree.ts)
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sky, { gearPink: { value: PINK } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGear;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGear = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform float gearWet, gearSnow, gearFrost;
        uniform vec3 gearPink;
        varying vec3 vGear;`)
      // The instance's colour is no colour here.
      .replace('#include <color_fragment>', /* glsl */ `
        #ifdef USE_COLOR_ALPHA
          vec4 gearTone = vColor;
        #else
          vec4 gearTone = vec4( 0.0, 0.0, 0.0, 1.0 ); // one drawn by itself (a grenade in the air)
        #endif
        ${wood ? /* glsl */ `if ( gearTone.b > 0.01 && gearTone.b < 1.5 ) {
          // Worn: raw places where it splintered, along the grain (which runs along v in the wood's picture).
          vec2 g = vMapUv * vec2( 260.0, 48.0 ), c = floor( g ), f = fract( g );
          const vec2 k = vec2( 12.99, 78.23 );
          vec4 h = fract( sin( vec4( dot( c, k ), dot( c + vec2( 1.0, 0.0 ), k ), dot( c + vec2( 0.0, 1.0 ), k ), dot( c + 1.0, k ) ) ) * 43758.55 );
          f = f * f * ( 3.0 - 2.0 * f );
          float raw = smoothstep( 0.92 - 0.42 * gearTone.b, 1.0 - 0.36 * gearTone.b, mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.56, 0.43, 0.27 ), raw * 0.7 );
        }` : ''}
        if ( gearTone.r > 0.01 ) diffuseColor.rgb = mix( diffuseColor.rgb, gearPink * ( 0.42 + 1.25 * sqrt( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ) ), gearTone.r );`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gearTone.r;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        float gearUp = dot( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
        float gearGrain = texture2D( roughnessMap, vRoughnessMapUv * 3.0 ).g;
        if ( gearWet > 0.01 ) {
          float soak = gearWet * gearTone.a * smoothstep( -0.75, 0.35, gearUp );
          diffuseColor.rgb *= 1.0 - ${wood ? '0.52' : '0.22'} * soak * ( 1.0 - metalnessFactor );
          roughnessFactor = mix( roughnessFactor, ${wood ? '0.42' : '0.16'}, soak * ${wood ? '0.75' : '0.8'} );
        }
        if ( gearSnow > 0.01 ) {
          float lies = gearTone.a * smoothstep( 0.0, 0.5, gearSnow ) * smoothstep( 0.30, 0.62, gearUp + 0.34 * ( gearGrain - 0.55 ) );
          float rime = gearTone.a * gearFrost * smoothstep( -0.2, 0.7, gearUp + 0.8 * ( gearGrain - 0.5 ) ) * 0.42;
          float white = max( lies, rime );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.89, 0.93 ), white );
          roughnessFactor = mix( roughnessFactor, 0.88, white );
          metalnessFactor *= 1.0 - white;
          normal = normalize( mix( normal, nonPerturbedNormal, 0.75 * lies ) );
        }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        if ( gearTone.g > 0.004 ) {
          vec3 hue = gearTone.b < 0.12 ? mix( vec3( 1.0, 0.07, 0.008 ), vec3( 1.0, 0.34, 0.07 ), gearTone.g * smoothstep( 0.02, 0.30, - vGear.z ) ) * smoothstep( 0.0, 0.22, - vGear.z )
            : gearTone.b < 0.37 ? vec3( 0.10, 1.0, 0.22 ) : gearTone.b < 0.62 ? vec3( 1.0, 0.46, 0.06 ) : gearTone.b < 0.87 ? vec3( 1.0, 0.05, 0.03 ) : vec3( 1.0, 0.86, 0.62 );
          totalEmissiveRadiance += gearTone.b > 1.5 ? diffuseColor.rgb * vec3( 1.0, 0.86, 0.68 ) * gearTone.g * ( 0.55 + 0.45 * abs( normal.z ) ) : hue * gearTone.g * ( gearTone.b < 0.12 ? 1.5 * gearTone.g : 1.7 );
        }`);
  };
  m.customProgramCacheKey = () => `gear-${wood}`;
}

/** What a part looks like now. */
export interface Look {
  paint?: number;
  glow?: number;
  hue?: number;
  /** 0 under a roof, 1 in the open */
  open?: number;
}

/** A place in a batch for something made into one piece: what it is of, how much of it is drawn, when it was last drawn. */
interface Whole { id: number; of: object | null; level: number; used: number }
const MAKES = 2; // pieces made in one picture

const tone = new THREE.Vector4();
const eye = new THREE.Vector3();

export class GearBatch {
  readonly mesh: THREE.BatchedMesh;
  /** m from the eye within which a thing is drawn in full, and past which it is drawn at its lightest */
  near = 6;
  far = 14;
  private readonly ids = new Map<string, number[]>();
  private n = 0;
  private shown = 0;
  private room: number;
  private readonly low = new THREE.Vector3();
  private readonly high = new THREE.Vector3();
  private missing = new Set<string>();
  private readonly wholes: Whole[] = [];
  private pictures = 0;
  private makes = 0;
  /** While a piece is being made: what goes into it */
  private tape: { g: THREE.BufferGeometry; m: THREE.Matrix4 }[] | null = null;
  /** Something could not be made into one piece yet: draw it again next picture */
  more = false;

  /** Room for `wholes` things of one piece, each at most as large as the parts `of` it: their middle copies, or the one named (`lash1_2`). */
  constructor(readonly kit: Kit, room: number, wholes = 0, of: string[] = []) {
    let [corners, index] = [0, 0];
    const all = new Set<THREE.BufferGeometry>();
    for (const list of kit.parts.values()) for (const g of list) all.add(g);
    for (const g of all) {
      corners += g.getAttribute('position').count;
      index += g.index!.count;
    }
    this.room = room;
    let [most, mostIndex] = [0, 0];
    for (const name of of) {
      const [part, copy = 1] = name.split('_');
      const g = kit.parts.get(part)?.[Number(copy)];
      most += g?.getAttribute('position').count ?? 0;
      mostIndex += g?.index!.count ?? 0;
    }
    const mesh = (this.mesh = new THREE.BatchedMesh(room, corners + wholes * most, index + wholes * mostIndex, kit.material));
    const at = new Map<THREE.BufferGeometry, number>();
    for (const g of all) at.set(g, mesh.addGeometry(g));
    for (const [name, list] of kit.parts) this.ids.set(name, list.map((g) => at.get(g)!));
    const some = [...all][0];
    for (let i = 0; i < wholes; i++) this.wholes.push({ id: mesh.addGeometry(kit.parts.get(of[0])![2] ?? some, most, mostIndex), of: null, level: -1, used: -1 });
    this.fill(0);
    mesh.setColorAt(0, tone.set(0, 0, 0, 1)); // its list of colours is part of the shader
    mesh.sortObjects = false;
    mesh.perObjectFrustumCulled = false; // else its list goes to the chip anew for the picture and for each shadow map: 32 rows cost twice as much
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.ignoreRay = true; // shots and blasts go through: the server knows of none
    mesh.raycast = () => {};
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1));
    mesh.name = kit.material.name;
    mesh.visible = false;
  }

  private fill(from: number): void {
    for (let i = from; i < this.room; i++) this.mesh.setVisibleAt(this.mesh.addInstance(0), false);
  }

  /** The size of a part (m), as it stands in its own frame. */
  box(name: string): THREE.Box3 {
    return this.kit.parts.get(name)?.[0].boundingBox ?? new THREE.Box3();
  }

  /** How much of a thing at (x, y, z) to draw: 0 all of it, 2 the least. */
  level(x: number, y: number, z: number): number {
    const d = eye.distanceTo(tone3.set(x, y, z));
    return d < this.near ? 0 : d < this.far ? 1 : 2;
  }

  /** The list is made anew, seen from `from`. */
  begin(from: THREE.Vector3): void {
    eye.copy(from);
    this.n = 0;
    this.pictures++;
    this.makes = 0;
    this.more = false;
    this.low.setScalar(Infinity);
    this.high.setScalar(-Infinity);
  }

  put(name: string, m: THREE.Matrix4, level: number, look?: Look): void {
    const ids = this.ids.get(name);
    if (this.tape && ids) {
      this.tape.push({ g: this.kit.parts.get(name)![level], m: m.clone() });
      return;
    }
    if (!ids) {
      if (import.meta.env.DEV && !this.missing.has(name)) console.warn(`gear: no part ${name}`);
      this.missing.add(name);
      return;
    }
    this.place(ids[level], m, look);
  }

  /**
   * Put a thing that stands still, `of` (its object, for as long as it looks the same), in one piece at `m`. `parts` puts
   * its parts, in the world: into the piece the first time, or drawn as they are while there is no place for it.
   */
  whole(of: object, m: THREE.Matrix4, level: number, look: Look | undefined, parts: () => void): void {
    let at = this.wholes.find((s) => s.of === of);
    if (at?.level !== level) {
      if (this.makes >= MAKES) {
        this.more = true;
        return parts();
      }
      at ??= this.wholes.reduce<Whole | undefined>((best, s) => (s.used < this.pictures && (!best || s.used < best.used) ? s : best), undefined);
      if (!at) return parts();
      this.makes++;
      at.of = of;
      at.level = this.make(at.id, m, parts) ? level : -1;
      if (at.level < 0) return parts();
    }
    at.used = this.pictures;
    this.place(at.id, m, look);
  }

  /** `parts` as one piece in the frame of `m`, in place `id`; false when it is too large for it. */
  private make(id: number, m: THREE.Matrix4, parts: () => void): boolean {
    const tape: { g: THREE.BufferGeometry; m: THREE.Matrix4 }[] = (this.tape = []);
    parts();
    this.tape = null;
    let [corners, index] = [0, 0];
    for (const t of tape) {
      corners += t.g.getAttribute('position').count;
      index += t.g.index!.count;
    }
    const room = this.mesh.getGeometryRangeAt(id)!;
    if (!corners || corners > room.reservedVertexCount || index > room.reservedIndexCount) return false;
    const [at, normal, uv, list] = [new Float32Array(corners * 3), new Float32Array(corners * 3), new Float32Array(corners * 2), new Uint32Array(index)];
    const back = m.clone().invert();
    const turn = new THREE.Matrix3();
    let [c, i] = [0, 0];
    for (const t of tape) {
      t.m.premultiply(back);
      turn.getNormalMatrix(t.m);
      const [p, n] = [t.g.getAttribute('position'), t.g.getAttribute('normal')];
      for (let j = 0; j < p.count; j++) {
        tone3.fromBufferAttribute(p, j).applyMatrix4(t.m).toArray(at, (c + j) * 3);
        tone3.fromBufferAttribute(n, j).applyMatrix3(turn).normalize().toArray(normal, (c + j) * 3);
      }
      uv.set(t.g.getAttribute('uv').array, c * 2);
      const from = t.g.index!.array;
      for (let j = 0; j < from.length; j++) list[i++] = from[j] + c;
      c += p.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(list, 1));
    this.mesh.setGeometryAt(id, g);
    return true;
  }

  private place(geometry: number, m: THREE.Matrix4, look?: Look): void {
    if (this.n >= this.room) {
      const from = this.room;
      this.room = Math.ceil(this.room * 1.5);
      this.mesh.setInstanceCount(this.room);
      this.fill(from);
    }
    const i = this.n++;
    this.mesh.setMatrixAt(i, m);
    if (this.mesh.getGeometryIdAt(i) !== geometry) this.mesh.setGeometryIdAt(i, geometry);
    this.mesh.setColorAt(i, tone.set(look?.paint ?? 0, look?.glow ?? 0, look?.hue ?? 0, look?.open ?? 1));
    const e = m.elements;
    this.low.set(Math.min(this.low.x, e[12]), Math.min(this.low.y, e[13]), Math.min(this.low.z, e[14]));
    this.high.set(Math.max(this.high.x, e[12]), Math.max(this.high.y, e[13]), Math.max(this.high.z, e[14]));
  }

  end(): void {
    for (let i = this.shown; i < this.n; i++) this.mesh.setVisibleAt(i, true);
    for (let i = this.n; i < this.shown; i++) this.mesh.setVisibleAt(i, false);
    this.shown = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    const s = this.mesh.boundingSphere!;
    s.center.copy(this.low).add(this.high).multiplyScalar(0.5);
    s.radius = this.low.distanceTo(this.high) / 2 + 1.4;
    this.mesh.boundingBox!.min.copy(this.low).subScalar(1.4);
    this.mesh.boundingBox!.max.copy(this.high).addScalar(1.4);
  }

  /** What is in it now (the dev build's checks). */
  get count(): number {
    return this.n;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}
const tone3 = new THREE.Vector3();

// ---- Placing parts ------------------------------------------------------------------------------------------------

const spun = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler(0, 0, 0, 'YXZ');
const p = new THREE.Vector3();
const k = new THREE.Vector3();

/** `out` = `a` moved by (x, y, z), then turned about y, x and z, then `size` times as large. */
export function joint(out: THREE.Matrix4, a: THREE.Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, size = 1): THREE.Matrix4 {
  spun.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), k.setScalar(size));
  return out.multiplyMatrices(a, spun);
}

const upY = new THREE.Vector3(0, 1, 0);
const lean = new THREE.Quaternion();
/** Standing at (x, y, z) on ground whose normal is `n`, turned by `yaw`, `size` times as large. */
export function stand(out: THREE.Matrix4, x: number, y: number, z: number, n: THREE.Vector3, yaw: number, size = 1): THREE.Matrix4 {
  lean.setFromUnitVectors(upY, n);
  return out.compose(p.set(x, y, z), lean.multiply(q.setFromAxisAngle(upY, yaw)), k.setScalar(size));
}

export const clamp = (x: number, a = 0, b = 1): number => Math.max(a, Math.min(b, x));
/** 0 before a, 1 after b, a smooth step between. */
export const step = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 0 before a, then falling onto 1 at b as a thing with weight does, with a small bounce. */
export const land = (a: number, b: number, x: number, bounce = 0.12): number => {
  const t = (x - a) / (b - a);
  if (t <= 0) return 0;
  if (t < 1) return t * t;
  const s = (t - 1) * 1.6;
  return s < 1 ? 1 - bounce * 4 * s * (1 - s) : 1;
};

/** A little random that is the same on every page for the same number. */
export function seeded(id: number): () => number {
  let s = ((id + 1) * 2654435761) >>> 0 || 1;
  return () => {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    return s / 4294967296;
  };
}

/** What the views ask of the game. */
export interface GearHost {
  /** The floor at (x, z) near height y, and what it is made of */
  floor(x: number, z: number, y: number): { y: number; mat?: string };
  /** Whether something is overhead there */
  roofed(x: number, y: number, z: number): boolean;
  /** The nearest player's hand within reach of (x, y, z), or null */
  hand(x: number, y: number, z: number): THREE.Vector3 | null;
  /** Zombies' feet within `r` m of a point, into `out`; how many */
  walkers(at: THREE.Vector3, r: number, out: THREE.Vector3[]): number;
  dust(at: THREE.Vector3, mat: string | undefined, hard: number): void;
  /** A wisp of smoke, or of steam off something hot in the rain */
  wisp(at: THREE.Vector3, steam: boolean, size: number): void;
  /** A case thrown out of the turret */
  eject(at: THREE.Vector3, speed: THREE.Vector3): void;
  splinters(at: THREE.Vector3): void;
  puff(at: THREE.Vector3): void;
  /** Whether `owner` (of a turret) is on your side */
  friend(owner: string): boolean;
  /** Alone or in a match, paintball now */
  paint(): boolean;
}

/** The ground's normal at (x, z) near y, felt `r` m round it. */
export function slope(host: GearHost, x: number, z: number, y: number, r: number, out: THREE.Vector3): THREE.Vector3 {
  const h = (dx: number, dz: number) => clamp(host.floor(x + dx, z + dz, y).y - y, -r, r);
  out.set(h(-r, 0) - h(r, 0), 2 * r, h(0, -r) - h(0, r)).normalize();
  return out;
}

const SOFT = /grass|soil|earth|field|forest|gravel|sand|track|mud|crop|meadow|garden|bed/i;
/** Whether a pole goes into this ground, or stands on it. A floor without a name is the bare ground. */
export const soft = (mat: string | undefined): boolean => !mat || SOFT.test(mat);
