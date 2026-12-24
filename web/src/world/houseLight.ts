import * as THREE from 'three';
import { SLOTS } from './lampLight';

/**
 * A hand-made house's own light in the evening, and the daylight under its canopy, worked out beforehand
 * (tools/friends_house_light.py) and laid on its walls, paving and boards: pools under the canopy's lamps, lamps that shine up
 * and down along the brick, what falls out of the lit windows onto the terrace, each with every bounce. One picture, two reads
 * a pixel, no lamp counted: more than the six lamps a surface can have at once (world/lampLight.ts), which these surfaces
 * leave out, as the street lamp before the house is in the picture too.
 *
 * Left half: the root of the lamps' irradiance over MOST. Right half: the share of an open sky's light that comes there.
 */

/** The irradiance a full 255 stands for (tools/friends_house_light.py LIGHT_MAX). */
const MOST = 6;

const PARS = /* glsl */ `
varying vec2 vHlAt; uniform sampler2D hlPage; uniform float hlNight;
const vec4 hlNoLamps[ ${SLOTS} ] = vec4[ ${SLOTS} ]( ${Array(SLOTS).fill('vec4( 0.0 )').join(', ')} );
`;

/** Puts the picture on every mesh of `model` that has a place in it (its second texture places); `night`: 0 (day) to 1. */
export async function houseLight(model: THREE.Object3D, url: string, night: { value: number }, renderer?: THREE.WebGLRenderer): Promise<void> {
  const page = await new THREE.TextureLoader().loadAsync(url);
  page.flipY = false;
  page.colorSpace = THREE.NoColorSpace;
  page.generateMipmaps = false;
  page.minFilter = page.magFilter = THREE.LinearFilter;
  renderer?.initTexture(page);
  const done = new Set<THREE.Material>();
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const at = mesh.isMesh ? mesh.geometry.getAttribute('uv1') : undefined;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (!at || !m.isMeshStandardMaterial) return;
    mesh.geometry.setAttribute('hlAt', at);
    mesh.geometry.deleteAttribute('uv1');
    if (done.has(m)) return;
    done.add(m);
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      Object.assign(s.uniforms, { hlPage: { value: page }, hlNight: night });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 hlAt;\nvarying vec2 vHlAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHlAt = hlAt;');
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `${PARS}\nvoid main() {`)
        .replace('#include <lights_fragment_begin>', `#define lampSpots hlNoLamps\n#include <lights_fragment_begin>\n#undef lampSpots\nfloat hlOpen = texture2D( hlPage, vec2( 0.5 + 0.5 * vHlAt.x, vHlAt.y ) ).g;\nirradiance *= hlOpen;`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\niblIrradiance *= hlOpen;\nradiance *= hlOpen;\nif ( hlNight > 0.0 ) {\n  vec3 hlLamps = texture2D( hlPage, vec2( 0.5 * vHlAt.x, vHlAt.y ) ).rgb;\n  irradiance += hlLamps * hlLamps * ( ${MOST.toFixed(1)} * hlNight );\n}`);
    };
    m.customProgramCacheKey = () => `${key()}|houseLight`;
    m.needsUpdate = true;
  });
}
