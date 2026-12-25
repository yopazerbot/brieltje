import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { idle } from '../startWarm';
import { cafeArt, tileAt } from './cafeArt';
import { readLight } from './cafeLight';
import { groundNoise } from './groundNoise';
import { powerLeft, roomLight } from './power';
import { lampGlow, litPart, NO_SUN, part } from './walkIn';
import { programsBuilt, warmCubeLight } from './warmShaders';

/**
 * The café at the church on Medium and up (never fetched on a phone; Low keeps the plain rooms of world/walkIn.ts):
 *
 * - Its light, worked out beforehand (tools/keet_light.py): two small 3D pictures say how much of the lamps' light reaches
 *   each spot, from which way, how much the walls and floors pass on and how much daylight comes in, so there is shade
 *   under the tables and stools and a glow on the wall by each lamp. Two look-ups a pixel, in place of the sky's.
 * - Materials by what a thing is made of (its colour in tools/keet_fittings.py says so): varnished wood in its grain,
 *   panelling in boards, brass, iron, bottles, cloth, smoke-stained plaster, worn tiles.
 * - The room mirrored in all that shines: each of the two rooms is drawn once round its middle into a small picture (again
 *   when the day has changed), read as if on the room's own walls.
 * - The things that make it lived in (tools/keet_more.py) and the pictures on its walls (world/cafeArt.ts).
 *
 * The rooms' plain mesh stays for shots to find, undrawn; this one is drawn in its place.
 */

type Part = (string | number | number[][])[];

/** What a colour is made of: kind (see COLOUR), roughness, metal. Anything else is plain, as rough as world/walkIn.ts has it. */
const KIND = { plain: 0, wood: 1, panel: 2, metal: 3, gloss: 4, cloth: 5, mirror: 6, picture: 7 } as const;
const MADE: Record<string, [number, number, number]> = {};
const made = (kind: number, rough: number, metal: number, ...hexes: string[]) => hexes.forEach((h) => (MADE[h] = [kind, rough, metal]));
made(KIND.wood, 0.36, 0, '#4a2e1c', '#3a2416', '#3b2616', '#5c4330');
made(KIND.wood, 0.2, 0, '#2f1d10'); // the counter's top, polished by sleeves
made(KIND.metal, 0.24, 1, '#b08d3c');
made(KIND.metal, 0.3, 1, '#a8a8a0', '#b4b6b8', '#6e7072');
made(KIND.metal, 0.5, 0.7, '#26262a');
made(KIND.gloss, 0.08, 0, '#5a3418', '#2f5a34', '#93a8a0', '#6a3c14', '#8a1f1c', '#2c5a3a', '#30405e', '#c8821e', '#4a1c0c', '#a8542c');
made(KIND.gloss, 0.12, 0, '#ecebe6', '#d8b020', '#2a4a9a', '#b8342a', '#5a2a7a', '#d8742a', '#2a7a4a', '#7a2a2a', '#f0ede4', '#2f4a3a', '#23395b', '#24402f', '#c8742a');
made(KIND.gloss, 0.35, 0, '#c9c3b4', '#2a2a2c', '#6b6b6f', '#1d1d1f');
made(KIND.cloth, 0.95, 0, '#1f6b45', '#1a5c3b', '#8f2f2a', '#3a4048', '#f1ede2');
made(KIND.mirror, 0.04, 1, '#87959a');
const GLASS = '#b9c6c4';
/** The rooms' boxes that the mirrored pictures are read on, and where each is taken from: the front room, then the bar. */
const ROOMS = [
  { lo: [0.3, 0, 0.3], hi: [5.43, 2.72, 7.55], at: [3.3, 1.45, 2.9] },
  { lo: [0.3, 0, 7.67], hi: [5.43, 2.72, 17.14], at: [4.0, 1.5, 10.2] },
] as const;
const SPLIT = 7.61;
/** Pixels a side of the cube each room is drawn in */
const CUBE = 128;
/** The lamps' light and the day's through the windows, as strong as the rest of the game's indoors. */
const LAMPS = 4.2;
const DAY = 11;

const COLOUR = /* glsl */ `
int cfKind = int( vMade.x + 0.5 );
float cfRough = vMade.y;
float cfMetal = vMade.z;
float cfTilt = 0.0;    // how far a tile's face leans, by its own number
vec2 cfTileId = vec2( 0.0 );
{
  vec3 p = vPiece;
  vec3 c = diffuseColor.rgb;
  float pattern = vLook.x;
  if ( cfKind == 7 ) {
    c = texture2D( cafeArt, vPic ).rgb;
    cfRough = 0.38;
  } else if ( cfKind == 1 || cfKind == 2 || ( pattern > 5.5 && pattern < 6.5 ) ) {
    // Wood: its grain runs along the piece's longest side (the panelling's up, the floorboards' along the room).
    bool floorboards = pattern > 5.5 && pattern < 6.5;
    vec3 g = floorboards ? vec3( 0.0, 0.0, 1.0 ) : vGrain;
    float along = dot( p, g );
    vec3 rest = p - g * along;
    float across = dot( rest, vec3( 1.0, 1.31, 0.83 ) );
    float id = 0.5, groove = 0.0;
    if ( cfKind == 2 || floorboards ) {
      float wide = floorboards ? 0.125 : 0.095;
      float b = ( floorboards ? p.x : dot( p, vec3( vSide.z, 0.0, - vSide.x ) ) ) / wide;
      float n = floor( b );
      id = cfHash( vec2( n, floorboards ? floor( along / 2.1 + cfHash( vec2( n, 3.0 ) ) ) : 1.0 ) );
      float d = ( 0.5 - abs( fract( b ) - 0.5 ) ) * wide;
      float px = max( fwidth( b ) * wide, 1e-4 );
      groove = ( 1.0 - smoothstep( 0.002, 0.002 + px * 1.5, d ) ) * ( 1.0 - smoothstep( 0.02, 0.06, px ) );
      if ( ! floorboards ) groove = max( groove, 0.45 * ( 1.0 - smoothstep( 0.0015, 0.0015 + px * 1.5, abs( d - 0.011 ) ) ) * ( 1.0 - smoothstep( 0.004, 0.012, px ) ) ); // the bead beside it
      if ( floorboards ) {
        float e = fract( along / 2.1 + cfHash( vec2( n, 3.0 ) ) ) * 2.1;
        groove = max( groove, 1.0 - smoothstep( 0.0015, 0.0015 + max( fwidth( along ), 1e-4 ) * 1.5, min( e, 2.1 - e ) ) );
      }
      across += id * 7.0;
    }
    float slow = texture2D( cafeNoise, vec2( along * 0.22 + id * 3.1, across * 1.7 ) ).r;
    float rings = 0.5 + 0.5 * sin( across * 95.0 + slow * 13.0 + along * 0.6 );
    float fine = texture2D( cafeNoise, vec2( along * 0.9 + id, across * 21.0 ) ).r;
    float seen = 1.0 - smoothstep( 0.004, 0.02, max( fwidth( across ), 1e-5 ) );
    c *= mix( 1.0, ( 0.74 + 0.5 * mix( rings, slow, 0.45 ) ) * ( 0.8 + 0.4 * fine ), 0.4 + 0.6 * seen ) * ( 0.82 + 0.36 * id );
    c = mix( c, c * vec3( 1.22, 1.0, 0.82 ), 0.5 * slow );
    c *= 1.0 - 0.75 * groove;
    if ( floorboards ) {
      // Walked bare and dull down the middle, dark along the walls.
      float worn = smoothstep( 0.35, 0.75, texture2D( cafeNoise, p.xz * vec2( 0.21, 0.13 ) ).r ) * smoothstep( 0.0, 0.7, p.x - 2.9 ) * smoothstep( 5.5, 4.4, p.x );
      c = mix( c * 0.85, c * vec3( 1.55, 1.45, 1.3 ), worn );
      cfRough = mix( 0.34, 0.62, worn ) + 0.12 * fine;
    } else cfRough += 0.16 * ( fine - 0.5 ) + 0.3 * groove;
  } else if ( cfKind == 3 ) {
    float smudge = texture2D( cafeNoise, p.xy * 1.9 + p.z * 1.3 ).r;
    c *= 0.86 + 0.2 * smudge;
    cfRough *= 0.75 + 0.6 * smudge;
  } else if ( cfKind == 5 ) {
    float weave = sin( p.x * 2600.0 ) * sin( p.z * 2600.0 + p.y * 2600.0 );
    float seen = 1.0 - smoothstep( 0.0004, 0.0012, length( fwidth( p ) ) );
    c *= 0.92 + 0.1 * texture2D( cafeNoise, p.xz * 1.3 + p.y ).r + 0.06 * weave * seen;
  } else if ( cfKind == 6 ) {
    c = vec3( 0.8, 0.82, 0.8 ) * ( 0.8 + 0.25 * smoothstep( 0.2, 0.6, texture2D( cafeNoise, p.zy * 0.8 ).r ) );
  } else if ( cfKind == 0 && pattern > 4.5 && pattern < 5.5 ) {
    // Plaster under years of smoke: browner to the ceiling and in the corners of things, in slow clouds, a few fine cracks.
    float slow = texture2D( cafeNoise, vec2( p.x + p.z, p.y ) * 0.17 ).r;
    float quick = texture2D( cafeNoise, vec2( p.x + p.z, p.y + p.x * 0.7 ) * 0.9 ).r;
    float smoke = smoothstep( 1.4, 2.8, p.y + 0.5 * slow );
    c = mix( c, c * vec3( 0.86, 0.72, 0.5 ), 0.25 + 0.5 * smoke );
    c *= 0.88 + 0.16 * slow + 0.08 * quick;
    cfRough = 0.8;
  } else if ( pattern > 6.5 ) {
    // Cement tiles of 20 cm: a check, a small lozenge where four meet, each its own shade, dull where they are walked on.
    vec2 q = ( vUvM - vec2( 0.1 ) ) / 0.2;
    cfTileId = floor( q );
    float id = cfHash( cfTileId );
    vec2 f = abs( fract( q ) - 0.5 );
    float px = max( length( fwidth( q ) ), 1e-4 );
    float joint = smoothstep( 0.49 - px, 0.492, max( f.x, f.y ) );
    float dark = mod( cfTileId.x + cfTileId.y, 2.0 );
    vec3 light = vec3( 0.5, 0.42, 0.3 ), deep = vec3( 0.16, 0.075, 0.05 );
    c = mix( light, deep, dark );
    float loz = smoothstep( 0.79 - px, 0.79 + px, f.x + f.y );
    c = mix( c, vec3( 0.07, 0.085, 0.09 ), loz );
    float worn = texture2D( cafeNoise, p.xz * 0.23 ).r;
    float grit = texture2D( cafeNoise, p.xz * 3.7 ).r;
    c *= ( 0.82 + 0.3 * id ) * ( 0.8 + 0.4 * worn ) * ( 0.9 + 0.2 * grit );
    c = mix( c, vec3( 0.12, 0.1, 0.08 ), joint * 0.8 );
    cfRough = mix( 0.26, 0.5, worn ) + 0.12 * grit + 0.3 * joint;
    cfTilt = 0.012;
  } else if ( pattern > 0.5 && pattern < 3.5 ) {
    bool wall = pattern > 2.5;
    vec2 size = wall ? vec2( 0.15 ) : vec2( 0.3 );
    vec2 q = vUvM / size;
    cfTileId = floor( q );
    vec2 f = ( 0.5 - abs( fract( q ) - 0.5 ) ) * size;
    float d = min( f.x, f.y );
    float joint = 1.0 - smoothstep( 0.0015, 0.0015 + max( fwidth( d ), 1e-4 ) * 1.5, d );
    c *= ( 0.93 + 0.1 * cfHash( cfTileId ) ) * mix( 1.0, 0.55, joint );
    cfRough = ( wall ? 0.12 : 0.4 ) + 0.5 * joint;
    cfTilt = 0.01;
  } else {
    c *= 0.95 + 0.1 * texture2D( cafeNoise, p.xz * 0.9 + p.y ).r;
  }
  diffuseColor.rgb = c;
}
`;

const NORMAL = /* glsl */ `
if ( cfTilt > 0.0 ) {
  vec3 lean = vec3( cfHash( cfTileId + 1.7 ), cfHash( cfTileId + 5.1 ), cfHash( cfTileId + 9.3 ) ) - 0.5;
  normal = normalize( normal + cfTilt * 2.0 * lean );
}
`;

const LIGHT = /* glsl */ `
{
  vec3 n = cafeTurn * ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz;
  vec3 at = ( vCafe + n * 0.1 ) / cafeSize;
  vec4 a = texture( cafeLightA, at );
  vec4 b = texture( cafeLightB, at );
  a *= a;
  vec3 way = b.rgb * 2.0 - 1.0;
  float one = min( length( way ), 1.0 ); // 1: all from one side
  float lamps = a.a * cafeScale.y * ( max( dot( n, way ), 0.0 ) + ( 1.0 - one ) * 0.3 + 0.05 );
  vec3 light = ${LAMPS.toFixed(1)} * cafeLamps * ( vec3( 1.0, 0.79, 0.53 ) * lamps + a.rgb * cafeScale.x * 1.5 + vec3( 0.02, 0.015, 0.01 ) )
    + ${DAY.toFixed(1)} * cafeDay * b.a * b.a * cafeScale.z;
  reflectedLight.directDiffuse *= mix( 1.0, 0.3, cafePower ); // the two real lamps (for the people) and a gun's flash: the rest is in the pictures. Without the lamps the torch counts in full.
  iblIrradiance = vec3( 0.0 );
  irradiance = light;
  // The room, mirrored: the ray from here to the wall of its box, seen from where the picture was taken.
  vec3 v = normalize( vCafe - vCafeEye );
  vec3 r = normalize( mix( reflect( v, n ), n, pow4( material.roughness ) ) );
  bool bar = vCafe.z > ${SPLIT.toFixed(2)};
  vec3 lo = bar ? cafeBox[ 3 ] : cafeBox[ 0 ], hi = bar ? cafeBox[ 4 ] : cafeBox[ 1 ], mid = bar ? cafeBox[ 5 ] : cafeBox[ 2 ];
  vec3 to = ( mix( lo, hi, step( 0.0, r ) ) - vCafe ) / ( abs( r ) + 1e-4 ) * sign( r + 1e-6 );
  float t = max( min( to.x, min( to.y, to.z ) ), 0.0 );
  vec3 ray = normalize( vCafe + r * t - mid );
  float blur = clamp( material.roughness * mix( 0.6, 1.0, clamp( t / 2.0, 0.0, 1.0 ) ), 0.0, 1.0 ); // sharper close to the wall it mirrors
  vec3 seen = bar ? textureCubeUV( cafeBar, ray, blur ).rgb : textureCubeUV( envMap, ray, blur ).rgb;
  // Little is mirrored where little light comes: under a table, behind a radiator.
  float open = clamp( dot( light, vec3( 0.4 ) ) / 0.55, 0.12, 1.0 );
  radiance = min( seen, vec3( 200.0 ) ) * open;
}
`;

const PARS = /* glsl */ `
precision highp sampler3D;
varying vec3 vCafe;
varying vec3 vPiece; // in the piece's own space: a door's grain turns with it
varying vec3 vCafeEye;
flat varying vec3 vGrain;
flat varying vec3 vSide;
flat varying vec3 vMade;
varying vec2 vLook;
varying vec2 vUvM;
varying vec2 vPic;
uniform sampler3D cafeLightA;
uniform sampler3D cafeLightB;
uniform sampler2D cafeNoise;
uniform sampler2D cafeArt;
uniform sampler2D cafeBar;
uniform vec3 cafeSize;
uniform vec3 cafeScale;
uniform vec3 cafeBox[ 6 ];
uniform mat3 cafeTurn;
uniform float cafeLamps;
uniform float cafePower;
uniform vec3 cafeDay;
uniform float cafeGlow;
float cfHash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
`;

interface Dress { geometry: THREE.BufferGeometry; material: THREE.Material }
interface Light { a: THREE.Data3DTexture; b: THREE.Data3DTexture; size: THREE.Vector3; scale: THREE.Vector3 }

async function loadLight(): Promise<Light> {
  const res = await fetch('/models/cafe_light.bin');
  if (!res.ok || !res.body) throw new Error('no café light');
  const { head, a, b } = readLight(new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
  const [w, h, d] = head.size;
  const tex = (data: Uint8Array) => {
    const t = new THREE.Data3DTexture(data as Uint8Array<ArrayBuffer>, w, h, d);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  };
  return { a: tex(a), b: tex(b), size: new THREE.Vector3(w, h, d).multiplyScalar(head.cell), scale: new THREE.Vector3(head.passed, head.direct, head.day) };
}

/** What each triangle is made of and which way its grain runs, from its colour and its sides; the glassware apart. */
export function sorted(g: THREE.BufferGeometry): { solid: THREE.BufferGeometry | null; glass: THREE.BufferGeometry | null } {
  const pos = g.attributes.position, col = g.attributes.color, look = g.attributes.look;
  const n = pos.count;
  const key = (r: number, gr: number, b: number) => `${Math.round(r * 4000)},${Math.round(gr * 4000)},${Math.round(b * 4000)}`;
  const kinds = new Map(Object.entries(MADE).map(([hex, m]) => {
    const c = new THREE.Color(hex);
    return [key(c.r, c.g, c.b), m];
  }));
  const gl = new THREE.Color(GLASS), wood = new THREE.Color('#4a2e1c');
  const glassKey = key(gl.r, gl.g, gl.b), woodKey = key(wood.r, wood.g, wood.b);
  const make = new Float32Array(n * 3), grain = new Float32Array(n * 3), side = new Float32Array(n * 3);
  const isGlass = new Uint8Array(n / 3);
  const [a, b, c, e1, e2, e3, w] = Array.from({ length: 7 }, () => new THREE.Vector3());
  for (let t = 0; t < n; t += 3) {
    const k = key(col.getX(t), col.getY(t), col.getZ(t));
    if (k === glassKey) isGlass[t / 3] = 1;
    a.fromBufferAttribute(pos, t);
    b.fromBufferAttribute(pos, t + 1);
    c.fromBufferAttribute(pos, t + 2);
    // Of a face's two triangles each has the face's two sides and its diagonal: the longer side is the grain's way.
    const legs = [e1.subVectors(b, a), e2.subVectors(c, b), e3.subVectors(a, c)].sort((p, q) => q.lengthSq() - p.lengthSq());
    const long = legs[1];
    w.crossVectors(legs[1], legs[2]).normalize();
    let m = kinds.get(k) ?? [KIND.plain, look.getY(t), 0];
    const upright = Math.abs(w.y) < 0.1;
    const high = Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y);
    const wide = Math.max(Math.hypot(a.x - b.x, a.z - b.z), Math.hypot(b.x - c.x, b.z - c.z), Math.hypot(a.x - c.x, a.z - c.z));
    if (k === woodKey && upright && high > 0.6 && high < 1.45 && wide > 0.12) {
      m = [KIND.panel, 0.34, 0];
      long.set(0, 1, 0);
    }
    if (look.getX(t) > 5.5) m = [KIND.plain, 0.5, 0]; // the floors have their own patterns, whatever their colour
    long.normalize();
    for (let i = t; i < t + 3; i++) {
      make.set(m, i * 3);
      long.toArray(grain, i * 3);
      w.toArray(side, i * 3);
    }
  }
  const extra: [string, Float32Array, number][] = [['made', make, 3], ['grain', grain, 3], ['side', side, 3], ['pic', new Float32Array(n * 2), 2]];
  const pick = (want: number): THREE.BufferGeometry | null => {
    const out = new THREE.BufferGeometry();
    const tris = isGlass.reduce((s, v) => s + (v === want ? 1 : 0), 0);
    if (!tris) return null;
    for (const [name, from, size] of [...Object.entries(g.attributes).map(([k, at]) => [k, at.array as Float32Array, at.itemSize] as const), ...extra]) {
      const to = new Float32Array(tris * 3 * size);
      let o = 0;
      for (let t = 0; t < n / 3; t++) {
        if (isGlass[t] !== want) continue;
        to.set(from.subarray(t * 3 * size, (t + 1) * 3 * size), o);
        o += 3 * size;
      }
      out.setAttribute(name, new THREE.BufferAttribute(to, size));
    }
    return out;
  };
  return { solid: pick(0), glass: pick(1) };
}

/** The pictures: a flat piece each, its tile of the sheet on it. */
function hung(list: (string | number)[][]): THREE.BufferGeometry[] {
  return list.map(([tile, x, y, z, w, h, face]) => {
    const g = new THREE.PlaneGeometry(w as number, h as number).toNonIndexed();
    const [u0, v0, s] = tileAt(tile as number);
    const uv = g.attributes.uv;
    const n = uv.count;
    const pic = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) pic.set([u0 + uv.getX(i) * s, v0 + uv.getY(i) * s], i * 2);
    g.rotateY({ '+v': 0, '-v': Math.PI, '+u': Math.PI / 2, '-u': -Math.PI / 2 }[face as string] ?? 0).translate(x as number, y as number, z as number);
    const all = (v: number[]) => new THREE.BufferAttribute(Float32Array.from({ length: n * v.length }, (_, i) => v[i % v.length]), v.length);
    g.setAttribute('pic', new THREE.BufferAttribute(pic, 2));
    g.setAttribute('color', all([1, 1, 1]));
    g.setAttribute('look', all([0, 0.4]));
    g.setAttribute('made', all([KIND.picture, 0.4, 0]));
    g.setAttribute('grain', all([0, 1, 0]));
    g.setAttribute('side', all([0, 0, 1]));
    return g;
  });
}

/** A part of the plain rooms with its corners rounded off: more sides, and the opal lamps' outlines as curves. */
function rounder(p: Part): Part {
  if (p[0] === 'r') return (p[7] as number) > 0.016 ? [...p.slice(0, 9), Math.max(12, p[9] as number)] : p;
  if (p[0] !== 'l') return p;
  let profile = p[4] as number[][];
  if (p[5] === '#efe6cf') {
    const curve = new THREE.SplineCurve(profile.map(([r, h]) => new THREE.Vector2(r, h)));
    profile = curve.getPoints(16).map((q, i) => [i % 16 ? Math.max(q.x, 0) : 0, q.y]);
  }
  return [...p.slice(0, 4), profile, p[5], Math.max((p[6] as number) > 4 ? 18 : 4, p[6] as number)];
}

export class CafeLook {
  private on = false;
  private plain: THREE.Mesh;
  private early: THREE.Mesh;
  private had: { material: THREE.Material | THREE.Material[]; depth: THREE.BufferGeometry };
  private readonly unseen = new THREE.MeshBasicMaterial({ visible: false });
  private readonly solid: THREE.Mesh;
  private readonly glass: THREE.Mesh | null;
  private readonly uniforms: Record<string, { value: unknown }>;
  private readonly mirror = new THREE.Scene();
  private readonly cubes: { target: THREE.WebGLCubeRenderTarget; camera: THREE.CubeCamera }[] = [];
  private readonly panes = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly seen: (THREE.WebGLRenderTarget | null)[] = [null, null];
  private readonly takenAt = [-1, -1];
  private since = 9;
  private inside = false;
  private readonly doors: { inside: boolean; mesh: THREE.Mesh; plain: Dress; look: Dress }[] = [];

  private constructor(private renderer: THREE.WebGLRenderer, group: THREE.Object3D, solid: THREE.BufferGeometry, glass: THREE.BufferGeometry | null, light: Light, readonly art: THREE.Texture) {
    this.plain = group.getObjectByName('walk-in:plain') as THREE.Mesh;
    this.early = group.getObjectByName('walk-in:depth') as THREE.Mesh;
    this.had = { material: this.plain.material, depth: this.early.geometry };
    const box = ROOMS.flatMap((r) => [r.lo, r.hi, r.at]).map((v) => new THREE.Vector3(...v));
    this.plain.updateWorldMatrix(true, false);
    const turn = new THREE.Matrix3().setFromMatrix4(this.plain.matrixWorld).transpose();
    this.uniforms = {
      cafeLightA: { value: light.a }, cafeLightB: { value: light.b }, cafeSize: { value: light.size }, cafeScale: { value: light.scale },
      cafeNoise: { value: groundNoise() }, cafeArt: { value: art }, cafeBar: { value: null }, cafeBox: { value: box }, cafeTurn: { value: turn }, cafeFrame: { value: this.plain.matrixWorld.clone().invert() },
      cafeLamps: { value: 1 }, cafePower: powerLeft, cafeDay: { value: new THREE.Color(0.8, 0.9, 1) }, cafeGlow: lampGlow,
    };
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // Each room is drawn for its mirrored picture by a material of its own, that mirrors nothing itself, in the café's own frame.
    const inside = new THREE.Mesh(solid, this.material('mirror'));
    this.mirror.add(inside);
    for (const [x, y, z, w, h, side] of [[2.17, 1.78, 0.14, 1.92, 1.65, 0], [5.6, 1.43, 3.1, 1.2, 1.15, 1], [5.6, 1.43, 8.71, 1.2, 1.15, 1], [5.6, 1.43, 14.33, 1.2, 1.15, 1]]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.panes);
      pane.position.set(x, y, z);
      if (side) pane.rotation.y = -Math.PI / 2;
      this.mirror.add(pane);
    }
    for (const r of ROOMS) {
      const target = new THREE.WebGLCubeRenderTarget(CUBE, { type: THREE.HalfFloatType });
      const camera = new THREE.CubeCamera(0.05, 30, target);
      camera.position.fromArray(r.at);
      camera.updateMatrixWorld(true);
      this.cubes.push({ target, camera });
    }
    this.solid = new THREE.Mesh(solid, this.material('solid'));
    this.solid.name = 'café';
    this.glass = glass ? new THREE.Mesh(glass, this.material('glass')) : null;
    for (const m of [this.solid, this.glass]) {
      if (!m) continue;
      m.userData.ignoreRay = true;
      m.visible = false;
      this.plain.parent!.add(m);
    }
    if (this.glass) this.glass.renderOrder = 2;
    this.dressDoors();
  }

  /** The inner doors in the same light: each leaf with four raised panels a side, its grain upright, its handle brass. */
  private dressDoors(): void {
    // world/walkIn.ts: the rooms, the outer doors, the inner ones. An outer door takes its look only seen from inside.
    const [, outer, inner] = this.plain.parent?.parent?.children ?? [];
    for (const [group, inside] of [[outer, true], [inner, false]] as const) group?.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (!mesh.isMesh || !m.isMeshStandardMaterial || m.transparent) return;
      const metal = m.metalness > 0.5;
      const own = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      own.computeBoundingBox();
      const { min, max } = own.boundingBox!;
      const w = max.x - min.x, h = max.y - min.y;
      const pieces = [own];
      if (!metal && w > 0.6) {
        for (const s of [-1, 1]) {
          for (const [x0, x1] of [[0.12, 0.47], [0.53, 0.88]]) {
            for (const [y0, y1] of h > 1.5 ? [[0.08, 0.44], [0.52, 0.93]] : [[0.12, 0.88]]) {
              for (const [inset, deep] of [[0, 0.008], [0.03, 0.013]]) {
                pieces.push(new THREE.BoxGeometry((x1 - x0) * w - inset * 2, (y1 - y0) * h - inset * 2, deep * 2)
                  .translate(min.x + ((x0 + x1) / 2) * w, min.y + ((y0 + y1) / 2) * h, s > 0 ? max.z : min.z).toNonIndexed());
              }
            }
          }
        }
      }
      const c = new THREE.Color(metal ? '#b08d3c' : inside ? '#cfc6ac' : '#4a2e1c');
      for (const g of pieces) {
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        const n = g.attributes.position.count;
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
        g.setAttribute('look', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? 0.5 : 0)), 2));
      }
      this.doors.push({ inside, mesh, plain: { geometry: mesh.geometry, material: m }, look: { geometry: sorted(mergeGeometries(pieces)).solid!, material: this.solid.material as THREE.Material } });
    });
  }

  /** The café's rooms are in (`group`: its walk-in): their look, its shaders compiled by `prepare`, a piece at a time. */
  static async build(renderer: THREE.WebGLRenderer, group: THREE.Object3D, prepare: (o: THREE.Object3D) => Promise<unknown>): Promise<CafeLook> {
    const [light, more, rooms] = await Promise.all([loadLight(), import('../data/keet_more.json'), import('../data/keet_rooms.json')]);
    const { dressing: added, pictures } = more.default as unknown as { dressing: Part[]; pictures: (string | number)[][] };
    const own = (rooms.default as unknown as { parts: Part[] }).parts;
    const plain = group.getObjectByName('walk-in:plain') as THREE.Mesh;
    // The plain mesh is the rooms' blocks, then their parts: the blocks as they are, the parts again, rounder.
    const blocks = plain.geometry.clone();
    const n = blocks.attributes.position.count - own.reduce((s, p) => s + part(p).attributes.position.count, 0);
    for (const [k, a] of Object.entries(blocks.attributes)) blocks.setAttribute(k, new THREE.BufferAttribute((a.array as Float32Array).slice(0, n * a.itemSize), a.itemSize));
    await idle();
    const parts = [...own.map(rounder), ...added];
    const solids: THREE.BufferGeometry[] = [], glasses: THREE.BufferGeometry[] = [];
    const sort = (g: THREE.BufferGeometry) => {
      const { solid, glass } = sorted(g);
      if (solid) solids.push(solid);
      if (glass) glasses.push(glass);
    };
    sort(blocks);
    for (let i = 0; i < parts.length; i += 100) {
      sort(mergeGeometries(parts.slice(i, i + 100).map((p) => litPart(p))));
      await idle();
    }
    const glass = glasses.length ? mergeGeometries(glasses) : null;
    const art = await cafeArt(idle);
    const look = new CafeLook(renderer, group, mergeGeometries([...solids, ...hung(pictures)]), glass, light, art);
    // Compiled for the cube they are drawn in: for the screen they would be other shaders, and the first picture would wait.
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(look.cubes[0].target);
    const ready = renderer.compileAsync(look.mirror, look.cubes[0].camera.children[0] as THREE.Camera);
    renderer.setRenderTarget(was);
    const warmed = warmCubeLight(renderer, CUBE);
    await ready.catch(() => undefined);
    await programsBuilt(renderer, idle);
    for (const i of [0, 1]) {
      look.take(i, 1);
      await idle();
    }
    warmed();
    const aside = new THREE.Group();
    for (const m of [look.solid, look.glass]) if (m) aside.add(new THREE.Mesh(m.geometry, m.material));
    await prepare(aside).catch(() => undefined);
    return look;
  }

  private material(use: 'solid' | 'glass' | 'mirror'): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    if (use === 'glass') Object.assign(m, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      if (use === 'mirror') shader.uniforms.cafeFrame = { value: new THREE.Matrix4() }; // drawn in the café's own frame
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
attribute vec3 made; attribute vec3 grain; attribute vec3 side; attribute vec2 look; attribute vec2 pic;
varying vec3 vCafe; varying vec3 vPiece; varying vec3 vCafeEye; uniform mat4 cafeFrame; flat varying vec3 vGrain; flat varying vec3 vSide; flat varying vec3 vMade;
varying vec2 vLook; varying vec2 vUvM; varying vec2 vPic;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vPiece = position; vCafe = ( cafeFrame * modelMatrix * vec4( position, 1.0 ) ).xyz; vCafeEye = ( cafeFrame * vec4( cameraPosition, 1.0 ) ).xyz;
vGrain = grain; vSide = side; vMade = made; vLook = look; vUvM = uv; vPic = pic;`);
      let f = shader.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`);
      if (use === 'mirror') {
        // Only what it looks like by its own light, matt; its metals as their colour.
        f = f
          .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}\ncfMetal = 0.0; cfRough = 1.0;`)
          .replace('#include <lights_fragment_maps>', LIGHT.replace(/\/\/ The room, mirrored[\s\S]*radiance = .*\n/, ''));
      } else if (use === 'glass') {
        f = f
          .replace('#include <color_fragment>', '#include <color_fragment>\nfloat cfRough = 0.05, cfMetal = 0.0, cfTilt = 0.0; vec2 cfTileId = vec2( 0.0 );\ndiffuseColor.rgb *= 0.35;')
          .replace('#include <opaque_fragment>', `
          float cfA = clamp( 0.1 + dot( totalSpecular, vec3( 0.4 ) ), 0.0, 1.0 );
          gl_FragColor = vec4( ( totalDiffuse * 0.1 + totalSpecular ) / cfA, cfA );`);
      } else f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`);
      shader.fragmentShader = f
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( cfRough, 0.04, 1.0 );')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cfMetal;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif ( vLook.x < -0.5 ) totalEmissiveRadiance += diffuseColor.rgb * cafeGlow * ( vLook.x < -1.5 ? 0.45 : 1.6 ) * ( 0.35 + 0.65 * abs( dot( normal, normalize( vViewPosition ) ) ) );')
        .replace('#include <lights_fragment_begin>', NO_SUN)
        .replace('#include <lights_fragment_maps>', LIGHT);
    };
    m.customProgramCacheKey = () => `café ${use}`;
    return m;
  }

  /** Draw a room round its middle, and make of it what the shiny things in it mirror. */
  private take(i: number, day: number): void {
    const r = this.renderer;
    const { target, camera } = this.cubes[i];
    const auto = r.shadowMap.autoUpdate, was = r.shadowMap.needsUpdate, tone = r.toneMapping;
    r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
    camera.update(r, this.mirror);
    const made = this.pmrem.fromCubemap(target.texture, this.seen[i] ?? undefined);
    r.shadowMap.autoUpdate = auto;
    r.shadowMap.needsUpdate = was;
    r.toneMapping = tone;
    this.seen[i] = made;
    this.takenAt[i] = day;
    if (i) this.uniforms.cafeBar.value = made.texture;
    else for (const m of [this.solid, this.glass]) if (m) (m.material as THREE.MeshStandardMaterial).envMap = made.texture;
  }

  /** Each frame: whether this preset has it (Medium and up), whether the eye is in the café, and the night, 0 to 1. */
  update(dt: number, fine: boolean, inside: boolean, night: number): void {
    if (fine !== this.on) {
      this.on = fine;
      this.plain.material = fine ? this.unseen : this.had.material;
      this.early.geometry = fine ? this.solid.geometry : this.had.depth;
      this.solid.visible = fine;
      if (this.glass) this.glass.visible = fine;
      for (const d of this.doors) Object.assign(d.mesh, fine && (!d.inside || inside) ? d.look : d.plain);
      this.inside = inside;
    }
    if (inside !== this.inside) {
      this.inside = inside;
      for (const d of this.doors) if (d.inside) Object.assign(d.mesh, fine && inside ? d.look : d.plain);
    }
    if (!fine) return;
    const day = Math.max(0.015, 1 - night);
    (this.uniforms.cafeDay.value as THREE.Color).setRGB(0.86 * day, 0.93 * day, day);
    this.uniforms.cafeLamps.value = (0.92 - 0.42 * night) * roomLight(); // the eye opens up at night (world/weather.ts): as strong as by day, the rooms burnt out
    this.panes.color.setRGB(2.4 * day, 2.6 * day, 2.8 * day);
    this.since += dt;
    if (!inside || this.since < 1.5) return;
    const stale = this.takenAt.findIndex((t) => Math.abs(t - day) > 0.12);
    if (stale < 0) return;
    this.since = 0;
    this.take(stale, day);
  }
}
