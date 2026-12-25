import type { LookExtra } from './cafeRoomsLook';

/**
 * What the café by the church has that the other cafés' rooms don't (tools/keet_rooms.py FACES): a floor of octagons with
 * small dark squares between them, worn pale from door to door; brown paper with an ogee pattern, smoked darker towards the
 * ceiling; boards that shoes have scrubbed before the bar; upright boards that Low draws where Medium and up have them as
 * geometry, in the front room under old green paint; and mirrors behind the bar in which a lamp is a lamp, not a white ball. Branches for the shaders of
 * world/cafeRoomsLook.ts (its LookExtra), drawn from distances and noise as there: nothing to fetch, sharp up close, melting
 * into their mean colour far off. The places in them are the rooms' own axes (`vRoom`: along the front, up, into the house).
 */

/** Where people walk, 0 to 1: from the street door to the bar's, along the bar and on to the back; round the pool table less. */
const PARS = /* glsl */ `
float ktLine( vec2 p, vec2 a, vec2 b, float w ) {
  vec2 d = b - a;
  float t = clamp( dot( p - a, d ) / dot( d, d ), 0.0, 1.0 ), r = length( p - a - d * t ) / w;
  return exp( - r * r );
}
float ktTrod( vec2 p ) {
  float front = max( ktLine( p, vec2( 1.0, 0.3 ), vec2( 1.05, 7.7 ), 0.42 ), 0.7 * max( ktLine( p, vec2( 1.2, 2.4 ), vec2( 4.6, 2.9 ), 0.5 ), ktLine( p, vec2( 4.9, 3.0 ), vec2( 4.3, 6.2 ), 0.45 ) ) );
  float back = max( ktLine( p, vec2( 1.1, 7.7 ), vec2( 1.75, 9.6 ), 0.45 ), ktLine( p, vec2( 1.75, 9.6 ), vec2( 1.9, 15.2 ), 0.4 ) );
  return clamp( max( max( front, back ), ktLine( p, vec2( 2.5, 8.1 ), vec2( 2.5, 10.6 ), 0.24 ) ), 0.0, 1.0 );
}
`;

const SHELL = /* glsl */ `
  #ifdef K_TILE_OCTAGON
  else if ( spKind == K_TILE_OCTAGON ) {
    vec2 m = g / 0.155, in_ = fract( m ) - 0.5, a = abs( in_ );
    float p = px / 0.155, cut = 1.0 - a.x - a.y, D = 0.27, near = 1.0 - smoothstep( 0.002, 0.012, px );
    bool small = cut < D;
    vec2 id = small ? floor( m + 0.5 ) + 31.7 : floor( m );
    float one = spHash( id ), two = spHash( id + 7.3 ), three = spHash( id + 19.1 );
    float e = ( small ? ( D - cut ) * 0.7071 : min( 0.5 - max( a.x, a.y ), ( cut - D ) * 0.7071 ) ) * 0.155;
    bool grey = c.b > 0.5 * c.r;                                         // the hall's and the toilets': grey with black squares
    vec3 mean = c, square = grey ? vec3( 0.03, 0.032, 0.034 ) : vec3( 0.115, 0.022, 0.014 );
    float trod = grey ? 0.35 : ktTrod( vRoom.xz ), worn = clamp( trod * 0.85 + 0.4 * ( spN( g * 0.23 ) - 0.42 ), 0.0, 1.0 );
    vec3 field = ( c - square * 0.135 ) / 0.83;
    // Fired in small kilns: some paler, some browner; the odd one was replaced once, the odd one is cracked.
    field *= ( 0.86 + 0.26 * one ) * mix( vec3( 1.0 ), vec3( 1.1, 0.95, 0.8 ), two * two );
    field = mix( field, field * vec3( 1.02, 1.12, 1.3 ), step( 0.965, three ) );
    float turn = one * 6.28, crack = abs( dot( in_, vec2( cos( turn ), sin( turn ) ) ) + ( spN( g * 2.1 + two ) - 0.5 ) * 0.22 ) * 0.155;
    field *= 1.0 - 0.6 * step( three, 0.035 ) * ( 1.0 - smoothstep( 0.0006, 0.0006 + px, crack ) ) * near;
    c = small ? square * ( 0.75 + 0.6 * one ) : field;
    c *= 0.94 + 0.12 * spN( g * 4.7 );
    // Trodden: the glaze gone, paler and dull. Along the walls and under the tables half a century of polish and dirt.
    c = mix( c * vec3( 0.84, 0.81, 0.77 ), c * 1.06 + vec3( 0.03, 0.026, 0.018 ), worn );
    float half_ = 0.0011, joint = ( 1.0 - smoothstep( half_, half_ + px, e ) ) * min( 1.0, 2.0 * half_ / px + 0.03 );
    c = mix( c, mix( vec3( 0.05, 0.042, 0.034 ), vec3( 0.13, 0.11, 0.085 ), worn ), joint * 0.9 );
    c = mix( c, mean * mix( 0.86, 1.08, worn ), smoothstep( 0.35, 1.0, p ) );
    spRough = mix( mix( 0.2, 0.46, worn ) + 0.12 * ( spN( g * 2.9 ) - 0.5 ), 0.85, joint * 0.8 );
    spLean += ( vec2( one, two ) - 0.5 ) * 0.011 + ( small ? vec2( 0.0 ) : sign( in_ ) * ( 1.0 - smoothstep( 0.0, 0.005, e ) ) * step( a.yx, a.xy ) * 0.09 * near );
  }
  #endif
  #ifdef K_PAPER_PUB
  else if ( spKind == K_PAPER_PUB ) {
    // Brown paper of between the wars, pasted in strips half a metre wide: a net of ogees, a flower in each with four leaves.
    float strip = floor( g.x / 0.53 ), seam = min( fract( g.x / 0.53 ), 1.0 - fract( g.x / 0.53 ) ) * 0.53, size = 0.8, p = px / size, w = 1.0 - smoothstep( 0.012, 0.05, p );
    vec2 q = vec2( g.x / 0.265, g.y / 0.4 ) / size + vec2( 0.0, 0.004 * spHash( vec2( strip, 2.0 ) ) );
    float x = abs( fract( q.x ) - 0.5 ), bend = 0.25 + 0.25 * cos( 6.28318 * q.y );
    float slope = 1.0 / sqrt( 1.0 + pow2( 1.04 * sin( 6.28318 * q.y ) ) ), band = abs( x - bend ) * 0.265 * slope;
    bool odd = x < bend;                                                    // which of the two nets of ogees this is
    vec2 o = odd ? vec2( ( fract( q.x ) - 0.5 ) * 0.265, ( fract( q.y + 0.5 ) - 0.5 ) * 0.4 ) : vec2( ( fract( q.x + 0.5 ) - 0.5 ) * 0.265, ( fract( q.y ) - 0.5 ) * 0.4 );
    float r = length( o ), t = atan( o.y, o.x ), soft = max( p, 0.001 );
    float flower = 0.036 * ( 0.7 + 0.3 * abs( cos( t * 2.5 ) ) ) - r, heart = 0.011 - r;
    vec2 l = vec2( abs( o.x ), abs( o.y ) - 0.075 );
    float leaf_ = 0.012 - length( vec2( l.x - 0.02 - l.y * 0.5, l.y * 0.36 ) ), stem = 0.0016 - abs( o.x ) - 10.0 * max( 0.0, abs( o.y ) - 0.13 );
    #define KT_ON( d ) smoothstep( - 0.6 * soft, 0.6 * soft, d )
    vec3 ground = c * vec3( 1.13, 1.13, 1.12 );
    c = mix( ground, c * vec3( 0.68, 0.6, 0.5 ), KT_ON( 0.0065 - band ) * 0.62 );
    c = mix( c, ground * 1.06, KT_ON( 0.0022 - band ) * 0.6 );
    c = mix( c, ground * vec3( 0.55, 0.56, 0.42 ), max( KT_ON( leaf_ ), KT_ON( stem ) ) * 0.6 );
    c = mix( c, ground * vec3( 0.68, 0.44, 0.33 ), KT_ON( flower ) * 0.55 );
    c = mix( c, ground * vec3( 1.08, 0.94, 0.62 ), KT_ON( heart ) * 0.7 );
    c = mix( ground * vec3( 0.915, 0.905, 0.895 ), c, w );
    // Smoke and hands: darker towards the ceiling and in slow clouds; each strip aged its own way; a lifted edge here and there.
    float high = smoothstep( 1.4, 2.6, vRoom.y ), cloud = spN( g * 0.13 + 0.4 ) * 0.65 + spN( g * 0.45 ) * 0.35;
    c *= mix( vec3( 1.05 ), vec3( 0.72, 0.65, 0.55 ), high * ( 0.4 + 0.7 * cloud ) ) * ( 0.965 + 0.06 * spHash( vec2( strip, 5.0 ) ) );
    c *= 1.0 - 0.32 * ( 1.0 - smoothstep( 0.0008, 0.0008 + px, seam ) ) * min( 1.0, 0.0016 / px ) * ( 0.4 + 0.6 * step( 0.5, spN( g * vec2( 0.3, 0.9 ) ) ) );
    spLean = spRise( g * 0.23 ) * 0.22 + spRise( g * 9.0 ) * 0.14 * w;
    spLean.x += ( fract( g.x / 0.53 ) < 0.5 ? 1.0 : - 1.0 ) * ( 1.0 - smoothstep( 0.0, 0.006, seam ) ) * 0.16 * w;
  }
  #endif
  #ifdef K_BOARDS_PUB
  else if ( spKind == K_BOARDS_PUB ) {
    // The bar room's floor: broad boards the long way, nailed down, dark with oil where nobody stands and scrubbed pale before the bar.
    float along = g.y, across = g.x, b = across / 0.172, n = floor( b ), e = ( fract( b ) - 0.5 ) * 0.172, d = 0.086 - abs( e ), pa = max( fwidth( across ), 1e-5 );
    float run = along / 3.1 + spHash( vec2( n, 3.0 ) ), id = spHash( vec2( n, floor( run ) ) ), near = 1.0 - smoothstep( 0.002, 0.01, px );
    float gap = 0.0009 + 0.0016 * spHash( vec2( n, 9.0 ) ), groove = ( 1.0 - smoothstep( gap, gap + pa * 1.4, d ) ) * min( 1.0, 2.0 * gap / pa + 0.08 );
    float end_ = min( fract( run ), 1.0 - fract( run ) ) * 3.1;
    groove = max( groove, ( 1.0 - smoothstep( 0.0012, 0.0012 + max( fwidth( along ), 1e-5 ) * 1.4, end_ ) ) * min( 1.0, 0.0024 / pa ) );
    c = spWood( c, along, across, id, spRough, spLean.y );
    float worn = clamp( ktTrod( vRoom.xz ) * 1.05 + 0.5 * ( spN( g * vec2( 0.4, 0.17 ) ) - 0.45 ), 0.0, 1.0 );
    c = mix( c * vec3( 0.72, 0.67, 0.62 ), c * vec3( 1.52, 1.46, 1.38 ), worn );
    // Two nails a board on every joist, the wood about them black of rust.
    vec2 nail = vec2( abs( e ) - 0.055, ( fract( along / 0.62 + 0.3 ) - 0.5 ) * 0.62 );
    float rn = length( nail );
    c *= 1.0 - ( 0.75 * ( 1.0 - smoothstep( 0.0032, 0.0032 + px, rn ) ) + 0.25 * ( 1.0 - smoothstep( 0.002, 0.014, rn ) ) ) * near;
    spRough = mix( spRough * 0.8, spRough + 0.2, worn ) + 0.3 * groove;
    // Trodden hollow between the knots: the light runs over it in waves.
    spLean += ( spRise( g * vec2( 1.7, 0.5 ) ) * 0.5 + vec2( e * 1.1, ( id - 0.5 ) * 0.014 ) ) * near;
    c *= 1.0 - 0.8 * groove;
  }
  #endif
`;

const THINGS = /* glsl */ `
  #ifdef K_PLANKS
  else if ( spKind == K_PLANKS ) {
    // Low's boards along the walls (\`g.y\` across them): a groove between each two.
    float b = g.y / 0.118, pa = max( fwidth( g.y ), 1e-5 ), d = ( 0.5 - abs( fract( b ) - 0.5 ) ) * 0.118;
    c *= 0.88 + 0.26 * spHash( vec2( floor( b ), 3.0 ) );
    c *= 1.0 - 0.62 * ( 1.0 - smoothstep( 0.003, 0.003 + pa, d ) ) * min( 1.0, 0.007 / pa + 0.12 );
  }
  #endif
  #ifdef K_PAINT_OLD
  else if ( spKind == K_PAINT_OLD ) {
    // Oil paint over oil paint on the boards of the front room, brushed up and down (\`g.x\`). Worn where people touch it: along
    // the rail, at shoe height, in the corners, beside the doors, behind the chairs at the window. There an older coat of pale
    // green comes through it, and bare grey wood in the middle (both cold by themselves: the lamps make them brown enough).
    vec2 from = min( abs( vRoom.xz - vec2( 0.30, 0.30 ) ), abs( vRoom.xz - vec2( 5.43, 7.55 ) ) );
    float near = 1.0 - smoothstep( 0.001, 0.007, px ), cloud = spN( g * vec2( 0.7, 1.9 ) ), up = vRoom.y;
    float shoe = smoothstep( 0.12, 0.2, up ) * ( 1.0 - smoothstep( 0.2, 0.46, up ) ), rail = smoothstep( 1.17, 1.32, up );
    float corner = ( 1.0 - smoothstep( 0.03, 0.2, max( from.x, from.y ) ) ) * smoothstep( 0.4, 0.8, up );
    float door = from.y < 0.1 ? 1.0 - smoothstep( 0.55, 0.74, abs( vRoom.x - 1.0 ) ) : 0.0;
    float chair = from.y < 0.1 && vRoom.z < 1.0 ? ( 1.0 - smoothstep( 0.04, 0.12, abs( up - 0.87 ) ) ) * smoothstep( 1.65, 1.95, vRoom.x ) : 0.0;
    float touch = max( max( 0.85 * shoe, 0.8 * rail ), max( 0.75 * corner, max( 0.9 * door * smoothstep( 0.3, 0.9, up ), chair ) ) );
    float worn = 0.62 * spN( g * vec2( 0.9, 4.3 ) ) + 0.38 * spN( g * vec2( 3.7, 17.0 ) ) + 0.31 * touch - 0.05;
    float coat = smoothstep( 0.745, 0.765, worn ), wood = smoothstep( 0.79, 0.82, worn );
    c *= 0.91 + 0.16 * cloud;
    c = mix( c, c * vec3( 1.14, 1.07, 0.98 ) + 0.006, touch * 0.6 );
    c = mix( c, vec3( 0.142, 0.19, 0.165 ), 0.75 * coat );
    c = mix( c, vec3( 0.082, 0.1, 0.112 ) * ( 0.75 + 0.5 * spN( vec2( g.x * 1.1, g.y * 23.0 ) ) ), 0.9 * wood );
    spLean.y += ( spN( vec2( g.x * 1.3, g.y * 27.0 ) ) - 0.5 ) * 0.09 * near;
    spRough += 0.2 * ( cloud - 0.5 ) + 0.1 * touch + 0.2 * coat;
  }
  #endif
  #ifdef K_SHADE_WOVEN
  else if ( spKind == K_SHADE_WOVEN ) {
    // Cloth on wire ribs with a bulb behind it (\`g\`: ribs passed, 0 at its rim to 1 at its top): brightest and palest where one
    // looks through it at the bulb, darker to the rim, the top and its sides; the ribs dark in it, the weave from close by.
    float rib = 0.5 - abs( fract( g.x ) - 0.5 ), from = ( g.y - 0.3 ) / 0.38, seen = 0.6;
    #ifdef STANDARD
    seen = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
    #endif
    float heart = exp( - from * from ), hot = heart * seen * seen;
    vec3 lit = mix( c, sqrt( c ) * vec3( 0.9, 0.66, 0.4 ), 0.42 * hot ) * ( 0.3 + 0.5 * heart + 1.5 * hot );
    #ifndef SP_LOW
    float m = max( length( fwidth( vRoom ) ), 1e-5 ), wide = fwidth( g.x );
    lit *= 1.0 - 0.6 * ( 1.0 - smoothstep( 0.012, 0.012 + wide + 0.012, rib ) ) - 0.16 * ( 1.0 - smoothstep( 0.0, 0.16, rib ) );
    vec2 q = vec2( g.x * 150.0, vRoom.y * 830.0 );
    float thread = sin( q.x * 6.283 ) * sin( q.y * 6.283 ), slub = spN( vec2( g.x * 0.37, vRoom.y * 11.0 ) ) - 0.5;
    lit *= 1.0 + 0.24 * thread * ( 1.0 - smoothstep( 0.0003, 0.0009, m ) ) + 0.34 * slub * ( 1.0 - smoothstep( 0.002, 0.008, m ) );
    #endif
    spGlow = lit * spPower;
    c *= 0.8;
  }
  #endif
  #ifdef K_MIRROR_DIM
  else if ( spKind == K_MIRROR_DIM ) {
    // Behind the bar: silvered glass gone grey and spotted, smoke of years on it.
    float spots = smoothstep( 0.62, 0.8, spN( g * 1.3 ) ) * smoothstep( 0.4, 0.75, spN( g * 5.1 + 0.3 ) );
    c *= ( 0.8 + 0.2 * smoothstep( 0.2, 0.7, spN( g * 0.6 ) ) ) * ( 1.0 - 0.5 * spots );
    spRough += 0.05 * spN( g * 0.9 + 0.7 ) + 0.2 * spots;
  }
  #endif
`;

/**
 * After the light: in the mirrors behind the bar a lamp shines no more than twice as bright as what it lights; and the torch
 * on your gun is a small light in any mirror here, no white ball whose glow lies over the barkeeper.
 */
const LIGHT = /* glsl */ `
#ifdef K_MIRROR_DIM
if ( spKind == K_MIRROR_DIM ) {
  float most = max( radiance.r, max( radiance.g, radiance.b ) ), knee = 0.55;
  if ( most > knee ) radiance *= ( knee + ( most - knee ) / ( 1.0 + ( most - knee ) * 1.4 ) ) / most;
}
if ( spKind == K_MIRROR || spKind == K_MIRROR_DIM ) {
  vec3 beam = 0.02 * reflectedLight.directSpecular;
  reflectedLight.directSpecular = beam / ( 1.0 + beam );
}
#endif
`;

export const KEET_LOOK: LookExtra = { name: 'keet', pars: PARS, things: THINGS, shell: SHELL, light: LIGHT, gains: { lamps: 1.4, flames: 1.25, bounce: 1.4, sky: 2.3 }, uniforms: {}, draped: 0.27 };
