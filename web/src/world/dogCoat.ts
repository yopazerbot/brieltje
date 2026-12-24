import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { nextFrame } from '../pause';
import type { CrowdBase, Look } from './crowd';
import { softCut, softCuts } from './softCut';
import { SADDLE, type Kind } from './villagers';

/**
 * The dogs near the eye, on Medium and up: a sculpted dog with a coat of fur (tools/village_dogs.py), in place of the
 * plain one. Low and phones never fetch this module or its file.
 *
 * Fur as big games draw it, in shells: the dog is drawn a few times over, every time a little further out along the way
 * its hair lies, and of each shell only the hairs that reach it are left. Which spot has a hair, and how long it is, is
 * read from a small block of noise at the spot's place on the standing dog: the same hair in every shell, no seams. The
 * shells are copies of one mesh in one draw (`gl_InstanceID`), so a dog costs its triangles and nothing on the CPU.
 *
 * It moves by the villagers' own picture of bones and is coloured by its row of their palette: 2 its coat, 3 its white
 * (or the tan of a dog with a dark saddle, SADDLE), 5 its collar.
 */
const URL = '/models/dog_coats.glb';
const FUR_MAX = 0.06; // m, as the tool's

const SIZE = 64;
/** Hairs in a block of 64 texels, lying anywhere, over and over: r is 1 in the middle of a hair to 0 between them, g a number of the hair's own. */
async function hairs(): Promise<THREE.Data3DTexture> {
  const out = new Uint8Array(SIZE * SIZE * SIZE * 2);
  const best = new Float32Array(SIZE * SIZE * SIZE).fill(1e9);
  const CELL = 4;
  const N = SIZE / CELL;
  let s = 5077;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < N; k++) {
    if (k % 4 === 0) await nextFrame();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const [x, y, z, id] = [(i + rand()) * CELL, (j + rand()) * CELL, (k + rand()) * CELL, Math.floor(rand() * 256)];
      const [x0, y0, z0] = [Math.floor(x) - 4, Math.floor(y) - 4, Math.floor(z) - 4];
      for (let c = z0; c < z0 + 9; c++) for (let b = y0; b < y0 + 9; b++) for (let a = x0; a < x0 + 9; a++) {
        const d = (a + 0.5 - x) ** 2 + (b + 0.5 - y) ** 2 + (c + 0.5 - z) ** 2;
        const at = ((c + SIZE) % SIZE) * SIZE * SIZE + ((b + SIZE) % SIZE) * SIZE + ((a + SIZE) % SIZE);
        if (d >= best[at]) continue;
        best[at] = d;
        out[at * 2] = Math.max(0, 255 * (1 - Math.sqrt(d) / (CELL * 0.9)));
        out[at * 2 + 1] = id;
      }
    }
  }
  const t = new THREE.Data3DTexture(out, SIZE, SIZE, SIZE);
  t.format = THREE.RGFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
attribute vec4 dN;
attribute vec4 dFlow;
attribute vec4 dMask;
varying vec3 vRest;
varying vec3 vLie;
varying vec4 vMask;
varying float vUp;
varying float vHair;
flat varying float vPart;
flat varying float vSaddle;
`;
const skin = (layers: number) => /* glsl */ `
mat4 vSkin = vSkinAt(aAnim.x) * (1.0 - aAnim.z) + vSkinAt(aAnim.y) * aAnim.z;
objectNormal = normalize(mat3(vSkin) * dN.xyz);
vRest = position;
vMask = dMask;
vPart = floor(dN.w * 127.0 + 0.5);
vHair = dFlow.w * ${FUR_MAX.toFixed(3)};
vUp = float(gl_InstanceID % ${layers}) / ${(layers - 1).toFixed(1)};
vSlot = 2.0;
vRow = aAnim.w;
vShade = 1.0;
vFade = aLook.x;
vSaddle = float((int(aLook.y + 0.5) / ${SADDLE}) % 2);
bool vHidden = vUp > 0.0 && vPart > 0.5; // nose, eyes, collar and claws: whole pieces, in the first shell only
vec3 dLie = normalize(mat3(vSkin) * dFlow.xyz);
vLie = normalMatrix * mat3(instanceMatrix) * dLie;
`;
/** A hair leaves the skin at a slant and lies down towards its tip, the long ones hanging a little. */
const PLACE = /* glsl */ `
transformed = (vSkin * vec4(transformed, 1.0)).xyz;
transformed += (objectNormal * (0.62 * vUp - 0.16 * vUp * vUp) + dLie * (0.30 * vUp + 0.45 * vUp * vUp) - vec3(0.0, 6.0 * vHair * vUp * vUp, 0.0)) * vHair;
if (vHidden) transformed = vec3(0.0);
`;

const FRAG = /* glsl */ `
uniform highp sampler2D uPal;
uniform mediump sampler3D uHairs;
flat varying float vSlot;
flat varying float vRow;
flat varying float vPart;
flat varying float vSaddle;
varying float vShade;
varying float vFade;
varying vec3 vRest;
varying vec3 vLie;
varying vec4 vMask;
varying float vUp;
varying float vHair;
float dogFur = 0.0;
`;
const COLOUR = /* glsl */ `
{
  dogFur = vPart < 0.5 ? 1.0 : 0.0;
  ivec2 dRow = ivec2(0, int(vRow + 0.5));
  // A long coat has coarser locks than a short one.
  float dLong = smoothstep(0.010, 0.024, vHair);
  float dFine = mix(30.0, 15.0, dLong);
  vec4 dHair = texture(uHairs, vRest * dFine);
  float dHalf = texture(uHairs, vRest * dFine * 0.51 + 0.71).r;
  float dLock = texture(uHairs, vRest * dFine * 0.23 + 0.37).r;
  // Further off a hair is thinner than a pixel and averages out: there the locks carry the coat.
  float dTexels = length(fwidth(vRest)) * dFine * 64.0;
  float dStrand = mix(dHair.r, 0.55 * dHalf + 0.5 * dLock, dLong * smoothstep(1.2, 4.5, dTexels));
  float dKeep = 1.0;
  if (dogFur > 0.5) {
    if (vUp > 0.0 && vHair < 0.0009) discard; // bare skin has no shells
    // Each shell higher up holds fewer and thinner hairs; whole locks reach further than others.
    float dCut = mix(0.06, 0.86, pow(vUp, 0.8)) + (0.45 - dLock) * 0.55 * vUp + (dHair.g - 0.5) * 0.22 * vUp;
    dKeep = vUp < 0.001 ? 1.0 : clamp((dStrand - dCut) / clamp(fwidth(dStrand), 0.06, 1.0) + 0.5, 0.0, 1.0);
    #ifdef ALPHA_TO_COVERAGE
    if (dKeep < 0.1) discard;
    #else
    if (dKeep < 0.5) discard;
    #endif
    vec3 dA = texelFetch(uPal, dRow + ivec2(2, 0), 0).rgb, dB = texelFetch(uPal, dRow + ivec2(3, 0), 0).rgb;
    // The coat's edges run hair by hair.
    float dMark = smoothstep(0.32, 0.68, (vSaddle > 0.5 ? 1.0 - vMask.y : vMask.x) + (dHair.g - 0.5) * 0.3 + (dLock - 0.45) * mix(0.1, 0.3, dLong));
    vec3 dCoat = mix(dA, dB, dMark);
    dCoat *= (0.78 + 0.44 * dHair.g) * (1.0 + mix(0.12, 0.34, dLong) * (dLock - 0.45));
    dCoat *= mix(mix(0.72, 0.42, smoothstep(0.006, 0.03, vHair)), 1.12, vUp); // deep between the hairs it is dark
    diffuseColor.rgb = mix(dCoat, vec3(0.012, 0.010, 0.009), vMask.z * 0.94);
  } else if (vPart < 1.5) diffuseColor.rgb = vec3(0.010, 0.009, 0.009) * (0.7 + 0.8 * dHair.r); // the nose
  else if (vPart < 2.5) diffuseColor.rgb = vec3(0.022, 0.011, 0.005); // the eyes
  else if (vPart < 3.5) diffuseColor.rgb = texelFetch(uPal, dRow + ivec2(5, 0), 0).rgb * (0.85 + 0.3 * dLock);
  else diffuseColor.rgb = vec3(0.030, 0.025, 0.022);
  diffuseColor.a = dKeep;
}
`;
const ROUGH = /* glsl */ `
roughnessFactor = vPart < 0.5 ? 0.9 : vPart < 1.5 ? 0.38 : vPart < 2.5 ? 0.06 : vPart < 3.5 ? 0.62 : 0.45;
`;
/** Hair takes light round its edges and has its gloss across the way it lies, not along a mirror's normal (Kajiya and Kay). */
const LIGHT = /* glsl */ `#include <lights_physical_pars_fragment>
void RE_Direct_Fur(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  if (dogFur < 0.5) {
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    return;
  }
  float nl = dot(geometryNormal, directLight.direction);
  float lit = saturate((nl + 0.22) / 1.22);
  reflectedLight.directDiffuse += lit * lit * directLight.color * BRDF_Lambert(material.diffuseContribution);
  float th = dot(normalize(vLie), normalize(directLight.direction + geometryViewDir));
  float gloss = pow(max(0.0, 1.0 - th * th), 24.0) * smoothstep(-0.1, 0.35, nl) * (0.25 + 0.75 * vUp);
  reflectedLight.directSpecular += gloss * directLight.color * (0.010 + 0.10 * material.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Fur`;
const SKY = /* glsl */ `
reflectedLight.indirectDiffuse *= 0.3 + 0.7 * vMask.w;
reflectedLight.indirectSpecular *= dogFur > 0.5 ? 0.25 * vMask.w : vMask.w;
reflectedLight.directDiffuse *= 0.6 + 0.4 * vMask.w;
`;

function coat(base: CrowdBase, hair: THREE.Data3DTexture, layers: number): THREE.MeshStandardMaterial {
  const m = softCut(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0 }));
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uBones: { value: base.bones }, uWrap: { value: base.wrap }, uRowW: { value: base.rowW }, uPal: { value: base.palette }, uHairs: { value: hair } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${base.vertPars}\n${VERT}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${skin(layers)}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (vFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${ROUGH}`)
      .replace('#include <lights_physical_pars_fragment>', LIGHT)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${SKY}`);
  };
  m.customProgramCacheKey = () => `dog-coat-${layers}`;
  return m;
}

/** The dogs' looks, the smooth one with hanging ears first, then the long-haired one with pricked ears. */
export async function loadDogs(base: CrowdBase): Promise<{ looks: Look[]; group: THREE.Group } | null> {
  const of = base.kinds.get('dog');
  if (!of) return null;
  const [gltf, hair] = await Promise.all([new GLTFLoader().loadAsync(URL), hairs()]);
  const group = new THREE.Group();
  group.name = 'dogs';
  // More shells where the edges are soft (High and Ultra); fewer further off.
  const [many, few] = softCuts() ? [16, 6] : [9, 4];
  const materials = { near: coat(base, hair, many), mid: coat(base, hair, few) };
  const make = (name: string, near: boolean): Kind => {
    const src = gltf.scene.getObjectByName(name) as THREE.Mesh;
    const from = src.geometry.attributes;
    const layers = near ? many : few;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', from.position);
    geo.setAttribute('normal', from._n);
    geo.setAttribute('dN', from._n);
    geo.setAttribute('dFlow', from._flow);
    geo.setAttribute('dMask', from._mask);
    const map = (src.userData.bones as string[]).map((b) => Math.max(0, of.bones.indexOf(`dog_${b}`)));
    const joint = (from.skinIndex ?? from.joints_0) as THREE.BufferAttribute;
    const ids = new Uint8Array(joint.count * 4);
    for (let i = 0; i < joint.count; i++) for (let c = 0; c < 4; c++) ids[i * 4 + c] = map[joint.getComponent(i, c)] ?? 0;
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
    geo.setAttribute('skinWeight', from.skinWeight);
    geo.setIndex(src.geometry.index);
    const each = () => new THREE.InstancedBufferAttribute(new Float32Array(of.room * 4), 4, false, layers).setUsage(THREE.DynamicDrawUsage);
    const [anim, look] = [each(), each()];
    geo.setAttribute('aAnim', anim);
    geo.setAttribute('aLook', look);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.45, 0), 0.9);
    const mesh = new THREE.InstancedMesh(geo, near ? materials.near : materials.mid, of.room);
    mesh.instanceMatrix.meshPerAttribute = layers; // a dog's shells stand in one place
    const bounds = mesh.computeBoundingSphere;
    mesh.computeBoundingSphere = function () {
      const n = this.count;
      this.count = n / layers;
      bounds.call(this);
      this.count = n;
    };
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = false; // a patch on the ground instead (world/figureShadows.ts)
    mesh.receiveShadow = true;
    mesh.userData.ignoreRay = true;
    mesh.userData.noAO = true;
    mesh.raycast = () => {};
    mesh.name = `dogs-${name}`;
    group.add(mesh);
    return { mesh, clips: of.clips, anim, look, ways: [], layers };
  };
  const looks = ['dog_smooth', 'dog_long'].map((n) => ({ near: make(n, true), mid: make(`${n}_mid`, false) }));
  return { looks, group };
}
