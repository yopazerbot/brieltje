import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { keptFile, type KeptFile } from './keptFile';
import { mustReplace } from './shaderText';
import { glass } from './glassLook';

/**
 * The inside of a car as its driver sees it (tools/car_inside.py): one model for each kind of car, fetched when you get
 * into one and drawn only while you look from the seat (world/carCockpit.ts). The dashboard with its vents and knobs,
 * the doors, the seats, the console, the lining, the wheel on its hub; the mirrors' glass, the panes and the screens
 * apart, for world/carMirrors.ts, world/carRain.ts and world/carScreens.ts.
 *
 * All of it is one material, so the whole room is one draw call: colour, gloss and grain lie on the corners. The tool
 * works out three kinds of light there too, which no screen effect finds in a cabin: the shade of what is close, how
 * much of the sky a spot sees through the glass, and how near the lit screen is. So the corner by the pedals is dark
 * and the dashboard's top is bright, on every preset.
 */

/** Which model a car has inside. */
const FILES: Record<string, string> = {
  'proc:street-hatch': 'hatch', 'proc:street-estate': 'estate', 'proc:street-van': 'van', '/models/model-y.glb': 'model-y', '/models/model-3.glb': 'model-3',
};

/** What the tool calls a stuff, as it looks: colour, roughness, metal, grain (0 leather to 1 cloth), how deep the grain is, whether it lights up. */
const STUFF: Record<string, [string, number, number, number, number, number]> = {
  Soft: ['#38393c', 0.78, 0, 0, 0.55, 0],
  Plastic: ['#424347', 0.6, 0, 0, 0.35, 0],
  Leather: ['#343438', 0.5, 0, 0, 0.32, 0],
  Cloth: ['#4a4c51', 0.95, 0, 1, 0.9, 0],
  Lining: ['#b4b2ab', 0.97, 0, 1, 0.45, 0],
  Carpet: ['#34343a', 1, 0, 1, 1, 0],
  Strip: ['#8b8f95', 0.34, 0.85, 0, 0, 0],
  Black: ['#0b0c0e', 0.14, 0, 0, 0, 0],
  Bright: ['#c3c6ca', 0.22, 1, 0, 0, 0],
  Rubber: ['#1d1d20', 0.85, 0, 0, 0.2, 0],
  Mesh: ['#1c1d20', 0.7, 0.2, 1, 1, 0],
  Glow: ['#d9dde2', 0.6, 0, 0, 0, 1],
  Belt: ['#35363a', 0.72, 0, 1, 0.8, 0],
};

export interface Flat {
  geometry: THREE.BufferGeometry;
  /** m across and up */
  w: number;
  h: number;
}
export interface MirrorGlass extends Flat {
  name: 'MirrorL' | 'MirrorR' | 'MirrorM';
  /** In the cabin's frame: its middle, the way it faces, up along it */
  at: THREE.Vector3;
  n: THREE.Vector3;
  up: THREE.Vector3;
}
export interface Pane {
  name: string;
  geometry: THREE.BufferGeometry;
}
/** A blade: where its arm turns on the windscreen (m from its middle and foot), its length, and the angles it lies and stands at (degrees). */
export type Wiper = [number, number, number, number, number];

export interface Inside {
  room: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  /** The mirrors' shells, in the car's own paint */
  painted: THREE.BufferGeometry | null;
  hub: THREE.Vector3;
  screens: Partial<Record<'Screen' | 'Cluster' | 'Climate', Flat>>;
  mirrors: MirrorGlass[];
  panes: Pane[];
  wipers: Wiper[];
  /** Where the model from the street has its own door mirrors: from this far out (m), from and to along the car, from this high */
  old: { x: number; z0: number; z1: number; y: number } | null;
  /** m from the car's middle to its front bumper (below 0: ahead), where the tool counts from */
  front: number;
}

const _v = new THREE.Vector3();

/** One mesh of the file, its corners in the cabin's frame. */
function placed(o: THREE.Mesh, root: THREE.Object3D): THREE.BufferGeometry {
  const g = o.geometry.clone();
  root.updateWorldMatrix(true, true);
  const uv = g.getAttribute('uv');
  if (uv) {
    // The file counts from the top down; the canvases, the panes and the mirrors here from the bottom up.
    const up = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) up.set([uv.getX(i), 1 - uv.getY(i)], i * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(up, 2));
  }
  for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.BufferAttribute(plain(g, name), 3)); // packed in the file
  return g.applyMatrix4(o.matrixWorld);
}

/** The corners of one stuff, with what the material reads of it on each. */
function dressed(g: THREE.BufferGeometry, stuff: string): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const [colour, rough, metal, grain, deep, lit] = STUFF[stuff] ?? STUFF.Plastic;
  const c = new THREE.Color(colour); // linear from here on
  const tint = new Uint16Array(n * 4);
  const look = new Uint8Array(n * 4);
  const light = new Uint8Array(n * 4);
  const baked = g.getAttribute('color');
  for (let i = 0; i < n; i++) {
    tint.set([c.r * 65535, c.g * 65535, c.b * 65535, 65535], i * 4);
    look.set([rough * 255, metal * 255, grain * 255, deep * 255], i * 4);
    light.set(baked ? [baked.getX(i) * 255, baked.getY(i) * 255, baked.getZ(i) * 255, lit * 255] : [255, 128, 0, lit * 255], i * 4);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(plain(g, 'position'), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(plain(g, 'normal'), 3));
  out.setAttribute('color', new THREE.BufferAttribute(tint, 4, true));
  out.setAttribute('look', new THREE.BufferAttribute(look, 4, true));
  out.setAttribute('light', new THREE.BufferAttribute(light, 4, true));
  out.setIndex(g.index ? [...(g.index.array as Uint32Array)] : [...Array(n).keys()]);
  return out;
}

function plain(g: THREE.BufferGeometry, name: string): Float32Array<ArrayBuffer> {
  const a = g.getAttribute(name);
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) {
    _v.fromBufferAttribute(a, i);
    out.set([_v.x, _v.y, _v.z], i * 3);
  }
  return out;
}

const numbers = (v: unknown): number[] => (typeof v === 'string' ? (JSON.parse(v) as number[]) : []);
/** From the tool's axes (up is z) to the game's. */
const turned = ([x, y, z]: number[]): THREE.Vector3 => new THREE.Vector3(x, z, -y);

/** The file's scene taken apart. */
export function insideOf(scene: THREE.Object3D): Inside {
  const room: THREE.BufferGeometry[] = [];
  const wheel: THREE.BufferGeometry[] = [];
  const painted: THREE.BufferGeometry[] = [];
  const out: Inside = { room: null!, wheel: null!, painted: null, hub: new THREE.Vector3(), screens: {}, mirrors: [], panes: [], wipers: [], old: null, front: 0 };
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    // A node with several materials comes as a group of meshes.
    const node = scene.getObjectByName('Room') && (o.name === 'Room' || o.parent?.name === 'Room') ? 'Room' : o.name === 'Wheel' || o.parent?.name === 'Wheel' ? 'Wheel' : o.name;
    const stuff = (o.material as THREE.Material).name.replace(/^in /, '');
    const g = placed(o, scene);
    const { userData } = o;
    if (node === 'Room') (stuff === 'Paint' ? painted : room).push(stuff === 'Paint' ? g : dressed(g, stuff));
    else if (node === 'Wheel') {
      const hub = o.name === 'Wheel' ? o : o.parent!;
      out.hub.setFromMatrixPosition(hub.matrixWorld);
      wheel.push(dressed(g.translate(-out.hub.x, -out.hub.y, -out.hub.z), stuff));
    } else if (node === 'Screen' || node === 'Cluster' || node === 'Climate') out.screens[node] = { geometry: g, w: Number(userData.w ?? 0.088), h: Number(userData.h ?? 0.03) };
    else if (node === 'MirrorL' || node === 'MirrorR' || node === 'MirrorM') {
      const n = turned(numbers(userData.n)).normalize();
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
      out.mirrors.push({ name: node, geometry: g, w: Number(userData.w), h: Number(userData.h), at: turned(numbers(userData.at)), n, up });
    } else {
      out.panes.push({ name: node, geometry: g });
      if (userData.wipers) out.wipers = JSON.parse(userData.wipers as string) as Wiper[];
    }
  });
  const holder = scene.getObjectByName('Room');
  const old = numbers(holder?.userData.old_mirrors);
  out.front = -Number(holder?.userData.half ?? 0);
  if (old.length) out.old = { x: old[0], z0: old[1], y: old[2], z1: old[3] }; // along the car from its front bumper: carCockpit.ts brings it to the middle
  out.room = mergeGeometries(room)!;
  out.wheel = mergeGeometries(wheel)!;
  out.painted = painted.length ? mergeGeometries(painted.map((g) => pick(g, ['position', 'normal']))) : null;
  // The cars' paint takes its shade from the corners' colour: white here.
  if (out.painted) out.painted.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(out.painted.getAttribute('position').count * 4).fill(255), 4, true));
  for (const g of [out.room, out.wheel, out.painted]) g?.computeBoundingSphere();
  return out;
}

function pick(g: THREE.BufferGeometry, names: string[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const n of names) out.setAttribute(n, new THREE.BufferAttribute(plain(g, n), 3));
  out.setIndex(g.index ? [...(g.index.array as Uint32Array)] : [...Array(g.getAttribute('position').count).keys()]);
  return out;
}

const kept = new Map<string, KeptFile<Inside>>();
const here = new Map<string, Inside>();
/** The inside of a kind of car: here when it is in, null while it comes (or came to nothing: tried again after a while). */
export function insideNow(model: string): Inside | null {
  const file = FILES[model];
  if (!file) return null;
  if (!kept.has(file)) {
    const k = keptFile(() => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/models/cabins/${file}.glb`).then((gltf) => insideOf(gltf.scene)));
    kept.set(file, k);
    void k.when().then((inside) => here.set(file, inside)); // however many tries it takes
  }
  return here.get(file) ?? null;
}

/**
 * The grain of leather (in red and green) and the weave of cloth (blue and alpha) as slopes: a tile of 128 by 128, made here.
 */
function grain(): THREE.DataTexture {
  const N = 128;
  const wrap = (v: number) => ((v % N) + N) % N;
  // Leather: the cells between scattered points, the creases between them deep.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cells = 26;
  const pts = Array.from({ length: cells * cells }, (_, i) => [((i % cells) + 0.15 + 0.7 * rnd()) * (N / cells), (Math.floor(i / cells) + 0.15 + 0.7 * rnd()) * (N / cells)]);
  const leather = new Float32Array(N * N);
  const cloth = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const [cx, cy] = [Math.floor((x * cells) / N), Math.floor((y * cells) / N)];
      let a = 1e9, b = 1e9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const [px, py] = pts[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
          const dx = Math.abs(px - x), dy = Math.abs(py - y);
          const d = Math.hypot(Math.min(dx, N - dx), Math.min(dy, N - dy));
          if (d < a) [a, b] = [d, a];
          else if (d < b) b = d;
        }
      }
      leather[y * N + x] = Math.min(1, (b - a) / 2.2);
      // Cloth: threads over and under each other, every eight pixels.
      const over = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0;
      const across = over ? x : y;
      const along = over ? y : x;
      cloth[y * N + x] = Math.sin(((across % 8) / 8) * Math.PI) * (0.65 + 0.35 * Math.sin(((along % 8) / 8) * Math.PI));
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const slope = (f: Float32Array, k: number) => [f[y * N + wrap(x + 1)] - f[y * N + wrap(x - 1)], f[wrap(y + 1) * N + x] - f[wrap(y - 1) * N + x]].map((v) => Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, v * k))));
      data.set([...slope(leather, 0.8), ...slope(cloth, 0.8)], (y * N + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** What the page tells the cabin's look: how strong the lit screen is (by the light outside), and the small marks beside the knobs. */
export const cabinLight = { screen: { value: 0 }, marks: { value: 0 }, bounce: { value: new THREE.Vector3(0.68, 1.4, 0.28) }, bare: { value: 0 } };

let material: THREE.MeshStandardMaterial | null = null;
/** The one material of every cabin. */
export function insideLook(): THREE.MeshStandardMaterial {
  if (material) return material;
  const m = new THREE.MeshStandardMaterial({ name: 'CarInside', color: '#ffffff', roughness: 1, metalness: 1, vertexColors: true });
  const uGrain = { value: grain() };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { ciGrain: uGrain, ciScreen: cabinLight.screen, ciMarks: cabinLight.marks, ciBounce: cabinLight.bounce, ciBare: cabinLight.bare });
    m.userData.light = cabinLight; // for the checks
    const v = (from: string, to: string) => (shader.vertexShader = mustReplace(shader.vertexShader, from, to, 'the car inside'));
    const f = (from: string, to: string) => (shader.fragmentShader = mustReplace(shader.fragmentShader, from, to, 'the car inside'));
    v('#include <common>', '#include <common>\nattribute vec4 look;\nattribute vec4 light;\nvarying vec4 vLook;\nvarying vec4 vLight;\nvarying vec3 vIn;\nvarying vec3 vInN;');
    v('#include <begin_vertex>', '#include <begin_vertex>\nvLook = look;\nvLight = light;\nvIn = position;\nvInN = normal;');
    f('#include <common>', `#include <common>
uniform sampler2D ciGrain;
uniform float ciScreen;
uniform float ciMarks;
uniform vec3 ciBounce;
uniform float ciBare;
uniform mat3 normalMatrix;
varying vec4 vLook;
varying vec4 vLight;
varying vec3 vIn;
varying vec3 vInN;`);
    f('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vLook.x, 0.05, 1.0 );');
    f('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp( vLook.y, 0.0, 1.0 );');
    // The grain, laid on from the side a face looks to; gone where it is finer than the screen's dots.
    f('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if ( vLook.w > 0.01 ) {
  vec3 ciA = abs( vInN );
  vec3 ciT = ciA.x > ciA.y && ciA.x > ciA.z ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
  vec3 ciB = ciA.y > ciA.x && ciA.y > ciA.z ? vec3( 0.0, 0.0, 1.0 ) : vec3( 0.0, 1.0, 0.0 );
  float ciScale = vLook.z > 0.5 ? 26.0 : 17.0;
  vec3 ciDx = dFdx( vIn ) * ciScale;
  vec3 ciDy = dFdy( vIn ) * ciScale;
  vec4 ciG = textureGrad( ciGrain, vec2( dot( vIn, ciT ), dot( vIn, ciB ) ) * ciScale, vec2( dot( ciDx, ciT ), dot( ciDx, ciB ) ), vec2( dot( ciDy, ciT ), dot( ciDy, ciB ) ) ) * 2.0 - 1.0;
  vec2 ciS = ( vLook.z > 0.5 ? ciG.ba : ciG.rg ) * vLook.w;
  normal = normalize( normal - normalMatrix * ( ciT * ciS.x + ciB * ciS.y ) * 0.5 );
  diffuseColor.rgb *= 1.0 - 0.3 * min( 1.0, dot( ciS, ciS ) * 2.0 );
}`);
    f('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * max( vLight.b, 0.0 ) * ciScreen * vec3( 0.80, 0.90, 1.0 ) + clamp( vLight.a, 0.0, 1.0 ) * ciMarks * vec3( 0.75, 0.86, 1.0 );`);
    // The light of the sky comes in through the glass alone. What falls on the seats and the floor goes round the cabin: by
    // day no corner of it is black.
    f('#include <aomap_fragment>', `#include <aomap_fragment>
{
  vec4 ciL = clamp( vLight, 0.0, 1.0 ); // with several samples a pixel an edge's comes from beside the face
  reflectedLight.indirectDiffuse *= mix( ciBounce.z, 1.0, ciL.r ) * ( ciBounce.x + ciBounce.y * ciL.g );
  reflectedLight.indirectSpecular *= ciL.r * smoothstep( 0.0, 0.35, ciL.g );
  // The sun's shade is no finer than a finger: none of it down in the vents and the seams, where it came out in teeth.
  // On Low the sun has no shade out here: it falls where a good part of the sky does.
  float ciOpen = smoothstep( 0.12, 0.5, ciL.r ) * mix( 1.0, smoothstep( 0.12, 0.6, ciL.g ), ciBare );
  reflectedLight.directDiffuse *= ciOpen;
  reflectedLight.directSpecular *= ciOpen;
}`);
  };
  m.customProgramCacheKey = () => 'car-inside';
  return (material = m);
}

/** How bright the lit things in the cabin are by this light: a lamp's worth by night, unseen in the sun. `shaded`: the sun casts shadows here (Medium and up). */
export function lightCabin(shaded: boolean): void {
  cabinLight.bare.value = shaded ? 0 : 1;
  const night = glass.night.value as number;
  cabinLight.screen.value = 0.02 + 0.9 * night;
  cabinLight.marks.value = 0.02 + 0.35 * night;
}
