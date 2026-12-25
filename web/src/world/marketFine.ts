import * as THREE from 'three';
import { BINS, CHALETS, TABLES } from '../../shared/christmasMarket.mjs';
import type { Market } from './christmasMarket';
import { GRAIN, KIND, type Ground, type Stalls } from './marketGrow';
import { FLOOR } from './marketShape';
import { STALL_GLEAM, stallShine, stands } from './marketStands';
import { mood } from './mood';
import { reflectionSkips } from './reflections';
import { snowOn } from './snowCover';
import { CAST_LAYER, SHADOW_LAYER } from './tiles';

/**
 * The Christmas market from close by, on Medium and up (world/christmas.ts brings it in, by a dynamic import: a phone
 * never has it): the same four chalets, their goods, the tables and the bins built again board by board
 * (world/marketGrow.ts, in a worker beside the game), some 60,000 triangles in two draws, one for all that is solid and
 * one for the garlands' twigs, which are the big tree's (world/firFine.ts). From SWAP m on they are the light ones of
 * world/christmasMarket.ts again; those stay in the puddles and the panes. The signs, the bulbs' glows and the pools of
 * light on the paving are shared. Some 1100 flat triangles throw the stalls' shadow, from near and far.
 *
 * One material draws every kind of thing: each point says what it is made of, where it lies along the grain, how much of
 * the sky it sees and what the lamps give it. No picture is loaded: the grain of the wood, the hammered copper, the
 * waffles' holes, the sugar and the seething fat are worked out in the shader, and fade as they get smaller than a pixel.
 */

/** m from the row: this version up to there, the light one from there on, with some play between. */
const SWAP = 40;
const PLAY = 4;

const time = { value: 0 };
const wet = { value: 0 };
const lamps = { value: 0 };

const VERTEX = /* glsl */ `#include <common>
attribute vec4 tone;
attribute vec4 made;
attribute vec4 grain;
attribute vec4 lit;
varying vec3 vTone;
varying vec4 vMade;
varying vec2 vGrain;
varying vec4 vLit;
varying vec3 vPiece;`;
const VERTEX_SET = /* glsl */ `#include <begin_vertex>
vTone = tone.rgb;
vMade = made;
vGrain = grain.xy * ${GRAIN.toFixed(1)};
vLit = lit;
vPiece = vec3( floor( tone.a * 255.0 + 0.5 ), grain.zw );`;

const PARS = /* glsl */ `#include <common>
varying vec3 vTone;    // the root of its colour
varying vec4 vMade;    // rough, metal, open to the sky, worn (or sugared)
varying vec2 vGrain;   // m along the grain and across it
varying vec4 vLit;     // the sky it sees, the root of half the lamps' light on it, whether it stands inside
varying vec3 vPiece;   // its kind, half a board's width (below 0: sawn here), its own number: the same at a triangle's three corners
uniform float uTime;
uniform float uWet;
uniform float uLamps;
uniform float uShine;
uniform vec4 uStall;
float mkHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float mkN( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mkHash( i ), mkHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( mkHash( i + vec2( 0.0, 1.0 ) ), mkHash( i + vec2( 1.0 ) ), f.x ), f.y );
}
// The square of how far the nearest of points strewn one to a cell lies.
float mkCells( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  float m = 2.0;
  for ( int y = -1; y < 2; y ++ ) for ( int x = -1; x < 2; x ++ ) {
    vec2 o = vec2( x, y ), q = o + 0.15 + 0.7 * vec2( mkHash( i + o ), mkHash( i + o + 57.0 ) ) - f;
    m = min( m, dot( q, q ) );
  }
  return m;
}
// Sawn wood: g along the grain and across the board, w half its width, id its own number, px a pixel's size (m).
vec3 mkWood( vec3 c, vec2 g, float w, float id, float worn, float px, inout float rough, inout float high ) {
  float k = floor( g.x * 1.4 + id * 17.0 ), h1 = mkHash( vec2( k, id * 91.7 ) ), h2 = mkHash( vec2( id * 57.3, k + 3.0 ) );
  vec2 d = vec2( g.x - ( k + 0.25 + 0.5 * h1 - id * 17.0 ) / 1.4, g.y - ( h2 - 0.5 ) * 1.1 * w );
  float r = dot( d * vec2( 0.55, 1.0 ), d * vec2( 0.55, 1.0 ) ), has = step( 0.45, fract( h1 * 7.0 + h2 ) );
  float bend = has * exp( - r * 1500.0 ) * ( d.y < 0.0 ? - 1.0 : 1.0 ); // the grain runs round a knot
  float knot = has * ( 1.0 - smoothstep( 1.4e-5, 7.0e-5, r ) );
  float slow = mkN( vec2( g.x * 0.7 + id * 31.0, g.y * 9.0 + id * 77.0 ) );
  // Its year rings cut lengthwise: some wide, some narrow, each slowly darker and then sharply done.
  float t = ( g.y - bend * 0.012 + 0.013 * mkN( vec2( g.x * 0.8 + id * 23.0, g.y * 33.0 + id * 47.0 ) ) + 0.024 * slow ) * 74.0 + id * 50.0, f = fract( t );
  float late = smoothstep( 0.2, 0.86, f ) * ( 1.0 - smoothstep( 1.0 - clamp( px * 90.0, 0.05, 0.5 ), 1.0, f ) ) * ( 0.35 + 0.65 * mkHash( vec2( floor( t ), id * 19.0 ) ) );
  float fine = mkN( vec2( g.x * 6.0 + id * 13.0, g.y * 430.0 ) );
  float near = 1.0 - smoothstep( 0.003, 0.012, px ), close = 1.0 - smoothstep( 0.0007, 0.0035, px );
  c *= mix( 1.0, 1.14 - 0.52 * late, near ) * mix( 1.0, 0.78 + 0.44 * fine, close ) * ( 0.76 + 0.48 * slow );
  c = mix( c, c * vec3( 0.4, 0.3, 0.26 ), 0.85 * knot );
  // Rubbed pale at the edges, and here and there on its face; what lies in the joint stays dark.
  float edge = w - abs( g.y ), rub = mkN( vec2( g.x * 11.0 + id * 5.0, g.y * 45.0 ) );
  float bare = worn * ( ( 1.0 - smoothstep( 0.0, 0.0035 + 0.007 * rub, abs( edge - 0.002 ) ) ) * smoothstep( 0.3, 0.75, rub + 0.18 ) * 0.75 + 0.34 * smoothstep( 0.55, 0.9, rub ) * smoothstep( 0.45, 0.8, fine ) * close );
  c = mix( c, vec3( 0.235, 0.145, 0.083 ) * ( 0.75 + 0.5 * fine ), bare );
  c *= mix( 1.0, 0.55, smoothstep( 0.004, 0.02, - edge ) );
  rough += 0.12 * ( fine - 0.5 ) - 0.1 * bare;
  high += ( 0.00016 * late * near + 0.00016 * fine * close ) * ( 1.0 - knot );
  return c;
}
// A normal leaned by a height (m), from how both change between neighbouring pixels; no steeper than 40 degrees.
vec3 mkLean( vec3 p, vec3 n, float high ) {
  vec3 dx = dFdx( p ), dy = dFdy( p ), a = cross( dy, n ), b = cross( n, dx );
  float det = dot( dx, a ), hx = dFdx( high ), hy = dFdy( high );
  hx = clamp( hx, - 0.85 * length( dx ), 0.85 * length( dx ) );
  hy = clamp( hy, - 0.85 * length( dy ), 0.85 * length( dy ) );
  // Seen edge-on there is nothing to go by.
  if ( det * det < 1e-5 * dot( dx, dx ) * dot( dy, dy ) ) return n;
  return normalize( abs( det ) * n - sign( det ) * ( hx * a + hy * b ) );
}`;

const K = (k: number) => k.toFixed(1);
const LOOK = /* glsl */ `#include <color_fragment>
float mkRough = vMade.x, mkMetal = vMade.y, mkHigh = 0.0, mkOpen = mix( 0.2, 1.0, vLit.x );
vec3 mkGlow = vec3( 0.0 );
{
  float kind = floor( vPiece.x + 0.5 ), w = vPiece.y, id = floor( vPiece.z * 512.0 + 0.5 ) / 512.0, worn = vMade.w;
  vec2 g = vGrain;
  float px = max( max( length( dFdx( g ) ), length( dFdy( g ) ) ), 1e-5 );
  float up = dot( normalize( vNormal ), viewMatrix[ 1 ].xyz );
  vec3 c = vTone * vTone;
  if ( kind == ${K(KIND.wood)} ) c = mkWood( c, g, w, id, worn, px, mkRough, mkHigh );
  else if ( kind == ${K(KIND.planks)} ) {
    // A wall or a floor in one piece, sawn into boards here.
    float wide = - 2.0 * w, n = floor( g.y / wide ), own = mkHash( vec2( n, id * 73.0 ) );
    vec2 q = vec2( g.x + own * 5.0, g.y - ( n + 0.5 ) * wide );
    c = mkWood( c * ( 0.8 + 0.4 * own ), q, - w, own, worn, px, mkRough, mkHigh );
    float gap = 1.0 - smoothstep( 0.0011, 0.0026 + 0.7 * px, - w - abs( q.y ) );
    c *= 1.0 - 0.8 * gap * min( 1.0, 0.004 / px );
    mkHigh -= 0.002 * gap;
  } else if ( kind == ${K(KIND.paint)} ) {
    c *= 0.9 + 0.2 * mkN( g * vec2( 3.0, 160.0 ) );
  } else if ( kind == ${K(KIND.metal)} ) {
    float smudge = mkN( g * 23.0 );
    c *= 0.9 + 0.14 * smudge;
    mkRough *= 0.8 + 0.36 * smudge;
    if ( worn > 0.5 ) {
      // Copper beaten with a hammer, browner where it was handled.
      float near = 1.0 - smoothstep( 0.002, 0.007, px );
      mkHigh += 0.0009 * mkCells( g / 0.016 ) * near;
      c = mix( c, c * vec3( 0.72, 0.6, 0.55 ), 0.6 * smoothstep( 0.45, 0.9, mkN( g * 9.0 ) ) );
    } else c *= 0.72 + 0.3 * mkN( g * vec2( 1.7, 42.0 ) ) + 0.16 * ( mkN( g * vec2( 4.0, 700.0 ) ) - 0.5 ) * ( 1.0 - smoothstep( 0.0005, 0.003, px ) ); // brushed
  } else if ( kind == ${K(KIND.cloth)} ) {
    float weave = sin( g.x * 2100.0 ) * sin( g.y * 2100.0 ) * ( 1.0 - smoothstep( 0.0004, 0.0012, px ) );
    c *= ( 0.94 + 0.12 * mkN( g * 14.0 ) ) * ( 1.0 + 0.12 * weave );
  } else if ( kind == ${K(KIND.fat)} ) {
    // Hot fat: amber, and bubbles that swell and burst, thick round what fries in it.
    c = mix( vec3( 0.36, 0.15, 0.028 ), vec3( 0.2, 0.075, 0.012 ), mkN( g * 13.0 + uTime * 0.12 ) );
    float much = 0.05 + 0.95 * worn, foam = 0.0;
    for ( int s = 0; s < 2; s ++ ) {
      vec2 p = g * ( s == 0 ? 150.0 : 260.0 ) + float( s ) * 9.0, i = floor( p );
      for ( int y = -1; y < 2; y ++ ) for ( int x = -1; x < 2; x ++ ) {
        vec2 o = i + vec2( x, y );
        float seed = mkHash( o ), life = fract( uTime * ( 0.8 + 1.4 * seed ) + seed * 7.0 ), turn = floor( uTime * ( 0.8 + 1.4 * seed ) + seed * 7.0 );
        if ( mkHash( o + turn * 3.1 ) > much ) continue;
        vec2 q = o + 0.2 + 0.6 * vec2( mkHash( o + turn ), mkHash( o - turn ) ) - p;
        float r = 0.14 + 0.42 * life * step( life, 0.93 ), d = length( q );
        if ( d > r ) continue;
        foam = max( foam, 0.35 + 0.65 * smoothstep( 0.55, 1.0, d / r ) );
        mkHigh = max( mkHigh, sqrt( r * r - d * d ) / ( s == 0 ? 170.0 : 300.0 ) );
      }
    }
    c = mix( c, vec3( 0.8, 0.52, 0.2 ), 0.75 * foam );
  } else if ( kind == ${K(KIND.waffle)} || kind == ${K(KIND.iron)} ) {
    // Five holes by four in a waffle's face; the same grid stands up from the iron's plates.
    bool iron = kind == ${K(KIND.iron)};
    vec2 cell = abs( fract( g / vec2( 0.0202, 0.0202 ) + vec2( 0.5, 0.0 ) ) - 0.5 ) * 2.0;
    float in5 = iron ? 1.0 : step( abs( g.x ), 0.0505 ) * step( abs( g.y ), 0.0404 ) * step( 0.6, up );
    float hole = in5 * ( 1.0 - smoothstep( 0.5, 0.74, max( cell.x, cell.y ) ) ), n = mkN( g * 190.0 + id * 40.0 );
    if ( iron ) {
      mkHigh += 0.0045 * hole;
      c *= 1.0 + 1.2 * hole * n;
      mkRough -= 0.12 * n;
    } else {
      float brown = mkN( g * 45.0 + id * 9.0 );
      c = mix( c, vec3( 0.27, 0.105, 0.026 ), 0.65 * smoothstep( 0.35, 0.85, brown ) * ( 1.0 - 0.5 * hole ) );
      c *= mix( 1.0, 0.42, hole );
      mkHigh += - 0.0055 * hole + 0.0004 * n;
      float white = worn * step( 0.5, up ) * smoothstep( 0.35, 0.75, n * 0.55 + 0.45 * mkN( g * 60.0 + id * 21.0 ) + 0.22 * hole );
      c = mix( c, vec3( 0.86, 0.83, 0.78 ), 0.9 * white );
      mkRough = mix( mkRough, 0.95, white );
    }
  } else if ( kind == ${K(KIND.dough)} ) {
    // Fried dough: crinkled, browner in patches, white with sugar on top.
    vec2 q = g + id * 3.0;
    float n = mkN( q * 95.0 ), crisp = mkN( q * 260.0 );
    c = mix( c, c * vec3( 0.5, 0.36, 0.25 ), smoothstep( 0.45, 0.9, mkN( q * 42.0 ) ) * 0.7 ) * ( 0.8 + 0.4 * crisp );
    mkHigh += 0.0011 * n + 0.0003 * crisp;
    float white = smoothstep( 0.42, 0.78, worn * ( 0.55 + 0.55 * up ) + 0.5 * ( mkN( q * 230.0 ) - 0.5 ) );
    c = mix( c, vec3( 0.87, 0.85, 0.81 ), 0.94 * white );
    mkRough = mix( mkRough - 0.12 * n, 0.95, white );
  } else if ( kind == ${K(KIND.paper)} ) {
    c *= 0.93 + 0.1 * mkN( g * 90.0 );
    // A cone's red stripes run to its tip.
    if ( worn > 0.5 ) c = mix( c, vec3( 0.52, 0.03, 0.035 ), 0.9 * smoothstep( 0.62, 0.7, abs( fract( g.x * 0.9549 ) - 0.5 ) * 2.0 ) );
  } else if ( kind == ${K(KIND.bulb)} ) {
    mkGlow = c * ( 0.5 + 4.4 * uShine ) * ( 0.45 + 0.6 * abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ) );
  } else if ( kind == ${K(KIND.wax)} ) {
    // Light goes some way into wax.
    c *= 0.95 + 0.08 * mkN( g * 40.0 );
    mkGlow = c * 0.05 * ( vLit.x + 2.0 * vLit.y * vLit.y * uLamps );
  } else if ( kind == ${K(KIND.drink)} ) {
    // Chocolate, stirred: paler streaks wound round the middle.
    float swirl = 0.5 + 0.5 * sin( g.x * 3.0 - g.y * 95.0 + uTime * 1.6 + 3.0 * mkN( vec2( g.y * 40.0, 3.0 ) ) );
    c = mix( c, c * 2.1 + vec3( 0.03, 0.014, 0.006 ), 0.4 * swirl * swirl * smoothstep( 0.0, 0.03, g.y ) );
  }
  // Rain darkens what stands out in it, and leaves it shining.
  float soaked = uWet * vMade.z * smoothstep( - 0.3, 0.3, up );
  c *= 1.0 - 0.42 * soaked;
  mkRough = mix( mkRough, 0.24, 0.75 * soaked );
  mkHigh *= 1.0 - 0.6 * soaked;
  diffuseColor.rgb = c;
}`;

const { face } = CHALETS[0];
const LAMPS = /* glsl */ `#include <emissivemap_fragment>
{
  vec3 warm = vec3( 1.0, 0.72, 0.42 ) * uLamps;
  float lamp = 2.0 * vLit.y * vLit.y;
  lamp /= 1.0 + 0.25 * lamp;
  totalEmissiveRadiance += mkGlow + diffuseColor.rgb * warm * lamp * ( 1.0 - 0.94 * metalnessFactor );
  // What shines in there mirrors the lit boards behind and beside it, the counter, the lamp and the string of bulbs, the
  // dark under the roof, and past the front the day or the night (mkOpen).
  if ( vLit.z > 0.5 && roughnessFactor < 0.6 ) {
    vec3 eye = normalize( vViewPosition ), way = ( vec4( reflect( - eye, normal ), 0.0 ) * viewMatrix ).xyz;
    float edge = pow( 1.0 - saturate( dot( normal, eye ) ), 4.0 ) * ( 1.0 - roughnessFactor ), blur = 0.03 + 0.4 * roughnessFactor;
    float outward = dot( way, vec3( ${Math.sin(face).toFixed(3)}, 0.0, ${Math.cos(face).toFixed(3)} ) );
    float past = smoothstep( - 0.12 - blur, 0.3 + blur, outward - 0.4 * abs( way.z ) ), high = smoothstep( 0.42, 0.52 + 1.6 * blur, way.y ), low = 1.0 - smoothstep( - 0.16 - blur, 0.02 + blur, way.y );
    vec3 seen = mix( vec3( 0.72, 0.56, 0.38 ), vec3( 0.015 ), past ) * ( 1.0 - 0.85 * high );
    seen = mix( seen, vec3( 0.15, 0.1, 0.065 ), 0.9 * low );
    float bulbs = ( way.y - 0.45 ) / ( 0.05 + 0.5 * blur );
    seen += vec3( 0.9, 0.76, 0.52 ) * exp( - bulbs * bulbs ) * smoothstep( 0.05, 0.4, outward ) * ( 0.3 / ( 0.3 + blur ) );
    vec3 aim = vec3( outward + 0.55, way.y - 0.8, 0.5 * way.z );
    seen += vec3( 1.5, 1.3, 1.0 ) * exp( - dot( aim, aim ) / ( 0.012 + 0.35 * blur ) );
    float clear = 1.0 - smoothstep( 0.42, 0.6, roughnessFactor );
    // Bare metal tints what it mirrors less than its colour in the shade.
    totalEmissiveRadiance += mix( vec3( 0.04 + 0.3 * edge ), mix( diffuseColor.rgb, sqrt( diffuseColor.rgb ), 0.45 ), metalnessFactor ) * warm * seen * clear;
    mkOpen = mix( mkOpen, 0.1 + 0.9 * past * ( 1.0 - 0.8 * high ) * ( 1.0 - 0.8 * low ), clear );
  }
}`;
const SHADE = /* glsl */ `#include <lights_fragment_end>
${STALL_GLEAM}
// Of the sky each spot gets what it sees past the chalet, and a little that the boards throw back, warmer.
reflectedLight.indirectDiffuse *= mix( vec3( 0.3, 0.235, 0.175 ), vec3( 1.0 ), vLit.x );
reflectedLight.indirectSpecular *= mkOpen;`;

function material(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: time, uWet: wet, uLamps: lamps, uShine: stallShine, uStall: stands.lamps });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERTEX).replace('#include <begin_vertex>', VERTEX_SET);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', PARS)
      .replace('#include <color_fragment>', LOOK)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( mkRough, 0.05, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mkMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = mkLean( - vViewPosition, normal, mkHigh );')
      .replace('#include <emissivemap_fragment>', LAMPS)
      .replace('#include <lights_fragment_end>', SHADE);
    // Last, so that it lands before the lamps: they light the snow too.
    snowOn(shader, 'vMade.z', 0.95);
  };
  m.customProgramCacheKey = () => 'marketFine';
  return m;
}

async function beside(ground: Ground): Promise<Stalls> {
  const worker = new Worker(new URL('./marketWorker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Stalls>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<{ stalls?: Stalls; failed?: string }>) => (e.data.stalls ? resolve(e.data.stalls) : reject(new Error(e.data.failed)));
      worker.onerror = () => reject(new Error('worker'));
      worker.postMessage(ground);
    });
  } finally {
    worker.terminate();
  }
}

function geometry(parts: Record<string, [ArrayLike<number> & ArrayBufferView, number]>, index?: Uint32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, [data, size]] of Object.entries(parts)) g.setAttribute(name, new THREE.BufferAttribute(data as THREE.TypedArray, size, !(data instanceof Float32Array)));
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

export class MarketFine {
  private group = new THREE.Group();
  private ready = false;
  private near = false;

  /** `needles`: the big tree's twigs and their picture (world/firFine.ts), for the garlands. */
  constructor(private market: Market, groundAt: (x: number, z: number) => number, needles: Promise<THREE.Material>, precompile: (root: THREE.Object3D) => unknown) {
    const from: Ground['from'] = [CHALETS[0].x, market.floors[0] - FLOOR, (CHALETS[0].z + CHALETS[CHALETS.length - 1].z) / 2];
    const under = (spots: readonly { x: number; z: number }[]) => spots.map((s) => groundAt(s.x, s.z));
    const ground: Ground = { from, floors: market.floors.map((y) => y - FLOOR), tables: under(TABLES), bins: under(BINS) };
    void beside(ground).catch(async () => (await import('./marketGrow')).growStalls(ground)).then(async ({ twigs, cast, index, ...s }) => {
      const solid = new THREE.Mesh(geometry({ position: [s.position, 3], normal: [s.normal, 4], tone: [s.tone, 4], made: [s.made, 4], grain: [s.grain, 4], lit: [s.lit, 4] }, index), material());
      const garland = new THREE.Mesh(geometry({ position: [twigs.position, 3], normal: [twigs.normal, 3], uv: [twigs.uv, 2], color: [twigs.color, 3], lamp: [twigs.lamp, 1] }, twigs.index), await needles);
      const shadow = new THREE.Mesh(geometry({ position: [cast, 3] }), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      solid.name = 'christmas-market-fine';
      solid.receiveShadow = garland.receiveShadow = shadow.castShadow = true;
      shadow.layers.set(CAST_LAYER);
      this.group.add(solid, garland);
      this.group.visible = false;
      for (const mesh of [solid, garland, shadow]) {
        mesh.position.set(...from);
        mesh.userData.ignoreRay = true;
        mesh.raycast = () => {};
      }
      reflectionSkips.objects.add(this.group);
      market.group.add(this.group);
      await precompile(this.group);
      market.group.add(shadow);
      this.ready = true;
    });
  }

  /** Each frame while the market stands: how far the eye is from it (m), and whether the preset has it. */
  update(dt: number, far: number, wanted: boolean): void {
    if (!this.ready) return;
    this.near = wanted && far < SWAP + (this.near ? PLAY : 0);
    this.group.visible = this.near;
    // The light ones stay for the reflections alone.
    for (const mesh of this.market.light) mesh.layers.set(this.near ? SHADOW_LAYER : 0);
    time.value = (time.value + dt) % 1000;
    wet.value = mood.wet;
    // On by day as well, as on any market; at night there is nothing beside them.
    lamps.value = 0.14 + 0.46 * stands.glow;
  }
}
