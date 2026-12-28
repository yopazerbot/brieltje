import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PADS } from './heliPads';
import type { Heli } from './heli';
import { NORTH } from '../ui/mapView';
import { DIALS, controlsFor, ease, glassRain, handAt, heading, insideSkin, panelLight, values, type Controls, type DialName, type Skin } from './heliReadings';
import { FlightScreen, MiddleScreen, paintPlate, type Atlas, type Ground } from './heliScreens';
import { spiritLamp } from './brookSpirit';
import { mood } from './mood';
import { mustReplace } from './shaderText';
import { hangSpares } from './warmShaders';

/**
 * The helicopter from its seats (V in it), on Medium and up: the model that flies past outside (world/heli.ts) has a
 * plain cabin, made to be seen through its windows. While you look from a seat this one stands in its place, a file of
 * its own (tools/heli_cabin.py, web/public/models/helicopter_cabin.glb) fetched as you first come near a machine:
 *
 * - the lining with framed windows, the padded glareshield, the console, six stitched seats with their harness, both
 *   pilots' controls. How much of the sky each corner sees through the windows is worked out in the file, and how much
 *   of the panel's light falls on it at night: so the cabin is lit by its windows by day and by its own panel at night;
 * - the sun comes in: the machine's shadow is drawn without its glass while you sit in it, so patches of light move over
 *   the seats and the panel as it turns;
 * - the panel lives (world/heliScreens.ts, world/heliReadings.ts): three screens, six dials with real hands, a compass;
 * - the stick, the lever and the pedals go with how it flies, and so do your hands (world/heliPeople.ts reads `sticks`);
 * - the panes: a faint gleam of the glareshield and at night of the screens, fine wear that lights up against the sun,
 *   and in the rain drops that lie and run down at a stand and are driven along the glass by the flight.
 *
 * Low and phones keep the plain cabin and never fetch this module. Nothing goes over the network.
 */

const URL_GLB = '/models/helicopter_cabin.glb';
/** m from a machine at which its cabin is fetched */
const NEAR = 60;
/** rad: how far the stick, the lever and a pedal go at full throw */
export const THROW = { stick: 0.09, lever: 0.3, pedal: 0.2 };
/** 1/s: how fast a hand takes them there */
const HANDS = 7;

interface Move {
  at: [number, number, number];
  axis?: [number, number, number];
  grip?: [number, number, number];
  twin?: number;
}
interface Extras {
  atlas: Atlas;
  uvPicture: number;
  glowMax: number;
  texSpan: number;
  moves: Record<string, Move>;
  skin: Skin;
}

/** One number for every material of the cabin, set each frame. */
const shared = {
  /** The panel's light on the cabin at night, a colour */
  cabNight: { value: new THREE.Color(0, 0, 0) },
  /** The light of the sky let in: what the darkest corner still gets, and the rest by how much of the sky a corner sees */
  cabSky: { value: new THREE.Vector2(0.07, 1.15) },
};

/** A small picture of a surface's grain that repeats: its slopes in red and green, how light it is in alpha (128: as painted). `height` over a unit square that wraps. */
function grain(px: number, height: (u: number, v: number) => number, depth: number, stain: number): THREE.DataTexture {
  const h = new Float32Array(px * px);
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) h[j * px + i] = height(i / px, j / px);
  const d = new Uint8Array(px * px * 4);
  const at = (i: number, j: number) => h[((j + px) % px) * px + ((i + px) % px)];
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const dx = (at(i - 1, j) - at(i + 1, j)) * depth;
      const dy = (at(i, j - 1) - at(i, j + 1)) * depth;
      const l = Math.hypot(dx, dy, 1);
      const k = (j * px + i) * 4;
      d[k] = 127.5 + (127.5 * dx) / l;
      d[k + 1] = 127.5 + (127.5 * dy) / l;
      d[k + 2] = 127.5 + 127.5 / l;
      d[k + 3] = Math.max(0, Math.min(255, 128 + stain * (at(i, j) - 0.5)));
    }
  }
  const t = new THREE.DataTexture(d, px, px);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const hash = (x: number, y: number, k: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth noise over `n` cells that wraps at 1. */
function noise(u: number, v: number, n: number, k: number, m = n): number {
  const [x, y] = [u * n, v * m];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  const c = (a: number, b: number) => hash((i + a) % n, (j + b) % m, k);
  return (c(0, 0) * (1 - fx) + c(1, 0) * fx) * (1 - fy) + (c(0, 1) * (1 - fx) + c(1, 1) * fx) * fy;
}
/** Pebbles as pressed into leather and moulded plastic: high in a cell's middle, low between two. */
function pebbles(u: number, v: number, n: number): number {
  const [x, y] = [u * n, v * n];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  let a = 9;
  let b = 9;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const [ci, cj] = [i + di, j + dj];
      const [wi, wj] = [(ci + n) % n, (cj + n) % n];
      const d = Math.hypot(ci + 0.15 + 0.7 * hash(wi, wj, 1) - x, cj + 0.15 + 0.7 * hash(wi, wj, 2) - y);
      if (d < a) [a, b] = [d, a];
      else if (d < b) b = d;
    }
  }
  return Math.min(1, (b - a) * 1.9);
}

/** What the surfaces of the cabin are: their grain (its tile in metres), roughness, metal. */
const STUFF = {
  Grain: { tile: 0.075, rough: 0.62, metal: 0, bump: 0.22, make: () => grain(256, (u, v) => 0.75 * pebbles(u, v, 44) + 0.25 * noise(u, v, 9, 5), 1.7, 46) },
  // A twill: threads up and across in turn, each a little rounded.
  Cloth: {
    tile: 0.055, rough: 0.95, metal: 0, bump: 0.35,
    make: () => grain(256, (u, v) => {
      const n = 32;
      const [x, y] = [u * n, v * n];
      const up = (((Math.floor(x) + Math.floor(y)) % 4) + 4) % 4 < 2;
      const across = up ? x - Math.floor(x) : y - Math.floor(y);
      return 0.75 * Math.sin(Math.PI * across) * (up ? 1 : 0.8) + 0.25 * noise(u, v, 64, 7);
    }, 1.5, 78),
  },
  Metal: { tile: 0.1, rough: 0.36, metal: 0.9, bump: 0.25, make: () => grain(256, (u, v) => 0.6 * noise(u, v, 128, 3, 6) + 0.4 * noise(u, v, 16, 4), 0.9, 60) },
} as const;

type CabinMaterial = THREE.MeshStandardMaterial & { userData: { glow: { value: number }; paint: { value: number } } };

/** Every surface of the cabin, in one shader: painted or with a picture (`map`), with a grain, lit through the windows and by the panel. */
function cabinMaterial(name: string, o: THREE.MeshStandardMaterialParameters, paint = 1): CabinMaterial {
  const m = new THREE.MeshStandardMaterial({ name, vertexColors: true, ...o }) as CabinMaterial;
  m.userData.glow = { value: 0 };
  m.userData.paint = { value: paint };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { cabGlow: m.userData.glow, cabPaint: m.userData.paint });
    shader.vertexShader = mustReplace(mustReplace(shader.vertexShader, '#include <common>', '#include <common>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec2 vCab;', 'heliCockpit'),
      '#include <uv_vertex>', '#include <uv_vertex>\nvCab = uv1;', 'heliCockpit');
    let f = mustReplace(shader.fragmentShader, '#include <common>', '#include <common>\nvarying vec2 vCab;\nuniform float cabGlow, cabPaint;\nuniform vec3 cabNight;\nuniform vec2 cabSky;', 'heliCockpit');
    f = mustReplace(f, '#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = max( diffuseColor.rgb, 0.0 ); // (the corners' colours too, at an edge)
      vec3 cabOwn = diffuseColor.rgb; // the picture as it shines by itself
      diffuseColor.rgb *= cabPaint * ( 0.5 + texture2D( normalMap, vNormalMapUv ).a );`, 'heliCockpit');
    f = mustReplace(f, '#include <aomap_fragment>', `#include <aomap_fragment>
      {
        vec2 cabIn = clamp( vCab, 0.0, 1.0 ); // (with several samples a pixel a value runs past its end at an edge: the power of that is no number, a star in the bloom)
        float cabOpen = cabSky.x + cabSky.y * pow( cabIn.x, 0.8 );
        reflectedLight.indirectDiffuse *= cabOpen;
        reflectedLight.indirectSpecular *= min( 1.0, cabOpen );
        totalEmissiveRadiance += cabOwn * cabGlow + diffuseColor.rgb * cabNight * ( 0.03 + cabIn.y );
      }`, 'heliCockpit');
    shader.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'heli-cabin';
  return m;
}

/** What the panes' shader reads, in the machine's own frame. */
const pane = {
  eye: { value: new THREE.Vector3() },
  sun: { value: new THREE.Vector3(0, 1, 0) },
  sunColor: { value: new THREE.Color() },
  haze: { value: new THREE.Color() },
  screens: { value: 0 },
  /** lying, running, driven; the clock */
  rain: { value: new THREE.Vector4() },
  /** m the drops have gone: down by their weight, along with the wind */
  gone: { value: new THREE.Vector2() },
};

/**
 * The panes from their inside. All of it is laid over what is behind: a faint gleam of the glareshield in the
 * windscreen and of the lit screens in the side windows, the fine wear of the glass against the sun, and the drops. A
 * drop is a lens: it shows the sky in its lower half and the ground in its upper.
 */
function paneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'HeliPane',
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: pane,
    vertexShader: /* glsl */ `
      varying vec3 vAt; varying vec3 vOut; varying vec2 vPane;
      void main() {
        vAt = position; vOut = normal; vPane = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vAt; varying vec3 vOut; varying vec2 vPane;
      uniform vec3 eye, sun, sunColor, haze;
      uniform float screens;
      uniform vec4 rain;
      uniform vec2 gone;
      vec3 hash3( vec2 p ) {
        vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
        q += dot( q, q.yxz + 33.33 );
        return fract( ( q.xxy + q.yzz ) * q.zyx );
      }
      // Drops that lie: one in a cell at most, each with a life of its own. Gives its slope (xy) and how much of it is here (z).
      vec3 lying( vec2 p, float cell, float share, float clock ) {
        vec2 c = floor( p / cell );
        vec3 h = hash3( c );
        float life = fract( clock * ( 0.04 + 0.06 * h.z ) + h.x * 7.0 );
        vec3 k = hash3( c + 17.0 * floor( clock * ( 0.04 + 0.06 * h.z ) + h.x * 7.0 ) );
        float r = cell * ( 0.13 + 0.24 * k.z * k.z );
        vec2 d = p - ( c + 0.5 + ( k.xy - 0.5 ) * 0.46 ) * cell;
        d.x += 0.25 * r * sin( d.y / r * 1.7 + k.x * 6.0 ); // never quite round
        float on = step( k.x * 0.999, share ) * smoothstep( 0.0, 0.03, life ) * ( 1.0 - smoothstep( 0.8, 1.0, life ) );
        return vec3( d / r, on * ( 1.0 - smoothstep( 0.8, 1.0, length( d ) / r ) ) );
      }
      // Drops on their way: a head with a thinning tail behind it, in lanes along y; lanes w wide, one drop every "every" m.
      vec3 going( vec2 p, float w, float every, float share, float way, float reach, float wander ) {
        float lane = floor( p.x / w );
        vec3 h = hash3( vec2( lane, 3.0 ) );
        float y = p.y - way * ( 0.55 + 0.9 * h.x ) + h.y * 9.0;
        float n = floor( y / every );
        vec3 k = hash3( vec2( lane, n ) );
        float at = ( fract( y / every ) - 0.94 ) * every; // over 0 its head, under 0 the tail it leaves
        float r = w * ( 0.09 + 0.15 * k.z );
        float x = p.x - ( lane + 0.5 + ( k.x - 0.5 ) * 0.5 ) * w - wander * w * sin( p.y * 34.0 + k.y * 6.3 ) * 0.22;
        float tail = every * ( 0.25 + 0.6 * k.y ) * reach;
        float back = clamp( - at / max( tail, 1e-3 ), 0.0, 1.0 );
        float wide = at > 0.0 ? sqrt( max( 0.0, 1.0 - at * at / ( r * r ) ) ) : mix( 1.0, 0.28, smoothstep( 0.0, 0.25, back ) ) * ( 1.0 - 0.5 * back );
        float here = ( 1.0 - smoothstep( 0.65, 1.0, abs( x ) / max( r * wide, 1e-4 ) ) ) * step( at, r ) * ( 1.0 - smoothstep( 0.55, 1.0, back ) ) * step( k.x, share );
        return vec3( x / ( r * max( wide, 0.2 ) ), at > 0.0 ? at / r : - 0.25 * back, here * mix( 1.0, 0.6, back ) );
      }
      void main() {
        vec3 look = normalize( vAt - eye );
        vec3 n = normalize( vOut ); // into the cabin
        float facing = clamp( - dot( look, n ), 0.0, 1.0 );
        float mirror = 0.05 + 0.95 * pow( 1.0 - facing, 5.0 );
        bool front = vPane.y > 5.0;
        vec3 light = vec3( 0.0 );
        float cover = 0.0;
        // What the pane gives back of the inside.
        vec3 r = reflect( look, n );
        if ( front ) {
          // The glareshield under the windscreen: a pale veil that lies on the glass low down, with the sky's light on it.
          float t = ( 1.46 - vAt.y ) / min( r.y, - 1e-3 );
          vec3 q = vAt + r * t;
          float on = step( r.y, - 1e-3 ) * smoothstep( 0.62, 0.5, abs( q.x ) ) * smoothstep( - 2.0, - 2.12, q.z );
          light += mirror * on * haze * 0.09;
          light += mirror * on * haze * 0.5 * smoothstep( 0.006, 0.002, abs( q.z + 2.085 + 0.075 * pow( abs( q.x ) / 0.58, 2.6 ) ) ); // its stitched seam
        }
        if ( screens > 0.0 && r.z < - 0.02 ) {
          // The screens, soft, in the side windows.
          float t = ( - 2.09 - vAt.z ) / r.z;
          vec3 q = vAt + r * t;
          vec2 a = vec2( abs( abs( q.x ) - 0.362 ) - 0.093, abs( q.y - 1.256 ) - 0.115 );
          vec2 b = vec2( abs( q.x ) - 0.131, a.y );
          float soft = 1.0 - smoothstep( - 0.07, 0.06, min( max( a.x, a.y ), max( b.x, b.y ) ) );
          light += mirror * soft * screens * vec3( 0.32, 0.5, 0.62 ) * step( 0.0, t );
        }
        // Dust and the finest scratches: seen where the sun stands behind the glass.
        float toSun = max( dot( look, sun ), 0.0 );
        vec3 g = hash3( floor( vPane * 900.0 ) );
        float wear = 0.6 + 0.8 * g.x * g.y;
        light += sunColor * wear * ( 0.004 * pow( toSun, 6.0 ) + 0.02 * pow( toSun, 60.0 ) );

        if ( rain.x + rain.y + rain.z > 0.001 ) {
          // The wind goes up the windscreen and out to its sides, and back along the side windows.
          vec2 fall = front ? vec2( vPane.x, - vPane.y ) : vec2( vPane.x, - vPane.y );
          float s = vPane.y - 8.0;
          vec2 blown = front ? vec2( vPane.x / ( 0.45 + 0.5 * s ), s ) : vec2( vPane.y * 1.4 + vPane.x * 0.14, vPane.x );
          vec3 d = lying( vPane, 0.0085, rain.x * 0.75, rain.w );
          vec3 e = lying( vPane + 3.7, 0.0165, rain.x * 0.5, rain.w * 0.8 + 5.0 );
          if ( e.z > d.z ) d = e;
          e = going( fall, 0.026, 0.42, rain.y * 0.62, gone.x, 0.9, 1.0 );
          if ( e.z > 0.03 ) d = vec3( e.x, - e.y, max( e.z, d.z ) );
          e = going( blown, 0.019, 0.26, rain.z * 0.8, gone.y, 1.0, 0.15 );
          vec3 f = going( blown + 0.37, 0.0105, 0.15, rain.z * 0.75, gone.y * 1.35, 0.8, 0.1 );
          if ( f.z > e.z ) e = f;
          if ( e.z > d.z ) d = front ? e : vec3( e.y, e.x, e.z );
          float rim = clamp( length( d.xy ), 0.0, 1.0 );
          float up = clamp( d.y * 0.7 + 0.5, 0.0, 1.0 ); // the upper half shows the ground
          vec3 water = mix( haze * 1.35, haze * 0.32, smoothstep( 0.2, 0.85, up ) );
          vec3 bulge = normalize( - n + 0.9 * ( vec3( 0.0, 1.0, 0.0 ) * d.y + vec3( front ? d.x : 0.0, 0.0, front ? 0.0 : d.x ) ) );
          water += sunColor * 0.5 * pow( max( dot( bulge, sun ), 0.0 ), 40.0 );
          water *= 1.0 - 0.35 * smoothstep( 0.6, 1.0, rim );
          float a = d.z * ( 0.34 + 0.42 * smoothstep( 0.2, 0.95, rim ) );
          light = mix( light, water, a );
          cover = a;
          // A film of water over it all in a downpour.
          float film = 0.06 * ( rain.y + rain.z );
          light += haze * film * ( 1.0 - cover );
          cover += film * ( 1.0 - cover );
        }
        gl_FragColor = vec4( light * 1.0, cover );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** `g` with only the triangles for which `keep` says so of their three corners' places in the machine's frame, sharing its points. */
function keeping(g: THREE.BufferGeometry, m: THREE.Matrix4, inner: (p: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  const flags = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) flags[i] = inner(v.fromBufferAttribute(pos, i).applyMatrix4(m)) ? 1 : 0;
  const n = g.index ? g.index.count : pos.count;
  const keep: number[] = [];
  for (let i = 0; i < n; i += 3) {
    const t = g.index ? [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)] : [i, i + 1, i + 2];
    if (!(flags[t[0]] && flags[t[1]] && flags[t[2]])) keep.push(...t);
  }
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) out.setAttribute(name, g.attributes[name]);
  out.setIndex(keep);
  out.boundingSphere = g.boundingSphere;
  out.boundingBox = g.boundingBox;
  return out;
}

interface Fitted {
  heli: Heli;
  hidden: THREE.Object3D[];
  swapped: { mesh: THREE.Mesh; own: THREE.BufferGeometry }[];
  casting: THREE.Mesh[];
}

export class HeliCockpit {
  private readonly cabin = new THREE.Group();
  private readonly materials: Record<string, THREE.Material> = {};
  private readonly flight = new FlightScreen();
  private middle: MiddleScreen;
  private readonly flightMap: THREE.CanvasTexture;
  private readonly middleMap: THREE.CanvasTexture;
  private plate = new THREE.CanvasTexture(document.createElement('canvas'));
  private extras: Extras | null = null;
  private loading: Promise<void> | null = null;
  private fit: Fitted | null = null;
  private readonly hands: { node: THREE.Object3D; dial: DialName }[] = [];
  private readonly parts: Record<string, THREE.Object3D[]> = {};
  private readonly thinned = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  private controls: Controls = { fwd: 0, side: 0, lift: 0, pedal: 0 };
  private power = 0;
  private frame = 0;
  private clock = 0;
  private lent: { color: THREE.Color; distance: number } | null = null;
  /** The file is in, its shaders are built and its pictures are on the chip */
  ready = false;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private sun: THREE.DirectionalLight,
    ground: Ground | null,
    private enabled: () => boolean,
  ) {
    this.cabin.name = 'HeliCabin';
    this.middle = new MiddleScreen(ground, PADS);
    const screen = (c: HTMLCanvasElement) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    };
    this.flightMap = screen(this.flight.canvas);
    this.middleMap = screen(this.middle.canvas);
    this.plate.colorSpace = THREE.SRGBColorSpace;
    this.plate.anisotropy = 8;
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.colorSpace = THREE.SRGBColorSpace;
    white.needsUpdate = true;
    const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 128]), 1, 1);
    flat.needsUpdate = true;
    for (const [name, s] of Object.entries(STUFF)) {
      this.materials[name] = cabinMaterial(`Heli${name}`, { map: white, normalMap: s.make(), normalScale: new THREE.Vector2(s.bump, s.bump), roughness: s.rough, metalness: s.metal });
    }
    this.materials.Keys = cabinMaterial('HeliKeys', { map: this.plate, normalMap: flat, roughness: 0.5 });
    // A screen: dark glass, its picture is its own light.
    this.materials.ScreenP = cabinMaterial('HeliScreenP', { map: this.flightMap, normalMap: flat, roughness: 0.16 }, 0.03);
    this.materials.ScreenC = cabinMaterial('HeliScreenC', { map: this.middleMap, normalMap: flat, roughness: 0.16 }, 0.03);
    this.materials.Glass = paneMaterial();
    // Their two shaders are built with the world's (world/warmShaders.ts): never as you first look from the seat.
    const tri = new THREE.BufferGeometry();
    const nine = [0, 0, 0, 1, 0, 0, 0, 1, 0];
    tri.setAttribute('position', new THREE.Float32BufferAttribute(nine, 3));
    tri.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    tri.setAttribute('color', new THREE.Float32BufferAttribute(nine, 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
    tri.setAttribute('uv1', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
    const spare = new THREE.Mesh(tri, this.materials.Grain);
    spare.receiveShadow = true;
    hangSpares(scene, spare, new THREE.Mesh(tri, this.materials.Glass));
  }

  /** The file, its parts on their pivots, its pictures drawn: once. */
  private load(): Promise<void> {
    return (this.loading ??= (async () => {
      const { scene: file } = await new GLTFLoader().loadAsync(URL_GLB);
      const root = file.children.find((o) => (o.userData as Partial<Extras>).moves) ?? file.children[0] ?? file;
      const x = root.userData as Extras;
      this.extras = x;
      this.plate.image = paintPlate(x.atlas);
      this.plate.needsUpdate = true;
      for (const [name, s] of Object.entries(STUFF)) (this.materials[name] as CabinMaterial).normalMap!.repeat.setScalar(x.texSpan / s.tile);
      for (const t of [this.plate, this.flightMap, this.middleMap]) t.repeat.setScalar(x.texSpan / x.uvPicture);
      const groups = new Map<string, THREE.Group>();
      for (const m of [...root.children] as THREE.Mesh[]) {
        const cut = m.name.lastIndexOf('_');
        const [part, stuff] = [m.name.slice(0, cut), m.name.slice(cut + 1)];
        m.material = this.materials[stuff] ?? this.materials.Grain;
        m.userData.ignoreRay = true;
        m.raycast = () => {};
        m.receiveShadow = stuff !== 'Glass';
        // The lining and the seats keep the sun out where there is no window.
        m.castShadow = (part === 'Body' || part === 'Seats') && (stuff === 'Grain' || stuff === 'Cloth');
        if (stuff === 'Glass') {
          m.renderOrder = 5;
          m.geometry = plain(m, x.texSpan);
          m.position.set(0, 0, 0);
          m.scale.setScalar(1);
        }
        const move = x.moves[part];
        if (!move) {
          this.cabin.add(m);
          continue;
        }
        let group = groups.get(part);
        if (!group) {
          groups.set(part, (group = new THREE.Group()));
          group.position.fromArray(move.at);
          this.cabin.add(group);
        }
        m.position.sub(group.position);
        group.add(m);
      }
      for (const [part, group] of groups) {
        const move = x.moves[part];
        this.parts[part] = [group];
        if (part.startsWith('Needle_')) this.hands.push({ node: group, dial: part.slice(7) as DialName });
        if (move.twin) {
          const twin = group.clone();
          twin.position.x += move.twin;
          this.cabin.add(twin);
          this.parts[part].push(twin);
        }
      }
      this.cabin.visible = false;
      this.scene.add(this.cabin);
      await this.renderer.compileAsync(this.cabin, this.camera, this.scene).catch(() => undefined);
      for (const m of Object.values(this.materials)) {
        const { map, normalMap } = m as THREE.MeshStandardMaterial;
        for (const t of [map, normalMap]) if (t) this.renderer.initTexture(t);
        await new Promise((r) => setTimeout(r, 30)); // a few pictures at a time: no frame waits for all of them
      }
      this.cabin.removeFromParent();
      this.ready = true;
    })().catch((e: unknown) => {
      console.warn('the helicopter cabin', e); // the plain one stays
    }));
  }

  /** Where the pilot's stick is held in this cabin (the machine's frame). */
  get grip(): readonly [number, number, number] | null {
    return this.extras?.moves.Cyclic.grip ?? null;
  }

  /** You look from a seat of the machine now, in this cabin. */
  get on(): boolean {
    return !!this.fit;
  }

  /**
   * Every frame, after the machines are placed: `mine` the one you are in, or null; `machines` all of them (the file is
   * fetched as you come near one). `dt` s.
   */
  update(dt: number, machines: readonly Heli[], mine: Heli | null, eye: THREE.Vector3): void {
    if (!this.loading && this.enabled() && machines.some((m) => m.group.visible && Math.hypot(m.s.x - eye.x, m.s.z - eye.z, m.s.y - eye.y) < NEAR)) void this.load();
    const heli = mine && mine.view === 'cockpit' && this.ready && this.enabled() && mine.model && !mine.model.userData.standIn ? mine : null;
    if (this.fit && this.fit.heli !== heli) this.takeOut();
    if (!heli) return;
    if (!this.fit) this.putIn(heli);
    this.step(Math.min(Math.max(dt, 0), 0.1), heli);
  }

  private putIn(heli: Heli): void {
    const model = heli.model!;
    const fit: Fitted = { heli, hidden: [], swapped: [], casting: [] };
    heli.frame.updateMatrixWorld(true);
    const inv = heli.frame.matrixWorld.clone().invert();
    const m = new THREE.Matrix4();
    for (const o of model.children) {
      if (!(o instanceof THREE.Mesh)) continue;
      const part = o.userData.part as string | undefined;
      if (o.name === 'ShadowProxy' || part === 'Interior' || part === 'Screen') {
        if (o.visible) fit.hidden.push(o);
        o.visible = false;
        continue;
      }
      if (!part || !o.geometry.getAttribute('position')) continue; // (a node emptied as its parts were merged)
      if (part === 'Trim' || part === 'Metal') {
        // What of it is in the cabin goes (a door's inside, the old handles): this one has its own.
        const own = o.geometry;
        let thin = this.thinned.get(own);
        if (!thin) this.thinned.set(own, (thin = keeping(own, m.multiplyMatrices(inv, o.matrixWorld), (p) => insideSkin(this.extras!.skin, p))));
        o.geometry = thin;
        fit.swapped.push({ mesh: o, own });
      }
      if (part.startsWith('Paint') || part === 'Trim') {
        o.castShadow = true; // the machine's shadow without its glass: the sun comes in
        fit.casting.push(o);
      }
    }
    heli.frame.add(this.cabin);
    this.cabin.visible = true;
    this.controls = controlsFor(heli.s);
    this.power = heli.s.rotor > 0.05 ? 1 : 0;
    this.frame = 0;
    this.fit = fit;
  }

  private takeOut(): void {
    const { heli, hidden, swapped, casting } = this.fit!;
    for (const o of hidden) o.visible = true;
    for (const { mesh, own } of swapped) mesh.geometry = own;
    for (const o of casting) o.castShadow = false;
    heli.sticks = null;
    this.lamp(0, null);
    this.cabin.removeFromParent();
    this.fit = null;
  }

  private step(d: number, heli: Heli): void {
    const s = heli.s;
    this.clock += d;
    this.frame++;
    // The controls, as the hands take them.
    const to = controlsFor(s);
    const c = this.controls;
    for (const k of Object.keys(c) as (keyof Controls)[]) c[k] = ease(c[k], to[k], d, HANDS);
    for (const g of this.parts.Cyclic ?? []) g.rotation.set(-THROW.stick * c.fwd, 0, -THROW.stick * c.side, 'ZYX');
    for (const g of this.parts.Collective ?? []) g.rotation.x = THROW.lever * c.lift;
    for (const g of this.parts.PedalL ?? []) g.rotation.x = THROW.pedal * c.pedal;
    for (const g of this.parts.PedalR ?? []) g.rotation.x = -THROW.pedal * c.pedal;
    heli.sticks = { fwd: c.fwd, side: c.side, lift: c.lift, cyclic: this.grip!, throw: THROW.stick, pedal: c.pedal };
    // The hands on the dials, the compass's card.
    const v = values(s);
    for (const { node, dial } of this.hands) {
      const [x, y, z] = this.extras!.moves[node.name || `Needle_${dial}`]?.axis ?? this.extras!.moves[`Needle_${dial}`].axis!;
      node.quaternion.setFromAxisAngle(_axis.set(x, y, z), -handAt(DIALS[dial], v[dial]));
    }
    const head = heading(s.yaw, NORTH);
    for (const g of this.parts.Card ?? []) g.rotation.y = THREE.MathUtils.degToRad(head);
    // The screens come on with the engine, and go out some time after it.
    this.power = ease(this.power, s.engine || s.rotor > 0.05 ? 1 : 0, d, 1.6);
    const on = this.power < 0.02 ? 0 : this.power > 0.98 ? 1 : this.power;
    if (this.frame % 2 === 1 && this.flight.draw(s, head, on)) this.flightMap.needsUpdate = true;
    if (this.frame % 6 === 2 && this.middle.draw(s, on)) this.middleMap.needsUpdate = true;
    // The light: the panel's own by how dark it is outside.
    const lit = panelLight(mood.night);
    const glow = (name: string, value: number) => ((this.materials[name] as CabinMaterial).userData.glow.value = value);
    glow('ScreenP', lit.screens);
    glow('ScreenC', lit.screens);
    glow('Keys', lit.marks);
    shared.cabNight.value.setRGB(0.8, 0.92, 1).multiplyScalar(lit.cabin * (0.6 + 0.4 * on) * 3);
    this.lamp(mood.night * (0.6 + 0.4 * on), heli);
    // The panes.
    const frame = heli.frame;
    frame.updateMatrixWorld();
    _inv.copy(frame.matrixWorld).invert();
    pane.eye.value.copy(this.camera.position).applyMatrix4(_inv);
    pane.sun.value.copy(this.sun.position).sub(this.sun.target.position).normalize().transformDirection(_inv);
    pane.sunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    const fog = this.scene.fog;
    if (fog) pane.haze.value.copy(fog.color);
    pane.screens.value = lit.screens * on * mood.night;
    const air = Math.hypot(s.vx, s.vy, s.vz);
    const g = glassRain(mood.rain, mood.wet, air);
    pane.rain.value.set(g.lying, g.running, g.driven, this.clock);
    pane.gone.value.x = (pane.gone.value.x + g.down * d) % 1000;
    pane.gone.value.y = (pane.gone.value.y + g.along * d) % 1000;
  }

  /**
   * The panel's light on you and who sits beside you, at night: the one lamp a graphics card has in the scene anyway
   * (world/brookSpirit.ts prepareSpiritLight), while nobody else has it lit. 0: given back.
   */
  private lamp(k: number, heli: Heli | null): void {
    const lamp = spiritLamp();
    if (!lamp || (!this.lent && (k < 0.02 || lamp.intensity > 0))) return;
    this.lent ??= { color: lamp.color.clone(), distance: lamp.distance };
    if (k < 0.02 || !heli) {
      lamp.color.copy(this.lent.color);
      lamp.distance = this.lent.distance;
      lamp.intensity = 0;
      this.lent = null;
      return;
    }
    lamp.color.setRGB(0.75, 0.9, 1);
    lamp.distance = 2.4;
    lamp.position.set(0.12, 1.42, -1.86).applyMatrix4(heli.frame.matrixWorld);
    lamp.intensity = 0.05 * k;
  }

  /** Dev: how its controls and its light stand (for the checks). */
  get state(): Record<string, unknown> {
    return { ready: this.ready, on: this.on, controls: { ...this.controls }, power: this.power, rain: pane.rain.value.toArray(), haze: pane.haze.value.toArray() };
  }
}

const _axis = new THREE.Vector3();
const _inv = new THREE.Matrix4();

/** A pane's points as plain numbers in the machine's frame (the file has them as small whole numbers in the mesh's own), its places on the glass in metres. */
function plain(m: THREE.Mesh, span: number): THREE.BufferGeometry {
  m.updateMatrix();
  const g = new THREE.BufferGeometry();
  const v = new THREE.Vector3();
  const { position, normal, uv } = m.geometry.attributes;
  const [p, n, t] = [new Float32Array(position.count * 3), new Float32Array(position.count * 3), new Float32Array(position.count * 2)];
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(m.matrix).toArray(p, i * 3);
    v.fromBufferAttribute(normal, i).normalize().toArray(n, i * 3);
    t[i * 2] = uv.getX(i) * span;
    t[i * 2 + 1] = uv.getY(i) * span;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(t, 2));
  g.setIndex(m.geometry.index);
  return g;
}
