import type * as THREE from 'three';

/**
 * Riding seen from your own eyes: on a bike, a mountain bike, a quad and a horse, one camera for all four.
 *
 * The big first-person games show what you hold: the bars and your hands on them, the horse's neck, its ears and the
 * reins. Straight ahead a game's view reaches 36 degrees down; a rider's hands hang at 55 to 65. So the eyes sit a hand's
 * breadth behind where a head would be and look a little down (`ahead`, `down`), and your own figure, which nobody else sees
 * so, sits back with longer arms (`sits`, `arms`): no chest or shoulder comes into the picture, only your forearms. As you
 * look down all of it goes to where it really is: over your knees, the arms as long as they are.
 *
 * A rider's head steadies itself: legs and arms take the bumps and the eyes stay on the way ahead. So the height follows
 * the hips without their shaking, and the nose's and the lean's turns come later and by a part; the bars shake under a calm
 * view, not the view. With Camera movement on Off (or less motion asked of the device) it is calmer still, and level.
 *
 * Only your own picture: nothing goes over the network. Plain numbers, tested without a page (riderEyes.test.mjs).
 */
export interface Spot {
  /** The eyes from the hips (m): ahead and up, looking along the way, and looking down at yourself */
  ahead: number;
  up: number;
  near: readonly [ahead: number, up: number];
  /** rad they look down by themselves */
  down: number;
  /** Your own figure looking along the way: its arms so many times as long, their shoulders up to so much lower (m), and how far it leans over the bars (rad) */
  arms: number;
  low: number;
  sits: number;
  /** The hips from the middle between the two grips, sitting still (m): behind it and over it. On a horse: how much further ahead and up the hands hold the reins */
  seat: readonly [behind: number, over: number];
  /** Its hands' way over the grips turned up and forward by so much (0: as anyone's), so that from above the cuffs don't hide them */
  wrists: readonly [up: number, ahead: number];
  /** The view this much wider than on foot */
  wide: number;
  /** How much of the nose's and of the lean's turn the head goes with */
  pitch: number;
  roll: number;
}

export const SPOTS = {
  bike: { ahead: -0.07, up: 0.66, near: [0.2, 0.7], down: 0.4, arms: 1.1, low: 0.8, sits: -0.9, seat: [0.426, 0.063], wrists: [0.1, 0.7], wide: 1.06, pitch: 0.7, roll: 0.45 },
  mtb: { ahead: -0.05, up: 0.66, near: [0.24, 0.68], down: 0.37, arms: 1.1, low: 0.8, sits: -0.9, seat: [0.55, 0.05], wrists: [0.6, 0], wide: 1.06, pitch: 0.7, roll: 0.45 },
  quad: { ahead: -0.12, up: 0.6, near: [0.2, 0.7], down: 0.35, arms: 1.3, low: 0.35, sits: -1.25, seat: [0.315, -0.195], wrists: [0, 0], wide: 1.06, pitch: 0.7, roll: 0.5 },
  horse: { ahead: 0, up: 0.7, near: [0.14, 0.76], down: 0.34, arms: 1.25, low: 0.3, sits: -0.7, seat: [0.13, 0.06], wrists: [0, 0], wide: 1, pitch: 0.5, roll: 0.6 },
} as const satisfies Record<string, Spot>;

/** How soon the head follows (1/s): its height, the ground's own rise, the nose, the lean; and how far it may stay behind (`most` m, `tips` rad: the bars don't leave the picture over a crest). Calm: for less motion. */
export const STEADY = {
  high: 5, climb: 3, nose: 5, lean: 7, most: 0.08, tips: 0.13,
  calm: { high: 3.5, climb: 2.5, nose: 2.5, lean: 4, most: 0.1, tips: 0.2, roll: 0 },
} as const;
/** Further than this in one frame (m) it was put somewhere else: no way there. */
const PUT = 0.7;
/** Looking down this far (rad under the way ahead): the eyes begin to come forward, and are there. */
const BOW = [0.12, 0.85] as const;
/** The arms then: a little longer still, so that they hold on over the bars. */
const NEAR_ARMS = 1.1;
/** Standing up, sliding back or leaning in, the eyes go this share of the way with the hips: the bars and your hands stay in the picture. */
const FREE = 0.2;
/** The body stays with the head, not with the nose: it leans back by so many times what the nose dips further than the head. */
const WITH_HEAD = 1.3;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The bars in your hands on rough ground, at its hardest: turned (rad) and up (m); `follow`: how soon another surface is felt (1/s). */
export const TREMBLE = { turn: 0.013, up: 0.0032, follow: 6 };

/** The road in the bars: they tremble under a view that hardly does. Only on your own, seen from your own eyes. */
export class Tremble {
  turn = 0;
  up = 0;
  private hard = 0;
  private beats = 0;

  /** `road`: how it shakes what you ride (world/roadFeel.ts rattle); `much`: the strength of Camera movement, 0 none. */
  step(dt: number, road: { hard: number; rate: number } | null, much: number): this {
    this.hard += ((road?.hard ?? 0) * Math.min(1, much) - this.hard) * (1 - Math.exp(-dt * TREMBLE.follow));
    this.beats = (this.beats + dt * (road?.rate ?? 0) * Math.PI * 2) % 1e4;
    if (this.hard < 0.002 || much <= 0) return this.rest();
    const t = this.beats; // (beats that never line up)
    this.turn = this.hard * TREMBLE.turn * (0.6 * Math.sin(t * 0.83) + 0.4 * Math.sin(t * 1.37 + 1));
    this.up = this.hard * TREMBLE.up * (0.6 * Math.sin(t * 1.13 + 2) + 0.4 * Math.sin(t * 0.61));
    return this;
  }

  rest(): this {
    this.turn = this.up = 0;
    return this;
  }
}

/** What the head goes by this frame: the hips (m, world), the way (a camera's yaw), nose up and leant over to the right (rad). */
export interface Rides {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}
/** Where they look from there: to the left, up (rad); `back`: over the shoulder. */
export interface Looks {
  yaw: number;
  tilt: number;
  back?: boolean;
}

export class RiderEyes {
  private y = NaN;
  private rise = 0;
  private last = NaN;
  private nose = 0;
  private lean = 0;
  /** How far down at yourself you look (0 along the way .. 1) */
  bow = 0;

  /** Off it, or looking from elsewhere: the next frame starts afresh. */
  rest(): void {
    this.y = NaN;
    this.bow = 0;
  }

  /** Your own figure's arms (net/swat.ts Pose.arms), and its lean over the bars (rad) where it would `lean` (as everyone else sees it). */
  arms(s: Spot): { long: number; low: number; free: number } {
    return { long: s.arms + (NEAR_ARMS - s.arms) * this.bow, low: s.low, free: 1 - this.bow };
  }
  /** `pitch`: how far the nose is up; its body goes back as that dips under the head, so that no chest tips into the picture. */
  leans(lean: number, s: Spot, pitch = 0): number {
    const sits = Math.max(-1.5, s.sits + (pitch - this.nose) * WITH_HEAD);
    return sits + (lean - sits) * this.bow;
  }

  /**
   * Where your own hips are drawn while you look from their eyes, into `hips` (world): near the place they have sitting
   * still, by the two `grips`; as they really are looking down. `yaw` and `pitch` (nose up): the bike's or the quad's.
   */
  settle(hips: THREE.Vector3, grips: readonly THREE.Vector3[], yaw: number, pitch: number, s: Spot): THREE.Vector3 {
    const c = Math.cos(pitch), n = Math.sin(pitch), [behind, over] = s.seat;
    const back = -behind * c - over * n, up = over * c - behind * n, w = (1 - FREE) * (1 - this.bow);
    hips.x += ((grips[0].x + grips[1].x) / 2 - Math.sin(yaw) * back - hips.x) * w;
    hips.y += ((grips[0].y + grips[1].y) / 2 + up - hips.y) * w;
    hips.z += ((grips[0].z + grips[1].z) / 2 - Math.cos(yaw) * back - hips.z) * w;
    return hips;
  }

  /**
   * How far (m) your own body goes down from hips at the height `y` (world), to stay with your head. Thrown up off a ramp the
   * bike comes first and the eyes a hand's breadth later: your chest came up at them, right across the picture. Looking along
   * the way it is never nearer to them than sitting still. After this frame's `place`.
   */
  keeps(y: number): number {
    return Number.isNaN(this.y) ? 0 : Math.max(0, y - this.y) * (1 - this.bow);
  }

  /** One frame of the head's own balance. */
  steady(dt: number, r: Rides, s: Spot, calm: boolean): void {
    const f = calm ? STEADY.calm : STEADY;
    const pitch = r.pitch * s.pitch, roll = r.roll * (calm ? STEADY.calm.roll : s.roll);
    if (Number.isNaN(this.y) || Math.abs(r.y - this.last) > PUT) {
      this.y = r.y;
      this.rise = 0;
      this.nose = pitch;
      this.lean = roll;
    } else if (dt > 0) {
      const k = (rate: number) => 1 - Math.exp(-Math.min(dt, 0.1) * rate);
      // Up a slope it keeps up (the climb is known), a bump it lets pass.
      this.rise += ((r.y - this.last) / dt - this.rise) * k(f.climb);
      this.y += this.rise * dt;
      this.y += (r.y - this.y) * k(f.high);
      this.y = clamp(this.y, r.y - f.most, r.y + f.most);
      this.nose = clamp(this.nose + (pitch - this.nose) * k(f.nose), pitch - f.tips, pitch + f.tips);
      this.lean += (roll - this.lean) * k(f.lean);
    }
    this.last = r.y;
  }

  /** The camera at the eyes this frame. */
  place(camera: THREE.Object3D, dt: number, r: Rides, look: Looks, s: Spot, calm: boolean): void {
    this.steady(dt, r, s, calm);
    const bow = this.bow = smooth(BOW[0], BOW[1], -look.tilt) * Math.max(0, Math.cos(look.yaw));
    const a = s.ahead + (s.near[0] - s.ahead) * bow, u = s.up + (s.near[1] - s.up) * bow;
    // Over the hips as the nose goes up and down, so that the bars stay where they are in the picture.
    const c = Math.cos(this.nose), n = Math.sin(this.nose), ahead = a * c - u * n, up = u * c + a * n;
    const side = Math.sin(r.roll) * up; // over the hips as they lean
    const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
    camera.position.set(r.x + fx * ahead - fz * side, this.y + up * Math.cos(r.roll), r.z + fz * ahead + fx * side);
    camera.rotation.set(clamp(this.nose - s.down + look.tilt, -1.5, 1.5), r.yaw + look.yaw + (look.back ? Math.PI : 0), -this.lean, 'YXZ');
  }
}
