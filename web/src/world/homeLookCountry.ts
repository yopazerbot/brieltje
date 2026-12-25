/**
 * More of what a home's rooms can be made of (world/homeLook.ts), for a house in the country: travertine in slabs of mixed
 * sizes, small cloudy tiles, tiles cut like boards, beams under a white wash, suede, marble with warm veins. Only a home that has
 * one of them in its rooms gets this in its shaders. Drawn from metres along and across the grain (`g`), as in homeLook.ts.
 */
export const COUNTRY = ['travertine', 'tile_cloudy', 'tile_plank', 'washed', 'suede', 'marble_warm'];

// The travertine's slabs on a grid of 20 cm that repeats every 1.6 m: for each square how far it lies from its slab's corner and
// how large that slab is, two bits each. Laid out so that no joint runs on for long and no four corners meet.
const SLABS = [
  144, 145, 144, 145, 16, 17, 80, 81, 148, 149, 148, 149, 64, 64, 84, 85, 152, 153, 152, 153, 68, 68, 144, 145, 0, 144, 145, 96, 97, 98, 148, 149,
  64, 148, 149, 100, 101, 102, 152, 153, 68, 152, 153, 144, 145, 144, 145, 64, 96, 97, 98, 148, 149, 148, 149, 68, 100, 101, 102, 152, 153, 152, 153, 0,
];

export const COUNTRY_PARS = /* glsl */ `
${COUNTRY.map((k) => `#ifndef K_${k.toUpperCase()}\n#define K_${k.toUpperCase()} -1\n#endif`).join('\n')}
const int HM_SLABS[ 64 ] = int[ 64 ]( ${SLABS.join(', ')} );
`;

/** Kinds that things and faces have both. */
export const COUNTRY_BOTH = /* glsl */ `
  else if ( spKind == K_WASHED ) {
    // Rough wood under a thin white wash: its grain and its knots show through, most where the brush went thin.
    float near = 1.0 - smoothstep( 0.0008, 0.006, px ), thin = smoothstep( 0.3, 0.72, spN( g * vec2( 0.31, 1.7 ) + 0.3 ) );
    vec2 cell = floor( g / vec2( 0.53, 0.13 ) );
    float a = spHash( cell ), b = spHash( cell + 17.3 );
    vec2 off = g - ( cell + vec2( 0.2 + 0.6 * a, 0.3 + 0.4 * b ) ) * vec2( 0.53, 0.13 );
    float r = length( off * vec2( 0.62, 1.0 ) ), size = 0.007 + 0.009 * fract( a * 7.7 ), knot = b < 0.62 ? 1.0 - smoothstep( size * 0.7, size, r ) : 0.0;
    // The grain runs round a knot.
    float round_ = b < 0.62 ? 0.02 * exp( - r * r * 900.0 ) * sign( off.y ) : 0.0, across = g.y - round_;
    float grain = spN( vec2( g.x * 0.43, across * 7.0 ) ), fine = spN( vec2( g.x * 1.3, across * 29.0 ) );
    float shows = ( 0.35 + 0.65 * thin ) * ( 0.55 * smoothstep( 0.42, 0.78, grain ) + 0.45 * smoothstep( 0.45, 0.8, fine ) );
    c = mix( c * ( 0.97 + 0.05 * spN( g * 0.7 ) ), c * vec3( 0.74, 0.64, 0.52 ), 0.62 * shows );
    c = mix( c, c * vec3( 0.5, 0.38, 0.28 ), knot * ( 0.45 + 0.35 * thin ) );
    c *= 1.0 - 0.16 * smoothstep( size * 1.5, size, r ) * ( b < 0.62 ? 1.0 : 0.0 );
    spRough -= 0.1 * shows;
    spLean += vec2( 0.0, ( fine - 0.5 ) * 0.34 + ( grain - 0.5 ) * 0.2 ) * near;
  } else if ( spKind == K_SUEDE ) {
    // Suede: its nap lies this way and that, lighter and darker where a hand or a back went over it. Next to no shine.
    float near = 1.0 - smoothstep( 0.0006, 0.003, px ), lies = spN( g * 1.1 + 0.2 * spN( g * 0.6 ) ) * 0.6 + spN( g * 3.3 + 0.4 ) * 0.4;
    c *= 0.72 + 0.52 * smoothstep( 0.26, 0.74, lies );
    c *= 0.95 + 0.1 * spN( g * 23.0 ) * near + 0.05 * ( 1.0 - near );
    c = mix( c, c * vec3( 1.06, 1.0, 0.93 ), lies );
    spLean = spRise( g * 2.7 ) * 0.55 + spRise( g * 37.0 ) * 0.4 * near;
    spSheen = 0.75;
  } else if ( spKind == K_MARBLE_WARM ) {
    // White marble with veins of warm brown and grey: broad ones with a haze beside them, hair-thin ones across.
    vec2 m = vec2( g.x * 0.84 + g.y * 0.54, g.y * 0.84 - g.x * 0.54 );
    float bent = spN( m * 0.57 ), fine = spN( m * 2.1 + bent * 0.4 ), rag = spN( m * 7.3 );
    float a = abs( spN( m * vec2( 0.27, 0.49 ) + bent * 0.31 + fine * 0.035 ) - 0.5 ), b = abs( spN( m * vec2( 0.83, 1.21 ) - bent * 0.37 + fine * 0.05 + 0.3 ) - 0.5 );
    float shown = smoothstep( 0.3, 0.62, spN( m * 0.43 + 0.6 ) );
    float haze = smoothstep( 0.13, 0.0, a ) * shown, broad = smoothstep( 0.034 + 0.02 * rag, 0.004, a ) * shown, thin = smoothstep( 0.011, 0.0, b ) * smoothstep( 0.35, 0.6, fine );
    c *= 0.945 + 0.07 * spN( m * 0.33 ) + 0.03 * ( rag - 0.5 );
    c = mix( c, c * vec3( 0.83, 0.77, 0.70 ), haze * 0.6 );
    c = mix( c, vec3( 0.30, 0.235, 0.18 ), broad * ( 0.3 + 0.35 * rag ) );
    c = mix( c, vec3( 0.36, 0.33, 0.30 ), thin * 0.4 );
    spRough *= 0.8 + 0.45 * spN( g * 1.9 );
  }
`;

/** Floors, walls and ceilings only. */
export const COUNTRY_FACES = /* glsl */ `
  else if ( spKind == K_TRAVERTINE ) {
    // Travertine: laid down in layers, one way in each slab; rows of small holes where the stone was open; pale joints.
    vec2 q = g / 0.2, cell = floor( q ), wrap = mod( cell, 8.0 );
    int e = HM_SLABS[ int( wrap.y ) * 8 + int( wrap.x ) ];
    vec2 foot = cell - vec2( float( e & 3 ), float( ( e >> 2 ) & 3 ) ), size = vec2( float( ( e >> 4 ) & 3 ), float( ( e >> 6 ) & 3 ) ) + 1.0;
    vec2 at = ( q - foot ) * 0.2, in_ = ( q - foot ) / size - 0.5, f = ( 0.5 - abs( in_ ) ) * size * 0.2;
    float one = spHash( foot ), two = fract( one * 7.31 ), three = fract( one * 53.7 ), near = 1.0 - smoothstep( 0.0008, 0.005, px );
    vec2 m = ( two < 0.5 ? at.yx : at ) + vec2( one, three ) * 9.0;
    float cloud = spN( m * 0.8 + 0.3 ), wave = spN( vec2( m.x * 0.7, m.y * 0.9 ) ) * 0.09;
    float band = spN( vec2( m.x * 0.19, m.y * 2.3 + wave ) ), fine = spN( vec2( m.x * 0.8, m.y * 9.0 + wave * 4.0 ) );
    float open_ = smoothstep( 0.66, 0.82, spN( vec2( m.x * 3.7, m.y * 15.0 ) + 0.2 ) ) * smoothstep( 0.5, 0.72, spN( vec2( m.x * 0.6, m.y * 4.1 + wave ) + 0.6 ) );
    c *= mix( 0.9, 1.08, one ) * ( 0.88 + 0.24 * band ) * ( 0.95 + 0.1 * fine ) * ( 0.94 + 0.12 * cloud );
    c = mix( c, c * vec3( 1.04, 1.0, 0.93 ), two );
    c = mix( c, c * vec3( 0.92, 0.84, 0.74 ), smoothstep( 0.62, 0.85, band ) * 0.6 );
    c *= 1.0 - 0.17 * open_;
    float joint = hmLine( min( f.x, f.y ), 0.0022, px );
    c = mix( c, vec3( 0.53, 0.49, 0.42 ), joint * 0.85 );
    spRough = mix( spRough + 0.16 * ( cloud - 0.5 ) + 0.2 * open_, 0.86, joint );
    spLean += vec2( one - 0.5, three - 0.5 ) * 0.008 + sign( in_ ) * ( 1.0 - smoothstep( 0.0022, 0.0056, f ) ) * 0.3 * near + ( spRise( m * 5.3 ) * 0.1 + spRise( vec2( m.x * 3.7, m.y * 15.0 ) + 0.2 ) * open_ * 0.3 ) * near;
  } else if ( spKind == K_TILE_CLOUDY ) {
    // Tiles of 30 cm, cloudy as if poured, no two alike; a darker joint.
    vec2 q = g / 0.3, id = floor( q ), in_ = fract( q ) - 0.5, f = ( 0.5 - abs( in_ ) ) * 0.3;
    float one = spHash( id ), two = fract( one * 7.31 ), near = 1.0 - smoothstep( 0.0008, 0.005, px );
    vec2 m = in_ * 0.3;
    m = ( one < 0.25 ? m : one < 0.5 ? vec2( - m.y, m.x ) : one < 0.75 ? - m : vec2( m.y, - m.x ) ) + vec2( one, two ) * 9.0;
    float a = spN( m * 1.3 + 0.2 * spN( m * 0.9 ) ), b = spN( m * 3.7 + a * 0.3 ), dots = spN( m * 17.0 );
    c *= mix( 0.92, 1.06, two ) * ( 0.76 + 0.36 * a + 0.12 * b ) * ( 1.0 + 0.09 * ( dots - 0.5 ) * near );
    c = mix( c, c * vec3( 1.05, 0.99, 0.9 ), b );
    float joint = hmLine( min( f.x, f.y ), 0.0019, px );
    c = mix( c, vec3( 0.13, 0.12, 0.105 ), joint * 0.85 );
    spRough = mix( spRough * ( 0.8 + 0.45 * b ), 0.88, joint );
    spLean += ( vec2( one, two ) - 0.5 ) * 0.008 + sign( in_ ) * ( 1.0 - smoothstep( 0.0018, 0.005, f ) ) * 0.32 * near + ( spRise( m * 3.7 ) * 0.09 + spRise( m * 17.0 ) * 0.06 ) * near;
  } else if ( spKind == K_TILE_PLANK ) {
    // Tiles cut and printed like boards, 20 x 120 cm, laid from the front to the back: streaks, a knot here and there, thin joints.
    float n = floor( g.x / 0.2 ), to = g.y / 1.2 + fract( n * 0.381966 + 0.17 ) , k = floor( to );
    vec2 in_ = vec2( fract( g.x / 0.2 ), fract( to ) ) - 0.5, f = ( 0.5 - abs( in_ ) ) * vec2( 0.2, 1.2 );
    float one = spHash( vec2( n, k ) ), two = fract( one * 7.31 ), three = fract( one * 53.7 ), near = 1.0 - smoothstep( 0.0008, 0.005, px );
    vec2 m = in_ * vec2( 0.2, 1.2 ) * ( two < 0.5 ? - 1.0 : 1.0 ) + vec2( one, three ) * 9.0; // across, along
    float drift = spN( vec2( m.x * 0.9, m.y * 0.35 ) ) * 0.16;
    float broad = spN( vec2( m.x * 1.7 + drift, m.y * 0.13 ) ), streak = spN( vec2( m.x * 7.0 + drift * 3.0, m.y * 0.31 ) ), hair = spN( vec2( m.x * 26.0, m.y * 0.9 ) );
    vec2 eye = ( in_ - vec2( 0.55 * one - 0.27, 0.7 * three - 0.35 ) ) * vec2( 0.2, 1.2 );
    float knot = two > 0.66 ? exp( - dot( eye * vec2( 1.0, 0.45 ), eye * vec2( 1.0, 0.45 ) ) * 5200.0 ) : 0.0;
    c *= mix( 0.84, 1.13, three ) * ( 0.72 + 0.3 * broad + 0.24 * streak ) * ( 1.0 + 0.12 * ( hair - 0.5 ) * near );
    c = mix( c, c * vec3( 0.93, 0.98, 1.03 ), streak * 0.8 );
    c *= 1.0 - 0.45 * knot;
    float joint = hmLine( min( f.x, f.y ), 0.0011, px );
    c = mix( c, vec3( 0.11, 0.098, 0.085 ), joint * 0.85 );
    spRough = mix( spRough + 0.14 * ( streak - 0.5 ), 0.85, joint );
    spLean += ( vec2( one, two ) - 0.5 ) * 0.005 + sign( in_ ) * ( 1.0 - smoothstep( 0.001, 0.003, f ) ) * 0.3 * near + vec2( ( streak - 0.5 ) * 0.09 + ( hair - 0.5 ) * 0.07, 0.0 ) * near;
  }
`;
