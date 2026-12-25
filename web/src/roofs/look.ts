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

export type Kind = 'wood' | 'steel' | 'rope' | 'cloth' | 'jute' | 'paint';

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

/** Three strands laid round each other, each of yarns the other way: a round's width by one lay. */
const ropePicture = (): THREE.DataTexture => picture(64, true, (x, y) => {
  const f = (((x - y) * 3) % 1 + 1) % 1; // over one strand
  const strand = Math.sin(Math.PI * f) ** 0.7;
  const yarn = 0.5 + 0.5 * Math.sin(2 * Math.PI * ((x + y * 0.5) * 12 + f * 2));
  const speck = Math.sin(x * 2 * Math.PI * 5) * Math.sin(y * 2 * Math.PI * 7 + x * 2 * Math.PI * 3);
  const v = 0.34 + 0.56 * strand + 0.1 * yarn * strand + 0.03 * speck;
  return [v, v * (0.97 + 0.03 * strand), v * (0.9 + 0.1 * strand), 1];
});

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

/** A net looked at along its face shows more thread and less of what is behind it: its folds and its sides come out greener. */
function thicker(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = 1.0 - pow(1.0 - min(diffuseColor.a, 0.98), 1.0 / max(0.22, abs(dot(normalize(vViewPosition), normal))));\n#include <opaque_fragment>');
}

export interface RoofLook {
  root: THREE.Group;
  /** The ladders that are taken away when the way up is shut */
  ladder: THREE.Object3D[];
  /** For the ropes (roofs/ropeLook.ts) */
  rope: THREE.Material;
}

/** The model with its materials, not in the scene yet. `low`: the colours alone. */
export async function roofLook(renderer: THREE.WebGLRenderer, low: boolean): Promise<RoofLook> {
  const load = (name: string): Promise<THREE.Object3D> => new GLTFLoader().loadAsync(`/models/${name}.glb`).then((g) => g.scene);
  const [whole, fine] = await Promise.all([load('roofways'), low ? null : load('roofways_fine').catch(() => null)]);
  const grain = low ? null : loadTexture('stair_color', true, renderer);
  const relief = low ? null : loadTexture('stair_normal', false, renderer);
  if (grain && relief) await Promise.all([textureReady(grain), textureReady(relief)]);
  const rope = ropePicture();
  const plain = { vertexColors: true } as const;
  const materials: Record<Kind, THREE.MeshStandardMaterial> = {
    wood: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.86, map: grain, normalMap: relief, normalScale: new THREE.Vector2(1.3, 1.3) }),
    steel: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.46, metalness: 0.55 }),
    rope: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.95, map: rope }),
    cloth: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.9, map: netPicture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    jute: new THREE.MeshStandardMaterial({ ...plain, roughness: 1, map: jutePicture(), side: THREE.DoubleSide }),
    paint: new THREE.MeshStandardMaterial({ ...plain, roughness: 0.62 }),
  };
  if (grain) materials.wood.color.setRGB(1 / GRAIN_MEAN[0], 1 / GRAIN_MEAN[1], 1 / GRAIN_MEAN[2]).multiplyScalar(0.98);
  materials.rope.color.setScalar(1.7); // the pictures' own mean taken out
  materials.jute.color.setScalar(1.5);
  materials.cloth.onBeforeCompile = thicker;
  for (const [name, m] of Object.entries(materials)) m.name = `roofs ${name}`;
  snowy(materials.wood);
  const root = new THREE.Group();
  root.name = 'roof ways';
  const ladder: THREE.Object3D[] = [];
  const meshes: THREE.Mesh[] = [];
  for (const o of [whole, fine]) o?.traverse((m) => (m as THREE.Mesh).isMesh && meshes.push(m as THREE.Mesh));
  for (const m of meshes) {
    const [place, ...rest] = m.name.split('_');
    const kind = rest.at(-1) as Kind;
    m.material = materials[kind] ?? materials.wood;
    placesOn(m.geometry, kind === 'rope' ? SPAN : kind === 'cloth' ? SPAN / 0.3 : kind === 'jute' ? SPAN / 0.19 : kind === 'wood' && grain ? SPAN / GRAIN : 0);
    m.castShadow = kind !== 'cloth';
    m.receiveShadow = true;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    root.add(m);
    if (rest.includes('fine')) m.userData.fine = true; // drawn from nearby only
    if (place === 'ladder') ladder.push(m);
  }
  const line = new THREE.MeshStandardMaterial({ roughness: 0.95, map: rope, color: new THREE.Color('#a98f63').multiplyScalar(1.7) });
  line.name = 'roofs line';
  return { root, ladder, rope: wireMaterial(line, 0.026) };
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
