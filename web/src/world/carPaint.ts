import * as THREE from 'three';
import { glass } from './glassLook';

/**
 * Car paint and car glass that mirror the street round them, as the big driving games' do: the houses, the trees, the
 * road and the sky where they stand, sliding over the body as the car or you move. They read the picture of the
 * surroundings the windows already use (world/glassLook.ts GlassProbe: six views round the eye, drawn a few a second),
 * so it costs one or two lookups a pixel and no drawing of its own. Further than its box (about 18 m from the eye), and
 * on Low, the paint keeps the worked-out horizon of world/car.ts.
 *
 * Paint is two layers (three's clear coat): the coat mirrors sharply, 4% seen straight on and nearly all of it seen
 * flat, its surface a little uneven as sprayed lacquer is (orange peel); the colour under it mirrors a blurred street.
 * In metallic paint the flakes glint where the sun's highlight falls, one here and one there as you move.
 */

const PARS = /* glsl */ `
uniform samplerCube glassProbe;
uniform vec3 glassProbeAt;
uniform float glassProbeOn;
#ifdef CAR_COAT
varying vec3 vPaintP;
uniform float paintFlakes;
float paintHash( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}
float paintNoise( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( paintHash( i ), paintHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( paintHash( i + vec3( 0, 1, 0 ) ), paintHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( paintHash( i + vec3( 0, 0, 1 ) ), paintHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( paintHash( i + vec3( 0, 1, 1 ) ), paintHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
#endif
// The street round the picture's spot as a box (as glassLook.ts): where a ray from p leaves it, as seen from there.
vec3 carBox( vec3 p, vec3 r ) {
  r = vec3( abs( r.x ) < 1e-4 ? 1e-4 : r.x, abs( r.y ) < 1e-4 ? 1e-4 : r.y, abs( r.z ) < 1e-4 ? 1e-4 : r.z );
  vec3 lo = glassProbeAt + vec3( -18.0, -3.0, -18.0 );
  vec3 hi = glassProbeAt + vec3( 18.0, 40.0, 18.0 );
  vec3 out3 = max( ( lo - p ) / r, ( hi - p ) / r );
  return p + r * max( min( min( out3.x, out3.y ), out3.z ), 0.0 ) - glassProbeAt;
}
vec3 carSees( vec3 p, vec3 viewN, vec3 viewDir, float lod ) {
  vec3 r = normalize( ( vec4( reflect( - viewDir, viewN ), 0.0 ) * viewMatrix ).xyz );
  return min( textureLod( glassProbe, carBox( p, r ), lod ).rgb, vec3( 20000.0 ) );
}
`;

/** Before the mirrored light is put together: the street's picture in place of the sky's, near the eye. */
const MIRROR = /* glsl */ `
#if defined( RE_IndirectSpecular )
if ( glassProbeOn > 0.5 ) {
  vec3 cmP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 cmE = abs( cmP - glassProbeAt ) / vec3( 18.0, 40.0, 18.0 );
  float cmIn = 1.0 - smoothstep( 0.7, 1.0, max( max( cmE.x, cmE.z ), cmE.y ) );
  if ( cmIn > 0.0 ) {
    #ifdef CAR_COAT
      // Orange peel: the lacquer's waves, a few millimetres long, seen from close by only.
      float cmPeel = 1.0 - smoothstep( 1.5, 5.0, vViewPosition.z );
      vec3 cmN = geometryClearcoatNormal;
      if ( cmPeel > 0.0 ) cmN = normalize( cmN + ( vec3( paintNoise( vPaintP * 160.0 ), paintNoise( vPaintP * 160.0 + 17.0 ), paintNoise( vPaintP * 160.0 + 41.0 ) ) - 0.5 ) * 0.012 * cmPeel );
      clearcoatRadiance = mix( clearcoatRadiance, carSees( cmP, cmN, geometryViewDir, 12.0 * material.clearcoatRoughness ), cmIn );
      radiance = mix( radiance, carSees( cmP, geometryNormal, geometryViewDir, 4.0 ), cmIn );
    #else
      radiance = mix( radiance, carSees( cmP, geometryNormal, geometryViewDir, 0.0 ), cmIn );
    #endif
  }
}
#endif
`;

/** After the lights: the flakes in the sun's highlight (each about a millimetre, gone where they are smaller than a pixel). */
const FLAKES = /* glsl */ `
#ifdef CAR_COAT
if ( paintFlakes > 0.0 ) {
  float cfSeen = paintFlakes * ( 1.0 - smoothstep( 0.0006, 0.0016, length( fwidth( vPaintP ) ) ) );
  if ( cfSeen > 0.0 ) {
    float cfH = paintHash( floor( vPaintP * 900.0 ) + floor( geometryViewDir * 24.0 ) * 7.0 );
    reflectedLight.directSpecular *= mix( 1.0, 0.65 + 5.0 * cfH * cfH * cfH * cfH * cfH * cfH, cfSeen );
  }
}
#endif
`;
const CLAMP = 'gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 60000.0 ) );';

/** Let a car's paint, glass or lamp cover mirror the street round it (after its own look's shader is set). `flakes`: 0 to 1, metallic paint's. */
export function mirrorStreet(m: THREE.MeshStandardMaterial, flakes = 0): void {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  const uFlakes = { value: flakes };
  const coat = m instanceof THREE.MeshPhysicalMaterial ? '#define CAR_COAT\n' : ''; // (three tells only the fragment shader of the coat)
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, { glassProbe: glass.probe, glassProbeAt: glass.probeAt, glassProbeOn: glass.probeOn, paintFlakes: uFlakes });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${coat}#ifdef CAR_COAT\nvarying vec3 vPaintP;\n#endif`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef CAR_COAT\nvPaintP = position;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${coat}${PARS}`)
      .replace('#include <lights_fragment_end>', `${MIRROR}\n#include <lights_fragment_end>\n${FLAKES}`)
      .replace('#include <dithering_fragment>', `${CLAMP}\n#include <dithering_fragment>`);
  };
  m.customProgramCacheKey = () => `${key}-street`;
}
