/**
 * What the café on the corner's rooms are made of and the Sparrenhof's are not (tools/corner_cafe_rooms.py FACES): patterned
 * cement tiles with a frieze round them, a floor of light and dark tiles laid aslant, plaster that decades of stoves and
 * cigars have browned, table tops of old marble, lamps of milk glass, net curtains. Pieces of the shaders of world/cafeRoomsLook.ts: each is only there
 * for a café whose file names that kind (`K_…`), so the other cafés' shaders stay as they are.
 *
 * The patterns are drawn from distances, not from a picture: their lines stay sharp up close and melt into the floor's own
 * mean colour far off, without a texture to fetch. Self-made designs in the manner of Belgian cement tiles.
 */

/** Before the shader's own part: the colours of the tiles (as light) and how a shape is laid on another. */
export const TILE_PARS = /* glsl */ `
#ifdef K_TILE_CEMENT
const vec3 CT_CREAM = vec3( 0.597, 0.468, 0.262 ), CT_OX = vec3( 0.205, 0.041, 0.023 ), CT_CHAR = vec3( 0.032, 0.026, 0.023 ), CT_OCHRE = vec3( 0.392, 0.205, 0.048 ), CT_SAGE = vec3( 0.159, 0.188, 0.122 );
// \`col\` where \`d\` is below 0, its edge \`p\` wide.
vec3 ctLay( vec3 c, float d, vec3 col, float p ) { return mix( c, col, 1.0 - smoothstep( - 0.7 * p, 0.7 * p, d ) ); }
// How far \`q\` (along, off its axis) lies outside a lens: its middle, half its length, half its width.
float ctLens( vec2 q, float mid, float half_, float w ) {
  float r = ( half_ * half_ + w * w ) / ( 2.0 * w );
  return length( vec2( q.x - mid, q.y + r - w ) ) - r;
}
#endif
`;

/** The floors and walls: more branches for the shell's list (SHELL), before its last. */
export const TILE_SHELL = /* glsl */ `
  #ifdef K_TILE_CEMENT
  else if ( spKind == K_TILE_CEMENT || spKind == K_TILE_FRIEZE || spKind == K_TILE_CHECK ) {
    bool check = spKind == K_TILE_CHECK;
    vec2 m = check ? vec2( g.x + g.y, g.y - g.x ) * 0.70711 + 40.0 : g;
    vec2 q = m / 0.2, id = floor( q ), in_ = fract( q ) - 0.5, a = abs( in_ );
    float one = spHash( id + 3.7 ), two = spHash( id + 9.1 ), p = px / 0.2;
    // Pressed by hand: no line quite straight, no colour quite the same from tile to tile.
    vec2 shake = ( vec2( spN( g * 2.9 ), spN( g * 2.9 + 0.37 ) ) - 0.5 ) * 0.016;
    float worn = smoothstep( 0.3, 0.72, spN( g * 0.13 + 0.21 ) * 0.7 + spN( g * 0.41 ) * 0.3 ), near = 1.0 - smoothstep( 0.002, 0.012, px );
    if ( spKind == K_TILE_CEMENT ) {
      vec2 b = abs( in_ + shake );
      float lo = min( b.x, b.y ), hi = max( b.x, b.y ), corner = length( b - 0.5 );
      vec2 slant = vec2( b.x + b.y, abs( b.x - b.y ) ) * 0.70711;        // along the tile's diagonal, and off it
      c = CT_CREAM;
      c = ctLay( c, abs( corner - 0.4 ) - 0.055, CT_CHAR, p );           // rings that join over four tiles
      c = ctLay( c, abs( corner - 0.4 ) - 0.022, CT_CREAM, p );
      c = ctLay( c, ctLens( slant, 0.5, 0.17, 0.075 ), CT_OX, p );       // four leaves in each
      c = ctLay( c, corner - 0.055, CT_OCHRE, p );
      c = ctLay( c, ctLens( slant, 0.115, 0.115, 0.055 ), CT_OX, p );    // a small flower between them
      c = ctLay( c, ctLens( vec2( hi, lo ), 0.115, 0.115, 0.045 ), CT_SAGE, p );
      c = ctLay( c, length( b ) - 0.028, CT_CREAM, p );
      c = mix( c, vec3( 0.404, 0.296, 0.168 ), smoothstep( 0.16, 0.5, p ) );
    } else if ( spKind == K_TILE_FRIEZE ) {
      float y = q.y + shake.y, e = min( y, 1.0 - y ), x = ( fract( q.x * 2.0 ) - 0.5 ) * 0.5, d = abs( x + shake.x ) + abs( y - 0.5 );
      c = CT_CREAM;
      c = ctLay( c, e - 0.17, CT_CHAR, p );
      c = ctLay( c, abs( e - 0.215 ) - 0.012, CT_OX, p );
      c = ctLay( c, d - 0.235, CT_CHAR, p );
      c = ctLay( c, d - 0.185, CT_OX, p );
      c = ctLay( c, d - 0.09, CT_CREAM, p );
      c = ctLay( c, d - 0.045, CT_CHAR, p );
      c = mix( c, vec3( 0.293, 0.211, 0.122 ), smoothstep( 0.16, 0.5, p ) );
    } else {
      float dark = mod( id.x + id.y, 2.0 ), cloud = spN( m * 1.1 + one * 6.0 ), v = 1.0 - smoothstep( 0.0, 0.07, abs( spN( m * vec2( 0.9, 1.7 ) + two * 5.0 ) - 0.5 ) );
      vec3 pale = vec3( 0.56, 0.485, 0.34 ) * ( 0.88 + 0.2 * cloud ) * ( 1.0 - 0.13 * v ), deep = vec3( 0.042, 0.039, 0.037 ) * ( 0.8 + 0.5 * cloud ) + 0.045 * v * cloud;
      float edge = ( 0.5 - max( a.x, a.y ) ) / max( p, 1e-4 );
      c = mix( mix( pale, deep, dark ), vec3( 0.27, 0.235, 0.17 ), max( smoothstep( 0.35, 0.9, p ), 0.5 * ( 1.0 - clamp( edge, 0.0, 1.0 ) ) ) );
    }
    c *= ( 0.91 + 0.15 * one ) * ( 0.93 + 0.13 * spN( g * 5.7 ) );
    c = mix( c, c * 0.86 + 0.028, worn * 0.75 );                          // walked pale and dull where everyone passes
    vec2 f = ( 0.5 - a ) * 0.2;
    float half_ = 0.0009, joint = ( 1.0 - smoothstep( half_, half_ + px, min( f.x, f.y ) ) ) * min( 1.0, 2.0 * half_ / px + 0.03 );
    c = mix( c, vec3( 0.075, 0.062, 0.048 ), joint * 0.85 );
    spRough = mix( check ? 0.13 : 0.2, check ? 0.3 : 0.42, worn ) + 0.12 * ( spN( g * 3.3 ) - 0.5 );
    spRough = mix( spRough, 0.8, joint * 0.7 );
    spLean += ( vec2( one, two ) - 0.5 ) * 0.009 + sign( in_ ) * ( 1.0 - smoothstep( 0.0, 0.004, min( f.x, f.y ) ) ) * 0.1 * near;
  }
  #endif
  #ifdef K_PLASTER_SMOKE
  else if ( spKind == K_PLASTER_SMOKE ) {
    // Smoke rises: a wall browns towards its top, in slow clouds (a ceiling, as high all over, was whitened since); a brush's
    // broad strokes that show where light glances off.
    float near = 1.0 - smoothstep( 0.002, 0.012, px ), high = smoothstep( 1.15, 2.8, vRoom.y );
    bool wall = fwidth( vRoom.y ) > 0.02 * px;
    float cloud = spN( g * 0.13 + 0.4 ) * 0.65 + spN( g * 0.45 ) * 0.35;
    c *= mix( vec3( 1.04 ), wall ? vec3( 0.66, 0.59, 0.49 ) : vec3( 0.88, 0.84, 0.77 ), high * ( 0.35 + 0.75 * cloud ) );
    c *= 0.965 + 0.05 * cloud + 0.012 * spN( g * 3.1 );
    spLean = spRise( g * 0.21 ) * 0.3 + ( spRise( g * vec2( 0.9, 2.3 ) ) * 0.35 + spRise( g * 11.0 ) * 0.22 ) * near;
  }
  #endif
`;

/** The things: more branches for that list (THINGS), before its lamps. */
export const OWN_THINGS = /* glsl */ `
  #ifdef K_MARBLE_WORN
  else if ( spKind == K_MARBLE_WORN ) {
    // White marble that glasses have stood on for a century: slow grey clouds, fine veins that fade before they are thinner
    // than a pixel, the gloss gone where hands and cloths went.
    float bent = spN( g * 0.7 + 0.13 ), cloud = spN( g * 0.31 + bent * 0.14 );
    float a = abs( spN( g * 0.5 + bent * 0.24 + 0.3 ) - 0.5 ), b = abs( spN( g.yx * vec2( 1.3, 0.9 ) - bent * 0.35 ) - 0.52 );
    float wa = max( 0.022, px * 9.0 ), wb = max( 0.018, px * 24.0 );
    float vein = ( 1.0 - smoothstep( 0.0, wa, a ) ) * 0.022 / wa + 0.5 * ( 1.0 - smoothstep( 0.0, wb, b ) ) * 0.018 / wb;
    c *= mix( vec3( 1.03, 1.02, 1.0 ), vec3( 0.8, 0.815, 0.83 ), smoothstep( 0.35, 0.8, cloud ) );
    c *= mix( vec3( 1.0 ), vec3( 0.6, 0.61, 0.62 ), vein * ( 0.35 + 0.65 * smoothstep( 0.3, 0.7, bent ) ) );
    c = mix( c, c * vec3( 0.96, 0.88, 0.74 ), 0.35 * smoothstep( 0.55, 0.8, spN( g * 1.9 + 0.6 ) ) );
    spRough += 0.16 * smoothstep( 0.4, 0.75, spN( g * 1.1 + 0.4 ) );
  }
  #endif
  #ifdef K_OPAL
  else if ( spKind == K_OPAL ) {
    // A lamp behind milk glass: brightest where one looks straight into it, a warmer and darker rim that shows its round.
    #ifdef SP_LOW
    spGlow = c * 1.5 * spPower;
    #else
    float face = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
    spGlow = c * mix( vec3( 0.62, 0.45, 0.26 ), vec3( 1.85, 1.77, 1.62 ), pow( face, 0.75 ) ) * spPower;
    #endif
  }
  #endif
`;

/** What is seen through: a net curtain hangs among the glasses. How much of it is thread goes into `spBody`. */
export const OWN_GLASS = /* glsl */ `
#ifdef K_LACE
if ( spKind == K_LACE ) {
  if ( ! gl_FrontFacing ) discard; // each side of the net is there, with a light of its own
  // A net of fine threads with flowers darned into it, a border along its foot; \`g.y\` 0.2 at the hem.
  vec2 g = vGrain;
  float px = max( max( fwidth( g.x ), fwidth( g.y ) ), 1e-5 ), y = g.y - 0.2, solid = step( y, 0.02 );
  spBody = 0.44;
  #ifndef SP_LOW
  vec2 at = vec2( g.x / 0.17, y / 0.15 );
  at.x += 0.5 * mod( floor( at.y ), 2.0 );
  vec2 o = ( fract( at ) - 0.5 ) * vec2( 0.17, 0.15 );
  float r = length( o ), flower = 0.031 * ( 0.72 + 0.28 * cos( atan( o.y, o.x ) * 6.0 ) ) - r, ring = 0.0032 - abs( r - 0.043 );
  vec2 low = vec2( ( fract( g.x / 0.075 ) - 0.5 ) * 0.075, y - 0.052 );
  float border = max( 0.02 - y, max( 0.0035 - abs( y - 0.088 ), 0.024 * ( 0.74 + 0.26 * cos( atan( low.y, low.x ) * 5.0 ) ) - length( low ) ) );
  float soft = max( px, 0.0012 );
  solid = smoothstep( - 0.6 * soft, 0.6 * soft, max( border, y > 0.12 ? max( flower, ring ) : - 1.0 ) );
  // Its threads where they are wide enough to see, else as thin a veil as they make together.
  vec2 cell = abs( fract( g / 0.0042 ) - 0.5 );
  float w = px / 0.0042, thread = smoothstep( 0.39 - w, 0.39 + w, max( cell.x, cell.y ) );
  spBody = mix( thread, spBody, smoothstep( 0.16, 0.4, w ) );
  #endif
  spBody = mix( spBody, 0.88, solid );
  #ifndef SP_LOW
  // Seen aslant, in the sides of its folds, more threads lie behind each other.
  spBody = 1.0 - pow( 1.0 - spBody, 1.0 / max( abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 0.3 ) );
  #endif
  spRough = 1.0;
  diffuseColor.rgb = vTone;
}
#endif
`;

/** And its colour at the end: cloth mirrors nothing. */
export const OWN_GLASS_OUT = /* glsl */ `
#ifdef K_LACE
if ( spKind == K_LACE ) gl_FragColor = vec4( totalDiffuse, spBody );
#endif
`;
