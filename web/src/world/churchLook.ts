import * as THREE from 'three';
import { CafeRoomsLook, type LookExtra, type LookPictures } from './cafeRoomsLook';
import type { PackHead } from './cafeRoomsPack';
import { powerLeft } from './power';
import { compileWaiting } from './warmShaders';

/**
 * What the inside of the village church looks like (world/churchRooms.ts; the rooms: tools/church_rooms.py). Its light and
 * most of what things are made of are the café's (world/cafeRoomsLook.ts); what a church has more of is in here:
 *
 * - The sun through the coloured windows. The game's own sun hardly comes in at midwinter: it stands behind the tower. So the
 *   light that falls through the glass has a place of its own in the sky, the one its bounce was worked out for
 *   (tools/church_inside.py SUN), and shines when the sun does. Each spot asks which window it sees that sun through, and takes the
 *   colour of the glass there (tools/church_glass.py), softer the further it fell, as the sun's disc does it. On Medium and up
 *   the chairs, the statues and the pulpit stand in it: one picture of depth seen from that sun, drawn once.
 * - That light in the air: a slanting beam a window (Medium and up), its colours added up along the line of sight.
 * - The glass itself: lit by the sky from inside by day, dark at night; from outside the other way round.
 * - The small candles people light (world/churchLife.ts): one warm light over their stand, as strong as how many burn.
 */

/** The coloured windows, the sun behind them and the candles' places, from the rooms' file (tools/church_pack.py). */
export interface ChurchHead extends PackHead {
  /** Its room, the wall it is in, its middle along that wall, sill, width, height, the rise of its arch, where its glass and the wall's own face are, how far the opening widens, and its place on the picture (left, top, width, height) */
  windows: [number, 'n' | 's' | 'e' | 'w', number, number, number, number, number, number, number, number, number, number, number, number][];
  sun: [number, number, number];
  candles: [number, number, number][];
}

/** Next to the café's: how strong the church takes its lamps, its flames, what the sun throws back and the sky. */
const GAINS = { lamps: 1, flames: 1.1, bounce: 2.6, sky: 6.4 };
/** Its lamps and flames in the evening: as strong as by day (the café's fall by half: the eye opens up) */
const EVENING = { lamps: 2.1, flames: 2.3 };
/** The sun through the glass, as irradiance, on a clear day */
const SUNLIGHT = new THREE.Color(1, 0.93, 0.8).multiplyScalar(34);
/** The sky through the glass at noon, and how thick the air is with its light */
const SKY = 0.92;
const AIR = 0.0066;
/** Metres before the glass where one sees it from inside: over the last of the brick beside it */
const BEFORE = 0.058;
/** One small candle's light over the stand */
const CANDLE = 0.16;
/** Dots a metre of the depth seen from the sun, by preset's strength */
const SHADE_DENS = 72;

/** `CH_WINDOWS`, `CH_SHADE`: set by `defines`. */
const PARS = /* glsl */ `
uniform sampler2D chGlass;
uniform vec4 chWin[ CH_WINDOWS ];   // its middle along the church, its sill, its width and height
uniform vec4 chOn[ CH_WINDOWS ];    // its place on the picture of the glass
uniform vec4 chWall[ CH_WINDOWS ];  // where its glass and the wall's own face are, how far the opening widens, its room
uniform vec3 chWay;                 // towards the sun behind the windows
uniform vec3 chSunlight;
uniform vec4 chStand;               // the middle of the small candles, and their light
#ifndef SP_LOW
uniform highp sampler2DShadow chShade;
uniform mat4 chShadeAt;
#endif
// The sun that falls on p, a face that looks along n, through the coloured windows.
vec3 chSun( vec3 p, vec3 n, int room ) {
  float facing = dot( n, chWay );
  if ( chSunlight.g < 0.001 || facing < 0.01 ) return vec3( 0.0 );
  for ( int i = 0; i < CH_WINDOWS; i ++ ) {
    int of = int( chWall[ i ].w );
    if ( of != room && ! ( of == 0 && room == 1 ) ) continue;
    float t = ( chWall[ i ].x - p.z ) / chWay.z;
    if ( t < 0.0 ) continue;
    vec2 wide = chWin[ i ].zw, q = p.xy + chWay.xy * t - chWin[ i ].xy;
    float soft = 0.004 + t * 0.0052;                                      // half as wide as the sun's disc makes the edge
    vec2 edge = smoothstep( vec2( - soft ), vec2( soft ), vec2( 0.5 * wide.x - abs( q.x ), min( q.y, wide.y - q.y ) ) );
    // Through the opening in the wall's own face as well: the light comes in slanting.
    float s = max( ( chWall[ i ].y - p.z ) / chWay.z, 0.0 );
    vec2 r = p.xy + chWay.xy * s - chWin[ i ].xy;
    float near = 0.004 + s * 0.0052;
    edge *= smoothstep( vec2( - near ), vec2( near ), vec2( 0.5 * wide.x + chWall[ i ].z - abs( r.x ), min( r.y + chWall[ i ].z * 1.9, wide.y + chWall[ i ].z - r.y ) ) );
    float in_ = edge.x * edge.y;
    if ( in_ < 0.004 ) continue;
    vec2 at = clamp( vec2( q.x / wide.x + 0.5, 1.0 - q.y / wide.y ), 0.012, 0.988 );
    float level = max( log2( max( t, 0.02 ) * 1.5 ), 0.0 );
    #ifdef SP_LOW
    vec3 c = textureLod( chGlass, chOn[ i ].xy + at * chOn[ i ].zw, max( level - 1.0, 0.0 ) ).rgb;
    #else
    vec2 o = soft * 0.55 / wide;
    vec3 c = vec3( 0.0 );
    level = max( level - 1.0, 0.0 );
    for ( int k = 0; k < 4; k ++ ) c += 0.25 * textureLod( chGlass, chOn[ i ].xy + clamp( at + o * vec2( k < 2 ? - 1.0 : 1.0, ( k & 1 ) == 0 ? - 0.5 : 0.5 ), 0.01, 0.99 ) * chOn[ i ].zw, level ).rgb;
    vec3 m = ( chShadeAt * vec4( p + n * 0.022 + chWay * 0.012, 1.0 ) ).xyz;
    vec2 d = 0.8 / vec2( textureSize( chShade, 0 ) );
    in_ *= 0.25 * ( texture( chShade, vec3( m.xy + d * vec2( - 0.4, - 1.0 ), m.z ) ) + texture( chShade, vec3( m.xy + d * vec2( 1.0, - 0.4 ), m.z ) ) + texture( chShade, vec3( m.xy + d * vec2( 0.4, 1.0 ), m.z ) ) + texture( chShade, vec3( m.xy + d * vec2( - 1.0, 0.4 ), m.z ) ) );
    #endif
    return chSunlight * c * ( in_ * facing );
  }
  return vec3( 0.0 );
}
vec3 chCandles( vec3 p, vec3 n, int room ) {
  if ( chStand.w < 0.001 || room > 1 ) return vec3( 0.0 );
  vec3 to = chStand.xyz - p;
  float far = dot( to, to );
  float turned = mix( 0.6, max( dot( n, to ) * inversesqrt( far ) * 0.8 + 0.2, 0.0 ), smoothstep( 0.0, 0.25, far ) ); // what stands among them has them all round
  return vec3( 1.72, 0.94, 0.34 ) * chStand.w * turned / ( far + 0.55 );
}
`;

const LIGHT = /* glsl */ `
  {
    #ifdef SP_LOW
    vec3 chN = - normalize( cross( dFdx( vRoom ), dFdy( vRoom ) ) ); // the rooms' axes lie as in a mirror
    #else
    vec3 chN = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz;
    chN = vec3( dot( chN.xz, spAxes.xy ), chN.y, dot( chN.xz, spAxes.zw ) );
    #endif
    light += chSun( vRoom, chN, spRoom ) + chCandles( vRoom, chN, spRoom );
  }
`;

/** More that things and floors can be made of. */
const KINDS = /* glsl */ `
  else if ( spKind == K_TILE_CHURCH ) {
    // Bluestone, half a metre square: grey-blue, full of small pale shells and stems, worn smooth down the aisle.
    vec2 q = g / 0.45, id = floor( q ), in_ = fract( q ) - 0.5, f = ( 0.5 - abs( in_ ) ) * 0.45;
    float one = spHash( id ), two = spHash( id + 7.3 ), near = 1.0 - smoothstep( 0.0015, 0.009, px );
    float cloud = spN( g * 0.61 + one * 5.0 ), fine = spN( g * 7.3 + two );
    #ifndef SP_LOW
    fine = 0.5 * ( fine + spN( vec2( 0.8 * g.x + 0.6 * g.y, 0.8 * g.y - 0.6 * g.x ) * 4.9 + one * 3.0 ) ); // (one alone comes back every 14 cm: quilting in the shine)
    #endif
    c *= ( 0.8 + 0.34 * one ) * ( 0.84 + 0.3 * cloud ) * ( 0.95 + 0.1 * fine );
    c = mix( c, c * vec3( 1.09, 1.0, 0.9 ), two * 0.8 );
    #ifndef SP_LOW
    // The shells and stems: flecks of 2 to 9 mm, lying as they fell, every tile turned its own way. (Out of the noise's picture they
    // stood in straight rows: it comes back every few centimetres.)
    if ( near > 0.0 ) for ( int i = 0; i < 2; i ++ ) {
      float turn = one * 6.28 + float( i ) * 0.9, size = i == 0 ? 0.031 : 0.017;
      vec2 at = vec2( cos( turn ) * g.x + sin( turn ) * g.y, cos( turn ) * g.y - sin( turn ) * g.x ) / size + two * 19.0, cell = floor( at );
      float how = spHash( cell + 1.7 ), lie = 6.28 * spHash( cell + 3.1 );
      vec2 off = fract( at ) - 0.5 - 0.5 * ( vec2( how, spHash( cell + 9.2 ) ) - 0.5 );
      off = vec2( cos( lie ) * off.x + sin( lie ) * off.y, ( cos( lie ) * off.y - sin( lie ) * off.x ) * ( 1.0 + 2.4 * fract( how * 7.0 ) ) );
      c += vec3( 0.05, 0.054, 0.056 ) * step( 0.5, spHash( cell + float( i ) * 5.3 ) ) * ( 0.35 + 0.65 * how ) * ( 1.0 - smoothstep( 0.08, 0.15 + px / size, length( off ) ) ) * near;
    }
    #endif
    float worn = smoothstep( 0.35, 0.75, spN( g * 0.19 ) );
    spRough = mix( 0.24, 0.4, worn ) + 0.12 * ( fine - 0.5 );
    float joint = ( 1.0 - smoothstep( 0.0016, 0.0016 + px, min( f.x, f.y ) ) ) * min( 1.0, 0.0032 / px + 0.05 );
    c = mix( c, vec3( 0.075, 0.072, 0.066 ), joint );
    spRough = mix( spRough, 0.9, joint );
    spLean += ( vec2( one, two ) - 0.5 ) * 0.007 + sign( in_ ) * ( 1.0 - smoothstep( 0.0, 0.006, min( f.x, f.y ) ) ) * 0.12 * near;
  } else if ( spKind == K_STRAW ) {
    // Loose straw: blades this way and that, one over the other.
    float near = 1.0 - smoothstep( 0.002, 0.012, px ), top = 0.0, tone = 0.5;
    vec2 lean = vec2( 0.0 );
    for ( int i = 0; i < 3; i ++ ) {
      float a = 0.5 + float( i ) * 1.13;
      vec2 r = vec2( cos( a ) * g.x + sin( a ) * g.y, cos( a ) * g.y - sin( a ) * g.x ), cell = vec2( floor( r.x / 0.13 + 7.3 * floor( r.y / 0.006 ) * 0.37 ), floor( r.y / 0.006 ) );
      float each_ = spHash( cell + float( i ) * 11.0 ), side = abs( fract( r.y / 0.006 ) - 0.5 );
      float high = each_ * step( side, 0.4 );
      if ( high > top ) { top = high; tone = spHash( cell + 3.7 ); lean = vec2( - sin( a ), cos( a ) ) * ( fract( r.y / 0.006 ) - 0.5 ); }
    }
    c *= mix( 0.8, ( 0.42 + 0.7 * top ) * ( 0.75 + 0.5 * tone ), near ) * ( 0.8 + 0.4 * spN( g * 0.9 ) );
    spLean = lean * near;
  } else if ( spKind == K_PLASTER_USED ) {
    // The porch's plaster: a trowel's slow waves, greyed where hands and shoulders come by its doors and by the bell's rope, a
    // breath of soot under the ceiling.
    c *= 0.972 + 0.035 * spN( g * 0.11 ) + 0.008 * spN( g * 2.7 );
    spLean = spRise( g * 0.17 ) * 0.22;
    float by = min( abs( vRoom.x + 17.9 ), abs( vRoom.x + 13.95 ) );
    vec2 r = ( vRoom.xy - vec2( - 15.35, 1.9 ) ) * vec2( 1.0, 0.6 );
    float hand = exp( - by * by * 11.0 ) * smoothstep( 2.35, 1.7, vRoom.y ) + ( vRoom.z > 0.0 ? 0.9 * exp( - dot( r, r ) * 6.0 ) : 0.0 );
    hand = min( hand * ( 0.35 + 1.1 * spN( g * 0.7 ) ), 1.0 );
    c = mix( c, c * vec3( 0.72, 0.68, 0.61 ), hand * 0.6 );
    c *= 1.0 - 0.2 * smoothstep( 2.35, 3.0, vRoom.y ) * ( 0.3 + 1.2 * spN( vec2( g.x * 0.5, g.y * 0.2 ) ) );
    spRough -= 0.2 * hand;
  } else if ( spKind == K_BRICK_LIMED ) {
    // The tower's brick, 21 by 6.5 cm in cross bond, limed so often that the brush has half filled the joints: soft, shallow
    // lines, here and there none at all, and its strokes over all of it.
    float row = floor( g.y / 0.065 ), head = mod( row, 2.0 );
    vec2 size = vec2( head > 0.5 ? 0.105 : 0.21, 0.065 );
    vec2 q = vec2( g.x / size.x + ( head > 0.5 ? 0.5 : 0.5 * mod( 0.5 * row, 2.0 ) ), g.y / size.y );
    vec2 id = floor( q ), in_ = fract( q ) - 0.5, f = ( 0.5 - abs( in_ ) ) * size;
    float one = spHash( id ), two = spHash( id + 7.3 ), near = 1.0 - smoothstep( 0.002, 0.014, px );
    float brush = spN( vec2( g.x * 1.3, g.y * 4.1 ) ), filled = smoothstep( 0.42, 0.7, spN( g * 1.9 ) );
    float line = ( 1.0 - smoothstep( 0.0015, 0.0085 + px, min( f.x, f.y ) ) ) * ( 1.0 - 0.75 * filled ) * min( 1.0, 0.006 / px );
    c *= ( 0.965 + 0.05 * one ) * ( 0.94 + 0.1 * brush ) * ( 1.0 - 0.13 * line );
    vec2 edge = smoothstep( vec2( 0.001 ), vec2( 0.0045 ), f ) * ( 1.0 - smoothstep( vec2( 0.0045 ), vec2( 0.0105 ), f ) );
    spLean = ( sign( in_ ) * edge * 0.17 * ( 1.0 - 0.75 * filled ) + spRise( g * 3.7 ) * 0.3 ) * near + ( vec2( one, two ) - 0.5 ) * 0.012;
    spRough = 0.9;
  } else if ( spKind == K_WOOL ) {
    float curl = spN( g * 4.3 ), near = 1.0 - smoothstep( 0.002, 0.012, px );
    c *= 0.7 + 0.42 * curl;
    spLean = spRise( g * 4.3 ) * 1.6 * near;
    spSheen = 0.6;
  }
  #ifdef SP_LOW
  else if ( spKind == K_METAL ) {
    // Nothing is mirrored here: a bell or a candlestick gets the tone of what it would mirror, the dark floor below, the light vault above.
    float up = - normalize( cross( dFdx( vRoom ), dFdy( vRoom ) ) ).y;
    c *= ( 0.24 + 0.6 * smoothstep( - 0.5, 1.0, up ) ) * ( 0.86 + 0.2 * spN( g * 1.9 ) );
  }
  #endif
`;
/** The painted sheet (tools/church_art.py), on every preset: the stations are what a church's walls are for. */
const PICTURE = /* glsl */ `
  else if ( spKind == K_PICTURE ) {
    c = min( texture2D( spArt, g ).rgb * 1.35, 0.85 ); // painted for a brighter wall
    spRough = 0.5;
  }
`;

const PANE_VERTEX = /* glsl */ `
  varying vec2 vAt; varying vec3 vPlace; varying vec3 vFace;
  void main() {
    vAt = uv;
    vec4 w = modelMatrix * vec4( position, 1.0 );
    vPlace = w.xyz;
    vFace = normalize( mat3( modelMatrix ) * normal );
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

/** The things of a room: `casts` stand in the coloured light, `rest` is too small to throw a shadow in it. */
export interface RoomThings {
  casts: THREE.Mesh[];
  rest: THREE.Mesh[];
}
/** What fits between the game's pictures: a moment to spare, and a wait for the graphics chip that doesn't stop the page. */
export interface Between {
  idle: () => Promise<void>;
  done: () => Promise<unknown>;
}
/** The way from the rooms' own axes to the world's, and the depth of all that stands in the light behind the windows. */
async function depthFromSun(renderer: THREE.WebGLRenderer, rooms: RoomThings[], head: ChurchHead, at: THREE.Vector3, between: Between): Promise<{ target: THREE.WebGLRenderTarget; matrix: THREE.Matrix4 }> {
  const room = new THREE.Matrix4().makeBasis(new THREE.Vector3(head.u[0], 0, head.u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(head.d[0], 0, head.d[1])).setPosition(at);
  const way = new THREE.Vector3(...head.sun).transformDirection(room);
  const eye = new THREE.OrthographicCamera();
  eye.position.copy(at).addScaledVector(way, 60);
  eye.lookAt(at);
  eye.updateMatrixWorld(true);
  // All the rooms the coloured light reaches, as that sun sees them.
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const [u0, u1, d0, d1] of head.seen.slice(0, 4).map((s) => [s[3], s[4], s[5], s[6]])) {
    for (const u of [u0, u1]) for (const y of [0.2, 7.6]) for (const d of [d0, d1]) box.expandByPoint(p.set(u, y, d).applyMatrix4(room).applyMatrix4(eye.matrixWorldInverse));
  }
  Object.assign(eye, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: -box.max.z - 6, far: -box.min.z + 1 });
  eye.updateProjectionMatrix();
  const size = [box.max.x - box.min.x, box.max.y - box.min.y].map((v) => Math.min(4096, Math.ceil(v * SHADE_DENS)));
  const depth = new THREE.DepthTexture(size[0], size[1], THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  const target = new THREE.WebGLRenderTarget(size[0], size[1], { depthTexture: depth, depthBuffer: true, generateMipmaps: false });
  const all = new THREE.Scene();
  const only = new THREE.MeshBasicMaterial({ colorWrite: false });
  const parts = rooms.map(({ casts, rest }) => {
    const part = new THREE.Group();
    for (const from of [...casts, ...rest]) {
      const g = from.geometry, copy = new THREE.Mesh(g, only);
      from.updateWorldMatrix(true, false);
      copy.matrixWorld.copy(from.matrixWorld);
      copy.matrixAutoUpdate = copy.matrixWorldAutoUpdate = false;
      copy.frustumCulled = false;
      if (rest.includes(from)) {
        // Only its corners go to the graphics chip.
        const { start, count } = g.drawRange;
        copy.onBeforeRender = () => g.setDrawRange(0, 0);
        copy.onAfterRender = () => g.setDrawRange(start, count);
      }
      part.add(copy);
    }
    part.visible = false;
    all.add(part);
    return part;
  });
  /** Into its own picture, between two of the game's: that one's settings and shadows are not touched. */
  const aside = <T>(draw: () => T): T => {
    const was = renderer.getRenderTarget(), { autoClear, shadowMap } = renderer, { autoUpdate, needsUpdate } = shadowMap;
    Object.assign(shadowMap, { autoUpdate: false, needsUpdate: false });
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    try {
      return draw();
    } finally {
      renderer.setRenderTarget(was);
      renderer.autoClear = autoClear;
      Object.assign(shadowMap, { autoUpdate, needsUpdate });
    }
  };
  // Its shader is built beside the game: built in the first draw, that picture waited half a second for it on a busy PC.
  await aside(() => compileWaiting(renderer, all, eye, all, between.done));
  aside(() => renderer.clear());
  for (const part of parts) {
    await between.idle();
    part.visible = true;
    aside(() => renderer.render(all, eye));
    part.visible = false;
  }
  only.dispose();
  const matrix = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  matrix.multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse).multiply(room);
  return { target, matrix };
}

/** The middle of the small candles, their light (the fourth number) still at nought. */
function middle(candles: ChurchHead['candles']): THREE.Vector4 {
  const m = new THREE.Vector4(0, 0, 0, 0);
  for (const [u, y, d] of candles) m.add(new THREE.Vector4(u, y, d, 0));
  return m.multiplyScalar(1 / candles.length);
}

/** A picture of colours (the glass, the paintings), with smaller versions for what is far or soft. */
export function stained(t: THREE.Texture, renderer: THREE.WebGLRenderer): void {
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
}

export interface ChurchPictures extends LookPictures {
  /** The coloured windows (tools/church_glass.py), `stained` */
  glass: THREE.Texture;
}

/**
 * The coloured windows from outside. By day dull glass in its leads, each piece set in them a little differently, so each
 * mirrors a bit of sky of its own; by night the light in there shows their colours (`evening` sets how much). From afar, where
 * a piece is smaller than a dot of the screen, the glass is even: else it would glitter.
 */
function glassOutside(glass: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: glass, roughness: 0.14, metalness: 0, emissiveMap: glass, emissive: '#000000' });
  m.name = 'church glass outside';
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', /* glsl */ `vec3 chPane = texture2D( map, vMapUv ).rgb;
float chLead = 1.0 - smoothstep( 0.02, 0.09, max( chPane.r, max( chPane.g, chPane.b ) ) );
diffuseColor.rgb = mix( 0.012 + 0.085 * chPane, vec3( 0.055, 0.057, 0.06 ), chLead );`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.62, chLead );')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
{
  vec3 id = floor( textureLod( map, vMapUv, 3.0 ).rgb * 7.0 );
  vec2 tilt = fract( sin( vec2( dot( id, vec3( 12.99, 78.23, 37.72 ) ), dot( id, vec3( 39.35, 11.14, 83.16 ) ) ) ) * 43758.55 ) - 0.5;
  vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  normal = normalize( normal + ( cross( up, normal ) * tilt.x + up * tilt.y ) * 0.16 * ( 1.0 - chLead ) * ( 1.0 - smoothstep( 40.0, 80.0, length( vViewPosition ) ) ) );
}`);
  };
  return m;
}

export class ChurchLook {
  /** The rooms' own materials */
  readonly rooms: CafeRoomsLook;
  private readonly uniforms: Record<string, { value: unknown }>;
  private shade: THREE.WebGLRenderTarget | null = null;
  private readonly fine: boolean;
  private readonly made: { dispose(): void }[] = [];
  private readonly inner: THREE.ShaderMaterial;
  private readonly outer: THREE.MeshStandardMaterial;
  private readonly see: THREE.ShaderMaterial;
  private candles = 0;
  private readonly gains = { ...GAINS };

  constructor(private readonly head: ChurchHead, private readonly pictures: ChurchPictures, private readonly at: THREE.Vector3) {
    this.fine = !!pictures.seen;
    // The windows the light comes through: those that look along the church's side it stands on.
    const lit = head.windows.filter((w) => w[1] === 'n' && head.sun[2] > 0);
    this.uniforms = {
      chGlass: { value: pictures.glass },
      chWin: { value: lit.map((w) => new THREE.Vector4(w[2], w[3], w[4], w[5])) },
      chOn: { value: lit.map((w) => new THREE.Vector4(...w.slice(10) as [number, number, number, number])) },
      chWall: { value: lit.map((w) => new THREE.Vector4(w[7], w[8], w[9], w[0])) },
      chWay: { value: new THREE.Vector3(...head.sun) },
      chSunlight: { value: new THREE.Color(0, 0, 0) },
      chStand: { value: middle(head.candles) },
      ...(this.fine ? { chShade: { value: null }, chShadeAt: { value: new THREE.Matrix4() } } : {}),
    };
    const extra: LookExtra = {
      name: 'church', pars: `#define CH_WINDOWS ${lit.length}\n${PARS}`, things: PICTURE + KINDS, shell: KINDS, light: '', lit: LIGHT, uniforms: this.uniforms, gains: this.gains,
    };
    this.rooms = new CafeRoomsLook(head, pictures, at, extra);
    this.inner = this.glassInside();
    // From outside: the same lead and dark glass, with the rooms' light behind it in the evening.
    this.outer = glassOutside(pictures.glass);
    this.see = this.clearGlass();
    this.made.push(this.inner, this.outer, this.see);
  }

  /**
   * The windows' glass in the rooms' frame (the model's own). `rooms`: the coloured ones as one sees them inside, and the
   * tower's, of clear glass. `outside`: the coloured ones from out of doors, at any distance; `tower`: the tower's from where
   * its rooms aren't drawn. Its corners are worked out from the windows' sizes: a flat arch over a rectangle.
   */
  glass(): { rooms: THREE.Mesh[]; outside: THREE.Mesh; tower: THREE.Mesh } {
    const { head } = this;
    const tower = head.rooms.indexOf('tower');
    const make = (out: number, clear: boolean) => {
      const P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [];
      for (const [room, side, mid, sill, wide, high, rise, plane, face, splay, x, y, w, h] of head.windows) {
        if ((room === tower) !== clear) continue;
        const along = side === 'n' || side === 's', sign = side === 'n' || side === 'e' ? 1 : -1;
        // Nearer the room the opening is wider, its sill lower: the pane fills it where it stands.
        const more = out < 0 ? (splay * -out) / Math.abs(plane - face) + 0.002 : 0;
        const r = (wide * wide * 0.25 + rise * rise) / (2 * rise), turn = Math.asin(Math.min(1, wide / 2 / r));
        const ring: [number, number][] = [[-wide / 2 - more, -more * 1.9], [wide / 2 + more, -more * 1.9]];
        for (let i = 0; i <= 10; i++) {
          const a = turn - (2 * turn * i) / 10;
          ring.push([(r + more) * Math.sin(a) + more * (1 - Math.sin(turn)) * (1 - i / 5), high - r + (r + more) * Math.cos(a)]);
        }
        const first = P.length / 3;
        for (const [a, up] of ring) {
          const across = plane + sign * out;
          const [u, d] = along ? [mid + a, across] : [across, mid + a];
          P.push(head.corner[0] + u * head.u[0] + d * head.d[0], sill + up, head.corner[1] + u * head.u[1] + d * head.d[1]);
          const n = along ? head.d : head.u, facing = out > 0 ? sign : -sign;
          N.push(n[0] * facing, 0, n[1] * facing);
          U.push(x + THREE.MathUtils.clamp(a / wide + 0.5, 0.004, 0.996) * w, y + THREE.MathUtils.clamp(1 - up / high, 0.002, 0.998) * h);
        }
        for (let i = 1; i < ring.length - 1; i++) I.push(first, first + i, first + i + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      // Turned to look the way its corners do.
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      const at = (i: number, v: THREE.Vector3) => v.fromArray(P, i * 3);
      for (let i = 0; i < I.length; i += 3) {
        at(I[i], a), at(I[i + 1], b).sub(a), at(I[i + 2], c).sub(a);
        if (b.cross(c).dot(new THREE.Vector3().fromArray(N, I[i] * 3)) < 0) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
      }
      g.setIndex(I);
      this.made.push(g);
      return g;
    };
    const pane = (out: number, clear: boolean, m: THREE.Material) => {
      const mesh = new THREE.Mesh(make(out, clear), m);
      mesh.name = m.name;
      return mesh;
    };
    return { rooms: [pane(-BEFORE, false, this.inner), pane(0, true, this.see)], outside: pane(0.014, false, this.outer), tower: pane(0.014, true, this.outer) };
  }

  /** The tower's two windows: plain old glass in lead, one looks out over the square through them. */
  private clearGlass(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name: 'church glass clear',
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { chGlass: this.uniforms.chGlass, uSky: this.inner.uniforms.uSky, uGlow: { value: new THREE.Color() } },
      vertexShader: PANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D chGlass; uniform vec3 uSky; uniform vec3 uGlow;
        varying vec2 vAt; varying vec3 vPlace; varying vec3 vFace;
        void main() {
          vec3 c = texture2D( chGlass, vAt ).rgb;
          float lead = 1.0 - smoothstep( 0.02, 0.09, max( c.r, max( c.g, c.b ) ) );
          float edge = pow( 1.0 - abs( dot( normalize( vPlace - cameraPosition ), vFace ) ), 3.0 );
          float a = mix( 0.1 + 0.5 * edge, 1.0, lead );
          gl_FragColor = vec4( mix( c * uSky * 0.5 + uGlow, vec3( 0.012 ), lead ), a );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  /** The glass from inside: the sky through it, never brighter than the eye bears, the leads dark against it; at night only what the candles touch. */
  private glassInside(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name: 'church glass inside',
      uniforms: { ...this.uniforms, uSky: { value: new THREE.Color() }, uRoom: { value: new THREE.Color() }, uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: 0 } },
      vertexShader: PANE_VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D chGlass; uniform vec3 uSky; uniform vec3 uRoom; uniform vec3 uSunWay; uniform float uSun;
        varying vec2 vAt; varying vec3 vPlace; varying vec3 vFace;
        float dots( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        float soft( vec2 p ) {
          vec2 i = floor( p ), f = fract( p );
          f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( dots( i ), dots( i + vec2( 1.0, 0.0 ) ), f.x ), mix( dots( i + vec2( 0.0, 1.0 ) ), dots( i + 1.0 ), f.x ), f.y );
        }
        void main() {
          vec3 look = normalize( vPlace - cameraPosition );
          vec3 c = texture2D( chGlass, vAt ).rgb;
          // What lies outside, blurred by the glass: sky, and under it the roofs and the bare trees. Old glass is never even,
          // and the sun behind it makes its half of the window glow.
          vec2 m = vAt * 8.533;
          float wavy = 0.55 * soft( m * vec2( 13.0, 7.0 ) ) + 0.45 * soft( m * vec2( 41.0, 29.0 ) + 7.0 );
          vec3 back = mix( vec3( 0.44, 0.5, 0.46 ), vec3( 0.98, 1.0, 1.05 ), smoothstep( - 0.12, 0.34, look.y + 0.09 * ( wavy - 0.5 ) ) );
          float glow = 1.0 + uSun * ( 0.2 + 1.25 * pow( max( dot( look, uSunWay ), 0.0 ), 4.0 ) );
          float slant = pow( abs( dot( look, vFace ) ), 0.35 );
          vec3 seen = c * uSky * back * glow * slant * ( 0.8 + 0.4 * wavy );
          float edge = pow( 1.0 - abs( dot( look, vFace ) ), 4.0 );
          seen += uRoom * ( 0.012 + 0.05 * edge + 0.03 * c );
          gl_FragColor = vec4( min( seen, vec3( 40.0 ) ), 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  /**
   * The beams of light under the windows the sun stands behind: a box a window, its opening drawn out along the light to the floor.
   * One mesh to look at from outside them and one from within.
   */
  beams(): THREE.Mesh[] {
    const { head } = this;
    if (!this.fine) return [];
    const S = new THREE.Vector3(...head.sun);
    return head.windows.filter((w) => w[1] === 'n' && w[0] < 3).map((w) => {
      const [room, , mid, sill, wide, high, , plane, face, splay, x, y, across, up] = w;
      // The light comes in at a slant: the side of the opening keeps it off a strip of the glass, for a soft edge there too.
      const past = 1 - Math.max(0, (Math.abs(head.sun[0]) * (plane - face)) / head.sun[2] - splay) / wide;
      // From the glass to the floor, or to the wall across from it.
      const wall = head.seen[room][5] + 0.02, floor = (head.floors?.[room] ?? 0) + 0.015;
      const P: number[] = [], I: number[] = [];
      for (const [a, b] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] as const) {
        const u = mid + a * wide, v = sill + b * high;
        const long = Math.min((v - floor) / S.y, (plane - wall) / S.z);
        for (const t of [0.05, long]) {
          const q = [u - S.x * t, v - S.y * t, plane - S.z * t];
          P.push(head.corner[0] + q[0] * head.u[0] + q[2] * head.d[0], q[1], head.corner[1] + q[0] * head.u[1] + q[2] * head.d[1]);
        }
      }
      for (const [a, b, c, e] of [[0, 2, 4, 6], [1, 7, 5, 3], [0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6], [6, 7, 1, 0]]) I.push(a, b, c, a, c, e);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setIndex(I);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.beam());
      m.onBeforeRender = () => {
        const u = (m.material as THREE.ShaderMaterial).uniforms;
        u.uWin.value.set(mid, sill, wide, high);
        u.uOn.value.set(x, y, across, up);
        u.uEnds.value.set(plane, floor, wall, past);
        (m.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
      };
      m.name = 'church beam';
      m.userData.ignoreRay = true;
      m.renderOrder = 3;
      this.made.push(g);
      return m;
    });
  }

  private air: THREE.ShaderMaterial | null = null;
  private beam(): THREE.ShaderMaterial {
    if (this.air) return this.air;
    const { head } = this;
    const m = new THREE.ShaderMaterial({
      name: 'church beams',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        ...this.uniforms, uWin: { value: new THREE.Vector4() }, uOn: { value: new THREE.Vector4() }, uEnds: { value: new THREE.Vector4() }, uAt: { value: this.at }, uAxes: { value: new THREE.Vector4(...head.u, ...head.d) },
        uAir: { value: 0 }, uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform vec3 uAt; uniform vec4 uAxes; varying vec3 vIn;
        void main() {
          vec4 w = modelMatrix * vec4( position, 1.0 );
          vec3 p = w.xyz - uAt;
          vIn = vec3( dot( p.xz, uAxes.xy ), p.y, dot( p.xz, uAxes.zw ) );
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D chGlass; uniform vec3 chWay; uniform vec3 chSunlight; uniform vec4 uWin; uniform vec4 uOn; uniform vec4 uEnds; uniform vec3 uAt; uniform vec4 uAxes; uniform float uAir; uniform float uTime;
        uniform highp sampler2DShadow chShade; uniform mat4 chShadeAt;
        varying vec3 vIn;
        // Where a spot lies on the window, looking back to the sun: along it and up it, 0 to 1.
        vec2 back( vec3 p ) { vec2 q = p.xy + chWay.xy * ( ( uEnds.x - p.z ) / chWay.z ); return vec2( ( q.x - uWin.x ) / uWin.z + 0.5, ( q.y - uWin.y ) / uWin.w ); }
        void main() {
          vec3 e = cameraPosition - uAt;
          vec3 eye = vec3( dot( e.xz, uAxes.xy ), e.y, dot( e.xz, uAxes.zw ) ), ray = vIn - eye;
          float far = length( ray );
          // The line of sight on the window: where it comes into the beam and where it leaves it.
          vec2 a = back( eye ), b = back( vIn ), step_ = b - a;
          vec2 t0 = ( vec2( 0.0 ) - a ) / step_, t1 = ( vec2( 1.0 ) - a ) / step_;
          float in_ = max( max( min( t0.x, t1.x ), min( t0.y, t1.y ) ), 0.0 ), out_ = min( max( t0.x, t1.x ), max( t0.y, t1.y ) );
          bool within = in_ <= 0.0;
          // One of the box's two sides a line of sight crosses is enough: the near one from outside, the far one from within.
          if ( within ? abs( out_ - 1.0 ) > 0.02 && out_ < 1.0 : abs( in_ - 1.0 ) > 0.02 ) discard;
          if ( within ) out_ = min( out_, 1.0 );
          // It ends on the floor and at the wall across.
          float floor_ = ray.y < - 1e-4 ? ( uEnds.y - eye.y ) / ray.y : 1e6, wall = ray.z < - 1e-4 ? ( uEnds.z - eye.z ) / ray.z : 1e6;
          out_ = min( out_, min( floor_, wall ) );
          float through = max( out_ - in_, 0.0 ) * far;
          if ( through < 0.01 ) discard;
          vec3 sum = vec3( 0.0 );
          float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
          for ( int i = 0; i < 12; i ++ ) {
            float t = mix( in_, out_, ( float( i ) + grain ) / 12.0 );
            vec3 p = eye + ray * t;
            vec2 q = back( p );
            vec2 edge = smoothstep( vec2( 0.0 ), vec2( 0.3, 0.2 ), min( q, vec2( uEnds.w, 1.0 ) - q ) ); // soft: the glass spreads it
            float fallen = ( uEnds.x - p.z ) / chWay.z, clear_ = texture( chShade, ( chShadeAt * vec4( p, 1.0 ) ).xyz ); // not where a wall or the pulpit stands in it
            sum += textureLod( chGlass, uOn.xy + vec2( q.x, 1.0 - q.y ) * uOn.zw, 3.9 + min( fallen * 0.14, 1.4 ) ).rgb * clear_ * edge.x * edge.y * ( 0.75 + 0.5 * sin( p.x * 1.9 + p.y * 2.7 + uTime * 0.13 ) * sin( p.z * 2.3 - uTime * 0.09 ) );
          }
          float mu = dot( normalize( ray ), chWay ), phase = 0.42 / pow( 1.35 - 0.85 * mu, 1.5 );
          vec3 c = chSunlight * sum / 9.5 * through * uAir * phase;
          gl_FragColor = vec4( min( c, vec3( 20.0 ) ), 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.made.push(m);
    return (this.air = m);
  }

  /** Once: what stands in the coloured light, seen from its sun, a room at a time between the game's pictures. */
  async castOnce(renderer: THREE.WebGLRenderer, rooms: RoomThings[], between: Between): Promise<void> {
    if (!this.fine) return;
    const { target, matrix } = await depthFromSun(renderer, rooms, this.head, this.at, between);
    this.shade?.dispose();
    this.shade = target;
    this.uniforms.chShade.value = target.depthTexture;
    this.uniforms.chShadeAt.value = matrix;
  }

  /** How many of the small candles burn (0 to 1 of the stand). */
  lit(share: number): void {
    this.candles = share;
  }

  /** The rooms' light in the windows, for who is out of doors, at any distance. */
  evening(night: number): void {
    this.outer.emissive.setRGB(1, 0.66, 0.36).multiplyScalar(2.3 * Math.max(0, night - 0.12) * (0.3 + 0.7 * powerLeft.value));
  }

  /**
   * The light now: `night` 0 to 1, `sun` 0 to 1 of a clear midwinter noon's and `tint` its colour beside that one's,
   * `through`: how much of the game's own sun is drawn falling in by the doors.
   */
  day(night: number, sun: number, through: number, tint: THREE.Color): void {
    this.gains.lamps = THREE.MathUtils.lerp(GAINS.lamps, EVENING.lamps, night); // on a horror night only the candles are left (cafeRoomsLook.ts day)
    this.gains.flames = THREE.MathUtils.lerp(GAINS.flames, EVENING.flames, night);
    this.rooms.day(night, sun, through);
    (this.uniforms.chSunlight.value as THREE.Color).copy(SUNLIGHT).multiply(tint).multiplyScalar(sun);
    const u = this.inner.uniforms;
    const day = Math.max(0, 1 - night);
    (u.uSky.value as THREE.Color).setRGB(1.02, 1.0, 0.97).multiplyScalar(SKY * day + 0.004);
    (u.uRoom.value as THREE.Color).setRGB(1, 0.72, 0.42).multiplyScalar(1.1);
    u.uSun.value = sun;
    const { head } = this;
    const [su, sy, sn] = head.sun;
    (u.uSunWay.value as THREE.Vector3).set(su * head.u[0] + sn * head.d[0], sy, su * head.u[1] + sn * head.d[1]);
    this.evening(night);
    (this.see.uniforms.uGlow.value as THREE.Color).setRGB(0.09, 0.05, 0.024).multiplyScalar(night * (0.3 + 0.7 * powerLeft.value));
    if (this.air) this.air.uniforms.uAir.value = AIR;
  }

  tick(t: number): void {
    this.rooms.tick(t);
    const waver = 1 + 0.05 * Math.sin(t * 7.3) * Math.sin(t * 2.9) + 0.04 * Math.sin(t * 17.1);
    (this.uniforms.chStand.value as THREE.Vector4).w = this.candles * this.head.candles.length * CANDLE * waver;
    if (this.air) this.air.uniforms.uTime.value = t % 600;
  }

  dispose(): void {
    this.rooms.dispose();
    this.shade?.dispose();
    for (const m of this.made) m.dispose();
    this.pictures.glass.dispose();
    this.pictures.art?.dispose();
  }
}
