import type * as THREE from 'three';
import type { ModeView } from './ui/games';
import type { Blood, BloodDeps } from './world/blood';
import type { HorrorDeps, HorrorNight } from './world/horror';

/**
 * What the evening's part for sixteen and older adds to a page: horror night (world/horror.ts) and blood (world/blood.ts),
 * each with a tick of the host's (server/part2.mjs). The page learns of them from the game's state and from nothing else,
 * and only then fetches them. At every other time they are no code, no picture and no shader here, so the children's part
 * and the game on every other day carry nothing of it.
 */
export interface PartTwoDeps {
  horror: HorrorDeps;
  blood: BloodDeps;
  /** Into the world, and its shader made ready. */
  add: (mesh: THREE.Object3D) => void;
  /** One of them is in: the game's state once more, for it. */
  came: () => void;
}

const LOAD = { horror: () => import('./world/horror'), blood: () => import('./world/blood') };
/** ms after one didn't come in (the connection was gone) before a next state may ask again */
const AGAIN = 5000;

export class PartTwo {
  horror: HorrorNight | null = null;
  blood: Blood | null = null;
  private readonly deps: PartTwoDeps;
  private readonly load: typeof LOAD;
  private asked = new Set<'horror' | 'blood'>();

  constructor(deps: PartTwoDeps, load = LOAD) {
    this.deps = deps;
    this.load = load;
  }

  /** The game as the server tells it (main.ts followGame); true as a horror night begins. */
  follow(view: ModeView): boolean {
    if (view.horror === true) this.bring('horror', async () => (this.horror = new (await this.load.horror()).HorrorNight(this.deps.horror)));
    if (view.blood === true) this.bring('blood', async () => (this.blood = new (await this.load.blood()).Blood(this.deps.blood)));
    return this.horror?.follow(view) ?? false;
  }

  private bring(what: 'horror' | 'blood', get: () => Promise<{ mesh: THREE.Object3D }>): void {
    if (this.asked.has(what)) return;
    this.asked.add(what);
    get().then((it) => {
      this.deps.add(it.mesh);
      this.deps.came();
    }).catch((e) => {
      console.warn(`${what} not loaded`, e); // the game goes on without it
      setTimeout(() => this.asked.delete(what), AGAIN);
    });
  }
}
