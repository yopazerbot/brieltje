import * as THREE from 'three';
import { spiritLamp } from './brookSpirit';
import { mood } from './mood';
import { glowDot } from './sprites';

/**
 * The light a blast throws on the street, the walls and the people round it, for half a second (25 Dec 2026). Before, the
 * fire shone and nothing round it did. It borrows the one lamp a graphics card has in the scene anyway
 * (world/brookSpirit.ts prepareSpiritLight: dark as long as the creature in the woods is away), so nothing is compiled again
 * and a frame costs no more. Where that lamp isn't there (a chip built into the processor, a phone) a soft pool of light
 * lies on the ground instead: one flat square, drawn only then.
 *
 * For the eyes (children play, and quick flashes over a large part of the picture are dangerous to some): however many
 * grenades land, one flash a second at most, and one close by is no larger in the picture than one ten metres off, so it
 * never turns white as a whole.
 */
const LASTS = 0.55; // s
export const GAP = 1; // s from one flash to the next
const FULL = 10; // m from the eye: from there on a flash is as large as it is
const WARM = new THREE.Color(1, 0.62, 0.3);
/** Its strength (candela, as three counts) by day, against the sun, and at night; how far it reaches (m) */
const DAY = 420, NIGHT = 160, REACH = 26;

/** How bright it is `t` s after the blast (0 to 1): whole for two frames, then dying as the fire does, flickering a little. */
export function blastGlow(t: number): number {
  if (t < 0 || t >= LASTS) return 0;
  const u = t / LASTS;
  return (t < 0.04 ? 1 : Math.exp(-7 * (t - 0.04))) * (0.9 + 0.1 * Math.cos(90 * t)) * (1 - u * u);
}

/** How large a flash `d` m from the eye may be, of its own size: its core at most a quarter of the picture's height. */
export const flashShare = (d: number): number => Math.max(0, Math.min(1, d / FULL));

export class BlastLight {
  private t = LASTS;
  private since = GAP;
  private k = 1;
  private readonly at = new THREE.Vector3();
  private was: { color: THREE.Color; distance: number } | null = null;
  private pool: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private held = 0;
  private readonly heldAt = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private ground: (x: number, z: number, y: number) => number) {}

  /**
   * A blast at `p`, `d` m from the eye; `k`: its size, a grenade's less than a rocket's. Returns how large its flash may be
   * (flashShare), 0 when another lit the picture less than a second ago.
   */
  flash(p: THREE.Vector3, k: number, d: number): number {
    if (this.since < GAP) return 0;
    const share = flashShare(d);
    this.t = this.since = 0;
    this.k = k * share;
    this.at.copy(p);
    return share;
  }

  /** A warm light that stays while something fires without a break (the turrets, world/gear/): each frame where, and how strong (0 to 1). A blast goes before it. */
  hold(p: THREE.Vector3, k: number): void {
    this.heldAt.copy(p);
    this.held = k;
  }

  /** Every frame, after the creature has set its lamp. */
  update(dt: number): void {
    this.since += dt;
    if (this.t >= LASTS) return this.stay();
    const lamp = spiritLamp(), glow = blastGlow(this.t), first = this.t === 0;
    this.t += dt;
    if (lamp) {
      if (first) this.was ??= { color: lamp.color.clone(), distance: lamp.distance };
      lamp.color.copy(WARM);
      lamp.distance = REACH * Math.max(0.4, this.k);
      lamp.position.set(this.at.x, this.at.y + 0.9 + 2 * this.t, this.at.z);
      lamp.intensity = (DAY + (NIGHT - DAY) * mood.night) * this.k * this.k * glow;
      if (this.t < LASTS || !this.was) return;
      lamp.color.copy(this.was.color);
      lamp.distance = this.was.distance;
      lamp.intensity = 0;
      this.was = null;
      return;
    }
    const pool = (this.pool ??= this.lay());
    if (first) pool.position.set(this.at.x, this.ground(this.at.x, this.at.z, this.at.y + 0.2) + 0.03, this.at.z);
    pool.visible = this.t < LASTS && this.at.y - pool.position.y < 2;
    pool.scale.setScalar(13 * this.k);
    pool.material.color.copy(WARM).multiplyScalar((0.55 + 0.35 * mood.night) * glow);
  }

  private stay(): void {
    const lamp = spiritLamp();
    if (!lamp || (this.held < 0.01 && !this.was)) return;
    if (this.held < 0.01) {
      lamp.color.copy(this.was!.color);
      lamp.distance = this.was!.distance;
      lamp.intensity = 0;
      this.was = null;
      return;
    }
    this.was ??= { color: lamp.color.clone(), distance: lamp.distance };
    lamp.color.copy(WARM);
    lamp.distance = 7;
    lamp.position.copy(this.heldAt);
    lamp.intensity = (1.5 + 7 * mood.night) * this.held;
  }

  private lay(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glowDot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }),
    );
    m.name = 'blast light';
    m.renderOrder = 1;
    m.raycast = () => {};
    m.userData.ignoreRay = m.userData.noAO = true;
    m.visible = false;
    this.scene.add(m);
    return m;
  }
}
