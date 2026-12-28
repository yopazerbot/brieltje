import * as THREE from 'three';
import { carLights, type LampSpots } from './carLights';
import type { Ground } from './lampBeam';

/**
 * The lights of the bike you ride at night: its lamp's light on the ground ahead, the glow of the lamp and of the red one
 * under the rack. In the dark woods you see where the trail goes. The cars' own lights (world/carLights.ts), weaker: no
 * light source, no program and no texture of its own, one draw call for the light on the ground. For Medium and up, and for
 * your own bike only: each one lays its light over the ground's rises by itself.
 */

/** As bright as this much of a car's headlights and tail lights (the red one is small, and both of a car's two in one place). */
const HEAD = 0.5, TAIL = 0.055;
/** From this near to the front wheel (m ahead of its middle) the light lies on the ground. */
const FROM = 0.95;
const at = (y: number, z: number): [THREE.Vector3, THREE.Vector3] => [new THREE.Vector3(-0.01, y, z), new THREE.Vector3(0.01, y, z)];
/** The city bike's lamp at its head tube and its rear light (tools/bike.py); a mountain bike has one clipped on its bars. */
const CITY = { head: at(0.665, -0.46), tail: at(0.71, 0.76) };
const MOUNTAIN = { head: at(1.02, -0.52), tail: at(0.86, 0.45) };

export class BikeLamp {
  private slot = -1;
  private on = 0;
  private spots: LampSpots;
  private flat = new THREE.Matrix4();

  constructor(over: Ground) {
    this.spots = { ...CITY, nose: -FROM, over };
  }

  /** Every frame: the bike you ride as it is drawn (null: none, or no lamp here), its place on the ground and its nose up (rad). */
  update(dt: number, bike: { matrix: THREE.Matrix4; x: number; y: number; z: number; yaw: number; pitch: number } | null, mountain: boolean): void {
    this.on += ((bike ? 1 : 0) - this.on) * (1 - Math.exp(-dt * 8));
    const k = bike ? carLights.night * this.on : 0;
    if (!bike || k < 0.01) {
      if (this.slot >= 0) carLights.release(this.slot);
      this.slot = -1;
      return;
    }
    if (this.slot < 0) this.slot = carLights.reserve();
    Object.assign(this.spots, mountain ? MOUNTAIN : CITY);
    this.flat.makeRotationFromEuler(_e.set(bike.pitch, bike.yaw, 0, 'YXZ')).setPosition(bike.x, bike.y, bike.z);
    carLights.show(this.slot, bike.matrix, this.flat, this.spots, k * HEAD, k * TAIL);
  }
}

const _e = new THREE.Euler();
