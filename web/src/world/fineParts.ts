import type * as THREE from 'three';
import type { HouseFine } from './houseFine';
import type { LampSpot } from './lampLight';

/**
 * The fine pieces round a hand-made house (world/houseFine.ts): their code and their file fetched when someone comes within
 * sight of the house on Medium or up, never on a phone. Once: a failed fetch is tried again half a minute later.
 */
const FETCH = 200;

export class FineParts {
  private made: HouseFine | null = null;
  private wait = 0;

  /** `at`: the house (x, z); `url`: its pieces, in the model's own space; `lamps`: gets its own lamps, for what comes near them. */
  constructor(private readonly model: THREE.Object3D, private readonly at: readonly [number, number], private readonly url: string, private readonly prepare: (o: THREE.Object3D) => Promise<unknown>, private readonly lamps: (own: LampSpot[]) => void) {}

  /** Each frame: `on` on Medium and up; `night` 0 (day) to 1; `now` in ms. */
  update(eye: THREE.Vector3, night: number, on: boolean, now: number): void {
    if (this.made) return this.made.update(eye, night, on, now);
    if (!on || now < this.wait || Math.hypot(eye.x - this.at[0], eye.z - this.at[1]) > FETCH) return;
    this.wait = Infinity;
    void import('./houseFine')
      .then(async ({ HouseFine }) => {
        const fine = new HouseFine(this.model, this.url, this.prepare, this.lamps);
        await fine.load();
        this.made = fine;
      })
      .catch(() => (this.wait = now + 30000));
  }
}
