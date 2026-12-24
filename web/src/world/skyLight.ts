import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { terrain, terrainTexture } from './terrain';
import { compileQuad } from './warmShaders';
import type { SkyGrid } from './skyLit';

/**
 * Light that knows what stands round it, on Medium and up. The sky's light and the light thrown back by the ground came
 * from all sides alike: a wall between two houses was as bright as one in an open field, and a shaded front across from
 * a sunny one got none of its warmth. It is what big open-world games spend most of their light on (a grid of measured
 * light round the player), and what sets a photo apart from a drawing.
 *
 * Each of the ground's bakes (world/groundShade.ts) hands over its picture of the heights seen from straight above, kept
 * here small with, for each spot, whether it is hard ground or grass and how much sun lies on it (`capture`). From those
 * a grid is worked out round the eye: SIZE cells of CELL metres, at LEVELS heights over the ground, closer together near
 * it. Each cell looks in DIRS directions over that field of heights as far as REACH metres and adds up, exactly,
 * - how much of the sky it sees and on which side (`sky`: what a wall, a hedge or a house takes away; a crown takes half);
 * - what the sun throws back at it from what it sees below that: the ground, dark in a shadow, and the walls that stand in
 *   the sun, which a low winter sun lights three times as strongly as the ground (`sunny`).
 * Both as four numbers, light from all round and its three directions (spherical harmonics), so a surface asks for its own
 * side: a wall is not lit by what lies behind it.
 *
 * A surface that reads it (world/skyLit.ts) weighs the sky's light by the share it sees, and gets the light thrown back in place of
 * the same beige glow from below. All against an open field, where nothing changes: the moods' tuning (world/weather.ts)
 * holds. The light thrown back grows with the sun's share of the day's light, so clouds and the night have none of it.
 *
 * The grid lies on the world's own metres, so when it moves along with the eye (every MOVE metres, one level a frame, the
 * old one read until the new one is whole) every cell in both is the same to the last digit and nothing is seen to
 * change; its outer metres fade into the open field. About 21 MB of graphics memory for the heights and 8 for the two
 * grids. Two texture reads a pixel. Low and phones have none of it.
 */
const SIZE = 256;
const CELL = 1.75;
const LEVELS = 8;
/** m over the ground: the highest level lies a little under it, the others as squares of their number (denser near the ground) */
const TOP = 18;
const DIRS = 16;
const STEPS = 14;
/** m: the grid moves when the eye is this far from its middle */
const MOVE = 56;
/** The kept heights' lowest (m, the game's own) and their range */
const BASE = -16;
const RANGE = 80;
/** m: how much higher than what stands solid a crown can be kept */
const CROWNS = 40;

/** How bright grass, hard ground and walls throw the light back, against ground as it is on average (0.14 of the light) */
const GRASS = 0.65;
const HARD = 1.5;
const WALL = 2.0;

const neutral3 = (r: number, g: number, b: number, a: number) => {
  const t = new THREE.Data3DTexture(new Uint8Array([r, g, b, a]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
};
// An open field: half of all directions is sky, all of it above.
const OPEN_SKY = neutral3(255, 128, 191, 128);
const OPEN_SUN = neutral3(32, 128, 104, 128);

/** Shared by every material that reads the grid: uniforms only, nothing compiles again when it moves. */
const U = {
  slSky: { value: OPEN_SKY as THREE.Data3DTexture },
  slSunny: { value: OPEN_SUN as THREE.Data3DTexture },
  /** The grid's corner x, z, one over its width, and whether it is read at all */
  slGrid: { value: new THREE.Vector4(0, 0, 1, 0) },
  slRelief: { value: null as THREE.Texture | null },
  /** The relief's first point x, z, one over its step, and the ground's own height */
  slGround: { value: new THREE.Vector4(terrain.x0, terrain.z0, 1 / terrain.step, 0) },
  slReliefSize: { value: new THREE.Vector2(terrain.nx, terrain.nz) },
  /** The sun's share of the light on open ground */
  slShare: { value: 0 },
};

const PARS = /* glsl */ `
#ifdef SKY_LIGHT
uniform mediump sampler3D slSky;
uniform mediump sampler3D slSunny;
uniform vec4 slGrid;
uniform float slShare;
varying vec3 vSlAt; // x, z, and the height over the ground
vec3 slWorldN;
vec4 slSkyAt, slSunAt;
/** What this pixel sees of the sky (each direction's share), what the sun throws back at it: looked up once. */
void slLook( const in vec3 normal, const in mat4 view ) {
  slWorldN = normal * mat3( view );
  // A step out of its own surface, so a wall reads the cells before it and not those in the house.
  vec3 at = vSlAt + slWorldN.xzy * ${(CELL * 0.5).toFixed(3)};
  vec2 uv = ( at.xy - slGrid.xy ) * slGrid.z;
  vec2 edge = abs( uv - 0.5 );
  float whole = slGrid.w * smoothstep( 0.5, 0.42, max( edge.x, edge.y ) );
  slSkyAt = vec4( 0.5, 0.0, 0.75, 0.0 );
  slSunAt = vec4( 0.5, 0.0, -0.75, 0.0 );
  if ( whole <= 0.0 ) return;
  vec3 q = vec3( uv, sqrt( clamp( at.z / ${TOP.toFixed(1)}, 0.0, 1.0 ) ) );
  slSkyAt = mix( slSkyAt, texture( slSky, q ) * vec4( 0.5, 1.5059, 1.5059, 1.5059 ) - vec4( 0.0, 0.7559, 0.7559, 0.7559 ), whole );
  slSunAt = mix( slSunAt, texture( slSunny, q ) * vec4( 4.0, 8.0314, 8.0314, 8.0314 ) - vec4( 0.0, 4.0314, 4.0314, 4.0314 ), whole );
}
/** The share of the sky's light a surface turned this way gets, 0 to 1: an open field gives half and half its rise. */
float slSkySeen() { return clamp( slSkyAt.x + 0.6667 * dot( slSkyAt.yzw, slWorldN ), 0.0, 1.0 ); }
/** That against the same surface in an open field. */
float slSkyShare() { return min( ( slSkySeen() + 0.08 ) / ( 0.58 + 0.5 * slWorldN.y ), 1.0 ); }
/** The hemisphere's light: its sky as far as it is seen, its ground as bright as what lies there. */
vec3 slHemi( const in vec3 skyColour, const in vec3 groundColour ) {
  float seen = slSkySeen();
  float sunny = max( slSunAt.x + 0.6667 * dot( slSunAt.yzw, slWorldN ), 0.0 );
  float dull = ( 1.0 - seen ) * min( 2.0 * slSkyAt.x, 1.0 );
  // Off walls it is warmer than off the ground: the less of it comes from below.
  float side = clamp( 1.0 + slSunAt.z / max( 1.5 * slSunAt.x, 0.05 ), 0.0, 1.0 );
  vec3 back = mix( vec3( 1.0 ), vec3( 1.16, 0.97, 0.84 ), side );
  return skyColour * seen + groundColour * ( slShare * sunny * back + ( 1.0 - slShare ) * dull );
}
/** How much of what a rough surface mirrors is sky and not a house in between. */
float slShine( const in vec3 viewDir, const in vec3 normal, const in mat4 view ) {
  vec3 r = reflect( - viewDir, normal ) * mat3( view );
  return clamp( ( slSkyAt.x + dot( slSkyAt.yzw, r ) + 0.15 ) / max( 0.65 + 0.75 * r.y, 0.15 ), 0.15, 1.0 );
}
#endif
`;

let chunksIn = false;
/** The light's chunks: the hemisphere's light, the sky photo's and its reflection, by the grid where a material asks (SKY_LIGHT). */
function patchChunks(): void {
  if (chunksIn) return;
  chunksIn = true;
  const chunk = THREE.ShaderChunk;
  const hemi = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );';
  const ibl = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
  const shine = 'radiance += iblRadiance;';
  const first = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';
  if (!chunk.lights_fragment_begin.includes(hemi) || !chunk.lights_fragment_begin.includes(first) || !chunk.lights_fragment_maps.includes(ibl) || !chunk.lights_fragment_maps.includes(shine)) {
    console.warn('skyLight: three.js light chunks changed; the sky lights everything alike');
    return;
  }
  chunk.lights_pars_begin = `${chunk.lights_pars_begin}\n${PARS}`;
  chunk.lights_fragment_begin = chunk.lights_fragment_begin
    .replace(first, `${first}\n\t#ifdef SKY_LIGHT\n\t\tslLook( geometryNormal, viewMatrix );\n\t#endif`)
    .replace(hemi, `#ifdef SKY_LIGHT\n\t\t\tirradiance += slHemi( hemisphereLights[ i ].skyColor, hemisphereLights[ i ].groundColor );\n\t\t\t#else\n\t\t\t${hemi}\n\t\t\t#endif`);
  chunk.lights_fragment_maps = chunk.lights_fragment_maps
    .replace(ibl, `${ibl}\n\t\t\t#ifdef SKY_LIGHT\n\t\t\t\tiblIrradiance *= slSkyShare();\n\t\t\t#endif`)
    .replace(shine, `${shine}\n\t#ifdef SKY_LIGHT\n\t\tradiance *= slShine( geometryViewDir, geometryNormal, viewMatrix );\n\t#endif`);
}

const patched = new WeakSet<THREE.Material>();
const lit = new Set<THREE.Material>();
let on = false;

/** Let a material's sky light come from the grid (while the preset has it). Patched once. */
function patch(m: THREE.Material): void {
  if (patched.has(m)) return;
  patchChunks();
  patched.add(m);
  lit.add(m);
  m.addEventListener('dispose', () => lit.delete(m));
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
#ifdef SKY_LIGHT
uniform sampler2D slRelief;
uniform vec4 slGround;
uniform vec2 slReliefSize;
varying vec3 vSlAt;
#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef SKY_LIGHT
  vec4 slAt = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    slAt = batchingMatrix * slAt;
  #endif
  #ifdef USE_INSTANCING
    slAt = instanceMatrix * slAt;
  #endif
  slAt = modelMatrix * slAt;
  vSlAt = vec3( slAt.xz, slAt.y - slGround.w - textureLod( slRelief, ( ( slAt.xz - slGround.xy ) * slGround.z + 0.5 ) / slReliefSize, 0.0 ).r );
#endif`);
  };
  m.customProgramCacheKey = () => `${key()}|skyLit`;
  if (on) m.defines = { ...m.defines, SKY_LIGHT: '' };
  m.needsUpdate = true;
}

interface Heights {
  centre: THREE.Vector2;
  half: number;
  /** Red and green the solid things' height, blue how much higher everything stands (crowns), alpha 16 steps of hard ground and 16 of sun (HEIGHTS below) */
  picture: THREE.WebGLRenderTarget;
}

interface Grid {
  target: THREE.WebGL3DRenderTarget;
  corner: THREE.Vector2;
}

const QUAD_VERTEX = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** From a ground bake's pictures from above to the kept one. */
const HEIGHTS = /* glsl */ `
uniform sampler2D topDepth;
uniform sampler2D solidDepth;
uniform sampler2D cover;
uniform sampler2D shade; // the finished ground shading: how much sun lies here (r)
uniform mat4 topMatrix;
uniform vec2 topRange;
uniform vec3 area;
uniform float tap;
uniform sampler2D relief;
uniform vec4 reliefAt; // the first point x, z, one over the step, the ground's own height
uniform vec2 reliefSize;
in vec2 vUv;
out highp vec4 kept;
vec2 at(vec2 xz) {
  vec4 q = topMatrix * vec4(xz.x, 0.0, xz.y, 1.0);
  return q.xy * 0.5 + 0.5;
}
void main() {
  vec2 xz = area.xy + (vUv * 2.0 - 1.0) * area.z;
  vec2 h = vec2(0.0);
  float hard = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 uv = at(xz + vec2(i == 1 || i == 3 ? tap : -tap, i >= 2 ? tap : -tap));
    h += topRange.x - vec2(texture(topDepth, uv).r, texture(solidDepth, uv).r) * topRange.y;
    vec4 c = texture(cover, uv);
    hard += step(0.3, c.g) * (1.0 - step(0.5, c.r));
  }
  h *= 0.25;
  hard *= 0.25;
  float sun = clamp(texture(shade, vUv).r, 0.0, 1.0);
  // A roof: neither grass nor road, and in the sun as roofs mostly are (the shading knows only the ground under it).
  if (h.y - reliefAt.w - textureLod(relief, ((xz - reliefAt.xy) * reliefAt.z + 0.5) / reliefSize, 0.0).r > 1.0) {
    hard = 0.3;
    sun = 0.6;
  }
  float solid = floor(clamp((h.y - ${BASE.toFixed(1)}) / ${RANGE.toFixed(1)}, 0.0, 1.0) * 65535.0 + 0.5);
  float high = floor(solid / 256.0);
  kept = vec4(high / 255.0, (solid - high * 256.0) / 255.0, clamp((h.x - h.y) / ${CROWNS.toFixed(1)}, 0.0, 1.0), (floor(hard * 15.0 + 0.5) * 16.0 + floor(sun * 15.0 + 0.5)) / 255.0);
}`;

/** One level of the grid: every cell looks round over the heights. */
const GATHER = /* glsl */ `
uniform highp sampler2D fine;
uniform highp sampler2D coarse;
uniform vec3 fineArea; // its middle x, z, half width
uniform vec3 coarseArea;
uniform sampler2D relief;
uniform vec4 reliefAt; // the first point x, z, one over the step, the ground's own height
uniform vec2 reliefSize;
uniform vec4 grid; // the corner x, z, the cell, this level's height over the ground
uniform vec3 toSun; // along the ground towards the sun (x, z), and how much more than level ground a wall that faces it gets
layout(location = 0) out highp vec4 oSky;
layout(location = 1) out highp vec4 oSun;

/** Everything's height, the solid things', how hard the ground is, the sun on it. */
vec4 look(vec2 xz) {
  vec2 a = abs(xz - fineArea.xy);
  vec4 t = max(a.x, a.y) < fineArea.z ? textureLod(fine, (xz - fineArea.xy) / fineArea.z * 0.5 + 0.5, 0.0) : textureLod(coarse, (xz - coarseArea.xy) / coarseArea.z * 0.5 + 0.5, 0.0);
  float solid = (floor(t.r * 255.0 + 0.5) * 256.0 + floor(t.g * 255.0 + 0.5)) / 65535.0 * ${RANGE.toFixed(1)} + ${BASE.toFixed(1)};
  float both = floor(t.a * 255.0 + 0.5);
  float hard = floor(both / 16.0);
  return vec4(solid + t.b * ${CROWNS.toFixed(1)}, solid, hard / 15.0, (both - hard * 16.0) / 15.0);
}
float reliefOf(vec2 xz) {
  return reliefAt.w + textureLod(relief, ((xz - reliefAt.xy) * reliefAt.z + 0.5) / reliefSize, 0.0).r;
}
/** The sky above a height (the sine of its angle), added up over the angles: from all round, along the ground, from above. */
vec3 skyOver(float s) {
  s = clamp(s, 0.0, 1.0);
  return vec3(1.0 - s, 0.785398 - 0.5 * (asin(s) + s * sqrt(1.0 - s * s)), 0.5 * (1.0 - s * s));
}
/** The same for a band between two angles, as light from it. */
vec3 upTo(float s) {
  s = clamp(s, -1.0, 1.0);
  return vec3(s, 0.5 * (asin(s) + s * sqrt(1.0 - s * s)), 0.5 * s * s);
}
void main() {
  vec2 xz = grid.xy + gl_FragCoord.xy * grid.z;
  float y = reliefOf(xz) + grid.w;
  // In a house or a hedge: what the nearest open spot sees, beside it or over it, so nothing dark leaks out through its
  // wall or its roof.
  float up = look(xz).g + 0.15 - y;
  if (up > 0.45) {
    vec2 to = vec2(0.0);
    for (int r = 1; r <= 5; r++) {
      float out_ = float(r) * 0.8;
      if (out_ > up) break;
      for (int k = 0; k < 8 && to == vec2(0.0); k++) {
        float a = float(k) * 0.785398;
        vec2 way = vec2(cos(a), sin(a)) * out_;
        if (look(xz + way).g <= y) to = way;
      }
      if (to != vec2(0.0)) break;
    }
    if (to == vec2(0.0)) y += up;
    xz += to;
  }
  vec4 sky = vec4(0.0);
  vec4 sun = vec4(0.0);
  for (int k = 0; k < ${DIRS}; k++) {
    float a = (float(k) + 0.5) * ${((2 * Math.PI) / DIRS).toFixed(6)};
    vec2 dir = vec2(cos(a), sin(a));
    float solid = -1.0; // the sine of the highest angle so far that something solid reaches
    float any = -1.0; // and anything, crowns too
    vec3 below = upTo(-1.0);
    float t = 0.8;
    vec4 before = look(xz);
    before.x = min(before.x, y);
    before.y = min(before.y, y);
    float wallSun = max(-dot(dir, toSun.xy), 0.0) * toSun.z;
    for (int j = 0; j < ${STEPS}; j++) {
      vec4 h = look(xz + dir * t);
      float over = h.y - y;
      float s = over * inversesqrt(t * t + over * over);
      if (s > solid) {
        // What fills the view from the last height to this one: a wall that stands up, or ground (a roof) seen from over it.
        float rise = h.y - before.y;
        vec3 here = upTo(s);
        float wall = smoothstep(0.8, 1.6, rise);
        float back = mix(mix(${GRASS.toFixed(2)}, ${HARD.toFixed(2)}, h.z) * h.w, ${WALL.toFixed(2)} * wallSun * mix(0.3, 1.0, before.w), wall);
        vec3 band = (here - below) * back;
        sun += vec4(band.x, band.y * dir.x, band.z, band.y * dir.y);
        solid = s;
        below = here;
      }
      over = h.x - y;
      any = max(any, over * inversesqrt(t * t + over * over));
      before = h;
      t += min(0.35 + t * 0.4, 5.0);
    }
    // Far ground up to the horizon, in the sun as most of it is.
    if (solid < 0.0) {
      vec3 band = (upTo(0.0) - below) * 0.85;
      sun += vec4(band.x, band.y * dir.x, band.z, band.y * dir.y);
    }
    vec3 free = skyOver(max(any, solid));
    vec3 seen = free + (skyOver(solid) - free) * 0.6; // half bare crowns
    sky += vec4(seen.x, seen.y * dir.x, seen.z, seen.y * dir.y);
  }
  // Light from all round and its directions: (1/4pi) and (3/4pi) of what was added up over 2pi / DIRS each.
  sky *= vec4(1.0, 3.0, 3.0, 3.0) * ${(1 / (2 * DIRS)).toFixed(6)};
  sun *= vec4(1.0, 3.0, 3.0, 3.0) * ${(1 / (2 * DIRS)).toFixed(6)};
  oSky = vec4(sky.x * 2.0, (sky.yzw + 0.7559) / 1.5059);
  oSun = vec4(sun.x * 0.25, (sun.yzw + 4.0314) / 8.0314);
}`;

function quad(fragmentShader: string, uniforms: string[]): FullScreenQuad {
  return new FullScreenQuad(new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: QUAD_VERTEX, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: Object.fromEntries(uniforms.map((n) => [n, { value: null as unknown }])),
  }));
}
function set(q: FullScreenQuad, values: Record<string, unknown>): void {
  const u = (q.material as THREE.ShaderMaterial).uniforms;
  for (const [k, v] of Object.entries(values)) u[k].value = v;
}

class SkyLight implements SkyGrid {
  /** What every material reads (for the checks) */
  readonly uniforms = U;
  private areas: Heights[] = [];
  private whole: Heights | null = null;
  private grids: Grid[] = [];
  /** The grid being worked out and how many of its levels are done */
  private job: { grid: Grid; level: number; fine: Heights } | null = null;
  private read: Grid | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private noon = new THREE.Vector3(0, 1, 0);
  /** The way to the sun the grid is worked out for, and how far it was down (0 noon, 1 dusk) */
  private sun = new THREE.Vector3(0, 1, 0);
  private low = 0;
  private heights: FullScreenQuad | null = null;
  private gather: FullScreenQuad | null = null;
  private showing = true;

  /** Off: the sky lights everything alike again (for comparing). */
  set enabled(yes: boolean) {
    this.showing = yes;
    U.slGrid.value.w = yes && this.read ? 1 : 0;
  }
  get enabled(): boolean {
    return this.showing;
  }

  /** Graphics memory (MB), for the checks. */
  get megabytes(): number {
    const kept = [...this.areas, ...(this.whole ? [this.whole] : [])].reduce((t, a) => t + a.picture.width ** 2 * 4, 0);
    return (kept + this.grids.length * SIZE * SIZE * LEVELS * 8) / 1048576;
  }

  patch(m: THREE.Material): void {
    patch(m);
  }

  /** With the preset: on Medium and up. The materials compile again when it changes. */
  setOn(wanted: boolean): void {
    if (wanted === on) return;
    on = wanted;
    for (const m of lit) {
      if (on) m.defines = { ...m.defines, SKY_LIGHT: '' };
      else delete m.defines?.SKY_LIGHT;
      m.needsUpdate = true;
    }
  }

  /** Its shaders built ahead (world/groundShade.ts warm). */
  warm(renderer: THREE.WebGLRenderer): void {
    compileQuad(renderer, this.heightsPass().material as THREE.Material);
    compileQuad(renderer, this.gatherPass().material as THREE.Material);
  }
  private heightsPass(): FullScreenQuad {
    return (this.heights ??= quad(HEIGHTS, ['topDepth', 'solidDepth', 'cover', 'shade', 'topMatrix', 'topRange', 'area', 'tap', 'relief', 'reliefAt', 'reliefSize']));
  }
  private gatherPass(): FullScreenQuad {
    return (this.gather ??= quad(GATHER, ['fine', 'coarse', 'fineArea', 'coarseArea', 'relief', 'reliefAt', 'reliefSize', 'grid', 'toSun']));
  }

  /** A ground bake's pictures from above, while they still exist: made into the one kept here. Baked again, an area replaces itself. */
  capture(renderer: THREE.WebGLRenderer, from: { topDepth: THREE.Texture; solidDepth: THREE.Texture; cover: THREE.Texture; shade: THREE.Texture }, topCam: THREE.OrthographicCamera,
    centre: THREE.Vector3, half: number, size: number, ground: number, noon: THREE.Vector3): void {
    this.renderer = renderer;
    this.noon.copy(noon).normalize();
    U.slGround.value.w = ground;
    U.slRelief.value ??= terrainTexture();
    const whole = half > 900;
    const n = size / 2;
    const picture = new THREE.WebGLRenderTarget(n, n, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    const pass = this.heightsPass();
    set(pass, {
      ...from,
      topMatrix: new THREE.Matrix4().multiplyMatrices(topCam.projectionMatrix, topCam.matrixWorldInverse),
      topRange: new THREE.Vector2(topCam.position.y - topCam.near, topCam.far - topCam.near),
      area: new THREE.Vector3(centre.x, centre.z, half),
      tap: half / n / 2,
      relief: U.slRelief.value,
      reliefAt: U.slGround.value,
      reliefSize: U.slReliefSize.value,
    });
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(picture);
    pass.render(renderer);
    renderer.setRenderTarget(before);
    set(pass, { topDepth: null, solidDepth: null, cover: null, shade: null });
    const made: Heights = { centre: new THREE.Vector2(centre.x, centre.z), half, picture };
    this.job = null; // begun with the old heights
    if (whole) {
      this.whole?.picture.dispose();
      this.whole = made;
    } else {
      const old = this.areas.findIndex((a) => a.half === half && a.centre.distanceTo(made.centre) < 1);
      if (old >= 0) this.areas.splice(old, 1)[0].picture.dispose();
      this.areas.push(made);
    }
    this.stale = true;
  }
  /** New heights came in since the grid was worked out */
  private stale = false;

  /**
   * Each frame (world/groundShade.ts follow): one level of a grid on its way, and a new one when the eye has moved on or
   * the sun has sunk a good deal. After a jump out of the grid four levels a frame: nothing round the eye is known then.
   */
  follow(eye: THREE.Vector3, share: number, low: number, dusk: THREE.Vector3): void {
    U.slShare.value = share;
    if (!on || !this.renderer || !(this.whole ?? this.areas[0])) return;
    const from = this.read ? Math.max(Math.abs(eye.x - this.read.corner.x - (SIZE * CELL) / 2), Math.abs(eye.z - this.read.corner.y - (SIZE * CELL) / 2)) : Infinity;
    if (!this.job) {
      if (!this.stale && from < MOVE && Math.abs(low - this.low) < 0.12) return;
      this.low = low;
      this.sun.copy(this.noon);
      if (low > 0 && dusk.lengthSq() > 0) this.sun.lerp(dusk.clone().normalize(), low).normalize();
      this.start(eye);
    }
    for (let i = from > (SIZE * CELL) / 3 ? 4 : 1; i > 0 && this.job; i--) this.level();
  }

  private start(eye: THREE.Vector3): void {
    const margin = (a: Heights) => a.half - Math.max(Math.abs(eye.x - a.centre.x), Math.abs(eye.z - a.centre.y));
    const fine = this.areas.reduce<Heights | null>((best, a) => (margin(a) > (best ? margin(best) : 0) ? a : best), null) ?? this.whole ?? this.areas[0];
    let grid = this.grids.find((g) => g !== this.read);
    if (!grid) {
      const target = new THREE.WebGL3DRenderTarget(SIZE, SIZE, LEVELS, { depthBuffer: false, generateMipmaps: false });
      target.textures = [0, 1].map(() => {
        const t = new THREE.Data3DTexture(null, SIZE, SIZE, LEVELS);
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.isRenderTargetTexture = true;
        return t;
      });
      grid = { target, corner: new THREE.Vector2() };
      this.grids.push(grid);
    }
    const snap = (v: number) => (Math.round(v / CELL) - SIZE / 2) * CELL;
    grid.corner.set(snap(eye.x), snap(eye.z));
    this.job = { grid, level: 0, fine };
    this.stale = false;
  }

  /** One level of the grid; after the last it is the one that is read. */
  private level(): void {
    const { grid, level, fine } = this.job!;
    const renderer = this.renderer!;
    const pass = this.gatherPass();
    const coarse = this.whole ?? fine;
    const across = Math.hypot(this.sun.x, this.sun.z) || 1;
    set(pass, {
      fine: fine.picture.texture,
      coarse: coarse.picture.texture,
      fineArea: new THREE.Vector3(fine.centre.x, fine.centre.y, fine.half),
      coarseArea: new THREE.Vector3(coarse.centre.x, coarse.centre.y, coarse.half),
      relief: U.slRelief.value,
      reliefAt: U.slGround.value,
      reliefSize: U.slReliefSize.value,
      grid: new THREE.Vector4(grid.corner.x, grid.corner.y, CELL, TOP * ((level + 0.5) / LEVELS) ** 2),
      toSun: new THREE.Vector3(this.sun.x / across, this.sun.z / across, Math.min(across / Math.max(this.sun.y, 0.05), 4)),
    });
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(grid.target, level);
    pass.render(renderer);
    renderer.setRenderTarget(before);
    this.job!.level++;
    if (this.job!.level < LEVELS) return;
    this.job = null;
    this.read = grid;
    U.slSky.value = grid.target.textures[0] as THREE.Data3DTexture;
    U.slSunny.value = grid.target.textures[1] as THREE.Data3DTexture;
    U.slGrid.value.set(grid.corner.x, grid.corner.y, 1 / (SIZE * CELL), this.showing ? 1 : 0);
  }
}

export const skyLight = new SkyLight();
