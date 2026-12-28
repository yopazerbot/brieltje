import { GAITS, type Tread } from './tread';

/**
 * Who treads where: everyone near the eye, on foot, on hooves or on wheels, writes in the map the plants bend by (world/tread.ts).
 */

/** Someone, somewhere: `who` is the same object from frame to frame, y the feet's height. */
export type Treading = (who: object, x: number, y: number, z: number) => void;

interface Wheeled {
  x: number;
  y: number;
  z: number;
  yaw: number;
  ready: boolean;
  spec: { width: number; length: number };
}

/** Everyone the plants can give way to (main.ts hands them in). */
export interface Everyone {
  /** You, on your own feet; null: at a wheel, in a saddle, in the air */
  me: () => { x: number; z: number; feet: number } | null;
  people: ((at: Eye, r: number, by: Treading) => void)[];
  horses: (at: Eye, r: number, by: Treading) => void;
  cats: (at: Eye, r: number, by: Treading) => void;
  bikes: () => { id: string; x: number; y: number; z: number }[];
  cars: () => readonly Wheeled[];
}
type Eye = { x: number; y: number; z: number };

/** m: how far off anybody still counts, just inside the square (world/tread.ts) */
const REACH = 18;

/** Every frame: who is near walks, rides or drives through the plants (world/tread.ts). The tyres come by `wheels`. */
export class Treaders {
  /** A car's second end, and each bicycle, as things of their own */
  private rear = new WeakMap<object, object>();
  private bikes = new Map<string, object>();

  constructor(private tread: Tread, private all: Everyone) {}

  /** A car's four wheels, each frame it rolls (car.ts `tracks`); `up`: off the ground. */
  wheels(wheels: readonly { x: number; y: number; z: number }[], up: boolean, dt: number): void {
    if (up || !this.tread.on) return;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      this.tread.go(w, w.x, w.y, w.z, GAITS.tyre, dt, i > 1 ? 4.5 : 1.5);
    }
  }

  update(dt: number, eye: Eye): void {
    const { tread, all } = this;
    if (!tread.on) return;
    const person: Treading = (who, x, y, z) => tread.go(who, x, y, z, GAITS.person, dt, 5);
    const me = all.me();
    if (me) person(this, me.x, me.feet, me.z);
    for (const some of all.people) some(eye, REACH, person);
    all.horses(eye, REACH, (who, x, y, z) => tread.go(who, x, y, z, GAITS.horse, dt, 7));
    all.cats(eye, REACH, (who, x, y, z) => tread.go(who, x, y, z, GAITS.cat, dt));
    for (const b of all.bikes()) {
      let who = this.bikes.get(b.id);
      if (!who) this.bikes.set(b.id, (who = {}));
      tread.go(who, b.x, b.y, b.z, GAITS.bike, dt, 4.5);
    }
    for (const c of all.cars()) {
      if (!c.ready || Math.abs(c.x - eye.x) > REACH + 3 || Math.abs(c.z - eye.z) > REACH + 3) continue;
      let rear = this.rear.get(c);
      if (!rear) this.rear.set(c, (rear = {}));
      // Bumper and belly: what is taller than its clearance goes along with it and springs up behind.
      const half = c.spec.width / 2;
      const as = { ...GAITS.belly, aside: half * 1.08, under: half * 0.9 };
      const off = c.spec.length / 2 - half * 0.7;
      const fx = -Math.sin(c.yaw) * off, fz = -Math.cos(c.yaw) * off;
      tread.go(c, c.x + fx, c.y, c.z + fz, as, dt);
      tread.go(rear, c.x - fx, c.y, c.z - fz, as, dt);
    }
    tread.update(dt, eye);
  }
}
