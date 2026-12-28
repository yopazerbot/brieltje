import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FOLD_SKINNED, FOLD_VERT_PARS, limbWays } from '../world/clothFolds';
import { figureTone } from '../world/figureTone';
import { CROWD_COLOUR, CROWD_FRAG, CROWD_NORMAL, CROWD_ROUGH, CROWD_SKY, crowdGeometry, crowdPictures, ownPictures, withHair } from '../world/crowd';
import { LIFE_SKINNED, LIFE_SKINNED_PARS, live } from './faceLife';
import { HAIR_FRAG, HAIR_SKY, HAIR_VERT_PARS, HAIR_WAY, hairColour, hairLights, hairVert } from './hairLook';
import { CLOTHES_VERT, shareClothes, swayOf } from './looseGear';
import { softCut } from '../world/softCut';

/**
 * Players in everyday clothes (shared/look.mjs OUTFITS): a person with a real skin, hair and clothes in place of the
 * figure in combat gear, on that figure's own bones, so with all its movements (net/swat.ts). Made by tools/everyday.py,
 * with the villagers' own stack of pictures (world/crowd.ts). Medium and up: Low and phones never fetch this module or
 * its files, a player in everyday clothes stands there in the plain figure.
 *
 * Their base pose has the arms half down, the bones' own has them straight out: a shoulder modelled near how it hangs
 * folds far better. So each has a skeleton of its own: the same bones, with their places in that pose (`inverses`).
 */
const FILES = ['everyday_man', 'everyday_woman'];
/** Brown boots, white sneakers. */
const SHOES = ['#5d3d26', '#d9d6ce'];

export interface Everyday {
  near: THREE.BufferGeometry;
  mid: THREE.BufferGeometry;
  inverses: THREE.Matrix4[];
  colour: THREE.Texture;
  normal: THREE.Texture;
  /** Its shoes' colour. */
  shoes: string;
  /** How its arms and legs lie in the file (world/clothFolds.ts). */
  limbs: THREE.Vector3[];
}

/** Trousers and the small things: everyone's; the skin, the hair, the eyes (5) and the top are the player's own. */
const REST = ['', '', '', '#3a4150', '', '#6b6f76', '#6b6f76', '#34415a', '#222326', '#d9d6cf', '#17181a', '#b9bec6', '#0c0d0f', '#2a2420', '#a8605a', '#161616'];

/** Eyes that go with a skin and a hair colour (shared/look.mjs HAIRS): grey-blue with fair hair, green with red, brown with dark. */
export function irisOf(skin: string, hair: string): string {
  const [s, h] = [skin, hair].map((x) => new THREE.Color(x).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace));
  if (s.l < 0.42 || h.l < 0.1) return '#3c2617'; // dark brown
  if (h.s < 0.1) return '#4f585e'; // with grey hair: grey
  if (h.l > 0.42) return '#475157'; // with blond: blue-grey
  if (h.l > 0.3) return h.h < 0.06 ? '#4a5238' : '#564628'; // with red: green; with light brown: hazel
  return '#50331f';
}

function palette(skin: string, hair: string, top: string, shoes: string): THREE.DataTexture {
  const data = new Uint8Array(16 * 4);
  const c = new THREE.Color();
  [skin, hair, top, REST[3], shoes, irisOf(skin, hair), ...REST.slice(6)].forEach((hex, i) => {
    c.setStyle(hex, THREE.NoColorSpace); // the hex's own (sRGB) numbers: the texture is decoded as sRGB
    data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4);
  });
  const t = new THREE.DataTexture(data, 16, 1, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** One player's clothes; `dispose` it with the figure (its small palette goes too, the pictures stay). */
export function everydayCloth(of: Everyday, skin: string, hair: string, top: string): THREE.MeshStandardMaterial {
  const pal = palette(skin, hair, top, of.shoes);
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const life = live(m);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPal: { value: pal }, uColour: { value: of.colour }, uNormal: { value: of.normal }, uLimb: { value: of.limbs } }, life, swayOf(m), figureTone);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 cAt;
attribute vec2 cWhat;
varying vec2 vAt;
centroid varying float vSky;
varying float vFade;
flat varying float vSlot;
flat varying float vRow;
flat varying float vLayer;
${HAIR_VERT_PARS}
${FOLD_VERT_PARS}
${LIFE_SKINNED_PARS}
${CLOTHES_VERT}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${LIFE_SKINNED}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vAt = cAt;
vFade = 1.0;
vRow = 0.0;
vSlot = cWhat.x > 30.5 && cWhat.x < 31.5 ? 31.0 : mod(cWhat.x, 16.0);
vLayer = cWhat.y;
${hairVert('(skinMatrix * vec4(s, 0.0)).xyz')}
${FOLD_SKINNED}
transformed = swayed(lifeMoved(transformed, uGaze.w));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CROWD_FRAG}\n${HAIR_FRAG}`)
      .replace('#include <color_fragment>', `${hairColour(CROWD_COLOUR, true)}\n#include <color_fragment>`) // before it: the paint look's splats come right after (world/paintOn.ts)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${CROWD_ROUGH}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${CROWD_NORMAL}\n${HAIR_WAY}`)
      .replace('#include <lights_physical_pars_fragment>', hairLights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${CROWD_SKY}\n${HAIR_SKY}`);
  };
  m.customProgramCacheKey = () => 'everyday';
  softCut(m); // the strands' ends
  m.addEventListener('dispose', () => pal.dispose());
  return m;
}

/** Body `i`'s person on the bones of `skeleton` (the figure's, at rest), or null where the pictures can't be used. */
export async function loadEveryday(i: number, renderer: THREE.WebGLRenderer, skeleton: THREE.Skeleton): Promise<Everyday | null> {
  const [shape, pictures] = await Promise.all([shapeOf(i, skeleton), crowdPictures(renderer)]);
  return pictures && { ...shape, colour: pictures.colour, normal: pictures.normal };
}
/** The same person for the character screen's renderer, with pictures of its own (loaded once per renderer). */
const screens = new WeakMap<THREE.WebGLRenderer, ReturnType<typeof ownPictures>>();
export async function everydayFor(i: number, renderer: THREE.WebGLRenderer, skeleton: THREE.Skeleton): Promise<Everyday | null> {
  let own = screens.get(renderer);
  if (!own) screens.set(renderer, (own = ownPictures(renderer)));
  const [shape, pictures] = await Promise.all([shapeOf(i, skeleton), own]);
  return pictures && { ...shape, ...pictures };
}

type Shape = Omit<Everyday, 'colour' | 'normal'>;
const shapes: (Promise<Shape> | undefined)[] = [];
/** Body `i`'s person laid on the bones, once: the game and the character screen draw the same one. */
export const shapeOf = (i: number, skeleton: THREE.Skeleton): Promise<Shape> =>
  (shapes[i] ??= layOut(i, skeleton).catch((e: unknown) => {
    shapes[i] = undefined; // out of reach: asked for again
    throw e;
  }));

async function layOut(i: number, skeleton: THREE.Skeleton): Promise<Shape> {
  const gltf = await new GLTFLoader().loadAsync(`/models/${FILES[i]}.glb`).then(withHair);
  const names = skeleton.bones.map((b) => b.name);
  const inverses = skeleton.boneInverses.map((m) => m.clone());
  let down = 0;
  const made: THREE.BufferGeometry[] = [];
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => void ((o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh)));
  // The arms' bones with the arms lowered about the shoulder, as the person was laid on them.
  const arms = (['L', 'R'] as const).map((s) => {
    const upper = names.indexOf(`UpperArm${s}`);
    down = meshes[0].userData.armsDown as number;
    const at = new THREE.Vector3().setFromMatrixPosition(inverses[upper].clone().invert());
    const turn = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 0, -1), THREE.MathUtils.degToRad(s === 'L' ? down : -down));
    const back = new THREE.Matrix4().makeTranslation(at).multiply(turn.invert()).multiply(new THREE.Matrix4().makeTranslation(at.clone().negate())); // lowered to straight out
    const bones = new Set<number>();
    skeleton.bones[upper].traverse((b) => void (names.includes(b.name) && bones.add(names.indexOf(b.name))));
    for (const b of bones) inverses[b].multiply(back);
    return { bones, back };
  });
  for (const mid of [false, true]) {
    const src = meshes.find((m) => m.name.endsWith('_mid') === mid);
    if (!src) throw new Error(`${FILES[i]}.glb: a mesh is missing`);
    const geo = crowdGeometry(src, (b) => names.indexOf(b));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9); // any pose, lying down too
    // Where each point is with the arms straight out: the paint's spots are kept in that pose (world/paintOn.ts).
    const { position, normal, skinIndex, skinWeight } = geo.attributes;
    const p = new Float32Array(position.count * 3), n = new Float32Array(position.count * 3);
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let k = 0; k < position.count; k++) {
      for (const [a, out, dir] of [[position, p, false], [normal, n, true]] as const) {
        v.fromBufferAttribute(a, k);
        for (const { bones, back } of arms) {
          let share = 0;
          for (let c = 0; c < 4; c++) if (bones.has(skinIndex.getComponent(k, c))) share += skinWeight.getComponent(k, c);
          if (share > 0) v.lerp(dir ? w.copy(v).transformDirection(back) : w.copy(v).applyMatrix4(back), Math.min(1, share));
        }
        v.toArray(out, k * 3);
      }
    }
    geo.setAttribute('restAt', new THREE.BufferAttribute(p, 3));
    geo.setAttribute('restN', new THREE.BufferAttribute(n, 3));
    shareClothes(geo, i, (b) => arms.some((a) => a.bones.has(b)));
    made.push(geo);
  }
  return { near: made[0], mid: made[1], inverses, shoes: SHOES[i], limbs: limbWays(meshes[0].userData.joints as number[][] | undefined) };
}
