/**
 * A shot in the body of the one who fires it (net/swat.ts), 24 Dec 2026. Filmed from behind, every gun moved the figure
 * alike: 5 cm back and 7 degrees up within a single frame, gone in an eighth of a second, a shotgun as a pistol. A real
 * one comes through the hands first (the gun back, its barrel up), then into the shoulder, and with a big one the whole
 * upper body gives and the knees with it, each a little later than the one before. A burst holds the shoulder back and
 * shakes it there. So: two springs a gun, the arms' and the slower body's, pushed by each shot; a push reaches its
 * height after 1/`arms` and 1/`body` s, never at once. The same for everyone's figure: the shot itself is all it needs.
 *
 * Only what is drawn: the shot has left along the aim it had. No page: tested in Node (recoil.test.mjs).
 */
import type { WeaponId } from '../weapon';

interface Rock {
  /** The gun back (m) and its barrel up (rad), at the most, by one shot */
  push: number;
  up: number;
  /** The right shoulder back (rad), the chest back (rad), the hips down into the knees (m) */
  turn: number;
  lean: number;
  sink: number;
  /** How quick the arms and the body are (1/s) */
  arms: number;
  body: number;
}

export const ROCK: Record<WeaponId, Rock> = {
  pistol: { push: 0.04, up: 0.17, turn: 0.015, lean: 0.03, sink: 0.003, arms: 30, body: 18 },
  rifle: { push: 0.026, up: 0.035, turn: 0.03, lean: 0.015, sink: 0.003, arms: 30, body: 18 },
  shotgun: { push: 0.07, up: 0.17, turn: 0.14, lean: 0.085, sink: 0.028, arms: 18, body: 11 },
  sniper: { push: 0.07, up: 0.13, turn: 0.15, lean: 0.09, sink: 0.028, arms: 17, body: 10 },
  bazooka: { push: 0.05, up: 0.09, turn: 0.07, lean: 0.07, sink: 0.03, arms: 15, body: 9 },
  launcher: { push: 0.06, up: 0.13, turn: 0.11, lean: 0.065, sink: 0.022, arms: 18, body: 11 },
  laser: { push: 0.01, up: 0.012, turn: 0.008, lean: 0.005, sink: 0, arms: 30, body: 18 },
};

const PARTS = ['push', 'up', 'turn', 'lean', 'sink'] as const;
type Part = (typeof PARTS)[number];

export class Recoil {
  /** Where each is now (see Rock) */
  push = 0;
  up = 0;
  turn = 0;
  lean = 0;
  sink = 0;
  private v: Record<Part, number> = { push: 0, up: 0, turn: 0, lean: 0, sink: 0 };
  private arms = 20;
  private body = 12;
  private still = true;

  /** One shot of `w`. `share` (0..1): how much of it the body takes (braced on a knee, less). */
  shot(w: WeaponId, share = 1): void {
    const r = ROCK[w] ?? ROCK.pistol;
    this.arms = r.arms;
    this.body = r.body;
    this.still = false;
    // A critically damped spring pushed from rest at e times its height and quickness comes just that high.
    for (const k of PARTS) this.v[k] += Math.E * (k === 'push' || k === 'up' ? r.arms : r.body * share) * r[k];
  }

  step(dt: number): void {
    if (this.still || !(dt > 0)) return;
    let most = 0;
    for (const k of PARTS) {
      const w = k === 'push' || k === 'up' ? this.arms : this.body;
      const x = this[k];
      const v = this.v[k];
      const fade = Math.exp(-w * dt);
      this[k] = (x + (v + w * x) * dt) * fade;
      this.v[k] = (v - w * (v + w * x) * dt) * fade;
      most = Math.max(most, Math.abs(this[k]), Math.abs(this.v[k]) * 0.02);
    }
    if (most < 1e-4) this.clear();
  }

  clear(): void {
    for (const k of PARTS) this[k] = this.v[k] = 0;
    this.still = true;
  }
}
