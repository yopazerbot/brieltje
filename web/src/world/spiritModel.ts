import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { halfSize, loadFile } from './textureFiles';

/**
 * The Brook Spirit's model and maps as files (tools/brook_spirit.py makes them), fetched when you come near its wood:
 * - `brook-spirit-low.glb`: the middle and the far model, everything thin that swings (`hair`: rods, twigs, leaves, water
 *   weed, loose bark, fence wire), the lantern. Every preset fetches it.
 * - `brook-spirit.glb`: the near model, for Medium and up only.
 * - The maps, two sets (`stem`, `limb`), as KTX2 at 2048 (Medium and up) or 1024 (Low, phones), or one WebP of each.
 *
 * The corners stay as small as they are stored (whole numbers in a cube of 8 m): `box` turns them into metres, as the
 * skinned meshes' bind matrix. Each corner hangs on one or two bones, packed in its second uv.
 */
export interface SpiritMaps {
  color: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
}
export type SpiritSet = 'stem' | 'limb';
export type SpiritLevel = 'near' | 'mid' | 'far';

export interface SpiritModel {
  parts: Partial<Record<SpiritLevel, Record<SpiritSet, THREE.BufferGeometry>>>;
  hair: THREE.BufferGeometry;
  /** How many of the hair's indices the light version draws */
  hairLight: number;
  heart: THREE.BufferGeometry;
  /** From the stored numbers to metres */
  box: THREE.Matrix4;
  bones: { name: string; at: THREE.Vector3 }[];
  /** Where the lantern hangs; the eyes' holes: where, how wide, which way they look (all as modelled) */
  heartAt: THREE.Vector3;
  eyes: { at: THREE.Vector3; r: number; d: THREE.Vector3 }[];
  maps: Record<SpiritSet, SpiritMaps>;
  low: boolean;
}

const BASE = '/models/brook-spirit';
const cache = new Map<string, { maps: Record<SpiritSet, SpiritMaps>; ready: Promise<boolean> }>();

function mapsOf(half: boolean, renderer?: THREE.WebGLRenderer): { maps: Record<SpiritSet, SpiritMaps>; ready: Promise<boolean> } {
  const key = half ? 'half' : 'full';
  const had = cache.get(key);
  if (had) return had;
  const waits: Promise<boolean>[] = [];
  const one = (name: string, colour: boolean): THREE.Texture => {
    const webp = `${BASE}/${name}.webp`;
    let t: THREE.Texture;
    if (renderer) {
      const got = loadFile(`${BASE}/ktx2${half ? '/half' : ''}/${name}.ktx2`, webp, colour, renderer, { flipY: false });
      t = got.texture;
      waits.push(got.ready);
    } else {
      waits.push(new Promise((resolve) => {
        t = new THREE.TextureLoader().load(webp, () => resolve(true), undefined, () => resolve(false));
      }));
      t = t!;
      t.flipY = false;
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    }
    t.anisotropy = half ? 2 : 6;
    return t;
  };
  const set = (s: SpiritSet): SpiritMaps => ({ color: one(`${s}_color`, true), normal: one(`${s}_normal`, false), orm: one(`${s}_orm`, false) });
  const maps = { stem: set('stem'), limb: set('limb') };
  const got = { maps, ready: Promise.all(waits).then((r) => r.every(Boolean)) };
  cache.set(key, got);
  return got;
}

/** The bones of each corner out of its packed second uv, as three's skinning wants them. */
function bones(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv1 = g.getAttribute('uv1');
  const n = uv1.count;
  // Floats: a bone's number read from a byte takes one more version of the shader, made in the first picture (world/drawAhead.ts).
  const index = new Float32Array(n * 4);
  const weight = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = uv1.getX(i);
    const w = a & 255;
    index[i * 4] = a >> 8;
    index[i * 4 + 1] = uv1.getY(i);
    weight[i * 4] = 255 - w;
    weight[i * 4 + 1] = w;
  }
  g.deleteAttribute('uv1');
  g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.5, 0), 9);
  return g;
}

type File = { get: (name: string) => THREE.BufferGeometry; extras: Record<string, unknown>; box: THREE.Matrix4 };
const files = new Map<string, Promise<File>>();
const file = (url: string): Promise<File> => {
  let job = files.get(url);
  if (!job) {
    files.set(url, (job = new GLTFLoader().loadAsync(url).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const first = gltf.scene.children[0];
      return { get: (name: string) => (gltf.scene.getObjectByName(name) as THREE.Mesh).geometry, extras: gltf.scene.userData, box: first.matrixWorld.clone() };
    })));
    job.catch(() => files.delete(url)); // a failed fetch may be tried again
  }
  return job;
};
const v3 = (a: unknown): THREE.Vector3 => new THREE.Vector3().fromArray(a as number[]);

const models = new Map<string, Promise<SpiritModel | null>>();

/** The model for a look (`low`: Low and phones), fetched once each; null if it can't be. */
export function loadSpiritModel(low: boolean, renderer?: THREE.WebGLRenderer): Promise<SpiritModel | null> {
  const key = low ? 'low' : 'high';
  let job = models.get(key);
  if (job) return job;
  const maps = mapsOf(low || halfSize, renderer);
  job = Promise.all([file(`${BASE}-low.glb`), low ? null : file(`${BASE}.glb`), maps.ready]).then(
    ([light, near]) => {
      const level = (f: File, l: SpiritLevel) => ({ stem: skinned(f, `stem_${l}`), limb: skinned(f, `limb_${l}`) });
      const x = light.extras as { bones: { name: string; at: number[] }[]; heart: number[]; light: number; eyes: { at: number[]; r: number; d: number[] }[] };
      return {
        parts: { ...(near ? { near: level(near, 'near') } : {}), mid: level(light, 'mid'), far: level(light, 'far') },
        hair: hairOf(light),
        hairLight: x.light,
        heart: light.get('heart'),
        box: light.box,
        bones: x.bones.map((b) => ({ name: b.name, at: v3(b.at) })),
        heartAt: v3(x.heart),
        eyes: x.eyes.map((e) => ({ at: v3(e.at), r: e.r, d: v3(e.d).normalize() })),
        maps: maps.maps,
        low,
      };
    },
    () => {
      models.delete(key);
      return null;
    },
  );
  models.set(key, job);
  return job;
}

/** The hair's numbers under names of their own, for its shader (world/spiritSkin.ts). */
const hairOf = (f: File): THREE.BufferGeometry => {
  const g = skinned(f, 'hair');
  for (const [from, to] of [['color', 'aColour'], ['_root', 'aRoot'], ['uv', 'aAlong']]) {
    const a = g.getAttribute(from);
    if (!a) continue;
    g.setAttribute(to, a);
    g.deleteAttribute(from);
  }
  return g;
};
const done = new WeakSet<THREE.BufferGeometry>();
const skinned = (f: File, name: string): THREE.BufferGeometry => {
  const g = f.get(name);
  if (!done.has(g)) {
    bones(g);
    done.add(g);
  }
  return g;
};
