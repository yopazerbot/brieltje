import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import type { VolumeLight } from './volumeLight';

/**
 * The place in the composer of the light in the air (src/volumeLight.ts: low mist over the ground, lit by the sun,
 * and the sun's shafts past roofs and trees), High and Ultra on a computer only (Yoshi, 5 Dec 2026: on the higher
 * presets the look comes first). The work itself is a chunk of its own, fetched the first time a preset asks for it
 * (a dynamic import): Low and phones never fetch it, and until it has arrived, or with it off, this pass draws nothing
 * and leaves the picture where it is (no swap of the composer's targets).
 */
export class VolumeLightPass extends Pass {
  private impl: VolumeLight | null = null;
  private loading: Promise<void> | null = null;
  private width = 1;
  private height = 1;
  private want = false;
  /** Ultra's finer steps: the newest preset's, read when the chunk arrives (a change during the fetch is not lost). */
  private ultra = false;
  /** The newest fetch asked for, done (or failed); at once when none is: the graphics test waits for it (main.ts autoDetect). */
  ready: Promise<void> = Promise.resolve();

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private sun: THREE.DirectionalLight, private depth: THREE.DepthTexture) {
    super();
    this.enabled = false;
    this.needsSwap = false;
  }

  /** The preset (graphics.ts): on for High and Ultra, never on a phone. */
  setQuality(quality: string, phone: boolean): void {
    this.want = !phone && (quality === 'high' || quality === 'ultra');
    this.ultra = quality === 'ultra';
    this.enabled = this.want && !!this.impl;
    this.impl?.setUltra(this.ultra);
    if (this.want && !this.impl && !this.loading) {
      this.loading = this.ready = import('./volumeLight').then(({ VolumeLight }) => {
        this.impl = new VolumeLight(this.scene, this.camera, this.sun);
        this.impl.setSize(this.width, this.height);
        this.impl.setUltra(this.ultra);
        this.impl.warm(this.renderer);
        this.enabled = this.want;
      }).catch(() => {
        this.loading = null; // tried again with the next change of preset
      });
    }
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.impl?.setSize(width, height);
  }

  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    this.needsSwap = !!this.impl;
    this.impl?.render(renderer, write, read, this.depth);
  }

  dispose(): void {
    this.impl?.dispose();
  }
}
