import type * as THREE from 'three';

/**
 * When a figure is posed again. A pose takes an eighth of a millisecond on a fast PC, and of thirty players in the village
 * most are behind you, behind a house or some streets away. Big games pose who isn't in the picture less often (Unreal
 * Engine's "update rate optimisation"). So another player's figure that wasn't drawn in the last picture waits REST.body
 * between two poses, and one of which only the shadow was drawn REST.shadow. The time adds up, so their steps are heard
 * when they should be. Drawn again, they are posed for every picture. Where they stand is never late: that isn't part of
 * the pose.
 *
 * And from FAR m on every second picture, from twice that every fourth, whoever looks.
 */
export const REST = { shadow: 0.045, body: 0.12 }; // s
export const FAR = 35;
/** The most time one pose makes up for (s). */
const MOST = 0.25;
/**
 * And the least: two pictures can come at one moment, and a foot that was led 3 cm on in between them went 30 m/s, and flew
 * up a metre in the next (29 Dec 2026). The second waits for it.
 */
export const LEAST = 0.0015;

export class PoseTurns {
  /** What was drawn of it since the last pose: 2 its body, 1 only its shadow, 0 nothing. */
  private drawn = 2;
  private posed = false;
  private passed = 0;
  private time = 0;

  /** Has what is drawn of `mesh` count. */
  watch(mesh: THREE.Object3D): void {
    mesh.onBeforeRender = () => void (this.drawn = 2);
    mesh.onBeforeShadow = () => void (this.drawn ||= 1);
  }

  /**
   * One picture (`dt` s) further, `far` m away: the time to pose it on by, or -1: not yet. `waits`: who nobody sees may
   * wait. `now`: it can't (they go down, or fire).
   */
  next(dt: number, far: number, waits: boolean, now: boolean): number {
    this.time += dt;
    this.passed++;
    const every = far > FAR * 2 ? 4 : far > FAR ? 2 : 1;
    const rest = !waits || this.drawn === 2 ? 0 : this.drawn ? REST.shadow : REST.body;
    if ((this.posed && this.time < LEAST) || (!now && (this.passed < every || this.time < rest))) return -1;
    const t = Math.min(this.time, MOST);
    this.time = this.passed = this.drawn = 0;
    this.posed = true;
    return t;
  }
}
