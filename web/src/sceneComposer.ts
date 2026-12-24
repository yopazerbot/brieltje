import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * The composer with a target of its own for the scene, which may hold several samples a pixel (MSAA).
 *
 * With one sample a pixel, whatever is thinner than a pixel is there in one pixel and gone in the next: a gutter, a
 * roof's edge, a wire, a birch trunk, the grass between a track's ruts came out as a dotted line that crawled as you
 * moved. The edge smoothing after it (SMAA) only knows the finished picture and can't bring back what was never drawn.
 * Four samples can. Only the scene is drawn with them: the passes after it work on one sample a pixel, as before.
 *
 * Every frame starts in the scene's target, and the two others take turns after it. three's own composer went on where
 * the last frame ended, so either of its two could be the scene's: both would have needed the samples and the depth.
 */
export class SceneComposer extends EffectComposer {
  /** What the scene is drawn into, its depth in a texture: the ambient occlusion, the mist and the motion blur read it. */
  readonly scene: THREE.WebGLRenderTarget;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number) {
    super(renderer, new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.scene = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(width, height) });
    this.start();
  }

  private start(): void {
    this.readBuffer = this.scene;
    this.writeBuffer = this.renderTarget1;
  }

  /** The samples a pixel the scene is drawn with; 0 or 1: one. The target is made again at the next frame. */
  get samples(): number {
    return this.scene.samples;
  }

  set samples(n: number) {
    if (n === this.scene.samples) return;
    this.scene.dispose();
    this.scene.samples = n;
  }

  override render(dt?: number): void {
    this.start();
    super.render(dt);
  }

  override swapBuffers(): void {
    const was = this.readBuffer;
    this.readBuffer = this.writeBuffer;
    this.writeBuffer = was === this.scene ? this.renderTarget2 : was; // the scene and its depth stay as drawn
  }

  override setSize(width: number, height: number): void {
    super.setSize(width, height);
    this.scene.setSize(this.renderTarget1.width, this.renderTarget1.height);
  }

  override dispose(): void {
    super.dispose();
    this.scene.dispose();
  }
}

/** What a target with several samples holds, averaged into `to` (itself: its own textures): its colours or its depth. */
function blit(renderer: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, what: 'colour' | 'depth'): void {
  type Buffers = { __webglFramebuffer?: WebGLFramebuffer; __webglMultisampledFramebuffer?: WebGLFramebuffer };
  const read = (renderer.properties.get(from) as Buffers).__webglMultisampledFramebuffer;
  const draw = (renderer.properties.get(to) as Buffers).__webglFramebuffer;
  if (!read || !draw) return;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const { state } = renderer;
  state.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
  state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
  gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, what === 'depth' ? gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT, gl.NEAREST);
  state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, read); // still the one being drawn into
}

/**
 * The depth drawn so far into a target with several samples, copied to its depth texture in the middle of the scene's
 * drawing (three does it at the end only). With one sample the texture is what is drawn into.
 */
export function depthSoFar(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): void {
  if (target.samples) blit(renderer, target, target, 'depth');
}

/** The plain average of a target's samples, into another target of the same size. */
export function average(renderer: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget): void {
  renderer.initRenderTarget(to); // made at its first use otherwise
  renderer.setRenderTarget(from);
  blit(renderer, from, to, 'colour');
}

/** Draws over the whole of a target's samples, without three averaging them after (it does after every drawing). */
export function intoSamples(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, quad: FullScreenQuad): void {
  const { samples } = target;
  const { autoClear } = renderer;
  renderer.setRenderTarget(target);
  renderer.autoClear = false;
  target.samples = 0; // read by three when it is done, not while it draws
  quad.render(renderer);
  target.samples = samples;
  renderer.autoClear = autoClear;
}
