import * as THREE from 'three';
import { sound } from '../sound';
import { Rounds } from './mowerRounds';
import { snowy } from './snowCover';

/**
 * The robot mower on the main house's back lawn (tools/garden_life.py): where it is on its rounds (world/mowerRounds.ts), in
 * its station when it may not be out (`may`: world/outNow.ts), and a quiet electric whine when you are near. Snow lies on it as
 * on the station it stands in.
 */

export class Mower {
  readonly mesh: THREE.Mesh;
  private readonly rounds = new Rounds();
  private hum: { osc: OscillatorNode; gain: GainNode; at: PannerNode } | null = null;

  constructor(geometry: THREE.BufferGeometry, private groundY: (x: number, z: number) => number) {
    this.mesh = new THREE.Mesh(geometry, snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.userData.material = 'steel';
  }

  /** Whether it is out on the lawn, or on its way there or home. */
  get out(): boolean {
    return this.rounds.out;
  }

  /** Put it where it is at time `now` (seconds on the shared clock), when it may be out or not; `eye` for the whine. */
  update(now: number, may: boolean, eye: THREE.Vector3): void {
    const [x, z, yaw] = this.rounds.update(now, may);
    this.mesh.position.set(x, this.groundY(x, z) + (this.rounds.moving ? 0.004 * Math.sin(now * 23) : 0), z); // a slight shiver from the blades
    this.mesh.rotation.y = yaw;
    this.whine(eye);
  }

  /** The quiet whine of the motors, from where it is, while it moves within 14 m. */
  private whine(eye: THREE.Vector3): void {
    const near = this.rounds.moving && this.mesh.visible && eye.distanceTo(this.mesh.position) < 14;
    if (near && !this.hum) {
      const ctx = sound.context();
      const at = sound.at(this.mesh.position.x, this.mesh.position.y + 0.2, this.mesh.position.z, 1.5) as PannerNode | null;
      if (!ctx || !at) return;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 182;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 720;
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.05, ctx.currentTime, 0.4);
      osc.connect(filter).connect(gain).connect(at);
      osc.start();
      this.hum = { osc, gain, at };
    } else if (!near && this.hum) {
      const { osc, gain } = this.hum;
      const ctx = osc.context;
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      osc.stop(ctx.currentTime + 1.5);
      this.hum = null;
    } else if (this.hum) {
      const p = this.mesh.position;
      this.hum.at.positionX.value = p.x;
      this.hum.at.positionZ.value = p.z;
      this.hum.osc.frequency.value = 182 + 6 * Math.sin(performance.now() / 1300);
    }
  }
}
