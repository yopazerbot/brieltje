import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CROWD_COLOUR, CROWD_FRAG, CROWD_NORMAL, CROWD_ROUGH, CROWD_SKY, crowdGeometry, crowdPictures, withHair } from '../world/crowd';
import { trousersOf } from '../world/clothWeave';
import { FOLD_SKINNED, FOLD_VERT_PARS, limbWays } from '../world/clothFolds';
import { figureLights } from './figureLook';
import { figureTone } from '../world/figureTone';
import { LIFE_SKINNED, LIFE_SKINNED_PARS, live } from './faceLife';
import { FIGURE_GLOW } from './swat';

/**
 * The police officers near by on Medium and up: people with a real skin, hair and clothes under a sewn vest, a duty belt
 * and a cap (tools/officers.py), in place of the plain figure of net/officer.ts, on that figure's own skeleton and with
 * its movements. The skins, the hair and the cloth are the villagers' own stack of pictures (world/crowd.ts). Low and
 * phones never fetch this module or its file.
 */
const URL_GLB = '/models/officers.glb';
const LOOKS = ['officer_a', 'officer_b', 'officer_c'];

/** What each slot of the palette is on an officer (tools/officers.py): the uniform is everyone's, the skin and the hair their own. */
const UNIFORM = ['', '', '#232c40', '#1d2434', '#26262a', '#a6d126', '#a9adb2', '#8fa3c0', '#1a2236', '#d9dce0', '#17181a', '#b9bec6', '#0c0d0f', '#1c1a18', '#a8605a', '#161616'];
/** Per officer number, one after another: which of the people, their skin and their hair. */
const PEOPLE: [number, string, string][] = [
  [0, '#dba98a', '#3a2a1e'], [2, '#e3b696', '#5a4030'], [1, '#d29e7b', '#4a4038'], [0, '#8f5b3e', '#1a1715'], [2, '#c08463', '#241b16'], [1, '#e0b090', '#6d655c'],
];

export interface RealOfficers {
  /** Officer `n`'s (1 and up) shapes near by and a little further off */
  shapes(n: number): [THREE.BufferGeometry, THREE.BufferGeometry];
  material(n: number): THREE.MeshStandardMaterial;
}

function palette(): THREE.DataTexture {
  const data = new Uint8Array(16 * PEOPLE.length * 4);
  const c = new THREE.Color();
  PEOPLE.forEach(([, skin, hair], row) => {
    UNIFORM.forEach((hex, i) => {
      c.set(i === 0 ? skin : i === 1 ? hair : hex).convertLinearToSRGB();
      data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], (row * 16 + i) * 4);
    });
  });
  const t = new THREE.DataTexture(data, 16, PEOPLE.length, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function officerCloth(row: number, pal: THREE.Texture, colour: THREE.Texture, normal: THREE.Texture, limbs: THREE.Vector3[]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  m.defines = { ...m.defines, ...trousersOf('wool') };
  m.emissive = FIGURE_GLOW; // shared: the night's strength (net/swat.ts setTeamGlow)
  const life = live(m);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPal: { value: pal }, uColour: { value: colour }, uNormal: { value: normal }, uRow: { value: row }, uLimb: { value: limbs } }, life, figureTone);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 cAt;
attribute vec2 cWhat;
attribute vec4 cLock;
uniform float uRow;
varying vec2 vAt;
centroid varying float vSky;
varying float vFade;
varying vec3 vRest;
flat varying float vSlot;
flat varying float vRow;
flat varying float vLayer;
${FOLD_VERT_PARS}
${LIFE_SKINNED_PARS}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${LIFE_SKINNED}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vAt = cAt;
vSky = cLock.x;
vFade = 1.0;
vRest = position;
vRow = uRow;
vSlot = cWhat.x > 30.5 && cWhat.x < 31.5 ? 31.0 : mod(cWhat.x, 16.0);
vLayer = cWhat.y;
${FOLD_SKINNED}
transformed = lifeMoved(transformed, uGaze.w);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CROWD_FRAG}\nvarying vec3 vRest;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${CROWD_COLOUR}
if (cSlot == 6) figFuzz = 0.0;
// The vest's knit and the bands' rows of glass beads: only so near that they can be seen.
float oPx = length(fwidth(vRest));
if (cSlot == 5) diffuseColor.rgb *= 1.0 + 0.1 * (1.0 - smoothstep(0.0004, 0.0016, oPx)) * sin(vRest.x * 2100.0) * sin(vRest.y * 2100.0);
if (cSlot == 6) diffuseColor.rgb *= 1.0 - 0.13 * (1.0 - smoothstep(0.0006, 0.003, oPx)) * smoothstep(0.55, 1.0, abs(sin(vAt.x * 260.0 + vRest.y * 900.0)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${CROWD_ROUGH}
roughnessFactor = cSlot == 5 ? 0.72 : cSlot == 6 ? 0.42 : cSlot == 8 || cSlot == 9 ? 0.75 : cSlot == 10 ? 0.52 : cSlot == 11 ? 0.28 : cSlot == 12 ? 0.16 : cSlot == 13 ? 0.45 : roughnessFactor;`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (cSlot == 11) metalnessFactor = 0.35;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${CROWD_NORMAL}`)
      .replace('#include <lights_physical_pars_fragment>', figureLights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${CROWD_SKY}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb * (cSlot == 6 ? 1.0 : cSlot == 5 ? 0.35 : cSlot == 9 ? 0.5 : 0.0);');
  };
  m.customProgramCacheKey = () => 'officer-real';
  return m;
}

/** The officers' shapes on a skeleton with these `bones` (their names), or null where the pictures can't be used. */
export async function loadRealOfficers(renderer: THREE.WebGLRenderer, bones: string[]): Promise<RealOfficers | null> {
  const [gltf, pictures] = await Promise.all([new GLTFLoader().loadAsync(URL_GLB).then(withHair), crowdPictures(renderer)]);
  if (!pictures) return null;
  const shapes = LOOKS.map((look) => [look, `${look}_mid`].map((n) => {
    const src = gltf.scene.getObjectByName(n) as THREE.Mesh | undefined;
    if (!src) throw new Error(`officers.glb: no ${n}`);
    const geo = crowdGeometry(src, (b) => bones.indexOf(`police_${b}`));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3); // any pose
    return geo;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry]);
  const pal = palette();
  const limbs = limbWays(gltf.scene.getObjectByName(LOOKS[0])?.userData.joints as number[][] | undefined);
  const row = (n: number) => (Math.max(1, n) - 1) % PEOPLE.length;
  return {
    shapes: (n) => shapes[PEOPLE[row(n)][0]],
    material: (n) => officerCloth(row(n), pal, pictures.colour, pictures.normal, limbs),
  };
}
