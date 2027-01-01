import * as THREE from 'three';
import type { LookExtra } from './cafeRoomsLook';
import { clockFigures } from './homeClock';
import { COUNTRY, COUNTRY_BOTH, COUNTRY_FACES, COUNTRY_PARS } from './homeLookCountry';
import { sharedTexture } from './houseMeshes';
import type { MirrorUniforms } from './roomMirror';

/**
 * What the homes' rooms are made of (world/homeRooms.ts), more than the café's look has (world/cafeRoomsLook.ts, which draws
 * them): real oak, planks of it, lacquered fronts, stone worktops, linen, bouclé, wool rugs, knitted throws, limewash, large
 * tiles. Each is drawn from metres along and across its grain (KINDS and MATS of tools/home_rooms.py).
 *
 * Two pictures come with it, shared by every home and fetched with the first one's rooms: the oak veneer of the stairs, and
 * the relief of what is woven, looped, tufted, knitted and trowelled (tools/home_textures.py). A home with terrazzo in its
 * rooms draws it from the plain houses' own picture, which is on the graphics chip already.
 */

/** The squares of the relief picture, in its order, and how many metres each covers */
const RELIEF = ['linen', 'boucle', 'rug', 'knit', 'plaster'];
const SQUARE = 512;

export interface HomeSurfaces {
  oak: THREE.Texture;
  relief: THREE.DataArrayTexture;
}

/** The kinds this module draws: one that a home's file doesn't name yet is never met in it */
const KINDS = ['OAK', 'MATT', 'QUARTZ', 'CONCRETE', 'LINEN', 'SHEER', 'BOUCLE', 'RUG', 'KNIT', 'PAGES', 'LIMEWASH', 'TILE_BIG', 'TILE_STONE', 'TILE_STICK', 'PLANKS', 'PLANKS_D', 'TILE_SLAB', 'TERRAZZO', 'OAK_UP', 'VENEER', 'EDGE', 'CLOCK'];

const PARS = /* glsl */ `
${KINDS.map((k) => `#ifndef K_${k}\n#define K_${k} -1\n#endif`).join('\n')}
uniform sampler2D hmOak;
uniform mediump sampler2DArray hmRelief;
#ifdef HM_OWN
uniform sampler2D hmChips;
const float HM_JOINTS[ 8 ] = float[ 8 ]( 1.043, 0.603, 0.477, 1.16, 1.022, 0.085, 1.116, 1.041 ); // where each row's first joint is, as in the plain house's picture of them
#endif
// How high a surface stands at \`g\` in the square \`which\` of the relief, \`metres\` wide; \`lean\` gets its slopes.
float hmRise( float which, vec2 g, float metres, float deep, inout vec2 lean ) {
  vec3 t = texture( hmRelief, vec3( g / metres, which ) ).rgb;
  lean += ( 1.0 - 2.0 * t.rg ) * deep;
  return t.b;
}
float hmTone( vec2 p ) { return dot( texture2D( hmOak, p ).rgb, vec3( 0.58, 0.88, 1.54 ) ); } // 1 on average
// Oak in the tone wanted: the veneer's own figure, no two boards (\`id\`) from the same spot of it.
vec3 hmWood( vec3 c, float along, float across, float id, float strong, inout float rough, inout vec2 lean ) {
  vec2 p = vec2( across + id * 5.31, along + id * 13.7 ) / 1.83;
  vec3 k = texture2D( hmOak, p ).rgb / vec3( 0.576, 0.381, 0.216 );
  float tone = dot( k, vec3( 0.3333 ) ), near = 1.0 - smoothstep( 0.0012, 0.006, max( fwidth( across ), 1e-5 ) );
  if ( near > 0.0 ) lean += clamp( vec2( hmTone( p + vec2( 0.0, 0.0009 ) ) - tone, hmTone( p + vec2( 0.0006, 0.0 ) ) - tone ) * 0.55, -0.25, 0.25 ) * near;
  rough += 0.3 * ( 1.0 - tone );
  return c * pow( k, vec3( strong ) ) * ( 0.97 + 0.06 * spN( vec2( along * 0.17, across * 0.6 ) + id ) );
}
// Fine veneer, straight in its grain: slow soft bands, pores as fine as hair, no more than a breath of change in its tone.
vec3 hmVeneer( vec3 c, vec2 g, inout float rough, inout vec2 lean ) {
  float pa = max( fwidth( g.y ), 1e-5 ), near = 1.0 - smoothstep( 0.0006, 0.003, pa ), band = spN( vec2( g.x * 0.11, g.y * 1.3 ) ), fine = spN( vec2( g.x * 0.37 + band * 0.2, g.y * 11.0 ) );
  float pore = smoothstep( 0.52, 0.8, spN( vec2( g.x * 1.9, g.y * 83.0 ) ) * 0.6 + spN( vec2( g.x * 1.1 + 0.37, g.y * 59.0 ) ) * 0.4 ) * near;
  c *= ( 0.87 + 0.26 * band ) * ( 0.93 + 0.14 * fine ) * ( 1.0 - 0.15 * pore );
  rough += 0.1 * ( fine - 0.5 ) + 0.12 * pore;
  lean.y += ( fine - 0.5 ) * 0.035 * near;
  return mix( c, c * vec3( 1.05, 1.0, 0.96 ), fine );
}
float hmLine( float off, float half_, float px ) { return ( 1.0 - smoothstep( half_, half_ + px * 1.4, off ) ) * min( 1.0, 2.0 * half_ / px + 0.06 ); }
#ifdef HM_CLOCK
uniform vec4 hmTime; // the time's four figures, 10 for none (world/homeClock.ts)
vec3 hmShown = vec3( 0.0 );
const int HM_STROKES[ 11 ] = int[ 11 ]( 63, 6, 91, 79, 102, 109, 125, 7, 127, 111, 0 ); // which of the seven each figure has, from the top clockwise, the middle one last
float hmStroke( vec2 p, vec2 a, vec2 b ) { vec2 v = b - a; return length( p - a - v * clamp( dot( p - a, v ) / dot( v, v ), 0.0, 1.0 ) ); }
// How far \`p\` lies from figure \`n\`, one high and half as wide, drawn about its middle.
float hmFigure( vec2 p, float n ) {
  int on = HM_STROKES[ int( n + 0.5 ) ];
  float d = 9.0;
  if ( ( on & 1 ) != 0 ) d = min( d, hmStroke( p, vec2( - 0.15, 0.45 ), vec2( 0.15, 0.45 ) ) );
  if ( ( on & 2 ) != 0 ) d = min( d, hmStroke( p, vec2( 0.23, 0.37 ), vec2( 0.23, 0.08 ) ) );
  if ( ( on & 4 ) != 0 ) d = min( d, hmStroke( p, vec2( 0.23, - 0.08 ), vec2( 0.23, - 0.37 ) ) );
  if ( ( on & 8 ) != 0 ) d = min( d, hmStroke( p, vec2( 0.15, - 0.45 ), vec2( - 0.15, - 0.45 ) ) );
  if ( ( on & 16 ) != 0 ) d = min( d, hmStroke( p, vec2( - 0.23, - 0.37 ), vec2( - 0.23, - 0.08 ) ) );
  if ( ( on & 32 ) != 0 ) d = min( d, hmStroke( p, vec2( - 0.23, 0.08 ), vec2( - 0.23, 0.37 ) ) );
  if ( ( on & 64 ) != 0 ) d = min( d, hmStroke( p, vec2( - 0.15, 0.0 ), vec2( 0.15, 0.0 ) ) );
  return d;
}
#endif
`;

/** Kinds that things and faces have both. */
const BOTH = /* glsl */ `
  else if ( spKind == K_OAK ) c = hmWood( c, g.x, g.y, 0.0, 0.7, spRough, spLean );
  else if ( spKind == K_MATT ) {
    // Lacquer: an even skin, here and there a breath on it (more of that and a white door mirrored in blotches).
    float near = 1.0 - smoothstep( 0.0006, 0.003, px );
    c *= 0.98 + 0.03 * spN( g * 0.7 );
    spRough += 0.04 * ( spN( g * 1.9 ) - 0.5 );
    spLean += spRise( g * 21.0 ) * 0.05 * near;
  } else if ( spKind == K_EDGE ) {
    // The same paint on the frame round a door, the joint with its leaf a line 4 metres across the grain: as a gap of three
    // millimetres it was thinner than a dot of the picture, and stood round every shut door as dashes. From further off it draws in a
    // little: what of it fell past this edge, on the leaf that knows nothing of it, was missing as dots again.
    float across = max( fwidth( g.y ), 1e-5 ), line = hmLine( abs( g.y - 4.0 - clamp( across * 0.6 - 0.0016, 0.0, 0.002 ) ), 0.0016, across );
    c *= ( 0.98 + 0.03 * spN( g * 0.7 ) ) * ( 1.0 - 0.8 * line );
    spRough = mix( spRough + 0.04 * ( spN( g * 1.9 ) - 0.5 ), 0.9, line );
  }
#ifdef HM_CLOCK
  else if ( spKind == K_CLOCK ) {
    // Dark glass with the time behind it, small and dim: the grain is in heights of a figure, the middle of the four at (4, 4).
    vec2 p = g - 4.0;
    float d = min( min( hmFigure( p - vec2( - 1.23, 0.0 ), hmTime.x ), hmFigure( p - vec2( - 0.55, 0.0 ), hmTime.y ) ), min( hmFigure( p - vec2( 0.55, 0.0 ), hmTime.z ), hmFigure( p - vec2( 1.23, 0.0 ), hmTime.w ) ) );
    d = min( d, length( vec2( p.x, abs( p.y ) - 0.17 ) ) - 0.012 );
    hmShown = vec3( 0.86, 0.94, 1.0 ) * hmLine( d, 0.045, px ) * spGain.x * 0.2; // less by night, as the lamps
    spRough *= 0.75 + 0.6 * spN( g * 0.018 );
  }
#endif
  else if ( spKind == K_QUARTZ ) {
    float soft_ = spN( g * 1.1 ), near = 1.0 - smoothstep( 0.0008, 0.004, px ), bent = spN( g * 1.7 );
    float v = abs( spN( g * 0.5 + bent * 0.24 ) - 0.5 ), w = abs( spN( g * 1.3 - bent * 0.3 + 0.37 ) - 0.5 );
    c *= 0.965 + 0.04 * soft_ + 0.07 * ( spN( g * 41.0 ) - 0.5 ) * near;
    c = mix( c, c * vec3( 0.74, 0.72, 0.7 ), max( ( 1.0 - smoothstep( 0.0, 0.03, v ) ) * smoothstep( 0.3, 0.75, soft_ ), 0.35 * ( 1.0 - smoothstep( 0.0, 0.018, w ) ) * smoothstep( 0.7, 0.3, soft_ ) ) * 0.55 );
    spRough *= 0.85 + 0.35 * spN( g * 2.1 );
  } else if ( spKind == K_CONCRETE ) {
    // Trowelled clouds, here and there a fine pit. Each layer of noise lies turned another way: one alone set the pits out in rows.
    vec2 q = vec2( g.x * 0.8 - g.y * 0.6, g.x * 0.6 + g.y * 0.8 ), n = vec2( g.x * 0.28 + g.y * 0.96, g.y * 0.28 - g.x * 0.96 );
    float big = spN( vec2( q.x * 0.31 + spN( n * 0.23 ) * 0.4, q.y * 0.47 ) ), mid = spN( n * vec2( 1.3, 1.9 ) + vec2( 0.3, 0.0 ) ), near = 1.0 - smoothstep( 0.0008, 0.005, px );
    float pit = near > 0.0 ? smoothstep( 0.79, 0.87, spN( q * 9.1 ) * 0.5 + spN( n * 6.7 ) * 0.5 ) * near : 0.0;
    c *= ( 0.87 + 0.22 * big ) * ( 0.93 + 0.13 * mid ) * ( 0.975 + 0.05 * spN( q * vec2( 5.3, 7.1 ) ) ) * ( 1.0 - 0.2 * pit );
    spRough += 0.15 * ( mid - 0.5 );
    spLean += spRise( g * 1.7 ) * 0.4 + spRise( g * 17.0 ) * 0.35 * near;
  } else if ( spKind == K_LINEN || spKind == K_SHEER ) {
    float h = hmRise( 0.0, g, 0.09, spKind == K_SHEER ? 0.35 : 0.8, spLean );
    c *= ( spKind == K_SHEER ? 0.93 + 0.08 * h : 0.8 + 0.28 * h ) * ( 0.95 + 0.09 * spN( g * 1.3 ) );
    spLean += spRise( g * 1.6 ) * ( spKind == K_SHEER ? 0.1 : 0.4 );
    spSheen = 0.6;
  } else if ( spKind == K_BOUCLE ) {
    float h = hmRise( 1.0, g, 0.17, 0.7, spLean );
    c *= ( 0.74 + 0.31 * h ) * ( 0.95 + 0.09 * spN( g * 0.9 ) );
    spLean += spRise( g * 1.3 ) * 0.3;
    spSheen = 1.0;
  } else if ( spKind == K_RUG ) {
    // The pile lies a little this way and that: paler and darker patches.
    float h = hmRise( 2.0, g, 0.27, 1.0, spLean ), lies = spN( g * 0.53 );
    c *= ( 0.62 + 0.48 * h ) * ( 0.9 + 0.18 * lies ) * ( 0.96 + 0.08 * spN( g * 3.1 ) );
    spSheen = 0.8;
  } else if ( spKind == K_KNIT ) {
    float h = hmRise( 3.0, g, 0.21, 0.9, spLean );
    c *= ( 0.52 + 0.58 * h ) * ( 0.95 + 0.1 * spN( g * 1.9 ) );
    spSheen = 0.8;
  } else if ( spKind == K_VENEER ) c = hmVeneer( c, g, spRough, spLean );
  else if ( spKind == K_PAGES ) c *= 0.8 + 0.24 * spN( vec2( g.x * 0.6, g.y * 131.0 ) );
#ifdef HM_OWN
  else if ( spKind == K_TERRAZZO ) {
    // Ground and sealed: the chips a hair glossier than the lime round them.
    vec3 k = texture2D( hmChips, g ).rgb / vec3( 0.671, 0.621, 0.553 );
    float chip = smoothstep( 0.12, 0.4, abs( dot( k, vec3( 0.3333 ) ) - 1.03 ) );
    c *= k * ( 0.97 + 0.06 * spN( g * 1.3 ) );
    spRough += 0.12 * ( spN( g * 2.3 ) - 0.5 ) - 0.07 * chip;
  }
#endif
`;

/** Floors, walls and ceilings only. */
const FACES = /* glsl */ `
  else if ( spKind == K_OAK_UP ) c = hmWood( c, g.y, g.x, 0.0, 0.5, spRough, spLean.yx );
#ifdef HM_OWN
  else if ( spKind == K_TILE_SLAB ) {
    // Slabs of 60 x 120 cm of pale limestone, no two alike: some nearly white, some a good shade darker, each cut from another
    // spot of it. Clouds, thin pale veins, shells and small dark pits; a fine joint round them. Each layer of noise lies turned
    // another way, or its repeats would line up in rows of dots.
    float row = floor( g.y / 0.6 ), to = ( g.x - HM_JOINTS[ 7 - int( mod( row, 8.0 ) ) ] ) / 1.2, one = spHash( vec2( row, floor( to ) ) );
    vec2 in_ = vec2( fract( to ), fract( g.y / 0.6 ) ) - 0.5, f = ( 0.5 - abs( in_ ) ) * vec2( 1.2, 0.6 );
    float two = fract( one * 7.31 ), three = fract( one * 53.7 ), near = 1.0 - smoothstep( 0.0008, 0.0045, px );
    vec2 m = in_ * vec2( 1.2, 0.6 ) * ( two < 0.5 ? - 1.0 : 1.0 ) + vec2( one, three ) * 9.0;
    vec2 q = vec2( m.x * 0.8 - m.y * 0.6, m.x * 0.6 + m.y * 0.8 ), n = vec2( m.x * 0.28 + m.y * 0.96, m.y * 0.28 - m.x * 0.96 );
    float big = spN( vec2( m.x * 0.83 + spN( m * vec2( 0.31, 0.57 ) ) * 0.3, m.y * 1.31 ) ), mid = spN( q * vec2( 2.3, 2.9 ) ), rag = spN( n * vec2( 5.3, 6.1 ) + 0.4 );
    float cloud = big * 0.44 + mid * 0.34 + rag * 0.22, grit = spN( q * 9.7 ) * 0.5 + spN( n * 13.9 ) * 0.5;
    float vein = 1.0 - smoothstep( 0.0, 0.05, abs( spN( vec2( q.x * 0.7 + mid * 0.12, q.y * 1.1 ) ) - 0.5 ) );
    float pit = smoothstep( 0.42, 0.27, grit ) * smoothstep( 0.5, 0.66, mid );
    c *= mix( 0.77, 1.13, one ) * ( 1.0 + 0.14 * smoothstep( 0.46, 0.74, cloud ) - 0.12 * smoothstep( 0.47, 0.24, cloud ) + 0.08 * ( rag - 0.5 ) + 0.1 * ( grit - 0.5 ) );
    c *= ( 1.0 + 0.12 * vein * smoothstep( 0.35, 0.65, big ) ) * ( 1.0 + 0.05 * smoothstep( 0.58, 0.74, grit ) * smoothstep( 0.5, 0.7, rag ) - 0.14 * pit );
    c *= mix( vec3( 1.0 ), vec3( 1.015, 1.0, 0.975 ), two * 0.8 + cloud * 0.2 );
    float joint = hmLine( min( f.x, f.y ), 0.0015, px );
    c = mix( c, vec3( 0.2, 0.19, 0.175 ), joint * 0.92 );
    spRough = mix( spRough + 0.12 * ( cloud - 0.5 ) + 0.2 * pit, 0.88, joint );
    spLean += vec2( one - 0.5, two - 0.5 ) * 0.004 + sign( in_ ) * ( 1.0 - smoothstep( 0.0015, 0.0036, f ) ) * 0.3 * near + spRise( q * 9.7 ) * 0.05 * near;
  }
#endif
  else if ( spKind == K_PLASTER ) {
    // Painted: the roller's fine skin, under it the trowel's flat strokes, seen where light grazes them.
    float near = 1.0 - smoothstep( 0.0006, 0.004, px );
    c *= 0.985 + 0.022 * spN( g * 0.19 );
    hmRise( 4.0, g, 1.3, 0.07, spLean );
    spLean += spRise( g * 13.0 ) * 0.045 * near;
  } else if ( spKind == K_LIMEWASH ) {
    // Brushed on crosswise, coat over coat: clouds first, and in them, hardly seen, the strokes: bent, here the one way, there the other.
    float bend = spN( g * 1.7 );
    vec2 h = g + 0.16 * vec2( bend, spN( g * 1.5 + 9.1 ) );
    vec2 a = vec2( h.x * 0.8 + h.y * 0.6, h.y * 0.8 - h.x * 0.6 ), b = vec2( h.x * 0.74 - h.y * 0.67, h.y * 0.74 + h.x * 0.67 );
    float cloud = spN( g * vec2( 0.43, 0.61 ) ) * 0.45 + spN( h * 1.3 + 0.2 ) * 0.35 + spN( h * 3.3 + 2.9 ) * 0.2;
    float strokes = mix( spN( a * vec2( 1.1, 5.9 ) ), spN( b * vec2( 1.3, 4.7 ) + 3.1 ), smoothstep( 0.2, 0.8, bend ) );
    c *= ( 0.84 + 0.3 * cloud ) * ( 0.965 + 0.07 * strokes );
    c = mix( c, c * vec3( 1.05, 1.0, 0.94 ), cloud );
    hmRise( 4.0, g, 0.9, 0.16, spLean );
  } else if ( spKind == K_TILE_BIG || spKind == K_TILE_STONE || spKind == K_TILE_STICK ) {
    bool stick = spKind == K_TILE_STICK;
    vec2 size = spKind == K_TILE_BIG ? vec2( 0.8 ) : stick ? vec2( 0.062, 0.24 ) : vec2( 0.6, 1.2 ), q = g / size;
    if ( spKind == K_TILE_STONE ) q.y += 0.5 * mod( floor( q.x ), 2.0 );
    vec2 id = floor( q ), in_ = fract( q ) - 0.5, f = ( 0.5 - abs( in_ ) ) * size;
    float one = spHash( id ), two = spHash( id + 7.3 ), near = 1.0 - smoothstep( 0.0008, 0.005, px ), edge = min( f.x, f.y );
    float joint = hmLine( edge, stick ? 0.0011 : 0.0016, px );
    vec3 grout = c * 0.5;
    if ( stick ) {
      // Glazed by hand: each another shade, thicker in its middle, its face a little out of true.
      c *= ( 0.8 + 0.3 * one ) * ( 0.93 + 0.13 * spN( g * vec2( 3.1, 1.3 ) + two ) ) * ( 0.88 + 0.12 * smoothstep( 0.0, 0.012, edge ) );
      c = mix( c, c * vec3( 0.95, 1.0, 1.03 ), two * 0.6 );
      grout = c * 0.55;
      spRough = 0.1 + 0.1 * two;
      spLean += ( vec2( one, two ) - 0.5 ) * 0.07 + sign( in_ ) * ( 1.0 - smoothstep( 0.0, 0.008, f ) ) * 0.3 * near + spRise( g * 2.3 ) * 0.25;
    } else {
      // Cut from one stone, each from another spot of it: soft clouds, a thin pale vein, fine grit from near by.
      vec2 m = in_ * size;
      m = ( one < 0.25 ? m : one < 0.5 ? vec2( - m.y, m.x ) : one < 0.75 ? - m : vec2( m.y, - m.x ) ) + vec2( one, two ) * 9.0;
      float a = spN( m * 0.45 ), b = spN( m * 1.3 + a * 0.3 ), v = abs( spN( m * vec2( 0.4, 0.8 ) + b * 0.16 ) - 0.5 );
      c *= ( 0.95 + 0.07 * two ) * ( 0.9 + 0.13 * a + 0.07 * b ) * ( 1.0 + 0.06 * ( spN( m * 23.0 ) - 0.5 ) * near );
      c = mix( c, c * 1.12, ( 1.0 - smoothstep( 0.0, 0.03, v ) ) * 0.5 * smoothstep( 0.35, 0.7, a ) );
      spRough *= 0.82 + 0.4 * spN( g * 0.37 );
      spLean += ( vec2( one, two ) - 0.5 ) * 0.004 + sign( in_ ) * ( 1.0 - smoothstep( 0.0008, 0.0028, f ) ) * 0.25 * near;
    }
    c = mix( c, grout, joint );
    spRough = mix( spRough, 0.85, joint );
  } else if ( spKind == K_PLANKS || spKind == K_PLANKS_D ) {
    bool turned = spKind == K_PLANKS_D;
    float along = turned ? g.y : g.x, across = turned ? g.x : g.y, wide = 0.185;
    float b = across / wide, n = floor( b ), e = ( fract( b ) - 0.5 ) * wide, off = wide * 0.5 - abs( e ), pa = max( fwidth( across ), 1e-5 ), pl = max( fwidth( along ), 1e-5 );
    float run = along / 2.1 + spHash( vec2( n, 3.0 ) ), id = spHash( vec2( n, floor( run ) ) ), near = 1.0 - smoothstep( 0.0008, 0.004, pa );
    float groove = max( hmLine( off, 0.0007, pa ), hmLine( ( 0.5 - abs( fract( run ) - 0.5 ) ) * 2.1, 0.0006, pl ) );
    vec2 l = vec2( 0.0 );
    c = hmWood( c, along, across, id, 0.9, spRough, l ) * ( 0.86 + 0.26 * spHash( vec2( id, 5.0 ) ) );
    l.y += sign( e ) * ( 1.0 - smoothstep( 0.0006, 0.0026, off ) ) * 0.45 * near + ( id - 0.5 ) * 0.008;
    c *= 1.0 - 0.72 * groove;
    spRough = mix( spRough + 0.1 * ( spN( g * 0.5 ) - 0.5 ), 0.9, groove );
    spLean += turned ? l.yx : l;
  }
`;

/** The joint round a door or a drawer (cafeRoomsPack.ts `j`): next to no light comes in there. A line, as wide as it is however far off. */
const JOINTS = /* glsl */ `
#ifdef SP_SHELL
{
  vec2 across = fwidth( vJoint );
  if ( min( across.x, across.y ) > 0.0 ) {
    vec2 dot_ = max( fwidth( vGrain ), vec2( 1e-6 ) ), off = min( vJoint, 1.0 - vJoint ) * dot_ / across;
    float shut = 1.0 - 0.93 * max( hmLine( off.x, 0.0017, dot_.x ), hmLine( off.y, 0.0017, dot_.y ) );
    irradiance *= shut;
    radiance *= shut;
    reflectedLight.directDiffuse *= shut;
    reflectedLight.directSpecular *= shut;
  }
}
#endif
`;

/** A flat mirror with a picture of its own (world/roomMirror.ts): the room as it stands and you in it, as silver gives it back. */
const GLASS_PARS = /* glsl */ `
uniform sampler2D tmPic; uniform mat4 tmAt; uniform vec4 tmPlane; uniform float tmOn;
`;
const GLASS = /* glsl */ `
#ifndef SP_SHELL
if ( spKind == K_MIRROR && tmOn > 0.0 && abs( dot( vRoom, tmPlane.xyz ) - tmPlane.w ) < 0.006 ) {
  vec4 tm = tmAt * vec4( vRoom, 1.0 );
  material.diffuseColor = mix( material.diffuseColor, vec3( 0.93, 0.95, 0.94 ), tmOn ); // clean silver behind clear glass
  radiance = mix( radiance, min( texture2D( tmPic, tm.xy / tm.w ).rgb, vec3( 200.0 ) ), tmOn );
}
#endif
`;

/** A clock's figures shine by themselves, whether the lamps burn or not; dark without the village's power (world/power.ts). */
const TIME = 'totalEmissiveRadiance += hmShown * spPower * RECIPROCAL_PI;\n';

let made: Promise<HomeSurfaces> | null = null;

/** The two pictures, fetched once. */
export function homeSurfaces(renderer: THREE.WebGLRenderer): Promise<HomeSurfaces> {
  return (made ??= (async () => {
    const [oak, relief] = await Promise.all([new THREE.TextureLoader().loadAsync('/textures/stair_color.webp'), reliefs('/textures/home_relief.webp')]);
    oak.colorSpace = THREE.SRGBColorSpace;
    for (const t of [oak, relief]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
    return { oak, relief };
  })().catch((e: unknown) => {
    made = null; // asked for again with the next rooms
    throw e;
  }));
}

async function reliefs(url: string): Promise<THREE.DataArrayTexture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const map = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  [c.width, c.height] = [SQUARE, SQUARE * RELIEF.length];
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(map, 0, 0);
  map.close();
  const t = new THREE.DataArrayTexture(new Uint8Array(ctx.getImageData(0, 0, c.width, c.height).data.buffer), SQUARE, SQUARE, RELIEF.length);
  c.width = c.height = 0;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.onUpdate = () => {
    (t.image as { data: Uint8Array | null }).data = null; // on the graphics chip: the page needs no copy
    t.onUpdate = null;
  };
  return t;
}

/** The home's part of the look, for home `id`; `kinds`: what its rooms are made of. */
/** `mirror`: what its flat mirrors read to show the room as it is, and you in it (world/roomMirror.ts). */
export function homeLook(id: string, s: HomeSurfaces, kinds: string[], renderer: THREE.WebGLRenderer, mirror?: MirrorUniforms): LookExtra {
  const own = kinds.includes('tile_slab') || kinds.includes('terrazzo');
  const [pars, both, faces] = COUNTRY.some((k) => kinds.includes(k)) ? [`${PARS}${COUNTRY_PARS}`, `${BOTH}${COUNTRY_BOTH}`, `${FACES}${COUNTRY_FACES}`] : [PARS, BOTH, FACES];
  const uniforms: LookExtra['uniforms'] = { hmOak: { value: s.oak }, hmRelief: { value: s.relief } };
  if (own) Object.assign(uniforms, { hmChips: { value: sharedTexture('terrazzo', 'color', renderer, 1) } });
  if (mirror) Object.assign(uniforms, mirror);
  const clock = kinds.includes('clock');
  if (clock) uniforms.hmTime = clockFigures;
  const defines = `#define SUN_INDOORS\n${own ? '#define HM_OWN\n' : ''}${clock ? '#define HM_CLOCK\n' : ''}`;
  return { name: `home ${id}`, pars: `${defines}${pars}${mirror ? GLASS_PARS : ''}`, things: both, shell: `${both}${faces}`, light: `${JOINTS}${mirror ? GLASS : ''}${clock ? TIME : ''}`, uniforms };
}
