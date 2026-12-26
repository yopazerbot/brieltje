import type * as THREE from 'three';
import { Group, Mesh } from 'three';
import type { PlayDeps } from './play';
import { fed, plainOf, stoodInFor, type Uniforms } from './roomMade';

/**
 * A room whose light was worked out beforehand (world/cafeRoomsLook.ts), in another light for a while: the Sparrenhof's hall
 * (toys/hallLight.ts), the church (toys/churchLight.ts). Its materials each get a version with that light in it, made beside
 * the game once somebody is near; the room is drawn with those only while there is something to see of it, and with its own
 * again after: not a dot differs then.
 */
export class RoomVersions {
  meshes: THREE.Mesh[] = [];
  /** What the room's shaders are fed with; null: none of its meshes was found yet */
  fed: Uniforms | null = null;
  private readonly versions = new Map<THREE.Material, THREE.Material>();
  private readonly ready = new Set<THREE.Material>();
  private on = false;

  /** `takes`: whether a mesh is one of the room's; `made`: a version of its material (not yet told whose it is). */
  constructor(private readonly takes: (m: THREE.Mesh) => boolean, private readonly made: (own: THREE.Material) => THREE.Material) {}

  /** The room's meshes as they are drawn now: they come and go, and are made anew with another graphics setting. */
  find(scene: THREE.Object3D, compile: PlayDeps['compile']): void {
    const found: THREE.Mesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && this.takes(m)) found.push(m);
    });
    if (!found.length) return this.forget();
    const kept = new Set(found);
    for (const m of this.meshes) if (!kept.has(m)) m.material = plainOf(m.material as THREE.Material);
    this.meshes = found;
    const own = new Set(found.map((m) => plainOf(m.material as THREE.Material)));
    for (const [k, v] of this.versions) {
      if (own.has(k)) continue;
      v.dispose();
      this.versions.delete(k);
      this.ready.delete(k);
    }
    // One of each kind made now, beside the game.
    const fresh = new Group();
    const kinds = new Set<string>();
    for (const m of found) {
      const k = plainOf(m.material as THREE.Material);
      if (this.versions.has(k)) continue;
      const u = fed(k);
      if (!u) continue;
      this.fed = u;
      const v = this.made(k);
      stoodInFor(v, k);
      this.versions.set(k, v);
      if (kinds.has(v.customProgramCacheKey())) continue;
      kinds.add(v.customProgramCacheKey());
      const one = new Mesh(m.geometry, v);
      one.matrixAutoUpdate = false;
      fresh.add(one);
    }
    const made = [...this.versions.keys()].filter((k) => !this.ready.has(k));
    if (!made.length) return this.dress();
    const done = () => {
      for (const k of made) if (this.versions.has(k)) this.ready.add(k);
      this.dress();
    };
    if (fresh.children.length) void compile(fresh).then(done);
    else done();
  }

  /** Whether it is drawn in the other light. */
  get used(): boolean {
    return this.on;
  }

  use(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    this.dress();
  }

  private dress(): void {
    for (const m of this.meshes) {
      const own = plainOf(m.material as THREE.Material);
      m.material = this.on && this.ready.has(own) ? this.versions.get(own)! : own;
    }
  }

  forget(): void {
    for (const m of this.meshes) m.material = plainOf(m.material as THREE.Material);
    for (const v of this.versions.values()) v.dispose();
    this.versions.clear();
    this.ready.clear();
    this.meshes = [];
    this.fed = null;
  }
}
