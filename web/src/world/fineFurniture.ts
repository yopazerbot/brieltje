import * as THREE from 'three';
import type { Bunch } from './cafeRoomsPack';
import { bunchGeometry, CafeRoomsLook, type LookExtra } from './cafeRoomsLook';
import { openFurniture, type FineFile, type FineHead } from './fineFurnitureWorker';
import { homeLook, homeSurfaces } from './homeLook';

/**
 * The furniture anyone can put down (world/furnishing.ts), finer, for Medium and up: the same pieces at the same sizes with
 * round edges, seams, folds, real woods and cloths, and the soft shade they throw on the floor. One file for all of them,
 * made by tools/fine_furniture.py and unrolled in a worker. This module comes in with the first piece near the eye, so a
 * phone and Low never fetch any of it.
 *
 * Their look is the rooms' (world/cafeRoomsLook.ts with the homes' materials, world/homeLook.ts) in the game's own lights. In
 * a home whose rooms have their light worked out, the light in the air there lights them (world/homeAir.ts lit()).
 */
const FILE = '/models/furniture.bin';

/** By day the lamps are on this far, at dusk all the way (as world/homeRooms.ts) */
const LAMPS_DAY = 0.16;

/** The names of those below: one that an older file doesn't know is never met in it */
const KINDS = ['RUG_ARCS', 'RUG_FLECK', 'JUTE', 'STRIPE', 'QUILT', 'OPAL', 'EMPERADOR', 'MELANGE', 'JOINT', 'GROOVED', 'SLOTTED'].map((k) => `#ifndef K_${k}\n#define K_${k} -1\n#endif\n`).join('');

/** What only this furniture is made of (OWN in the tool): patterns that count from a piece's middle, at (4, 4) metres of its grain. */
const OWN = /* glsl */ `
  else if ( spKind == K_RUG_ARCS ) {
    // Wool in sand and cream with brown brushed across it, and wide fans of dark dashes over that.
    vec2 p = g - 4.0;
    float h = hmRise( 2.0, g, 0.27, 1.0, spLean ), bent = spN( p * 0.31 ) - 0.5;
    float dab = spN( vec2( p.x * 0.83 + bent * 0.2, p.y * 2.9 ) ) * 0.62 + spN( vec2( p.x * 2.1 + 0.4, p.y * 6.7 + bent ) ) * 0.38;
    c = mix( c, c * vec3( 0.5, 0.4, 0.32 ), smoothstep( 0.47, 0.66, dab ) );
    c = mix( c, c * vec3( 1.16, 1.15, 1.12 ), smoothstep( 0.45, 0.28, dab ) );
    float ink = 0.0;
    for ( int i = 0; i < 3; i ++ ) {
      vec2 at = i == 0 ? vec2( - 0.95, 0.35 ) : i == 1 ? vec2( 1.12, - 0.62 ) : vec2( 0.55, 1.75 ), q = p - at;
      float r = length( q ) + bent * 0.05, a = atan( q.y, q.x ), n = floor( r / 0.095 ), px_ = max( fwidth( r ), 1e-4 );
      float line = 1.0 - smoothstep( 0.012, 0.022 + px_, abs( fract( r / 0.095 ) - 0.5 ) * 0.095 );
      float dash = smoothstep( 0.33, 0.5, spN( vec2( a * r * 1.9 + n * 0.37, n * 0.21 ) ) ), fan = smoothstep( 1.25, 1.0, r ) * smoothstep( 0.22, 0.34, r );
      ink = max( ink, line * dash * fan * ( i == 0 ? step( - 1.9, a ) * step( a, 1.5 ) : i == 1 ? step( 1.1, abs( a ) ) : step( a, 0.2 ) ) );
    }
    c = mix( c, vec3( 0.06, 0.042, 0.03 ), ink * 0.72 );
    c *= ( 0.6 + 0.5 * h ) * ( 0.93 + 0.13 * spN( g * 0.53 ) );
    spSheen = 0.8;
  } else if ( spKind == K_RUG_FLECK ) {
    // A deep pile of twisted yarns in several greys, brushed this way and that: strands of a centimetre or two, two layers of
    // them across each other and bent by how the pile lies, or their pattern would come back every few of them.
    vec2 q = vec2( g.x * 0.8 - g.y * 0.6, g.x * 0.6 + g.y * 0.8 ), n = vec2( g.x * 0.28 + g.y * 0.96, g.y * 0.28 - g.x * 0.96 );
    float h = hmRise( 2.0, q, 0.31, 1.25, spLean ), near = 1.0 - smoothstep( 0.002, 0.008, px ), lies = spN( g * 0.61 ), b = lies * 0.17;
    float yarn = near > 0.0 ? spN( vec2( ( q.x + b ) * 7.9, ( q.y + b ) * 19.0 ) ) * 0.5 + spN( vec2( ( n.x - b ) * 15.1, ( n.y + b ) * 6.7 + 0.3 ) ) * 0.5 : 0.46;
    c *= mix( vec3( 1.0 ), mix( vec3( 1.0 ), vec3( 1.75, 1.72, 1.7 ), smoothstep( 0.55, 0.66, yarn ) ) * mix( 1.0, 0.55, smoothstep( 0.45, 0.35, yarn ) ), near );
    c *= ( 0.42 + 0.72 * h ) * ( 0.9 + 0.18 * lies );
    spSheen = 0.9;
  } else if ( spKind == K_JUTE ) {
    // A plait laid round and round from the middle: two strands over each other.
    vec2 p = g - 4.0;
    float r = length( p ), wide = 0.019, n = floor( r / wide ), w = fract( r / wide ) - 0.5, near = 1.0 - smoothstep( 0.0015, 0.007, px );
    float run = atan( p.y, p.x ) * r / 0.021 + n * 0.5, twist = 0.5 + 0.5 * sin( 6.28318 * ( run + ( w > 0.0 ? w : - w ) * 1.4 ) );
    c *= mix( 0.8, ( 0.4 + 0.72 * ( 1.0 - 3.6 * w * w ) ) * ( 0.72 + 0.4 * twist ), near ) * ( 0.86 + 0.28 * spN( vec2( n * 0.13, run * 0.02 ) ) ) * ( 0.88 + 0.24 * spN( g * 9.0 ) );
    spLean += p / max( r, 0.01 ) * w * 1.5 * near + spRise( g * 7.0 ) * 0.6 * near;
    spSheen = 0.3;
  } else if ( spKind == K_STRIPE ) {
    // Woven bands across the bed: white, slate, white, taupe.
    float s = fract( g.y / 0.262 ) * 4.0, k = floor( s ), e = 0.5 - abs( fract( s ) - 0.5 ), soft_ = clamp( e / max( fwidth( s ), 0.012 ) * 2.0, 0.0, 1.0 );
    vec3 band = k == 1.0 ? vec3( 0.1, 0.108, 0.13 ) : k == 3.0 ? vec3( 0.21, 0.165, 0.13 ) : c;
    c = mix( mix( c, vec3( 0.16, 0.14, 0.135 ), 0.4 ), band, soft_ );
    float h = hmRise( 0.0, g, 0.09, 0.8, spLean );
    c *= ( 0.8 + 0.28 * h ) * ( 0.95 + 0.09 * spN( g * 1.3 ) );
    spLean += spRise( g * 1.6 ) * 0.4;
    spSheen = 0.6;
  } else if ( spKind == K_QUILT ) {
    // Stitched through in diamonds, full between the seams.
    vec2 d = vec2( g.x + g.y, g.x - g.y ) / 0.19, f = fract( d ) - 0.5, up = 0.5 - abs( f );
    float seam_ = min( up.x, up.y ) * 0.134, near = 1.0 - smoothstep( 0.002, 0.012, px );
    vec2 l = sign( f ) * exp( - up * 0.134 / 0.012 ) * 0.42;
    spLean += vec2( l.x + l.y, l.x - l.y ) * near + spRise( g * 1.9 ) * 0.5;
    float h = hmRise( 0.0, g, 0.09, 0.5, spLean );
    c *= ( 0.86 + 0.19 * h ) * ( 0.8 + 0.2 * smoothstep( 0.0, 0.02, seam_ ) );
    spSheen = 0.6;
  } else if ( spKind == K_MELANGE ) {
    // Bouclé of a pale yarn and a mossy grey one, twisted: loops of the one with the other in the hollows between them.
    float h = hmRise( 1.0, g, 0.2, 1.1, spLean ), near = 1.0 - smoothstep( 0.002, 0.009, px );
    float moss = 0.85 * ( 1.0 - smoothstep( 0.62, 0.84, h ) );
    c = mix( c * vec3( 0.82, 0.815, 0.79 ), mix( c * ( 0.62 + 0.46 * h ), c * vec3( 0.42, 0.41, 0.33 ), moss ), near );
    spLean += spRise( g * 1.3 ) * 0.3;
    spSheen = 0.8;
  } else if ( spKind == K_OPAL ) {
    // Milky glass, lit from within where its lamp is.
    spGlow = c * 5.0 * spPower;
    c *= 0.9;
  } else if ( spKind == K_EMPERADOR ) {
    // Brown marble in shards, ochre and cream in the cracks between them.
    float bent = spN( g * 1.9 ), v = abs( spN( g * 1.7 + bent * 0.35 ) - 0.5 ), w = abs( spN( g * 4.3 - bent * 0.3 ) - 0.5 );
    float vein = max( 1.0 - smoothstep( 0.0, 0.03, v ), 0.55 * ( 1.0 - smoothstep( 0.0, 0.024, w ) ) );
    c *= 0.62 + 0.8 * spN( g * 3.1 + bent );
    c = mix( c, vec3( 0.34, 0.2, 0.11 ), vein * 0.6 * smoothstep( 0.25, 0.7, bent ) );
    spRough += 0.06 * spN( g * 2.3 );
  } else if ( spKind == K_JOINT ) {
    // Lacquer along the edge of a door or a drawer, the joint a line 4 metres across its grain. As a gap of a few millimetres it is thinner
    // than a dot of the picture from two metres on, and broke into dashes.
    float line = hmLine( abs( g.y - 4.0 ), 0.0016, max( fwidth( g.y ), 1e-5 ) );
    c *= ( 0.98 + 0.03 * spN( g * 0.7 ) ) * ( 1.0 - 0.84 * line );
    spRough = mix( spRough + 0.04 * ( spN( g * 1.9 ) - 0.5 ), 0.9, line );
  } else if ( spKind == K_GROOVED ) {
    // The oval table's veneer with a groove milled round in it, 16 cm in from the edge. Cut into the top it hid its own floor behind its near
    // side from across the room, and what was left of it broke into dashes: drawn, it is a line that thins as it goes further off.
    c = hmVeneer( c, g, spRough, spLean );
    vec2 p = g - 4.0, q = vec2( max( abs( p.x ) - 0.55, 0.0 ), abs( p.y ) );
    float r = max( length( q ), 1e-3 ), off = r - 0.38875, across = max( fwidth( off ), 1e-5 ), line = hmLine( abs( off ), 0.0095, across );
    c *= 1.0 - 0.66 * line;
    spRough = mix( spRough, 0.72, line );
    spLean -= sign( p ) * q / r * clamp( off / 0.011, - 1.0, 1.0 ) * line * 0.6 * ( 1.0 - smoothstep( 0.002, 0.008, across ) );
  } else if ( spKind == K_SLOTTED ) {
    // The long chest's walnut front: two times three drawers, each from another board, between three uprights. The slots over them that one
    // pulls them by, 14.5 mm of shadow each, and the joints beside the uprights are drawn, as the groove.
    float s = ( g.y - 4.0 ) / 0.16933, k = floor( s + 0.5 ), x = abs( g.x - 3.0 ), ax = max( fwidth( g.x ), 1e-5 ), drawer = min( x - 0.01, 0.78 - x );
    float line = ( k < 0.5 ? 0.0 : hmLine( abs( s - k ) * 0.16933, 0.00725, max( fwidth( g.y ), 1e-5 ) ) ) * clamp( drawer / ax + 0.5, 0.0, 1.0 );
    vec2 way = drawer > 0.0 ? g : g.yx;
    c = hmWood( c, way.x, way.y, drawer > 0.0 ? floor( s ) : 7.3, 0.7, spRough, spLean ) * ( 1.0 - 0.93 * line ) * ( 1.0 - 0.6 * hmLine( abs( drawer ), 0.0008, ax ) );
    spRough = mix( spRough, 0.95, line );
    spLean *= 1.0 - line;
  }
`;

/** What stands under or behind something gets less of the light from all round: worked out for each piece by itself. */
const SHADE = /* glsl */ `
#include <aomap_fragment>
{
  float open = vLit.a * vLit.a;
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= mix( 0.2, 1.0, open );
}
`;

export type FineUse = 'things' | 'leaves' | 'glass';
export interface FinePart {
  use: FineUse;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}
/** The shade a piece throws on the floor round it: a rectangle there (x, z, width, depth, in metres), and the same on the picture (0 to 1). */
export interface FineShade {
  floor: [number, number, number, number];
  picture: [number, number, number, number];
}

/** Clear, tinted or amber glass by its colour: hardly there face on, more at its rim. */
function glass(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.03, metalness: 0, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.name = 'furniture glass';
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
    float rim = pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 1.6 ), body = 1.0 - max( vColor.r, max( vColor.g, vColor.b ) );
    float shown = clamp( 0.035 + 0.75 * body + 0.4 * rim + dot( totalSpecular, vec3( 0.4 ) ), 0.0, 1.0 );
    gl_FragColor = vec4( ( irradiance * RECIPROCAL_PI * vColor.rgb * ( 0.5 * body + 0.34 * rim ) + totalSpecular ) / shown, shown );`);
  };
  m.customProgramCacheKey = () => 'furniture glass';
  return m;
}

/** An empty picture where the rooms' look wants one it never reads here. */
const none = () => new THREE.DataTexture(new Uint8Array(4), 1, 1);

export class FineFurniture {
  private readonly items = new Map<string, FinePart[]>();
  private readonly shades = new Map<string, FineShade>();
  private readonly look: CafeRoomsLook;
  private readonly made: Record<FineUse, THREE.Material>;
  /** The shade on the floor, for a mesh of rectangles with their place on it as uv */
  readonly floor: THREE.MeshBasicMaterial;

  constructor({ got, shade }: FineFile, home: LookExtra) {
    const head: FineHead = got.head;
    this.look = new CafeRoomsLook({ ...head, rooms: ['all'] }, { lamps: none(), day: none(), seen: none(), way: none(), art: null }, new THREE.Vector3(), { ...home, pars: `${home.pars}${KINDS}`, things: `${home.things}${OWN}` });
    const shaded = (m: THREE.Material, name: string) => {
      const before = m.onBeforeCompile;
      m.onBeforeCompile = (shader, renderer) => {
        before.call(m, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', SHADE);
      };
      m.customProgramCacheKey = () => name;
      m.name = name;
      return m;
    };
    this.made = { things: shaded(this.look.material('outdoors'), 'furniture things'), leaves: shaded(this.look.material('leaves'), 'furniture leaves'), glass: glass() };
    const tint = new THREE.Color();
    const tints = head.palette.map(([hex]) => tint.set(hex).toArray());
    head.rooms.forEach((id, i) => {
      const parts: FinePart[] = [];
      const add = (use: FineUse, b: Bunch | null) => {
        if (!b) return;
        const geometry = bunchGeometry(b);
        if (use === 'glass') {
          const color = new Float32Array((b.more.length / 4) * 3);
          for (let k = 0; k < color.length / 3; k++) color.set(tints[b.more[k * 4 + 2]], k * 3);
          geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
        }
        parts.push({ use, geometry, material: this.made[use] });
      };
      add('things', got.rooms[i].big);
      add('leaves', got.rooms[i].cut);
      add('glass', got.rooms[i].glass);
      this.items.set(id, parts);
      const at = head.shade.at[id];
      if (!at) return;
      const [px, py, w, h, x, z, step] = at;
      const [wide, tall] = head.shade.size;
      // The pieces lie in the file as in a mirror: what is at z there is at -z here.
      this.shades.set(id, { floor: [x, -z, w * step, -h * step], picture: [px / wide, py / tall, w / wide, h / tall] });
    });
    const map = new THREE.Texture(shade);
    map.flipY = false;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    map.onUpdate = () => {
      shade.close();
      map.onUpdate = null;
    };
    this.floor = new THREE.MeshBasicMaterial({ color: '#000000', alphaMap: map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false });
    this.floor.name = 'furniture shade';
  }

  /** What an item is drawn with, or null: it has no finer shape. */
  parts(id: string): FinePart[] | null {
    return this.items.get(id) ?? null;
  }

  shade(id: string): FineShade | null {
    return this.shades.get(id) ?? null;
  }

  /** The lamps now: `night` 0 to 1. */
  light(night: number): void {
    this.look.day(night, 0, 1, LAMPS_DAY + (1 - LAMPS_DAY) * THREE.MathUtils.smoothstep(night, 0.05, 0.5));
  }

  dispose(): void {
    for (const parts of this.items.values()) for (const p of parts) p.geometry.dispose();
    this.look.dispose();
    this.made.glass.dispose();
    this.floor.alphaMap?.dispose();
    this.floor.dispose();
  }
}

/** The file unrolled in a worker, or on the page where there is none. */
async function unroll(): Promise<FineFile> {
  const url = new URL(FILE, location.href).href;
  try {
    const worker = new Worker(new URL('./fineFurnitureWorker.ts', import.meta.url), { type: 'module' });
    try {
      return await new Promise<FineFile>((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<{ out?: FineFile; failed?: string }>) => (e.data.out ? resolve(e.data.out) : reject(new Error(e.data.failed)));
        worker.onerror = () => reject(new Error('worker'));
        worker.postMessage({ url });
      });
    } finally {
      worker.terminate();
    }
  } catch {
    return openFurniture(url);
  }
}

/** All of it, ready to draw. */
export async function fineFurniture(renderer: THREE.WebGLRenderer): Promise<FineFurniture> {
  const [surfaces, file] = await Promise.all([homeSurfaces(renderer), unroll()]);
  return new FineFurniture(file, homeLook('furniture', surfaces, file.got.head.kinds, renderer));
}
