import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { compileQuad } from './world/warmShaders';

/**
 * Eyes that adjust to what you look at, as a camera's exposure does and big games' have for long: a street in the shade
 * comes up a little, a white wall in the sun goes down a little. Without it one exposure served both, so the shade had to
 * be lit far too much to stay readable, and that flattened every sunny day.
 *
 * A few times a second the scene, before its tone mapping, is averaged into a picture of WIDE by HIGH dots (its brightness
 * in stops, the sky left out by its depth), and that is read back without waiting for the graphics chip. The middle of the
 * view weighs more. What counts is how bright the view is against open ground under the light of the moment
 * (world/weather.ts groundLight, usualView), so clouds, dusk and night keep the brightness they were tuned with. Only part of the
 * difference is made up for (KEEP), within limits. Medium and up; main.ts takes the change up over most of a second.
 */
const WIDE = 24;
const HIGH = 14;
/** Seconds between two looks */
const EVERY = 0.2;
/** Of a view that much darker or brighter than usual, this share is made up for */
const KEEP = 0.5;
const LEAST = 0.82;
const MOST = 1.4;

const LOOK = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
varying vec2 vUv;
void main() {
  float sum = 0.0, n = 0.0;
  for (int y = 0; y < 4; y++)
    for (int x = 0; x < 4; x++) {
      vec2 uv = vUv + (vec2(float(x), float(y)) - 1.5) * 0.25 / vec2(${WIDE.toFixed(1)}, ${HIGH.toFixed(1)});
      if (texture2D(tDepth, uv).r > 0.99999) continue; // the sky
      float l = dot(texture2D(tScene, uv).rgb, vec3(0.2126, 0.7152, 0.0722));
      if (l != l) continue; // NaN
      sum += log2(clamp(l, 0.0005, 256.0));
      n += 1.0;
    }
  gl_FragColor = vec4(n > 0.0 ? (sum / n + 11.0) / 19.0 : 0.0, n / 16.0, 0.0, 1.0);
}`;

/** What the eyes do with a view `stops` brighter or darker than usual: the factor on the exposure. */
export function eyesFor(stops: number, night = 0): number {
  const f = Math.min(MOST, Math.max(LEAST, Math.pow(2, -stops * KEEP)));
  return 1 + (f - 1) * (1 - 0.8 * night); // by night the lamps' pools would pull it about: hardly any
}

/** The mean brightness (stops) of the dots read back, the middle of the view weighing more; null with nothing but sky. */
export function meanStops(px: Uint8Array): number | null {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < HIGH; y++)
    for (let x = 0; x < WIDE; x++) {
      const i = (y * WIDE + x) * 4;
      const dx = ((x + 0.5) / WIDE) * 2 - 1;
      const dy = ((y + 0.5) / HIGH) * 2 - 1;
      const w = (px[i + 1] / 255) * (0.35 + Math.exp(-(dx * dx + dy * dy) * 2.2));
      sum += w * ((px[i] / 255) * 19 - 11);
      n += w;
    }
  return n > 0.02 * WIDE * HIGH ? sum / n : null;
}

export class EyePass extends Pass {
  /** The factor on the exposure for what is looked at now (1: as tuned) */
  factor = 1;
  /** Off (Low, phones): always 1, and nothing is drawn */
  on = false;
  /** From the weather (main.ts): the light on open ground, how bright an ordinary view is against it (stops), how far it is night */
  ground = 1;
  usual = -5;
  night = 0;
  /** The last view's brightness against open ground's light, in stops (for the checks) */
  stops = 0;
  private small: THREE.WebGLRenderTarget | null = null;
  private quad: FullScreenQuad | null = null;
  private px = new Uint8Array(WIDE * HIGH * 4);
  private since = EVERY;
  private waiting = false;

  private depth: () => THREE.Texture | null;

  constructor(depth: () => THREE.Texture | null) {
    super();
    this.depth = depth;
    this.needsSwap = false;
  }

  private pass(): FullScreenQuad {
    return (this.quad ??= new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tScene: { value: null }, tDepth: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: LOOK, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    })));
  }

  /** Its shader built ahead (world/warmShaders.ts). */
  warm(renderer: THREE.WebGLRenderer): void {
    compileQuad(renderer, this.pass().material as THREE.Material);
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt = 0): void {
    this.since += dt;
    if (!this.on) {
      this.factor = 1;
      return;
    }
    if (this.waiting || this.since < EVERY) return;
    this.since = 0;
    this.small ??= new THREE.WebGLRenderTarget(WIDE, HIGH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false });
    const u = (this.pass().material as THREE.ShaderMaterial).uniforms;
    u.tScene.value = read.texture;
    u.tDepth.value = this.depth();
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.small);
    this.pass().render(renderer);
    renderer.setRenderTarget(before);
    this.waiting = true;
    renderer.readRenderTargetPixelsAsync(this.small, 0, 0, WIDE, HIGH, this.px).then(() => {
      const mean = meanStops(this.px);
      if (mean !== null && this.ground > 0) {
        this.stops = mean - Math.log2(this.ground) - this.usual;
        this.factor = eyesFor(this.stops, this.night);
      }
      this.waiting = false;
    }, () => void (this.waiting = false));
  }

  override dispose(): void {
    this.small?.dispose();
    this.quad?.material.dispose();
    this.quad?.dispose();
  }
}
