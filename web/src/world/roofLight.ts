import * as THREE from 'three';
import type { SkyLook } from './environment';

/**
 * The roofs without the sky photo's sun counted twice. The sky's light (the scene's environment, world/environment.ts)
 * is made from the whole photo, its sun included (capped under the half-float limit, not taken out), and the sun is
 * also the directional light. On a roof facing the sky about two thirds of the photo's light is that sun (measured on
 * the sunny photo: 0.99 of 1.49), so a sunlit roof got the sun about one and a half times over, and a roof in a
 * neighbour's shadow still got half a sun from the sky. On a dark roof almost all of the pixel is that diffuse light,
 * in the sun's warm colour: anthracite tiles came out light beige-grey where photos of the village show them nearly
 * black with a cool sheen of the sky on them.
 *
 * As big games light with an analytic sun and a sky probe that holds only the sky, each roof material takes the
 * photo's sun back out of its sky light: the share of that light which the photo's sun gives a surface turned this
 * way (its strength per unit of cosine, from SkyLook.sun, over the light the probe gives this normal), and the same
 * from round the mirror direction out of its reflection on matt coverings (the sky's cool sheen stays, the photo's warm
 * sun smeared over it goes; the directional sun's own glint stays). A baked roof (world/bakedLight.ts) holds the same
 * sun in its bake where the bake saw the sun: there the share comes off as far as the bake's sun reached.
 *
 * Every roof: the tiled and slated ones (world/houseMeshes.ts tintedMaterial, main.ts gameTextures by the models'
 * material names, world/townCentre.ts, the church's slates) and the flat ones (the village's lids, nb_roof, the main
 * house's). Only the roofs: the ground has its own handling (world/groundShade.ts groundSkySun) and walls and the rest keep
 * their tuned look. Snow lying on a roof is bright: it keeps the light it was tuned in (the share fades out above a
 * diffuse colour of 0.35). Under clouds and at night there is no sun in the photo: nothing changes (world/weather.ts
 * sets the share's strength to 0 for the night sky and for photos without a sun spot).
 *
 * Cost: a few operations per roof pixel, no texture read (the probe's light is already looked up). One program key
 * more per roof material; no allocation.
 */

/** xyz: the photo's sun in the world (after the sky's turn); w: its light per unit of cosine over the photo's sky light. */
export const roofSkySun = { value: new THREE.Vector4(0, 1, 0, 0) };

/** At least this much of the sky's light stays on a roof whatever the share works out at (the probe's lobe is no exact cosine). */
const KEEP = 0.3;

/**
 * The roofs' share of the lit sky photo's sun: its way and strength, or none (`withSun` false: the night's moon stays).
 * `fade` (0 to 1): how much of it is taken out, so a change of sky (whose light map swaps halfway) doesn't jump.
 */
export function setRoofSkySun(sky: SkyLook, withSun: boolean, fade = 1): void {
  const up = Math.max(sky.bright.y, 0.1);
  // SkyLook.sun is the sun's part of the cosine-weighted mean over the upper half (luminance), i.e. irradiance / pi from
  // straight up, where the cosine is bright.y; the probe's irradiance (getIBLIrradiance) is pi times its mean.
  roofSkySun.value.set(sky.bright.x, sky.bright.y, sky.bright.z, withSun ? ((Math.PI * sky.sun) / up) * fade : 0);
}

const CODE = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV ) && defined( RE_IndirectDiffuse )
if ( roofSkySun.w > 0.0 ) {
  vec3 rsDir = normalize( ( viewMatrix * vec4( roofSkySun.xyz, 0.0 ) ).xyz );
  float rsSun = roofSkySun.w * envMapIntensity * max( dot( geometryNormal, rsDir ), 0.0 );
  // Dark coverings lose it; snow lying on them (a pale diffuse colour) keeps its tuned light.
  float rsDark = 1.0 - smoothstep( 0.35, 0.5, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
  #if defined( USE_LIGHTMAP ) && defined( BAKE_LIT )
    // Baked (world/bakedLight.ts): the bake's sky light holds the photo's sun as far as the bake's sun reached.
    float rsShare = min( rsSun / skyLum, 1.0 - ${KEEP.toFixed(2)} ) * bakeSun * rsDark;
    irradiance -= bakeIrradiance * rsShare;
  #else
    float rsShare = min( rsSun / max( dot( iblIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 ), 1.0 - ${KEEP.toFixed(2)} ) * rsDark;
    iblIrradiance *= 1.0 - rsShare;
  #endif
  #ifdef RE_IndirectSpecular
    // Its reflection: a rough roof's reflection of the sky is about the light from round the mirror direction, the
    // photo's sun in it as in the light onto a surface turned that way (no pi: radiance, not irradiance). Glazed tiles
    // and slate reflect a narrower patch, where that guess is wrong: they keep their reflection.
    vec3 rsMirror = reflect( - geometryViewDir, geometryNormal );
    float rsGlint = roofSkySun.w * RECIPROCAL_PI * envMapIntensity * max( dot( rsMirror, rsDir ), 0.0 ) * smoothstep( 0.3, 0.7, material.roughness );
    #if defined( USE_LIGHTMAP ) && defined( BAKE_LIT )
      rsGlint *= bakeOpen; // the bake dims the reflection where little sky is seen (radiance is already times bakeOpen)
    #endif
    radiance *= 1.0 - min( rsGlint / max( dot( radiance, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 ), 1.0 - ${KEEP.toFixed(2)} ) * rsDark;
  #endif
}
#endif
`;

/**
 * Whether a material of our models (main.ts gameTextures, before the model is placed) covers a roof, by its name: vh_roof,
 * mh_roof, caf_roof, school_roof and the like, the dormer house's tiles, the home street's, the barns' pantiles. vh_slate
 * is slate hung on walls in some houses and a roof in another: a roof where all of it lies above 3 m.
 */
export function isModelRoof(name: string, mesh: THREE.Object3D): boolean {
  if (name === 'vh_slate') {
    mesh.updateWorldMatrix(true, false);
    return new THREE.Box3().setFromObject(mesh).min.y > 3;
  }
  return (/roof/.test(name) && !/glass/.test(name)) || name === 'tiles' || name === 'hs_tiles' || /_pan(tile)?$/.test(name);
}

const patched = new WeakSet<THREE.Material>();

/** Patch a roof material (once): the sky photo's sun out of its sky light. Works with the baked copy too. */
export function roofLight<T extends THREE.Material>(m: T): T {
  if (patched.has(m)) return m;
  patched.add(m);
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    if (!shader.fragmentShader.includes('#include <lights_fragment_end>')) return;
    shader.uniforms.roofSkySun = roofSkySun;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 roofSkySun;')
      .replace('#include <lights_fragment_end>', `${CODE}\n#include <lights_fragment_end>`);
  };
  m.customProgramCacheKey = () => `${key()}|roofSky`;
  m.needsUpdate = true;
  return m;
}
