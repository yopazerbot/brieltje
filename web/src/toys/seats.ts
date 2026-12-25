import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bar, box } from '../world/gardenProps';
import { SEAT } from './swingArc';

/**
 * The swings' seats on their ropes (their frames: world/gardenProps.ts): all in one draw call, each at its own angle. An
 * empty one hangs still but for a breath of wind, and goes on swinging a while after you leave it. The mesh holds only
 * those near enough to be drawn.
 */

/** Two seats a frame, this far either side of its middle along the beam (m). */
export const APART = 0.55;
/** The ropes' distance from the seat's middle (m). */
export const ROPE = 0.225;

export interface SeatAt {
  /** The seat's middle at the beam, in the world, and the frame's turn */
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export class Seats {
  readonly mesh: THREE.InstancedMesh;
  readonly at: SeatAt[] = [];
  /** Each seat's angle towards the frame's +z (rad), and its speed */
  readonly a: number[] = [];
  private w: number[] = [];
  private held: boolean[] = [];
  private shown: boolean[] = [];
  private clock = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Matrix4();

  constructor(frames: { x: number; y: number; z: number; yaw: number }[]) {
    for (const f of frames) {
      for (const s of [-1, 1]) {
        this.at.push({ x: f.x + Math.cos(f.yaw) * APART * s, y: f.y, z: f.z - Math.sin(f.yaw) * APART * s, yaw: f.yaw });
        this.a.push(0);
        this.w.push(0);
        this.held.push(false);
        this.shown.push(false);
      }
    }
    const L = SEAT.L;
    // The beam's hooks, the ropes, a rubber seat a little curved: its two halves up at the ends.
    const parts = [-1, 1].flatMap((s) => [
      bar([s * ROPE, 0.02, 0], [s * ROPE, -L + 0.04, 0], 0.016, '#b9ad92', true),
      bar([s * ROPE, -0.02, 0], [s * ROPE, 0.06, 0], 0.022, '#7c8083', true),
      box(0.05, 0.05, 0.05, [s * ROPE, -L + 0.03, 0], '#7c8083'),
      box(0.17, 0.026, 0.17, [s * 0.17, -L - 0.004, 0], '#2d2e31'),
    ]);
    parts.push(box(0.2, 0.026, 0.17, [0, -L - 0.013, 0], '#2d2e31'));
    const g = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), this.at.length);
    this.mesh.name = 'swingSeats';
    this.mesh.userData.material = 'cloth'; // a shot leaves no mark on what moves (world/effects.ts)
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.lay();
  }

  /** Someone sits on seat `i` at angle `a` (towards the frame's +z). */
  hold(i: number, a: number, dt: number): void {
    if (dt > 0) this.w[i] = (a - this.a[i]) / dt;
    this.a[i] = a;
    this.held[i] = true;
  }

  /** Something hits empty seat `i`, `way` (-1..1) towards the frame's +z. */
  knock(i: number, way: number): void {
    this.w[i] = Math.max(-2.5, Math.min(2.5, this.w[i] + way * 1.1));
  }

  /** After everyone's `hold` of this frame: the empty ones swing on by themselves. `seen`: is this one drawn? */
  update(dt: number, seen: (i: number, at: SeatAt) => boolean, wind = 0.3): void {
    this.clock += dt;
    let other = false;
    for (let i = 0; i < this.a.length; i++) {
      const shown = seen(i, this.at[i]);
      if (shown !== this.shown[i]) other = true;
      this.shown[i] = shown;
      if (this.held[i]) {
        this.held[i] = false;
        this.w[i] = Math.max(-3, Math.min(3, this.w[i]));
        continue;
      }
      const breeze = wind * 0.05 * Math.sin(this.clock * 0.7 + i * 2.1) * Math.sin(this.clock * 2.4 + i);
      for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        this.w[i] += (-(9.81 / SEAT.L) * Math.sin(this.a[i]) - 0.35 * this.w[i] + breeze) * h;
        this.a[i] += this.w[i] * h;
      }
    }
    if (other) this.lay();
    else this.place();
  }

  /** Others are shown than before: how many, and the ball they are in (with room to swing). */
  private lay(): void {
    this.mesh.count = this.shown.filter(Boolean).length;
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.count) return;
    this.place();
    this.mesh.computeBoundingSphere();
    this.mesh.boundingSphere!.radius += 2;
  }

  private place(): void {
    if (!this.mesh.count) return;
    let row = 0;
    this.at.forEach((p, i) => {
      // Turned about the beam: towards +z is up at +z (a turn of -a about x).
      if (this.shown[i]) this.mesh.setMatrixAt(row++, this.m.makeRotationY(p.yaw).multiply(this.q.makeRotationX(-this.a[i])).setPosition(p.x, p.y + SEAT.beam, p.z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
