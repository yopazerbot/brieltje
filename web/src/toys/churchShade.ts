import * as THREE from 'three';
import { mirrorBall, PARTY, PAST } from './partyShade';

/**
 * The church in party light (toys/churchParty.ts), put into its own shaders (world/churchLook.ts) by toys/churchLight.ts. Its
 * lamps and the light of day go out along the nave; the candles stay. In their place: soft colours over the vault, from what
 * its lamps would light there; a lamp at the foot of each pillar, whose colour climbs up it and over the ribs; lamps that turn
 * under the vault, one that follows Jesus and one on the priest, with their shadows; what the mirror ball throws; and a low
 * mist over the floor. The drifting colours, the ball and their safety are the hall's own (toys/partyShade.ts): nothing
 * flashes. What goes up and down in time with the music does so less than once a second and by a quarter.
 *
 * Places are on the church's plan: along it, over the ground it was built on, to the north (m).
 */

/** The mirror ball, when it is down; how thick; the rows of mirrors on it */
export const BALL = [-0.6, 5.0, 0] as const;
export const RADIUS = 0.4;
export const ROWS = 24;
/** Where it hangs before and after: over the vault, out of sight */
export const VAULT = 10.4;

/** The lamps that turn: on the pillars' capitals; then the one that follows Jesus, the priest's and the ball's, on a bar under the arch */
export const LAMPS = [
  [-10.85, 6.0, -4.25], [-10.85, 6.0, 4.25], [-4.05, 6.0, -4.25], [-4.05, 6.0, 4.25], [1.35, 6.4, -4.4], [1.35, 6.4, 4.4],
  [0.75, 8.1, 0.62], [0.75, 8.1, -0.82], [0.75, 8.1, -0.1],
] as const;
export const MOVING = 6;
export const [JESUS, PRIEST, PIN] = [6, 7, 8];
/** Each cone: whole within so many degrees of its middle, nothing left beyond */
export const CONES = LAMPS.map((_, i): readonly [number, number] => (i < MOVING ? [3.6, 8] : i === JESUS ? [6.5, 10.5] : i === PRIEST ? [4.6, 8] : [3, 6]));
/** At the feet of the pillars: along the church, off its middle, the floor's height, which colour */
const FEET = [[-10.85, 4.5, 0.3, 0], [-7.45, 4.5, 0.3, 2], [-4.05, 4.5, 0.3, 3], [-0.65, 4.5, 0.3, 1], [1.6, 7.45, 0.3, 4], [7.25, 7.45, 0.3, 2], [8.9, 2.72, 0.78, 3], [12.6, 2.72, 0.78, 1]] as const;

const f = (v: number) => v.toFixed(4);
const cos = (deg: number) => f(Math.cos(THREE.MathUtils.degToRad(deg)));

/** Known before the church's own functions, which ask for it. */
export const CHURCH_FIRST = /* glsl */ `
uniform float hlParty; // how far the church is the party's (0 to 1)
uniform vec2 hlTurn;   // the ball's turn (rad); s of the drift
uniform vec3 hlInk[ 5 ];
uniform vec4 cpKeep;   // the share of its own light left by the doors and by the altar; where it goes over from one to the other (m along); how strong the party's is
uniform vec4 cpWave;   // where the slow wave through the church is (turns); how much of it there is; the mist; 1: the altar is cleared
vec3 hlWash( vec3 p );
float cpKept( vec3 p ) { return mix( cpKeep.x, cpKeep.y, smoothstep( cpKeep.z - 1.7, cpKeep.z + 1.7, p.x ) ); }
// The sun through the coloured glass goes further down: next to the party's soft colours its stripes on a wall look like a smear.
float cpSun( vec3 p ) { float k = cpKept( p ); return k * sqrt( k ); }
// What the lamps would light at \`p\`, in the party's colours: the vault keeps its shape.
vec3 cpWash( vec3 a, vec3 p ) {
  float l = dot( a, vec3( 0.2126, 0.7152, 0.0722 ) );
  return hlParty * cpKeep.w * 2.0 * l / ( 1.0 + 0.55 * l ) * hlWash( p * 0.62 );
}
`;

/** On every preset: the colours, the pillars, the altar cleared. */
export const CHURCH_PARTY = /* glsl */ `
${PARTY}
const vec4 CP_FEET[ ${FEET.length} ] = vec4[ ${FEET.length} ]( ${FEET.map((p) => `vec4( ${p.map(f).join(', ')} )`).join(', ')} );
// The lamps at the pillars' feet, on a face at \`p\` that looks \`n\`.
vec3 cpFeet( vec3 p, vec3 n ) {
  if ( hlParty <= 0.0 ) return vec3( 0.0 );
  vec3 sum = vec3( 0.0 );
  float side = p.z < 0.0 ? 1.0 : 0.0;
  for ( int i = 0; i < ${FEET.length}; i ++ ) {
    vec4 at = CP_FEET[ i ];
    vec2 o = vec2( p.x - at.x, abs( p.z ) - at.y );
    float h = p.y - at.z, w = 0.2 + 0.24 * max( h, 0.0 ), g = dot( o, o ) / ( w * w );
    if ( g > 5.0 || h < 0.02 ) continue;
    vec3 l = normalize( vec3( - o.x, - h, side > 0.5 ? o.y : - o.y ) );
    float wave = 1.0 - cpWave.y * ( 0.5 + 0.5 * cos( 6.2831853 * ( cpWave.x + at.x * 0.045 ) ) );
    sum += hlInk[ int( at.w + side * 2.0 ) % 5 ] * exp( - g * 1.1 ) * ( 0.3 + 0.7 * max( dot( n, l ), 0.0 ) ) * wave / ( 1.0 + 0.05 * h * h );
  }
  return hlParty * cpKeep.w * 6.5 * sum;
}
// What glows by itself: candles as ever; the lamps go with the rest; the small lights on the decks stay.
vec3 cpGlow( vec3 c, vec3 p ) {
  int k = int( vMade.x + 0.5 );
  if ( k == K_FLAME || k == K_WAX || ( p.x > 8.8 && p.x < 9.8 && abs( p.z ) < 0.7 && p.y < 2.0 && p.y > 1.7 ) ) return c;
  return c * cpKept( p );
}
// What stands on the altar between its candles is put away: nothing of it is part of the joke.
bool cpAway( vec3 p ) { return cpWave.w > 0.5 && p.x > 8.9 && p.x < 9.71 && abs( p.z ) < 0.665 && p.y > 1.746 && p.y < 2.6; }
`;

/** Medium and up: the lamps under the vault and the mist. */
export const CHURCH_LAMPS = /* glsl */ `
#define CP_LAMPS ${LAMPS.length}
uniform vec3 cpUp[ CP_LAMPS ];  // each lamp's light (cd)
uniform vec3 cpTo[ CP_LAMPS ];  // the way it shines
uniform vec3 spAt;             // where the plan's origin is in the world (the church's own, which only its vertices had)
uniform vec4 cpBody[ 2 ];       // Jesus and the priest: where, how high the crown is over the ground (y), how much of them (w)
const vec3 CP_AT[ CP_LAMPS ] = vec3[ CP_LAMPS ]( ${LAMPS.map((p) => `vec3( ${p.map(f).join(', ')} )`).join(', ')} );
const vec2 CP_CONE[ CP_LAMPS ] = vec2[ CP_LAMPS ]( ${CONES.map(([a, b]) => `vec2( ${cos(b)}, ${cos(a)} )`).join(', ')} );
${PAST}
${mirrorBall({ at: BALL, from: [[-10.4, 6.4, -4.2], [-10.4, 6.4, 4.2], [4.4, 7.8, 5.2], [4.4, 7.8, -5.2]], wide: 0.03, within: RADIUS + 0.08, strong: 9 })}
// The walls' colours in the ball: each of its mirrors sees another bit of the church.
vec3 cpSeen( vec3 n ) {
  if ( hlParty <= 0.0 || int( vMade.x + 0.5 ) != K_MIRROR || distance( vRoom, HL_BALL ) > ${f(RADIUS + 0.08)} ) return vec3( 0.0 );
  vec3 r = ( vec4( reflect( - normalize( vViewPosition ), n ), 0.0 ) * viewMatrix ).xyz;
  r = vec3( dot( r.xz, spAxes.xy ), r.y, dot( r.xz, spAxes.zw ) );
  float one = 0.5 + 0.5 * sin( dot( r, vec3( 31.0, 17.0, 23.0 ) ) );
  return hlParty * cpKeep.w * ( 0.5 + 3.4 * one * one ) * hlWash( ( vRoom + r * 5.0 ) * 0.62 );
}
// What comes from lamp \`i\` to \`p\`, and which way that is.
vec3 cpFrom( int i, vec3 p, out vec3 l ) {
  vec3 w = CP_AT[ i ] - p;
  float d = length( w );
  l = w / d;
  float cone = smoothstep( CP_CONE[ i ].x, CP_CONE[ i ].y, dot( - l, cpTo[ i ] ) );
  if ( cone <= 0.0 ) return vec3( 0.0 );
  if ( cpBody[ 0 ].w > 0.0 ) cone *= hlPast( p, l, d, cpBody[ 0 ] );
  if ( cpBody[ 1 ].w > 0.0 ) cone *= hlPast( p, l, d, cpBody[ 1 ] );
  return cpUp[ i ] * cone / max( d * d, 1.0 );
}
// The mist lies on the floor and thins out upwards: how much of it is between the eye and \`p\`, and its colour there.
vec4 cpMist( vec3 p ) {
  vec3 e = cameraPosition - spAt;
  e = vec3( dot( e.xz, spAxes.xy ), e.y, dot( e.xz, spAxes.zw ) );
  float low = 0.3 + 0.48 * smoothstep( 5.9, 7.1, p.x ), a = max( p.y - low, 0.0 ), b = max( e.y - low, 0.0 );
  const float H = 0.17;
  float far = min( length( p - e ), 9.0 ), down = abs( a - b ), thick = down > 0.02 ? H * abs( exp( - a / H ) - exp( - b / H ) ) / down : exp( - a / H );
  vec2 q = p.xz * 0.055;
  float roll = spN( q + vec2( hlTurn.y * 0.011, hlTurn.y * 0.004 ) ) * 0.6 + spN( q * 2.7 - vec2( hlTurn.y * 0.016, 0.0 ) ) * 0.4;
  float much = 1.0 - exp( - far * thick * ( 0.04 + 1.5 * roll * roll ) );
  return vec4( ( 0.05 + 0.3 * hlParty * hlWash( p * 0.62 ) ) * cpKeep.w, min( much, 0.5 ) * cpWave.z );
}
`;

/** A light like three's own, for what is rough and what shines. */
const FINE = /* glsl */ `
float cpPale = 1.0 / ( 1.0 + 0.9 * dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
for ( int i = 0; i < CP_LAMPS; i ++ ) {
  if ( cpUp[ i ].g <= 0.0 ) continue;
  vec3 l, e = cpFrom( i, vRoom, l );
  if ( e.g <= 0.0 ) continue;
  IncidentLight lamp;
  lamp.direction = normalize( ( viewMatrix * vec4( spAxes.x * l.x + spAxes.z * l.z, l.y, spAxes.y * l.x + spAxes.w * l.z, 0.0 ) ).xyz );
  lamp.color = e * cpPale;
  lamp.visible = true;
  RE_Direct( lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#include <lights_fragment_end>`;

const SUN = 'light += chSun( vRoom, chN, spRoom ) + chCandles( vRoom, chN, spRoom );';
const GLOWS = 'spGlow * SP_LAMPS( spRoom ) * RECIPROCAL_PI';
/** The places in the church's shaders (world/cafeRoomsLook.ts, churchLook.ts), what stands there and what comes in its stead; the last is where a piece of the altar's things goes. */
const BOTH = [
  ['vec3 light = SP_LAMPS( spRoom ) * a;', 'vec3 light = cpKept( vRoom ) * SP_LAMPS( spRoom ) * a + cpWash( a, vRoom );'],
  ['light += spDay * b.x + spGain.y * vec3( 1.72, 0.94, 0.34 ) * b.y + spGain.z * vec3( 1.1, 1.0, 0.86 ) * b.z;', 'light += cpKept( vRoom ) * ( spDay * b.x + spGain.z * vec3( 1.1, 1.0, 0.86 ) * b.z ) + spGain.y * vec3( 1.72, 0.94, 0.34 ) * b.y;'],
] as const;
export const CHURCH_PLACES = [
  ...BOTH,
  [SUN, 'light += cpSun( vRoom ) * chSun( vRoom, chN, spRoom ) + chCandles( vRoom, chN, spRoom ) + cpFeet( vRoom, chN );\n    if ( hlParty > 0.0 ) light += hlParty * cpKeep.w * hlSpots( vRoom, chN );'],
  // The room in what shines goes with the walls that are seen in it.
  ['return SP_LAMPS_SEEN( room ) * mix( spTap( s, a, q ), spTap( s, a + 1.0, q ), f ) + spDaySeen *', 'vec3 hit = p + r * t, there = mix( spTap( s, a, q ), spTap( s, a + 1.0, q ), f );\n  return cpKept( hit ) * SP_LAMPS_SEEN( room ) * there + cpWash( there, hit ) * 0.31831 + cpKept( hit ) * spDaySeen *'],
  [`totalEmissiveRadiance += ${GLOWS};`, `totalEmissiveRadiance += ( cpGlow( spGlow, vRoom ) + hlGlint( normal ) + cpSeen( normal ) ) * SP_LAMPS( spRoom ) * RECIPROCAL_PI;`],
  ['#include <lights_fragment_end>', FINE],
  // Of the scene's own real lights nothing: they are for the people here.
  ['reflectedLight.directDiffuse *= 0.3;', 'reflectedLight.directDiffuse *= 0.0;'],
  ['reflectedLight.directSpecular *= 0.3;', 'reflectedLight.directSpecular *= 0.0;'],
  ['#include <opaque_fragment>', '#include <opaque_fragment>\nif ( cpWave.z > 0.0 ) { vec4 mist = cpMist( vRoom ); gl_FragColor.rgb = mix( gl_FragColor.rgb, mist.rgb, mist.a ); }'],
  ['#include <color_fragment>', 'if ( cpAway( vRoom ) ) discard;\n#include <color_fragment>'],
] as const;
/** And on Low, where a thing is drawn as its colour times the light: the colours alone, a little stronger. */
export const CHURCH_PLACES_LOW = [
  [BOTH[0][0], 'vec3 light = cpKept( vRoom ) * SP_LAMPS( spRoom ) * a + 1.5 * cpWash( a, vRoom );'],
  BOTH[1],
  [SUN, 'light += cpSun( vRoom ) * chSun( vRoom, chN, spRoom ) + chCandles( vRoom, chN, spRoom ) + cpFeet( vRoom, chN );'],
  [`+ ${GLOWS};`, `+ cpGlow( spGlow, vRoom ) * SP_LAMPS( spRoom ) * RECIPROCAL_PI;`],
  ['#include <color_fragment>', 'if ( cpAway( vRoom ) ) discard;\n#include <color_fragment>'],
] as const;
