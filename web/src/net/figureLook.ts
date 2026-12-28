/**
 * The close look of the players' figures, on Medium and up (net/swat.ts fetches it there; Low and phones keep the plain
 * material): skin that light goes into, cloth with its weave and its fuzz, nylon with its ribs, a deep glossy visor.
 *
 * How games do it, and what is taken from it: skin has two highlights, a broad one and a tight one of its oily layer, and
 * light that goes in comes out a little further on, red furthest, so the edge of a shadow on it is soft and warm (d'Eon
 * and Luebke, GPU Gems 3, ch. 14; here the cheap form, a wrap per colour in the light's own sum). Cloth has fine fibres
 * that light up at a grazing angle. Weave and pores are far finer than a baked picture can hold: a pattern repeated over
 * the surface, laid by the place in the rest pose so that it moves with the cloth, faded out before it gets as fine as a
 * pixel. Everything goes by the palette's column (swat.ts SLOTS), in the one material a figure has: still one draw.
 */
import * as THREE from 'three';
import { figureTone } from '../world/figureTone';
import { fineRelief } from './figureFine';
import { GEAR_VERT, swayOf } from './looseGear';

figureTone.figFine.value = fineRelief();

const LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment;
const SUM = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution )';
const SPEC = 'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;';
const FALL = 'vec3 irradiance = dotNL * directLight.color;';
const SKY = /#define RE_IndirectSpecular\s+RE_IndirectSpecular_Physical/;
const FILL = /#define RE_IndirectDiffuse\s+RE_IndirectDiffuse_Physical/;
const fits = LIGHTS.split(SUM).length === 2 && LIGHTS.split(SPEC).length === 2 && LIGHTS.split(FALL).length === 2 && SKY.test(LIGHTS) && FILL.test(LIGHTS);
if (!fits) console.warn('figureLook: three.js light chunk changed, skin and cloth keep the plain light');

const PARS = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
float figSkin = 0.0, figFuzz = 0.0;
float figHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float figNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( figHash( i ), figHash( i + vec2( 1, 0 ) ), f.x ), mix( figHash( i + vec2( 0, 1 ) ), figHash( i + 1.0 ), f.x ), f.y );
}
// How much of a pattern of \`size\` metres is left at this distance: none once it is about two pixels.
float figFade( vec2 p, float size ) { vec2 w = fwidth( p ) / size; return 1.0 - smoothstep( 0.2, 0.5, max( w.x, w.y ) ); }
// Ripstop: a plain weave with a thicker thread every 6 mm.
float figCloth( vec2 p ) {
  vec2 g = abs( fract( p / 0.006 ) - 0.5 );
  float rip = ( smoothstep( 0.41, 0.48, g.x ) + smoothstep( 0.41, 0.48, g.y ) ) * figFade( p, 0.003 );
  vec2 t = p / 0.0011 * 3.14159;
  return rip * 0.6 + sin( t.x ) * sin( t.y ) * 0.55 * figFade( p, 0.0011 );
}
// Heavy nylon: coarse ribs in both ways.
float figNylon( vec2 p ) { vec2 t = p / 0.0019 * 3.14159; return ( abs( sin( t.x ) ) * abs( cos( t.y ) ) * 2.0 - 0.8 ) * figFade( p, 0.0019 ); }
// Pores and fine lines.
float figPores( vec2 p ) { return ( figNoise( p / 0.0009 ) - 0.5 ) * 1.1 * figFade( p, 0.0009 ) + ( figNoise( p / 0.0031 ) - 0.5 ) * 0.9 * figFade( p, 0.0031 ); }
// Grained leather and rubber.
float figGrain( vec2 p ) { return ( figNoise( p / 0.0013 ) - 0.5 ) * figFade( p, 0.0013 ); }
float figHeight( vec2 p, float slot ) {
  float h = 0.0;
  if ( slot == 2.0 ) h = figPores( p );
  else if ( slot == 0.0 || slot == 5.0 || slot == 6.0 ) h = figCloth( p );
  else if ( slot == 7.0 || slot == 8.0 || slot == 10.0 ) h = figNylon( p );
  else h = figGrain( p );
  return h;
}
`;

const FLAP = /* glsl */ `
// Cloth flapping on the wind (figWind: how hard, and the time in s): folds a hand's width long running down the body
// and the limbs, in metres. The same in both shaders, so the light follows the folds.
uniform vec2 figWind;
float figFlap( vec3 p ) {
  float t = figWind.y;
  float run = p.y * 58.0 + t * 46.0;
  float a = sin( run + sin( p.x * 31.0 + t * 9.0 ) * 1.7 + p.z * 24.0 );
  float b = sin( run * 1.73 - p.x * 41.0 + t * 17.0 );
  float gust = 0.6 + 0.4 * sin( t * 5.3 + p.y * 3.0 + p.x * 4.0 );
  return figWind.x * gust * ( 0.0032 * a + 0.0014 * b );
}
`;

const DETAIL = /* glsl */ `
float figSlot = floor( vMapUv.x * 16.0 );
{
  float deep = figSlot == 2.0 ? 0.00006 : figSlot == 1.0 ? 0.00007 : 0.00011;
  if ( figSlot != 3.0 && figSlot != 4.0 && figSlot < 10.5 ) {
    vec3 b = pow( abs( normalize( vRestN ) ), vec3( 6.0 ) );
    b /= b.x + b.y + b.z;
    float h = figHeight( vRest.zy, figSlot ) * b.x + figHeight( vRest.xz, figSlot ) * b.y + figHeight( vRest.xy, figSlot ) * b.z;
    vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
    vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
    float det = dot( sx, r1 );
    vec3 grad = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) * deep;
    normal = normalize( abs( det ) * normal - grad );
    if ( figSlot != 2.0 ) diffuseColor.rgb *= 1.0 + 0.09 * h;
    if ( figWind.x > 0.0 && ( figSlot == 0.0 || figSlot == 1.0 || figSlot == 5.0 || figSlot == 6.0 ) ) {
      float f = figFlap( vRest );
      vec3 fold = sign( det ) * ( dFdx( f ) * r1 + dFdy( f ) * r2 );
      normal = normalize( abs( det ) * normal - fold * figFade( vRest.xy, 0.05 ) );
    }
  }
  if ( figSlot == 3.0 ) normal = nonPerturbedNormal; // the lens is smooth: the compressed picture's blocks showed in what it mirrors
  figSkin = figSlot == 2.0 ? 1.0 : 0.0;
  figFuzz = figSlot == 0.0 || figSlot == 5.0 || figSlot == 6.0 ? 1.0 : figSlot == 7.0 || figSlot == 10.0 || figSlot == 8.0 ? 0.5 : 0.0;
}
`;

/** Per light, already in shade where the sun's shadow falls: so no glow on a face in the shade. */
const SKIN_SUM = /* glsl */ `
  float figNL = dot( figPlain == vec3( 0.0 ) ? geometryNormal : normalize( geometryNormal + figPlain ), directLight.direction ); // light that went in comes out past the pores
  vec3 figIn = irradiance;
  if ( figSkin > 0.5 ) figIn = saturate( ( vec3( figNL ) + vec3( 0.13, 0.07, 0.045 ) ) / vec3( 1.13, 1.07, 1.045 ) ) * directLight.color;
  else if ( figEven != vec3( 0.0 ) ) figIn = mix( irradiance, saturate( dot( figEven, directLight.direction ) ) * figTurned( directLight.direction ) * directLight.color, 0.3 ); // a fold's lit side lights its other one: it is never black
  if ( figFuzz > 0.0 ) {
    float rim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 4.0 );
    reflectedLight.directDiffuse += irradiance * figFuzz * rim * 0.16 * RECIPROCAL_PI * ( material.diffuseContribution + 0.06 );
  }
  reflectedLight.directDiffuse += figIn * BRDF_Lambert( material.diffuseContribution )`;
const SKIN_SPEC = /* glsl */ `
  if ( figSkin > 0.5 ) { // the oily layer's tighter highlight, a little of it, beside the broad one; skin mirrors 2.8 %, not 4
    PhysicalMaterial oil = material;
    oil.roughness = max( 0.24, material.roughness * 0.68 );
    specularBRDF = ( specularBRDF * 0.85 + BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, oil ) * 0.15 ) * 0.72 * figOil;
  }
  ${SPEC}`;

/** The light of the sky's picture in the colour of the place, and cool light on hair at night (world/figureTone.ts). */
const TONE = /* glsl */ `
uniform vec4 figRoom;
uniform float figNight;
uniform vec2 figFill;
uniform float figWhite;
uniform float figShine;
float figHair = 0.0; // 1 on hair
float figOil = 1.0; // how much a place on the skin shines: not in a crease
vec3 figPlain = vec3( 0.0 ); // the surface's own way, without the picture's folds and grooves: none of them sees a light behind it
vec3 figEven = vec3( 0.0 ); // cloth as it would lie without the folds of world/clothFolds.ts
float figTurned( vec3 l ) { return figPlain == vec3( 0.0 ) ? 1.0 : smoothstep( -0.08, 0.12, dot( figPlain, l ) ); }
vec3 figCool( vec3 c ) {
  return figHair > 0.5 ? mix( c, vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), figNight * saturate( 2.0 - 2.0 * c.r / max( c.b, 1e-4 ) ) ) : c;
}
vec3 figHeld( vec3 i ) {
  // A street lamp close by (world/lampLight.ts adds its light to the sky's) gives cloth no more than the sun does by day:
  // beside one a brown jumper came out as light as bare skin.
  float e = dot( i, vec3( 0.2126, 0.7152, 0.0722 ) ) * RECIPROCAL_PI * figWhite;
  return figFuzz > 0.0 && e > 0.9 ? i * ( 0.9 + 0.5 * ( 1.0 - exp( ( 0.9 - e ) / 0.5 ) ) ) / e : i;
}
vec3 figCaught( vec3 n, vec3 v, vec3 c ) {
  // The sky's light alone, and mostly grey: what loose fibres catch has less of the dye's colour, and by night nobody sees
  // much colour. In its full colour, or with a lamp's light in it, dark brown came out as skin.
  vec3 sky = getAmbientLightIrradiance( ambientLightColor );
  #if NUM_HEMI_LIGHTS > 0
    #ifdef SKY_LIGHT
      sky += slHemi( hemisphereLights[ 0 ].skyColor, hemisphereLights[ 0 ].groundColor );
    #else
      sky += getHemisphereLightIrradiance( hemisphereLights[ 0 ], n );
    #endif
  #endif
  float edge = 1.0 - saturate( dot( n, v ) ), own = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( c, vec3( own ), 0.7 ) * pow2( 0.08 / ( 0.08 + own ) );
  return sky * RECIPROCAL_PI * max( figFuzz, 0.5 * figHair ) * ( c * figFill.x + ( c + 0.02 ) * figFill.y * edge * edge * edge );
}
vec3 figSky( vec3 c ) { return figCool( mix( c, dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) * figRoom.rgb, figRoom.a * ( figHair > 0.5 ? 1.0 : 0.6 ) ) ); }
`;
const TONED = '#define RE_IndirectSpecular( r, i, c, p, n, v, cn, m, l ) RE_IndirectSpecular_Physical( figSky( r ), figSky( i ), c, p, n, v, cn, m, l )';
const COOLED = '#define RE_IndirectDiffuse( i, p, n, v, cn, m, l ) { RE_IndirectDiffuse_Physical( figHeld( figCool( i ) ), p, n, v, cn, m, l ); l.indirectDiffuse += figCaught( n, v, m.diffuseContribution ); }';
/**
 * The light's sums with skin and cloth in them, for another shader that says what is which in `figSkin`, `figFuzz` and
 * `figHair` (world/crowd.ts). It needs the uniforms of `figureTone`.
 */
export const figureLights = fits ? TONE + LIGHTS.replace(FALL, FALL.replace('dotNL', 'dotNL * figTurned( directLight.direction )')).replace(SPEC, SKIN_SPEC).replace(SUM, SKIN_SUM).replace(SKY, TONED).replace(FILL, COOLED) : `float figHair = 0.0, figOil = 1.0;\nvec3 figPlain = vec3( 0.0 ), figEven = vec3( 0.0 );\n${LIGHTS}`;

/**
 * What a lamp close by gives them bends off under white and keeps its colour, as a camera's film does; the villagers have it
 * too (world/crowd.ts CROWD_SKY). Without it a helmet under the lamp over a bar was a lamp itself: helmet and visor stay
 * by their strongest colour (an orange is twice as strong in red as it looks) under where the picture's glow begins.
 */
const BEND = /* glsl */ `
{
  vec3 all = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  bool hard = figSlot == 3.0 || figSlot == 4.0;
  float lit = ( hard ? max( all.r, max( all.g, all.b ) ) : dot( all, vec3( 0.2126, 0.7152, 0.0722 ) ) ) * figWhite;
  float from = hard ? 0.6 * figShine : figSlot == 2.0 ? 0.46 : 0.55, over = hard ? 0.4 * figShine : figSlot == 2.0 ? 0.32 : 0.65;
  float k = lit > from ? ( from + over * ( 1.0 - exp( ( from - lit ) / over ) ) ) / lit : 1.0;
  reflectedLight.directDiffuse *= k;
  reflectedLight.indirectDiffuse *= k;
  reflectedLight.directSpecular *= k;
  reflectedLight.indirectSpecular *= k;
}
`;

/** Puts the look into a figure's shader (net/swat.ts tinted, before the tint), and what hangs loose on it (net/looseGear.ts). */
export function figureLook(shader: THREE.WebGLProgramParametersWithUniforms, m: THREE.Material): void {
  Object.assign(shader.uniforms, figureTone, swayOf(m));
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec3 vRestN;' + FLAP + GEAR_VERT)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvRestN = normal;\n#ifdef USE_MAP\nfloat figPart = floor( vMapUv.x * 16.0 );\nif ( figWind.x > 0.0 && ( figPart == 0.0 || figPart == 1.0 || figPart == 5.0 || figPart == 6.0 ) ) transformed += objectNormal * ( figFlap( position ) + 0.002 * figWind.x );\n#endif\ntransformed = swayed( transformed );');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}\n${FLAP}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${DETAIL}`)
    // Skin's roughness between bounds; the visor a coated lens: more mirror than plain plastic.
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif ( figSlot == 2.0 ) material.roughness = clamp( material.roughness, 0.5, 0.66 );\nif ( figSlot == 3.0 ) { material.specularColor = vec3( 0.09, 0.095, 0.11 ); material.specularColorBlended = material.specularColor; }');
  if (fits) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', figureLights).replace('#include <aomap_fragment>', '#include <aomap_fragment>' + BEND);
}
