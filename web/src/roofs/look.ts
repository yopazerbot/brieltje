import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { snowy } from '../world/snowCover';
import { loadTexture, textureReady } from '../world/textureFiles';
import { wireMaterial } from '../world/thinWires';

/**
 * What the ways over the roofs are made of: the model of tools/roofways.py with its colours (the shade where things meet is
 * in them), a wood grain over the poles and planks, the turns of a rope and the weave of a scaffold's net from two small
 * pictures made here. On Low the colours alone. No light, no picture of its own to fetch.
 */

/** m: what a whole step of the model's places on its pictures is (tools/glb_out.py TEX_SPAN), and one wood grain picture */
const SPAN = 32;
const GRAIN = 1.83;
/** The wood grain picture's own mean colour (linear), taken out again: the model's colours say how the wood looks */
const GRAIN_MEAN = [0.576, 0.381, 0.216] as const;

export type Kind = 'wood' | 'steel' | 'rope' | 'cloth' | 'jute' | 'straw' | 'paint';

function picture(size: number, colour: boolean, at: (x: number, y: number) => [number, number, number, number]): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set(at((x + 0.5) / size, (y + 0.5) / size).map((v) => Math.round(255 * Math.min(1, Math.max(0, v)))), (y * size + x) * 4);
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Noise that goes on at its edges: `w` by `h` random heights, eased between them. */
function noise(w: number, h: number, seed: number): (x: number, y: number) => number {
  const v = Float32Array.from({ length: w * h }, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  return (x, y) => {
    const [u, q] = [(((x * w) % w) + w) % w, (((y * h) % h) + h) % h];
    const [i, j] = [Math.floor(u), Math.floor(q)];
    const [a, b] = [u - i, q - j].map((k) => k * k * (3 - 2 * k));
    const at = (m: number, n: number): number => v[((j + n) % h) * w + ((i + m) % w)];
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
}

/** The yarns seen round a rope */
const YARNS = 21;
/**
 * Three strands laid round each other, each of yarns the other way, those of fibres: a round's width by one lay (LAY
 * times its radius long, roofs/ropeLook.ts). `fine`: every yarn and fibre, and how high each lies as a relief, for a rope
 * that goes by right before your eyes; else only the strands. `mean`: the picture's own tone (linear).
 */
function ropePictures(fine: boolean): { map: THREE.DataTexture; relief: THREE.DataTexture | null; mean: number } {
  const n = fine ? 256 : 64;
  const [hairs, threads, tone] = [noise(170, 14, 11), noise(90, 5, 23), noise(YARNS, 3, 37)];
  const across = (x: number, y: number): number => (((x - y) * 3) % 1 + 1) % 1; // over one strand
  const round = (f: number, k: number): number => Math.sqrt(1 - k * (2 * f - 1) ** 2);
  const yarn = (x: number, f: number): number => round((((x * YARNS + 0.4 * Math.sin(2 * Math.PI * f)) % 1) + 1) % 1, 0.9);
  const height = (x: number, y: number): number => {
    const f = across(x, y);
    const strand = round(f, 0.99);
    return 0.8 * strand + 0.15 * yarn(x, f) * strand + 0.05 * hairs(x, y);
  };
  const map = picture(n, true, (x, y) => {
    const f = across(x, y);
    const strand = fine ? round(f, 0.99) : Math.sin(Math.PI * f) ** 0.7;
    const own = fine ? 0.16 * (yarn(x, f) - 0.75) + 0.16 * (hairs(x, y) - 0.5) + 0.1 * (threads(x, y) - 0.5) + 0.1 * (tone(x, y) - 0.5) : 0;
    const v = fine ? 0.24 + 0.6 * strand ** 0.8 + own * strand : 0.36 + 0.56 * strand;
    return [v, v * (0.96 + 0.04 * strand), v * (0.88 + 0.12 * strand), 1];
  });
  map.anisotropy = 8;
  if (!fine) return { map, relief: null, mean: 0.59 };
  // How high it lies, in radii: a groove between two strands is a third of one deep.
  const d = 0.5 / n;
  const relief = picture(n, false, (x, y) => {
    const sx = (0.33 * (height(x - d, y) - height(x + d, y))) / ((2 * Math.PI) / n);
    const sy = (0.33 * (height(x, y - d) - height(x, y + d))) / (7 / n);
    const long = Math.hypot(sx, sy, 1);
    return [0.5 + sx / long / 2, 0.5 + sy / long / 2, 0.5 + 0.5 / long, 1];
  });
  relief.anisotropy = 8;
  return { map, relief, mean: 0.525 };
}

/** A debris net: threads, open between them, a thicker one now and then. */
const netPicture = (): THREE.DataTexture => picture(64, true, (x, y) => {
  const thread = (v: number, n: number): number => Math.max(0, Math.cos(2 * Math.PI * v * n)) ** 2;
  const fine = Math.max(thread(x, 8), thread(y, 8));
  const hem = Math.max(Math.max(0, 1 - Math.abs(x - 0.5) * 30), Math.max(0, 1 - Math.abs(y - 0.5) * 30));
  const v = 0.72 + 0.28 * fine;
  return [v, v, v, 0.42 + 0.3 * fine + 0.28 * hem];
});

/** Jute: thick threads over and under each other, none quite like the next. */
const jutePicture = (): THREE.DataTexture => picture(128, true, (x, y) => {
  const n = 32;
  const [i, j] = [Math.floor(x * n), Math.floor(y * n)];
  const over = (i + j) % 2 === 0;
  const own = over ? Math.sin(Math.PI * ((x * n) % 1)) : Math.sin(Math.PI * ((y * n) % 1));
  const along = over ? (y * n) % 1 : (x * n) % 1;
  const k = over ? i : j + 31;
  const v = (0.5 + 0.42 * own ** 0.6 * (0.7 + 0.3 * Math.sin(Math.PI * along))) * (0.95 + 0.05 * Math.sin(k * k * 12.9898));
  return [v, v, v, 1];
});

/** Straw pressed into a bale: stalks this way and that, mostly along it, dark between them. */
const strawPicture = (): THREE.DataTexture => {
  const n = 128;
  const v = new Float32Array(n * n).fill(0.3);
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 900; k++) {
    const a = (rnd() - 0.5) * (k % 5 ? 0.7 : 2.6);
    const [x, y, long, tone] = [rnd() * n, rnd() * n, 8 + rnd() * 26, 0.5 + rnd() * 0.5];
    for (let s = 0; s < long; s += 0.5) {
      const i = Math.floor(x + Math.cos(a) * s + n) % n;
      const j = Math.floor(y + Math.sin(a) * s + n) % n;
      v[j * n + i] = tone;
    }
  }
  return picture(n, true, (x, y) => {
    const q = v[Math.floor(y * n) * n + Math.floor(x * n)];
    return [q, q * 0.97, q * 0.88, 1];
  });
};

/** A net looked at along its face shows more thread and less of what is behind it: its folds and its sides come out greener. */
function thicker(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = 1.0 - pow(1.0 - min(diffuseColor.a, 0.98), 1.0 / max(0.22, abs(dot(normalize(vViewPosition), normal))));\n#include <opaque_fragment>');
}

export interface RoofLook {
  root: THREE.Group;
  /** The ladders that are taken away when the way up is shut */
  ladder: THREE.Object3D[];
  /** What runs down the cable, where it waits (not in `root`: roofs/slide.ts moves it) */
  trolley: THREE.Object3D[];
  /** For the ropes and the cable (roofs/ropeLook.ts) */
  rope: THREE.Material;
  cable: THREE.Material;
}

/** The model with its materials, not in the scene yet. `low`: the colours alone. */
export async function roofLook(renderer: THREE.WebGLRenderer, low: boolean): Promise<RoofLook> {
  const load = (name: string): Promise<THREE.Object3D> => new GLTFLoader().loadAsync(`/models/${name}.glb`).then((g) => g.scene);
  const [whole, fine] = await Promise.all([load('roofways'), low ? null : load('roofways_fine').catch(() => null)]);
  const grain = low ? null : loadTexture('stair_color', true, renderer);
  const relief = low ? null : loadTexture('stair_normal', false, renderer);
  if (grain && relief) await Promise.all([textureReady(grain), textureReady(relief)]);
  const { map: rope, relief: lay, mean } = ropePictures(!low);
  const plain = { vertexColors: true } as const;
  const materials: Record<Kind, THREE.MeshStandardMaterial> = {
    wood: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.86, map: grain, normalMap: relief, normalScale: new THREE.Vector2(1.3, 1.3) }),
    steel: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.46, metalness: 0.55 }),
    rope: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.95, map: rope, normalMap: lay }),
    cloth: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.9, map: netPicture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    jute: new THREE.MeshStandardMaterial({ ...plain, roughness: 1, map: jutePicture(), side: THREE.DoubleSide }),
    straw: new THREE.MeshStandardMaterial({ ...plain, roughness: 1, map: strawPicture() }),
    paint: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.62 }),
  };
  if (grain) materials.wood.color.setRGB(1 / GRAIN_MEAN[0], 1 / GRAIN_MEAN[1], 1 / GRAIN_MEAN[2]).multiplyScalar(0.98);
  materials.rope.color.setScalar(1 / mean); // the pictures' own mean taken out
  materials.jute.color.setScalar(1.5);
  materials.straw.color.setRGB(1.5, 1.42, 1.7); // dry straw, not hay
  materials.cloth.onBeforeCompile = thicker;
  for (const [name, m] of Object.entries(materials)) m.name = `roofs ${name}`;
  snowy(materials.wood);
  const root = new THREE.Group();
  root.name = 'roof ways';
  const [ladder, trolley]: THREE.Object3D[][] = [[], []];
  const meshes: THREE.Mesh[] = [];
  for (const o of [whole, fine]) o?.traverse((m) => (m as THREE.Mesh).isMesh && meshes.push(m as THREE.Mesh));
  for (const m of meshes) {
    const [place, ...rest] = m.name.split('_');
    const kind = rest.at(-1) as Kind;
    m.material = materials[kind] ?? materials.wood;
    placesOn(m.geometry, kind === 'rope' ? SPAN : kind === 'cloth' ? SPAN / 0.3 : kind === 'jute' ? SPAN / 0.19 : kind === 'straw' ? SPAN / 0.4 : kind === 'wood' && grain ? SPAN / GRAIN : 0);
    m.castShadow = kind !== 'cloth';
    m.receiveShadow = true;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    if (place === 'trolley') {
      trolley.push(m);
      continue;
    }
    root.add(m);
    if (rest.includes('fine')) m.userData.fine = true; // drawn from nearby only
    if (place === 'ladder') ladder.push(m);
  }
  const line = (name: string, colour: string, roughness: number, metalness: number): THREE.Material => {
    const m = new THREE.MeshStandardMaterial({ roughness, metalness, map: rope, normalMap: lay, color: new THREE.Color(colour).multiplyScalar(1 / mean) });
    m.name = `roofs ${name}`;
    return wireMaterial(m, 0.026);
  };
  // Lit by the small lights that hang along it in the Christmas season (roofs/ways.ts): its own colour in theirs.
  const ropes = line('line', '#a98f63', 0.95, 0) as THREE.MeshStandardMaterial;
  Object.assign(ropes, { emissive: ropes.color.clone().multiply(new THREE.Color(1, 0.66, 0.34)), emissiveMap: rope, emissiveIntensity: 0 });
  return { root, ladder, trolley, rope: ropes, cable: line('cable', '#7f8488', 0.5, 0.5) };
}

/** The places on the picture from the model's whole steps to how often it goes by; 0: no picture, no places. */
function placesOn(g: THREE.BufferGeometry, times: number): void {
  const uv = g.getAttribute('uv');
  if (!uv) return;
  if (!times) {
    g.deleteAttribute('uv');
    return;
  }
  const out = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) [out[i * 2], out[i * 2 + 1]] = [uv.getX(i) * times, uv.getY(i) * times];
  g.setAttribute('uv', new THREE.BufferAttribute(out, 2));
}
