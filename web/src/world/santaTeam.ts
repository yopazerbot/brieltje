import * as THREE from 'three';
import { figureLights } from '../net/figureLook';
import { snowOn } from './snowCover';

/**
 * Santa's sleigh and reindeer seen from near by, on Medium and up (Low and phones keep the plain colours and never fetch
 * this module): red lacquer under a clear coat, brass, velvet, sacking and wood in place of one matt paint; and a
 * reindeer's winter coat, grey-brown with a pale mane, belly and rump, with fur that stands out of it.
 *
 * The fur is done as games do it: the body drawn again some layers further out each time (`SHELLS`), every layer keeping
 * only the hairs that reach that far. All layers of one animal are one mesh on its own skeleton, so its clips move them.
 */

const NOISE = /* glsl */ `
float tHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1130, 0.0973 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
float tNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( tHash( i ), tHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( tHash( i + vec3( 0, 1, 0 ) ), tHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( tHash( i + vec3( 0, 0, 1 ) ), tHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( tHash( i + vec3( 0, 1, 1 ) ), tHash( i + 1.0 ), f.x ), f.y ), f.z );
}
float tFade( vec3 p, float size ) { return 1.0 - smoothstep( 0.2, 0.5, max( length( dFdx( p ) ), length( dFdy( p ) ) ) / size ); }
float figSkin = 0.0, figFuzz = 0.0;
`;
const BUMP = /* glsl */ `
if ( tBump != 0.0 ) {
  vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
  vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
  float det = dot( sx, r1 );
  normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( tBump ) * r1 + dFdy( tBump ) * r2 ) * tDeep );
}
`;

/** The sleigh, by its colour slots (world/santa.ts SLEIGH_LOOK, which has its colours): `uv.x` is the slot. */
export function sleighMaterial(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSlot;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlot = floor(uv.x);\nvRest = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vSlot;\nvarying vec3 vRest;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
int sSlot = int(vSlot + 0.5);
bool sLacquer = sSlot == 0, sGold = sSlot == 1 || sSlot == 7, sWood = sSlot == 2 || sSlot == 10, sVelvet = sSlot == 3, sSack = sSlot == 4;
float tBump = 0.0, tDeep = 0.0003, sRough = 0.45;
float sWear = tNoise(vRest * 9.0) * 0.6 + tNoise(vRest * 31.0) * 0.4;
if (sLacquer) { diffuseColor.rgb *= vec3(0.72, 0.6, 0.6) * (0.92 + 0.16 * sWear); sRough = 0.42; }
else if (sGold) { diffuseColor.rgb = vec3(0.83, 0.55, 0.2) * (0.8 + 0.3 * sWear); sRough = 0.24 + 0.22 * sWear; }
else if (sWood) {
  float g = tNoise(vRest * vec3(60.0, 60.0, 5.0)) * 0.6 + tNoise(vRest * vec3(190.0, 190.0, 11.0)) * 0.4;
  diffuseColor.rgb *= 0.6 + 0.8 * g; sRough = 0.5 + 0.25 * g; tBump = g * tFade(vRest, 0.012); tDeep = 0.0006;
} else if (sVelvet) { figFuzz = 1.0; sRough = 1.0; diffuseColor.rgb *= 0.8 + 0.4 * tNoise(vRest * vec3(14.0, 14.0, 9.0)); }
else if (sSack) {
  vec3 t = vRest * 3.14159 / 0.004;
  tBump = (sin(t.x + t.z) * sin(t.y) * 0.5 + tNoise(vRest * 240.0) - 0.5) * tFade(vRest, 0.004); tDeep = 0.0008;
  diffuseColor.rgb *= (0.8 + 0.35 * sWear) * (1.0 + 0.35 * tBump); sRough = 0.95;
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = sRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = sGold ? 1.0 : 0.0;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BUMP}`)
      .replace('#include <lights_physical_pars_fragment>', figureLights)
      // The clear coat lies on the lacquer and, thinner, on the presents' paper.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = (sLacquer ? 1.0 : (sGold || sWood || sVelvet || sSack) ? 0.0 : 0.35) * (1.0 - snowLay);');
    snowOn(shader, '1.0', 0.92); // on the runners, the seat's back and the sacks (world/snowCover.ts)
  };
  m.customProgramCacheKey = () => 'santaSleigh';
  return m;
}

const SHELLS = 12;
/** In the picture (tools/santa.py atlas_image): the body, the head, the antlers, and flat colours for bells, eyes and harness. */
const PART = /* glsl */ `
float dMane(vec2 at) { // the neck, dark in the picture
  return at.y > 0.5 ? 0.0 : at.x < 0.5 ? 1.0 - smoothstep(0.1, 0.15, at.x) : at.y > 0.29 ? max(1.0 - smoothstep(0.58, 0.63, at.x), smoothstep(0.92, 0.965, at.x)) : 0.0;
}
`;
const COAT = /* glsl */ `
vec3 dCoat(vec3 pic, vec2 at, vec3 rest) {
  float lum = dot(pic, vec3(0.3, 0.55, 0.15));
  float mane = dMane(at);
  if (at.x > 0.5) { // the head keeps its face; less yellow
    vec3 face = mix(pic, lum * vec3(1.06, 0.98, 0.88), 0.55);
    return mix(face, vec3(0.42, 0.37, 0.31) * clamp(lum / 0.03, 0.6, 1.5), mane);
  }
  float leg = 1.0 - smoothstep(0.42, 0.72, rest.y);
  float belly = (1.0 - smoothstep(0.62, 0.8, rest.y)) * (1.0 - leg);
  float rump = smoothstep(-0.5, -0.72, rest.z) * smoothstep(0.7, 0.85, rest.y);
  vec3 c = mix(vec3(0.150, 0.112, 0.082), vec3(0.235, 0.190, 0.148), tNoise(rest * vec3(5.0, 4.0, 4.0)));
  c = mix(c, vec3(0.085, 0.065, 0.05), leg);
  c = mix(c, vec3(0.38, 0.33, 0.28), max(belly * 0.6, rump * 0.85));
  float detail = clamp(lum / 0.16, 0.55, 1.5);
  c *= mix(mix(1.0, detail, 0.6), 1.0, leg * 0.4);
  return mix(c, vec3(0.42, 0.37, 0.31) * clamp(lum / 0.02, 0.7, 1.4), mane);
}
`;

function deerShader(shader: THREE.WebGLProgramParametersWithUniforms, fur: boolean): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${fur ? `attribute float aShell;\nvarying float vShell;\nvarying float vLong;\n${PART}` : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vRest = position;
${fur ? `// Long on the neck and under it, short on the legs and the face; the tips fall back and down.
float dBody = uv.x < 0.5 ? 1.0 : 0.0;
vLong = mix(mix(0.007, 0.024, smoothstep(0.45, 0.8, position.y)) * dBody + 0.007 * (1.0 - dBody), 0.062, dMane(uv));
vShell = aShell;
transformed += normal * vLong * aShell + vec3(0.0, -0.75, -0.45) * vLong * aShell * aShell;` : ''}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${fur ? 'varying float vShell;\nvarying float vLong;' : ''}\n${NOISE}\n${PART}\n${COAT}`)
    .replace('#include <map_fragment>', `
vec3 dPic = texture2D(map, vMapUv).rgb;
float tBump = 0.0, tDeep = 0.0006, dRough = 0.85, dMetal = 0.0;
${fur ? `
// A hair to a cell of the picture, thinner towards its tip and each of its own length.
vec2 dAt = vMapUv * mix(1150.0, 620.0, dMane(vMapUv));
vec2 dCell = floor(dAt);
float dLen = 0.45 + 0.55 * tHash(vec3(dCell, 1.0));
vec2 dOff = fract(dAt) - 0.5 - 0.22 * (vec2(tHash(vec3(dCell, 2.0)), tHash(vec3(dCell, 3.0))) - 0.5);
float dThin = 1.0 - vShell / dLen;
if (dThin <= 0.0 || length(dOff) > 0.16 + 0.5 * dThin) discard;
diffuseColor.rgb = dCoat(dPic, vMapUv, vRest) * (0.8 + 0.4 * tHash(vec3(dCell, 4.0))) * mix(0.5, 1.25, vShell);
figFuzz = 0.6;` : `
if (vMapUv.y < 0.5) {
  float g = tNoise(vRest * vec3(330.0, 330.0, 70.0));
  diffuseColor.rgb = dCoat(dPic, vMapUv, vRest) * (0.72 + 0.4 * g);
  tBump = g * tFade(vRest, 0.004); figFuzz = 0.8;
} else if (vMapUv.x < 0.5) { // antlers: bone, brown below and paler to the tips
  float l = dot(dPic, vec3(0.3, 0.55, 0.15));
  diffuseColor.rgb = mix(vec3(0.17, 0.115, 0.075), vec3(0.42, 0.34, 0.25), smoothstep(1.35, 1.85, vRest.y)) * clamp(l / 0.3, 0.45, 1.4);
  tBump = tNoise(vRest * vec3(160.0, 60.0, 160.0)) * tFade(vRest, 0.006); tDeep = 0.0012; dRough = 0.6;
} else if (vMapUv.x < 0.75 && vMapUv.y < 0.75) { diffuseColor.rgb = vec3(0.83, 0.55, 0.2); dRough = 0.25; dMetal = 1.0; }
else { diffuseColor.rgb = dPic; dRough = vMapUv.x > 0.75 && vMapUv.y > 0.75 ? 0.45 : 0.12; }`}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = dRough;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = dMetal;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${fur ? 'normal *= faceDirection;' : BUMP}`)
    .replace('#include <lights_physical_pars_fragment>', figureLights)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
float dUnder = 0.55 + 0.45 * smoothstep(-0.7, 0.5, normalize((vec4(normal, 0.0) * viewMatrix).xyz).y); // darker below
reflectedLight.indirectDiffuse *= dUnder;
reflectedLight.indirectSpecular *= dUnder * dUnder;`);
}

export interface DeerLook {
  coat: THREE.Material;
  /** The fur layers of one animal, on the skeleton of its near figure and beside it. */
  fur: (of: THREE.SkinnedMesh) => THREE.SkinnedMesh;
}
export function deerLook(plain: THREE.MeshStandardMaterial): DeerLook {
  const make = (fur: boolean) => {
    const m = new THREE.MeshStandardMaterial({ map: plain.map, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => deerShader(shader, fur);
    m.customProgramCacheKey = () => (fur ? 'santaDeerFur' : 'santaDeer');
    return m;
  };
  const coat = make(false);
  const hair = make(true);
  let shells: THREE.BufferGeometry | null = null;
  return {
    coat,
    fur: (of) => {
      shells ??= shellsOf(of.geometry);
      const mesh = new THREE.SkinnedMesh(shells, hair);
      mesh.name = 'reindeer_fur';
      mesh.position.copy(of.position);
      mesh.quaternion.copy(of.quaternion);
      mesh.scale.copy(of.scale);
      mesh.bind(of.skeleton, of.bindMatrix);
      mesh.receiveShadow = true;
      mesh.frustumCulled = of.frustumCulled;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.2); // any pose
      mesh.userData.ignoreRay = true;
      mesh.userData.noAO = true;
      mesh.raycast = () => {};
      mesh.visible = false;
      of.parent!.add(mesh);
      return mesh;
    },
  };
}

/** The furry part of the animal (its body and head in the picture), `SHELLS` times over, the outermost last. */
function shellsOf(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = src.attributes.uv;
  const from = src.index!;
  const tris: number[] = [];
  for (let i = 0; i < from.count; i += 3) if (uv.getY(from.getX(i)) < 0.5) tris.push(from.getX(i), from.getX(i + 1), from.getX(i + 2));
  const used = [...new Set(tris)];
  const at = new Map(used.map((v, i) => [v, i]));
  const n = used.length;
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) {
    const a = src.attributes[name];
    const size = a.itemSize;
    const out = new Float32Array(n * size * SHELLS); // the bones' numbers too (drawAhead.ts asFloats)
    for (let s = 0; s < SHELLS; s++) used.forEach((v, i) => { for (let c = 0; c < size; c++) out[((s * n) + i) * size + c] = a.getComponent(v, c); });
    geo.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  const shell = new Float32Array(n * SHELLS);
  for (let s = 0; s < SHELLS; s++) shell.fill((s + 1) / (SHELLS + 1), s * n, (s + 1) * n);
  geo.setAttribute('aShell', new THREE.BufferAttribute(shell, 1));
  const index = new Uint32Array(tris.length * SHELLS);
  for (let s = 0; s < SHELLS; s++) tris.forEach((v, i) => (index[s * tris.length + i] = at.get(v)! + s * n));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  return geo;
}
