import * as THREE from 'three';

/**
 * The mountain bikes of the track in the woods (Yoshi, 26 Dec 2026: "Make quad/mountainbike nicely and a cool track in the
 * woods"). world/bike.ts rides and draws them as it does the city bikes; here is what is theirs alone:
 *
 * - its numbers (`MTB`): lower geared, stronger brakes, 49 km/h down a hill, bars that turn in sharper where the ground
 *   banks, steeper slopes than the city bike takes;
 * - its height (`Springs.rise`): it falls as anything falls, so it leaves the ground over a lip when it goes faster than the
 *   ground bends away, and comes down on both wheels. A jump key hops it, and at a lip that takes it higher;
 * - its springs (`Springs.feel`): a fork of 140 mm and 130 mm at the back, each a damped spring between its wheel and the
 *   frame, and the rider a third, softer one on bent arms and legs. Nothing is played back: from the ground under the wheels
 *   and how the bike moves, so your own and everyone else's do it alike, and no rider's stance goes over the network;
 * - the rider's stance: on the saddle pedalling along a road; up on level pedals with bent elbows over rough ground, the
 *   saddle dropped out of the way, further back the steeper it goes down; tucked up in the air.
 */

/** What differs between the kinds of bike (m, m/s, rad). */
export interface BikeKind {
  model: string;
  parts: readonly string[];
  /** Its painted parts, and those that throw a shadow */
  painted: readonly string[];
  shadows: readonly string[];
  wb: number;
  wheel: number;
  /** Wheel turns per turn of the cranks: its lowest gear and its highest (bikeRider.ts gearAt) */
  gear: readonly [number, number];
  crank: number;
  /** The pedal's top over its spindle */
  sole: number;
  /** Pedalling adds nothing past `pedal`; `max`: the most at all, downhill */
  pedal: number;
  max: number;
  accel: number;
  power: number;
  /** The same at a sprint: nothing past `top` on the flat, a stronger pull and more power (bikeRider.ts) */
  sprint: { top: number; accel: number; power: number };
  /** Its rider up on the pedals at one: the hips over the ground and behind the middle (m), the lean over the bars (rad) */
  stands: { y: number; back: number; lean: number };
  brake: number;
  /** The steepest slope it feels, as rise per metre */
  slope: number;
  /** The furthest it leans into a bend (rad), and how soon: at a walking pace and at a sprint (1/s, bikeLean.ts) */
  lean: number;
  tips: readonly [number, number];
  /** On its stand (or in its rack) */
  parked: number;
  /** The camera behind it: m away, and more per m/s; over its ground */
  far: number;
  farther: number;
  over: number;
}

export const MTB_PARTS = ['FramePaint', 'Frame', 'SwingPaint', 'Swing', 'Shock', 'Post', 'Steer', 'Lower', 'WheelF', 'WheelR', 'Crank', 'PedalL', 'PedalR'] as const;

export const MTB: BikeKind = {
  model: '/models/mtb.glb', parts: MTB_PARTS, painted: ['FramePaint', 'SwingPaint'], shadows: ['FramePaint', 'SwingPaint', 'Steer', 'Lower', 'WheelF', 'WheelR'],
  wb: 1.2, wheel: 0.372, gear: [1.6, 2.95], crank: 0.17, sole: 0.012,
  pedal: 7.8, max: 13.5, accel: 2.8, power: 520, brake: 6.6, slope: 0.62, lean: 0.8, tips: [20, 14], parked: 0,
  sprint: { top: 12.2, accel: 4.4, power: 1700 }, stands: { y: 1.1, back: 0.22, lean: 1.05 },
  far: 3.7, farther: 0.1, over: 1.55,
};

const G = 9.81;
/** Up from the ground at a hop (m/s): 0.3 m on the flat. The rider goes down for `wind` s first. */
const HOP = { up: 2.4, wind: 0.09, again: 0.45 };
/** On the ground while no more than this over it (m): a lip has it off within a step or two. */
const STICKS = 0.003;
/** The springs: how far they go (m), how far a rider's weight has them in, how stiff (1/s2) and how damped (1/s). */
const SPRING = { travel: [0.14, 0.13], sag: 0.032, k: 170, d: 11 } as const;
/** The rider on arms and legs: how far down and up (m), how stiff and how damped. */
const BODY = { down: -0.24, up: 0.07, k: 95, d: 11.5 };
/** The dropper post: how far the saddle goes down as the rider stands up (m). */
const DROP = 0.15;
/** The hips standing on level pedals: over the wheels' ground and behind the middle (m); more back downhill, lower in the air. */
const STANCE = { y: 1.135, back: 0.36, lean: 0.62 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Springs {
  /** Up (m/s), and s off the ground (0: on it) */
  vy = 0;
  air = 0;
  /** How hard it last came down (m/s), for the frame it did */
  landed = 0;
  /** How far each spring is in (m), front then back */
  readonly comp: [number, number] = [0, 0];
  /** 0 on the saddle .. 1 up on the pedals */
  stand = 0;
  /** The frame's lift over where its wheels' ground has it (m, below 0: pressed in), and the nose's own turn (rad) */
  sink = 0;
  nod = 0;
  /** The rider's hips over the middle of the bike's ground (m), behind it, and the lean over the bars */
  hipY = 1.1;
  hipBack = 0.335;
  bow = 0.3;
  private wind = 0;
  private wait = 0;
  // Each end of the frame, on its spring; and the rider's hips on theirs.
  private readonly end = [{ y: NaN, v: 0 }, { y: NaN, v: 0 }];
  private body = { q: 0, v: 0 };
  private rough = 0;
  private lastY = NaN;
  private lastV = 0;
  private flew = false;

  /** Got on, put somewhere: at rest on the ground. */
  rest(): void {
    this.vy = this.air = this.landed = this.wind = this.wait = 0;
    this.end[0].y = this.end[1].y = this.lastY = NaN;
    this.body.q = this.body.v = this.lastV = 0;
  }

  /** The jump key: a hop, as soon as the rider has gone down for it. */
  hop(): void {
    if (this.wait <= 0 && this.air < 0.05) {
      this.wind = HOP.wind;
      this.wait = HOP.again;
      this.body.v -= 1.7;
    }
  }

  /**
   * `dt` s (short) of its height: at `y`, the ground under its wheels at `line` with a `slope` along its way, `v` m/s along
   * it. Returns the new height; `landed`: how hard it came down.
   */
  rise(y: number, line: number, slope: number, v: number, dt: number): number {
    this.wait -= dt;
    const follow = clamp(v * slope, -7, 7);
    if (this.wind > 0 && (this.wind -= dt) <= 0) {
      // Off a big lip it adds less; and one asked for just before a lip counts though the wheels have left it by now.
      const up = Math.max(follow, this.vy, 0);
      this.vy = up + HOP.up * (1 - clamp((up - 2) / 7, 0, 0.6));
      this.air = Math.max(this.air, 1e-3);
      return Math.max(y, line) + this.vy * dt;
    }
    const was = this.vy;
    this.vy -= G * dt;
    const to = y + this.vy * dt;
    if (to > line + (this.air > 0 ? 0 : STICKS)) {
      this.air += dt;
      return to;
    }
    if (this.air > 0.12) this.landed = Math.max(this.landed, follow - was);
    this.vy = follow;
    this.air = 0;
    // Up onto something low (a root, a plank's end) within a few steps, not in one.
    return line - y > 0.03 ? y + Math.max(0.03, (line - y) * 0.5) : line;
  }

  /**
   * One frame of its springs and its rider, as drawn: `y` where the bike is, `ground` under the front and the back wheel,
   * `pitch` its nose up, `v` m/s, `ridden`, `pedals` (they pedal), `soft` (off the road), `down` how steep it goes (rise per m),
   * `sprint` how far they are up over the bars for one (0..1), `gains` the speed it wins or loses (m/s2): braking, the
   * weight goes forward and the fork dives, pulling away the back sinks.
   */
  feel(dt: number, y: number, ground: readonly [number, number], v: number, ridden: boolean, pedals: boolean, soft: boolean, down: number, sprint = 0, gains = 0): void {
    const line = (ground[0] + ground[1]) / 2;
    const flying = y - line > 0.05;
    const vy = Number.isNaN(this.lastY) ? 0 : clamp((y - this.lastY) / dt, -9, 9);
    if (Number.isNaN(this.lastY) || Math.abs(y - this.lastY) > 1.5) {
      this.lastY = y;
      for (const i of [0, 1]) this.end[i] = { y: (flying ? y : ground[i]) - (ridden ? SPRING.sag : 0), v: 0 };
      this.body.q = this.body.v = 0;
    }
    // Off the ground and back on it, the wheels count from elsewhere: the springs stay as far in as they were (the nose jumped 10 degrees).
    else if (flying !== this.flew) for (const i of [0, 1]) this.end[i].y = (flying ? y : ground[i]) - this.comp[i];
    this.flew = flying;
    const up = (y - this.lastY) / dt;
    this.lastY = y;
    const n = Math.max(1, Math.ceil(dt * 240));
    const h = dt / n;
    for (const i of [0, 1] as const) {
      const e = this.end[i], sag = ridden ? Math.max(0.006, SPRING.sag + (i ? 0.0025 : -0.0065) * clamp(gains, -8, 4)) : 0;
      const wheel = flying ? y : ground[i];
      const from = wheel - up * dt;
      for (let s = 1; s <= n; s++) {
        const w = flying ? from + (wheel - from) * (s / n) : wheel;
        const c = w - e.y;
        // In the air the wheels hang: the spring pushes them out again, slowly.
        e.v += (SPRING.k * (c - (flying ? 0.004 : sag)) - SPRING.d * (e.v - (flying ? up : 0))) * h;
        e.y += e.v * h;
        const lim = SPRING.travel[i];
        if (w - e.y > lim) e.y = w - lim, (e.v = Math.max(e.v, up));
        else if (w - e.y < 0) e.y = w, (e.v = Math.min(e.v, Math.max(up, 0)));
      }
      this.comp[i] = clamp(wheel - e.y, 0, SPRING.travel[i]);
    }
    this.sink = -(this.comp[0] + this.comp[1]) / 2;
    this.nod = Math.atan2(this.comp[1] - this.comp[0], MTB.wb);
    // The rider: held by legs and arms as by a soft spring, so a bump comes up under them and a drop falls away.
    const push = clamp((vy - this.lastV) / dt, -40, 40);
    this.lastV = vy;
    const b = this.body;
    for (let s = 0; s < n; s++) {
      b.v += (-push * 0.55 - BODY.k * b.q - BODY.d * b.v) * h;
      b.q = b.q + b.v * h;
      if (b.q < BODY.down) b.q = BODY.down, (b.v = Math.max(0, b.v));
      if (b.q > BODY.up) b.q = BODY.up, (b.v = Math.min(0, b.v));
    }
    this.rough += (Math.min(1, Math.abs(push) / 9) - this.rough) * (1 - Math.exp(-dt * (Math.abs(push) > 6 ? 10 : 1.2)));
    // On the saddle or up on the pedals.
    const fast = clamp((Math.abs(v) - 1.5) / 2, 0, 1);
    const stands = !ridden ? 0 : flying ? 1 : fast * (pedals ? (soft ? clamp(0.55 + this.rough + (down > 0.1 ? 0.3 : 0), 0, 1) : clamp(this.rough * 1.5 - 0.3, 0, 1)) : soft ? 1 : clamp(-down * 8 + this.rough, 0, 1));
    this.stand += (stands - this.stand) * (1 - Math.exp(-dt * (stands > this.stand ? 6.5 : 3)));
    this.stand = Math.max(this.stand, sprint);
    const w = this.stand;
    const tuck = flying ? 1 : 0;
    // Going down: hips back and low, further over the bars so the arms still reach them; up: forward.
    const back = clamp(-down * 0.3, -0.04, 0.12);
    const steep = clamp(-down, 0, 0.45);
    const ease = 1 - Math.exp(-dt * 9);
    const { stands: race } = MTB, r = sprint * (1 - tuck);
    const to = (as: number, over: number) => as + (over - as) * r; // at a sprint: over the cranks and the bars
    this.hipY += (to(1.1 + (STANCE.y - 0.09 * tuck - 0.32 * steep - 1.1) * w, race.y - 0.2 * steep) - this.hipY) * ease;
    this.hipBack += (to(0.335 + (STANCE.back + back + 0.07 * tuck - 0.335) * w, race.back + back) - this.hipBack) * ease;
    this.bow += (to(0.34 + (STANCE.lean + 0.16 * tuck + 0.85 * steep + 0.4 * clamp(down, 0, 0.5) - 0.34) * w, race.lean) - this.bow) * ease;
  }

  /** Stopped dead at `v` m/s: the front in, the back up, the rider down onto arms and legs. */
  knock(v: number): void {
    this.end[0].v -= clamp(v * 0.16, 0, 1.5);
    this.end[1].v += clamp(v * 0.12, 0, 1.1);
    this.body.v -= clamp(v * 0.12, 0, 1);
  }

  /** The hips' own give on arms and legs (m), only as far as the rider stands. */
  get give(): number {
    return this.body.q * (0.12 + 0.88 * this.stand);
  }

  /** How far the saddle is down (m). */
  get drop(): number {
    return DROP * clamp(this.stand * 1.6, 0, 1);
  }
}

/** Where the model's moving parts turn and slide (tools/mtb.py's empties, in the bike's own space). */
export interface MtbMarks {
  pivot: THREE.Vector3;
  shockA: THREE.Vector3;
  shockB: THREE.Vector3;
  /** From the main pivot to the back axle */
  arm: THREE.Vector3;
}

/** m from the grip furthest off a rider's hips stay free, and how much further they come at most: past that no arm reaches. */
const HOLDS = { free: 0.72, more: 0.05 };
const _bars = new THREE.Vector3();

/** Hips standing on the pedals, no further from the two `grips` than hands on them let. */
export function heldBack(hips: THREE.Vector3, grips: readonly THREE.Vector3[]): THREE.Vector3 {
  const far = Math.max(hips.distanceTo(grips[0]), hips.distanceTo(grips[1])), over = far - HOLDS.free;
  if (over <= 0) return hips;
  _bars.addVectors(grips[0], grips[1]).multiplyScalar(0.5).sub(hips);
  const most = HOLDS.free + HOLDS.more * (1 - Math.exp(-over / HOLDS.more)), wide = far * far - _bars.lengthSq();
  return hips.addScaledVector(_bars, 1 - Math.sqrt(Math.max(0.01, most * most - wide)) / _bars.length());
}

/** The seat tube's way up (76 degrees, tools/mtb.py SEAT), in the GLB's axes. */
const TUBE = new THREE.Vector3(0, Math.sin((76 * Math.PI) / 180), Math.cos((76 * Math.PI) / 180));
const _to = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The swing's turn about its pivot (rad, + brings the wheel up) that takes the back wheel up by `c` m. */
export function swingTurn(m: MtbMarks, c: number): number {
  const r = Math.hypot(m.arm.y, m.arm.z);
  const at = Math.atan2(m.arm.y, m.arm.z);
  return Math.asin(clamp((m.arm.y + c) / r, -1, 1)) - at;
}

/** Into `out`, in the bike's own space: a part of the back triangle (its rest place `rest`) with the wheel up by `c` m. */
export function swung(m: MtbMarks, rest: THREE.Matrix4, c: number, out: THREE.Matrix4): THREE.Matrix4 {
  const a = -swingTurn(m, c);
  return out.makeTranslation(m.pivot.x, m.pivot.y, m.pivot.z).multiply(_rot.makeRotationX(a)).multiply(_off.makeTranslation(-m.pivot.x, -m.pivot.y, -m.pivot.z)).multiply(rest);
}
const _rot = new THREE.Matrix4();
const _off = new THREE.Matrix4();

/** Into `out`: the shock between the frame and the yoke, squeezed as short as that is with the wheel up by `c` m. */
export function shockAt(m: MtbMarks, c: number, out: THREE.Matrix4): THREE.Matrix4 {
  const a = -swingTurn(m, c);
  _to.copy(m.shockB).sub(m.pivot).applyMatrix4(_rot.makeRotationX(a)).add(m.pivot).sub(m.shockA);
  const long = _to.length();
  const rest = m.shockB.distanceTo(m.shockA);
  // The model lies along Blender's +Y, the GLB's -z.
  _to.multiplyScalar(-1 / long);
  _x.crossVectors(UP, _to).normalize();
  _y.crossVectors(_to, _x);
  return out.makeBasis(_x, _y, _to.multiplyScalar(long / rest)).setPosition(m.shockA);
}

/** Into `out`: the post with the saddle, `drop` m down along the seat tube. */
export function postAt(rest: THREE.Matrix4, drop: number, out: THREE.Matrix4): THREE.Matrix4 {
  return out.makeTranslation(0, -TUBE.y * drop, -TUBE.z * drop).multiply(rest);
}

/** The saddle's own way down (m) for `drop`, into `v`. */
export const lowered = (v: THREE.Vector3, drop: number): THREE.Vector3 => v.addScaledVector(TUBE, -drop);
