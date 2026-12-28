import * as THREE from 'three';
import { mood } from './mood';
import { terrain } from './terrain';
import { wind } from './wind';
import { reflectionSkips } from './reflections';
import { WASH_GLSL, washUniforms } from './washShader';
import { TREAD_GLSL, treadUniforms } from './tread';
import type { GroundShadeUniforms } from './undergrowth';
import { spruceShareGlsl } from './cardTrees';
import { grassWinter } from './groundShade';
import { bladeReach, GRASS_LOOK_GLSL, LAWN_AT_VERTEX, plotTone, slowTone } from './grassLook';
import { lawnClumps } from './lawnClumps';
import { mownHere, mownStripes } from './mownLawn';
import { wet } from './wetGround';
import { groundNoise } from './groundNoise';
import { TORN_GLSL } from './edgeTear';
import { ScatterCells, type ScatterView } from './scatterCells';
import { behind, type Horizon } from './behindWalls';
import { planesOf } from './viewCells';
import { compileKinds } from './warmShaders';

/** How much the low sun shines through the blades from behind (the material's backlight); 0 for none. */
export const grassBacklight = { value: 0.8 };
import FC from '../../shared/football.json';

/**
 * Blades of grass round where you are (Yoshi, 11 Nov 2026: "do it all", the grass first on the list): the lawns,
 * verges and meadows were a flat green carpet. Now thin single blades stand on the grass round the eye, as tall as
 * the place they grow in (Yoshi, 14 Nov 2026: "take into account the actual context in which the grass surface
 * exists"; the ground shading's fourth channel says which kind, world/groundShade.ts): a garden mown in stripes 4 cm,
 * other gardens and verges 5.5, a little longer along paving, pasture short with taller clumps, rough grass along
 * fields, ditches and tracks to the shin; shorter and sparser under trees. None on the football pitch: its turf is
 * 3 cm and lies in the ground's own paint and stripes. They sway a little in the wind, are lit and coloured as the
 * ground at their foot (darker at the foot, so they grow out of it), and sink away as snow comes to lie.
 *
 * Only on Medium and up, never on phones. Two draw calls of real geometry: nothing cut out, nothing blended, so no
 * pixel is shaded twice for nothing. A dense near layer of small patches (48 blades) within about ten metres, a
 * sparser far one (36 blades) out to 20 to 32 metres that thins and widens with distance and fades out softly. The
 * patches are the same few thousand copies everywhere: each has a place in a square of tile metres and is drawn at
 * the copy of that square nearest the eye (worked out in the vertex shader), so the grass stands still as you walk.
 * Only the patches in view that have something to grow on go to the graphics chip (world/scatterCells.ts, look). In the
 * dev build `?oldgrass` shows the tufts as they were before.
 *
 * Where grass is: nothing in the data says it in one place (the lawn is the whole relief, with the roads, yards,
 * floors, fields and models laid over it). So the ground round the eye is drawn from above into two small images,
 * again after every few metres walked: the relief's height, and whether anything of the fixed world (not the
 * grass) lies within half a metre over it: a road, paving, a floor, a field, a hedge's foot, water. A tuft reads
 * both at its foot: it stands on the relief and shrinks to nothing where the ground is covered.
 *
 * Fallen leaves lie the same way (it is November): yellow, orange and brown, flat on whatever is there (the grass,
 * a road, a pavement: the second image also keeps how high the cover lies), where the sky is half hidden in the
 * ground's baked shade: under the crowns and along walls and hedges, where leaves gather. Not where it is fully
 * hidden (under a roof), and never indoors: by a big window the sky is half hidden too, and leaves lay about the rooms.
 * The floors of the houses with an inside (setIndoors) are drawn over the first image as no ground at all. On the
 * woods' floor, which has a litter of its own (world/forestFloor.ts), fewer of them and in its colours (beech, oak,
 * ochre), and few under the spruces: the cover image also says which cover is the woods' floor. No blade grows there:
 * the floor covers the grass.
 *
 * As many as the date has (world/season.ts leafYear): the first in October, all of them by December, few left in May and
 * the odd dry one all summer. In the streets they lie where the wind and the rain leave them, against the kerb, in drifts.
 */

/** In the dev build, `?oldgrass` shows the grass as it was before 14 Nov 2026, to compare (one star-shaped tuft mesh). */
const OLD = import.meta.env.DEV && new URLSearchParams(location.search).has('oldgrass');
/** Patches in their square at most (Ultra): the far ones, then the near ones; thinned with distance. */
const FAR_COUNT = 20000;
const NEAR_COUNT = 11000;
/** Blades in a far patch and in a near one. */
const FAR_BLADES = 48;
const NEAR_BLADES = 48;
/**
 * Ultra only: a ring of patches beyond the far ones, from where they fade out to RING_REACH metres, over a square of
 * its own (SQUARE), RING_COUNT patches in it at most. Big games draw grass far further on their top setting (sparser and
 * wider with distance); from 30 m on, the meadows were a flat carpet.
 */
const RING_COUNT = 60000;
const RING_REACH = 60;
/**
 * The square the patches stand in, its side in reaches, and how far ahead of the eye its middle lies (in reaches too): just
 * enough to hold what a wide screen shows, whichever way it looks. Round the eye it was over two reaches wide, and three
 * quarters of the blades stood behind the player or beyond their reach.
 */
const SQUARE = 1.76;
const AHEAD = 0.45;
/** The old grass (?oldgrass): tufts in the square at most, and the blades of one tuft. */
const COUNT = 62000;
const BLADES = 7;
/** Fallen leaves in the far patches' square at most (shown only where leaves gather). */
const LEAVES = 24000;
/** Metres the eye may move before the images are drawn again; they reach this much further than the tufts. */
const STEP = 7;
/** The images' side in pixels; Ultra twice that (its ring makes the area wider: about the same metres a pixel). */
const SIZE = 512;
/** Metres a leaf in the street looks to either side of it for a kerb to lie against. */
const DRIFT = 1.5;
/** Squares along the side of the small image that says where a blade or a leaf can be at all (about a metre each). */
const GRID = 64;
/** Metres over the ground up to which the eye's height doesn't count: on foot and in a car nothing changes. */
const LOW_EYE = 2.5;
const LAYER_EDGE = 28;
const LAYER_GRASS = 29;
const LAYER_COVER = 30;
const LAYER_WATER = 31;

/**
 * A patch of grass: `blades` single blades, their feet on a jittered grid over a square of `side` metres round 0.
 * Each is a thin tapered blade of one triangle (`fine`: three, bent; with one it stands straight, or its bend would be
 * filled in and it would look a spear), 4 to 6 mm wide at the foot, facing its own way and leaning a little its own way,
 * curved: the lean grows with the square of the height. Its height and lean are a unit blade's, scaled in the vertex
 * shader. gtBlade: the blade's foot in the patch (each reads the ground at its own foot), the way it faces, and how far
 * this corner lies across it in metres (widened there with distance).
 */
function patch(blades: number, side: number, seed: number, fine = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const own: number[] = [];
  const idx: number[] = [];
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cols = Math.round(Math.sqrt(blades));
  const rows = Math.ceil(blades / cols);
  const cells = Array.from({ length: cols * rows }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  for (let b = 0; b < blades; b++) {
    const cell = cells[b];
    const fx = (((cell % cols) + rnd()) / cols - 0.5) * side;
    const fz = ((Math.floor(cell / cols) + rnd()) / rows - 0.5) * side;
    const face = rnd() * Math.PI * 2;
    const tilt = rnd() * Math.PI * 2;
    const [dx, dz] = [Math.cos(tilt), Math.sin(tilt)];
    const lean = 0.1 + 0.35 * rnd();
    const h = 0.6 + 0.4 * rnd();
    const w = 0.0019 + 0.0013 * rnd();
    const base = pos.length / 3;
    const verts: [number, number, number][] = fine ? [[0, 0, -w], [0, 0, w], [0.36, 0.6, -0.8 * w], [0.36, 0.6, 0.8 * w], [1, 1, 0]] : [[0, 0, -1.3 * w], [0, 0, 1.3 * w], [1, 1, 0]];
    for (const [out, up, wide] of verts) {
      pos.push(dx * lean * h * out, h * up, dz * lean * h * out);
      own.push(fx, fz, face, wide);
    }
    if (fine) idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
    else idx.push(base, base + 1, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('gtBlade', new THREE.Float32BufferAttribute(own, 4));
  g.setIndex(idx);
  return g;
}

/** The old grass (?oldgrass) — a tuft: blades leaning out from one foot, each a tapered strip of three triangles. */
function oldTuft(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + rnd() * 0.7;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const [sx, sz] = [-dz, dx]; // across the blade
    const off = 0.012 + 0.035 * rnd();
    const lean = 0.25 + 0.5 * rnd();
    const h = 0.7 + 0.3 * rnd();
    const w = 0.011 + 0.006 * rnd();
    const at = (t: number, side: number, wide: number): [number, number, number] => {
      const out = off + lean * h * t * t * 0.55;
      return [dx * out + sx * side * wide, h * t, dz * out + sz * side * wide];
    };
    const base = pos.length / 3;
    const rows: [number, number, number][] = [[0, -1, w], [0, 1, w], [0.55, -1, w * 0.7], [0.55, 1, w * 0.7], [1, 0, 0]];
    for (const [t, side, wide] of rows) {
      pos.push(...at(t, side, wide));
      const c = 0.8 + 0.75 * t;
      col.push(c, c, c);
    }
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** A fallen leaf: an oval with a point and a short stalk end, its sides lifted and its tip curled as it dries, paler along its midrib. */
function leaf(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const rows: [number, number, number][] = [[-0.5, 0, 0.02], [-0.28, 0.2, 0], [0.02, 0.27, 0.02], [0.3, 0.15, 0.07], [0.52, 0, 0.16]]; // along, half its width, up
  for (const [x, w, y] of rows) {
    for (const s of [-1, 0, 1]) {
      pos.push(x, y + Math.abs(s) * w * 0.35, s * w);
      const c = s ? 0.82 : 1.12;
      col.push(c, c, c);
    }
  }
  for (let r = 0; r < rows.length - 1; r++) {
    for (const s of [0, 1]) {
      const k = r * 3 + s;
      if (rows[r][1]) idx.push(k, k + 1, k + 4);
      if (rows[r + 1][1]) idx.push(k, k + 4, k + 3);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/**
 * The sun's real shadow at one place, read once a corner of a blade from the maps every lit surface reads (world/sunShadow.ts):
 * the sharp one, beyond it the far one. y: how much the maps count here (0 beyond them, where the ground's bake has it).
 * The blades had the bake's soft shadow alone, and stood lit in the sharp shadow of a wall or a car.
 */
const BLADE_SHADOW = /* glsl */ `
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 1
#define GT_LIVE
uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
uniform float gtLiveOn;
vec2 gtLive(vec3 at) {
  vec3 a = (directionalShadowMatrix[ 0 ] * vec4(at, 1.0)).xyz;
  vec3 ea = abs(a - 0.5) * 2.0;
  if (max(max(ea.x, ea.y), ea.z) < 0.9)
    return vec2(mix(1.0, texture(directionalShadowMap[ 0 ], vec3(a.xy, a.z + directionalLightShadows[ 0 ].shadowBias)), directionalLightShadows[ 0 ].shadowIntensity), 1.0);
  if (directionalLightShadows[ 1 ].shadowIntensity <= 0.0) return vec2(1.0, 0.0);
  vec3 b = (directionalShadowMatrix[ 1 ] * vec4(at, 1.0)).xyz;
  vec3 eb = abs(b - 0.5) * 2.0;
  float inside = 1.0 - smoothstep(0.82, 0.96, max(max(eb.x, eb.y), eb.z));
  if (inside <= 0.0) return vec2(1.0, 0.0);
  return vec2(mix(1.0, texture(directionalShadowMap[ 1 ], vec3(b.xy, b.z + directionalLightShadows[ 1 ].shadowBias)), directionalLightShadows[ 1 ].shadowIntensity), inside);
}
#endif
`;

/** What the sun gives the place `transformed` stands on (its foot, `gtRoot`): its own shadow, sharp, where its maps reach, as the ground under it has (world/groundShade.ts); beyond them the bake's. */
const LIVE_SUN = /* glsl */ `#ifdef GT_LIVE
          if (gtLiveOn > 0.5) {
            vec2 gtSun = gtLive(vec3(gtRoot.x, transformed.y + 0.03, gtRoot.y));
            if (gtSun.y > 0.0) {
              float gtBand = mix(textureLod(ugDuskAll, uvAll, 0.0).r, textureLod(ugDusk, uvFine, 0.0).r, fine);
              vGtLight.x = mix(gs.r, gtBand * smoothstep(0.0, 0.4, clamp(gs.r / max(gtBand, 0.5), 0.0, 1.0)) * gtSun.x, gtSun.y);
            }
          }
          #endif`;

/** A layer of patches or leaves: all of them by cell, and what sends those in view to the chip. */
interface Layer {
  mesh: THREE.Mesh;
  cells: ScatterCells;
  tile: { value: number };
  reach: { value: number };
  inner: { value: number };
  leaf: boolean;
  room: number;
}

const clip = new THREE.Matrix4();

export class GrassTufts {
  readonly group = new THREE.Group();
  private layers: Layer[] = [];
  /** How high the eye is over the ground beyond LOW_EYE: that counts as distance, so from the air there is no blade below you. */
  private up = { value: 0 };
  /** The images in squares: whether a blade (first of four bytes) or a leaf (second) can be there. None yet: anywhere. */
  private grid: { x0: number; z0: number; side: number; px: Uint8Array } | null = null;
  private gridTurn = 0;
  private squares = new THREE.WebGLRenderTarget(GRID, GRID, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false });
  private squareScene = new THREE.Scene();
  /** The view the blades were picked for last (its matrix), and whether what grows where has changed since. */
  private pickedFor = new Float32Array(16);
  /** What the walls round the eye were then: a door that opens shows more, also to an eye that stands still. */
  private walls: { of: Horizon | null; made: number } = { of: null, made: 0 };
  private pickAgain = true;
  private view: ScatterView = {
    x: 0, y: 0, z: 0, midX: 0, midZ: 0, tile: 1, reach: 0, inner: 0, room: 0, up: 0, planes: new Float64Array(24),
    height: (x, z) => terrain.height(x, z), stands: () => true,
  };
  /** The far patches (or the old tufts under ?oldgrass), and the near patches (none under ?oldgrass). */
  private mesh: THREE.Mesh | null = null;
  private near: THREE.Mesh | null = null;
  /** Ultra's ring of patches beyond the far ones (none under ?oldgrass). */
  private ring: THREE.Mesh | null = null;
  private makeRing: (() => THREE.Mesh) | null = null;
  private leaves: THREE.Mesh | null = null;
  /** Makes the patches and the leaves (the constructor's), once. */
  private build: (() => void) | null = null;
  private heights = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true });
  private cover = new THREE.WebGLRenderTarget(SIZE, SIZE, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true });
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
  /** The images' centre x, z and half size; the height their heights are counted from. */
  private area = { value: new THREE.Vector3(0, 0, 1) };
  private base = { value: 0 };
  private size = { value: SIZE };
  private reach = { value: 0 };
  private nearReach = { value: 0 };
  /** The sides of the squares the patches' places repeat over (SQUARE times their reach). */
  private tile = { value: 1 };
  private nearTile = { value: 1 };
  private ringTile = { value: SQUARE * RING_REACH };
  private ringReach = { value: 0 };
  /** Where the ring's patches start: they grow in as the far ones fade out (their reach). */
  private ringInner = { value: 0 };
  private snow = { value: 0 };
  private drawnAt = new THREE.Vector3(Infinity, 0, 0);
  private drawnWhen = 0;
  /** The eye jumped (or nothing is drawn yet): the images wait a frame for the ground round it (main.ts groundDetail). */
  private waited = false;
  private heightPass: THREE.ShaderMaterial;
  /** The floors indoors as flat shapes, one mesh a house (setIndoors), and what draws them as no ground. */
  private indoors = new THREE.Scene();
  private indoorPass: THREE.ShaderMaterial;
  private coverPass: THREE.ShaderMaterial;
  private waterPass: THREE.ShaderMaterial;
  private edgePass: THREE.ShaderMaterial;

  /**
   * `shade`: the ground's baked light (world/groundShade.ts); `grass`: the lawn's material; `fixed`: the roots of
   * the world that stands still (the house, the tiles): what of them lies on the ground keeps the tufts off; `live`:
   * whether the sun's shadow maps are drawn (world/sunShadow.ts).
   */
  constructor(shade: GroundShadeUniforms, private grass: THREE.Material, private fixed: () => THREE.Object3D[], private live: { liveOn: { value: number } }) {
    // The patches and the leaves are made the first time a preset shows them (setQuality): a phone, which never
    // does, never holds their 55,000 places (some 2 MB).
    this.build = () => {
      // `room`: how far one reaches round its place in metres (half a patch across its corners, and its blades' lean).
      const scattered = (one: THREE.BufferGeometry, count: number, kind: 'tuft' | 'leaf', seed: number, room: number, tile = this.tile, reach = this.reach, inner = { value: 0 }): THREE.Mesh => {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', one.getAttribute('position'));
        if (one.getAttribute('color')) g.setAttribute('color', one.getAttribute('color'));
        if (one.getAttribute('gtBlade')) g.setAttribute('gtBlade', one.getAttribute('gtBlade'));
        g.setIndex(one.getIndex());
        const cells = new ScatterCells(count, seed);
        g.setAttribute('gtPlaceIn', new THREE.InstancedBufferAttribute(cells.place, 4, true).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('gtMakeIn', new THREE.InstancedBufferAttribute(cells.make, 4, true).setUsage(THREE.DynamicDrawUsage));
        g.instanceCount = 1; // until the first view is picked: one, so its shader is made with the world's
        const mesh = new THREE.Mesh(g, this.material(shade, kind, tile, reach, inner));
        mesh.frustumCulled = false; // placed round the eye in the vertex shader
        mesh.userData.ignoreRay = true;
        mesh.userData.noAO = true;
        mesh.raycast = () => {};
        mesh.visible = false;
        this.group.add(mesh);
        this.layers.push({ mesh, cells, tile, reach, inner, leaf: kind === 'leaf', room });
        return mesh;
      };
      if (OLD) this.mesh = scattered(oldTuft(), COUNT, 'tuft', 99, 0.3);
      else {
        this.mesh = scattered(patch(FAR_BLADES, 0.7, 7), FAR_COUNT, 'tuft', 99, 0.7);
        this.near = scattered(patch(NEAR_BLADES, 0.5, 31, true), NEAR_COUNT, 'tuft', 577, 0.55, this.nearTile, this.nearReach);
        // Made the first time Ultra is chosen (setQuality): a phone, which never gets Ultra, never holds it.
        this.makeRing = () => {
          const ring = scattered(patch(16, 0.7, 7), RING_COUNT, 'tuft', 2027, 0.7, this.ringTile, this.ringReach, this.ringInner);
          ring.name = 'grassRing'; // tools/dev: switched in one page for A/B
          return ring;
        };
      }
      this.leaves = scattered(leaf(), LEAVES, 'leaf', 4242, DRIFT + 0.1);
    };
    reflectionSkips.objects.add(this.group);
    this.group.userData.grass = this; // tools/dev: all of them against those in view, in one page

    // The two passes from above. Where a point lands in the image is worked out here, not by the camera (which
    // only says what is in view): x and z over the area.
    const head = /* glsl */ `
      uniform vec3 gtArea;
      uniform float gtBase;
      varying float vY;
      void main() {
        vec4 w = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        w = instanceMatrix * w;
        #endif
        w = modelMatrix * w;
        vY = w.y - gtBase;
        gl_Position = vec4((w.xz - gtArea.xy) / gtArea.z, clamp(0.5 - vY / 400.0, 0.0, 1.0), 1.0);
      }`;
    this.heightPass = new THREE.ShaderMaterial({
      uniforms: { gtArea: this.area, gtBase: this.base },
      vertexShader: head,
      fragmentShader: 'varying float vY;\nvoid main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }',
      side: THREE.DoubleSide,
    });
    // No ground here: the image's heights stay, its alpha goes.
    this.indoorPass = new THREE.ShaderMaterial({
      uniforms: { gtArea: this.area, gtBase: this.base },
      vertexShader: head,
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
      side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor,
    });
    // Whether what covers the ground is the woods' floor: the fields' kind of row (world/fields.ts, the woods' 9 of
    // kind * 8 + hue, in a signed byte); or a rough plot, where blades grow (the cover crops' 8, its own number over
    // 0.88); none on the rest (their `row` reads 0). Under 0: paving laid not long ago, with clean
    // edges (world/houseMeshes.ts NEW_PAVING).
    this.coverPass = new THREE.ShaderMaterial({
      uniforms: { gtArea: this.area, gtBase: this.base, gtSize: this.size, gtHeights: { value: this.heights.texture } },
      vertexShader: head
        .replace('varying float vY;', 'varying float vY;\n      attribute vec4 row;\n      varying float vWood;')
        .replace('vY = w.y - gtBase;', 'vY = w.y - gtBase;\n        vWood = row.z * 127.0 > 71.5 ? 1.0 : row.z * 127.0 > 63.5 && row.w * 127.0 > 111.5 ? 0.5 : row.z < -0.5 ? 0.25 : 0.0;'),
      fragmentShader: /* glsl */ `
        uniform sampler2D gtHeights;
        uniform float gtSize;
        varying float vY;
        varying float vWood;
        void main() {
          float over = vY - texture2D(gtHeights, gl_FragCoord.xy / gtSize).r;
          if (over > 0.5 || over < -0.5) discard;
          // Covered, how high over the relief (the highest of what lies there is kept: the depth test), and whether
          // it is the woods' floor (1), a rough plot (0.5) or new paving (0.25).
          gl_FragColor = vec4(1.0, over + 0.5, vWood, 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    Object.assign(this.coverPass.defaultAttributeValues, { row: [0, 0, 0, 0] });
    // The ponds' and ditches' water covers the ground under it however deep (no blade under the water), and the wet
    // mud up to some 15 cm over it in part (the blades thin out there). Its sheet runs on under a bank: none there.
    this.waterPass = new THREE.ShaderMaterial({
      uniforms: { gtArea: this.area, gtBase: this.base, gtSize: this.size, gtHeights: { value: this.heights.texture } },
      vertexShader: head,
      fragmentShader: /* glsl */ `
        uniform sampler2D gtHeights;
        uniform float gtSize;
        varying float vY;
        void main() {
          float over = vY - texture2D(gtHeights, gl_FragCoord.xy / gtSize).r;
          if (over < -0.15) discard;
          gl_FragColor = vec4(smoothstep(-0.15, 0.0, over), clamp(over, -0.5, 0.5) + 0.5, 0.0, 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    // The strips of lawn that creep over the edges of fields and gravel (world/grassEdges.ts): grass again, up to where
    // they are torn, and how high they lie. The blades stopped at the old edge, and a smooth green band ran along every lane.
    this.edgePass = new THREE.ShaderMaterial({
      uniforms: { gtArea: this.area, gtBase: this.base, gtSize: this.size, gtHeights: { value: this.heights.texture }, edgeNoise: { value: groundNoise() } },
      vertexShader: head
        .replace('varying float vY;', 'varying float vY;\n      attribute vec2 way;\n      varying vec4 vWay;')
        .replace('vY = w.y - gtBase;', 'vY = w.y - gtBase;\n        vWay = vec4(way, position.xz);'),
      fragmentShader: /* glsl */ `
        uniform sampler2D gtHeights;
        uniform float gtSize;
        varying float vY;
        varying vec4 vWay;
        ${TORN_GLSL}
        void main() {
          float over = vY - texture2D(gtHeights, gl_FragCoord.xy / gtSize).r;
          if (over > 0.5 || over < -0.5 || vWay.y < 0.5 || tornReach(vWay.zw) < vWay.x) discard;
          gl_FragColor = vec4(0.0, over + 0.5, 0.0, 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    this.camera.up.set(0, 0, -1);
    // The images in squares of about a metre, for `look`: 1 where any blade, any leaf can be (as the vertex shader has it).
    const squares = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          gtArea: this.area, gtSize: this.size, gtHeights: { value: this.heights.texture }, gtCover: { value: this.cover.texture },
          ugShade: shade.groundShade, ugShadeAll: shade.groundShadeAll, ugArea: shade.groundArea, ugAreaAll: shade.groundAreaAll,
        },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 gtArea;
          uniform float gtSize;
          uniform sampler2D gtHeights;
          uniform sampler2D gtCover;
          uniform sampler2D ugShade;
          uniform sampler2D ugShadeAll;
          uniform vec3 ugArea;
          uniform vec3 ugAreaAll;
          void main() {
            int n = int(gtSize) / ${GRID};
            ivec2 first = ivec2(gl_FragCoord.xy) * n;
            vec2 can = vec2(0.0);
            float wood = 0.0; // the woods' floor, where leaves lie thick (leavesAt)
            for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
              ivec2 at = first + ivec2(i, j);
              if (texelFetch(gtHeights, at, 0).a <= 0.0) continue;
              vec4 over = texelFetch(gtCover, at, 0);
              if (over.r < 0.75 || (over.b > 0.3 && over.b < 0.7)) can.x = 1.0;
              if (can.y > 0.0) continue;
              if (over.b > 0.7) { can.y = wood = 1.0; continue; }
              if (over.r > 0.5 && at.x > 0 && at.y > 0) {
                vec2 up = abs(over.g - vec2(texelFetch(gtCover, at - ivec2(1, 0), 0).g, texelFetch(gtCover, at - ivec2(0, 1), 0).g));
                if (max(up.x, up.y) > 0.04 && min(up.x, up.y) < 0.17) { can.y = 1.0; continue; } // a kerb
              }
              vec2 root = ((vec2(at) + 0.5) / gtSize * 2.0 - 1.0) * gtArea.z + gtArea.xy;
              vec2 uvFine = (root - ugArea.xy) / ugArea.z * 0.5 + 0.5;
              vec2 uvAll = (root - ugAreaAll.xy) / ugAreaAll.z * 0.5 + 0.5;
              vec2 inFine = abs(uvFine - 0.5), inAll = abs(uvAll - 0.5);
              float sky = 1.0;
              if (max(inAll.x, inAll.y) < 0.5) sky = textureLod(ugShadeAll, uvAll, 0.0).g;
              if (max(inFine.x, inFine.y) < 0.5) { float s = textureLod(ugShade, uvFine, 0.0).g; sky = abs(s - 0.5) < abs(sky - 0.5) ? s : sky; }
              if (sky > 0.09 && sky < 0.91) can.y = 1.0;
            }
            gl_FragColor = vec4(can, wood, 1.0);
          }`,
        depthTest: false, depthWrite: false,
      }),
    );
    squares.frustumCulled = false;
    squares.layers.enableAll(); // drawn through the images' camera, whichever layer it is on
    this.squareScene.add(squares);
  }

  private material(shade: GroundShadeUniforms, kind: 'tuft' | 'leaf', tile: { value: number }, reach: { value: number }, inner: { value: number }): THREE.MeshStandardMaterial {
    const tufts = kind === 'tuft';
    const blades = tufts && !OLD;
    const { centre, u, w, rail } = FC;
    // The lawn's own colour (its texture's mean times its tint), a little lighter: the ground's holds the dark gaps
    // between its blades. More than this (2.2, 1.8 and 1.55 times it until 24 Dec 2026) and the blades stood on the lawn
    // as single pale grains.
    const lawn = new THREE.Color(0.086, 0.104, 0.021).multiplyScalar(blades ? 1.2 : 1);
    const m = new THREE.MeshStandardMaterial({ color: tufts ? lawn : new THREE.Color(1, 1, 1), vertexColors: !blades, roughness: 1, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        grassWinter, gtBack: grassBacklight, gtArea: this.area, gtBase: this.base, gtReach: reach, gtInner: inner, gtTile: tile, gtUp: this.up, gtSnow: this.snow,
        gtPitch: { value: new THREE.Vector2(centre[0], centre[1]) }, gtPitchU: { value: new THREE.Vector2(u[0], u[1]) },
        gtPitchW: { value: new THREE.Vector2(w[0], w[1]) }, gtRail: { value: new THREE.Vector4(rail.u0, rail.u1, rail.w0, rail.w1) },
        gtHeights: { value: this.heights.texture }, gtCover: { value: this.cover.texture },
        windTime: wind.time, windStrength: wind.strength, windDir: wind.dir, windSpeed: wind.speed,
        ugShade: shade.groundShade, ugShadeAll: shade.groundShadeAll, ugArea: shade.groundArea, ugAreaAll: shade.groundAreaAll,
        ugDusk: shade.groundContact, ugDuskAll: shade.groundContactAll, ugDuskK: shade.groundDuskK, ugDuskKAll: shade.groundDuskKAll,
      });
      if (!tufts) shader.uniforms.gtBare = wind.bare; // how many leaves have fallen (world/season.ts)
      Object.assign(shader.uniforms, washUniforms, treadUniforms); // a helicopter's rotor wash (world/rotorWash.ts); who trod where (world/tread.ts)
      if (!OLD) shader.uniforms.gtLiveOn = this.live.liveOn;
      if (blades) Object.assign(shader.uniforms, { lawnClumps: { value: lawnClumps() }, gtWet: wet.amount });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 gtPlaceIn;
          attribute vec4 gtMakeIn;
          uniform vec3 gtArea;
          uniform float gtBase;
          uniform float gtReach;
          uniform float gtInner;
          uniform float gtTile;
          uniform float gtUp;
          uniform float gtSnow;
          uniform vec2 gtPitch;
          uniform vec2 gtPitchU;
          uniform vec2 gtPitchW;
          uniform vec4 gtRail;
          ${blades ? 'attribute vec4 gtBlade;' : ''}
          vec2 gtTurn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
          float gtHash(vec2 p) { p = mod(p, 256.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float gtNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(gtHash(i), gtHash(i + vec2(1.0, 0.0)), f.x), mix(gtHash(i + vec2(0.0, 1.0)), gtHash(i + 1.0), f.x), f.y);
          }
          uniform sampler2D gtHeights;
          uniform sampler2D gtCover;
          uniform float windTime;
          uniform float windStrength;
          uniform vec2 windDir;
          uniform float windSpeed;
          uniform sampler2D ugShade;
          uniform sampler2D ugShadeAll;
          uniform vec3 ugArea;
          uniform vec3 ugAreaAll;
          uniform sampler2D ugDusk;
          uniform sampler2D ugDuskAll;
          uniform float ugDuskK;
          uniform float ugDuskKAll;
          varying vec2 vGtLight;
          varying vec3 vGtTint;
          ${WASH_GLSL}
          ${TREAD_GLSL}
          ${OLD && tufts ? '' : 'uniform float grassWinter;'}
          ${tufts ? '' : 'uniform float gtBare;'}
          ${blades ? `uniform float gtWet;\n${LAWN_AT_VERTEX}\n${GRASS_LOOK_GLSL}` : ''}`,
        )
        .replace('#include <shadowmap_pars_vertex>', `#include <shadowmap_pars_vertex>${OLD ? '' : BLADE_SHADOW}`)
        // Lit as the ground is, straight from above: but a blade turned to the sun a little more, one turned away a little less.
        .replace('#include <beginnormal_vertex>', `vec4 gtPlace = vec4(gtPlaceIn.xy, gtPlaceIn.z * PI2, gtPlaceIn.w);\nvec4 gtMake = vec4(0.7 + 0.6 * gtMakeIn.x, gtMakeIn.yzw);\n${blades
          ? 'float gtFace = gtBlade.z + gtPlace.z;\nvec3 objectNormal = normalize(vec3(-sin(gtFace) * 0.2, 1.0, cos(gtFace) * 0.2));'
          : 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'}`)
        .replace(
          '#include <begin_vertex>',
          `// The patch's foot: its place in the square, at the copy of the square nearest a point ahead of the eye. What would
          // stand behind the eye stands in front of it instead: over twice as many blades in view for the same number
          // drawn. (Where a patch stands in the world never changes, only which of its copies is drawn.) A blade: its own
          // foot in the patch, so each blade stands on the relief and stops at the paving by itself.
          vec2 gtSpot = gtPlace.xy * gtTile;
          vec2 gtMid = cameraPosition.xz - vec2(viewMatrix[0][2], viewMatrix[2][2]) * gtReach * ${AHEAD.toFixed(2)};
          vec2 gtRoot = gtSpot + gtTile * floor((gtMid - gtSpot) / gtTile + 0.5);
${blades ? '          gtRoot += gtTurn(gtBlade.xy, gtPlace.z);\n' : ''}
          float gtFar = length(vec3(gtRoot - cameraPosition.xz, gtUp));
          vec3 transformed = vec3(0.0);
          vGtLight = vec2(1.0);
          vGtTint = vec3(1.0);
          // Out of reach (more than half of the square's places): a point, before any reading or sums.
          if (gtFar < gtReach) {
          vec2 gtUv = (gtRoot - gtArea.xy) / gtArea.z * 0.5 + 0.5;
          vec4 gtGround = textureLod(gtHeights, gtUv, 0.0);
          float gtY = gtGround.r;
          // Out of view, or no relief here: nothing more read or worked out.
          vec4 gtSeen = projectionMatrix * viewMatrix * vec4(gtRoot.x, gtY + gtBase, gtRoot.y, 1.0);
          if (gtGround.a > 0.9 && gtSeen.w > -0.6 && abs(gtSeen.x) < gtSeen.w + 1.2 && abs(gtSeen.y) < gtSeen.w + 1.2) {
          vec4 gtOver = textureLod(gtCover, gtUv, 0.0);
          float gtCovered = gtOver.r;
${blades ? `          // Whether it may grow here is read a hand's width off its own foot, each blade another way: along a path's or a
          // road's edge the grass thins out over the paving and the paving's edge into the grass, instead of both
          // stopping on one line. Further over in places (a clump), hardly at all in others.
          float gtStray = fract(gtPlace.w * 53.7 + gtBlade.x * 7.1 + gtBlade.y * 3.3);
          float gtOverEdge = 0.06 + 0.24 * smoothstep(0.35, 0.75, gtNoise(gtRoot / 0.7 + 17.0));
          vec2 gtEdgeAt = gtRoot + vec2(cos(gtStray * 37.7), sin(gtStray * 37.7)) * gtOverEdge * fract(gtStray * 11.3);
          float gtEdge = textureLod(gtCover, (gtEdgeAt - gtArea.xy) / gtArea.z * 0.5 + 0.5, 0.0).r;
          gtEdge = max(gtEdge, step(0.18, gtOver.b) * step(gtOver.b, 0.29)); // none on new paving
          float gtOnHard = step(0.5, gtCovered) * step(0.4, gtOver.g); // its foot on the paving itself (not over a drop)
          // How high it stands over the relief: on a rough plot or a paving's edge, or on the lawn's strip over a field's or lane's edge.
          float gtLift = gtOver.g - 0.5 * gtOver.a;
` : ''}
          // The ground's light and the grass's kind at the foot (world/groundShade.ts).
          vec2 uvFine = (gtRoot - ugArea.xy) / ugArea.z * 0.5 + 0.5;
          vec2 uvAll = (gtRoot - ugAreaAll.xy) / ugAreaAll.z * 0.5 + 0.5;
          vec2 edgeFine = abs(uvFine - 0.5);
          float fine = smoothstep(0.5, 0.46, max(edgeFine.x, edgeFine.y));
          vec4 gs = vec4(1.0, 1.0, 0.5, 0.5);
          vec2 edgeAll = abs(uvAll - 0.5);
          // At dusk the low sun's long shadows, as the ground has them (world/duskShade.ts).
          if (fine < 1.0 && max(edgeAll.x, edgeAll.y) < 0.5) {
            gs = textureLod(ugShadeAll, uvAll, 0.0);
            if (ugDuskKAll > 0.0) gs.r = mix(gs.r, textureLod(ugDuskAll, uvAll, 0.0).g, ugDuskKAll);
          }
          if (fine > 0.0) {
            vec4 gsHere = textureLod(ugShade, uvFine, 0.0);
            if (ugDuskK > 0.0) gsHere.r = mix(gsHere.r, textureLod(ugDusk, uvFine, 0.0).g, ugDuskK);
            gs = mix(gs, gsHere, fine);
          }
          vGtLight = gs.rg;
${blades ? `          vec4 gtLawn = lawnAt(gtRoot); // as the ground under it: how high the grass stands here, how dry it is
          float gtNear = 1.0 - smoothstep(3.0, 14.0, gtFar);
          // A rough plot (world/fields.ts: half green, no crop declared): its tussocks and dead straw stand as blades,
          // taller and sparser than a lawn's, in clumps with gaps between; on its surface, not the relief under it.
          float gtRough = step(0.5, gtCovered) * step(0.3, gtOver.b) * step(gtOver.b, 0.7);
          float gtTuss = gtNoise(gtRoot / 0.75 + 3.1) * 0.65 + gtNoise(gtRoot / 2.3 - 7.7) * 0.35;
          float gtWild = max(clamp(1.0 - gs.a * 2.0, 0.0, 1.0), gtRough);
          float gtMown = smoothstep(0.52, 0.6, gs.a) * (1.0 - gtRough); // a garden mown in stripes (0.6 to 1), not plain grass (0.5)
          float gtStripe = clamp((gs.a - 0.6) * 2.5, 0.0, 1.0) * (1.0 - gtRough);
          float gtSky = smoothstep(0.25, 0.6, gs.g);
          // How tall: a mown lawn 4 cm, plain grass 5.5, the edge along paving and pasture 7 to 9 (tussocks 12 to 14),
          // rough grass 18 to 30 (tussocks to 48), in clumps of a metre or two; shorter and thinner under trees;
          // sinking into snow.
          float gtShort = mix(0.055, 0.04, gtMown);
          float gtClump = smoothstep(0.3, 0.75, gtLawn.x);
          float gtCut = ${mownHere('gtRoot')};
          float gtTall = (gtShort + (0.30 - gtShort) * gtWild * gtWild * gtWild) * mix(1.0, mix(0.7, 1.6, gtClump), smoothstep(0.12, 0.5, gtWild))
            * (0.85 + 0.3 * gtMake.w) * mix(0.75, 1.0, gtSky) * (1.0 - smoothstep(0.05, 0.45, gtSnow));
          // On a rough plot: domed tussocks, tallest in their middle, and short grass between them, a third of its blades
          // gone. (With none at all there, until 25 Dec 2026, the plot lay bald between its tussocks, a smooth green.)
          gtTall *= mix(1.0, mix(0.3, 1.15, smoothstep(0.36, 0.78, gtTuss)), gtRough);
          // A lawn is even (Yoshi: no long grass everywhere): its clumps stand a little over their neighbours, less still
          // where it is mown in stripes. Rough grass is not. And every blade is its own length.
          gtTall *= mix(1.0, mix(0.5, 1.6, gtLawn.x), mix(mix(0.5, 0.25, gtMown), 0.9, smoothstep(0.1, 0.4, gtWild)) * (1.0 - gtRough)) * (0.75 + 0.5 * gtStray);
          // Along an edge no mower reaches it: it stands taller and hangs over.
          gtTall *= 1.0 + 0.9 * smoothstep(0.1, 0.6, abs(gtEdge - gtCovered)) * (1.0 - gtRough) * (1.0 - smoothstep(0.1, 0.4, gtWild));
          gtTall *= mix(1.0, 0.6, smoothstep(12.0, 26.0, gtFar)) * mix(1.0, 0.6, gtCut); // far off a tall clump is only a dark dot
          // The football pitch: its turf is in the ground (world/footballGround.ts), no blades inside the rail.
          vec2 gtQ = vec2(dot(gtRoot - gtPitch, gtPitchU), dot(gtRoot - gtPitch, gtPitchW));
          float gtInPitch = min(min(gtQ.x - gtRail.x, gtRail.y - gtQ.x), min(gtQ.y - gtRail.z, gtRail.w - gtQ.y));
          // Shown: on grass, inside the images, within reach, not on the pitch. Up to the edge of what covers the ground: the
          // blades hang over a paving's edge.
          float gtShow = max(1.0 - smoothstep(0.3, 0.75, gtEdge), gtRough)
            * step(max(abs(gtUv.x - 0.5), abs(gtUv.y - 0.5)), 0.49)
            * smoothstep(gtReach, gtReach * 0.6, gtFar)
            * (gtInner > 0.0 ? smoothstep(gtInner * 0.6, gtInner, gtFar) : 1.0) // Ultra's ring: in as the far ones go
            * (1.0 - smoothstep(-0.25, 0.25, gtInPitch))
            * (1.0 - gtRough * step(gtTuss, 0.3 + 0.25 * fract(gtPlace.w * 3.7)) * step(0.7, fract(gtStray * 9.1)));
          // Fewer further off, under trees and in the creases between the clumps, each blade in its own turn, shrinking away.
          float gtKeep = mix(1.0, 0.3, smoothstep(gtReach * 0.25, gtReach * 0.95, gtFar)) * mix(0.6, 1.0, gtSky) * max(mix(0.45, 1.0, smoothstep(0.08, 0.45, gtLawn.x)), gtRough) * mix(1.0, 0.3, gtCut);
          gtShow *= smoothstep(-0.02, 0.16, gtKeep - fract(gtStray * 5.7));
          // Wider further off: a blade a pixel wide or less flickers, and fewer of them have to cover as much. Not by much: at
          // over twice its width a short blade was a grain of rice lying on the lawn (22 Dec 2026; more blades instead).
          float gtWide = (gtInner > 0.0 ? min(1.0 + gtFar / 8.0, 4.5) : min(0.8 + gtFar / 9.5, 3.2)) * mix(1.0, 0.62, smoothstep(0.15, 0.6, gtWild)); // long grass is finer than it looks
          transformed = vec3(0.0, position.y * gtTall, 0.0);
          transformed.xz = gtTurn(position.xz, gtPlace.z) * gtTall + vec2(cos(gtFace), sin(gtFace)) * gtBlade.w * gtWide;
          transformed *= gtShow;
          // The wind: the tips lean with it, each blade in its own time.
          float gtSway = sin(windTime * 2.1 + gtRoot.x * 0.9 + gtRoot.y * 0.7) * 0.5 + sin(windTime * 3.7 + gtRoot.x * 2.3) * 0.25;
          transformed.xz += windDir * gtSway * 0.35 * transformed.y * position.y * windStrength * windSpeed;
          // A helicopter's rotor wash: the blades lie flat outward, fluttering; straight under it, any way (world/rotorWash.ts).
          vec3 gtWash = washAt(gtRoot);
          transformed.xz += (gtWash.xy * 1.5 + gtTurn(vec2(0.8, 0.0), gtPlace.z) * gtWash.z) * transformed.y * position.y;
          transformed.y *= 1.0 - 0.6 * min(1.0, length(gtWash.xy) + 0.6 * gtWash.z) * position.y;
          // Legs and wheels: a blade bends over the way they push it, as a bow does, and lies where they trod (world/tread.ts).
          // Each gives a little more or less than the next, and one in seven stands up from under a foot.
          vec3 gtTread = treadAt(gtRoot) * (0.75 + 0.5 * fract(gtStray * 13.7));
          gtTread *= 1.0 - 0.8 * step(0.86, fract(gtStray * 7.3)) * step(0.05, gtTread.z);
          {
            float gtLean = min(1.0, length(gtTread.xy));
            transformed.xz += gtTread.xy / max(1.0, length(gtTread.xy)) * 0.95 * transformed.y * position.y;
            transformed.y *= 1.0 - min(0.86, 0.4 * gtLean * gtLean + 0.75 * min(1.0, gtTread.z)) * smoothstep(0.0, 0.5, position.y);
          }
          transformed += vec3(gtRoot.x, gtY + gtBase + (gtCovered > 0.5 ? gtLift * max(gtRough, gtOnHard) : max(gtLift, 0.0)), gtRoot.y);
          ${LIVE_SUN}
          // Its colour: the ground's own, yellower or greener with the ground's slow variation, drier in rough grass,
          // lighter on a garden's light stripe as the ground is; its clump's and its dry patch's (world/grassLook.ts).
          const vec3 gtMean = vec3(0.086, 0.104, 0.021);
          vGtTint = mix(vec3(1.06, 1.0, 0.78), vec3(0.95, 1.02, 1.1), ${slowTone('gs')}) * mix(vec3(1.0), vec3(1.25, 1.12, 0.7), gtWild * gtMake.y)
            * mix(vec3(1.0), vec3(1.15, 1.13, 1.08), gtStripe) * ${mownStripes('gtRoot', 'gtStripe', 'grassWinter')};
          vGtTint = grassLook(gtMean * vGtTint, gtLawn, grassWinter, 1.0) / gtMean * ${plotTone('gs', 'gtFar')};
          // Each blade its own: one yellower, the next bluer, one in ten or so old and straw-coloured (more in rough grass and
          // dry patches). Further off, where a blade is a pixel, they draw together to the lawn's own colour: single pale
          // blades read as specks strewn evenly over it.
          {
            float gtLum = dot(gtMean * vGtTint, vec3(0.2126, 0.7152, 0.0722));
            float gtDead = step(fract(gtStray * 17.9), mix(0.05, 0.1, grassWinter) + 0.25 * gtWild + 0.12 * smoothstep(0.5, 0.9, gtLawn.y));
            vec3 gtOwn = mix(vGtTint * mix(vec3(0.9, 0.98, 1.1), vec3(1.12, 1.03, 0.82), fract(gtStray * 3.1)), gtLum * vec3(1.3, 1.04, 0.66) / gtMean, gtDead * 0.75);
            gtOwn *= vec3(1.08, 1.03, 0.85); // in the shade the sky alone lights them, and they went slate-grey
            vGtTint = mix(vGtTint, gtOwn * (0.87 + 0.26 * fract(gtStray * 29.3)), 0.12 + 0.88 * gtNear);
            // The light lies on the tips; the feet stand in each other's shade, deeper in the sun's light than in the sky's.
            // Drawn together further off for the same reason.
            vGtLight *= mix(vec2(1.0), mix(vec2(0.66, 0.72), vec2(1.2, 1.1), position.y), 0.2 + 0.8 * gtNear);
          }
          vGtTint *= mix(1.0, 0.82, gtWet); // as the ground in the rain (world/wetGround.ts)
          // A rough plot's own colours (world/fields.ts): olive blades and dead straw, more straw round a tussock's edge.
          if (gtRough > 0.5) vGtTint = mix(vec3(1.0, 1.25, 2.1), vec3(2.3, 1.68, 4.5), step(gtMake.y, 0.3 + 0.35 * smoothstep(0.75, 0.4, gtTuss)))
            * (0.82 + 0.36 * gtMake.z);
          // Pressed flat by a rotor's wash, the blades show their paler sides: a shimmering ring (world/rotorWash.ts).
          vGtTint *= 1.0 + 0.9 * min(1.0, length(gtWash.xy) + 0.3 * gtWash.z);
          vGtTint *= treadShine(gtTread, normalize(gtRoot - cameraPosition.xz + 1e-4)); // as the ground between them (world/treadSheen.ts)
` : tufts ? `          float gtWild = clamp(1.0 - gs.a * 2.0, 0.0, 1.0);
          float gtMown = clamp(gs.a * 2.0 - 1.0, 0.0, 1.0);
          // How tall: a mown lawn a few centimetres, plain grass a hand, rough grass to the shin.
          float gtTall = mix(mix(0.12, 0.075, gtMown), 0.26, gtWild) * gtMake.x * (1.0 - smoothstep(0.05, 0.45, gtSnow));
          // Shown: on grass, inside the images, within reach (fewer further off, growing in at the edge).
          // Up to the edge of what covers the ground and a hand over it: the blades hang over a paving's edge, so no
          // lawn ends on a ruled line.
          float gtShow = (1.0 - smoothstep(0.3, 0.75, gtCovered)) * step(0.9, gtGround.a)
            * step(max(abs(gtUv.x - 0.5), abs(gtUv.y - 0.5)), 0.49)
            * smoothstep(gtReach, gtReach * 0.75, gtFar)
            * step(gtPlace.w, mix(1.0, 0.3, smoothstep(gtReach * 0.25, gtReach * 0.9, gtFar)));
          // Fewer, wider tufts further off cover as much.
          float gtWide = mix(1.0, 1.8, smoothstep(gtReach * 0.25, gtReach * 0.9, gtFar)) * mix(1.2, 1.3, gtWild);
          float gtC = cos(gtPlace.z), gtS = sin(gtPlace.z);
          transformed = vec3(position.x * gtC - position.z * gtS, position.y, position.x * gtS + position.z * gtC);
          transformed *= vec3(gtWide, gtTall, gtWide) * gtShow;
          // The wind: the tips lean with it, each tuft in its own time.
          float gtSway = sin(windTime * 2.1 + gtRoot.x * 0.9 + gtRoot.y * 0.7) * 0.5 + sin(windTime * 3.7 + gtRoot.x * 2.3) * 0.25;
          transformed.xz += windDir * gtSway * 0.35 * transformed.y * position.y * windStrength * windSpeed;
          // A helicopter's rotor wash: the tufts lie flat outward (world/rotorWash.ts).
          vec3 gtWash = washAt(gtRoot);
          transformed.xz += (gtWash.xy * 1.5 + vec2(gtC, gtS) * 0.8 * gtWash.z) * transformed.y * position.y;
          transformed.y *= 1.0 - 0.6 * min(1.0, length(gtWash.xy) + 0.6 * gtWash.z) * position.y;
          transformed += vec3(gtRoot.x, gtY + gtBase, gtRoot.y);
          // Its colour: yellower or greener with the ground's slow variation, drier in rough grass, each its own.
          vGtTint = mix(vec3(1.06, 1.0, 0.78), vec3(0.95, 1.02, 1.1), ${slowTone('gs')}) * mix(vec3(1.0), vec3(1.25, 1.12, 0.7), gtWild * gtMake.y)
            * (0.85 + 0.3 * gtMake.z) * (1.0 + 0.14 * gtMown);
` : `          // Where leaves gather: the sky half hidden (under a crown, along a wall or a hedge), not fully (indoors).
          float gtGather = smoothstep(0.9, 0.5, gs.g) * smoothstep(0.1, 0.28, gs.g) * 0.95;
          // On the woods' floor, which has its litter of its own (world/forestFloor.ts): the freshest leaves on it,
          // fewer, in its colours, and few under the spruces.
          float gtWood = step(0.5, gtCovered) * step(0.75, gtOver.b);
          float gtSpruce = ${spruceShareGlsl('gtRoot')};
          gtGather = mix(gtGather, 0.4 * (1.0 - 0.85 * gtSpruce), gtWood);
          // By the date: none before October but the odd dry one, all of them by December, swept and rotted away by May. A
          // wood keeps half of its own.
          float gtFallen = smoothstep(0.0, 0.55, gtBare);
          gtGather *= mix(0.05 + 0.95 * gtFallen, 0.5 + 0.5 * gtFallen, gtWood);
          // In the street the wind and the rain leave them at the foot of the kerb, in drifts: a leaf on the road looks to either
          // side of it, its own way, for a step up of a kerb's height, and lies against that.
          float gtDrift = step(0.5, gtCovered) * (1.0 - gtWood) * gtFallen * (0.06 + 0.94 * smoothstep(0.42, 0.72, gtNoise(gtRoot / 5.0 + 3.7)));
          if (gtPlace.w >= gtGather && gtPlace.w < gtDrift) {
            vec2 gtWay = vec2(cos(gtMake.w * 43.98), sin(gtMake.w * 43.98)) / gtArea.z * 0.5;
            for (int i = 0; i < 6; i++) {
              float gtTo = (i % 2 == 0 ? 1.0 : -1.0) * (0.3 + 0.6 * float(i / 2));
              float gtRise = textureLod(gtCover, gtUv + gtWay * gtTo, 0.0).g - gtOver.g;
              if (gtRise < 0.04 || gtRise > 0.17) continue;
              // The step lies in the last stretch looked at: halved twice, it is known to a hand's width.
              float gtOff = gtTo - sign(gtTo) * min(0.6, abs(gtTo));
              for (int k = 0; k < 2; k++) {
                float gtHalf = 0.5 * (gtOff + gtTo);
                if (textureLod(gtCover, gtUv + gtWay * gtHalf, 0.0).g - gtOver.g < 0.04) gtOff = gtHalf;
                else gtTo = gtHalf;
              }
              gtOff += sign(gtTo) * (0.07 - 0.2 * gtMake.z * gtMake.z);
              gtRoot += vec2(cos(gtMake.w * 43.98), sin(gtMake.w * 43.98)) * gtOff;
              gtUv += gtWay * gtOff;
              gtGround = textureLod(gtHeights, gtUv, 0.0);
              gtOver = textureLod(gtCover, gtUv, 0.0);
              gtY = gtGround.r;
              gtGather = 1.0;
              break;
            }
          }
          float gtInside = step(0.9, gtGround.a) * step(max(abs(gtUv.x - 0.5), abs(gtUv.y - 0.5)), 0.49);
          float gtShow = gtInside * step(gtPlace.w, gtGather) * smoothstep(gtReach, gtReach * 0.75, gtFar) * (1.0 - smoothstep(0.05, 0.3, gtSnow));
          float gtSize = (0.05 + 0.04 * gtMake.x) * gtShow;
          float gtC = cos(gtPlace.z), gtS = sin(gtPlace.z);
          transformed = vec3(position.x * gtC - position.z * gtS, position.y, position.x * gtS + position.z * gtC) * gtSize;
          // Flat on what is there, a little tipped, each a hair higher than the last so they don't fight.
          transformed.y += transformed.x * (gtMake.z - 0.5) * 0.5;
          float gtOn = max(gtOver.g - 0.5 * gtOver.a, 0.0);
          transformed += vec3(gtRoot.x, gtY + gtBase + gtOn + 0.012 + 0.01 * gtMake.w, gtRoot.y);
          ${OLD ? '' : LIVE_SUN}
          // A helicopter's rotor wash: the fallen leaves skitter outward and flip in the gusts (world/rotorWash.ts).
          vec3 gtWash = washAt(gtRoot);
          transformed.xz += gtWash.xy * (0.5 + 0.4 * gtMake.z);
          transformed.y += 0.04 * length(gtWash.xy) * (0.5 + 0.5 * sin(washTime * 13.0 + gtMake.w * 40.0));
          // Kicked aside, each its own way, and stirred by legs that pass (world/tread.ts); those that fly are bits (world/washDust.ts).
          vec3 gtTread = treadAt(gtRoot);
          transformed.xz += vec2(cos(gtMake.w * 43.98), sin(gtMake.w * 43.98)) * 0.3 * gtMake.x * gtTread.z;
          transformed.y += 0.05 * min(1.0, length(gtTread.xy)) * gtMake.z;
          // Yellow, orange or brown.
          vGtTint = gtMake.y < 0.35 ? vec3(0.5, 0.34, 0.03) : gtMake.y < 0.65 ? vec3(0.42, 0.16, 0.025) : vec3(0.16, 0.085, 0.03);
          // By mid December they have lain for weeks: wet, brown, hardly one still yellow.
          vGtTint = mix(vGtTint, gtMake.y < 0.12 ? vec3(0.3, 0.2, 0.05) : gtMake.y < 0.5 ? vec3(0.15, 0.08, 0.035) : vec3(0.085, 0.052, 0.03), grassWinter * 0.9);
          // The few of the summer are last year's: dry, pale brown.
          vGtTint = mix(vec3(0.2, 0.14, 0.08), vGtTint, 0.15 + 0.85 * gtFallen);
          // In a wood: copper beech, oak brown, ochre, the odd yellow birch leaf, old dark ones (the floor's own).
          if (gtWood > 0.5) vGtTint = gtMake.y < 0.3 ? vec3(0.19, 0.088, 0.042) : gtMake.y < 0.55 ? vec3(0.13, 0.08, 0.047)
            : gtMake.y < 0.75 ? vec3(0.19, 0.135, 0.062) : gtMake.y < 0.83 ? vec3(0.27, 0.2, 0.065) : vec3(0.09, 0.062, 0.044);
          vGtTint *= 0.8 + 0.4 * gtMake.z;`}
          }
          }`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGtLight;\nvarying vec3 vGtTint;\nuniform float grassWinter;\nuniform float gtBack;')
        // The blades take the grass's winter as the ground does (world/groundShade.ts grassWinter); the fallen leaves not.
        .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb *= vGtTint;${tufts && OLD ? '\ndiffuseColor.rgb *= mix(vec3(1.0), vec3(0.84, 0.83, 0.72), grassWinter);' : ''}`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif')
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          ${blades ? `// The sun through the blades from behind (as the leaves, world/leaves.ts leafLight): looking towards a
          // low sun the lawn glows yellow-green, as thin grass does against the light. The blades' normal is the
          // ground's, so the glow follows the eye's line against the sun instead. Where the ground's bake has the
          // foot in shadow (vGtLight.x) there is none.
          #if NUM_DIR_LIGHTS > 0
          {
            vec3 gtToEye = normalize(vViewPosition);
            for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
              float gtSee = max(0.0, dot(gtToEye, -directionalLights[i].direction));
              reflectedLight.directDiffuse += gtSee * gtSee * gtSee * gtBack * (1.0 - 0.6 * grassWinter) * directionalLights[i].color
                * BRDF_Lambert(material.diffuseContribution) * mix(vec3(1.2, 1.25, 0.6), vec3(1.08, 1.06, 0.8), grassWinter);
            }
          }
          #endif` : ''}
          reflectedLight.directDiffuse *= vGtLight.x;
          reflectedLight.indirectDiffuse *= vGtLight.y;
          // Hardly any gloss, as the ground's grass (world/groundShade.ts), and in the shade none of the sun's. Towards a low sun
          // a surface shines however rough it is: twice as much as the blades' own colour, in a wall's shade too, and every
          // lawn lay strewn with pale grains against the light (24 Dec 2026).
          reflectedLight.directSpecular *= 0.1 * vGtLight.x;
          reflectedLight.indirectSpecular *= 0.21 * vGtLight.y; // the sky's as much as the ground's, or under a grey sky they stand on it as dark hairs`,
        );
    };
    m.userData.grassBacklight = grassBacklight; // tools/dev: switch the backlight in one page
    m.customProgramCacheKey = () => `grassTufts|${kind}|${OLD}`;
    return m;
  }

  /** The floors indoors of `house`, their outlines seen from above (world x, z): no blade grows and no leaf lies on them. */
  setIndoors(house: string, rings: number[][][]): void {
    const old = this.indoors.getObjectByName(house) as THREE.Mesh | undefined;
    old?.geometry.dispose();
    old?.removeFromParent();
    if (rings.length) {
      const shapes = rings.map((r) => new THREE.Shape(r.map(([x, z]) => new THREE.Vector2(x, -z))));
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2), this.indoorPass);
      mesh.name = house;
      mesh.frustumCulled = false; // its height is nobody's: the pass places it by x and z
      mesh.layers.set(LAYER_GRASS);
      this.indoors.add(mesh);
    }
    this.drawnAt.set(Infinity, 0, 0);
  }

  /** The graphics preset: Medium and up, not on phones; further on the higher presets. */
  setQuality(quality: string, phone: boolean): void {
    const on = !phone && quality !== 'low';
    if (on && this.build) {
      this.build();
      this.build = null;
    }
    // Not made yet (a phone, Low): nothing shown, nothing drawn from above (update).
    if (!this.mesh || !this.leaves) return;
    const pick = (medium: number, high: number, ultra: number) => (quality === 'medium' ? medium : quality === 'high' ? high : ultra);
    this.reach.value = pick(20, 27, 32);
    this.nearReach.value = pick(7, 9, 10);
    this.tile.value = SQUARE * this.reach.value;
    this.nearTile.value = SQUARE * this.nearReach.value;
    // The places are scattered evenly: the first so many of them are a thinner lawn.
    const take = (mesh: THREE.Mesh | null, n: number) => this.layers.find((l) => l.mesh === mesh)?.cells.take(n);
    take(this.mesh, OLD ? pick(26000, 46000, COUNT) : pick(5000, 13000, FAR_COUNT));
    take(this.near, pick(3400, 8500, NEAR_COUNT));
    take(this.leaves, pick(8000, 17000, LEAVES));
    if (on && quality === 'ultra' && !this.ring && this.makeRing) this.ring = this.makeRing();
    this.ringReach.value = quality === 'ultra' ? RING_REACH : 0;
    this.ringInner.value = this.reach.value;
    bladeReach.near.value = on && !OLD ? this.nearReach.value : 0;
    bladeReach.far.value = on && !OLD ? Math.max(this.reach.value, this.ringReach.value) : 0;
    this.mesh.visible = on;
    if (this.near) this.near.visible = on;
    if (this.ring) this.ring.visible = on && quality === 'ultra';
    const size = on && quality === 'ultra' && this.ring ? SIZE * 2 : SIZE;
    if (size !== this.size.value) {
      this.size.value = size;
      this.heights.setSize(size, size);
      this.cover.setSize(size, size);
    }
    this.leaves.visible = on;
    this.pickAgain = true;
    this.drawnAt.set(Infinity, 0, 0);
  }

  /**
   * The images' shaders made ready behind the start screen (main.ts), for every kind of mesh that can come into them:
   * the first ditch, the first street with trees on it otherwise held a frame of play up until its own was built
   * (measured on a busy PC: 1.1 and 1.5 s).
   */
  warm(renderer: THREE.WebGLRenderer, fog: THREE.Scene['fog']): void {
    if (!this.mesh?.visible) return; // Low and phones draw no images
    for (const pass of [this.heightPass, this.edgePass, this.waterPass]) compileKinds(renderer, pass, false, fog);
    compileKinds(renderer, this.indoorPass, false, null); // the floors indoors are a scene of their own
    compileKinds(renderer, this.coverPass, true, fog);
  }

  /**
   * The graphics test (main.ts autoDetect): the images drawn round `eye` now, as play has them, before its frames are
   * timed. The test draws no frame of play, so the tufts stood on images of another place (or none yet).
   */
  prime(renderer: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.Vector3): void {
    this.drawnAt.set(Infinity, 0, 0);
    this.waited = true; // no frame to wait for the ground round the eye: the test stands still
    this.update(renderer, scene, eye, performance.now() / 1000);
  }

  /**
   * Before the scene is drawn through `camera` (main.ts, scene.onBeforeRender): the patches and the leaves in its view
   * that have something to stand on, laid out for the chip.
   */
  look(camera: THREE.Camera): void {
    if (!this.mesh?.visible || !camera.layers.test(this.mesh.layers)) return;
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const before = this.pickedFor;
    const { view, walls } = this;
    const made = behind.walls?.made ?? 0;
    if (!this.pickAgain && walls.of === behind.walls && walls.made === made && clip.elements.every((n, i) => Math.fround(n) === before[i])) return;
    this.pickAgain = false;
    before.set(clip.elements);
    walls.of = behind.walls;
    walls.made = made;
    planesOf(clip.elements, view.planes as Float64Array);
    const at = camera.matrixWorld.elements;
    const way = camera.matrixWorldInverse.elements;
    [view.x, view.y, view.z] = [at[12], at[13], at[14]];
    view.walls = behind.walls;
    view.up = this.up.value = Math.max(0, view.y - terrain.height(view.x, view.z) - LOW_EYE);
    for (const l of this.layers) {
      if (!l.mesh.visible) continue;
      view.reach = l.reach.value;
      view.tile = l.tile.value;
      view.inner = l.inner.value * 0.6;
      view.room = l.room;
      view.midX = view.x - way[2] * view.reach * AHEAD;
      view.midZ = view.z - way[10] * view.reach * AHEAD;
      // Under the snow there is nothing to see of them (the shader's gtTall and gtShow).
      const gone = this.snow.value >= (l.leaf ? 0.3 : 0.45);
      view.stands = gone ? () => false : (x0, z0, x1, z1) => this.stands(l.leaf ? 1 : 0, x0, z0, x1, z1);
      const g = l.mesh.geometry as THREE.InstancedBufferGeometry;
      if (l.cells.pick(view) && l.cells.count) {
        for (const name of ['gtPlaceIn', 'gtMakeIn']) {
          const a = g.getAttribute(name) as THREE.InstancedBufferAttribute;
          a.clearUpdateRanges();
          a.addUpdateRange(0, l.cells.count * 4);
          a.needsUpdate = true;
        }
      }
      g.instanceCount = l.cells.count;
    }
  }

  /** Whether a blade (`what` 0) or a leaf (1) can be anywhere in x0..x1, z0..z1, or as far off it as either looks round for its place. */
  private stands(what: number, x0: number, z0: number, x1: number, z1: number): boolean {
    const g = this.grid;
    if (!g) return true;
    const off = what ? DRIFT : 0.4; // a leaf may lie against a kerb that far off
    const i0 = Math.floor((x0 - off - g.x0) / g.side), i1 = Math.floor((x1 + off - g.x0) / g.side);
    const j0 = Math.floor((z0 - off - g.z0) / g.side), j1 = Math.floor((z1 + off - g.z0) / g.side);
    if (i0 < 0 || j0 < 0 || i1 >= GRID || j1 >= GRID) return true;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (g.px[(j * GRID + i) * 4 + what]) return true;
    return false;
  }

  /** How thick dead leaves lie at (x, z), 0 to 1: in a wood all year, elsewhere where they gather once they have fallen (none known: 0). */
  leavesAt(x: number, z: number): number {
    const g = this.grid;
    if (!g || !this.leaves?.visible || this.snow.value > 0.2) return 0;
    const i = Math.floor((x - g.x0) / g.side), j = Math.floor((z - g.z0) / g.side);
    if (i < 0 || j < 0 || i >= GRID || j >= GRID) return 0;
    const at = (j * GRID + i) * 4, fallen = Math.min(1, wind.bare.value / 0.55);
    return g.px[at + 2] ? 0.5 + 0.5 * fallen : g.px[at + 1] ? 0.35 * fallen : 0;
  }

  /** The images just drawn, in squares to the processor, without waiting for the chip. */
  private readGrid(renderer: THREE.WebGLRenderer): void {
    renderer.setRenderTarget(this.squares);
    renderer.render(this.squareScene, this.camera);
    const { x, y, z: half } = this.area.value;
    const next = { x0: x - half, z0: y - half, side: (2 * half) / GRID, px: new Uint8Array(GRID * GRID * 4) };
    const turn = ++this.gridTurn;
    const done = (grid: typeof next | null) => {
      if (turn !== this.gridTurn) return;
      this.grid = grid;
      this.pickAgain = true;
    };
    renderer.readRenderTargetPixelsAsync(this.squares, 0, 0, GRID, GRID, next.px).then(() => done(next), () => done(null));
  }

  /** Each frame: the images drawn again once the eye has moved on (or every few seconds: a door, a car gone). */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.Vector3, now: number): void {
    if (!this.mesh?.visible || !this.leaves) return;
    this.snow.value = mood.snow;
    const moved = Math.hypot(eye.x - this.drawnAt.x, eye.z - this.drawnAt.z);
    if (moved < STEP && now - this.drawnWhen < 15) return;
    // After a jump (a teleport, a portal, the start) the ground round the eye is only swapped in after this, this
    // frame (its near pieces, with the ponds cut out, for the far ones): drawn now, the images held the far ground.
    if (moved > 40 && !this.waited) {
      this.waited = true;
      return;
    }
    this.waited = false;
    this.drawnAt.copy(eye);
    this.drawnWhen = now;
    const half = Math.max(this.reach.value, this.ringReach.value) + STEP + 3;
    // On whole texels, so the images don't shift under the tufts from one drawing to the next.
    const texel = (2 * half) / this.size.value;
    const cx = Math.round(eye.x / texel) * texel;
    const cz = Math.round(eye.z / texel) * texel;
    this.area.value.set(cx, cz, half);
    this.base.value = terrain.height(cx, cz);
    this.camera.left = this.camera.bottom = -half;
    this.camera.right = this.camera.top = half;
    this.camera.position.set(cx, this.base.value + 300, cz);
    this.camera.lookAt(cx, this.base.value, cz);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    // Which meshes each pass draws: by layer (a mesh keeps its own layers too).
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // The lawn, and what wears it under a material of its own (a pond's banks: world/banks.ts).
      if (mesh.material === this.grass || mesh.userData.lawn) mesh.layers.enable(LAYER_GRASS);
      else if (o.name.endsWith(' water')) mesh.layers.enable(LAYER_WATER);
      else if (o.name === 'grass edge') mesh.layers.enable(LAYER_EDGE);
    });
    for (const root of this.fixed()) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material !== this.grass && mesh.name !== 'grass edge') mesh.layers.enable(LAYER_COVER);
      });
    }
    const target = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    const background = scene.background;
    const override = scene.overrideMaterial;
    const shown = this.mesh.visible;
    const ringShown = !!this.ring?.visible;
    this.mesh.visible = this.leaves.visible = false;
    if (this.near) this.near.visible = false;
    if (this.ring) this.ring.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = true;
    scene.background = null;
    // The relief's height (its alpha says where there is any).
    scene.overrideMaterial = this.heightPass;
    this.camera.layers.set(LAYER_GRASS);
    renderer.setRenderTarget(this.heights);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.autoClear = false;
    renderer.render(scene, this.camera);
    renderer.render(this.indoors, this.camera);
    // What lies on it.
    scene.overrideMaterial = this.coverPass;
    this.camera.layers.set(LAYER_COVER);
    renderer.setRenderTarget(this.cover);
    renderer.clear();
    renderer.render(scene, this.camera);
    // The grass over the edges of it.
    scene.overrideMaterial = this.edgePass;
    this.camera.layers.set(LAYER_EDGE);
    renderer.render(scene, this.camera);
    // The water over it, at any depth.
    scene.overrideMaterial = this.waterPass;
    this.camera.layers.set(LAYER_WATER);
    renderer.render(scene, this.camera);
    scene.overrideMaterial = override;
    scene.background = background;
    this.readGrid(renderer);
    renderer.shadowMap.autoUpdate = shadows;
    renderer.autoClear = autoClear;
    renderer.setClearColor(color, alpha);
    renderer.setRenderTarget(target);
    this.mesh.visible = this.leaves.visible = shown;
    if (this.near) this.near.visible = shown;
    if (this.ring) this.ring.visible = ringShown;
  }
}
