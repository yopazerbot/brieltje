import * as THREE from 'three';
import { EDGE, HALF } from './farmRuts';
import { groundNoise } from './groundNoise';
import { alsoTracks, grassWinter, type GroundShade } from './groundShade';
import { blockMaterial } from './houseMeshes';

export { bySquare, patchGeometry, rutGeometry, takeRuts } from './farmRuts';

/** Metres from which a square of them is no longer drawn: two strips half a metre wide in the haze. */
export const SEEN = 320;

/**
 * The farm tracks through the fields and woods, not on a phone. The data has each as two strips 55 cm wide, drawn as red
 * gravel cut along a ruler. Here a strip is a rut in the loam: trodden earth, darker where the wheels go
 * and printed with their tread, the grass creeping in from both sides and closing over it here and there, and in the
 * wet months the low stretches hold a puddle. The lawn lies on under them, so its edge can be as ragged as it likes.
 */

const NOISE = 'texture2D(rutNoise, ';

let worn: THREE.MeshStandardMaterial | undefined;
/** The trodden loam, one material for all of them. */
function rutMaterial(shade: GroundShade, renderer: THREE.WebGLRenderer): THREE.MeshStandardMaterial {
  return (worn ??= loam(shade, renderer, grassWinter));
}

/** Trodden loam as the ruts have it; `wet`: how full its low places stand (0 to 1 through the year; the track in the woods has its own, world/trail.ts). */
export function loam(shade: GroundShade, renderer: THREE.WebGLRenderer, wet: { value: number }): THREE.MeshStandardMaterial {
  const soil = blockMaterial('field_soil', renderer).material as THREE.MeshStandardMaterial;
  const material = new THREE.MeshStandardMaterial({
    map: soil.map, normalMap: soil.normalMap, normalScale: soil.normalScale.clone().multiplyScalar(0.8), color: '#d2c2a6', roughness: 0.96,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  shade.apply(material, 0.5, false, false, true);
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, r) => {
    before.call(material, shader, r);
    Object.assign(shader.uniforms, { rutNoise: { value: groundNoise() }, rutWet: wet });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 rut;\nvarying vec4 vRut;\nvarying vec2 vRutAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRut = rut;\nvRutAt = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vRut;\nvarying vec2 vRutAt;\nuniform sampler2D rutNoise;\nuniform float rutWet;\nfloat rutPool = 0.0;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float broad = ${NOISE}vRutAt * 0.031).r;
          float tuft = ${NOISE}vRutAt * 0.23 + 0.4).r * 0.6 + ${NOISE}vRutAt * 0.71).r * 0.4;
          float blade = ${NOISE}vRutAt * vec2(2.9, 2.3)).r;
          // How deep into the rut this is, past the grass that hangs over its edge: 0 at the grass, 1 where the wheels go.
          float deep = vRut.x - ${EDGE.toFixed(2)} * 0.4 - (tuft - 0.35) * 0.24 - (blade - 0.5) * 0.07;
          float bare = smoothstep(0.0, 0.07, deep) * vRut.z;
          // The fourth number is 1 on a farm track (its corners only have three). The track in the woods (world/trail.ts) goes to
          // 2 where it is packed hard and pale, and to 0 where the soil lies loose, dark and damp.
          float hard = clamp(vRut.w - 1.0, 0.0, 1.0);
          float loose = clamp(1.0 - vRut.w, 0.0, 1.0);
          // Here and there little used: the grass has closed over most of it.
          bare *= 1.0 - 0.8 * (1.0 - hard) * smoothstep(0.66, 0.86, broad) * smoothstep(0.3, 0.6, tuft + blade * 0.3);
          float wheel = smoothstep(0.08, 0.26, deep);
          vec3 earth = diffuseColor.rgb * mix(1.1, 0.74, wheel) * (0.78 + 0.44 * tuft);
          earth = mix(earth, vec3(dot(earth, vec3(0.3, 0.55, 0.15))) * vec3(1.12, 1.0, 0.82), 0.45); // loam: grey-brown, not red
          // The tread: bars leaning away from the middle, pressed in where the earth was soft.
          float across = ${(EDGE + HALF).toFixed(3)} - vRut.x;
          float bars = sin((vRut.y + across * 1.2) * 42.0);
          float seen = 1.0 - smoothstep(0.25, 0.9, fwidth(vRut.y) * 42.0 / 3.1416);
          earth *= 1.0 - 0.2 * seen * wheel * smoothstep(0.1, 0.7, bars) * smoothstep(0.35, 0.6, ${NOISE}vRutAt * 0.047 + 0.7).r);
          earth *= 1.0 + hard * (0.95 + 0.6 * blade) - 0.5 * loose;
          // Puddles, in the low stretches of a rut in the wet months, with a dark damp rim.
          float low = ${NOISE}vRutAt * 0.037 + 0.2).r * 0.6 + ${NOISE}vRutAt * 0.103).r * 0.4 + (tuft - 0.5) * 0.12;
          float level = mix(0.95, 0.66, rutWet);
          float damp = smoothstep(level - 0.16, level, low) * smoothstep(0.03, 0.16, deep);
          rutPool = smoothstep(level, level + 0.035, low) * smoothstep(0.12, 0.17, deep);
          diffuseColor.rgb = mix(earth * (1.0 - 0.38 * damp), vec3(0.045, 0.038, 0.028), rutPool);
          diffuseColor.a *= bare;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.07, rutPool);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, rutPool));');
  };
  material.customProgramCacheKey = () => 'groundShade|rut';
  alsoTracks.add(material); // the lawn beside it worn and rough, and no blades of grass in it (world/groundShade.ts)
  return material;
}

/** A square of ruts (`rutGeometry`), lying in the ground's shading. */
export function rutMesh(geometry: THREE.BufferGeometry, shade: GroundShade, renderer: THREE.WebGLRenderer): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, rutMaterial(shade, renderer));
  mesh.name = 'gravel ruts'; // flat ground, for the low sun's shadow image (world/duskShade.ts FLAT)
  mesh.receiveShadow = true;
  mesh.raycast = () => {}; // a shot meets the ground under it
  mesh.renderOrder = -1; // under the grass's blades and whatever else is see-through
  return mesh;
}
