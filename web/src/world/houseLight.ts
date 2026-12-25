import * as THREE from 'three';
import { SLOTS } from './lampLight';

/**
 * A hand-made house's own light in the evening, and the daylight under its canopy, worked out beforehand
 * (tools/house_light.py) and laid on its walls, paving and boards: pools under the canopy's lamps, lamps that shine up
 * and down along the brick, what falls out of the lit windows onto the terrace, each with every bounce. One picture, two reads
 * a pixel, no lamp counted: more than the six lamps a surface can have at once (world/lampLight.ts), which these surfaces
 * leave out, as the street lamp before the house is in the picture too.
 *
 * Left half: the root of the lamps' irradiance over MOST. Right half: the share of an open sky's light that comes there (its
 * root where the finer file says `skyRoot`: a house with rooms, where little of it comes).
 */

/** The irradiance a full 255 stands for (tools/house_light.py LIGHT_MAX). */
const MOST = 6;

const PARS = /* glsl */ `
varying vec2 vHlAt; uniform sampler2D hlPage; uniform float hlNight;
const vec4 hlNoLamps[ ${SLOTS} ] = vec4[ ${SLOTS} ]( ${Array(SLOTS).fill('vec4( 0.0 )').join(', ')} );
`;

/**
 * Puts the picture on every mesh of `model` that has a place in it (its second texture places); `night`: 0 (day) to 1.
 * `prepare` makes the shaders for it beside the game, on stand-ins: given to the walls at once, the next picture waited for them.
 */
export async function houseLight(model: THREE.Object3D, url: string, night: { value: number }, prepare: (o: THREE.Object3D) => Promise<unknown>, skyRoot = false): Promise<void> {
  const page = await new THREE.TextureLoader().loadAsync(url);
  page.flipY = false;
  page.colorSpace = THREE.NoColorSpace;
  page.generateMipmaps = false;
  page.minFilter = page.magFilter = THREE.LinearFilter;
  const lit: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  model.traverse((o) => {
    const mesh = o as (typeof lit)[number];
    if (mesh.isMesh && mesh.material.isMeshStandardMaterial && mesh.geometry.getAttribute('uv1')) lit.push(mesh);
  });
  /** `to` (`m`, or a stand-in of it) with `m`'s own shader and the picture in it. */
  const dress = (to: THREE.MeshStandardMaterial, m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey(); // as it is now: it asks for the text of the material's own shader, and that is this one's once it is in place
    to.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      Object.assign(s.uniforms, { hlPage: { value: page }, hlNight: night });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 hlAt;\nvarying vec2 vHlAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHlAt = hlAt;');
      // Paving that the ground's shading holds too (world/groundShade.ts, `gs.g`): the sky's share is this picture's, not both, or it counted twice.
      const shade = s.fragmentShader.includes('vec4 gs = vec4(') ? '\ngs.g = 1.0;' : '';
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `${PARS}\nvoid main() {`)
        .replace('#include <lights_fragment_begin>', `#define lampSpots hlNoLamps\n#include <lights_fragment_begin>\n#undef lampSpots\nfloat hlOpen = texture2D( hlPage, vec2( 0.5 + 0.5 * vHlAt.x, vHlAt.y ) ).g;${skyRoot ? '\nhlOpen *= hlOpen;' : ''}\nirradiance *= hlOpen;${shade}`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\niblIrradiance *= hlOpen;\nradiance *= hlOpen;\nif ( hlNight > 0.0 ) {\n  vec3 hlLamps = texture2D( hlPage, vec2( 0.5 * vHlAt.x, vHlAt.y ) ).rgb;\n  irradiance += hlLamps * hlLamps * ( ${MOST.toFixed(1)} * hlNight );\n}`);
    };
    to.customProgramCacheKey = () => `${key}|houseLight${skyRoot ? 'Root' : ''}`;
    return to;
  };
  const twins = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
  const ahead = new THREE.Group();
  for (const { geometry, material: m } of lit) {
    if (!twins.has(m)) twins.set(m, dress(Object.assign(m.clone(), { defines: m.defines }), m)); // a copy leaves these out
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name === 'uv1' ? 'hlAt' : name, a);
    ahead.add(new THREE.Mesh(g, twins.get(m)));
  }
  await prepare(ahead).catch(() => undefined);
  for (const { geometry } of lit) {
    const at = geometry.getAttribute('uv1');
    if (!at) continue; // two of them, one shape
    geometry.setAttribute('hlAt', at);
    geometry.deleteAttribute('uv1');
  }
  for (const m of twins.keys()) dress(m, m).needsUpdate = true;
}
