import * as THREE from 'three';
import { groundNoise } from './groundNoise';

/**
 * The Sparrenhof's forecourt (tools/sparrenhof.py: caf_gravel, caf_setts) as on Yoshi's photos of 5 November 2026:
 * a broad, light forecourt of gravel worn into packed dirt, with the tracks of the cars that drive in from the road,
 * darker damp patches, and a band of old setts by the road with dirt in their joints and gravel spilled over them.
 * One tint over the gravel texture made it a clean, even white.
 *
 * In the shader only (three reads of the ground's noise tile, world/groundNoise.ts, and a few sums), so it costs no
 * memory and no geometry; the same on every quality. The tracks are laid in the café's own frame: from the road's
 * edge (d about -20) to the front of the café (d about -1.5), across it at u.
 */

/** The café's front corner and its axis along the front (tools/sparrenhof.py CORNER and U, in the game's x, z). */
const CORNER = new THREE.Vector2(655.86, 948.38);
const U = new THREE.Vector2(-0.0773, 0.997).normalize();

export function forecourt(root: THREE.Object3D): void {
  const noise = { value: groundNoise() };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh.name !== 'caf_gravel' && mesh.name !== 'caf_setts')) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material.userData.forecourt) return;
    material.userData.forecourt = true;
    const setts = mesh.name === 'caf_setts';
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.fcNoise = noise;
      shader.uniforms.fcCorner = { value: CORNER };
      shader.uniforms.fcU = { value: U };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFcXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFcXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D fcNoise;\nuniform vec2 fcCorner;\nuniform vec2 fcU;\nvarying vec2 vFcXZ;\nfloat fcHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            float fA = texture2D(fcNoise, vFcXZ / 7.0).r;
            float fB = texture2D(fcNoise, vFcXZ / 2.3 + 0.41).r;
            float fC = texture2D(fcNoise, vFcXZ / 19.0 + 0.77).r;
            vec2 fRel = vFcXZ - fcCorner;
            float fu = dot(fRel, fcU);
            float fd = dot(fRel, vec2(fcU.y, -fcU.x));
            vec3 f = diffuseColor.rgb;
            vec3 fDirt = vec3(0.2, 0.155, 0.105) * (0.85 + 0.3 * fB); // packed dirt, in linear light
            ${setts ? `
            // Old setts: a tone per stone, dark dirt in the joints, gravel and dirt spilled over them in patches.
            #ifdef USE_MAP
            vec2 fCell = floor(vMapUv * vec2(10.0, 20.0));
            float fOwn = fcHash(fCell);
            f *= mix(vec3(1.14, 1.06, 0.96), vec3(0.74, 0.73, 0.75), fOwn);
            #endif
            float fLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            float fJoint = 1.0 - smoothstep(0.12, 0.26, fLum);
            f = mix(f, mix(vec3(0.16, 0.13, 0.1), vec3(0.11, 0.14, 0.07), smoothstep(0.55, 0.8, fC)), fJoint * 0.7);
            float fSpill = smoothstep(0.58, 0.82, fA * 0.6 + fB * 0.4);
            f = mix(f, fDirt * 1.15, fSpill * 0.75);
            ` : `
            // Packed dirt where the gravel is worn: browner and flatter (the stones' detail fades).
            float fWorn = smoothstep(0.35, 0.65, fA * 0.55 + fC * 0.45);
            // The cars' tracks from the road to the café's front: two pairs of ruts, fading out at both ends.
            float fIn = smoothstep(-21.0, -16.0, fd) * (1.0 - smoothstep(-4.0, -1.5, fd));
            float fT1 = fu - (6.5 + 0.18 * (fd + 20.0));
            float fT2 = fu - (11.5 - 0.1 * (fd + 20.0));
            float fRut = max(
              max(1.0 - smoothstep(0.12, 0.45, abs(fT1 - 0.8)), 1.0 - smoothstep(0.12, 0.45, abs(fT1 + 0.8))),
              max(1.0 - smoothstep(0.12, 0.45, abs(fT2 - 0.8)), 1.0 - smoothstep(0.12, 0.45, abs(fT2 + 0.8))) * 0.8);
            fRut *= fIn * mix(0.55, 1.0, fB);
            fWorn = max(fWorn, fRut);
            f = mix(f * vec3(0.86, 0.84, 0.8), fDirt, fWorn * 0.75);
            `}
            // Darker damp patches.
            float fDamp = smoothstep(0.52, 0.8, fC * 0.7 + fA * 0.3);
            f *= mix(vec3(1.0), vec3(0.6, 0.58, 0.56), fDamp);
            // Lighter and darker stretches all over.
            f *= mix(0.9, 1.06, fC);
            diffuseColor.rgb = f;
          }`,
        );
    };
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}|forecourt${setts ? 's' : 'g'}`;
    material.needsUpdate = true;
  });
}
