import * as THREE from 'three';
import { mood } from './mood';
import { terrain } from './terrain';
import { wind } from './wind';
import { reflectionSkips } from './reflections';
import { WASH_GLSL, washUniforms } from './washShader';
import type { GroundShadeUniforms } from './undergrowth';
import { spruceShareGlsl } from './cardTrees';
import { grassWinter } from './groundShade';
import { GRASS_LOOK_GLSL, plotTone, slowTone } from './grassLook';

/** How much the low sun shines through the blades from behind (the material's backlight); 0 for none. */
export const grassBacklight = { value: 4 };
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
 * the copy of that square nearest the eye (worked out in the vertex shader), so the grass stands still as you walk
 * and nothing is gathered on the CPU. In the dev build `?oldgrass` shows the tufts as they were before.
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
 */

/** In the dev build, `?oldgrass` shows the grass as it was before 14 Nov 2026, to compare (one star-shaped tuft mesh). */
const OLD = import.meta.env.DEV && new URLSearchParams(location.search).has('oldgrass');
/** Metres: the square the far patches' and the leaves' places repeat over (more than twice the furthest reach). */
const TILE = 72;
/** Metres: the square the near patches' places repeat over (more than twice their reach). */
const NEAR_TILE = 22;
/** Patches in their square at most (Ultra): the far ones, then the near ones; thinned with distance. */
const FAR_COUNT = 20000;
const NEAR_COUNT = 11000;
/** Blades in a far patch and in a near one. */
const FAR_BLADES = 36;
const NEAR_BLADES = 48;
/**
 * Ultra only: a ring of patches beyond the far ones, from where they fade out to RING_REACH metres, over a square of
 * RING_TILE (more than twice its reach), RING_COUNT patches in it at most. Big games draw grass far further on their
 * top setting (sparser and wider with distance); from 30 m on, the meadows were a flat carpet.
 */
const RING_TILE = 128;
const RING_COUNT = 60000;
const RING_REACH = 60;
/** The old grass (?oldgrass): tufts in the square at most, and the blades of one tuft. */
const COUNT = 62000;
const BLADES = 7;
/** Fallen leaves in that square at most (shown only where leaves gather). */
const LEAVES = 40000;
/** Metres the eye may move before the images are drawn again; they reach this much further than the tufts. */
const STEP = 7;
/** The images' side in pixels; Ultra twice that (its ring makes the area wider: about the same metres a pixel). */
const SIZE = 512;
const LAYER_GRASS = 29;
const LAYER_COVER = 30;
const LAYER_WATER = 31;

/**
 * A patch of grass: `blades` single blades, their feet on a jittered grid over a square of `side` metres round 0.
 * Each is a thin tapered blade of two triangles (`fine`: three, bent; with two it stands straight, or
 * its bend would be filled in and it would look a spear) (3 to 8 mm wide at the foot), facing its own way and leaning a
 * little its own way, curved: the lean grows with the square of the height. Its height and lean are a unit blade's,
 * scaled in the vertex shader; its width is in metres (gtBlade.zw), widened there with distance. gtBlade.xy is the
 * blade's foot in the patch: each blade reads the ground at its own foot.
 */
function patch(blades: number, side: number, seed: number, fine = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const across: number[] = [];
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
    const [sx, sz] = [Math.cos(face), Math.sin(face)];
    const tilt = rnd() * Math.PI * 2;
    const [dx, dz] = [Math.cos(tilt), Math.sin(tilt)];
    const lean = 0.1 + 0.35 * rnd();
    const h = 0.6 + 0.4 * rnd();
    const w = 0.0025 + 0.0015 * rnd();
    const base = pos.length / 3;
    const verts: [number, number, number][] = fine ? [[0, 0, -w], [0, 0, w], [0.36, 0.6, -0.8 * w], [0.36, 0.6, 0.8 * w], [1, 1, 0]] : [[0, 0, -w], [0, 0, w], [0.6, 0.6, 0.6 * w], [1, 1, 0]];
    for (const [out, up, wide] of verts) {
      pos.push(dx * lean * h * out, h * up, dz * lean * h * out);
      across.push(fx, fz, sx * wide, sz * wide);
      const c = up === 0 ? 0.72 : up < 1 ? 1.0 : 1.22;
      col.push(c, c, c);
    }
    if (fine) idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
    else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('gtBlade', new THREE.Float32BufferAttribute(across, 4));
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

export class GrassTufts {
  readonly group = new THREE.Group();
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
  private tile = { value: TILE };
  private nearTile = { value: NEAR_TILE };
  private ringTile = { value: RING_TILE };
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

  /**
   * `shade`: the ground's baked light (world/groundShade.ts); `grass`: the lawn's material; `fixed`: the roots of
   * the world that stands still (the house, the tiles): what of them lies on the ground keeps the tufts off.
   */
  constructor(shade: GroundShadeUniforms, private grass: THREE.Material, private fixed: () => THREE.Object3D[]) {
    // The patches and the leaves are made the first time a preset shows them (setQuality): a phone, which never
    // does, never holds their 78,000 places (some 2.5 MB).
    this.build = () => {
      const scattered = (one: THREE.BufferGeometry, count: number, kind: 'tuft' | 'leaf', seed: number, tile = this.tile, reach = this.reach, inner = { value: 0 }): THREE.Mesh => {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', one.getAttribute('position'));
        g.setAttribute('color', one.getAttribute('color'));
        if (one.getAttribute('gtBlade')) g.setAttribute('gtBlade', one.getAttribute('gtBlade'));
        g.setIndex(one.getIndex());
        const place = new Float32Array(count * 4);
        const make = new Float32Array(count * 4);
        const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        for (let i = 0; i < count; i++) {
          place.set([rnd() * tile.value, rnd() * tile.value, rnd() * Math.PI * 2, rnd()], i * 4);
          make.set([0.7 + 0.6 * rnd(), rnd(), rnd(), rnd()], i * 4);
        }
        g.setAttribute('gtPlace', new THREE.InstancedBufferAttribute(place, 4));
        g.setAttribute('gtMake', new THREE.InstancedBufferAttribute(make, 4));
        g.instanceCount = count;
        const mesh = new THREE.Mesh(g, this.material(shade, kind, tile, reach, inner));
        mesh.frustumCulled = false; // placed round the eye in the vertex shader
        mesh.userData.ignoreRay = true;
        mesh.userData.noAO = true;
        mesh.raycast = () => {};
        mesh.visible = false;
        this.group.add(mesh);
        return mesh;
      };
      if (OLD) this.mesh = scattered(oldTuft(), COUNT, 'tuft', 99);
      else {
        this.mesh = scattered(patch(FAR_BLADES, 0.7, 7), FAR_COUNT, 'tuft', 99);
        this.near = scattered(patch(NEAR_BLADES, 0.5, 31, true), NEAR_COUNT, 'tuft', 577, this.nearTile, this.nearReach);
        // Made the first time Ultra is chosen (setQuality): a phone, which never gets Ultra, never holds it.
        this.makeRing = () => {
          const ring = scattered(patch(16, 0.7, 7), RING_COUNT, 'tuft', 2027, this.ringTile, this.ringReach, this.ringInner);
          ring.name = 'grassRing'; // tools/dev: switched in one page for A/B
          return ring;
        };
      }
      this.leaves = scattered(leaf(), LEAVES, 'leaf', 4242);
    };
    reflectionSkips.objects.add(this.group);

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
    // 0.88); none on the rest (their `row` reads 0).
    this.coverPass = new THREE.ShaderMaterial({
      uniforms: { gtArea: this.area, gtBase: this.base, gtSize: this.size, gtHeights: { value: this.heights.texture } },
      vertexShader: head
        .replace('varying float vY;', 'varying float vY;\n      attribute vec4 row;\n      varying float vWood;')
        .replace('vY = w.y - gtBase;', 'vY = w.y - gtBase;\n        vWood = row.z * 127.0 > 71.5 ? 1.0 : row.z * 127.0 > 63.5 && row.w * 127.0 > 111.5 ? 0.5 : 0.0;'),
      fragmentShader: /* glsl */ `
        uniform sampler2D gtHeights;
        uniform float gtSize;
        varying float vY;
        varying float vWood;
        void main() {
          float over = vY - texture2D(gtHeights, gl_FragCoord.xy / gtSize).r;
          if (over > 0.5 || over < -0.5) discard;
          // Covered, how high over the relief (the highest of what lies there is kept: the depth test), and whether
          // it is the woods' floor (1) or a rough plot (0.5).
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
    this.camera.up.set(0, 0, -1);
  }

  private material(shade: GroundShadeUniforms, kind: 'tuft' | 'leaf', tile: { value: number }, reach: { value: number }, inner: { value: number }): THREE.MeshStandardMaterial {
    const tufts = kind === 'tuft';
    const blades = tufts && !OLD;
    const { centre, u, w, rail } = FC;
    // The lawn's own colour (its texture's mean times its tint), so the blades and the ground are one. Measured on
    // screen (14 Nov 2026), thin blades of that colour came out at about half the ground's brightness round them
    // (the ground's lighter patches and tussocks, GRASS in world/groundShade.ts, and the shading of the dense blades
    // by the ambient occlusion), so the blades take 1.8 times it (2.2 until 15 Dec 2026:
    // the lit tips then stood over the lawn as bright specks; 1.8 until 22 Dec 2026, when there were fewer, wider ones).
    const lawn = new THREE.Color(0.086, 0.104, 0.021).multiplyScalar(blades ? 1.55 : 1);
    const m = new THREE.MeshStandardMaterial({ color: tufts ? lawn : new THREE.Color(1, 1, 1), vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        grassWinter, gtBack: grassBacklight, gtArea: this.area, gtBase: this.base, gtReach: reach, gtInner: inner, gtTile: tile, gtSnow: this.snow,
        gtPitch: { value: new THREE.Vector2(centre[0], centre[1]) }, gtPitchU: { value: new THREE.Vector2(u[0], u[1]) },
        gtPitchW: { value: new THREE.Vector2(w[0], w[1]) }, gtRail: { value: new THREE.Vector4(rail.u0, rail.u1, rail.w0, rail.w1) },
        gtHeights: { value: this.heights.texture }, gtCover: { value: this.cover.texture },
        windTime: wind.time, windStrength: wind.strength, windDir: wind.dir, windSpeed: wind.speed,
        ugShade: shade.groundShade, ugShadeAll: shade.groundShadeAll, ugArea: shade.groundArea, ugAreaAll: shade.groundAreaAll,
        ugDusk: shade.groundContact, ugDuskAll: shade.groundContactAll, ugDuskK: shade.groundDuskK, ugDuskKAll: shade.groundDuskKAll,
      });
      Object.assign(shader.uniforms, washUniforms); // a helicopter's rotor wash (world/rotorWash.ts)
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec4 gtPlace;
          attribute vec4 gtMake;
          uniform vec3 gtArea;
          uniform float gtBase;
          uniform float gtReach;
          uniform float gtInner;
          uniform float gtTile;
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
          ${OLD && tufts ? '' : 'uniform float grassWinter;'}
          ${blades ? GRASS_LOOK_GLSL : ''}`,
        )
        // Lit as the ground is: every blade's normal straight up.
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace(
          '#include <begin_vertex>',
          `// The tuft's foot: its place in the square, at the copy of the square nearest the eye (a blade: its own
          // foot in the patch, so each blade stands on the relief and stops at the paving by itself).
          vec2 gtRoot = gtPlace.xy + gtTile * floor((cameraPosition.xz - gtPlace.xy) / gtTile + 0.5);
${blades ? '          gtRoot += gtTurn(gtBlade.xy, gtPlace.z);\n' : ''}
          float gtFar = distance(gtRoot, cameraPosition.xz);
          vec3 transformed = vec3(0.0);
          vGtLight = vec2(1.0);
          vGtTint = vec3(1.0);
          // Out of reach (more than half of the square's places): a point, before any reading or sums.
          if (gtFar < gtReach) {
          vec2 gtUv = (gtRoot - gtArea.xy) / gtArea.z * 0.5 + 0.5;
          vec4 gtGround = textureLod(gtHeights, gtUv, 0.0);
          float gtY = gtGround.r;
          vec4 gtOver = textureLod(gtCover, gtUv, 0.0);
          float gtCovered = gtOver.r;
${blades ? `          // Whether it may grow here is read a hand's width off its own foot, each blade another way: along a path's or a
          // road's edge the grass thins out over the paving and the paving's edge into the grass, instead of both
          // stopping on one line. Further over in places (a clump), hardly at all in others.
          float gtStray = fract(gtPlace.w * 53.7 + gtBlade.x * 7.1 + gtBlade.y * 3.3);
          float gtOverEdge = 0.1 + 0.34 * smoothstep(0.35, 0.75, gtNoise(gtRoot / 0.7 + 17.0));
          vec2 gtEdgeAt = gtRoot + vec2(cos(gtStray * 37.7), sin(gtStray * 37.7)) * gtOverEdge * fract(gtStray * 11.3);
          float gtEdge = textureLod(gtCover, (gtEdgeAt - gtArea.xy) / gtArea.z * 0.5 + 0.5, 0.0).r;
          float gtOnHard = step(0.5, gtCovered) * step(0.4, gtOver.g); // its foot on the paving itself (not over a drop)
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
${blades ? `          // A rough plot (world/fields.ts: half green, no crop declared): its tussocks and dead straw stand as blades,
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
          float gtClump = smoothstep(0.55, 0.75, gtNoise(gtRoot / 1.3));
          float gtTall = (gtShort + (0.30 - gtShort) * gtWild * gtWild * gtWild) * mix(1.0, mix(0.7, 1.6, gtClump), smoothstep(0.12, 0.5, gtWild))
            * (0.85 + 0.3 * gtMake.w) * mix(0.75, 1.0, gtSky) * (1.0 - smoothstep(0.05, 0.45, gtSnow));
          // On a rough plot: domed tussocks, tallest in their middle, short sparse stems between them.
          gtTall *= mix(1.0, mix(0.35, 1.15, smoothstep(0.38, 0.78, gtTuss)), gtRough);
          // No lawn is one height: clumps a hand or two across stand over their neighbours, worn places lie under them, less
          // so in a garden that is mown; and every blade is its own length.
          float gtTuft = gtNoise(gtRoot / 0.34 + 5.0) * 0.6 + gtNoise(gtRoot / 1.1 - 3.0) * 0.4;
          gtTall *= mix(1.0, mix(0.45, 1.75, smoothstep(0.28, 0.72, gtTuft)), mix(0.85, 0.45, gtMown) * (1.0 - gtRough)) * (0.7 + 0.6 * gtStray);
          // Along an edge no mower reaches it: it stands taller and hangs over.
          gtTall *= 1.0 + 0.9 * smoothstep(0.1, 0.6, abs(gtEdge - gtCovered)) * (1.0 - gtRough) * (1.0 - smoothstep(0.1, 0.4, gtWild));
          gtTall *= mix(1.0, 0.6, smoothstep(12.0, 26.0, gtFar)); // far off a tall clump is only a dark dot
          // The football pitch: its turf is in the ground (world/footballGround.ts), no blades inside the rail.
          vec2 gtQ = vec2(dot(gtRoot - gtPitch, gtPitchU), dot(gtRoot - gtPitch, gtPitchW));
          float gtInPitch = min(min(gtQ.x - gtRail.x, gtRail.y - gtQ.x), min(gtQ.y - gtRail.z, gtRail.w - gtQ.y));
          // Shown: on grass, inside the images, within reach (fewer further off, growing in at the edge), not on the
          // pitch. Up to the edge of what covers the ground: the blades hang over a paving's edge.
          float gtShow = max(1.0 - smoothstep(0.3, 0.75, gtEdge), gtRough) * step(0.9, gtGround.a)
            * step(max(abs(gtUv.x - 0.5), abs(gtUv.y - 0.5)), 0.49)
            * smoothstep(gtReach, gtReach * 0.6, gtFar)
            * (gtInner > 0.0 ? smoothstep(gtInner * 0.6, gtInner, gtFar) : 1.0) // Ultra's ring: in as the far ones go
            * step(gtPlace.w, mix(1.0, 0.3, smoothstep(gtReach * 0.25, gtReach * 0.9, gtFar)))
            * step(fract(gtPlace.w * 7.31), mix(0.6, 1.0, gtSky))
            * (1.0 - smoothstep(-0.25, 0.25, gtInPitch))
            * step(fract(gtStray * 5.7), mix(1.0, mix(0.35, 1.0, smoothstep(0.2, 0.55, gtTuft)), 1.0 - gtRough)) // thinner between the clumps
            * (1.0 - gtRough * step(gtTuss, 0.3 + 0.25 * fract(gtPlace.w * 3.7)));
          // Wider further off: a blade a pixel wide or less flickers, and fewer of them have to cover as much. Not by much: at
          // over twice its width a short blade was a grain of rice lying on the lawn (22 Dec 2026; more blades instead).
          float gtWide = (gtInner > 0.0 ? min(1.0 + gtFar / 8.0, 4.5) : min(0.85 + gtFar / 15.0, 2.6)) * mix(1.0, 0.62, smoothstep(0.15, 0.6, gtWild)); // long grass is finer than it looks
          transformed = vec3(0.0, position.y * gtTall, 0.0);
          transformed.xz = gtTurn(position.xz, gtPlace.z) * gtTall + gtTurn(gtBlade.zw, gtPlace.z) * gtWide;
          transformed *= gtShow;
          // The wind: the tips lean with it, each blade in its own time.
          float gtSway = sin(windTime * 2.1 + gtRoot.x * 0.9 + gtRoot.y * 0.7) * 0.5 + sin(windTime * 3.7 + gtRoot.x * 2.3) * 0.25;
          transformed.xz += windDir * gtSway * 0.35 * transformed.y * position.y * windStrength * windSpeed;
          // A helicopter's rotor wash: the blades lie flat outward, fluttering; straight under it, any way (world/rotorWash.ts).
          vec3 gtWash = washAt(gtRoot);
          transformed.xz += (gtWash.xy * 1.5 + gtTurn(vec2(0.8, 0.0), gtPlace.z) * gtWash.z) * transformed.y * position.y;
          transformed.y *= 1.0 - 0.6 * min(1.0, length(gtWash.xy) + 0.6 * gtWash.z) * position.y;
          transformed += vec3(gtRoot.x, gtY + gtBase + (gtOver.g - 0.5) * max(gtRough, gtOnHard), gtRoot.y);
          // Its colour: the ground's own, yellower or greener with the ground's slow variation, drier in rough grass,
          // each patch a little its own, lighter on a garden's light stripe as the ground is.
          vGtTint = mix(vec3(1.06, 1.0, 0.78), vec3(0.95, 1.02, 1.1), ${slowTone('gs')}) * mix(vec3(1.0), vec3(1.25, 1.12, 0.7), gtWild * gtMake.y)
            * (0.92 + 0.16 * gtMake.z) * mix(vec3(1.0), vec3(1.15, 1.13, 1.08), gtStripe);
          // As the ground under it (world/grassLook.ts), and less bright further off, where a blade is drawn wider.
          const vec3 gtLawn = vec3(0.086, 0.104, 0.021);
          vGtTint = grassLook(gtLawn * vGtTint, gtRoot, grassWinter, 1.0) / gtLawn * ${plotTone('gs', 'gtFar')} * mix(1.0, 0.72, smoothstep(4.0, 22.0, gtFar));
          // Each blade its own: most green, one in five or so old and straw-coloured (more in the winter, and in rough grass),
          // a clump yellower or bluer than the next. Further off, where a blade is a pixel, they draw together to the
          // lawn's own colour: single pale blades read as specks strewn evenly over it.
          {
            float gtNear = 1.0 - smoothstep(2.0, 11.0, gtFar);
            float gtLum = dot(gtLawn * vGtTint, vec3(0.2126, 0.7152, 0.0722));
            float gtDead = step(fract(gtStray * 17.9), mix(0.08, 0.2, grassWinter) + 0.25 * gtWild);
            vec3 gtOwn = mix(vGtTint * mix(vec3(0.9, 0.97, 1.12), vec3(1.14, 1.04, 0.8), gtNoise(gtRoot / 0.5 - 9.0)), gtLum * vec3(1.42, 1.1, 0.68) / gtLawn, gtDead * 0.7);
            gtOwn *= vec3(1.1, 1.04, 0.82); // in the shade the sky alone lights them, and they went slate-grey
            vGtTint = mix(vGtTint, gtOwn * (0.8 + 0.36 * fract(gtStray * 29.3)), 0.15 + 0.85 * gtNear);
            // Dark down between the blades, light at the tips; drawn together further off for the same reason.
            vGtTint *= mix(1.0, mix(0.55, 1.12, position.y), 0.2 + 0.8 * gtNear);
          }
          // A rough plot's own colours (world/fields.ts): olive blades and dead straw, more straw round a tussock's edge.
          if (gtRough > 0.5) vGtTint = mix(vec3(1.0, 1.25, 2.1), vec3(2.3, 1.68, 4.5), step(gtMake.y, 0.3 + 0.35 * smoothstep(0.75, 0.4, gtTuss)))
            * (0.82 + 0.36 * gtMake.z);
          // Pressed flat by a rotor's wash, the blades show their paler sides: a shimmering ring (world/rotorWash.ts).
          vGtTint *= 1.0 + 0.9 * min(1.0, length(gtWash.xy) + 0.3 * gtWash.z);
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
` : `          float gtInside = step(0.9, gtGround.a) * step(max(abs(gtUv.x - 0.5), abs(gtUv.y - 0.5)), 0.49);
          // Where leaves gather: the sky half hidden (under a crown, along a wall or a hedge), not fully (indoors).
          float gtGather = smoothstep(0.9, 0.5, gs.g) * smoothstep(0.1, 0.28, gs.g) * 0.95;
          // On the woods' floor, which has its litter of its own (world/forestFloor.ts): the freshest leaves on it,
          // fewer, in its colours, and few under the spruces.
          float gtWood = step(0.5, gtCovered) * step(0.75, gtOver.b);
          float gtSpruce = ${spruceShareGlsl('gtRoot')};
          gtGather = mix(gtGather, 0.4 * (1.0 - 0.85 * gtSpruce), gtWood);
          float gtShow = gtInside * step(gtPlace.w, gtGather) * smoothstep(gtReach, gtReach * 0.75, gtFar) * (1.0 - smoothstep(0.05, 0.3, gtSnow));
          float gtSize = (0.05 + 0.04 * gtMake.x) * gtShow;
          float gtC = cos(gtPlace.z), gtS = sin(gtPlace.z);
          transformed = vec3(position.x * gtC - position.z * gtS, position.y, position.x * gtS + position.z * gtC) * gtSize;
          // Flat on what is there, a little tipped, each a hair higher than the last so they don't fight.
          transformed.y += transformed.x * (gtMake.z - 0.5) * 0.5;
          float gtOn = gtCovered > 0.5 ? max(gtOver.g - 0.5, 0.0) : 0.0;
          transformed += vec3(gtRoot.x, gtY + gtBase + gtOn + 0.012 + 0.01 * gtMake.w, gtRoot.y);
          // A helicopter's rotor wash: the fallen leaves skitter outward and flip in the gusts (world/rotorWash.ts).
          vec3 gtWash = washAt(gtRoot);
          transformed.xz += gtWash.xy * (0.5 + 0.4 * gtMake.z);
          transformed.y += 0.04 * length(gtWash.xy) * (0.5 + 0.5 * sin(washTime * 13.0 + gtMake.w * 40.0));
          // Yellow, orange or brown.
          vGtTint = gtMake.y < 0.35 ? vec3(0.5, 0.34, 0.03) : gtMake.y < 0.65 ? vec3(0.42, 0.16, 0.025) : vec3(0.16, 0.085, 0.03);
          // By mid December they have lain for weeks: wet, brown, hardly one still yellow.
          vGtTint = mix(vGtTint, gtMake.y < 0.12 ? vec3(0.3, 0.2, 0.05) : gtMake.y < 0.5 ? vec3(0.15, 0.08, 0.035) : vec3(0.085, 0.052, 0.03), grassWinter * 0.9);
          // In a wood: copper beech, oak brown, ochre, the odd yellow birch leaf, old dark ones (the floor's own).
          if (gtWood > 0.5) vGtTint = gtMake.y < 0.3 ? vec3(0.19, 0.088, 0.042) : gtMake.y < 0.55 ? vec3(0.13, 0.08, 0.047)
            : gtMake.y < 0.75 ? vec3(0.19, 0.135, 0.062) : gtMake.y < 0.83 ? vec3(0.27, 0.2, 0.065) : vec3(0.09, 0.062, 0.044);
          vGtTint *= 0.8 + 0.4 * gtMake.z;`}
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
                * BRDF_Lambert(material.diffuseContribution) * vec3(1.25, 1.3, 0.55);
            }
          }
          #endif` : ''}
          reflectedLight.directDiffuse *= vGtLight.x;
          reflectedLight.indirectDiffuse *= vGtLight.y;
          reflectedLight.indirectSpecular *= vGtLight.y; // the sky's sheen too: along a wall the blades shone slate-grey over black ground`,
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
    // The places are scattered evenly: the first so many of them are a thinner lawn.
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = OLD ? pick(26000, 46000, COUNT) : pick(5000, 13000, FAR_COUNT);
    if (this.near) (this.near.geometry as THREE.InstancedBufferGeometry).instanceCount = pick(3400, 8500, NEAR_COUNT);
    if (on && quality === 'ultra' && !this.ring && this.makeRing) this.ring = this.makeRing();
    this.ringReach.value = quality === 'ultra' ? RING_REACH : 0;
    this.ringInner.value = this.reach.value;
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
    (this.leaves.geometry as THREE.InstancedBufferGeometry).instanceCount = quality === 'medium' ? 20000 : LEAVES;
    this.drawnAt.set(Infinity, 0, 0);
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
    });
    for (const root of this.fixed()) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.material !== this.grass) mesh.layers.enable(LAYER_COVER);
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
    // The water over it, at any depth.
    scene.overrideMaterial = this.waterPass;
    this.camera.layers.set(LAYER_WATER);
    renderer.render(scene, this.camera);
    scene.overrideMaterial = override;
    scene.background = background;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.autoClear = autoClear;
    renderer.setClearColor(color, alpha);
    renderer.setRenderTarget(target);
    this.mesh.visible = this.leaves.visible = shown;
    if (this.near) this.near.visible = shown;
    if (this.ring) this.ring.visible = ringShown;
  }
}
