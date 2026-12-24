import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { average, intoSamples, type SceneComposer } from './sceneComposer';
import { compileQuad } from './world/warmShaders';

/** What a sample counts for at most in an edge, and what is a lamp: of the screen's white (1 over the exposure). */
const HOLD = 0.5;
const LAMP = 6;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/**
 * The scene's samples (src/sceneComposer.ts) made into one picture, without its bright edges turning to steps.
 *
 * The scene is drawn in real amounts of light, and the picture's curve (ACES, src/grade.ts) lifts the middle tones. The
 * plain average of a dark edge's four samples against a sunlit white wall, the browser's own, looks nearly as white
 * as the wall with two of the four on it: the edge came out in steps, worse than with one sample. Big games average
 * what the screen will show instead. A page can't read the samples one by one, but it can blend into each of them:
 *
 * 1. three has made the plain average, when the scene was drawn.
 * 2. Every sample is held at HOLD ("the smaller of the two"), and averaged again: an edge's steps are even to the eye,
 *    and one lucky sample of a glint no longer lights a whole pixel.
 * 3. That is the picture, but where all of a pixel is brighter than HOLD: there it is the plain average. A surface has
 *    the same light in all its samples, so this changes edges only. A lamp too small for a whole pixel, far over white
 *    even averaged (LAMP), keeps its light too, and the glow round it (src/bloom.ts).
 */
export class SamplesPass extends Pass {
  private hold = new THREE.ShaderMaterial({
    uniforms: { hold: { value: 1 } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `uniform float hold; void main() { gl_FragColor = vec4(vec3(hold), 60000.0); }`,
    blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    depthTest: false, depthWrite: false, transparent: true,
  });
  private pick = new THREE.ShaderMaterial({
    uniforms: { hold: this.hold.uniforms.hold, tPlain: { value: null as THREE.Texture | null }, tHeld: { value: null as THREE.Texture | null } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
uniform sampler2D tPlain;
uniform sampler2D tHeld;
uniform float hold;
varying vec2 vUv;
float most(vec3 c) { return max(c.r, max(c.g, c.b)) / hold; }
void main() {
  vec4 plain = texture2D(tPlain, vUv);
  vec3 held = texture2D(tHeld, vUv).rgb;
  float all = smoothstep(0.85, 0.99, most(held));
  float lamp = smoothstep(${(LAMP / HOLD / 2).toFixed(1)}, ${(LAMP / HOLD).toFixed(1)}, most(plain.rgb));
  // Each colour held by itself turned what is bright and warm (sunlit skin, fair hair) green along its edges: for the most
  // part the light is held as a whole, and the colour stays the plain average's (0.7: the closest to what the eye sees).
  vec3 even = mix(held, plain.rgb * min(1.0, most(held) / max(1e-4, most(plain.rgb))), 0.7);
  gl_FragColor = vec4(mix(even, plain.rgb, max(all, lamp)), plain.a);
}`,
    depthTest: false, depthWrite: false,
  });
  private quad = new FullScreenQuad();

  constructor(private composer: SceneComposer) {
    super();
    this.enabled = false;
  }

  warm(renderer: THREE.WebGLRenderer): void {
    compileQuad(renderer, this.hold);
    compileQuad(renderer, this.pick);
  }

  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget): void {
    const { scene, renderTarget1, renderTarget2 } = this.composer;
    const spare = write === renderTarget1 ? renderTarget2 : renderTarget1; // the pass after this one draws over it
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    this.hold.uniforms.hold.value = HOLD / renderer.toneMappingExposure;
    this.quad.material = this.hold;
    intoSamples(renderer, scene, this.quad);
    average(renderer, scene, spare);
    this.pick.uniforms.tPlain.value = scene.texture;
    this.pick.uniforms.tHeld.value = spare.texture;
    this.quad.material = this.pick;
    renderer.setRenderTarget(write);
    this.quad.render(renderer);
    renderer.autoClear = autoClear;
  }

  override dispose(): void {
    this.hold.dispose();
    this.pick.dispose();
    this.quad.dispose();
  }
}
