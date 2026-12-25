import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import type { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import type { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import type { BakedRooms } from './world/roomBoxes';
import { warmEdges } from './world/warmShaders';

/**
 * The places in the composer of the ambient occlusion (High and Ultra) and the edge smoothing (Medium and up), as
 * src/volumeLightPass.ts has the mist's: the work itself is a chunk of its own (some 120 KB of source for the two),
 * fetched the first time a preset asks for it (a dynamic import). Low and phones on Low never fetch, make or compile
 * them, nor hold their targets and pictures. Until it has arrived, or with it off, the place stays off (`enabled`
 * false), so the composer draws past it: the pass before the edge smoothing then draws onto the screen.
 *
 * `ready`: the newest fetch asked for, done (or failed); at once when nothing is asked. The graphics test waits for it
 * before it times a preset (main.ts autoDetect), so a preset is timed with its passes in.
 */
abstract class LazyPass<T extends Pass> extends Pass {
  protected impl: T | null = null;
  private loading: Promise<void> | null = null;
  private want = false;
  private width = 1;
  private height = 1;
  ready: Promise<void> = Promise.resolve();

  constructor() {
    super();
    this.enabled = false;
    this.needsSwap = false;
  }

  /** Fetches and makes the pass (once). */
  protected abstract make(): Promise<T>;

  /** On or off by the preset (graphics.ts); the first time on, the chunk is fetched. */
  setWanted(on: boolean): void {
    this.want = on;
    this.sync();
    if (on) this.preload();
  }

  /**
   * Fetched, made and compiled now, still off: a computer on Auto, whose graphics test may try a preset with it, has
   * it ready (and its shaders compiled) before the test times that preset, as when it was part of the main file.
   */
  preload(): void {
    if (!this.impl && !this.loading) {
      this.loading = this.ready = this.make().then((impl) => {
        this.impl = impl;
        impl.setSize(this.width, this.height);
        this.sync();
      }).catch((e) => {
        console.warn('a graphics pass did not load', e);
        this.loading = null; // tried again with the next change of preset
      });
    }
  }

  private sync(): void {
    this.enabled = this.want && !!this.impl;
    if (this.impl) this.impl.enabled = this.enabled;
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.impl?.setSize(width, height);
  }

  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt: number, mask: boolean): void {
    if (!this.impl) return;
    this.impl.renderToScreen = this.renderToScreen;
    this.impl.render(renderer, write, read, dt, mask);
    this.needsSwap = this.impl.needsSwap;
  }

  dispose(): void {
    this.impl?.dispose();
  }
}

/**
 * The ambient occlusion (src/aoPass.ts). `target`: what the scene is drawn into. `opaque`: its switch between the solid scene only and the old pass over everything (src/aoOpaque.ts), once in.
 */
export class LazyAOPass extends LazyPass<GTAOPass> {
  opaque: { on: boolean } | null = null;
  private sparing: ((rooms: BakedRooms | null) => void) | null = null;
  private full = 0;
  private part = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private target: THREE.WebGLRenderTarget,
  ) {
    super();
  }

  protected async make(): Promise<GTAOPass> {
    const { makeAO } = await import('./aoPass');
    const { ao, opaque, spare } = makeAO(this.renderer, this.scene, this.camera, this.target);
    this.opaque = opaque;
    this.sparing = spare;
    this.full = ao.blendIntensity;
    ao.blendIntensity *= this.part;
    return ao;
  }

  /** Each frame: `part` (0 to 1) of its strength, eased to: less among walls whose light was worked out beforehand, dark corners and all (world/cafeRooms.ts). */
  soften(part: number, dt: number): void {
    this.part += (part - this.part) * Math.min(1, dt * 5);
    if (this.impl) this.impl.blendIntensity = this.full * this.part;
  }

  /** Each frame: the lit rooms you look into from outside; none is drawn in them (aoReach.ts). */
  spare(rooms: BakedRooms | null): void {
    this.sparing?.(rooms);
  }
}

/** The edge smoothing (three's SMAA), the composer's last pass. */
export class LazySMAAPass extends LazyPass<SMAAPass> {
  constructor(private renderer: THREE.WebGLRenderer) {
    super();
  }

  protected async make(): Promise<SMAAPass> {
    const { SMAAPass } = await import('three/addons/postprocessing/SMAAPass.js');
    const smaa = new SMAAPass();
    warmEdges(this.renderer, smaa); // its shaders compile in the background (world/warmShaders.ts)
    return smaa;
  }
}
