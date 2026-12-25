import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HAIR_FRAG, HAIR_SKY, HAIR_VERT_PARS, HAIR_WAY, hairColour, hairLights, hairVert } from '../net/hairLook';
import { hazed } from '../net/seeThrough';
import { CROWD_COLOUR, CROWD_FRAG, CROWD_NORMAL, CROWD_ROUGH, CROWD_SKY, crowdGeometry, crowdPictures, withHair } from './crowd';
import { FOLD_VERT_PARS, foldVert, limbWays } from './clothFolds';
import { figureTone } from './figureTone';
import { softCut } from './softCut';

/**
 * The Zombies game's zombies on Medium and up: people gone grey, in dirty clothes, made as the villagers near by are
 * (world/crowd.ts, tools/crowd.py --horde), in place of the plain figures of tools/zombies.py. No wounds and no blood:
 * families play this. Low and phones never fetch this module or its file.
 *
 * Only what is seen changes: the skeletons, the clips, the hit boxes, the falls and the paint are the ones of
 * world/zombies.ts, whose instanced meshes get these shapes and this material. Each zombie has one of four sets of
 * colours (from its number), so a wave isn't five figures over and over.
 */
const URL_GLB = '/models/horde.glb';
export const HORDE_NEAR_M = 11; // m: all triangles up to here, the lighter model beyond
export const HORDE_SETS = 4;

/** What of world/zombies.ts these are drawn with. */
export interface HordeBase {
  /** Per kind, in its order: its name and its bones' names in the bone picture's order */
  kinds: { name: string; bones: string[] }[];
  uniforms: Record<string, THREE.IUniform>;
  /** The attributes and the bone picture's reading, and the paint spots on a body (from vRest, vRestN, vLook) */
  skinPars: string;
  skinMatrix: string;
  /** The glow round the spot of a hit (vLook.x), and of a vest's bands by night */
  glow: string;
  /** The orange vest of the one that throws cobblestones, over the body's colour (world/vest.ts) */
  vest: string;
  paintPars: string;
  paint: string;
}
export interface HordeKind {
  shapes: [THREE.BufferGeometry, THREE.BufferGeometry];
  material: THREE.MeshStandardMaterial;
}

// Per kind, four sets of: skin, hair, top, trousers, shoes. Skins of a grey green, blue or yellow; clothes once ordinary.
const SETS: Record<string, string[][]> = {
  shirt: [['#93a083', '#3a342c', '#5d5a52', '#3d3f47', '#2a2623'], ['#8b9a90', '#2a2724', '#5d5a52', '#54483a', '#33281f'], ['#a3a282', '#6b6256', '#5d5a52', '#33403a', '#2a2623'], ['#7f8f86', '#8a8377', '#5d5a52', '#4c4c50', '#1e1c1b']],
  hoodie: [['#8a9a8c', '#2b2622', '#8a3a34', '#36404f', '#8d8a82'], ['#9aa58a', '#4a3a28', '#3f5a4c', '#2b2f38', '#5a5a5c'], ['#83938f', '#1f1c1a', '#55607a', '#4a463c', '#9a958a'], ['#a0a08a', '#6a5236', '#8a7440', '#36404f', '#3a3a3c']],
  overall: [['#94997c', '#77726a', '#8a8474', '#3f5674', '#3a2c20'], ['#8a9a88', '#54504a', '#6a5a4a', '#5a5a48', '#2a2623'], ['#9da188', '#a09a90', '#75807a', '#6a4a34', '#3a2c20'], ['#7f9088', '#3a342c', '#8a7a60', '#3c4a44', '#1e1c1b']],
  farmer: [['#8496a0', '#7a756c', '#a06a5a', '#4d5a3c', '#23231f'], ['#95a084', '#5a5046', '#6a7f92', '#5a4c3a', '#33281f'], ['#8c9a96', '#97918a', '#94885a', '#3a4454', '#23231f'], ['#a1a48c', '#3f382f', '#7a8a6a', '#54483a', '#3a2c20']],
  big: [['#73846c', '#2a2622', '#5a5444', '#3a3c40', '#231d18'], ['#7a8a88', '#4a443c', '#4a5542', '#463c30', '#231d18'], ['#868a6c', '#1f1c1a', '#6a4a3a', '#33383e', '#1c1a18'], ['#6c7f78', '#5a544c', '#444c5a', '#4a4438', '#231d18']],
};

const _grey = new THREE.Color();
/** The colours: a row per kind and set, 16 slots wide as the villagers' (tools/crowd_layout.py). */
function palette(kinds: HordeBase['kinds']): THREE.DataTexture {
  const data = new Uint8Array(16 * kinds.length * HORDE_SETS * 4).fill(255);
  const c = new THREE.Color();
  kinds.forEach(({ name }, k) => {
    for (let s = 0; s < HORDE_SETS; s++) {
      const set = (SETS[name] ?? SETS.shirt)[s];
      const all = Array.from({ length: 16 }, (_, i) => set[i] ?? '#1d1b1a');
      all.forEach((hex, i) => {
        // Faded and dull, as things that have lain in the mud: a good part of the colour goes, the skin's most.
        c.set(hex);
        const grey = c.r * 0.3 + c.g * 0.6 + c.b * 0.1;
        c.lerp(_grey.setRGB(grey, grey, grey), i === 0 ? 0.6 : 0.42).multiplyScalar(i === 0 ? 0.92 : 0.72).convertLinearToSRGB();
        data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], ((k * HORDE_SETS + s) * 16 + i) * 4);
      });
    }
  });
  const t = new THREE.DataTexture(data, 16, kinds.length * HORDE_SETS, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** How dirty a place is (`zMud`), and its colour with that on it. */
export const EARTH = /* glsl */ `float zDirt = texture(uColour, vec3(vec2(vRest.x + vRest.z * 0.8, vRest.y) * 0.9 + vRow * 0.37, 19.0)).r;
float zLow = 1.0 - smoothstep(0.1, 0.9, vRest.y);
float zMud = smoothstep(0.34, 0.74, zDirt + 0.35 * zLow) * (cSlot == 0 ? 0.42 : cSlot == 31 ? (vLayer > 9.5 ? 0.0 : 0.6) : 0.8);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.3 + vec3(0.030, 0.023, 0.014), zMud);`;

export function hordeMaterial(base: HordeBase, kind: number, pal: THREE.Texture, colour: THREE.Texture, normal: THREE.Texture, joints?: number[][]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, base.uniforms, { uPal: { value: pal }, uColour: { value: colour }, uNormal: { value: normal }, uKind: { value: kind }, uLimb: { value: limbWays(joints) } }, figureTone);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
${base.skinPars}
attribute vec2 cAt;
attribute vec2 cWhat;
${HAIR_VERT_PARS}
${FOLD_VERT_PARS}
uniform float uKind;
varying vec3 vRestN;
varying vec2 vAt;
centroid varying float vSky;
flat varying float vSlot;
flat varying float vRow;
flat varying float vLayer;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vRestN = objectNormal;
${base.skinMatrix}
objectNormal = normalize(mat3(zSkin) * objectNormal);
vRest = position;
vLook = aLook;
vLook.x *= zHitGlow(position, aAnim.w);
vAt = cAt;
${hairVert('mat3(instanceMatrix) * mat3(zSkin) * s')}
${foldVert((b) => `zBone(${b}, aAnim.x) * (1.0 - aAnim.z) + zBone(${b}, aAnim.y) * aAnim.z`)}
vSlot = cWhat.x > 30.5 && cWhat.x < 31.5 ? 31.0 : mod(cWhat.x, 16.0);
vLayer = cWhat.y;
// Its set of colours is the part of its paint row's number behind the point (world/zombies.ts).
vRow = uKind * ${HORDE_SETS}.0 + floor(fract(aLook.w) * ${HORDE_SETS}.0);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (zSkin * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = hazed(shader.fragmentShader, 'vLook.y')
      .replace('#include <common>', `#include <common>
${CROWD_FRAG}
${HAIR_FRAG}
uniform float uFlashLight;
varying vec3 vRest;
varying vec3 vRestN;
varying vec4 vLook;
${base.paintPars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${hairColour(CROWD_COLOUR)}
figSkin *= 0.35; // little blood under this skin
${base.vest}
// Dirt: earth on the clothes, most at the knees, the hems and the elbows' height, some on the skin and the hair.
${EARTH}
${base.paint}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${CROWD_ROUGH}\nroughnessFactor = mix(roughnessFactor, 0.95, zMud);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${CROWD_NORMAL}\n${HAIR_WAY}`)
      .replace('#include <lights_physical_pars_fragment>', hairLights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${CROWD_SKY}\n${HAIR_SKY}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${base.glow}`);
  };
  m.customProgramCacheKey = () => 'horde';
  return softCut(m); // the strands' ends
}

/** The zombies' shapes and material by kind, in `base`'s order, or null where the pictures can't be used. */
export async function loadHorde(base: HordeBase, renderer: THREE.WebGLRenderer): Promise<HordeKind[] | null> {
  const [gltf, pictures] = await Promise.all([new GLTFLoader().loadAsync(URL_GLB).then(withHair), crowdPictures(renderer)]);
  if (!pictures) return null;
  const pal = palette(base.kinds);
  const plain = (s: string) => s.replace(/_\d+$/, '').replace(/[._\s]/g, '').replace('Clavicle', 'Shoulder').toLowerCase();
  return base.kinds.map(({ name, bones }, k) => {
    const names = bones.map(plain);
    const shapes = [`zombie_${name}`, `zombie_${name}_mid`].map((n) => {
      const src = gltf.scene.getObjectByName(n) as THREE.Mesh | undefined;
      if (!src) throw new Error(`horde.glb: no ${n}`);
      return crowdGeometry(src, (b) => names.indexOf(plain(b)));
    }) as [THREE.BufferGeometry, THREE.BufferGeometry];
    const joints = gltf.scene.getObjectByName(`zombie_${name}`)?.userData.joints as number[][] | undefined;
    return { shapes, material: hordeMaterial(base, k, pal, pictures.colour, pictures.normal, joints) };
  });
}
