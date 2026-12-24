import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { CrowdBase, Look } from './crowd';
import { FUR_HAIR, FUR_LIGHT, FUR_REACH, hairs } from './fur';
import { softCut, softCuts } from './softCut';
import { SADDLE, type Kind } from './villagers';

/**
 * The dogs near the eye, on Medium and up: a sculpted dog with a coat of fur (tools/village_dogs.py, world/fur.ts), in
 * place of the plain one. Low and phones never fetch this module or its file.
 *
 * It moves by the villagers' own picture of bones and is coloured by its row of their palette: 2 its coat, 3 its white
 * (or the tan of a dog with a dark saddle, SADDLE), 5 its collar.
 */
const URL = '/models/dog_coats.glb';
const FUR_MAX = 0.06; // m, as the tool's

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
${FUR_REACH}`;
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
const PLACE = /* glsl */ `
transformed = (vSkin * vec4(transformed, 1.0)).xyz + furReach(objectNormal, dLie, vHair, vUp);
if (vHidden) transformed = vec3(0.0);
`;

const FRAG = /* glsl */ `
uniform highp sampler2D uPal;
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
${FUR_HAIR}`;
const COLOUR = /* glsl */ `
{
  furOn = vPart < 0.5 ? 1.0 : 0.0;
  ivec2 dRow = ivec2(0, int(vRow + 0.5));
  vec4 dHair;
  float dLock, dLong;
  float dKeep = furHair(vRest, vHair, vUp, dHair, dLock, dLong);
  if (furOn > 0.5) {
    if (dKeep < 0.1) discard;
    vec3 dA = texelFetch(uPal, dRow + ivec2(2, 0), 0).rgb, dB = texelFetch(uPal, dRow + ivec2(3, 0), 0).rgb;
    // The coat's edges run hair by hair.
    float dMark = smoothstep(0.32, 0.68, (vSaddle > 0.5 ? 1.0 - vMask.y : vMask.x) + (dHair.g - 0.5) * 0.3 + (dLock - 0.45) * mix(0.1, 0.3, dLong));
    vec3 dCoat = mix(dA, dB, dMark) * furShade(dHair, dLock, dLong, vHair, vUp);
    diffuseColor.rgb = mix(dCoat, vec3(0.012, 0.010, 0.009), vMask.z * 0.94);
  } else if (vPart < 1.5) diffuseColor.rgb = vec3(0.010, 0.009, 0.009) * (0.7 + 0.8 * dHair.r); // the nose
  else if (vPart < 2.5) diffuseColor.rgb = vec3(0.022, 0.011, 0.005); // the eyes
  else if (vPart < 3.5) diffuseColor.rgb = texelFetch(uPal, dRow + ivec2(5, 0), 0).rgb * (0.85 + 0.3 * dLock);
  else diffuseColor.rgb = vec3(0.030, 0.025, 0.022);
  diffuseColor.a = furOn > 0.5 ? dKeep : 1.0;
}
`;
const ROUGH = /* glsl */ `
roughnessFactor = vPart < 0.5 ? 0.9 : vPart < 1.5 ? 0.38 : vPart < 2.5 ? 0.06 : vPart < 3.5 ? 0.62 : 0.45;
`;
const SKY = /* glsl */ `
reflectedLight.indirectDiffuse *= 0.3 + 0.7 * vMask.w;
reflectedLight.indirectSpecular *= furOn > 0.5 ? 0.25 * vMask.w : vMask.w;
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
      .replace('#include <lights_physical_pars_fragment>', FUR_LIGHT)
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
