import * as THREE from 'three';

/**
 * The hall in party light (toys/party.ts), put into the café's own shaders by toys/hallLight.ts: the lamps down to a glow, in
 * three soft colours that lie over each other and drift; each bulb on the strings a colour of its own; and the mirror ball
 * turning, with what its little mirrors throw round the walls. All of it follows from how long the party has been on, so
 * everyone in the hall sees the same.
 *
 * Nothing flashes: the colours change once in four bars of the music and take seconds over it, a mirror's spot goes round so
 * slowly that a place on the wall has one less than once a second, and no colour is a deep red.
 */

/** The mirror ball on the café's plan (tools/sparrenhof_rooms.py mirror_ball): along the front, over the floor, into the building; how thick; and the rows of mirrors on it, ours finer than the café's own */
export const BALL = [8.6, 2.36, 21.9] as const;
export const RADIUS = 0.2;
export const ROWS = 24;
/** Its mirrors all round in row `i` (from below) */
export const inRow = (i: number): number => Math.max(4, Math.round(2 * ROWS * Math.cos(((i + 0.5) / ROWS - 0.5) * Math.PI)));
/** s it takes to go round once */
export const ROUND = 72;
/** Where the lights hang that shine on it, on the same plan */
const FROM = [[2.6, 2.3, 18.4], [2.6, 2.3, 25.2], [14.5, 2.5, 25.6], [14.5, 2.5, 17.0]] as const;

/** The colours, each as bright as the next: amber, rose, violet, blue, green */
const even = ([r, g, b]: readonly [number, number, number]) => new THREE.Color(r, g, b).multiplyScalar(0.5 / (0.2126 * r + 0.7152 * g + 0.0722 * b));
const INKS = ([[1, 0.52, 0.13], [1, 0.27, 0.4], [0.6, 0.33, 1], [0.16, 0.46, 1], [0.2, 0.85, 0.5]] as const).map(even);
/** What is mixed into them on the people: a lamp's own warm white */
const PLAIN = even([1, 0.86, 0.7]);
/** s a set of them stays (four bars of the music), and takes to become the next */
const STAYS = (4 * 4 * 60) / 126;
const TURNS = 3.2;
/** s the hall takes to become the party's, and to come back */
const IN = 2.6;
const OUT = 3.4;

const f = (v: number) => v.toFixed(4);
const v3 = (p: readonly number[]) => `vec3( ${p.map(f).join(', ')} )`;

/** The shadow of somebody who stands in a lamp's light: the stage's (toys/hallLight.ts) and the church's (toys/churchShade.ts). */
export const PAST = /* glsl */ `
// What one who stands at \`b\` lets by of the light that comes to \`p\` along \`l\`: a head over broad shoulders, softer the further behind.
float hlPast( vec3 p, vec3 l, float far, vec4 b ) {
  vec2 o = p.xz - b.xz;
  float t = clamp( - dot( o, l.xz ) / max( dot( l.xz, l.xz ), 1e-4 ), 0.0, far ), down = b.y - p.y - l.y * t;
  float wide = mix( 0.09, 0.215, smoothstep( 0.2, 0.36, down ) ), soft = 0.012 + 0.07 * t;
  return 1.0 - b.w * ( 1.0 - smoothstep( - soft, soft, length( o + l.xz * t ) - wide ) ) * smoothstep( - soft, soft, down );
}
`;

/** Known before the café's own functions, which ask for it. */
export const PARTY_FIRST = /* glsl */ `
uniform float hlParty; // how far the hall is the party's (0 to 1)
uniform vec2 hlTurn;   // the ball's turn (rad); s of the drift
uniform vec3 hlInk[ 5 ];
vec3 hlWash( vec3 p );
// The light of the café's own lamps, seen at \`p\`: in the party's colours, some of it gone, most close by the lamps (the inks
// halve it; what stood round the lit spots was black until 25 Dec 2026).
vec3 hlDim( vec3 c, vec3 p ) {
  if ( hlParty <= 0.0 ) return c;
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  return mix( c, 1.7 * l / ( 1.0 + 0.2 * l ) * hlWash( p ), hlParty );
}
`;

/** The colours over the room and its bulbs: all there is of it on Low. */
export const PARTY = /* glsl */ `
// Three colours over each other, drifting.
vec3 hlWash( vec3 p ) {
  float a = 0.5 + 0.5 * sin( p.x * 0.62 + p.z * 0.35 + hlTurn.y * 0.21 ), b = 0.5 + 0.5 * sin( p.z * 0.7 - p.x * 0.3 + p.y * 0.55 - hlTurn.y * 0.16 );
  return mix( mix( hlInk[ 0 ], hlInk[ 1 ], smoothstep( 0.1, 0.9, a ) ), hlInk[ 2 ], 0.75 * smoothstep( 0.25, 0.95, b ) );
}
// What glows by itself: the bulbs on the strings and the stage's lamps in a colour each, the others with the hall; not the signs and the switch's own lamp.
vec3 hlGlow( vec3 c, vec3 p ) {
  if ( hlParty <= 0.0 || int( vMade.x + 0.5 ) == K_GLOW_SOFT ) return c;
  float k = fract( floor( ( p.x - 2.4 ) * 0.3226 ) * 0.4 + p.z * 0.33 ) * 5.0;
  int i = int( k ) % 5;
  vec3 own = mix( hlInk[ i ], hlInk[ ( i + 1 ) % 5 ], smoothstep( 0.3, 0.7, fract( k ) ) );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  return mix( c, l * ( p.y > 2.3 ? 0.22 * own : 0.32 * hlWash( p ) ), hlParty );
}
`;

/** A mirror ball in a room, and what of its spots differs with the room. */
export interface MirrorBall {
  /** Its middle on the room's plan, and where the four lights hang that shine on it (m) */
  at: readonly number[];
  from: readonly (readonly number[])[];
  /** m: how wide a spot is as it leaves its mirror, and beyond what its own mirrors lie; how strong */
  wide: number;
  within: number;
  strong: number;
}
/** What it does. */
export const mirrorBall = ({ at, from, wide, within, strong }: MirrorBall): string => /* glsl */ `
const vec3 HL_BALL = ${v3(at)};
const vec3 HL_FROM[ 4 ] = vec3[ 4 ]( ${from.map((p) => v3(new THREE.Vector3(p[0] - at[0], p[1] - at[1], p[2] - at[2]).normalize().toArray())).join(', ')} );
// What the ball's mirrors throw on a face at \`p\` that looks \`n\`: the one mirror that could, for each light on the ball.
vec3 hlSpots( vec3 p, vec3 n ) {
  vec3 v = p - HL_BALL, sum = vec3( 0.0 );
  float far = length( v );
  v /= far;
  float on = - dot( n, v );
  if ( on < 0.02 || far < 0.35 ) return sum;
  for ( int i = 0; i < 4; i ++ ) {
    vec3 l = HL_FROM[ i ], h = normalize( v + l );
    float row = floor( ( asin( clamp( h.y, - 1.0, 1.0 ) ) * 0.31831 + 0.5 ) * ${f(ROWS)} ), lat = ( ( row + 0.5 ) / ${f(ROWS)} - 0.5 ) * 3.14159265;
    float many = max( 4.0, floor( ${f(2 * ROWS)} * cos( lat ) + 0.5 ) ), a = ( atan( h.z, h.x ) - hlTurn.x ) * 0.15915494 * many;
    a = ( floor( a ) + 0.5 ) / many * 6.2831853 + hlTurn.x;
    // No mirror was glued on quite straight, or is as clean as the next.
    vec3 odd = fract( sin( vec3( 12.99, 78.23, 37.72 ) * ( row + 1.0 ) + vec3( 39.35, 11.13, 83.16 ) * mod( floor( ( atan( h.z, h.x ) - hlTurn.x ) * 0.15915494 * many ), many ) ) * 43758.55 ) - 0.5;
    vec3 m = normalize( vec3( cos( lat ) * cos( a ), sin( lat ), cos( lat ) * sin( a ) ) + 0.028 * odd );
    float facing = dot( m, l );
    if ( facing < 0.05 ) continue;
    // How far beside its middle: as wide as the mirror, and wider the further it goes.
    float off = length( cross( v, 2.0 * facing * m - l ) ) * far, wide = ${f(wide)} + 0.0078 * far;
    sum += hlInk[ i ] * facing * ( 0.8 + 0.8 * odd.x ) * ( 1.0 - smoothstep( wide * 0.45, wide, off ) );
  }
  return sum * on * ${f(strong)} * smoothstep( 0.3, 1.5, far ) / ( 1.0 + 0.035 * far * far );
}
// The lights on the ball, seen in one of its mirrors (\`n\`: the way it faces, on screen).
vec3 hlGlint( vec3 n ) {
  if ( hlParty <= 0.0 || int( vMade.x + 0.5 ) != K_MIRROR || distance( vRoom, HL_BALL ) > ${f(within)} ) return vec3( 0.0 );
  vec3 r = ( vec4( reflect( - normalize( vViewPosition ), n ), 0.0 ) * viewMatrix ).xyz, sum = vec3( 0.0 );
  r = vec3( dot( r.xz, spAxes.xy ), r.y, dot( r.xz, spAxes.zw ) );
  for ( int i = 0; i < 4; i ++ ) sum += hlInk[ i ] * pow( max( dot( r, HL_FROM[ i ] ), 0.0 ), 60.0 );
  return sum * 9.0 * hlParty;
}
`;
export const PARTY_BALL = mirrorBall({ at: BALL, from: FROM, wide: 0.018, within: 0.26, strong: 6.6 });

/** The places in the café's shaders (world/cafeRoomsLook.ts), what stands there and what comes in its stead. */
export const PLACES = [
  // The light worked out beforehand, and the spots on top of it.
  ['vec3 light = SP_LAMPS( spRoom ) * a;', 'vec3 light = hlDim( SP_LAMPS( spRoom ) * a, vRoom );'],
  ['light *= 1.0 + spSheen * pow( 1.0 - facing, 3.0 );', 'light *= 1.0 + spSheen * pow( 1.0 - facing, 3.0 );\n  if ( hlParty > 0.0 ) light += hlParty * spGain.x * hlSpots( vRoom, vec3( dot( world_.xz, spAxes.xy ), world_.y, dot( world_.xz, spAxes.zw ) ) );'],
  // The room in what shines: dimmed as the wall is that is seen in it.
  ['return SP_LAMPS_SEEN( room ) * mix( spTap( s, a, q ), spTap( s, a + 1.0, q ), f )', 'return hlDim( SP_LAMPS_SEEN( room ) * mix( spTap( s, a, q ), spTap( s, a + 1.0, q ), f ), p + r * t )'],
  ['totalEmissiveRadiance += spGlow * SP_LAMPS( spRoom ) * RECIPROCAL_PI;', 'totalEmissiveRadiance += ( hlGlow( spGlow, vRoom ) + hlGlint( normal ) ) * SP_LAMPS( spRoom ) * RECIPROCAL_PI;'],
] as const;
/** And on Low, where a thing is drawn as its colour times the light: a little more of it, for want of the ball's spots and the stage's lamps. */
export const PLACES_LOW = [[PLACES[0][0], 'vec3 light = hlDim( SP_LAMPS( spRoom ) * a, vRoom ) * ( 1.0 + 0.15 * hlParty );'], ['light * RECIPROCAL_PI + spGlow * SP_LAMPS( spRoom ) * RECIPROCAL_PI;', 'light * RECIPROCAL_PI + hlGlow( spGlow, vRoom ) * SP_LAMPS( spRoom ) * RECIPROCAL_PI;']] as const;

/** The party's light now. */
export class PartyShade {
  /** How far the hall is the party's (0 to 1), eased */
  k = 0;
  /** The ball's turn (rad) */
  turn = 0;
  private level = 0;
  readonly inks = INKS.map((c) => c.clone());
  readonly uniforms = {
    hlParty: { value: 0 },
    hlTurn: { value: new THREE.Vector2() },
    hlInk: { value: this.inks.map((c) => new THREE.Vector3(c.r, c.g, c.b)) },
  };

  /** A frame of it: `t` s since it began; null: it is over. */
  step(t: number | null, dt: number): void {
    this.level = Math.max(0, Math.min(1, this.level + (t === null ? -dt / OUT : dt / IN)));
    this.k = this.level ** 2 * (3 - 2 * this.level);
    this.uniforms.hlParty.value = this.k;
    if (t === null) t = this.last + dt; // it goes out as it was, still turning
    this.last = t;
    this.turn = ((t / ROUND) * 2 * Math.PI) % (2 * Math.PI);
    this.uniforms.hlTurn.value.set(this.turn, t);
    // One further round the colours, all five at once.
    const n = Math.floor(t / STAYS), over = Math.min(1, (t - n * STAYS) / TURNS);
    const go = n ? over * over * (3 - 2 * over) : 1;
    this.inks.forEach((c, i) => {
      c.lerpColors(INKS[(i + 5 - ((n + 4) % 5)) % 5], INKS[(i + 5 - (n % 5)) % 5], go);
      this.uniforms.hlInk.value[i].set(c.r, c.g, c.b);
    });
  }
  private last = 0;

  /** The colour of a bulb at (u, d), as the shader has it. */
  bulb(u: number, d: number, out: THREE.Color): THREE.Color {
    const f = Math.floor((u - 2.4) * 0.3226) * 0.4 + d * 0.33;
    const k = (f - Math.floor(f)) * 5, i = Math.floor(k) % 5;
    return out.lerpColors(this.inks[i], this.inks[(i + 1) % 5], THREE.MathUtils.smoothstep(k - Math.floor(k), 0.3, 0.7));
  }

  /** The colour over the place (u, y, d) on the café's plan, as the shader has it. */
  wash(u: number, y: number, d: number, out: THREE.Color): THREE.Color {
    const t = this.uniforms.hlTurn.value.y;
    const a = 0.5 + 0.5 * Math.sin(u * 0.62 + d * 0.35 + t * 0.21), b = 0.5 + 0.5 * Math.sin(d * 0.7 - u * 0.3 + y * 0.55 - t * 0.16);
    const { smoothstep } = THREE.MathUtils;
    return out.lerpColors(this.inks[0], this.inks[1], smoothstep(a, 0.1, 0.9)).lerp(this.inks[2], 0.75 * smoothstep(b, 0.25, 0.95));
  }

  /** The same on the people there: milder, so that a face keeps something of its own colour. */
  skin(u: number, y: number, d: number, out: THREE.Color): THREE.Color {
    return this.wash(u, y, d, out).lerp(PLAIN, 0.38);
  }
}
