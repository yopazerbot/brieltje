import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import type { MotionBlur } from './motionBlur';
import { RidePace, blurAmount, type Place } from './ridePace';

/** A car or helicopter drawn this frame: where it is, and its size (m); `slab`: the main rotor (its height and radius). */
export interface Moving extends Place {
  pitch: number;
  roll: number;
  width: number;
  height: number;
  length: number;
  /** m/s along its nose (not needed for the one you sit in) */
  speed: number;
  slab?: { y: number; r: number };
}

/** The most cars besides your own that are kept from smearing: the nearest ones that drive. */
export const OTHERS = 5;

/**
 * The place in the composer of the motion blur (Yoshi: "see what can improve regarding shooting, driving and flying"):
 * at speed, in a car or a helicopter, the road and the verges smear along the way you go, as on film. High and Ultra on
 * a computer only, with a switch in Settings (motionBlur, off by itself where the device asks for less motion). On foot
 * there is none: turning with the mouse has to stay sharp. The drawing is src/motionBlur.ts, a chunk of its own fetched
 * the first time a preset asks for it; standing still or on foot this pass is off and costs nothing.
 */
export class MotionBlurPass extends Pass {
  private impl: MotionBlur | null = null;
  private loading: Promise<void> | null = null;
  private width = 1;
  private height = 1;
  private preset = false;
  private ultra = false;
  private pace = new RidePace();
  /** The player's switch */
  wanted = true;
  /** The fetch asked for, done (or failed): the graphics test waits for it (main.ts presetReady). */
  ready: Promise<void> = Promise.resolve();

  /** `mist`: the pass before this one, which may have swapped the composer's targets: the scene's depth is then in the other. */
  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.PerspectiveCamera, private mist: Pass) {
    super();
    this.enabled = false;
    this.needsSwap = false;
  }

  setQuality(quality: string, phone: boolean): void {
    this.preset = !phone && (quality === 'high' || quality === 'ultra');
    this.ultra = quality === 'ultra';
    if (!this.preset) this.enabled = false;
    if (this.preset && !this.impl && !this.loading) {
      this.loading = this.ready = import('./motionBlur').then(({ MotionBlur }) => {
        this.impl = new MotionBlur();
        this.impl.setSize(this.width, this.height);
        this.impl.warm(this.renderer);
      }).catch(() => {
        this.loading = null; // tried again with the next change of preset
      });
    }
  }

  /** Each frame before drawing: what you sit in (null: nothing) and, asked only when there is blur, what else drives near it. */
  follow(dt: number, own: Moving | null, others: () => Moving[]): void {
    this.pace.step(dt, own);
    const amount = blurAmount(this.pace.speed);
    this.enabled = this.preset && this.wanted && !!this.impl && !!own && amount > 0.01;
    if (this.enabled) this.impl!.follow(this.camera, this.pace, amount, own!, others());
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.impl?.setSize(width, height);
  }

  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const depth = (this.mist.enabled && this.mist.needsSwap ? write : read).depthTexture;
    this.needsSwap = !!this.impl && !!depth;
    if (this.needsSwap) this.impl!.render(renderer, write, read.texture, depth!, this.camera, this.ultra);
  }

  dispose(): void {
    this.impl?.dispose();
  }
}
