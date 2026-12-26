import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inShader, shareShape } from './beachShape';
import { crowdGeometry, crowdPictures, withHair } from './crowd';
import { EARTH, HORDE_SETS, type HordeBase, type HordeKind, hordeMaterial } from './horde';
import { loadArray } from './textureFiles';
import WARD from './wardSets.json';

/**
 * The night shift: the Zombies game's zombies as the staff and the patients of a hospital, in some of the waves
 * (shared/crews.mjs). Fetched during the wave before theirs, never earlier.
 *
 * Six looks and the doctor (tools/crowd_ward.py), all adults and all dressed. The runner, a teenager, stays the usual horde's. Only
 * what is seen changes: skeletons, clips, hit boxes and rules are the ones of world/zombies.ts, the syringe and the cleaver too are
 * only for show, and two looks share a mesh, so there are no more draw calls. What they are stained with goes by the player's own
 * page: brown dirt and green slime, and blood only where that is shown (`blood`: 0 or 1, one uniform of all of them, so it
 * changes at once and no shader is built again).
 */
const URL_GLB = '/models/crowd_ward.glb';
const URL_PICTURES = '/models/crowd/ward.ktx2';

// Per kind its two looks with two sets of colours each (the doctor: one look, four sets), by the slots of tools/crowd.py. `glow`: how
// much the slot 'tyre' of a kind shines by itself: the surgeon's lamp, a little what is in the syringe and in the drip.
// `hems`: how high a kind's skirt ends, its knee, and 1 if it has one.
const { slots: SLOTS, sets: SETS, rest: REST, glow: GLOW } = WARD as { slots: string[]; sets: Record<string, Partial<Record<string, string>>[]>; rest: Record<string, string>; glow: Partial<Record<string, number>> };
const HEMS = WARD.hems as unknown as Partial<Record<string, [number, number, number]>>;
const SHINES = 12;

const _grey = new THREE.Color();
/** A row per kind and set, 16 slots wide. Washed too often: a little of the colour goes, the skin's most. */
function palette(kinds: HordeBase['kinds']): THREE.DataTexture {
  const data = new Uint8Array(16 * kinds.length * HORDE_SETS * 4).fill(255);
  const c = new THREE.Color();
  kinds.forEach(({ name }, k) => {
    for (let s = 0; s < HORDE_SETS; s++) {
      SLOTS.forEach((slot, i) => {
        c.set(SETS[name]?.[s][slot] ?? REST[slot]);
        const grey = c.r * 0.3 + c.g * 0.6 + c.b * 0.1;
        c.lerp(_grey.setRGB(grey, grey, grey), i === 0 ? 0.55 : i === 1 ? 0.12 : 0.12).multiplyScalar(i === 0 ? 0.95 : i === 1 ? 0.85 : 0.84).convertLinearToSRGB();
        data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), i === SHINES ? 255 - Math.round(255 * (GLOW[name] ?? 0)) : 255], ((k * HORDE_SETS + s) * 16 + i) * 4);
      });
    }
  });
  const t = new THREE.DataTexture(data, 16, kinds.length * HORDE_SETS, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Whose a face is (tools/ward_layout.py): 0 both looks', 1 the first's, 2 the second's; 3 both's, on the first it is a rubber glove.
// The first look has the kind's first two sets of colours. A face of the look it isn't is drawn into one point: nothing.
const WHOSE = /* glsl */ `
float bSort = mod(cWhat.x, 16.0), bWho = floor(cWhat.x / 16.0) - step(14.5, bSort);
bool bSecond = fract(aLook.w) > 0.5;
bHidden = bSecond ? bWho == 1.0 : bWho == 2.0;
vOwn = floor((cWhat.y + 2.0) / 64.0) - 1.0;
vLayer = cWhat.y - 64.0 * (vOwn + 1.0);
vSlot = bSort > 14.5 ? 31.0 : bSort;
if (bWho == 3.0 && !bSecond) {
  vSlot = 6.0;
  vLayer = -1.0;
  vOwn = -1.0;
}`;
// What the night has left on them, over the usual dirt: spots, drips and smears, on the front and on the back from a picture of
// their own (tools/ward_maps.py), another part of it for each set of colours. Mud and slime, or blood.
const STAINS = /* glsl */ `
vec4 nPic = texture(uWard, vec3(vRest.x * 0.77 + 0.5 + vRow * 0.31, vRow * 0.43 - vRest.y * 0.77 + abs(vRest.z) * 0.5, 8.0));
float nSide = smoothstep(-0.02, 0.02, vRest.z), nHow = mix(nPic.a, nPic.g, nSide);
float nSlime = smoothstep(0.42, 0.52, texture(uColour, vec3(vRest.xy * 0.31 + vRow * 0.23, 19.0)).r);
float nStain = nHow * (cSlot == 31 && vLayer > 9.5 ? 0.0 : cSlot == 0 ? 0.62 : cSlot == 1 ? 0.35 : cSlot == 12 ? 0.3 : 0.94);
// The hems have been through every puddle, the stockings lie in creases round the knee, and what hangs in the face is matted.
float nHem = cSlot == 2 || cSlot == 8 ? (1.0 - smoothstep(uHem.x - 0.01, uHem.x + 0.17, vRest.y + 0.13 * (zDirt - 0.5) + 0.02 * sin(vRest.x * 47.0))) * uHem.z : 0.0;
if (cSlot == 7) {
  float nFold = vRest.y - uHem.y + 0.02 * sin(vRest.x * 33.0 + vRest.z * 41.0), nBent = exp(-nFold * nFold * 260.0);
  diffuseColor.rgb *= 1.0 - 0.24 * nBent * smoothstep(0.4, 1.0, 0.5 + 0.3 * sin(nFold * 215.0) + 0.3 * sin(nFold * 390.0 + vRest.x * 60.0));
  nHem = 0.7 * (1.0 - smoothstep(0.05, 0.27, vRest.y + 0.16 * (zDirt - 0.5)));
}
if (cSlot == 1) nHem = 0.7 * smoothstep(0.42, 0.62, zDirt);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.36 + vec3(0.036, 0.028, 0.017), clamp(nHem, 0.0, 1.0) * 0.85);
vec3 nMuck = mix(vec3(0.085, 0.052, 0.024), vec3(0.150, 0.215, 0.040), nSlime), nBlood = mix(vec3(0.155, 0.012, 0.010), vec3(0.070, 0.010, 0.008), smoothstep(0.35, 1.0, nHow));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(nMuck, nBlood, uBlood), nStain);`;

function material(base: HordeBase, kind: number, pal: THREE.Texture, own: THREE.Texture, shared: { colour: THREE.Texture; normal: THREE.Texture }, hem: [number, number, number], blood: { value: number }, joints?: number[][]): THREE.MeshStandardMaterial {
  const m = hordeMaterial(base, kind, pal, shared.colour, shared.normal, joints);
  const usual = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    usual.call(m, shader, renderer);
    shader.uniforms.uWard = { value: own };
    shader.uniforms.uBlood = blood;
    shader.uniforms.uHem = { value: new THREE.Vector3(...hem) };
    let v = shader.vertexShader;
    v = inShader(v, 'flat varying float vLayer;', 'flat varying float vLayer;\nflat varying float vOwn;\nbool bHidden;');
    v = inShader(v, 'vSlot = cWhat.x > 30.5 && cWhat.x < 31.5 ? 31.0 : mod(cWhat.x, 16.0);\nvLayer = cWhat.y;', WHOSE);
    shader.vertexShader = inShader(v, 'transformed = (zSkin * vec4(transformed, 1.0)).xyz;', 'transformed = bHidden ? vec3(0.0) : (zSkin * vec4(transformed, 1.0)).xyz;');
    let f = shader.fragmentShader;
    f = inShader(f, 'flat varying float vLayer;', /* glsl */ `flat varying float vLayer;
flat varying float vOwn;
uniform mediump sampler2DArray uWard;
uniform float uBlood;
uniform vec3 uHem; // how high the skirts' hem is, how high the knee, and whether there is such a hem at all
varying vec2 vAt;
// A place in the pictures: the night shift's own, or the villagers'
vec4 bPicture() { return vOwn > -0.5 ? texture(uWard, vec3(vAt, vOwn)) : texture(uColour, vec3(vAt, vLayer)); }
vec4 bAround(float lod) { return vOwn > -0.5 ? textureLod(uWard, vec3(vAt, vOwn), lod) : textureLod(uColour, vec3(vAt, vLayer), lod); }`).replace('varying vec2 vAt;\n// Taken inside', '// Taken inside');
    f = inShader(f, 'vec4 cPic = texture(uColour, vec3(vAt, vLayer));', 'vec4 cPic = bPicture();');
    f = inShader(f, 'textureLod(uColour, vec3(vAt, vLayer), log2(max(cPx1, 1.0)) + 3.5)', 'bAround(log2(max(cPx1, 1.0)) + 3.5)');
    f = inShader(f, 'texture(uNormal, vec3(vAt, vLayer)).xyz * 2.0 - 1.0', '(vOwn > -0.5 ? vec3(0.0, 0.0, 1.0) : texture(uNormal, vec3(vAt, vLayer)).xyz * 2.0 - 1.0)');
    f = inShader(f, 'texture(uColour, vec3(vAt + vFold.xy, vLayer)).a', '(vOwn > -0.5 ? texture(uWard, vec3(vAt + vFold.xy, vOwn)).a : texture(uColour, vec3(vAt + vFold.xy, vLayer)).a)');
    // A cloth of its own: its weave, and in the second colour its print.
    f = inShader(f, 'diffuseColor.rgb = cBase;', `if (vOwn > 3.5 && vLayer < -0.5) {
  vec4 nCloth = texture(uWard, vec3(vAt, vOwn));
  cBase = mix(cBase, texelFetch(uPal, ivec2(6, int(vRow + 0.5)), 0).rgb, nCloth.a) * nCloth.g * 2.0;
}
diffuseColor.rgb = cBase;`);
    f = inShader(f, 'roughnessFactor = mix(roughnessFactor, 0.95, zMud);', 'roughnessFactor = mix(mix(roughnessFactor, 0.95, zMud), 0.42, nStain * 0.8);');
    f = inShader(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (cSlot == 12) totalEmissiveRadiance += diffuseColor.rgb * (1.0 - texelFetch(uPal, ivec2(12, int(vRow + 0.5)), 0).a) * 7.0;');
    shader.fragmentShader = inShader(f, EARTH, inShader(EARTH, ': 0.8);', ': 0.46);') + STAINS); // (white cloth: it shows far more)
  };
  m.customProgramCacheKey = () => 'horde-ward';
  return m;
}

/** The shapes and materials by kind, in the usual horde's order; null for who isn't one of them (the runner). `usual`: what that horde is
 * drawn with, once it is there; without it there is no night shift either. */
export async function loadWard(usual: Promise<HordeBase | null>, renderer: THREE.WebGLRenderer, blood: { value: number }): Promise<(HordeKind | null)[] | null> {
  const [gltf, own, shared, base] = await Promise.all([new GLTFLoader().loadAsync(URL_GLB).then(withHair), loadArray(URL_PICTURES, renderer), crowdPictures(renderer), usual]);
  if (!own || !shared || !base) return null;
  own.wrapS = own.wrapT = THREE.RepeatWrapping;
  own.anisotropy = 4;
  own.needsUpdate = true;
  const pal = palette(base.kinds);
  const plain = (s: string) => s.replace(/_\d+$/, '').replace(/[._\s]/g, '').replace('Clavicle', 'Shoulder').toLowerCase();
  return base.kinds.map(({ name, bones }, k) => {
    const [near, mid] = [`zombie_${name}`, `zombie_${name}_mid`].map((n) => gltf.scene.getObjectByName(n) as THREE.Mesh | undefined);
    if (!near || !mid) return null;
    const names = bones.map(plain);
    const shapes = [near, mid].map((src) => crowdGeometry(src, (b) => names.indexOf(plain(b)))) as [THREE.BufferGeometry, THREE.BufferGeometry];
    // As WHOSE has it in the shader.
    for (const geo of shapes) shareShape(geo, (i) => Math.floor(geo.attributes.cWhat.getX(i) / 16) - (geo.attributes.cWhat.getX(i) % 16 > 14.5 ? 1 : 0));
    return { shapes, material: material(base, k, pal, own, shared, HEMS[name] ?? [0, 0, 0], blood, near.userData.joints as number[][] | undefined) };
  });
}
