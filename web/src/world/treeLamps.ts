import * as THREE from 'three';

/**
 * Lamps sunk in the ground under a tree, in the trees' own shaders (world/uplights.ts fills them each frame): what stands
 * in a lamp's cone and within its reach takes its light, less the further up. Only the wood, the twigs and the leaves light
 * up: a pane of light before the crown, as it was until 25 Dec 2026, lit the night sky between a winter's twigs too, a pale
 * halo round every bare crown. Worked out per corner, one test where no lamp is near. Its own module, with nothing in it but
 * three.js, so the shaders that read it (world/wind.ts, world/leafCards.ts) import nothing else.
 */

/** Lamps in the shaders at once: those nearest the eye */
export const TREE_LAMPS = 2;
/** `treeLamp[i]`: the lamp's lens (x, y, z) and its strength (0: none). Changed in place; the same objects in every material. */
export const treeLamps = { treeLamp: { value: Array.from({ length: TREE_LAMPS }, () => new THREE.Vector4()) } };

/** Lets a tree's material take the lamps' light. `transformed` is where the corner is, swaying and all. Instanced shapes only. */
export function lampsOn(shader: THREE.WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, treeLamps);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nuniform vec4 treeLamp[ ${TREE_LAMPS} ];\nvarying float vFromBelow;`).replace(
    '#include <project_vertex>',
    `vFromBelow = 0.0;
    #ifdef USE_INSTANCING
    if ( treeLamp[ 0 ].w > 0.0 ) {
      vec3 tlAt = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
      for ( int i = 0; i < ${TREE_LAMPS}; i ++ ) {
        vec3 tlWay = tlAt - treeLamp[ i ].xyz;
        float tlFar = dot( tlWay, tlWay );
        // Its cone stands straight up, some thirty degrees round; past ten metres nothing is left of it.
        vFromBelow += treeLamp[ i ].w * smoothstep( 0.76, 0.95, tlWay.y * inversesqrt( max( tlFar, 1e-4 ) ) ) * ( 1.0 - smoothstep( 40.0, 100.0, tlFar ) ) / ( tlFar + 0.35 );
      }
    }
    #endif
    #include <project_vertex>`,
  );
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFromBelow;').replace(
    '#include <lights_fragment_begin>',
    `#include <lights_fragment_begin>
    #if defined( RE_IndirectDiffuse )
    // Warm white, most on what looks down.
    if ( vFromBelow > 0.0 ) irradiance += vec3( 1.0, 0.74, 0.46 ) * vFromBelow * ( 0.6 - 0.4 * ( vec4( normal, 0.0 ) * viewMatrix ).y );
    #endif`,
  );
}
