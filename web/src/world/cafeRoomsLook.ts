import * as THREE from 'three';
import { groundNoise } from './groundNoise';
import { LAMP_TONE } from './lampTone';
import { powerLeft, roomLight } from './power';
import { mustReplace, textGone } from './shaderText';
import { softCut } from './softCut';
import { sunIn } from './sunIn';
import { OWN_GLASS, OWN_GLASS_OUT, OWN_THINGS, TILE_PARS, TILE_SHELL } from './cafeTiles';
import type { Bunch, PackHead } from './cafeRoomsPack';

/**
 * What the café Sparrenhof's rooms look like (world/cafeRooms.ts; the rooms: tools/sparrenhof_rooms.py):
 *
 * - Their light, worked out beforehand (tools/sparrenhof_inside.py): the lamps', the daylight, the flames' and what the sun
 *   on the floor throws back, each apart, so the day can go and a fire can flicker. On pictures for the floors, walls and
 *   ceilings, a number a corner for the rest. The sun that falls in is the game's own, with real shadows.
 * - What each thing is made of, drawn from metres along and across its grain: varnished wood, brushed brass, tiles,
 *   painted brick, rough plaster, linen, leather, a fir's needles.
 * - What shines mirrors its own room: seen all round from its middle (a picture made with the light), as if on its walls.
 *
 * On Low and phones the same rooms with fewer triangles, the same light, and none of what shines.
 */

/** `outdoors` and `leaves`: things and what is cut out of strips, in the game's own lights. */
type Use = 'things' | 'cut' | 'glass' | 'shell' | 'outdoors' | 'leaves';

/**
 * How strong the game takes the light worked out beforehand (as irradiance): the lamps', the flames', what the sun throws back;
 * and the daylight's colour.
 */
const LAMPS = 2.2;
const FLAMES = 2.4;
const BOUNCE = 17;
const SKY = new THREE.Color(0.86, 0.93, 1).multiplyScalar(11);
/** How strong a place takes the light, as a part of the café's (LookExtra.gains) */
const PLAIN = { lamps: 1, flames: 1, bounce: 1, sky: 1 };

/** The panorama's sky was 5 times as strong beside the lamps' as the light's own (tools/sparrenhof_pack.py SKY_SEEN) */
const SKY_SEEN = 5;
/** A home's lamps (PackHead byDay) as eyes that are used to their colour take them: white walls are cream in their light, not brown. */
const USED_TO = new THREE.Color(0.93, 1.005, 1.17);
/** And the sky there, which rooms on the shaded side have nothing else beside: white, with a touch of blue. */
const SKY_USED = new THREE.Color(0.93, 0.965, 1).multiplyScalar(11);

// `centroid`: along an edge a dot of the picture may be half on a face whose edge it only grazes. Its light was read off that face carried on
// past its end, many times over on a rounded edge two millimetres wide: lone white dots along shelves and worktops. The way the face looks too.
const VERT_PARS = /* glsl */ `
#ifdef SP_SHELL
attribute vec2 metres; attribute vec2 spot; attribute vec4 tops;
centroid varying vec2 vSpot, vJoint; flat varying vec4 vTops;
#else
attribute vec2 grain; attribute vec4 lit;
centroid varying vec4 vLit; centroid varying vec2 vMore;
uniform float spGrain;
#endif
attribute vec4 more;
uniform sampler2D spPalette; uniform vec3 spAt; uniform vec4 spAxes; uniform float spTime;
varying vec3 vRoom; varying vec2 vGrain; flat varying vec3 vTone; flat varying vec4 vMade;
`;
const VERT = /* glsl */ `
{
  // The whole numbers come as shares of their most (bunchGeometry).
  vec4 whole = more * 255.0;
  int n = int( whole.z + 0.5 );
  vec4 a = texelFetch( spPalette, ivec2( n, 0 ), 0 ), b = texelFetch( spPalette, ivec2( n, 1 ), 0 );
  vTone = mix( a.rgb / 12.92, pow( ( a.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, a.rgb ) );
  vMade = vec4( floor( a.a * 255.0 + 0.5 ), b.r, b.g, whole.w );
  #ifdef SP_SHELL
  vGrain = metres; vSpot = spot; vTops = tops; vJoint = more.xy;
  #else
  vGrain = grain * 65535.0 * spGrain; vLit = lit; vMore = more.xy;
  if ( int( vMade.x ) == K_FLAME ) {
    // A candle's flame leans and wavers, its foot stays on the wick.
    float h = vGrain.x, t = spTime * 5.3 + dot( position.xz, vec2( 7.1, 5.3 ) );
    transformed.xz += h * h * 2.6 * vec2( sin( t ) + 0.5 * sin( t * 2.7 ), cos( t * 1.13 ) + 0.5 * sin( t * 3.1 + 1.0 ) );
    transformed.y += h * 0.12 * sin( t * 1.7 );
  }
  #endif
  vec3 w = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz - spAt;
  vRoom = vec3( dot( w.xz, spAxes.xy ), w.y, dot( w.xz, spAxes.zw ) );
}
`;

const PARS = /* glsl */ `
#ifdef SP_SHELL
centroid varying vec2 vSpot, vJoint; flat varying vec4 vTops;
uniform sampler2D spLamps; uniform sampler2D spDayMap; uniform sampler2D spWay;
#else
centroid varying vec4 vLit; centroid varying vec2 vMore;
uniform vec4 spScale;
#endif
varying vec3 vRoom; varying vec2 vGrain; flat varying vec3 vTone; flat varying vec4 vMade;
uniform sampler2D spNoise;
uniform vec3 spGain; // the lamps', the flames', what the sun throws back
uniform float spPower; // the village's power (power.ts): a lamp without it is dark glass
#ifdef SP_BY_DAY
uniform float spOn[ SP_ROOMS ]; // how far each room's lamps are on now
uniform vec3 spHue;             // and what the eye makes of their colour
${LAMP_TONE}
#define SP_LAMPS( r ) ( spGain.x * spOn[ r ] )
#define SP_LAMPS_SEEN( r ) ( spLampsSeen * spOn[ r ] )
#else
#define SP_LAMPS( r ) spGain.x
#define SP_LAMPS_SEEN( r ) spLampsSeen
#endif
uniform vec3 spDay;
uniform float spTime;
float spHash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
float spN( vec2 p ) { return texture2D( spNoise, p ).r; }
// How steeply the noise rises, along and across.
vec2 spRise( vec2 p ) { float a = spN( p ); return vec2( spN( p + vec2( 0.008, 0.0 ) ), spN( p + vec2( 0.0, 0.008 ) ) ) - a; }
`;

/** The mirrored room (Medium and up). */
const MIRROR = /* glsl */ `
#if defined( SP_SMOOTH ) || ( defined( SP_BY_DAY ) && ! defined( SP_GLASS ) )
#define SP_CURVE
#endif
uniform sampler2D spSeen; uniform vec4 spAxes;
uniform vec3 spEye[ SP_ROOMS ]; uniform vec3 spLo[ SP_ROOMS ]; uniform vec3 spHi[ SP_ROOMS ]; uniform vec2 spMean[ SP_ROOMS ];
uniform vec3 spLampsSeen; uniform vec3 spDaySeen; uniform float spSun;
uniform vec4 spOpen[ SP_OPEN ]; uniform vec2 spTall[ SP_OPEN ];
// Whether the way from here to the sun (\`s\`, along the rooms) leaves the café through a window or a door. In the sun's shadow map
// the walls are thin sheets, and light crept in along their edges: where there is no opening, none comes in.
float spLetIn( vec3 s ) {
  for ( int i = 0; i < SP_OPEN; i ++ ) {
    vec2 p = vRoom.xz - spOpen[ i ].xy, e = spOpen[ i ].zw - spOpen[ i ].xy;
    float c = s.x * e.y - s.z * e.x, t = ( p.y * e.x - p.x * e.y ) / c, k = ( p.y * s.x - p.x * s.z ) / c;
    float edge = 0.05 / length( e ), y = vRoom.y + t * s.y;
    #ifdef SP_DRAPED
    // Beside the hole and this near the wall one is behind its curtain, a strip of cloth the shadow map is too coarse for.
    float beside = dot( p, e ) / dot( e, e );
    if ( ( beside < 0.0 || beside > 1.0 ) && abs( p.x * e.y - p.y * e.x ) < SP_DRAPED * length( e ) ) continue;
    #endif
    if ( t > - 0.4 && k > - edge && k < 1.0 + edge && y > spTall[ i ].x - 0.05 && y < spTall[ i ].y + 0.05 ) {
      #ifdef SP_DRAPED
      if ( spTall[ i ].x > 0.5 ) return 1.0 - 0.55 * ( 1.0 - smoothstep( 0.54, 0.62, y - spTall[ i ].x ) ); // the net before its lower panes
      #endif
      return 1.0;
    }
  }
  return 0.0;
}
vec3 spTap( float slot, float level, vec2 p ) {
  float side = exp2( 8.0 - level );
  vec2 o = level < 0.5 ? vec2( 0.0 ) : level < 1.5 ? vec2( 256.0, 0.0 ) : vec2( 384.0 - 2.0 * side, 128.0 );
  vec2 at = vec2( mod( slot, 3.0 ) * 384.0, floor( slot / 3.0 ) * 256.0 ) + o + 2.0 + p * ( side - 4.0 ), size = vec2( textureSize( spSeen, 0 ) );
  #ifdef SP_CURVE
  // In a home's clear sheet of glass, its hob or its oven's door the picture's dots are a finger wide, and a window's edge had teeth:
  // they run together along a smooth curve.
  if ( level < 0.5 ) {
    vec2 i = floor( at - 0.5 ) + 0.5, f = at - i, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * ( 2.0 - f ), w3 = f * f * f / 6.0, a = w0 + w1, b = 1.0 - a;
    vec2 lo = ( i - 1.0 + w1 / a ) / size, hi = ( i + 1.0 + w3 / b ) / size;
    vec3 e = a.y * ( a.x * textureLod( spSeen, lo, 0.0 ).rgb + b.x * textureLod( spSeen, vec2( hi.x, lo.y ), 0.0 ).rgb )
      + b.y * ( a.x * textureLod( spSeen, vec2( lo.x, hi.y ), 0.0 ).rgb + b.x * textureLod( spSeen, hi, 0.0 ).rgb );
    e *= e;
    return e * e * SP_BRIGHT;
  }
  #endif
  vec3 v = textureLod( spSeen, at / size, 0.0 ).rgb;
  v *= v;
  return v * v * SP_BRIGHT;
}
// What a face at \`at\` mirrors along \`r\`: the ray to the wall of its room's box, seen from where the picture was taken.
vec3 spMirror( int room, vec3 at, vec3 r, float rough ) {
  vec3 lo = spLo[ room ], hi = spHi[ room ], p = clamp( at, lo + 0.01, hi - 0.01 );
  vec3 to = ( mix( lo, hi, step( 0.0, r ) ) - p ) / ( abs( r ) + 1e-4 ) * sign( r + 1e-6 );
  float t = max( min( to.x, min( to.y, to.z ) ), 0.0 );
  vec3 ray = p + r * t - spEye[ room ];
  ray /= abs( ray.x ) + abs( ray.y ) + abs( ray.z );
  vec2 way = vec2( ray.x < 0.0 ? - 1.0 : 1.0, ray.z < 0.0 ? - 1.0 : 1.0 ), g = abs( ray.xz );
  #ifdef SP_CURVE
  // The picture is folded where x, y or z is nought, and what is read there is a mean of both sides of the fold: a window's straight edge
  // had a thorn on it. The look moves by as much as that mean is off (0.30 degrees at the most, 0.03 after it).
  vec3 fold = max( 1.5 - abs( ray ) * vec3( 126.0, 89.0, 126.0 ), 0.0 );
  fold *= fold * fold * vec3( 0.00132, 0.0016, 0.00132 );
  g *= 1.0 - fold.zx;
  g += vec2( 0.5, - 0.5 ) * ( g.y - g.x ) * fold.y;
  #endif
  vec2 q = ( ray.y < 0.0 ? 1.0 - g.yx : g ) * way;
  q = q * 0.5 + 0.5;
  float blur = clamp( rough * mix( 0.6, 1.0, clamp( t * 0.5, 0.0, 1.0 ) ), 0.0, 1.0 ) * 4.0, a = min( floor( blur ), 3.0 ), f = blur - a, s = float( room );
  return SP_LAMPS_SEEN( room ) * mix( spTap( s, a, q ), spTap( s, a + 1.0, q ), f ) + spDaySeen * mix( spTap( s + float( SP_ROOMS ), a, q ), spTap( s + float( SP_ROOMS ), a + 1.0, q ), f );
}
`;

/** Wood: \`along\` its grain and \`across\` it, in metres; \`id\` sets one board off from the next. */
const WOOD = /* glsl */ `
vec3 spWood( vec3 c, float along, float across, float id, inout float rough, inout float lean ) {
  across += id * 7.0;
  float slow = spN( vec2( along * 0.22 + id * 3.1, across * 1.7 ) );
  float rings = 0.5 + 0.5 * sin( across * 95.0 + slow * 13.0 + along * 0.6 );
  // The noise comes round every few centimetres across the grain: each time a third further along it, or one dark speck
  // stands there again and again as a row of dashes. The pores only from close by, as long as an oak's.
  float fine = spN( vec2( along * 0.9 + id + across * 7.9, across * 21.0 ) );
  float near = 1.0 - smoothstep( 0.004, 0.02, max( fwidth( across ), 1e-5 ) );
  float pore = smoothstep( 0.55, 0.85, spN( vec2( along * 1.1 + across * 26.0, across * 71.0 ) ) ) * ( 1.0 - smoothstep( 0.0006, 0.002, fwidth( across ) ) );
  c *= mix( 1.0, ( 0.84 + 0.3 * mix( rings, slow, 0.55 ) ) * ( 0.84 + 0.32 * fine ), 0.4 + 0.6 * near ) * ( 0.88 + 0.24 * id );
  c = mix( c, c * vec3( 1.14, 1.0, 0.88 ), 0.5 * slow );
  c *= 1.0 - 0.3 * pore;
  rough += 0.14 * ( fine - 0.5 ) + 0.16 * pore;
  lean += ( fine - 0.5 ) * 0.05 * near;
  return c;
}
`;

const START = /* glsl */ `
#define SP_BRUSHED ( vMade.z > 0.5 && vMade.y > 0.29 )
int spKind = int( vMade.x + 0.5 ), spRoom = int( vMade.w + 0.5 );
float spRough = vMade.y, spMetal = vMade.z, spSheen = 0.0;
vec2 spLean = vec2( 0.0 );  // how steep the face stands along its grain and across it
vec3 spGlow = vec3( 0.0 ), spBent = vec3( 0.0 );
float spRim = 0.0;
`;

const PAINT = /* glsl */ `
  if ( spKind == K_PAINT ) {
    // Brushed on: faint strokes that show where light glances off, a little dulled where hands come.
    float near = 1.0 - smoothstep( 0.001, 0.006, px ), wear = spN( g * 0.8 );
    c *= 0.95 + 0.08 * wear;
    spLean.y += ( spN( vec2( g.x * 1.1, g.y * 31.0 ) ) - 0.5 ) * 0.07 * near;
    spRough += 0.16 * ( wear - 0.5 );
  }
`;

/** The things' colour, roughness and relief. */
const THINGS = /* glsl */ `${START}
{
  vec2 g = vGrain;
  float px = max( max( fwidth( g.x ), fwidth( g.y ) ), 1e-5 );
  vec3 c = vTone;
  ${PAINT}
  else if ( spKind == K_WOOD ) c = spWood( c, g.x, g.y, 0.5, spRough, spLean.y );
  else if ( spKind == K_METAL || spKind == K_METAL_PAINT ) {
    float smudge = spN( g * 1.9 );
    bool bare = spKind == K_METAL;
    if ( SP_BRUSHED ) {
      // Steel ground in one direction: hair-fine strokes, and no more than a breath of wiping.
      float near = 1.0 - smoothstep( 0.0006, 0.004, px );
      c *= ( 0.97 + 0.05 * smudge ) * ( 1.0 + 0.11 * ( spN( vec2( g.x * 0.9, g.y * 190.0 ) ) - 0.5 ) * near );
    } else {
      c *= bare ? 0.86 + 0.2 * smudge : 0.94 + 0.1 * smudge;
      spRough *= bare ? 0.75 + 0.6 * smudge : 0.9 + 0.25 * smudge;
    }
  } else if ( spKind == K_GLOSS || spKind == K_WAX ) {
    float dust = spN( g * 1.3 );
    c *= 0.95 + 0.08 * dust;
    spRough *= 0.75 + 0.6 * dust;
    if ( spKind == K_WAX ) spGlow = c * vec3( 1.0, 0.62, 0.3 ) * vMore.x * vMore.x * spScale.z * spGain.y * 0.25; // lit through by its own flame
  } else if ( spKind == K_LEATHER ) {
    float crease = spN( g * vec2( 2.3, 3.1 ) ), near = 1.0 - smoothstep( 0.0008, 0.004, px );
    c *= 0.72 + 0.45 * crease;
    spLean = spRise( g * 29.0 ) * 0.9 * near + spRise( g * 4.1 ) * 0.6;
    spRough += 0.18 * ( 0.5 - crease );
  } else if ( spKind == K_CLOTH ) {
    float near = 1.0 - smoothstep( 0.0005, 0.0016, px );
    c *= 0.9 + 0.13 * spN( g * 1.7 ) + 0.09 * sin( g.x * 2600.0 ) * sin( g.y * 2600.0 ) * near;
    spLean = spRise( g * 2.2 ) * 0.7;
    spSheen = 0.9;
  } else if ( spKind == K_MARBLE ) {
    float bent = spN( g * 1.7 ), v = abs( spN( g * 0.8 + bent * 0.3 ) - 0.5 ), w = abs( spN( g * 2.1 - bent * 0.4 ) - 0.5 );
    float vein = max( 1.0 - smoothstep( 0.0, 0.05, v ), 0.5 * ( 1.0 - smoothstep( 0.0, 0.035, w ) ) );
    c = c.g < 0.1 ? c + vec3( 0.05, 0.05, 0.052 ) * vein : c * mix( 1.0, 0.66, vein ) * ( 0.94 + 0.1 * bent );
  } else if ( spKind == K_MIRROR ) {
    #ifndef SP_BY_DAY
    c *= 0.88 + 0.16 * smoothstep( 0.2, 0.6, spN( g * 0.8 ) ); // an old one, a little blind; a home's is clear
    #endif
  } else if ( spKind == K_WICKER ) {
    // Canes over and under each other.
    vec2 q = g / vec2( 0.021, 0.0085 );
    float near = 1.0 - smoothstep( 0.0015, 0.006, px ), over = sin( 3.14159 * ( q.x + floor( q.y ) ) ), round_ = fract( q.y ) - 0.5;
    c *= mix( 0.72, 0.42 + 0.75 * ( 0.5 + 0.5 * over ) * ( 1.0 - 2.6 * round_ * round_ ), near ) * ( 0.8 + 0.4 * spHash( floor( q ) ) );
    spLean = vec2( cos( 3.14159 * ( q.x + floor( q.y ) ) ) * 0.35, round_ * 1.5 ) * near;
  }
  #ifndef SP_LOW
  else if ( spKind == K_PICTURE ) {
    #ifdef SP_ART
    c = min( texture2D( spArt, g ).rgb * 1.5, 0.85 ); // painted for a brighter room (world/cafeArt.ts)
    #endif
    spRough = 0.34;
  }
  #else
  else if ( spKind == K_PICTURE ) c = mix( vec3( 0.16, 0.2, 0.19 ), vec3( 0.42, 0.34, 0.24 ), spHash( floor( g * 4.0 ) ) ) * ( 0.7 + 0.6 * spN( g * 6.0 ) );
  #endif
  ${OWN_THINGS}
  else if ( spKind == K_SHADE ) {
    #if defined( SP_BY_DAY ) && defined( STANDARD )
    // A home's lit paper, linen or opal glass: brightest where you look through it at the bulb, less towards its edges.
    float facing = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
    spGlow = c * ( 0.42 + 1.4 * facing * facing ) * spPower;
    #else
    spGlow = c * 1.6 * spPower;
    #endif
  }
  else if ( spKind == K_GLOW ) spGlow = c * 14.0 * spPower;
  else if ( spKind == K_GLOW_SOFT ) spGlow = c * 2.0 * spPower;
  else if ( spKind == K_FLAME ) {
    float h = clamp( g.x / 0.034, 0.0, 1.0 );
    spGlow = mix( vec3( 0.5, 0.45, 0.9 ), mix( vec3( 1.0, 0.78, 0.42 ), vec3( 1.0, 0.5, 0.16 ), smoothstep( 0.55, 1.0, h ) ), smoothstep( 0.02, 0.3, h ) ) * ( 4.0 + 16.0 * smoothstep( 0.05, 0.45, h ) );
    c = vec3( 0.0 );
  } else if ( spKind == K_FIRE ) {
    // Behind the stove's window: flames that rise and part, embers under them.
    vec2 p = g / vec2( 0.33, 0.25 );
    float a = spN( vec2( p.x * 0.34, p.y * 0.13 - spTime * 0.11 ) ), b = spN( vec2( p.x * 0.8 + 0.3, p.y * 0.3 - spTime * 0.27 ) );
    float f = smoothstep( 0.2, 0.95, ( 1.15 - p.y ) * ( 0.35 + a ) * ( 0.5 + b ) * smoothstep( 0.0, 0.2, p.x ) * smoothstep( 1.0, 0.8, p.x ) );
    float ember = ( 1.0 - smoothstep( 0.05, 0.2, p.y ) ) * smoothstep( 0.3, 0.8, spN( p * vec2( 0.9, 0.3 ) + 0.4 ) ) * ( 0.7 + 0.3 * sin( spTime * 1.7 + p.x * 9.0 ) );
    spGlow = ( mix( vec3( 1.0, 0.16, 0.02 ), vec3( 1.0, 0.7, 0.28 ), f ) * f * 6.5 + vec3( 1.0, 0.2, 0.03 ) * ember * 3.0 + vec3( 0.05, 0.012, 0.004 ) );
    c = vec3( 0.0 );
  }
  diffuseColor.rgb = c;
}
`;

/** Where another place's own cut-outs go (LookExtra.cut) */
const OWN_CUT = '// other cut-outs';

/** Needles and leaves, their outlines cut out of flat strips as tools/sparrenhof_inside.py cuts them. */
const CUT = /* glsl */ `${START}
{
  vec2 g = vGrain;
  vec3 c = vTone;
  if ( spKind == K_NEEDLES ) {
    float plume = step( 1.5, g.y ), across = clamp( abs( g.y - 1.0 - plume ) / 0.1, 0.0, 1.0 );
    float k = ( g.x - across * ( 0.011 + plume * 0.05 ) ) / 0.0021, thick = 0.36 - 0.24 * across, seen = fwidth( k );
    float each_ = 0.5 + ( thick - abs( fract( k ) - 0.5 ) ) * 1.6;
    float all_ = 0.42 + 0.5 * ( 1.0 - across ) - 0.45 * abs( spN( vec2( g.x * 3.7, across * 0.3 ) ) - 0.4 );
    diffuseColor.a = mix( each_, all_, smoothstep( 0.35, 0.8, seen ) );
    float one = spHash( vec2( floor( k ), plume ) );
    c *= mix( 0.7 + 0.6 * one, 0.95, smoothstep( 0.35, 0.8, seen ) ) * ( 0.75 + 0.5 * across );
  }
  ${OWN_CUT}
  else {
    float s = clamp( g.x * 10.0, 0.0, 1.0 ), across = abs( g.y - 1.0 ) * 20.0;
    float shape = pow( max( sin( 3.14159 * pow( s, 0.62 ) ), 0.0 ), 0.75 );
    diffuseColor.a = 0.5 + ( shape - across ) * 1.2;
    float rib = 1.0 - smoothstep( 0.02, 0.07, across ), vein = 1.0 - smoothstep( 0.05, 0.2, abs( fract( s * 6.0 - across * 1.4 ) - 0.5 ) );
    c *= 0.82 + 0.3 * spN( g * 7.0 );
    c = mix( c, c * vec3( 1.5, 1.4, 1.15 ), max( rib * 0.7, vein * 0.25 ) );
  }
  diffuseColor.rgb = c;
}
`;

/** The floors, walls and ceilings. */
const SHELL = /* glsl */ `${START}
{
  vec2 g = vGrain;
  float px = max( max( fwidth( g.x ), fwidth( g.y ) ), 1e-5 );
  vec3 c = vTone;
  ${PAINT}
  else if ( spKind == K_TILE_CREAM || spKind == K_TILE_MARBLED || spKind == K_TILE_QUARRY || spKind == K_TILE_WALL || spKind == K_BRICK_PAINTED ) {
    bool brick = spKind == K_BRICK_PAINTED, wall = spKind == K_TILE_WALL;
    vec2 size = spKind == K_TILE_CREAM ? vec2( 0.6 ) : spKind == K_TILE_MARBLED ? vec2( 0.45 ) : spKind == K_TILE_QUARRY ? vec2( 0.2 ) : wall ? vec2( 0.2, 0.1 ) : vec2( 0.21, 0.065 );
    vec2 q = g / size;
    if ( brick || wall ) q.x += 0.5 * mod( floor( q.y ), 2.0 );
    vec2 id = floor( q ), in_ = fract( q ) - 0.5, f = ( 0.5 - abs( in_ ) ) * size;
    float one = spHash( id ), two = spHash( id + 7.3 );
    float half_ = brick ? 0.0045 : wall ? 0.0012 : 0.002;
    float near = 1.0 - smoothstep( 0.002, 0.012, px );
    vec3 grout = c * 0.55;
    float flat_ = 0.004;    // how far each tile leans its own way
    if ( spKind == K_TILE_CREAM ) {
      float cloud = spN( g * 0.7 + one * 5.0 ), worn = spN( g * 0.23 );
      c *= ( 0.955 + 0.07 * one ) * ( 0.95 + 0.08 * cloud ) * ( 0.985 + 0.03 * spN( g * 6.1 ) );
      c = mix( c, c * vec3( 1.02, 0.98, 0.92 ), two * 0.7 );
      grout = c * 0.68;
      half_ = 0.0015;
      spRough = mix( 0.12, 0.26, worn );
      flat_ = 0.0025;
    } else if ( spKind == K_TILE_MARBLED ) {
      vec2 m = in_ * size;
      m = ( one < 0.25 ? m : one < 0.5 ? vec2( - m.y, m.x ) : one < 0.75 ? - m : vec2( m.y, - m.x ) ) + two * 7.0;
      // Clouds of cream in the brown, drawn out one way, a few soft veins: each tile cut from another spot, turned another way.
      float a = spN( m * vec2( 0.55, 1.1 ) ), b = spN( m * vec2( 1.3, 2.9 ) + a * 0.25 ), v = abs( spN( m * vec2( 0.7, 1.5 ) + b * 0.2 ) - 0.5 );
      c *= mix( vec3( 0.8, 0.77, 0.74 ), vec3( 1.24, 1.22, 1.17 ), smoothstep( 0.2, 0.8, a * 0.6 + b * 0.4 ) );
      c = mix( c, vec3( 0.55, 0.47, 0.37 ), ( 1.0 - smoothstep( 0.0, 0.07, v ) ) * 0.2 * smoothstep( 0.3, 0.7, b ) ) * ( 0.84 + 0.3 * two );
      grout = c * 0.45;
      half_ = 0.0018;
      spRough = mix( 0.14, 0.3, spN( g * 0.27 ) );
      flat_ = 0.003;
    } else if ( spKind == K_TILE_QUARRY ) {
      float worn = spN( g * 0.31 );
      c *= ( 0.76 + 0.42 * one ) * ( 0.88 + 0.2 * spN( g * 5.3 ) );
      c = mix( c, c * vec3( 1.12, 0.9, 0.78 ), two );
      grout = vec3( 0.2, 0.18, 0.155 );
      spRough = mix( 0.3, 0.55, worn );
      flat_ = 0.01;
    } else if ( wall ) {
      c *= 0.95 + 0.07 * one;
      grout = vec3( 0.42, 0.41, 0.38 );
      flat_ = 0.016;
      spLean = sign( in_ ) * ( 1.0 - smoothstep( 0.0, 0.007, f ) ) * 0.22 * near;
    } else {
      // Brick under a few coats of white: the courses only in relief.
      c *= ( 0.94 + 0.07 * one ) * ( 0.95 + 0.08 * spN( g * 3.3 ) );
      grout = c * 0.86;
      spLean = ( sign( in_ ) * ( 1.0 - smoothstep( 0.002, 0.013, f ) ) * 0.55 + spRise( g * 6.3 ) * 1.6 ) * near;
      flat_ = 0.02;
    }
    float joint = ( 1.0 - smoothstep( half_, half_ + px, min( f.x, f.y ) ) ) * min( 1.0, 2.0 * half_ / px + 0.04 );
    c = mix( c, grout, joint );
    spRough = mix( spRough, 0.85, joint * 0.8 );
    spLean += ( vec2( one, two ) - 0.5 ) * flat_ * 2.0;
  } else if ( spKind == K_BOARDS || spKind == K_BOARDS_WALL || spKind == K_BOARDS_CEILING ) {
    bool up = spKind == K_BOARDS_WALL, trodden = spKind == K_BOARDS;
    float along = up ? g.y : g.x, across = up ? g.x : g.y, wide = up ? 0.1 : 0.14;
    float b = across / wide, n = floor( b ), e = ( fract( b ) - 0.5 ) * wide, d = wide * 0.5 - abs( e ), pa = max( fwidth( across ), 1e-5 );
    float run = along / 2.4 + spHash( vec2( n, 3.0 ) ), id = spHash( vec2( n, trodden ? floor( run ) : 1.0 ) );
    float gap = trodden ? 0.0012 : 0.0028;
    float groove = ( 1.0 - smoothstep( gap, gap + pa * 1.4, d ) ) * min( 1.0, 2.0 * gap / pa + 0.08 );
    if ( trodden ) {
      float end_ = min( fract( run ), 1.0 - fract( run ) ) * 2.4;
      groove = max( groove, ( 1.0 - smoothstep( 0.0012, 0.0012 + max( fwidth( along ), 1e-5 ) * 1.4, end_ ) ) * min( 1.0, 0.0024 / pa ) );
      c = spWood( c, along, across, id, spRough, spLean.y );
      // Danced dull down the middle, darker along the walls.
      float worn = smoothstep( 0.3, 0.75, spN( g * vec2( 0.13, 0.17 ) ) );
      c = mix( c * 0.88, c * vec3( 1.2, 1.17, 1.12 ), worn );
      spRough = mix( spRough * 0.85, spRough + 0.16, worn ) + 0.3 * groove;
      spLean.y += ( id - 0.5 ) * 0.012;
    } else {
      float grain_ = spN( vec2( along * 0.8 + id, across * 17.0 ) );
      c *= ( 0.95 + 0.07 * id ) * ( 0.96 + 0.07 * grain_ );
      float slant = sign( e ) * ( 1.0 - smoothstep( 0.002, 0.008, d ) ) * 0.6 * ( 1.0 - smoothstep( 0.003, 0.012, pa ) );
      if ( up ) spLean.x += slant; else spLean.y += slant;
    }
    c *= 1.0 - ( trodden ? 0.75 : 0.5 ) * groove;
  } else if ( spKind == K_PLASTER_ROUGH ) {
    float h = spN( g * 0.5 ) * 0.6 + spN( g * 1.9 ) * 0.4, near = 1.0 - smoothstep( 0.002, 0.012, px );
    c *= 0.955 + 0.07 * h;
    spLean = spRise( g * 0.5 ) * 0.7 + ( spRise( g * 1.9 ) * 0.8 + spRise( g * 9.0 ) * 0.5 ) * near;
  }${TILE_SHELL}
  else {
    // Smooth plaster and ceilings: a trowel's slow waves, a breath of grey.
    c *= 0.975 + 0.03 * spN( g * 0.11 ) + 0.008 * spN( g * 2.7 );
    spLean = spRise( g * 0.17 ) * 0.22;
  }
  diffuseColor.rgb = c;
}
`;

/** The face turned as its relief has it: which way its grain runs on screen, from how the metres change from pixel to pixel. */
const RELIEF = /* glsl */ `
#include <normal_fragment_maps>
{
  vec3 q0 = - dFdx( vViewPosition ), q1 = - dFdy( vViewPosition );
  vec2 s0 = dFdx( vGrain ), s1 = dFdy( vGrain );
  vec3 a = cross( q1, normal ), b = cross( normal, q0 );
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float k = max( dot( T, T ), dot( B, B ) );
  if ( k > 0.0 ) normal = normalize( normal - ( T * spLean.x + B * spLean.y ) * inversesqrt( k ) );
}
`;

const facing = (chunk: string) => mustReplace(chunk, 'varying vec3 vNormal', 'centroid varying vec3 vNormal', "the way the rooms' surfaces face");

/** The light that was worked out beforehand, as irradiance. */
const LIT = /* glsl */ `
  #ifdef SP_SHELL
  vec3 a = texture2D( spLamps, vSpot ).rgb, b = texture2D( spDayMap, vSpot ).rgb;
  float leaning = 1.0;
  #ifndef SP_LOW
  // What stands up from a wall is brighter on the side the light comes from (the lamps' way on the picture's left half, the day's on its right).
  if ( spLean.x != 0.0 || spLean.y != 0.0 ) {
    vec2 h = vec2( vSpot.x * 0.5, vSpot.y );
    vec2 from = texture2D( spWay, h ).rg * 2.0 - 1.0, sky = texture2D( spWay, h + vec2( 0.5, 0.0 ) ).rg * 2.0 - 1.0;
    leaning = clamp( 1.0 - 2.4 * dot( spLean, from ), 0.35, 1.8 );
    b.r *= sqrt( clamp( 1.0 - 2.4 * dot( spLean, sky ), 0.35, 1.8 ) );
  }
  #endif
  a *= a;
  #ifdef SP_KNEE
  if ( vTops.x < 0.0 ) a *= SP_KNEE / ( 1.0 + SP_KNEE - a ); // a wall with a lamp on it: more of the picture's steps for its dark end
  #endif
  a *= abs( vTops.x ) * leaning;
  b *= b * vTops.yzw;
  #else
  vec3 a = vLit.rgb * vLit.rgb * spScale.x, b = vec3( vLit.a, vMore );
  b *= b * spScale.yzw;
  #endif
  #ifndef CH_WINDOWS
  a = min( a, 0.5 + 1000.0 * spPower ); // lamps out (a horror night): their own shades keep no more than the walls; the church has its candles left
  #endif
  vec3 light = SP_LAMPS( spRoom ) * a;
  #ifdef SP_BY_DAY
  light = lampTone( light * spHue );
  #endif
  light += spDay * b.x + spGain.y * vec3( 1.72, 0.94, 0.34 ) * b.y + spGain.z * vec3( 1.1, 1.0, 0.86 ) * b.z;
`;

const LIGHT = /* glsl */ `
{
  ${LIT}
  vec3 world_ = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz, look = ( vec4( - geometryViewDir, 0.0 ) * viewMatrix ).xyz;
  float facing = saturate( dot( geometryNormal, geometryViewDir ) );
  spSheen *= pow2( 1.0 - saturate( fwidth( facing ) ) ); // less where a fold turns away within a dot: its last sliver shone, a row of light dots
  light *= 1.0 + spSheen * pow( 1.0 - facing, 3.0 );
  iblIrradiance = vec3( 0.0 );
  irradiance = light;
  // A rough face blurs what it mirrors far more than its small bumps turn it: they broke the edge of a window's image up into dots.
  vec3 even = ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz;
  vec3 r = reflect( look, normalize( mix( world_, even, smoothstep( 0.4, 0.75, material.roughness ) ) ) );
  // Seen along a face, its own bumps throw what it mirrors into the face itself, which left dark islands with hard edges on it: it
  // is thrown out again.
  r -= 2.0 * min( dot( r, even ), 0.0 ) * even;
  r = normalize( mix( r, world_, pow2( pow2( material.roughness ) ) ) );
  r = vec3( dot( r.xz, spAxes.xy ), r.y, dot( r.xz, spAxes.zw ) );
  // Little is mirrored where little light comes: under a table, behind a radiator.
  vec2 round_ = spMean[ spRoom ];
  float open = clamp( ( dot( a, vec3( 0.333 ) ) * SP_LAMPS( spRoom ) + b.x * spDay.g + 0.01 ) / ( 0.75 * ( round_.x * SP_LAMPS( spRoom ) + round_.y * spDay.g ) + 0.01 ), mix( 0.12, 0.6, spMetal ), 1.0 );
  #ifdef SP_BY_DAY
  if ( spKind == K_MIRROR ) open = 1.0; // a mirror gives back the room, whatever falls on itself
  #endif
  if ( SP_BRUSHED ) {
    // Brushed steel: its fine grooves draw what it mirrors out across them, upright on a front, and even it out.
    vec3 over = abs( world_.y ) < 0.6 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
    radiance = vec3( 0.0 );
    for ( int i = 0; i < 4; i ++ ) radiance += 0.25 * spMirror( spRoom, vRoom, normalize( r + over * ( float( i ) - 1.5 ) * 0.42 ), 0.62 );
    radiance = mix( radiance * open, light * RECIPROCAL_PI, 0.45 );
  } else radiance = spMirror( spRoom, vRoom, r, material.roughness ) * open;
  // An edge that turns away within a dot of the picture shows all it mirrors run together (the roughness three adds for it), but no less
  // of it: on metal, with nothing under its shine, every worn edge was a dark line.
  material.roughness = mix( material.roughness, max( roughnessFactor, 0.0525 ), spMetal );
  #ifdef SP_GLASS
  // Seen through its rim the room lies turned about: bright and dark by turns, as glass draws itself.
  spRim = pow( 1.0 - facing, 1.4 );
  vec3 s = refract( look, world_, 0.66 );
  s = vec3( dot( s.xz, spAxes.xy ), s.y, dot( s.xz, spAxes.zw ) );
  spBent = spMirror( spRoom, vRoom, normalize( s + 1e-4 ), 0.12 ) * 1.6 + light * 0.12;
  #endif
}
`;

/** `source` with more kinds of things in its chain of them (LookExtra) */
const withKinds = (source: string, kinds?: string) => (kinds ? source.replace(PAINT, () => `${PAINT}\n${kinds}`) : source);
/** `source` with more light on a point (LookExtra.lit) */
const withLight = (source: string, lit?: string) => (lit ? source.replace(LIT, () => `${LIT}\n${lit}`) : source);

/** The lights' part of three's shader, the game's own changes in it: the lamps over the bar for the people only, the sun by `spSun` and only through what is open. */
function direct(): string {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const open = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
  const start = chunk.indexOf(open);
  const end = chunk.indexOf('#endif', chunk.indexOf('#pragma unroll_loop_end', start));
  if (start < 0 || end < 0) {
    textGone('the sun in the rooms');
    return chunk;
  }
  const sun = chunk.slice(start + open.length, end).replaceAll('RE_Direct( directLight', `directLight.color *= spSun;
if ( directLight.color.g > 0.001 ) {
  vec3 way = ( vec4( directLight.direction, 0.0 ) * viewMatrix ).xyz;
  directLight.color *= spLetIn( vec3( dot( way.xz, spAxes.xy ), way.y, dot( way.xz, spAxes.zw ) ) );
  #if defined( SP_DRAPED ) && defined( K_CLOTH )
  if ( spKind == K_CLOTH ) directLight.color *= 0.2; // a curtain's folds shade each other, too narrow for the sun's shadow map
  #endif
}
RE_Direct( directLight`);
  return `${chunk.slice(0, start)}
reflectedLight.directDiffuse *= 0.3;
reflectedLight.directSpecular *= 0.3;
reflectedLight.directDiffuse *= 1.0 + 2.33 * ( 1.0 - spPower ); // without the lamps (a horror night) the torch is all there is: whole again
reflectedLight.directSpecular *= 1.0 + 2.33 * ( 1.0 - spPower );
${open}
if ( spSun > 0.001 ) {
#ifdef SP_DRAPED
vec3 shone = reflectedLight.directSpecular;
#endif
${sun}
#ifdef SP_DRAPED
reflectedLight.directSpecular = mix( shone, reflectedLight.directSpecular, 0.2 ); // the net blurs the sun: no glare on the sill behind it
#endif
}
${chunk.slice(end)}`;
}

/**
 * A room's things as triangles for the graphics chip. Its whole numbers (`grain`, `more`) go there as shares of their most,
 * 0 to 1, and the shader multiplies them back: bytes a shader reads as they are cost one more version of it, made inside the
 * first picture they are in, some 100 ms in which nothing at all is drawn (tools/dev/late_shaders.mjs).
 */
export function bunchGeometry(b: Bunch): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 4, true));
  g.setAttribute('grain', new THREE.BufferAttribute(b.grain, 2, true));
  g.setAttribute('lit', new THREE.BufferAttribute(b.lit, 4, true));
  g.setAttribute('more', new THREE.BufferAttribute(b.more, 4, true));
  g.setIndex(new THREE.BufferAttribute(b.index, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...b.box.slice(0, 3)), new THREE.Vector3(...b.box.slice(3)));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

/** A room's floor, walls and ceiling. */
export function shellGeometry(s: PackHead['shell'][number], room: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const f = (name: string, from: number[], size: number) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(from), size));
  f('position', s.p, 3);
  f('normal', s.n, 3);
  f('metres', s.t, 2);
  f('spot', s.l, 2);
  f('tops', s.s, 4);
  g.setAttribute('more', new THREE.BufferAttribute(Uint8Array.from({ length: s.m.length * 4 }, (_, i) => [s.j?.[(i >> 2) * 2] ?? 0, s.j?.[(i >> 2) * 2 + 1] ?? 0, s.m[i >> 2], room][i & 3]), 4, true));
  g.setIndex(s.i);
  g.computeBoundingSphere();
  return g;
}

export interface LookPictures {
  /** The light on the floors, walls and ceilings: the lamps', and the day's (sky, flames, the sun's bounce) */
  lamps: THREE.Texture;
  day: THREE.Texture;
  /** Each room seen all round, for what shines (not on Low) */
  seen: THREE.Texture | null;
  /** Which way the light comes from along each floor and wall: the lamps', and the day's beside it (not on Low) */
  way: THREE.Texture | null;
  /** The painted pictures on the walls (world/cafeArt.ts; not on Low) */
  art: THREE.Texture | null;
}

/**
 * What another place adds to the look (a home: world/homeLook.ts, the church: world/churchLook.ts); the café's own is as it
 * is without it. GLSL: `pars`
 * before all else (its uniforms and functions), `things` and `shell` more kinds a thing or a floor, wall or ceiling can be
 * made of (`else if ( spKind == K_... ) { ... }`: they set `c`, `spRough`, `spLean`, `spSheen` as the café's do), `light`
 * once the light on a point and what it mirrors are known (`irradiance`, `radiance`), `lit` more light on a point beside
 * what was worked out beforehand (`light += ...`), on Low too.
 */
export interface LookExtra {
  /** In its materials' names; another place has another */
  name: string;
  pars: string;
  things: string;
  shell: string;
  /** What else is cut out of flat strips, as an `else if` on `spKind` */
  cut?: string;
  light: string;
  lit?: string;
  /** How strong it takes the lamps, the flames, what the sun throws back and the sky, as a part of the café's; read each time */
  gains?: { lamps: number; flames: number; bounce: number; sky: number };
  uniforms: Record<string, { value: unknown }>;
  /** Curtains and a net hang at its windows: how far from the middle of the wall the curtains reach (m) */
  draped?: number;
}

/** The rooms' materials, and their light through the day. `at`: the rooms' corner on the floor, in the world. */
export class CafeRoomsLook {
  private readonly uniforms: Record<string, { value: unknown }>;
  private readonly made = new Map<Use, THREE.Material>();
  private readonly palette: THREE.DataTexture;
  private readonly defines: string;
  /** Cafés with other kinds of things, or more rooms or windows, have shaders of their own */
  private readonly key: string;
  private readonly begin = direct();
  /** A home's (PackHead byDay): how far each room's lamps are on by day, and now; the evening switches all of them on */
  private readonly byDay: number[] | null;
  private readonly on: Float32Array;
  private readonly evening = { value: 1 };
  private readonly hue = { value: new THREE.Color(1, 1, 1) };
  private flicker = 1;

  constructor(head: PackHead, private readonly pictures: LookPictures, at: THREE.Vector3, private readonly extra: LookExtra | null = null) {
    const row = new Uint8Array(256 * 2 * 4);
    const c = new THREE.Color();
    head.palette.forEach(([hex, kind, rough, metal], i) => {
      c.set(hex).convertLinearToSRGB(); // the bytes as they were written: the shader makes light of them
      row.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), kind], i * 4);
      row.set([Math.round(rough * 255), Math.round(metal * 255), 0, 255], (256 + i) * 4);
    });
    this.palette = new THREE.DataTexture(row, 256, 2);
    this.palette.needsUpdate = true;
    this.byDay = head.byDay ?? null;
    this.on = new Float32Array(head.rooms.length).fill(1);
    const out = head.through.filter((t, i) => (t[0] < 0 || t[1] < 0) && !head.sunless?.includes(i)); // the windows and doors the sun comes in by
    const v = (f: (s: PackHead['seen'][number]) => number[]) => head.seen.map((s) => new THREE.Vector3(...f(s)));
    this.uniforms = {
      spPalette: { value: this.palette }, spAt: { value: at }, spAxes: { value: new THREE.Vector4(...head.u, ...head.d) }, spGrain: { value: head.grain }, spTime: { value: 0 },
      spScale: { value: new THREE.Vector4(...head.scale) }, spNoise: { value: groundNoise() },
      spLamps: { value: pictures.lamps }, spDayMap: { value: pictures.day }, spSeen: { value: pictures.seen }, spWay: { value: pictures.way }, spArt: { value: pictures.art },
      spGain: { value: new THREE.Vector3(LAMPS, FLAMES, 0) }, spDay: { value: new THREE.Color() }, spSun: { value: 0 }, spPower: powerLeft, spOn: { value: this.on }, spHue: this.hue,
      spLampsSeen: { value: new THREE.Color() }, spDaySeen: { value: new THREE.Color() },
      spEye: { value: v((s) => [s[0], s[1], s[2]]) }, spLo: { value: head.seen.map((s, i) => new THREE.Vector3(s[3], head.floors?.[i] ?? 0, s[5])) }, spHi: { value: v((s) => [s[4], s[7], s[6]]) },
      spMean: { value: head.seen.map((s) => new THREE.Vector2(s[8], s[9])) },
      spOpen: { value: out.map((t) => new THREE.Vector4(t[2], t[3], t[4], t[5])) }, spTall: { value: out.map((t) => new THREE.Vector2(t[6], t[7])) },
      ...extra?.uniforms,
    };
    this.defines = `${head.kinds.map((k, i) => (k ? `#define K_${k.toUpperCase()} ${i}` : '')).join('\n')}\n#define SP_ROOMS ${head.rooms.length}\n#define SP_OPEN ${out.length}\n${extra?.draped ? `#define SP_DRAPED ${extra.draped.toFixed(3)}\n` : ''}#define SP_BRIGHT ${head.bright.toFixed(1)}\n${pictures.seen ? '' : '#define SP_LOW\n'}${this.byDay ? '#define SP_BY_DAY\n' : ''}${head.knee ? `#define SP_KNEE ${head.knee.toFixed(3)}\n` : ''}`;
    this.key = `${extra?.name ?? 'cafe'} ${head.kinds.map((k) => (k ? 1 : 0)).join('')} ${head.rooms.length} ${out.length}${this.byDay ? ' by day' : ''}${head.knee ? ` knee ${head.knee}` : ''}`;
    this.day(0, 0);
  }

  /** The material for a use of it: made once. */
  material(use: Use): THREE.Material {
    let m = this.made.get(use);
    if (!m) this.made.set(use, (m = this.pictures.seen ? this.fine(use) : this.plain(use)));
    return m;
  }

  private vertex(source: string, use: Use): string {
    return source
      .replace('#include <common>', `#include <common>\n${this.defines}${use === 'shell' ? '#define SP_SHELL\n' : ''}${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`);
  }

  private pars(use: Use): string {
    return `${this.defines}${use === 'glass' ? '#define SP_GLASS\n' : ''}${use === 'shell' ? `#define SP_SHELL\n${TILE_PARS}` : ''}${PARS}${this.pictures.seen ? MIRROR : ''}${this.pictures.art && use !== 'shell' && use !== 'cut' && use !== 'leaves' ? '#define SP_ART\nuniform sampler2D spArt;\n' : ''}${use === 'cut' || use === 'leaves' ? '' : WOOD}${this.extra?.pars ?? ''}`;
  }

  /** Medium and up: a lit material of three's, its light and what it mirrors the rooms' own. */
  private fine(use: Use): THREE.Material {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    const cut = use === 'cut' || use === 'leaves';
    if (use === 'glass') Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    if (cut) Object.assign(m, { side: THREE.DoubleSide, alphaTest: 0.5 });
    m.name = `${this.extra?.name ?? 'sparrenhof'} ${use}`;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = this.vertex(shader.vertexShader, use).replace('#include <normal_pars_vertex>', facing(THREE.ShaderChunk.normal_pars_vertex));
      let f = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${this.pars(use)}`)
        .replace('#include <normal_pars_fragment>', facing(THREE.ShaderChunk.normal_pars_fragment))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( spRough, 0.04, 1.0 );')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = spMetal;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += spGlow * SP_LAMPS( spRoom ) * RECIPROCAL_PI;');
      if (use === 'glass') {
        f = f
          .replace('#include <color_fragment>', `#include <color_fragment>\n${START}\nspRough = 0.03 + 0.05 * spN( vGrain * 1.7 );\nfloat spBody = clamp( 1.0 - 1.15 * max( vTone.r, max( vTone.g, vTone.b ) ), 0.05, 0.94 );\ndiffuseColor.rgb = vTone * 0.8;\n${OWN_GLASS}`)
          .replace('#include <opaque_fragment>', /* glsl */ `
          float spEdge = ( 1.0 - spBody ) * ( 0.04 + 0.62 * spRim );
          float spA = clamp( spBody + spEdge + dot( totalSpecular, vec3( 0.4 ) ), 0.0, 1.0 );
          gl_FragColor = vec4( ( totalDiffuse * spBody + vTone * spBent * spEdge + totalSpecular ) / max( spA, 0.01 ), spA );
          ${OWN_GLASS_OUT}`);
      } else f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${use === 'shell' ? withKinds(SHELL, this.extra?.shell) : cut ? CUT.replace(OWN_CUT, () => this.extra?.cut ?? '') : withKinds(THINGS, this.extra?.things)}`);
      if (use !== 'glass' && !cut) f = f.replace('#include <normal_fragment_maps>', RELIEF);
      if (use !== 'outdoors' && use !== 'leaves') f = f.replace('#include <lights_fragment_begin>', this.begin).replace('#include <lights_fragment_maps>', `${withLight(LIGHT, this.extra?.lit)}${this.extra?.light ?? ''}`);
      shader.fragmentShader = f;
    };
    m.customProgramCacheKey = () => `${this.key} ${use}`;
    return cut ? softCut(m) : m;
  }

  /** Low and phones: the colour times the light, nothing more. */
  private plain(use: Use): THREE.Material {
    const lit = use !== 'outdoors';
    const m = lit ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 });
    if (use === 'glass') Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    if (use === 'cut') Object.assign(m, { side: THREE.DoubleSide, alphaTest: 0.5 });
    m.name = `${this.extra?.name ?? 'sparrenhof'} ${use}`;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = this.vertex(shader.vertexShader, use);
      const look = use === 'shell' ? withKinds(SHELL, this.extra?.shell) : use === 'cut' ? CUT.replace(OWN_CUT, () => this.extra?.cut ?? '') : use === 'glass' ? `${START}\nfloat spBody = 0.3;\ndiffuseColor.rgb = vTone * 0.8;\n${OWN_GLASS}\ndiffuseColor.a = spBody;` : withKinds(THINGS, this.extra?.things);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${this.pars(use)}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${look}${lit ? `\n{\n${withLight(LIT, this.extra?.lit)}\ndiffuseColor.rgb = diffuseColor.rgb * light * RECIPROCAL_PI + spGlow * SP_LAMPS( spRoom ) * RECIPROCAL_PI;\n}` : ''}`);
    };
    m.customProgramCacheKey = () => `${this.key} ${use} plain`;
    return m;
  }

  /**
   * The light now: `night` 0 to 1, `sun`: how much of midwinter's clear sun shines (0: cloud or night), `through`: how
   * much of the sun itself is drawn falling in (it fades out far from the eye). `lit`: how far the lamps are on (a home's
   * are not all on by day: with `byDay`, those that burn only in the evening). `open`: how far the eye keeps open for the daylight in there (less in a pale house full of glass).
   * `from`: how much brighter lamps and flames stand for an eye that isn't in there (world/homeRooms.ts).
   */
  day(night: number, sun: number, through = 1, lit = 1, open = 1, from = 1): void {
    const u = this.uniforms;
    const wide = open + (1 - open) * night;
    const own = this.extra?.gains ?? PLAIN;
    const day = Math.max(0.015, 1 - night) * wide * own.sky;
    const lamps = LAMPS * (0.92 - 0.42 * night) * (this.byDay ? 1 : lit) * from * own.lamps * roomLight(!this.pictures.seen); // the eye opens up at night (world/weather.ts)
    if (this.byDay) this.byDay.forEach((v, i) => (this.on[i] = v + (1 - v) * lit));
    this.evening.value = this.byDay ? lit : 1;
    if (this.byDay) this.hue.value.copy(USED_TO);
    (u.spGain.value as THREE.Vector3).set(lamps, FLAMES * (0.92 - 0.42 * night) * from * this.flicker * own.flames, BOUNCE * sun * wide * own.bounce);
    const sky = this.byDay ? SKY_USED : SKY;
    (u.spDay.value as THREE.Color).copy(sky).multiplyScalar(day);
    (u.spLampsSeen.value as THREE.Color).copy(this.hue.value).multiplyScalar(lamps / Math.PI);
    (u.spDaySeen.value as THREE.Color).copy(sky).multiplyScalar(day / Math.PI / SKY_SEEN);
    u.spSun.value = sunIn(sun) * through * wide;
  }

  /** The light's strengths now, for what else stands in the rooms (world/homeAir.ts): the objects the shaders read, never copies. */
  get strengths(): { gain: { value: THREE.Vector3 }; day: { value: THREE.Color }; evening: { value: number }; hue: { value: THREE.Color }; sun: { value: number } } {
    const { spGain, spDay, spSun } = this.uniforms;
    return { gain: spGain as { value: THREE.Vector3 }, day: spDay as { value: THREE.Color }, evening: this.evening, hue: this.hue, sun: spSun as { value: number } };
  }

  /** For what else mirrors these rooms (world/homePanes.ts; not on Low): the GLSL of `spMirror` and the uniforms it reads. */
  get mirror(): { pars: string; uniforms: Record<string, { value: unknown }> } {
    return { pars: `${this.defines}${PARS}${MIRROR}`, uniforms: this.uniforms };
  }

  /** Each frame the rooms are in sight: `t` seconds, for the flames. */
  tick(t: number): void {
    this.uniforms.spTime.value = t % 600;
    this.flicker = 1 + 0.07 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.05 * Math.sin(t * 23.3) + 0.05 * Math.sin(t * 1.3);
  }

  dispose(): void {
    for (const m of this.made.values()) m.dispose();
    this.palette.dispose();
    this.pictures.lamps.dispose();
    this.pictures.day.dispose();
    this.pictures.seen?.dispose();
    this.pictures.way?.dispose();
  }
}
