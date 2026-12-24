import type * as THREE from 'three';
import { phone } from '../device';

/**
 * Which surfaces take their sky light from the grid that knows what stands round them (world/skyLight.ts), and where the
 * ground's bakes (world/groundShade.ts) and the presets (main.ts) reach it. The grid itself is a part of its own that a
 * phone never fetches; until it is there, and on Low, the sky lights everything alike.
 */
export interface SkyGrid {
  /** Teach a material to read the grid */
  patch(m: THREE.Material): void;
  setOn(on: boolean): void;
  /** Its shaders built ahead */
  warm(renderer: THREE.WebGLRenderer): void;
  /** A ground bake's pictures from above, while they still exist */
  capture(renderer: THREE.WebGLRenderer, from: { topDepth: THREE.Texture; solidDepth: THREE.Texture; cover: THREE.Texture; shade: THREE.Texture }, topCam: THREE.OrthographicCamera,
    centre: THREE.Vector3, half: number, size: number, ground: number, noon: THREE.Vector3): void;
  /** Each frame: the grid moves along with the eye; `share` is the sun's part of the light on open ground, `low` and `dusk` how far it is down */
  follow(eye: THREE.Vector3, share: number, low: number, dusk: THREE.Vector3): void;
}

const asked = new Set<THREE.Material>();
let wanted = false;
/** The grid, once it is fetched */
export let skyGrid: SkyGrid | null = null;

/** Let a material's sky light come from the grid. */
export function skyLit<T extends THREE.Material>(m: T): T {
  if (phone || asked.has(m)) return m;
  asked.add(m);
  skyGrid?.patch(m);
  return m;
}

/** With the preset: Medium and up. */
export function setSkyLight(on: boolean): void {
  wanted = on && !phone;
  skyGrid?.setOn(wanted);
}

/** The grid has come (main.ts fetches it before the first bake). */
export function useSkyGrid(grid: SkyGrid): void {
  skyGrid = grid;
  grid.setOn(wanted);
  for (const m of asked) grid.patch(m);
}
