import * as THREE from 'three';

/**
 * The dark inside of a hand-made house. Its walls and roof are drawn from their front only, so through any crack (beside a
 * door's glass, under a garage door, down a corner whose two walls miss each other by a finger, over a lower neighbour) you saw
 * the sky or the street behind the house: some 350 such spots in 94 of the 169 houses, most a bright thread, a few a square
 * metre. Now what you see there is the back of the far wall, as dark as a room without a lamp: the wall's own colour in a
 * sixth of the light outside (the haze's colour, so it goes dark with the evening).
 *
 * No triangles and no draw calls more: the graphics chip skipped these faces, now it draws the few that nothing stands before,
 * with a shader of three lines. Only for houses nobody can go into (main.ts: names in vh_).
 */
const WALLS = /^(nb_brick|mixed_brick|brick_grey|plaster|roof_tiles|cladding)$/;

const DARK = /* glsl */ `void main() {
if ( ! gl_FrontFacing ) {
  #ifdef USE_FOG
    vec3 wbAir = fogColor;
  #else
    vec3 wbAir = vec3( 0.3 );
  #endif
  #ifdef USE_MAP
    wbAir *= texture2D( map, vMapUv ).rgb;
  #endif
  gl_FragColor = vec4( diffuse * wbAir * 0.16, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return;
}`;

/** `m`: a wall or roof of a hand-made house, `texture` what it is covered with. Other surfaces stay as they are. */
export function darkBacks(m: THREE.Material, texture: string): void {
  if (!WALLS.test(texture) || m.side !== THREE.FrontSide || m.userData.darkBack) return;
  m.userData.darkBack = true; // read by world/modelRoofs.ts: no roof to stand on
  m.side = THREE.DoubleSide;
  m.shadowSide = THREE.BackSide; // what a surface drawn from its front throws (three's own rule): the shadows stay
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', DARK);
  };
  m.customProgramCacheKey = () => `${key()}|darkBack`;
}
