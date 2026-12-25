import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clearGlass } from './glassLook';
import { groundNoise } from './groundNoise';
import { houseLight } from './houseLight';
import type { LampSpot } from './lampLight';
import { leavesLeft } from './leafFall';
import { dayNow, leafYear, seasonOn } from './season';
import { snowy } from './snowCover';
import { softCut } from './softCut';
import { STONES_GLSL } from './stones';
import { SHADOW_LAYER } from './tiles';

/**
 * The fine pieces round a hand-made house, for computers (Medium and up; tools/friends_house_fine.py and
 * tools/molenhoek_home_fine.py): garden furniture of woven cord, teak and cushions, lamps, a log rack, trees in pots, glass
 * balustrades, the roof's edges tile by tile, dead leaves on the lawn once they have fallen, and lights in the weeks round
 * Christmas. They take the place of the plain shapes in the house's own model (its `vh_plain_small`), which Low, phones and
 * whoever stands further off keep. What is carved on a door's leaf (`hf_leaf_<door>`) hangs on that leaf and turns or lifts
 * with it. Fetched when you come near (world/fineParts.ts).
 *
 * One mesh for all that is solid: each corner names a row of a palette (colour, kind, roughness, metalness), and the kind says
 * what the shader draws on it from metres along and across the grain (wood, cloth, cord, stone, rust, bark, cut logs, solar
 * cells, the dark behind slats). So a chair of thirty cords and the wall behind it cost one draw, and no picture is fetched. A
 * second number a corner, where the file has one, is the share of the open sky's light that comes there (tools/house_light.py
 * lay_shade).
 *
 * A house with clear glass has what is behind it in the file too (the house on the field side, tools/field_house_fine.py: its
 * drawn curtains before bare rooms): `hf_rooms` the rooms' walls, `hf_inside` what stands where the sun comes in, `hf_within` the
 * rest, which throws no shadow, `hf_xmas_in` what comes round Christmas. The same look, no snow, and sun only as far as a shadow
 * map says where it comes in.
 */

/** Drawn within this many metres of the house's middle. */
const NEAR = 85;
/** Metres in a texture place of 1 (tools/glb_out.py TEX_SPAN). */
const SPAN = 32;
/** The kinds, in the file's own order (its extras). */
type Row = [colour: string, kind: number, rough: number, metal: number];
/** The glass, where the file says so: how much it mirrors straight on, how much of what is behind it it swallows, its tint. */
type Pane = [mirror: number, tint: number, colour: string];

/** The number a kind has in the file, for the shaders. */
const defines = (kinds: string[]) => kinds.map((k, i) => `#define HF_${k.toUpperCase()} ${i}`).join('\n');
const VERT_PARS = (rows: number, kinds: string[]) => /* glsl */ `
${defines(kinds)}
#ifdef HF_OPEN
attribute vec2 made; varying float vHfOpen;
#else
attribute float made;
#endif
uniform vec4 hfTone[ ${rows} ]; uniform vec2 hfMade[ ${rows} ];
varying vec2 vHfG; varying vec3 vHfAt; flat varying vec4 vHfTone; flat varying vec2 vHfMade; varying float vHfOver;`;
const VERT = /* glsl */ `
#ifdef HF_OPEN
vHfOpen = made.y; int hfRow = int( made.x * 255.0 + 0.5 );
#else
int hfRow = int( made * 255.0 + 0.5 );
#endif
vHfG = uv * ${SPAN.toFixed(1)}; vHfTone = hfTone[ hfRow ]; vHfMade = hfMade[ hfRow ];
vHfAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vHfOver = 0.0;
#ifdef HF_GAP
// The dark wall behind upright slats: where the dark between two of them gets too narrow for the picture it comes forward over them.
if ( int( vHfTone.a + 0.5 ) == HF_GAP ) {
  float hfFar = max( distance( cameraPosition, vHfAt ), 0.01 );
  float hfCos = abs( dot( normalize( cameraPosition.xz - vHfAt.xz + 1e-4 ), normalize( mat3( modelMatrix ) * normal ).xz ) );
  // What one sees of the 23 mm between them past the slats' own 24 mm, as an angle: under two or three pixels it breaks up.
  float hfSeen = max( 0.0, 0.023 * hfCos - 0.024 * sqrt( max( 0.0, 1.0 - hfCos * hfCos ) ) ) / hfFar;
  vHfOver = smoothstep( 4.0, 7.0, hfFar ) * ( 1.0 - smoothstep( 0.0009, 0.002, hfSeen ) );
  transformed += normal * 0.034 * vHfOver / vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) ); // metres, whatever the file counts in
}
#endif`;

const PARS = (kinds: string[]) => /* glsl */ `
${defines(kinds)}
#ifdef HF_OPEN
varying float vHfOpen;
#endif
varying vec2 vHfG; varying vec3 vHfAt; flat varying vec4 vHfTone; flat varying vec2 vHfMade; varying float vHfOver;
uniform sampler2D hfNoise; uniform float hfNight; uniform float hfTime;
float hfN( vec2 p ) { return texture2D( hfNoise, p ).r; }
vec2 hfRise( vec2 p ) { float a = hfN( p ); return vec2( hfN( p + vec2( 0.008, 0.0 ) ), hfN( p + vec2( 0.0, 0.008 ) ) ) - a; }
float hfHash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
// A face leaning: how steep it stands along its grain and across it.
vec3 hfTilt( vec3 n, vec2 lean ) {
  vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
  vec2 s0 = dFdx( vHfG ), s1 = dFdy( vHfG );
  vec3 c1 = cross( q1, n ), c0 = cross( n, q0 );
  vec3 a = c1 * s0.x + c0 * s1.x, b = c1 * s0.y + c0 * s1.y;
  float d = max( dot( a, a ), dot( b, b ) );
  return d == 0.0 ? n : normalize( n - ( a * lean.x + b * lean.y ) * inversesqrt( d ) );
}
${kinds.includes('pebble') ? STONES_GLSL : ''}
`;

/** Colour, roughness and relief by kind. */
const LOOK = /* glsl */ `
int hfKind = int( vHfTone.a + 0.5 );
float hfRough = vHfMade.x, hfMetal = vHfMade.y, hfEdge = 1.0;
vec2 hfLean = vec2( 0.0 );
vec3 hfGlow = vec3( 0.0 );
{
  vec2 g = vHfG;
  vec3 c = vHfTone.rgb;
  float px = max( max( fwidth( g.x ), fwidth( g.y ) ), 1e-5 );
  if ( hfKind == HF_PLAIN ) {
    float dust = hfN( g * 0.9 );
    c *= 0.94 + 0.1 * dust;
    hfRough *= 0.85 + 0.35 * dust;
  } else if ( hfKind == HF_WOOD ) {
    // Teak that has been out for some summers: its grain, greyer where the rain stands, pores from close by.
    float near = 1.0 - smoothstep( 0.003, 0.016, px ), id = hfHash( floor( vHfAt.xz * 7.0 ) );
    float slow = hfN( vec2( g.x * 0.22, g.y * 1.7 ) ), rings = 0.5 + 0.5 * sin( g.y * 105.0 + slow * 13.0 + g.x * 0.6 );
    float fine = hfN( vec2( g.x * 0.9, g.y * 21.0 ) ), pore = smoothstep( 0.55, 0.85, hfN( vec2( g.x * 3.3, g.y * 71.0 ) ) ) * near;
    c *= mix( 1.0, ( 0.8 + 0.36 * mix( rings, slow, 0.5 ) ) * ( 0.82 + 0.34 * fine ), 0.35 + 0.65 * near );
    c = mix( c, vec3( dot( c, vec3( 0.34, 0.4, 0.26 ) ) ), 0.4 * hfN( g * 0.37 + 0.2 ) );
    c *= 1.0 - 0.34 * pore;
    hfRough += 0.12 * ( fine - 0.5 );
    hfLean = vec2( 0.0, ( fine - 0.5 ) * 0.22 * near );
    hfEdge = 0.45;
  } else if ( hfKind == HF_CLOTH ) {
    float near = 1.0 - smoothstep( 0.0006, 0.0024, px );
    c *= 0.9 + 0.14 * hfN( g * 1.6 ) + 0.13 * sin( g.x * 1900.0 ) * sin( g.y * 1900.0 ) * near;
    hfLean = hfRise( g * 2.0 ) * 0.8 + hfRise( g * 0.9 + 0.3 ) * 0.5;
    hfEdge = 0.12;
  } else if ( hfKind == HF_ROPE ) {
    // Cord of three strands: they run slantwise round it.
    float near = 1.0 - smoothstep( 0.0012, 0.005, px ), twist = fract( ( g.x + g.y * 1.6 ) / 0.0085 ) - 0.5;
    c *= mix( 0.86, 0.62 + 0.6 * ( 1.0 - 3.4 * twist * twist ), near ) * ( 0.9 + 0.2 * hfN( g * 2.1 ) );
    hfLean = vec2( twist * 1.3, twist * 0.8 ) * near;
    hfEdge = 0.15;
  } else if ( hfKind == HF_STONE ) {
    float near = 1.0 - smoothstep( 0.001, 0.006, px ), pit = smoothstep( 0.86, 0.94, hfN( g * 5.3 ) ) * near;
    c *= ( 0.84 + 0.28 * hfN( g * 0.6 ) ) * ( 0.94 + 0.12 * hfN( g * 3.1 ) ) * ( 0.96 + 0.08 * hfN( g * 17.0 ) ) * ( 1.0 - 0.4 * pit );
    hfLean = hfRise( g * 9.0 ) * 0.4 * near;
    hfEdge = 0.4;
  } else if ( hfKind == HF_RUST ) {
    float big = hfN( g * 0.8 ), mid = hfN( g * 3.7 + 0.2 ), fine = hfN( g * 15.0 );
    c = mix( c * vec3( 0.62, 0.52, 0.5 ), c * vec3( 1.28, 1.12, 0.92 ), smoothstep( 0.25, 0.8, 0.5 * big + 0.35 * mid + 0.15 * fine ) );
    c *= 0.86 + 0.24 * fine;
    hfLean = hfRise( g * 11.0 ) * 0.5 * ( 1.0 - smoothstep( 0.001, 0.006, px ) );
    hfEdge = 0.25;
  } else if ( hfKind == HF_BARK ) {
    float near = 1.0 - smoothstep( 0.002, 0.01, px ), ridge = hfN( vec2( g.x * 1.3, g.y * 7.0 ) ), crack = hfN( vec2( g.x * 4.1, g.y * 19.0 ) );
    c *= 0.5 + 0.55 * ridge + 0.3 * crack;
    hfLean = vec2( 0.0, ( ridge - 0.5 ) * 0.9 * near );
    hfEdge = 0.12;
  } else if ( hfKind == HF_RINGS ) {
    // A cut log's end: rings round its heart, a crack or two, darker towards the bark.
    float r = length( g ), a = atan( g.y, g.x ), id = hfHash( floor( vHfAt.xy * 9.0 ) + floor( vHfAt.z * 9.0 ) );
    float near = 1.0 - smoothstep( 0.0015, 0.007, px );
    float ring = 0.5 + 0.5 * sin( ( r + 0.006 * hfN( vec2( a * 0.4, id ) ) ) * 1500.0 );
    float crack = smoothstep( 0.05, 0.0, abs( fract( a * 0.159 + id ) - 0.5 ) * r * 60.0 - 0.02 ) * smoothstep( 0.0, 0.02, r );
    c *= ( 0.72 + 0.4 * id ) * mix( 0.93, 0.82 + 0.24 * ring, near ) * ( 1.0 - 0.45 * crack * near ) * ( 1.0 - 0.3 * smoothstep( 0.03, 0.07, r ) );
    c = mix( c, c * vec3( 1.1, 0.95, 0.78 ), id );
    hfEdge = 0.15;
  } else if ( hfKind == HF_LEAF ) {
    #ifdef HF_CUT
    // One leaf, its outline cut out of a flat strip as tools/sparrenhof_kit.py lays it.
    float s = clamp( g.x * 10.0, 0.0, 1.0 ), across = abs( g.y - 1.0 ) * 20.0;
    float shape = pow( max( sin( 3.14159 * pow( s, 0.62 ) ), 0.0 ), 0.75 );
    diffuseColor.a = 0.5 + ( shape - across ) * 1.2;
    c = mix( c, c * vec3( 1.5, 1.4, 1.15 ), 0.6 * ( 1.0 - smoothstep( 0.02, 0.07, across ) ) );
    #endif
    c *= 0.7 + 0.62 * hfHash( floor( vHfAt.xz * 41.0 ) + floor( vHfAt.y * 41.0 ) );
    hfEdge = 0.3;
  } else if ( hfKind == HF_FIR ) {
    #ifdef HF_CUT
    float plume = step( 1.5, g.y ), across = clamp( abs( g.y - 1.0 - plume ) / 0.1, 0.0, 1.0 );
    float k = ( g.x - across * ( 0.011 + plume * 0.05 ) ) / 0.0021, thick = 0.36 - 0.24 * across, seen = fwidth( k );
    diffuseColor.a = mix( 0.5 + ( thick - abs( fract( k ) - 0.5 ) ) * 1.6, 0.42 + 0.5 * ( 1.0 - across ) - 0.45 * abs( hfN( vec2( g.x * 3.7, across * 0.3 ) ) - 0.4 ), smoothstep( 0.35, 0.8, seen ) );
    c *= ( 0.75 + 0.5 * hfHash( vec2( floor( k ), plume ) ) ) * ( 0.75 + 0.5 * across );
    #endif
    hfEdge = 0.12;
  #ifdef HF_LITTER
  } else if ( hfKind == HF_LITTER ) {
    // Small dead leaves strewn over a flat sheet: at most one starts in each square of 3.4 cm, turned its own way; where two
    // meet, one lies on the other. Its last number says how many squares have one.
    float many = hfMetal * smoothstep( 0.12, 0.62, hfN( g * 0.31 ) ) * 1.3;
    hfMetal = 0.0;
    #ifdef HF_CUT
    vec2 at = g / 0.034, mid = floor( at );
    float top = -1.0, held = 0.0;
    for ( int i = 0; i < 9; i ++ ) {
      vec2 id = mid + vec2( float( i % 3 ) - 1.0, float( i / 3 ) - 1.0 );
      float a = hfHash( id ), b = hfHash( id + 17.3 ), e = hfHash( id + 41.9 );
      if ( a >= many ) continue; // none where both are nothing: nothing over nothing gave a broken pixel, a white glow over the lawn
      vec2 q = at - id - vec2( 0.15 + 0.7 * b, 0.15 + 0.7 * e );
      float w = 6.2832 * fract( ( b + e ) * 7.3 ), len = 0.34 + 0.34 * fract( b * 13.7 );
      q = vec2( q.x * cos( w ) + q.y * sin( w ), q.y * cos( w ) - q.x * sin( w ) ) / len;
      float s = clamp( 0.5 + 0.5 * q.x, 0.0, 1.0 ), shape = pow( max( sin( 3.14159 * pow( s, 0.62 ) ), 0.0 ), 0.75 ) * ( 0.42 + 0.2 * e );
      float k = 0.5 + ( shape - abs( q.y + 0.12 * q.x * q.x ) ) * len * 0.034 / max( px, 1e-4 );
      if ( k > 0.5 && b > top ) {
        top = b;
        c = vHfTone.rgb * mix( vec3( 0.5, 0.46, 0.44 ), vec3( 1.75, 1.7, 1.6 ), e * e ) * ( 1.0 - 0.35 * smoothstep( 0.05, 0.0, abs( q.y + 0.12 * q.x * q.x ) ) );
        hfLean = vec2( cos( w ), sin( w ) ) * ( 0.25 + 0.5 * a / many ) * ( b > 0.5 ? 1.0 : -1.0 );
      }
      held = max( held, k );
    }
    // From afar the leaves are smaller than a pixel: an even share of it.
    float afar = smoothstep( 0.009, 0.022, px );
    c = mix( c, vHfTone.rgb, afar );
    hfLean *= 1.0 - afar;
    diffuseColor.a = mix( min( held, 1.0 ), 0.5 + ( many * 0.55 - 0.5 ) * 0.02, afar );
    #endif
    hfEdge = 0.2;
  #endif
  #ifdef HF_PEBBLE
  } else if ( hfKind == HF_PEBBLE ) {
    // Concrete with its pebbles washed bare: brown ones, dark ones, white ones, close together.
    vec4 s = stoneAt( g / 0.0115 );
    float a = s.z, b = fract( a * 57.31 ), near = 1.0 - smoothstep( 0.003, 0.010, px );
    vec3 one = a < 0.32 ? vec3( 1.25, 0.95, 0.60 ) : a < 0.55 ? vec3( 0.40, 0.31, 0.22 ) : a < 0.82 ? vec3( 1.9, 1.75, 1.5 ) : vec3( 0.85, 0.80, 0.72 );
    c *= mix( vec3( 1.0 ), one * ( 0.75 + 0.5 * b ) * mix( 0.35, 1.0, smoothstep( 0.02, 0.28, s.w ) ), near );
    hfLean = s.xy * 1.5 * smoothstep( 0.6, 0.0, s.w ) * near;
    hfEdge = 0.5;
  #endif
  } else if ( hfKind == HF_PANEL ) {
    // Solar cells: a grid of thin pale lines, the cells' cut corners.
    vec2 cell = vec2( 0.166 ), q = g / cell, f = ( 0.5 - abs( fract( q ) - 0.5 ) ) * cell;
    float line = 1.0 - smoothstep( 0.0012, 0.0012 + px * 1.5, min( f.x, f.y ) ), bus = 1.0 - smoothstep( 0.0004, 0.0004 + px * 1.5, abs( fract( q.x * 3.0 ) - 0.5 ) * 0.055 );
    c = mix( c * ( 0.85 + 0.3 * hfHash( floor( q ) ) ), vec3( 0.16, 0.17, 0.19 ), clamp( ( 0.7 * line + 0.25 * bus ) * min( 1.0, 0.003 / px ), 0.0, 1.0 ) );
  } else if ( hfKind == HF_GLOW ) {
    hfGlow = c * ( 0.04 + 11.0 * hfNight );
    c *= 0.5;
  } else if ( hfKind == HF_XMAS ) {
    // Small warm lights: a steady string, here and there one that breathes.
    float id = hfHash( floor( vHfAt.xz * 17.0 ) + floor( vHfAt.y * 17.0 ) );
    hfGlow = c * ( 0.12 + 13.0 * hfNight ) * ( id > 0.8 ? 0.65 + 0.35 * sin( hfTime * ( 1.1 + 2.0 * id ) + id * 40.0 ) : 1.0 );
    c *= 0.5;
  }
  #ifdef HF_GAP
  if ( hfKind == HF_GAP ) {
    // Dark; over the slats their own colour, 42 of every 65 mm, as much of it as falls in the pixel. Seen along the wall, the slats' sides fill the gaps.
    vec3 n = normalize( cross( dFdx( vHfAt ), dFdy( vHfAt ) ) );
    vec2 to = cameraPosition.xz - vHfAt.xz;
    float straight = dot( to, n.xz ), sides = min( 1.0, 1.04 * length( to - n.xz * straight ) / max( abs( straight ), 1e-3 ) );
    float q = g.y / 0.065, w = max( fwidth( q ), 1e-4 ), a = q - 0.5 * w, b = q + 0.5 * w;
    float slat = ( floor( b ) - floor( a ) ) * 0.646 + min( fract( b ), 0.646 ) - min( fract( a ), 0.646 );
    slat = clamp( slat / w, 0.0, 1.0 );
    c *= mix( 0.04, mix( mix( 0.04, 0.42, sides ), 0.8 + 0.4 * mix( hfHash( vec2( floor( q ), 3.0 ) ), 0.5, smoothstep( 0.3, 1.0, w ) ), slat ), vHfOver );
    hfEdge = 0.45;
  }
  #endif
  diffuseColor.rgb = c;
}
`;

/** In a room, past the far shadow map's edge: no sun, or it shone through the roof on everything (world/sunShadow.ts has that map's band). */
const INDOORS = /* glsl */ `
#if NUM_DIR_LIGHT_SHADOWS > 1
{
  vec3 hfFar = abs( vDirectionalShadowCoord[ 1 ].xyz - 0.5 ) * 2.0;
  float hfSun = 1.0 - smoothstep( 0.8, 0.9, max( max( hfFar.x, hfFar.y ), hfFar.z ) );
  reflectedLight.directDiffuse *= hfSun;
  reflectedLight.directSpecular *= hfSun;
}
#endif`;

/**
 * The house's own big shapes, drawn into the sun's live map as well. Its drive and terrace are pieces of its own: the
 * ground's bake, which holds the houses' shadows, doesn't reach them, so the sun shone through the house on its drive.
 */
const CASTS = /^vh_(brick|trim|stone|soffit|doors|frames|wood)/;

/** The panes that look away from the sun (its compass side is the same all day, and the moon's), for its map alone: what came in through the shell on the sunny side doesn't leave through them. */
function shutPanes(glass: THREE.Mesh): THREE.Mesh {
  glass.updateWorldMatrix(true, false);
  const g = glass.geometry;
  const pos = g.getAttribute('position');
  const at = (i: number) => (g.index ? g.index.getX(i) : i);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const keep: number[] = [];
  for (let i = 0; i < (g.index ? g.index.count : pos.count); i += 3) {
    const [p, q, r] = [at(i), at(i + 1), at(i + 2)];
    a.fromBufferAttribute(pos, p), b.fromBufferAttribute(pos, q).sub(a), c.fromBufferAttribute(pos, r).sub(a);
    if (b.cross(c).transformDirection(glass.matrixWorld).dot(FROM_SUN) > 0.2) keep.push(p, q, r);
  }
  const only = new THREE.BufferGeometry().setAttribute('position', pos).setIndex(keep);
  const mesh = new THREE.Mesh(only, new THREE.MeshBasicMaterial());
  mesh.name = 'house-shut-panes';
  mesh.castShadow = true;
  mesh.layers.set(SHADOW_LAYER);
  mesh.raycast = () => {};
  mesh.userData.ignoreRay = true;
  return mesh;
}
/** Away from the sun over the ground (the sky photos have it south-south-east in the game's axes). */
const FROM_SUN = new THREE.Vector3(-0.58, 0, -0.81);

/** Makes the shaders of `o` beside the game; `shadow`: as the shadow maps draw it, `o` in the materials that they draw it with (main.ts). */
export type Prepare = (o: THREE.Object3D, shadow?: boolean) => Promise<unknown>;
/** The leaf of a door as it stands in the scene (world/doors.ts); null while it is not there. */
export type Leaf = (door: string) => THREE.Object3D | null;

export class HouseFine {
  private readonly group = new THREE.Group();
  private readonly night = { value: 0 };
  private readonly time = { value: 0 };
  private readonly plain: { mesh: THREE.Object3D; layers: number }[] = [];
  private readonly festive: THREE.Object3D[] = [];
  /** A tree's leaves, and the palette's rows that take another colour in autumn */
  private crown?: THREE.Mesh;
  private turning: { tone: THREE.Vector4; green: THREE.Color; autumn: THREE.Color }[] = [];
  /** Dead leaves, there from when half have fallen until the trees are green again */
  private readonly fallen: THREE.Object3D[] = [];
  private readonly skins: { mesh: THREE.Mesh; door: string }[] = [];
  private readonly middle = new THREE.Vector3();
  private shut?: THREE.Mesh;
  private ready = false;

  /** `model`: the house's own model, in its place; `url`: the pieces, in the model's own space, the light beside it (`_light.webp` for `_fine.glb`). */
  constructor(private readonly model: THREE.Object3D, private readonly url: string, private readonly prepare: Prepare, private readonly lamps: (own: LampSpot[]) => void, private readonly leaf: Leaf) {
    this.group.name = 'house-fine';
    this.group.visible = false;
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (CASTS.test(o.name) || CASTS.test(((o as THREE.Mesh).material as THREE.Material).name))) o.castShadow = true;
      if (/_plain_small$/.test(o.name) || /_plain_small$/.test(((o as THREE.Mesh).material as THREE.Material | undefined)?.name ?? '')) this.plain.push({ mesh: o, layers: o.layers.mask });
    });
    new THREE.Box3().setFromObject(model).getCenter(this.middle);
  }

  async load(): Promise<void> {
    const { scene } = await new GLTFLoader().loadAsync(this.url);
    scene.updateMatrixWorld(true);
    let extras: { palette?: Row[]; kinds?: string[]; pane?: Pane; skyRoot?: boolean; turns?: Record<string, string> } = {};
    scene.traverse((o) => { if (o.userData.palette) extras = o.userData; });
    const { palette = [], kinds = [], pane = [0.05, 0.05, '#dfe9e8'], skyRoot } = extras;
    const meshes: THREE.Mesh[] = [];
    scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const look = this.looks(palette, kinds, meshes.some((m) => m.geometry.getAttribute('_mat')?.itemSize === 2), pane);
    this.turning = Object.entries(extras.turns ?? {}).map(([row, autumn]) => ({ tone: look.tone[+row], green: new THREE.Color(palette[+row][0]), autumn: new THREE.Color(autumn) }));
    if (extras.pane) look.glass.defines = { ...look.glass.defines, GLASS_SOFT: '' }; // large ones one stands close to (world/glassLook.ts)
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const made = g.getAttribute('_mat');
      if (made) {
        made.normalized = true; // the row as a share of 255: a whole number costs another version of the shader, made in the middle of a picture (world/cafeRoomsLook.ts)
        g.setAttribute('made', made);
        g.deleteAttribute('_mat');
      }
      const glass = mesh.name === 'hf_glass';
      const cut = mesh.name.endsWith('_cut');
      const indoors = /^hf_(rooms|inside|within|xmas_in)(_cut)?$/.test(mesh.name);
      mesh.material = glass ? look.glass : indoors ? look.indoors(cut) : cut ? look.cut : look.solid;
      mesh.castShadow = !glass && !mesh.name.startsWith('hf_xmas') && mesh.name !== 'hf_within';
      mesh.receiveShadow = !glass;
      if (cut) mesh.customDepthMaterial = look.depth;
      if (mesh.name.startsWith('hf_xmas')) this.festive.push(mesh);
      if (mesh.name === 'hf_crown_cut') this.crown = mesh;
      if (mesh.name.startsWith('hf_fall')) this.fallen.push(mesh);
      mesh.userData.ignoreRay = true; // what one walks and shoots against are the model's own blocks
      mesh.raycast = () => {};
      if (mesh.name.startsWith('hf_leaf_')) this.skins.push({ mesh, door: mesh.name.slice('hf_leaf_'.length) }); // on its door's leaf: `hang`
      else this.group.add(mesh);
    }
    this.season();
    this.model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o.name === 'vh_glass' || ((o as THREE.Mesh).material as THREE.Material).name === 'vh_glass') && !this.shut) this.shut = shutPanes(o as THREE.Mesh);
    });
    if (this.shut) this.group.add(this.shut);
    this.model.add(this.group); // unseen until all of its shaders are made: shown sooner, the next picture waited for each
    this.group.updateMatrixWorld(true);
    await houseLight(this.model, this.url.replace('_fine.glb', '_light.webp'), this.night, this.prepare, skyRoot).then(
      () => this.lamps(((this.model.userData.ownLamps as number[][] | undefined) ?? []).map(([x, y, z, strength]) => ({ x, y, z, strength }))),
      () => undefined, // without it the house has the street lamps' light, as before
    );
    const leaves = new THREE.Group();
    for (const m of meshes) if (m.customDepthMaterial) leaves.add(new THREE.Mesh(m.geometry, m.customDepthMaterial));
    await Promise.all([this.prepare(this.model), this.prepare(leaves, true)]).catch(() => undefined);
    this.ready = true;
  }

  private season(): void {
    const day = dayNow();
    const on = seasonOn(day).christmas;
    for (const m of this.festive) m.visible = on;
    // A tree of its own turns and loses its leaves as the others do: they lie in no order, so the first ones are any.
    const { turn, bare } = leafYear(day);
    for (const m of this.fallen) m.visible = bare > 0.5;
    for (const { tone, green, autumn } of this.turning) {
      tone.set(green.r + (autumn.r - green.r) * turn, green.g + (autumn.g - green.g) * turn, green.b + (autumn.b - green.b) * turn, tone.w);
    }
    if (!this.crown) return;
    this.crown.visible = bare < 1;
    this.crown.geometry.setDrawRange(0, leavesLeft(this.crown.geometry.index!.count / 3, bare) * 3);
  }

  /** Each door's carving on its leaf, which comes with the inside (world/walkIn.ts) and can be made anew. */
  private hang(show: boolean): void {
    for (const { mesh, door } of this.skins) {
      mesh.visible = show;
      const leaf = show && this.leaf(door);
      if (leaf && mesh.parent !== leaf) leaf.add(mesh);
    }
  }

  private looks(palette: Row[], kinds: string[], open: boolean, [mirror, tint, colour]: Pane) {
    const tone = palette.map(([hex, kind]) => {
      const c = new THREE.Color(hex);
      return new THREE.Vector4(c.r, c.g, c.b, kind);
    });
    const made = palette.map(([, , rough, metal]) => new THREE.Vector2(rough, metal));
    const make = (cut: boolean, indoors = false) => {
      const m = new THREE.MeshStandardMaterial({ side: cut ? THREE.DoubleSide : THREE.FrontSide, alphaTest: cut ? 0.5 : 0 });
      m.name = cut ? 'hf_cut' : indoors ? 'hf_indoors' : 'hf_solid';
      m.defines = { ...m.defines, ...(cut && { HF_CUT: '' }), ...(open && { HF_OPEN: '' }) };
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { hfTone: { value: tone }, hfMade: { value: made }, hfNoise: { value: groundNoise() }, hfNight: this.night, hfTime: this.time });
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS(palette.length, kinds)}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`);
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\n${PARS(kinds)}`)
          .replace('#include <color_fragment>', `#include <color_fragment>\n${LOOK}`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( hfRough, 0.03, 1.0 );')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = hfMetal;')
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = hfTilt( normal, hfLean );')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += hfGlow;')
          .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = hfEdge;');
        if (indoors) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${INDOORS}`);
        if (!open) return;
        s.fragmentShader = s.fragmentShader // at a piece's edge a pixel's middle can lie past it, and a share under 0 gave black and white specks
          .replace('#include <lights_fragment_begin>', 'float hfOpen = clamp( vHfOpen, 0.0, 1.0 );\n#include <lights_fragment_begin>')
          .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nirradiance *= hfOpen;')
          .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\niblIrradiance *= hfOpen;\nradiance *= hfOpen;');
      };
      m.customProgramCacheKey = () => `houseFine${cut ? 'Cut' : ''}${indoors ? 'Indoors' : ''}${open ? 'Open' : ''}${palette.length}|${kinds.join()}`;
      return m;
    };
    const solid = snowy(make(false), { amount: 0.95 });
    const cut = snowy(softCut(make(true)), { amount: 0.8, steep: true });
    const glass = clearGlass(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.03, metalness: 0, transparent: true, opacity: tint, depthWrite: false }), mirror);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaTest: cut.alphaTest }); // three gives it the leaves' own as it draws them: the same ahead
    depth.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vHfG;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvHfG = uv * ${SPAN.toFixed(1)};`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vHfG;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n{ float s = clamp( vHfG.x * 10.0, 0.0, 1.0 ); if ( pow( max( sin( 3.14159 * pow( s, 0.62 ) ), 0.0 ), 0.75 ) < abs( vHfG.y - 1.0 ) * 20.0 ) discard; }');
    };
    depth.customProgramCacheKey = () => 'houseFineDepth';
    const within: THREE.Material[] = [];
    return { tone, solid, cut, glass, depth, indoors: (leaves: boolean) => (within[+leaves] ??= leaves ? softCut(make(true, true)) : make(false, true)) };
  }

  /** Each frame: `on` where the preset draws them (Medium and up); `night` 0 (day) to 1. */
  update(eye: THREE.Vector3, night: number, on: boolean, now: number): void {
    this.night.value = night;
    if (!this.ready) return;
    const show = on && Math.hypot(eye.x - this.middle.x, eye.z - this.middle.z) < NEAR;
    if (show !== this.group.visible) {
      this.group.visible = show;
      for (const p of this.plain) p.mesh.layers.mask = show ? 0 : p.layers; // not `visible`: the tiles set that themselves
      if (show) this.season();
      else this.hang(false);
    }
    if (!show) return;
    this.time.value = now / 1000;
    if (this.skins.length) this.hang(true);
  }
}
