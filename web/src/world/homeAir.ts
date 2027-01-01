import * as THREE from 'three';
import type { HomeHead } from './homeRoomsFile';
import { LAMP_TONE, lampTone } from './lampTone';
import { mustReplace } from './shaderText';

/**
 * The light in the air of a home's rooms (world/homeRooms.ts), for what has no light of its own worked out: whoever walks
 * there, and furniture that can be moved. A grid of points through the house, three heights a storey, each with the light from
 * six sides (tools/home_rooms.py probes): the lamps', the sky's, the flames' and what the sun on the floor throws back.
 *
 * `lightAt` reads it on the page, `lit` gives a material that reads it in its shader, by where each of its points is and which
 * way it faces. Both follow the day and the lamps with the rooms' own strengths.
 */

/** The strengths of the light now, the very objects the rooms' shaders read (cafeRoomsLook.ts) */
export interface Strengths {
  /** The lamps', the flames', the sun's bounce */
  gain: { value: THREE.Vector3 };
  day: { value: THREE.Color };
  /** How far those lamps are on that by day are not (1: every lamp) */
  evening: { value: number };
  /** What the eye makes of the lamps' colour (paler by day) */
  hue: { value: THREE.Color };
  /** How much of the sun shines in: nothing at night, when the scene's sun is the moon */
  sun: { value: number };
}

const FLAME = [1.72, 0.94, 0.34];
const BOUNCE = [1.1, 1.0, 0.86];
const WAYS = 6;

/** Where three works out the light of the sun (the clouds' shadow and more may follow it: world/cloudShadow.ts) */
const SUN = 'getDirectionalLightInfo( directionalLight, directLight );';

const PARS = /* glsl */ `
varying vec3 vHaAt; uniform float haSun;
uniform mediump sampler3D haLamps; uniform mediump sampler3D haDay;
uniform vec3 haAt; uniform vec4 haAxes; uniform vec4 haGrid; uniform vec3 haSize; uniform float haYs[ HA_YS ];
uniform vec4 haScale; uniform vec3 haGain; uniform vec3 haSky; uniform float haEvening; uniform vec3 haHue;
${LAMP_TONE}
vec3 haFrom( float way, vec3 at ) {
  vec3 p = vec3( ( at.xz + 0.5 ) / haSize.xz, ( way * haSize.y + at.y + 0.5 ) / ( 6.0 * haSize.y ) );
  vec4 a = texture( haLamps, p ), b = texture( haDay, p );
  a *= a; b *= b;
  return lampTone( haGain.x * haScale.x * mix( b.b, 1.0, haEvening ) * haHue * a.rgb ) + haSky * ( haScale.y * a.a ) + vec3( ${FLAME.join(', ')} ) * ( haGain.y * haScale.z * b.r ) + vec3( ${BOUNCE.map((v) => v.toFixed(2)).join(', ')} ) * ( haGain.z * haScale.w * b.g );
}
// The light that falls on a face at \`world\` looking along \`n\`.
vec3 haLight( vec3 world, vec3 n ) {
  vec3 w = world - haAt, m = vec3( dot( n.xz, haAxes.xy ), n.y, dot( n.xz, haAxes.zw ) ), q = m * m;
  float y = 0.0;
  for ( int i = 1; i < HA_YS; i ++ ) y += clamp( ( w.y - haYs[ i - 1 ] ) / ( haYs[ i ] - haYs[ i - 1 ] ), 0.0, 1.0 );
  vec3 at = vec3( clamp( ( dot( w.xz, haAxes.xy ) - haGrid.x ) * haGrid.z, 0.0, haSize.x - 1.0 ), y, clamp( ( dot( w.xz, haAxes.zw ) - haGrid.y ) * haGrid.w, 0.0, haSize.z - 1.0 ) );
  return q.x * haFrom( m.x > 0.0 ? 0.0 : 1.0, at ) + q.y * haFrom( m.y > 0.0 ? 2.0 : 3.0, at ) + q.z * haFrom( m.z > 0.0 ? 4.0 : 5.0, at );
}
`;

/** In place of the sky's and the hemisphere's light: the rooms' own. What a face mirrors is the light that comes from there. */
const LIGHT = /* glsl */ `
{
  vec3 n = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz, look = ( vec4( - geometryViewDir, 0.0 ) * viewMatrix ).xyz;
  iblIrradiance = vec3( 0.0 );
  irradiance = haLight( vHaAt, n );
  radiance = haLight( vHaAt, normalize( mix( reflect( look, n ), n, material.roughness * material.roughness ) ) ) * RECIPROCAL_PI;
}
`;

export class HomeAir {
  private readonly lamps: THREE.Data3DTexture;
  private readonly sky: THREE.Data3DTexture;
  private readonly uniforms: Record<string, { value: unknown }>;
  private readonly made = new WeakMap<THREE.Material, THREE.Material>();
  private readonly all = new Set<THREE.Material>();
  private readonly at = new THREE.Vector3();

  /** `bytes`: the file's volume; `corner`: where the rooms' own axes start, in the world. */
  constructor(private readonly head: HomeHead, private readonly bytes: Uint8Array<ArrayBuffer>, private readonly corner: THREE.Vector3, private readonly strengths: Strengths, private readonly key: string) {
    const { size: [nu, ny, nd], lo, step, ys, scale } = head.volume;
    const half = bytes.length / 2;
    const box = (from: number) => {
      const t = new THREE.Data3DTexture(bytes.subarray(from, from + half), nu, nd, ny * WAYS);
      t.format = THREE.RGBAFormat;
      t.type = THREE.UnsignedByteType;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      return t;
    };
    [this.lamps, this.sky] = [box(0), box(half)];
    this.uniforms = {
      haLamps: { value: this.lamps }, haDay: { value: this.sky }, haAt: { value: corner }, haAxes: { value: new THREE.Vector4(...head.u, ...head.d) },
      haGrid: { value: new THREE.Vector4(lo[0], lo[1], 1 / step[0], 1 / step[1]) }, haSize: { value: new THREE.Vector3(nu, ny, nd) }, haYs: { value: ys },
      haScale: { value: new THREE.Vector4(...scale) }, haGain: strengths.gain, haSky: strengths.day, haEvening: strengths.evening, haHue: strengths.hue, haSun: strengths.sun,
    };
  }

  /** The light at (x, y, z) in the world that falls on a face looking along `way`, or from all round without one; as the shaders take it (irradiance). */
  lightAt(x: number, y: number, z: number, out: THREE.Color, way?: THREE.Vector3): THREE.Color {
    const { size: [nu, ny, nd], lo, step, ys, scale } = this.head.volume;
    const { u, d } = this.head;
    const w = this.at.set(x, y, z).sub(this.corner);
    const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
    const p = [clamp((w.x * u[0] + w.z * u[1] - lo[0]) / step[0], nu - 1), 0, clamp((w.x * d[0] + w.z * d[1] - lo[1]) / step[1], nd - 1)];
    for (let i = 1; i < ny; i++) p[1] += clamp((w.y - ys[i - 1]) / (ys[i] - ys[i - 1]), 1);
    const m = way ? [way.x * u[0] + way.z * u[1], way.y, way.x * d[0] + way.z * d[1]] : null;
    const share = [0, 1, 2, 3, 4, 5].map((k) => {
      if (!m) return 1 / 6;
      const v = m[k >> 1];
      return v > 0 === ((k & 1) === 0) ? v * v : 0;
    });
    const n = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
    const half = this.bytes.length / 2;
    const sum = [0, 0, 0, 0, 0, 0, 0]; // the lamps' three, the sky, the flames, the sun's bounce, and how far the lamps there are on by day
    for (let c = 0; c < 8; c++) {
      const i = Math.min(n[0] + (c & 1), nu - 1), j = Math.min(n[1] + ((c >> 1) & 1), ny - 1), k = Math.min(n[2] + (c >> 2), nd - 1);
      const f = [p[0] - n[0], p[1] - n[1], p[2] - n[2]];
      const weight = (c & 1 ? f[0] : 1 - f[0]) * ((c >> 1) & 1 ? f[1] : 1 - f[1]) * (c >> 2 ? f[2] : 1 - f[2]);
      if (!weight) continue;
      for (let q = 0; q < WAYS; q++) {
        if (!share[q]) continue;
        const o = (((q * ny + j) * nd + k) * nu + i) * 4;
        for (let v = 0; v < 7; v++) {
          const b = this.bytes[v < 4 ? o + v : half + o + v - 4] / 255;
          sum[v] += b * b * weight * share[q];
        }
      }
    }
    const { gain: { value: g }, day: { value: s }, evening: { value: all }, hue: { value: h } } = this.strengths;
    const lamps = g.x * scale[0] * (sum[6] + (1 - sum[6]) * all);
    const own = lampTone([lamps * h.r * sum[0], lamps * h.g * sum[1], lamps * h.b * sum[2]]);
    const part = (i: number, sky: number) => own[i] + sky * scale[1] * sum[3] + g.y * scale[2] * sum[4] * FLAME[i] + g.z * scale[3] * sum[5] * BOUNCE[i];
    return out.setRGB(part(0, s.r), part(1, s.g), part(2, s.b), THREE.LinearSRGBColorSpace);
  }

  /** Whether a strip of light at `at` in the world is one of those the rooms' own light was worked out with: what it throws on its wall is there already. */
  hasStrip(at: THREE.Vector3): boolean {
    const w = this.at.copy(at).sub(this.corner);
    return (this.head.strips ?? []).some(([x, y, z]) => Math.hypot(w.x - x, w.y - y, w.z - z) < 0.1);
  }

  /**
   * `m` lit by the rooms: a copy, the same one for every use of it. The scene's own lights stay as `m` has them (the sun, with
   * its real shadows, as far as it shines into the rooms: the moon laid a hard blue edge over a sofa by the lamps; none in a
   * material made `sunless`, world/walkIn.ts). Thrown away with the rooms.
   */
  lit<T extends THREE.Material>(m: T): T {
    if (!(m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
    const was = this.made.get(m);
    if (was) return was as T;
    const s = m.clone();
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    s.onBeforeCompile = (shader, renderer) => {
      before.call(s, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHaAt;')
        .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 haP = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          haP = instanceMatrix * haP;
        #endif
        vHaAt = ( modelMatrix * haP ).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n#define HA_YS ${this.head.volume.ys.length}\n${PARS}`)
        .replace('#include <lights_fragment_begin>', () => mustReplace(THREE.ShaderChunk.lights_fragment_begin, SUN, `${SUN}\n\t\tdirectLight.color *= haSun;`, 'the sun in a home'))
        .replace('#include <lights_fragment_maps>', LIGHT);
    };
    s.customProgramCacheKey = () => `${key}|${this.key} air`;
    this.made.set(m, s);
    this.all.add(s);
    return s as T;
  }

  dispose(): void {
    for (const m of this.all) m.dispose();
    this.all.clear();
    this.lamps.dispose();
    this.sky.dispose();
  }
}
