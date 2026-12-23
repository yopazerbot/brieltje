import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { mood } from './world/mood';
import { compileQuad } from './world/warmShaders';

/**
 * Light in the air, High and Ultra on a computer (src/volumeLightPass.ts loads this chunk; Yoshi, 5 Dec 2026: "I want
 * it to be a really good looking game"). Two things big games do on their highest settings, in a form that fits WebGL2
 * (no compute shaders, so no froxel grid as Frostbite's):
 *
 * - **Mist over the ground.** A thin layer, thickest at the ground and gone a few metres up (an exponential height
 *   fog, worked out exactly along each pixel's line of sight from the depth: no steps, one pass). Thicker with the sun
 *   low (morning and evening), in grey weather and in the rain; faint at noon. Its light is the haze's colour (the
 *   scene's fog, which the weather sets) plus the sun's, scattered forwards (Henyey-Greenstein): looking towards the
 *   sun the mist glows, with the sun behind you it stays grey.
 * - **Shafts of sunlight** past roofs, trees and the church tower (GPU Gems 3, ch. 13: a radial blur of the bright sky
 *   round the sun towards the sun's place on screen), at a quarter of the resolution: three blurs of 12 reads each
 *   (16 on Ultra). Only with the sun on or near the screen, and out in the sun: none in grey weather or at night.
 *
 * Before the glow and the output pass (src/bloom.ts, src/grade.ts), on the scene's light before the exposure. What it
 * writes is capped well under the half floats' end (65504) and a NaN is dropped (AGENTS.md: an iPhone stores an
 * overflow as infinity), though phones never run it.
 */

/** Mist at the ground per metre (its density) by day with the sun high, with the sun low, in grey weather, wet, at night. */
const MIST = { noon: 0.00015, low: 0.0006, overcast: 0.0004, wet: 0.0005, night: 0.0004 };
/** Metres over which the mist thins to a third, going up. */
const MIST_HEIGHT = 7;
/** The ground's height the mist is measured from (the model's flat ground). */
const GROUND = 0;
/** How strongly the mist scatters the sun forwards (Henyey-Greenstein g), and how much of the sun it takes. */
const PHASE_G = 0.6;
const MIST_SUN = 0.1;
/** The shafts' strength, and how wide round the sun the sky feeds them (a cosine: about 15°). */
const SHAFTS = 0.14;
const SHAFT_CONE = 0.965;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** The world's direction through a pixel, and its distance, from the depth. */
const VIEW = /* glsl */ `
uniform mat4 projInv;
uniform mat4 camWorld;
vec3 viewAt(vec2 uv, float depth) {
  vec4 p = projInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}`;

/** The bright sky round the sun, where nothing stands before it, at a quarter of the resolution. */
const MASK = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec3 sunDir;
uniform float exposure;
varying vec2 vUv;
${VIEW}
void main() {
  float depth = texture2D(tDepth, vUv).x;
  if (depth < 0.99999) { gl_FragColor = vec4(0.0); return; }
  vec3 dir = normalize(mat3(camWorld) * viewAt(vUv, 1.0));
  float near = smoothstep(${SHAFT_CONE.toFixed(3)}, 1.0, dot(dir, sunDir));
  vec3 sky = texture2D(tScene, vUv).rgb;
  if (sky.r != sky.r || sky.g != sky.g || sky.b != sky.b) sky = vec3(0.0);
  // As the eye sees it, capped: the sun's disc in the photo would otherwise drown the rest.
  sky = min(sky * exposure, vec3(2.0)) / max(exposure, 1e-4);
  gl_FragColor = vec4(sky * near * near, 1.0);
}`;

/** One radial blur towards the sun's place on screen. */
const BLUR = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 sunUv;
uniform float stepLength;
varying vec2 vUv;
const int SAMPLES = SAMPLE_COUNT;
void main() {
  vec2 delta = (sunUv - vUv) * stepLength / float(SAMPLES);
  vec2 uv = vUv;
  vec3 sum = vec3(0.0);
  float weight = 1.0;
  float total = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    sum += texture2D(tSource, uv).rgb * weight;
    total += weight;
    weight *= 0.96;
    uv += delta;
  }
  gl_FragColor = vec4(sum / total, 1.0);
}`;

/** The picture with the mist laid over it and the shafts added. */
const COMPOSE = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tShafts;
uniform vec3 sunDir;
uniform vec3 sunLight;
uniform vec3 mistLight;
uniform float mistDensity;
uniform float shafts;
varying vec2 vUv;
${VIEW}
float heightTerm(float y) {
  return exp(-(max(y, ${(GROUND - 10).toFixed(1)}) - ${GROUND.toFixed(1)}) / ${MIST_HEIGHT.toFixed(1)});
}
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  if (c.r != c.r || c.g != c.g || c.b != c.b) c = vec3(0.0);
  float depth = texture2D(tDepth, vUv).x;
  vec3 view = viewAt(vUv, depth);
  bool sky = depth >= 0.99999;
  float dist = sky ? 1200.0 : length(view);
  vec3 dir = normalize(mat3(camWorld) * view);
  float yEye = camWorld[3].y;
  float vy = dir.y;
  // The mist along the line of sight: its density falls off with height, so the sum has a closed form.
  float sum = abs(vy) < 1e-4
    ? dist * heightTerm(yEye)
    : ${MIST_HEIGHT.toFixed(1)} * (heightTerm(yEye) - heightTerm(yEye + dist * vy)) / vy;
  float amount = 1.0 - exp(-mistDensity * max(sum, 0.0));
  if (sky) amount *= 0.3; // the photographed sky has its own haze at the horizon
  float mu = dot(dir, sunDir);
  float g = ${PHASE_G.toFixed(2)};
  float phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) / (4.0 * 3.14159265);
  vec3 lit = mistLight + sunLight * phase * ${MIST_SUN.toFixed(2)};
  c = mix(c, lit, amount);
  c += texture2D(tShafts, vUv).rgb * shafts;
  gl_FragColor = vec4(min(c, vec3(60000.0)), 1.0);
}`;

const quad = (fragment: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string> = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: fragment, uniforms, defines, depthTest: false, depthWrite: false }));

const target = (w: number, h: number) =>
  new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false });

export class VolumeLight {
  private a = target(1, 1);
  private b = target(1, 1);
  private view = () => ({ projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() } });
  private mask = quad(MASK, { tScene: { value: null }, tDepth: { value: null }, sunDir: { value: new THREE.Vector3() }, exposure: { value: 1 }, ...this.view() });
  private blurs = [12, 16].map((n) => quad(BLUR, { tSource: { value: null }, sunUv: { value: new THREE.Vector2() }, stepLength: { value: 1 } }, { SAMPLE_COUNT: String(n) }));
  private compose = quad(COMPOSE, {
    tScene: { value: null }, tDepth: { value: null }, tShafts: { value: null }, sunDir: { value: new THREE.Vector3() },
    sunLight: { value: new THREE.Vector3() }, mistLight: { value: new THREE.Vector3() }, mistDensity: { value: 0 }, shafts: { value: 0 }, ...this.view(),
  });
  private ultra = false;
  private sunDir = new THREE.Vector3();
  private sunUv = new THREE.Vector3();
  private sunPos = new THREE.Vector3();
  private targetPos = new THREE.Vector3();
  private fog = new THREE.Color();

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private sun: THREE.DirectionalLight) {}

  setUltra(on: boolean): void {
    this.ultra = on;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width / 4));
    const h = Math.max(1, Math.round(height / 4));
    this.a.setSize(w, h);
    this.b.setSize(w, h);
  }

  /** Its shaders built ahead, beside the page's work: at the first frame they held it up for over a second. */
  warm(renderer: THREE.WebGLRenderer): void {
    for (const q of [this.compose, this.mask, this.blurs[this.ultra ? 1 : 0]]) compileQuad(renderer, q.material as THREE.Material);
  }

  /** Draws the scene with the light in the air into `write`; false (nothing drawn) when there is no depth to read. */
  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): boolean {
    const depth = read.depthTexture;
    if (!depth) return false;
    const cam = this.camera;
    this.sun.getWorldPosition(this.sunPos);
    this.sun.target.getWorldPosition(this.targetPos);
    const sunDir = this.sunDir.subVectors(this.sunPos, this.targetPos).normalize();
    const up = sunDir.y;
    // How much sun there is: the light's own strength (none in grey weather, low at dusk), and none below the horizon.
    const sunStrength = this.sun.intensity * THREE.MathUtils.smoothstep(up, -0.02, 0.06);
    const low = 1 - THREE.MathUtils.smoothstep(up, 0.12, 0.55);
    const clear = 1 - mood.overcast;
    const density = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(MIST.noon, MIST.low, low) * clear + MIST.overcast * mood.overcast,
      MIST.night,
      mood.night,
    ) + MIST.wet * mood.wet;
    const fog = this.scene.fog as THREE.FogExp2 | null;
    this.fog.copy(fog?.color ?? new THREE.Color(0.6, 0.65, 0.7));
    const sunLight = new THREE.Vector3(this.sun.color.r, this.sun.color.g, this.sun.color.b).multiplyScalar(sunStrength);

    // The sun's place on screen; the shafts fade as it leaves the screen and are off behind the eye.
    this.sunUv.copy(cam.position).addScaledVector(sunDir, 1000).project(cam);
    const facing = cam.getWorldDirection(new THREE.Vector3()).dot(sunDir);
    const off = Math.max(Math.abs(this.sunUv.x), Math.abs(this.sunUv.y));
    const onScreen = facing > 0 ? 1 - THREE.MathUtils.smoothstep(off, 1.1, 1.8) : 0;
    const shafts = SHAFTS * onScreen * clear * (1 - mood.night) * Math.min(1, sunStrength / 5) * (0.6 + 0.4 * low);

    const before = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    for (const q of [this.mask, this.compose]) {
      const u = (q.material as THREE.ShaderMaterial).uniforms;
      u.projInv.value.copy(cam.projectionMatrixInverse);
      u.camWorld.value.copy(cam.matrixWorld);
      u.sunDir.value.copy(sunDir);
    }
    if (shafts > 0.001) {
      const mu = (this.mask.material as THREE.ShaderMaterial).uniforms;
      mu.tScene.value = read.texture;
      mu.tDepth.value = depth;
      mu.exposure.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(this.a);
      this.mask.render(renderer);
      const blur = this.blurs[this.ultra ? 1 : 0];
      const bu = (blur.material as THREE.ShaderMaterial).uniforms;
      bu.sunUv.value.set(this.sunUv.x * 0.5 + 0.5, this.sunUv.y * 0.5 + 0.5);
      // Three blurs, each reaching further: 12 (16) reads each make 1728 (4096) taps in all, without streaks.
      let src = this.a;
      let dst = this.b;
      for (const length of [1, 0.45, 0.15]) {
        bu.tSource.value = src.texture;
        bu.stepLength.value = length;
        renderer.setRenderTarget(dst);
        blur.render(renderer);
        [src, dst] = [dst, src];
      }
      (this.compose.material as THREE.ShaderMaterial).uniforms.tShafts.value = src.texture;
    }
    const cu = (this.compose.material as THREE.ShaderMaterial).uniforms;
    cu.tScene.value = read.texture;
    cu.tDepth.value = depth;
    cu.mistDensity.value = density;
    cu.mistLight.value.set(this.fog.r, this.fog.g, this.fog.b);
    cu.sunLight.value.copy(sunLight);
    cu.shafts.value = shafts > 0.001 ? shafts : 0;
    if (!cu.tShafts.value) cu.tShafts.value = this.a.texture;
    renderer.setRenderTarget(write);
    this.compose.render(renderer);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
    return true;
  }

  dispose(): void {
    this.a.dispose();
    this.b.dispose();
    for (const q of [this.mask, this.compose, ...this.blurs]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
