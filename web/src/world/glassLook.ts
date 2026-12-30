import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { EVENING, eveningClock } from './evening';
import { DRAPES_GLSL } from './drapes';
import { cardsBuilt } from './leafCards';
import { mood } from './mood';
import { paneRooms } from './paneRooms';
import { powerLeft } from './power';
import { reflectionLayers, withoutDetail } from './reflections';
import { seasonNow } from './season';
import { wet, wetState } from './wetGround';

/**
 * Glass that looks like glass: it mirrors the sky and the street round it, more the flatter it is seen (fresnel), over
 * what is behind it. Three kinds:
 *
 * - The windows of our own building models (the school, the church, the café, the houses round the square, Molenhoek,
 *   the houses at home), which have no inside: `glassOnModel` turns their flat dark glass into double glazing over a
 *   room. The room is worked out per pixel of glass from the view ray (interior mapping), in boxes of the world's own
 *   grid along the wall (3.6 m wide, a storey 3 m high, 2.5 to 5 m deep), so no window needs anything of its own: walls,
 *   a floor and a ceiling, a blind half down in some, and at night a warm lamp in about two rooms in five. But on a phone
 *   each window has a room of its own, laid out from its middle, foot and size (world/paneRooms.ts): the floor under it,
 *   furniture at the back, a table under a lamp, things on the sill, and lights in the weeks round Christmas. The church's
 *   stained glass keeps its colours, dim by day and softly lit from inside at night. Low and phones: a flat back wall.
 * - Glass with a real inside behind it (the main house's windows and doors, the bus shelter's and the school's clear
 *   glass): `clearGlass` keeps it see-through, but the reflection is no longer thinned with the glass's opacity: as
 *   real glass, it lets through what it does not reflect.
 * - The open-data houses' windows (world/windows.ts) keep their curtains and rooms and take the street's reflection.
 *
 * What they mirror: on Medium and up, a picture of the scene all round the eye (a cube of six views, 256 pixels each,
 * GlassProbe), one to three views drawn each frame by the preset, so it is new every six, three or two frames; a glass reads it as if the street
 * round it were a box about 36 m across (box projection), so a window across the street shows the houses behind you
 * where they stand. Far from the eye, and on Low, the sky's photo (the scene's environment light) as before.
 *
 * In the rain, and as long as it is wet after, drops bead on the glass and run down it in streaks, each bending what
 * the glass mirrors (Medium and up, near the eye, where a drop is bigger than a pixel).
 *
 * Bright things mirrored are kept under what half floats hold (65504): an iPhone stores more as infinity.
 */

/** Shared by every glass: the probe's picture and where it was taken, the night, the rain. */
export const glass = {
  probe: { value: null as THREE.Texture | null },
  probeAt: { value: new THREE.Vector3() },
  probeOn: { value: 0 },
  night: { value: 0 },
  /** 1 on Medium and up: the rooms and the drops (a branch on a uniform, the same for every pixel) */
  fine: { value: 1 },
  /** How strongly clear glass mirrors: less to an eye in a home's lit rooms (world/insides.ts), where the pane of an open door laid the sky over the wall behind it */
  clear: { value: 1 },
  /** The same for the sheets of glass that stand in those rooms: none of the street in them, the room itself (world/homePanes.ts) */
  indoors: { value: 1 },
  /** 1 while the Christmas things stand out (world/season.ts): candle arches, stars and strings of lights in some windows */
  xmas: { value: 0 },
};

/** A room's own numbers, from where its window is (world/modelLight.ts lights the ground by the same). */
export const GLASS_HASH = /* glsl */ `
float glassHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}`;
const PARS = /* glsl */ `
uniform samplerCube glassProbe;
uniform vec3 glassProbeAt;
uniform float glassProbeOn;
uniform float glassNight;
uniform float glassPower;
uniform float glassFine;
uniform float wetAmount;
uniform float wetRain;
uniform float wetTime;
${GLASS_HASH}
${DRAPES_GLSL}
// The street round the probe as a box: where a ray from p leaves it, as seen from the probe.
vec3 glassBox( vec3 p, vec3 r ) {
  r = vec3( abs( r.x ) < 1e-4 ? 1e-4 : r.x, abs( r.y ) < 1e-4 ? 1e-4 : r.y, abs( r.z ) < 1e-4 ? 1e-4 : r.z );
  vec3 lo = glassProbeAt + vec3( -18.0, -3.0, -18.0 );
  vec3 hi = glassProbeAt + vec3( 18.0, 40.0, 18.0 );
  vec3 out3 = max( ( lo - p ) / r, ( hi - p ) / r );
  return p + r * max( min( min( out3.x, out3.y ), out3.z ), 0.0 ) - glassProbeAt;
}
// Drops on a pane in the rain: beads, and now and then one running down with a trail. s along the pane, y up (m).
// Returns how they tilt the surface (along, up) and how much of the pane they cover.
vec3 glassDrops( float s, float y, float t, float wetness, float rain ) {
  vec2 tilt = vec2( 0.0 );
  float cover = 0.0;
  // Beads in a grid of 2.5 cm: about half the cells have one while it rains, fewer as it dries.
  vec2 g = vec2( s, y ) / 0.025;
  vec2 c = floor( g );
  float h = glassHash( c );
  if ( h < 0.55 * wetness ) {
    vec2 at = c + 0.25 + 0.5 * vec2( glassHash( c + 3.7 ), glassHash( c + 9.1 ) );
    vec2 d = ( g - at ) * 0.025;
    float r = 0.002 + 0.004 * glassHash( c + 5.3 );
    float k = dot( d, d ) / ( r * r );
    if ( k < 1.0 ) {
      tilt += d / r * 0.6;
      cover = max( cover, 1.0 - k );
    }
  }
  // Running drops: one in some of the 5 cm columns, at its own pace, leaving a thin wet trail.
  float col = floor( s / 0.05 );
  float hc = glassHash( vec2( col, 7.0 ) );
  if ( rain > 0.0 && hc < 0.5 * rain ) {
    float x = ( fract( s / 0.05 ) - 0.5 ) * 0.05 + 0.008 * sin( y * 23.0 + hc * 40.0 );
    float speed = 0.06 + 0.12 * glassHash( vec2( col, 1.0 ) );
    float head = 1.6 - mod( t * speed + hc * 1.6, 1.6 ); // metres down its run, repeating
    float v = mod( y, 1.6 ) - head; // above the head: the trail
    float rh = 0.003;
    vec2 d = vec2( x, v );
    float k = dot( d, d ) / ( rh * rh );
    if ( k < 1.0 ) {
      tilt += d / rh * 0.7;
      cover = max( cover, 1.0 - k );
    } else if ( v > 0.0 && v < 0.25 && abs( x ) < 0.0012 ) {
      tilt.x += x / 0.0012 * 0.25;
      cover = max( cover, 0.5 * ( 1.0 - v / 0.25 ) );
    }
  }
  return vec3( tilt, cover );
}
`;

/** After the normal is known: the drops tilt it (Medium and up, while wet, near enough for a drop to be seen). */
const DROPS = /* glsl */ `
if ( glassFine > 0.5 && wetAmount > 0.05 ) {
  vec3 gdP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 gdN = normalize( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz );
  if ( abs( gdN.y ) < 0.5 ) {
    vec3 gdAlong = normalize( vec3( gdN.z, 0.0, - gdN.x ) + vec3( 1e-5, 0.0, 0.0 ) );
    float gdS = dot( gdP, gdAlong );
    float gdPx = max( fwidth( gdS ), fwidth( gdP.y ) );
    float gdSeen = 1.0 - smoothstep( 0.002, 0.006, gdPx );
    if ( gdSeen > 0.0 ) {
      vec3 gd = glassDrops( gdS, gdP.y, wetTime, wetAmount, wetRain );
      vec3 gdTilt = ( gdAlong * gd.x + vec3( 0.0, gd.y, 0.0 ) ) * gdSeen;
      normal = normalize( normal + ( viewMatrix * vec4( gdTilt, 0.0 ) ).xyz );
      glassWater = gd.z * gdSeen;
    }
  }
}
`;

/** Where the light is put together: the probe's picture in place of the sky's, near the eye. */
const PROBE = /* glsl */ `
#if defined( RE_IndirectSpecular )
if ( glassProbeOn > 0.5 ) {
  vec3 gpP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 gpE = abs( gpP - glassProbeAt ) / vec3( 18.0, 40.0, 18.0 );
  float gpIn = 1.0 - smoothstep( 0.75, 1.0, max( max( gpE.x, gpE.z ), gpE.y ) );
  if ( gpIn > 0.0 ) {
    vec3 gpR = normalize( ( vec4( reflect( - geometryViewDir, geometryNormal ), 0.0 ) * viewMatrix ).xyz );
    vec3 gpD = glassBox( gpP, gpR );
    #ifdef GLASS_SOFT
      // Large panes one stands close to: the picture's pixels, a third of a degree each, showed as steps. Four reads round the spot.
      vec3 gpU = normalize( cross( gpD, abs( gpD.y ) < 0.7 * length( gpD ) ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) ) * 0.005 * length( gpD );
      vec3 gpV = cross( normalize( gpD ), gpU );
      vec3 gpC = 0.25 * ( min( textureLod( glassProbe, gpD + gpU + gpV, 0.0 ).rgb, vec3( 20000.0 ) ) + min( textureLod( glassProbe, gpD + gpU - gpV, 0.0 ).rgb, vec3( 20000.0 ) )
        + min( textureLod( glassProbe, gpD - gpU + gpV, 0.0 ).rgb, vec3( 20000.0 ) ) + min( textureLod( glassProbe, gpD - gpU - gpV, 0.0 ).rgb, vec3( 20000.0 ) ) );
    #else
      vec3 gpC = min( textureLod( glassProbe, gpD, 0.0 ).rgb, vec3( 20000.0 ) );
    #endif
    #ifdef USE_ENVMAP
      gpC *= envMapIntensity;
    #endif
    radiance = mix( radiance, gpC, gpIn );
  }
}
#endif
`;

const CLAMP = 'gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 60000.0 ) );';

interface Shader {
  uniforms: Record<string, { value: unknown }>;
  fragmentShader: string;
}

/**
 * Let a glass mirror the street round the eye and take the rain's drops (in its onBeforeCompile; again does nothing).
 * Leaves `glassWater` (0 to 1: a drop or a trail here) for the rest of the shader.
 */
export function probeOn(shader: Shader): void {
  const f = shader.fragmentShader;
  if (shader.uniforms.glassProbe || !f.includes('#include <normal_fragment_maps>') || !f.includes('#include <lights_fragment_end>')) return;
  Object.assign(shader.uniforms, {
    glassProbe: glass.probe, glassProbeAt: glass.probeAt, glassProbeOn: glass.probeOn, glassNight: glass.night, glassPower: powerLeft, glassFine: glass.fine,
    wetAmount: wet.amount, wetRain: wet.rain, wetTime: wet.time,
  });
  shader.fragmentShader = f
    .replace('#include <common>', `#include <common>\n${PARS}\nfloat glassWater = 0.0;`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${DROPS}`)
    .replace('#include <lights_fragment_end>', `${PROBE}\n#include <lights_fragment_end>`)
    .replace('#include <dithering_fragment>', f.includes(CLAMP) ? '#include <dithering_fragment>' : `${CLAMP}\n#include <dithering_fragment>`);
}

/**
 * The room behind a window of a model with no inside, in place of its colour; at night a lamp in some rooms, and the
 * curtains drawn in some, by the same rules as the other houses' (world/evening.ts). Rooms are
 * boxes of a grid along the wall, so neighbouring windows of one room agree. Stained glass (a colour map) keeps its
 * colours instead.
 */
const ROOM = /* glsl */ `
vec3 glassRoomLight = vec3( 0.0 );
float grShut = 0.0; // 1 where a roller shutter outside covers the glass: lit by the sun, matt, mirrors nothing
{
  vec3 grP = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 grV = normalize( grP - cameraPosition );
  vec3 grN = normalize( ( vec4( vNormal, 0.0 ) * viewMatrix ).xyz );
  if ( dot( grN, grV ) > 0.0 ) grN = - grN;
  vec3 grIn = normalize( vec3( - grN.x, 0.0, - grN.z ) + vec3( 1e-5, 0.0, 0.0 ) );
  vec3 grAlong = vec3( grIn.z, 0.0, - grIn.x );
  // The view ray and the spot in the room's frame: x along the wall, y up, z into the room.
  vec3 grD = vec3( dot( grV, grAlong ), grV.y, max( dot( grV, grIn ), 0.02 ) );
  vec3 grO = vec3( dot( grP, grAlong ), grP.y, 0.0 );
  vec2 grCell = floor( vec2( grO.x / 3.6, grO.y / 3.0 ) );
  float grFloor = grCell.y * 3.0;
  float grCeil = grFloor + 3.0;
  float grTop = grCeil; // what the coverings hang from
  float grLeft = grCell.x * 3.6;
  float grWide = 3.6;
  #ifdef GLASS_ROOMS
    // The window's own room: its floor 2.35 m under the window's head (a door's and a window's heads are in line).
    float grMid = dot( vPaneAt, grAlong );
    bool grPane = vPaneSize.x > 0.0;
    if ( grPane ) {
      grTop = vPaneAt.y + vPaneSize.y;
      grCell = floor( vec2( grMid / 3.6, grTop / 3.0 ) );
      grFloor = min( vPaneAt.y, grTop - 2.35 );
      grCeil = max( grTop + 0.2, grFloor + 2.6 );
      grWide = max( 3.2, vPaneSize.x + 1.0 );
      grLeft = grMid - 0.5 * grWide + ( glassHash( grCell + 5.7 ) - 0.5 ) * ( grWide - vPaneSize.x - 0.3 );
    }
  #endif
  float grWall = floor( grIn.x * 4.0 + 0.5 ) * 7.0 + floor( grIn.z * 4.0 + 0.5 ) * 13.0; // the wall's side
  vec4 grH = vec4( glassHash( grCell + grWall * 1.31 ), glassHash( grCell * 1.7 + grWall + 4.1 ), glassHash( grCell + grWall + 8.3 ), glassHash( grCell * 0.7 + grWall + 2.9 ) );
  // Its evening: how its lamps burn, how white, a television, how far its curtains are drawn. One household for the windows round about.
  float grHome = 0.5;
  #ifdef GLASS_ROOMS
    if ( grPane ) grHome = glassHash( floor( vPaneAt.xz / 14.0 ) + 3.3 );
  #endif
  vec4 grEve = eveningRoom( grH.y, grHome, 0.4, glassNight, glassPower, glassTime );
  #ifdef GLASS_ROOMS
    // Half of the rooms with a screen on the cupboard (glassFurnish) have it on, with little else.
    float grKind = fract( grH.w * 23.7 );
    if ( grPane && grEve.x > 0.0 && grKind > 0.62 && grKind < 0.82 && fract( grH.x * 41.7 ) < 0.5 ) grEve = vec4( 0.12, 0.7, 1.0, grEve.w );
  #endif
  vec3 grLamp = eveningLamp( grEve.y ) * grEve.x;
  #ifdef GLASS_STAINED
    // Stained glass: its own colours, dim by day (the nave behind is dark), softly lit from inside at night.
    vec3 grSeen = diffuseColor.rgb;
    diffuseColor.rgb = grSeen * 0.35;
    glassRoomLight = grSeen * 0.3;
    grLamp = vec3( 1.0, 0.8, 0.55 ); // the whole nave, softly
  #elif defined( GLASS_DRAWN )
    // Every curtain drawn: linen in folds a hand behind the glass, and no room to look into. In a flat roof a milky dome.
    float gdX = grO.x + grD.x / grD.z * 0.16;
    float gdFold = drapeFolds( gdX, grO.y, 0.37 );
    vec3 gdLinen = abs( grN.y ) > 0.5 ? vec3( 0.6 ) : vec3( 0.62, 0.57, 0.48 ) * gdFold;
    diffuseColor.rgb = gdLinen * 0.45;
    // Lit from behind by lamps standing about: brighter where one is near, softly, and the folds dark where the linen lies double.
    float gdNear = 0.5 + 0.5 * sin( gdX * 0.9 + grWall ) * sin( gdX * 0.37 + 2.0 );
    float gdGlow = 0.18 + 0.62 * gdNear * gdNear;
    #ifdef GLASS_ROOMS
      // In a window of its own: from one lamp, darker to the sides and the hem (world/drapes.ts).
      if ( grPane && abs( grN.y ) < 0.5 ) gdGlow = 0.62 * drapeGlow( vec2( gdX - grMid + 0.5 * vPaneSize.x, grO.y - vPaneAt.y ), vPaneSize, vPaneSize * vec2( 0.3 + 0.4 * grH.z, 0.5 ) );
    #endif
    glassRoomLight = gdLinen * gdFold * gdGlow;
    grLamp = eveningLamp( 0.35 );
  #else
    vec3 grWallC = mix( vec3( 0.72, 0.68, 0.6 ), vec3( 0.5, 0.52, 0.55 ), grH.x );
    vec3 grAlbedo;
    float grFar = 1.0;
    float grGlow = 0.5;
    if ( glassFine > 0.5 ) {
      float depth = mix( 2.5, 5.0, grH.x );
      vec3 lo = vec3( grLeft, grFloor, 0.0 );
      vec3 hi = vec3( lo.x + grWide, grCeil, depth );
      vec3 d = vec3( abs( grD.x ) < 1e-4 ? 1e-4 : grD.x, abs( grD.y ) < 1e-4 ? 1e-4 : grD.y, grD.z );
      vec3 t3 = ( mix( lo, hi, step( 0.0, d ) ) - grO ) / d;
      float t = min( min( t3.x, t3.y ), t3.z );
      vec3 q = grO + d * t;
      vec3 e = min( q - lo, hi - q );
      float corner;
      if ( t == t3.z ) {
        grAlbedo = grWallC;
        corner = min( e.x, e.y );
        #ifdef GLASS_ROOMS
        if ( grPane ) glassFurnish( vec2( q.x - 0.5 * ( lo.x + hi.x ), q.y - lo.y ), grWide, grH, grAlbedo );
        else
        #endif
        // A cupboard or a desk against the back wall in some rooms.
        if ( grH.w > 0.4 && q.y - lo.y < 0.85 && abs( q.x - lo.x - 1.8 + ( grH.w - 0.7 ) * 2.0 ) < 0.9 ) grAlbedo = mix( vec3( 0.25, 0.17, 0.1 ), vec3( 0.55, 0.53, 0.5 ), fract( grH.w * 7.0 ) );
      } else if ( t == t3.x ) {
        grAlbedo = grWallC * 0.85;
        corner = min( e.y, e.z );
      } else if ( d.y < 0.0 ) {
        grAlbedo = mix( vec3( 0.35, 0.24, 0.14 ), vec3( 0.3, 0.3, 0.29 ), step( 0.5, grH.z ) );
        corner = min( e.x, e.z );
      } else {
        grAlbedo = vec3( 0.8, 0.79, 0.77 );
        corner = min( e.x, e.z );
      }
      float ao = 0.5 + 0.5 * smoothstep( 0.0, 0.4, corner );
      grFar = ( 1.0 - 0.55 * q.z / depth ) * ao;
      vec3 toLamp = vec3( 0.5 * ( lo.x + hi.x ), hi.y - 0.3, depth * 0.5 ) - q;
      grGlow = ao / ( 1.0 + 0.4 * dot( toLamp, toLamp ) );
      #ifdef GLASS_ROOMS
      if ( grPane && fract( grH.z * 5.3 ) > 0.4 && t > 0.5 * depth / d.z ) {
        // Halfway into the room: a table with a lamp hanging over it.
        vec3 a = grO + d * ( 0.5 * depth / d.z );
        vec2 m = vec2( abs( a.x - 0.5 * ( lo.x + hi.x ) ), a.y - lo.y );
        if ( m.y < 0.76 && m.x < 0.72 && ( m.y > 0.715 || abs( m.x - 0.62 ) < 0.03 ) ) {
          grAlbedo = mix( vec3( 0.3, 0.19, 0.1 ), vec3( 0.62, 0.6, 0.56 ), step( 0.6, fract( grH.y * 11.1 ) ) );
          grFar = 0.7;
          grGlow = 0.5;
        } else if ( m.y > 1.62 && ( m.y < 1.84 ? m.x < mix( 0.21, 0.05, ( m.y - 1.62 ) / 0.22 ) : m.x < 0.008 ) ) {
          grAlbedo = mix( vec3( 0.1 ), vec3( 0.75, 0.68, 0.55 ), step( 0.45, fract( grH.x * 7.9 ) ) );
          grFar = 0.75;
          grGlow = m.y < 1.84 ? 1.6 : 0.1; // the shade glows
        }
      }
      #endif
    } else {
      grAlbedo = grWallC * 0.8;
    }
    // A blind half down in some rooms, right behind the glass.
    float grBlind = glassBlind( grO.y, grTop / 3.0 - 1.0, grH.w );
    vec3 grBlindC = mix( vec3( 0.85, 0.83, 0.78 ), vec3( 0.42, 0.42, 0.44 ), step( 0.6, grH.x ) );
    // The model's own pane colour: lighter where it has net curtains (tools/town/town.py, tools/molenhoek.py).
    float grModelNets = smoothstep( 0.1, 0.18, dot( diffuseColor.rgb, vec3( 0.3333 ) ) );
    // Or a warm colour of its own: a dyed curtain the model hung there, in its own folds (town.py drapes).
    vec3 grDyed = diffuseColor.rgb;
    float grDyedA = step( 0.1, grDyed.r - grDyed.g );
    // By day the room is lit through the windows and seen through two panes: dim.
    diffuseColor.rgb = mix( grAlbedo * grFar * 0.2, grBlindC * 0.35, grBlind );
    glassRoomLight = mix( grAlbedo * grGlow * 2.2, grBlindC * 0.5, grBlind );
    if ( glassFine > 0.5 ) {
      // What else hangs in the window, room by room (Medium and up): net curtains where the model has them and in
      // some more rooms, a curtain drawn to one side, venetian blinds part way down, or a roller shutter outside,
      // part way or all the way down. The rest stay open onto the room.
      float grS = glassHash( grCell * 2.3 + grWall + 17.7 );
      float grUp = grO.y - grTop + 3.0; // metres up a storey whose top is the window's
      float grAlong = grO.x - grLeft; // and along it
      vec3 grCover = vec3( 0.0 ); // the covering's colour by day
      float grCoverA = 0.0;       // how much of the pane it covers
      float grThrough = 0.0;      // how much of a lamp behind it shows through at night
      // Nets where the model has them (in nine rooms in ten: the odd one has taken them down) and in some rooms more;
      // over them, or over the bare glass, the odd curtain, blind or shutter.
      float grNets = max( grModelNets * step( 0.1, fract( grS * 41.3 ) ), step( grS, 0.12 ) );
      if ( grNets > 0.0 ) {
        // Net curtains (vitrage): white sheer in fine gathers, which fade out before they are a pixel wide.
        float g = grO.x * 22.0;
        float gp = clamp( fwidth( g ) * 2.0, 0.0, 1.0 );
        float gather = mix( 0.8 + 0.2 * cos( g * 6.28318 ), 0.9, gp );
        grCover = vec3( 0.42, 0.41, 0.39 ) * gather;
        grCoverA = 0.82 * grNets;
        grThrough = 0.6;
        #ifdef GLASS_ROOMS
        if ( grPane ) {
          // Not a sheet of white: wide soft folds, and hung in one of three ways, the same in a household's windows.
          grCover *= 0.8 + 0.14 * cos( grO.x * 9.0 + 2.0 * sin( grO.x * 3.1 ) );
          float up = ( grO.y - vPaneAt.y ) / vPaneSize.y;
          float off = abs( grO.x - grMid ) / ( 0.5 * vPaneSize.x );
          float way = fract( grS * 57.1 );
          float hem = 0.012 * abs( sin( grO.x * 26.0 ) );
          if ( vPaneSize.y < 1.9 && way < 0.4 ) grCoverA *= step( up, 0.52 + hem ); // over the lower half
          else if ( vPaneSize.x > 0.7 && way < 0.7 ) grCoverA *= max( step( 0.86 * pow( max( 1.0 - up, 0.0 ), 0.55 ), off ), step( 0.93, up ) ); // swept to the sides
          else grCoverA *= step( 0.03 + hem, up );
        }
        #endif
      }
      if ( grS > 0.12 && grS < 0.3 ) {
        // A curtain drawn back to one side: a panel half a metre to a metre wide in soft folds, in a muted colour.
        float c = 3.6 * fract( grS * 7.3 );
        float half_ = mix( 0.25, 0.45, fract( grS * 13.1 ) );
        #ifdef GLASS_ROOMS
        // At one side of its window.
        if ( grPane ) c = grMid - grLeft + ( fract( grS * 7.3 ) < 0.5 ? -1.0 : 1.0 ) * ( 0.5 * vPaneSize.x - 0.7 * half_ );
        #endif
        if ( abs( grAlong - c ) < half_ ) {
          float k = fract( grS * 29.7 );
          vec3 cloth = k < 0.3 ? vec3( 0.55, 0.5, 0.42 ) : k < 0.5 ? vec3( 0.2, 0.22, 0.27 ) : k < 0.65 ? vec3( 0.36, 0.12, 0.1 ) : k < 0.8 ? vec3( 0.42, 0.42, 0.4 ) : vec3( 0.24, 0.3, 0.22 );
          float fold = 0.62 + 0.38 * ( 0.5 + 0.5 * cos( ( grAlong - c ) / half_ * 9.4 ) );
          grCover = cloth * fold * 0.45;
          grCoverA = 1.0;
          grThrough = 0.35;
        }
      } else if ( grS > 0.3 && grS < 0.38 ) {
        // Venetian blinds let down from the top: slats 3 cm apart, a little open.
        float bottom = 3.0 - mix( 0.6, 2.4, fract( grS * 11.3 ) );
        if ( grUp > bottom ) {
          float s = fract( grO.y / 0.03 );
          float k = fract( grS * 5.9 );
          vec3 slat = k < 0.5 ? vec3( 0.62, 0.61, 0.58 ) : k < 0.75 ? vec3( 0.3, 0.3, 0.3 ) : vec3( 0.32, 0.22, 0.13 );
          float sp = clamp( fwidth( grO.y / 0.03 ) * 1.5, 0.0, 1.0 );
          grCover = slat * 0.45 * mix( s > 0.22 ? 0.6 + 0.4 * ( s - 0.22 ) / 0.78 : 0.15, 0.7, sp );
          grCoverA = 1.0;
          grThrough = 0.15;
        }
      } else if ( grS > 0.38 && grS < 0.5 ) {
        // A roller shutter outside the glass: aluminium slats 4.5 cm high, part way down or shut (let down in the
        // evening, where others draw the curtains); nothing shows through it, and it mirrors nothing.
        float bottom = ( 3.0 - mix( 0.9, 3.0, fract( grS * 17.9 ) ) ) * ( 1.0 - grEve.w );
        if ( grUp > bottom ) {
          float k = fract( grS * 3.7 );
          vec3 alu = k < 0.4 ? vec3( 0.7, 0.69, 0.66 ) : k < 0.7 ? vec3( 0.42, 0.42, 0.41 ) : k < 0.9 ? vec3( 0.09, 0.1, 0.11 ) : vec3( 0.56, 0.5, 0.4 );
          float s = fract( grO.y / 0.045 );
          float sp = clamp( fwidth( grO.y / 0.045 ) * 1.5, 0.0, 1.0 );
          float groove = mix( 0.75 + 0.25 * smoothstep( 0.0, 0.15, s ) * smoothstep( 1.0, 0.8, s ), 0.92, sp );
          float bar = grUp - bottom < 0.05 ? 0.6 : 1.0; // its bottom rail
          grCover = alu * groove * bar;
          grCoverA = 1.0;
          grShut = 1.0;
        }
      }
      #ifdef GLASS_ROOMS
      if ( grPane && grShut < 0.5 && abs( grO.x - grMid ) >= 0.5 * vPaneSize.x * ( 1.0 - grEve.w ) && grEve.w > 0.0 ) {
        // Drawn for the evening: two curtains that slide to the middle, brightest where a lamp stands behind them (world/drapes.ts).
        float k = fract( grS * 29.7 );
        vec3 cloth = k < 0.35 ? vec3( 0.62, 0.55, 0.44 ) : k < 0.55 ? vec3( 0.5, 0.48, 0.45 ) : k < 0.7 ? vec3( 0.42, 0.16, 0.12 ) : k < 0.85 ? vec3( 0.6, 0.46, 0.26 ) : vec3( 0.26, 0.32, 0.24 );
        float fold = drapeFolds( grO.x - grMid, grO.y, grS );
        grCover = cloth * fold * 0.45;
        grCoverA = 1.0;
        grThrough = fold * drapeGlow( vec2( grO.x - grMid + 0.5 * vPaneSize.x, grO.y - vPaneAt.y ), vPaneSize, vPaneSize * vec2( 0.2 + 0.6 * fract( grS * 5.3 ), 0.5 ) );
      }
      #endif
      if ( grDyedA > 0.5 ) {
        grCover = grDyed * 0.8;
        grCoverA = 1.0;
        grThrough = 0.7;
        grShut = 0.0;
      }
      #ifdef GLASS_ROOMS
      glassScreenAt *= ( 1.0 - grCoverA ) * ( 1.0 - grBlind ); // a screen stands behind what hangs there: the cloth takes its glow, not its picture
      #endif
      diffuseColor.rgb = mix( diffuseColor.rgb, grCover, grCoverA );
      // At night a lit room's lamp shines through nets and curtains, dimly through blinds, not through a shutter.
      glassRoomLight = mix( glassRoomLight, ( grCover * 2.0 + vec3( 0.06 ) ) * grThrough, grCoverA );
      #ifdef GLASS_ROOMS
      if ( grPane && grShut < 0.5 && vPaneSize.x > 0.45 && vPaneSize.y > 0.5 ) {
        // On the sill, 10 cm behind the glass, and in front of what hangs there.
        vec2 s = vec2( grO.x - grMid, grO.y - vPaneAt.y ) + grD.xy / grD.z * 0.1;
        float k = glassHash( vec2( floor( grMid * 7.0 ), floor( vPaneAt.y * 5.0 ) ) + grWall );
        vec4 thing = glassOnSill( s, vPaneSize, k );
        diffuseColor.rgb = mix( diffuseColor.rgb, thing.rgb * 0.42, thing.a );
        glassScreenAt *= 1.0 - thing.a;
        glassRoomLight *= 1.0 - 0.94 * thing.a; // dark against a lit room
      }
      #endif
    }
  #endif
  if ( grEve.z > 0.5 ) grLamp += eveningScreen( grH.y, glassTime );
  glassRoomLight *= grLamp * eveningGlow( glassNight );
  #if ! defined( GLASS_STAINED ) && ! defined( GLASS_DRAWN )
    glassRoomLight *= 0.6; // at full strength a room burnt out to one cream colour, its furniture gone
  #endif
  #ifdef GLASS_ROOMS
    if ( grEve.z > 0.5 ) glassRoomLight += eveningScreen( grH.y, glassTime ) * 5.0 * glassScreenAt * eveningGlow( glassNight );
    glassRoomLight += glassFestive * mix( 0.35, 1.0, glassNight );
  #endif
  glassRoomLight *= glassPower; // dark on a horror night (power.ts)
}
`;
const ROOM_PARS = /* glsl */ `
uniform float glassTime;
${EVENING}
// How far a blind is down at this height of its storey (0 or 1): in about one room in four, down to a third to two thirds.
float glassBlind( float y, float storey, float h ) {
  if ( h > 0.25 ) return 0.0;
  float bottom = storey * 3.0 + 3.0 - ( 0.9 + 1.4 * fract( h * 13.0 ) );
  return step( bottom, y );
}
`;

/** Not on a phone: what stands in the rooms and on the sills. In metres, drawn flat on the back wall or a hand behind the glass. */
const THINGS = /* glsl */ `
float glassHash( vec2 p ); // PARS has it
uniform float glassXmas;
flat varying vec3 vPaneAt;   // the window's middle at its foot, in the world
flat varying vec2 vPaneSize; // its width (0: no window) and its height
vec3 glassFestive = vec3( 0.0 ); // the Christmas lights' own light
float glassScreenAt = 0.0; // 1 where a television stands
// Against the back wall: m.x from the room's middle, m.y up from its floor; h the room's own numbers.
void glassFurnish( vec2 m, float wide, vec4 h, inout vec3 c ) {
  float kind = fract( h.w * 23.7 );
  float px = ( fract( h.x * 17.3 ) - 0.5 ) * ( wide - 1.5 );
  vec2 ps = fract( h.z * 9.7 ) < 0.5 ? vec2( 0.2, 0.27 ) : vec2( 0.42, 0.28 );
  vec2 pd = ps - abs( m - vec2( px, 1.55 ) );
  if ( kind > 0.15 && min( pd.x, pd.y ) > 0.0 ) {
    // A picture: hills under a sky, in a dark frame.
    float hill = step( m.y - 1.55, 0.06 * sin( m.x * 11.0 + h.x * 40.0 ) - 0.03 );
    c = min( pd.x, pd.y ) < 0.028 ? vec3( 0.06, 0.05, 0.04 ) : mix( mix( vec3( 0.45, 0.55, 0.62 ), vec3( 0.75, 0.6, 0.42 ), fract( h.y * 31.0 ) ), vec3( 0.2, 0.26, 0.16 ), hill );
  }
  float x = m.x - ( fract( h.y * 13.9 ) - 0.5 ) * ( wide - 2.0 );
  float a = abs( x );
  if ( kind < 0.35 ) {
    // A sofa: its seat, back and arms.
    if ( a < 0.95 && m.y < ( a > 0.78 ? 0.6 : 0.82 ) && m.y > 0.07 ) {
      vec3 cloth = kind < 0.12 ? vec3( 0.2, 0.24, 0.3 ) : kind < 0.24 ? vec3( 0.42, 0.38, 0.32 ) : vec3( 0.3, 0.14, 0.09 );
      c = cloth * ( a > 0.78 ? 0.85 : m.y < 0.43 ? 1.0 : 0.72 ) * ( abs( m.y - 0.43 ) < 0.012 || ( a < 0.01 && m.y > 0.2 ) ? 0.5 : 1.0 );
    }
  } else if ( kind < 0.62 ) {
    // A bookcase.
    if ( a < 0.52 && m.y < 1.95 ) {
      vec3 wood = mix( vec3( 0.3, 0.2, 0.12 ), vec3( 0.66, 0.65, 0.62 ), step( 0.5, fract( h.x * 5.1 ) ) );
      float shelf = m.y / 0.325;
      float book = floor( x / 0.042 );
      float r = glassHash( vec2( book, floor( shelf ) ) + h.w * 37.0 );
      float up = fract( shelf );
      c = wood * 0.45;
      if ( a > 0.49 || up < 0.08 ) c = wood;
      else if ( r > 0.22 && up < 0.6 + 0.3 * r ) c = r < 0.4 ? vec3( 0.36, 0.1, 0.08 ) : r < 0.55 ? vec3( 0.1, 0.17, 0.28 ) : r < 0.7 ? vec3( 0.6, 0.56, 0.46 ) : r < 0.85 ? vec3( 0.13, 0.22, 0.15 ) : vec3( 0.55, 0.36, 0.12 );
    }
  } else if ( kind < 0.82 ) {
    // A low cupboard with a dark screen on it.
    if ( a < 0.85 && m.y < 0.55 && m.y > 0.08 ) c = mix( vec3( 0.34, 0.22, 0.13 ), vec3( 0.6, 0.6, 0.58 ), step( 0.5, fract( h.z * 3.3 ) ) ) * ( abs( fract( x / 0.57 + 0.5 ) - 0.5 ) < 0.012 ? 0.5 : 1.0 );
    else if ( a < 0.53 && m.y > 0.62 && m.y < 1.24 ) {
      c = vec3( 0.025 );
      glassScreenAt = 1.0;
    }
  } else if ( a < 0.46 && m.y < 2.08 ) {
    // A door in its frame.
    c = a > 0.4 || m.y > 2.02 ? vec3( 0.72, 0.71, 0.68 ) : ( abs( x - 0.33 ) < 0.03 && abs( m.y - 1.03 ) < 0.012 ? vec3( 0.2 ) : vec3( 0.58, 0.55, 0.5 ) );
  }
}
// One pot plant of long leaves, its pot's middle at 0.
void glassPlant( vec2 m, float k, float size, inout vec4 c ) {
  if ( m.y < 0.0 || abs( m.x ) > 0.32 * size || m.y > 0.6 * size ) return;
  for ( int i = 0; i < 9; i ++ ) {
    float r = fract( k * ( 17.3 + float( i ) * 5.9 ) );
    float t = ( ( float( i ) + r ) / 9.0 - 0.5 ) * 2.3;
    float high = ( 0.2 + 0.17 * fract( r * 7.7 ) ) * size;
    vec2 q = m - vec2( 0.0, 0.1 * size );
    q.x -= 0.6 * t * q.y * q.y / size; // each bends over to its own side
    vec2 b = vec2( q.x * cos( t ) - q.y * sin( t ), q.x * sin( t ) + q.y * cos( t ) );
    float along = b.y / high;
    if ( along > 0.0 && along < 1.0 && abs( b.x ) < 0.026 * size * sin( 3.1416 * pow( along, 0.7 ) ) )
      c = vec4( mix( vec3( 0.07, 0.15, 0.05 ), vec3( 0.2, 0.32, 0.11 ), r ) * ( 0.6 + 0.6 * along ), 1.0 );
  }
  if ( m.y < 0.13 * size && abs( m.x ) < ( 0.055 + 0.18 * m.y ) * size ) {
    vec3 pot = fract( k * 91.0 ) < 0.45 ? vec3( 0.5, 0.22, 0.12 ) : fract( k * 91.0 ) < 0.75 ? vec3( 0.72, 0.71, 0.68 ) : vec3( 0.16, 0.18, 0.2 );
    c = vec4( pot * ( 1.0 - 5.0 * abs( m.x ) / size ) * ( m.y > 0.108 * size ? 1.15 : 0.95 ), 1.0 );
  }
}
// What stands on a window's sill: s from its middle at its foot, size its width and height, k its own number.
vec4 glassOnSill( vec2 s, vec2 size, float k ) {
  vec4 c = vec4( 0.0 );
  float j = fract( k * 57.3 );
  float side = ( j - 0.5 ) * max( size.x - 0.5, 0.0 );
  if ( glassXmas > 0.5 && k > 0.62 ) {
    vec3 warm = vec3( 1.0, 0.62, 0.26 );
    if ( k < 0.78 ) {
      // A candle arch: seven lights on a stepped wooden foot.
      if ( abs( s.x ) < 0.24 && s.y > 0.0 && s.y < 0.34 ) {
        float n = floor( s.x / 0.066 + 0.5 );
        float x = s.x - n * 0.066;
        float top = 0.27 - 0.045 * abs( n );
        if ( abs( n ) < 3.5 ) {
          if ( s.y < 0.03 || ( abs( abs( s.x ) * 0.68 + s.y - 0.185 ) < 0.009 ) ) c = vec4( 0.5, 0.33, 0.18, 1.0 );
          if ( s.y > 0.03 && s.y < top - 0.02 && abs( x ) < 0.0075 ) c = vec4( 0.8, 0.77, 0.7, 1.0 );
          float d = length( vec2( x, ( s.y - top ) * 0.6 ) );
          glassFestive += warm * ( 5.0 * smoothstep( 0.011, 0.006, d ) + 0.5 * exp( - d * 46.0 ) );
        }
      }
    } else if ( k < 0.87 && size.y > 0.8 ) {
      // A paper star hanging, lit from inside.
      vec2 p = s - vec2( side * 0.6, size.y - 0.38 );
      float r = length( p );
      float a = abs( mod( atan( p.x, p.y ) + 0.6283, 1.2566 ) - 0.6283 ) / 0.6283;
      float edge = mix( 0.2, 0.08, pow( a, 0.62 ) );
      if ( r < edge ) {
        c = vec4( vec3( 0.85, 0.72, 0.5 ), 1.0 );
        glassFestive += vec3( 1.0, 0.55, 0.22 ) * 1.5 * ( 1.0 - 0.55 * r / edge ) * ( 0.75 + 0.25 * step( 0.05, a ) );
      }
      if ( abs( p.x ) < 0.004 && p.y > 0.15 ) c = vec4( vec3( 0.1 ), 1.0 );
    } else {
      // A string of small lights round the window.
      vec2 e = vec2( 0.5 * size.x - 0.09 - abs( s.x ), min( s.y - 0.06, size.y - 0.1 - s.y ) );
      vec2 at = e.x < e.y ? vec2( e.x, fract( s.y / 0.11 ) * 0.11 - 0.055 ) : vec2( e.y, fract( s.x / 0.11 ) * 0.11 - 0.055 );
      float d = length( at );
      glassFestive += warm * ( 4.0 * smoothstep( 0.009, 0.004, d ) + 0.35 * exp( - d * 60.0 ) );
    }
    return c;
  }
  if ( k < 0.26 ) glassPlant( s - vec2( side, 0.0 ), k * 3.7, 1.0, c );
  else if ( k < 0.36 ) {
    glassPlant( s - vec2( - 0.22 * size.x, 0.0 ), k * 2.9, 0.75, c );
    glassPlant( s - vec2( 0.2 * size.x, 0.0 ), k * 5.3, 0.9, c );
  } else if ( k < 0.46 ) {
    // A vase.
    vec2 m = s - vec2( side, 0.0 );
    float y = m.y / 0.27;
    if ( y > 0.0 && y < 1.0 ) {
      float r = 0.03 + 0.042 * sin( 3.1416 * pow( y, 0.75 ) ) + 0.012 * smoothstep( 0.86, 1.0, y );
      if ( abs( m.x ) < r ) {
        float f = m.x / r;
        c = vec4( ( j < 0.35 ? vec3( 0.16, 0.27, 0.36 ) : j < 0.7 ? vec3( 0.7, 0.68, 0.62 ) : vec3( 0.42, 0.2, 0.12 ) ) * ( 1.05 - 0.6 * f * f - 0.2 * f ), 1.0 );
      }
    }
  }
  return c;
}
`;

const patched = new WeakSet<THREE.Material>();
/** The materials whose glass reads the probe (GlassProbe draws it only with one of them near). */
const probeUsers = new WeakSet<THREE.Material>();

/** This material's glass reads the probe (world/windows.ts: the open-data houses' panes; roomGlass and clearGlass say so themselves). */
export function usesProbe(m: THREE.Material): void {
  probeUsers.add(m);
}

/**
 * A model's glass with no inside behind it: double glazing over a room (see ROOM), mirroring the street. A lamp is on at night
 * in some rooms (world/evening.ts). `userData.curtains`: the house has all its curtains drawn, so nothing of a room is made up behind them.
 */
export function roomGlass<T extends THREE.MeshStandardMaterial>(m: T): T {
  if (patched.has(m)) return m;
  patched.add(m);
  probeUsers.add(m);
  const stained = !!m.map;
  const drawn = !!m.userData.curtains;
  const rooms = !stained && !drawn && cardsBuilt(); // not on a phone
  glass.xmas.value = seasonNow().santa ? 1 : 0;
  m.roughness = 0.03;
  m.metalness = 0;
  m.envMapIntensity = 1.5;
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey(); // as it is now: its own onBeforeCompile's, before this one wraps it
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    probeOn(shader);
    shader.uniforms.glassTime = eveningClock;
    if (drawn) shader.fragmentShader = `#define GLASS_DRAWN\n${shader.fragmentShader}`;
    if (stained) shader.fragmentShader = `#define GLASS_STAINED\n${shader.fragmentShader}`;
    if (rooms) {
      shader.uniforms.glassXmas = glass.xmas;
      shader.fragmentShader = `#define GLASS_ROOMS\n${shader.fragmentShader}`;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aPane;\nattribute float aPaneWidth;\nflat varying vec3 vPaneAt;\nflat varying vec2 vPaneSize;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaneAt = ( modelMatrix * vec4( aPane.xyz, 1.0 ) ).xyz;\nvPaneSize = vec2( aPaneWidth, aPane.w );');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ROOM_PARS}${rooms ? THINGS : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ROOM}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( 0.03, 0.6, grShut );')
      // Two panes and their coating: about three times one surface's reflection; less at night, so the lit rooms show.
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\nmaterial.specularColor = vec3( mix( 0.12 * ( 1.0 - 0.5 * glassNight ), 0.04, grShut ) );\nmaterial.specularF90 = 1.0 - 0.9 * grShut;\nmaterial.specularColorBlended = material.specularColor;',
      )
      .replace(
        '#include <lights_fragment_end>',
        // The room is lit by the sky through the window, not by the sun on the glass; the lamp's light is its own.
        '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= grShut;\nreflectedLight.indirectDiffuse *= 1.0 - 0.5 * glassWater;\ntotalEmissiveRadiance += glassRoomLight;',
      );
  };
  m.customProgramCacheKey = () => `${key}|roomGlass${stained ? 's' : ''}${drawn ? 'd' : ''}${rooms ? 'r' : ''}`;
  m.needsUpdate = true;
  return m;
}

const NO_DUSK = { value: 0 };

/**
 * Glass with a real inside behind it (see-through): it mirrors the street, and lets through what it does not reflect,
 * instead of thinning its reflection with its opacity as three.js's blending would.
 * `f0`: what one drawn face mirrors seen straight on. 0.08 is double glazing (about twice one surface's 4%); a single
 * sheet indoors, whose two faces are both drawn, takes 0.04 a face. `clear`: how strongly it mirrors the street now; with one
 * of its own, that goes for the light out of doors on its tint too. `dusk`: how much of what lies behind it is held back (0 to 1): a
 * lit room's window with the night behind it (world/cafeRooms.ts).
 */
export function clearGlass<T extends THREE.MeshStandardMaterial>(m: T, f0 = 0.08, clear = glass.clear, dusk = NO_DUSK): T {
  if (patched.has(m)) return m;
  patched.add(m);
  probeUsers.add(m);
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey(); // as it is now: its own onBeforeCompile's, before this one wraps it
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    probeOn(shader);
    // Numbers, not text: one shader for every sort of this glass.
    Object.assign(shader.uniforms, { glassClear: clear, glassF0: { value: f0 }, glassOwn: { value: clear === glass.clear ? 0 : 1 }, glassDusk: dusk });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float glassClear, glassF0, glassOwn, glassDusk;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3( glassF0 );\nmaterial.specularColorBlended = material.specularColor;')
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        {
          // As much is covered as is reflected (fresnel, with the glass's own tint on top); the rest shows through.
          float gcNV = saturate( dot( geometryNormal, geometryViewDir ) );
          float gcF = glassClear * ( glassF0 + ( 1.0 - glassF0 ) * pow( 1.0 - gcNV, 5.0 ) );
          float gcA = clamp( diffuseColor.a + ( 1.0 - diffuseColor.a ) * gcF + 0.25 * glassWater, 0.0, 1.0 );
          gcA = 1.0 - ( 1.0 - gcA ) * ( 1.0 - glassDusk );
          gl_FragColor = vec4( ( totalDiffuse * diffuseColor.a * mix( 1.0, glassClear, glassOwn ) + totalSpecular * max( glassClear, 0.4 * glassWater ) + totalEmissiveRadiance ) / max( gcA, 0.01 ), gcA );
        }`,
      );
  };
  m.customProgramCacheKey = () => `${key}|clearGlass`;
  m.needsUpdate = true;
  return m;
}

/** Tell each corner of a model's glass which window it is of (world/paneRooms.ts). */
function giveRooms(mesh: THREE.Mesh): void {
  const g = mesh.geometry;
  if (g.attributes.aPane) return;
  mesh.updateWorldMatrix(true, false);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const xyz = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(xyz, i * 3);
  const { at, width } = paneRooms(xyz, g.index ? g.index.array : Uint32Array.from({ length: pos.count }, (_, i) => i));
  // The place goes back into the mesh's own space: it moves with the mesh. The sizes stay metres.
  const back = mesh.matrixWorld.clone().invert();
  for (let i = 0; i < pos.count; i++) v.fromArray(at, i * 4).applyMatrix4(back).toArray(at, i * 4);
  g.setAttribute('aPane', new THREE.BufferAttribute(at, 4));
  g.setAttribute('aPaneWidth', new THREE.BufferAttribute(width, 1));
}

/** Give a loaded model's glass its look: `_glass` over a room, `_clear` see-through (see the module's comment). */
export function glassOnModel(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      const name = `${mesh.name} ${m.name}`;
      if (/(^|_)glass(\s|$)/.test(name)) {
        roomGlass(m as THREE.MeshStandardMaterial);
        if (cardsBuilt() && !(m as THREE.MeshStandardMaterial).map && !m.userData.curtains) giveRooms(mesh);
      }
      else if (/(^|_)clear(\s|$)/.test(name)) clearGlass(m as THREE.MeshStandardMaterial);
    }
  });
}

/** The probe's views, pixels a side. */
const SIZE = 256;
/** Metres: the probe is drawn only with glass that reads it this near the eye (a glass reads it within 18 m of where it was taken). */
const NEAR = 20;
/** Metres the eye moves before the probe is drawn again (when nothing else changed): small, so the glass keeps up as you walk. */
const MOVED = 0.25;
/** Seconds after which it is drawn again all the same: what came in or moved since (after a portal, the street round you loads in the first seconds; the cars, the doors). */
const STALE = 0.25; // 4 times a second: cars and people passing move in the glass, not in jumps (Yoshi: the reflections lagged)
/** Frames that go by between the starts of two sets at least when it is drawn again only for STALE: at 60 a second STALE comes first. */
const MIN_FRAMES = 12;
/**
 * ms a frame (smoothed): from here on a slow chip's, one view a frame at most and the sets SLOW_FRAMES apart, whatever
 * changed. There a whole set took about a quarter of a second, so it was drawn without a pause: 10 to 24 ms of every
 * frame on the integrated Radeon at 1440p (the review of 8 Nov 2026), where one view takes about 20 ms at the church.
 */
const SLOW = 25;
const SLOW_FRAMES = 24;
/** Views a frame coming down by parachute (three whole sets a second): at the full rate the last 25 m lost every fifth frame or so. */
const SPARING = 1 / 3;
/** Metres of the world's grid that the glass near the eye is looked up in. */
const CELL = 10;

/**
 * The scene all round the eye for the glass to mirror, `perFrame` of its six views drawn each frame before the scene
 * (the composer's first pass), out to 500 m (beyond, the haze has the houses; the sky stays: nearer, the far ground and
 * woods gave way to the bright sky in the glass, for hardly any time saved), on Medium and up and while
 * the eye is outdoors (indoors the last one stays, or one is taken before the satin glass in sight: `outside`). Two cubes: one is read while the other is drawn, and they swap once
 * all six views are new, each set taken from one spot. The eye's own things (the weapon in the hands), the rain and the
 * snow round it, and the small or near things the reflections leave out (world/reflections.ts) are not in it.
 *
 * It is drawn only where it shows and while it changes: with glass that reads it within NEAR metres of the eye, and
 * again once the eye has moved a quarter of a metre, the light has changed (the mood's blend, the sun) or STALE seconds
 * have gone (and MIN_FRAMES frames). On a slow chip one view a frame at most, a set at most every SLOW_FRAMES frames.
 * On Low it lets go of its cubes (`fine` false); in the split screen (`views` over 1) it is drawn a view every eighth
 * frame. Each set's spot and light are checked at its first view.
 */
export class GlassProbe extends Pass {
  private cubes: THREE.WebGLCubeRenderTarget[] = [];
  private cams = new THREE.CubeCamera(0.3, 500, new THREE.WebGLCubeRenderTarget(1));
  private tick = 0;
  private face = 0;
  private back = 0;
  private at = new THREE.Vector3();
  /** Where and in what light the last whole set was begun, and when (s); NaN for never */
  private drawnAt = new THREE.Vector3(Number.NaN, 0, 0);
  private drawnLight: number[] = [];
  private drawnTime = -Infinity;
  private light: number[] = [];
  private sunDir = new THREE.Vector3();
  private on = true;
  /** The glass that reads the probe, found in the scene now and then, and where each lies on the world's grid */
  private glassFound = -Infinity;
  private glass: THREE.Mesh[] = [];
  private cells = new WeakMap<THREE.Mesh, { shape: THREE.BufferGeometry; cells: Map<number, [number, number]> }>();
  private v = new THREE.Vector3();
  private renderer: THREE.WebGLRenderer | null = null;
  private drawFace = () => this.renderer!.render(this.scene, this.cams.children[this.face] as THREE.Camera);
  /** The sun, whose turn through the day changes what the glass mirrors (main.ts) */
  sun: THREE.DirectionalLight | null = null;
  /** The split screen's views on this chip (src/seat.ts): with more than one, a view every eighth frame */
  views = 1;
  /** In your own drop (main.ts): you come down past the windows, moving all the time, and hardly look at them: SPARING views a frame */
  sparing = false;
  /** Something else near `at` that mirrors the picture: a car (main.ts, world/carPaint.ts) */
  also: ((at: THREE.Vector3) => boolean) | null = null;
  /** The eye indoors: a place out of doors just before the satin glass it may see (world/satinGlass.ts), or null: nothing else in there reads the picture */
  outside: (() => THREE.Vector3 | null) | null = null;
  /** Whole sets drawn so far (for the checks: tools/dev/bench.mjs) */
  sets = 0;
  /**
   * Views a frame at 60 frames a second (main.ts by the preset: Medium 1, High 2, Ultra 3): a whole new set every 6, 3 or
   * 2 frames. Budgeted by time: as many views a second on a faster screen (fewer a frame), one a frame at most on a slow
   * chip (SLOW).
   */
  get perFrame(): number {
    return this.views60;
  }

  set perFrame(n: number) {
    this.views60 = n;
    this.eased = 0;
  }

  private views60 = 1;
  /** Views a frame the automatic quality step took off (ease) */
  private eased = 0;
  /** Views that may be drawn now: the time since the last frame's share, kept up to a frame's worth */
  private budget = 0;
  /** ms a frame, smoothed, and when the last frame began */
  private frameMs = 1000 / 60;
  private lastFrame = 0;
  /** Frames counted, the one the last set began in, and when a view was last drawn (ms) */
  private frames = 0;
  private setFrame = -Infinity;
  private lastView = -Infinity;

  /**
   * The automatic quality step (main.ts adaptQuality), before it lowers the resolution: one view a frame fewer, while it
   * draws and draws more than one. False when there is nothing to give up here.
   */
  ease(): boolean {
    if (this.views60 - this.eased <= 1 || performance.now() - this.lastView > 1000) return false;
    this.eased++;
    return true;
  }

  /** And back once frames are fast again, after the resolution: false when none were taken off. */
  unease(): boolean {
    if (!this.eased) return false;
    this.eased--;
    return true;
  }

  constructor(private scene: THREE.Scene, private camera: THREE.Camera, private hide: THREE.Object3D[]) {
    super();
    this.needsSwap = false;
    this.clear = false;
    this.cams.renderTarget.dispose(); // the cube camera's own: never drawn into, the probe's two cubes are
    for (const c of this.cams.children) {
      reflectionLayers(c.layers, c.layers);
      c.userData.reflects = true; // the trees in its view (world/tiles.ts mirror)
    }
  }

  /** Part way through a set of views (the start's warm-up frames let it finish: src/startWarm.ts). */
  get midSet(): boolean {
    return this.on && this.face !== 0;
  }

  /** Medium and up, not a phone. Off, the cubes are let go (their memory freed) and made again when it is back on. */
  get fine(): boolean {
    return this.on;
  }

  set fine(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    if (on) return;
    for (const c of this.cubes) c.dispose();
    this.cubes = [];
    glass.probe.value = null;
    glass.probeOn.value = 0;
    this.face = 0;
    this.drawnAt.x = Number.NaN;
  }

  render(renderer: THREE.WebGLRenderer): void {
    glass.night.value = mood.night;
    const now = performance.now();
    const ms = Math.min(100, now - this.lastFrame);
    this.lastFrame = now;
    if (ms > 0) this.frameMs += (ms - this.frameMs) * 0.1;
    this.frames++;
    if (!this.on) {
      glass.probeOn.value = 0;
      return;
    }
    // `perFrame` views a sixtieth of a second, at most a frame's worth (one every eighth frame in the split screen).
    const before = wetState.indoors ? this.outside?.() ?? null : null;
    if (wetState.indoors && !before) return;
    // Before the sun's shadow map is there (the first frame) the browser throws most of a view's draw calls away.
    if (renderer.shadowMap.enabled && this.sun?.castShadow && !this.sun.shadow.map) return;
    if (this.views > 1) {
      if (this.tick++ % 8) return;
      this.drawView(renderer, false, before);
      return;
    }
    const slow = this.frameMs > SLOW;
    const rate = this.sparing ? SPARING : this.views60 - this.eased;
    this.budget = Math.min(slow ? 1 : Math.max(1, rate), this.budget + (rate * 60 * ms) / 1000);
    while (this.budget > 0.5) { // whole views, the rest carried on (the frames are never quite a sixtieth)
      if (!this.drawView(renderer, slow, before)) return;
      this.budget--;
      this.lastView = now;
    }
  }

  /** Draw the next of the six views (false: none was due, so the set waits). `slow`: a slow chip's (SLOW). `before`: from there, not from the eye. */
  private drawView(renderer: THREE.WebGLRenderer, slow: boolean, before: THREE.Vector3 | null): boolean {
    if (this.face === 0) {
      if (before) this.at.copy(before);
      else this.camera.getWorldPosition(this.at);
      if (!this.due(slow, !!before)) return false;
      this.setFrame = this.frames;
    }
    if (!this.cubes.length) this.cubes = [0, 1].map(() => new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter }));
    const cams = this.cams;
    if (cams.coordinateSystem !== renderer.coordinateSystem) {
      cams.coordinateSystem = renderer.coordinateSystem;
      cams.updateCoordinateSystem();
    }
    if (this.face === 0) {
      cams.position.copy(this.at);
      cams.updateMatrixWorld(true);
    }
    const was = renderer.getRenderTarget();
    const wasFace = renderer.getActiveCubeFace();
    const wasLevel = renderer.getActiveMipmapLevel();
    const shadows = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    const mirror = wet.mirrorOn.value;
    wet.mirrorOn.value = 0; // the puddles' picture is the eye's, not this view's
    renderer.setRenderTarget(this.cubes[this.back], this.face);
    renderer.clear();
    this.renderer = renderer;
    this.cubes[this.back].texture.generateMipmaps = this.face === 5; // its blurred sizes, once all six are in (car paint: world/carPaint.ts)
    withoutDetail(this.hide, this.drawFace);
    renderer.setRenderTarget(was, wasFace, wasLevel);
    renderer.shadowMap.needsUpdate = shadows;
    wet.mirrorOn.value = mirror;
    if (++this.face === 6) {
      this.sets++;
      this.face = 0;
      glass.probe.value = this.cubes[this.back].texture;
      glass.probeAt.value.copy(this.at);
      glass.probeOn.value = 1;
      this.back = 1 - this.back;
    }
    return true;
  }

  /**
   * At a set's first view: whether one is needed (glass near that reads it, and the eye moved, the light changed or it is
   * old). Old only MIN_FRAMES after the last began, anything on a slow chip only SLOW_FRAMES after. `still`: seen as soft
   * patches through satin glass: again only for another pane or once the light is plainly another.
   */
  private due(slow: boolean, still: boolean): boolean {
    const now = performance.now() / 1000;
    const since = this.frames - this.setFrame;
    const apart = since >= MIN_FRAMES;
    if (slow && since < SLOW_FRAMES && glass.probeOn.value === 1) return false;
    const light = this.light;
    light.length = 0;
    light.push(mood.night, mood.wet, mood.overcast, mood.snow, mood.blend);
    if (this.sun) {
      this.sunDir.subVectors(this.sun.position, this.sun.target.position).normalize(); // not where it stands: that moves with its shadow map (world/sunShadow.ts)
      light.push(this.sunDir.x, this.sunDir.y, this.sunDir.z);
    }
    const same = glass.probeOn.value === 1 && this.drawnAt.distanceTo(this.at) < MOVED && (still || now - this.drawnTime < STALE || !apart)
      && light.length === this.drawnLight.length && light.every((v, i) => Math.abs(v - this.drawnLight[i]) < (still ? 0.06 : 0.01));
    if (same || (!still && !this.glassNear(now))) return false;
    this.drawnAt.copy(this.at);
    this.drawnLight.length = 0;
    this.drawnLight.push(...light);
    this.drawnTime = now;
    return true;
  }

  /**
   * Whether glass that reads the probe lies within NEAR metres of the eye (its corners on a grid of CELL metres, with how
   * low and how high they are there). Height counts: high over the village in a drop, a helicopter or flying, no window
   * is near, and the whole village was drawn twice more each frame for nothing (22 Dec 2026).
   */
  private glassNear(now: number): boolean {
    if (this.also?.(this.at)) return true;
    if (now - this.glassFound > 2) {
      // The scene's glass again every two seconds: tiles, models and the village come and go.
      this.glassFound = now;
      this.glass.length = 0;
      this.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const m = mesh.material;
        if (Array.isArray(m) ? m.some((x) => probeUsers.has(x)) : probeUsers.has(m)) this.glass.push(mesh);
      });
    }
    const ci = Math.floor(this.at.x / CELL);
    const cj = Math.floor(this.at.z / CELL);
    const reach = Math.ceil(NEAR / CELL);
    for (const mesh of this.glass) {
      if (!mesh.visible) continue;
      const cells = this.cellsOf(mesh);
      for (let i = ci - reach; i <= ci + reach; i++) {
        for (let j = cj - reach; j <= cj + reach; j++) {
          const span = cells.get(i * 65536 + j);
          if (!span) continue;
          // The cell's nearest point within NEAR (in plan).
          const dx = Math.max(i * CELL - this.at.x, 0, this.at.x - (i + 1) * CELL);
          const dz = Math.max(j * CELL - this.at.z, 0, this.at.z - (j + 1) * CELL);
          const dy = Math.max(span[0] - this.at.y, 0, this.at.y - span[1]);
          if (dx * dx + dy * dy + dz * dz < NEAR * NEAR) return true;
        }
      }
    }
    return false;
  }

  /** The cells of the grid that a glass mesh's corners lie in, with their lowest and highest there (m), worked out once per mesh and shape (the glass doesn't move). */
  private cellsOf(mesh: THREE.Mesh): Map<number, [number, number]> {
    const known = this.cells.get(mesh);
    if (known?.shape === mesh.geometry) return known.cells;
    const cells = new Map<number, [number, number]>();
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position');
    if (pos) {
      for (let k = 0; k < pos.count; k++) {
        this.v.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
        const key = Math.floor(this.v.x / CELL) * 65536 + Math.floor(this.v.z / CELL);
        const span = cells.get(key);
        if (!span) cells.set(key, [this.v.y, this.v.y]);
        else if (this.v.y < span[0]) span[0] = this.v.y;
        else if (this.v.y > span[1]) span[1] = this.v.y;
      }
    }
    this.cells.set(mesh, { shape: mesh.geometry, cells });
    return cells;
  }

  dispose(): void {
    for (const c of this.cubes) c.dispose();
  }
}
