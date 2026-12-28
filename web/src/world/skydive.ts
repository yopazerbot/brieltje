import * as THREE from 'three';
import { DROP } from '../../shared/parachute.mjs';
import { ANGLES, ARM_AT, AT, LEG_AT, clamp, pose, type Person, type Pose } from './bodyPose';

/**
 * How a body moves in a drop, from the step out to the touchdown (world/parachutes.ts flies it, world/bodyPose.ts lays it on
 * the figure's joints). Rebuilt on joint angles (Yoshi, 28 Dec 2026: "character movement still needs a serious improvement,
 * while falling from the sky"): every pose is one a skydiver takes, by the training books of the sport's associations.
 *
 * Free fall. The box: belly to earth, the hips lowest in an arch, upper arms out level with the shoulders and elbows bent
 * square, hands a little under the eyes, knees shoulder width apart and bent some 45 degrees, the feet hardly wider, toes
 * pointed, chin up. From it the track (flat, arms swept back with the palms to the earth, legs straight), the dive (head
 * first, all in line), the back slide (arms reached out ahead, shins up), and the slide and the turn (the shoulders banked
 * into it, the knee on the other side pressed down). What the player asks shows in the order a body does it: the head looks there, the shoulders and arms
 * bank, the hips and legs come after, and the heading follows last.
 *
 * Opening: the right hand reaches back to the handle under the pack while the left goes over the head, and throws; the lines
 * stretch, the shoulders are pulled up, the legs swing down and through, and the hands go up to the steering toggles.
 * Under the canopy the body hangs from its shoulders with its own weight, and flares with both hands down to the hips.
 *
 * Nothing is played from a recording and nothing holds still: each joint is on a spring of its own (HOLD), the air pushes on
 * all of them, slowly for the balance and quickly for the flutter (AIR), with a gust now and then.
 */

/** What a drop asks of the body this moment. */
export interface DropMove {
  /** What the player asks: to track ahead (1) or slide back (-1), to slide to the right (-1..1), to dive */
  ahead: number;
  side: number;
  dive: number;
  /** Where the view looks (rad): up from level; and how far it turned to the left since the last step */
  gaze: number;
  turned: number;
  /** The air's speed past the body (m/s) */
  wind: number;
  /** Seconds since the canopy began to open, or null in the free fall */
  openT: number | null;
  /** Under the canopy: the steering to the right (-1..1), braking (0..1), and gliding faster (0..1) */
  steer: number;
  brake: number;
  fast: number;
  /** The feet over the ground (m) */
  air: number;
  /** Seconds since the touchdown, or null in the air */
  landed: number | null;
}

// ---- The poses (degrees; world/bodyPose.ts has what each means).
const BOX = pose({ arch: 27 }, { lift: 87, plane: -7, roll: 66, elbow: 84, turn: 6, wrist: 14, curl: 0.1, fan: 7 }, { flex: -2, out: 11, spin: 9, knee: 50, point: 38 });
const TRACK = pose({ arch: 3 }, { lift: 36, plane: -16, roll: 26, elbow: 9, turn: -52, wrist: 8, curl: 0.16, fan: 1 }, { flex: -3, out: 7, spin: 7, knee: 7, point: 47 });
const DIVE = pose({ arch: 1 }, { lift: 15, plane: -34, roll: 12, elbow: 12, turn: -8, wrist: 2, curl: 0.3, fan: 0 }, { flex: -2, out: 2, spin: 4, knee: 4, point: 49 });
const SLIP = pose({ arch: 12 }, { lift: 100, plane: 30, roll: 58, elbow: 46, turn: 12, wrist: 24, curl: 0.06, fan: 9 }, { flex: 10, out: 13, spin: 8, knee: 84, point: 22 });
/** Just out of the door or off the edge: upright, a leg still up from the step, the arms flung out for balance. */
const STEP = pose({ arch: -6, nod: -6 }, { elbow: 46, wrist: 10, curl: 0.2, fan: 6 }, {}, { lift: 112, plane: 22, roll: 48, flex: 46, out: 12, knee: 72, point: 14 }, { lift: 78, plane: 40, roll: 18, flex: -8, out: 9, knee: 26, point: 34 });
const TUMBLE = pose({ arch: 16, nod: 14 }, { lift: 124, plane: -4, roll: 58, elbow: 34, wrist: 18, curl: 0.08, fan: 9 }, { flex: 22, out: 18, spin: 9, knee: 74, point: 24 });
/** Opening: the left hand over the head to balance the right one at the handle; the throw; and the jerk as the lines pull tight. */
const BALANCE = pose({}, {}, {}, { lift: 146, plane: 24, roll: 60, elbow: 62 });
const THROW = pose({}, {}, {}, {}, { lift: 74, plane: -30, roll: 18, elbow: 20, turn: -12, wrist: -8, curl: 0.05 });
const JERK = pose({ arch: -14, nod: 22 }, { lift: 126, plane: 26, roll: 62, elbow: 40, turn: 10, wrist: 6, curl: 0.12, fan: 7 }, { flex: 26, out: 12, spin: 8, knee: 30, point: 26 });
/** Under the canopy, the arms aside (they go by the toggles), a leg a little ahead of the other; and ready for the ground. */
const HANG = pose({ arch: 3 }, { lift: 78, plane: 30, roll: 74, elbow: 104, turn: 40, wrist: 6, curl: 0.95 }, { out: 7, spin: 7, point: 27 }, { flex: 17, knee: 21 }, { flex: 10, knee: 29 });
const READY = pose({ arch: 0 }, { lift: 78, plane: 30, roll: 74, elbow: 104, turn: 40, wrist: 6, curl: 0.95 }, { out: 5, spin: 7, point: 2 }, { flex: 23, knee: 24 }, { flex: 8, knee: 32, point: 10 });

/** The body's own turn from standing (degrees ahead round the hips): flat on the wind at 90. */
const LIES = { box: 84, track: 101, dive: 154, slip: 70, step: 22, tumble: 116, hang: -5 };
/** A slide or a turn at its fullest: the body's bank, and what the arm and leg on the low side do; the high side does the opposite, `high` of it. */
const BANK = { slide: 25, turn: 19, bend: 7, twist: 9, plane: 21, roll: 13, lift: 7, elbow: 10, knee: 15, flex: 9, high: 0.6 };
/** The heading comes after the view (1/s, how damped), at most this far behind it (degrees); that far (`full`) the body banks all it can into the turn. */
const HEADING = { rate: 4.4, damping: 0.8, most: 72, full: 34, chest: 0.24 };

/** How quickly each joint goes where it should (1/s) and how damped (1: no overshoot): the head first, the feet last. */
const HOLD: Record<string, [number, number]> = {
  arch: [6.5, 0.75], bend: [7.5, 0.7], twist: [8, 0.75], nod: [9, 0.85], tilt: [8, 0.8], look: [10, 0.9],
  lift: [7.5, 0.6], plane: [8, 0.55], roll: [8, 0.55], elbow: [8.5, 0.6], turn: [9, 0.75], wrist: [11, 0.5], cock: [10, 0.6], curl: [13, 0.85], fan: [10, 0.8],
  flex: [5.6, 0.55], out: [5.4, 0.55], spin: [5.4, 0.65], knee: [5.8, 0.5], point: [7.5, 0.6],
};
/** The air on a joint in a full fall (degrees): the slow balancing, and the quick flutter of what is light and at the end. */
const AIR: Record<string, [number, number]> = {
  arch: [1.6, 0], bend: [1.8, 0], twist: [2.2, 0], nod: [2.2, 0.25], tilt: [2, 0.2], look: [3.4, 0],
  lift: [3.6, 0.35], plane: [4.4, 0.6], roll: [5.4, 0.9], elbow: [5, 0.7], turn: [5, 0.8], wrist: [7, 2.4], cock: [3, 0.9], curl: [0.05, 0.025], fan: [1.5, 0.8],
  flex: [2.6, 0.35], out: [2.2, 0.3], spin: [2.4, 0.4], knee: [5.6, 0.8], point: [5, 2.2],
};
/** And on the whole body: rolling, pitching, turning (degrees) and rising (m). */
const SWAY = { bank: 2.3, pitch: 1.9, yaw: 1.8, lift: 0.03 };
/** A gust every so many seconds: a push on one side's limbs (degrees/s). */
const GUST = { every: [2.6, 6.5], bank: 26, arm: 70, leg: 42 };

/** The hands on the toggles, beside a standing body, m from its middle to the side, from the shoulders up, and ahead: let up by the ears, half down, and all the way at the hips. */
const TOGGLE = [new THREE.Vector3(0.24, 0.29, 0.1), new THREE.Vector3(0.3, 0.02, 0.21), new THREE.Vector3(0.265, -0.4, 0.13)];
/** Where the elbows point, hands up and hands down. */
const ELBOW = [new THREE.Vector3(0.75, -0.62, -0.18), new THREE.Vector3(0.62, -0.1, -0.78)];
/** The handle, at the bottom of the pack on the right (m, standing, from the pelvis: out to the right, up, ahead). */
const HANDLE = new THREE.Vector3(0.13, 0.1, -0.2);
const BEHIND = new THREE.Vector3(0.7, 0.35, -0.6);
/** When (s from the canopy's start) the hands reach, throw and go to the toggles, the pack is empty, and the lines pull the body up. */
export const OPENS = { reach: [0, 0.3], throws: [0.32, 0.48], empty: 0.46, tight: 0.62, up: [1, 1.55], glides: 1.8 };
/**
 * The second of the canopy's own clip (Deploy) shown `open` s from its start. The clip throws the pilot chute at 0.19 s: no arm
 * is at the handle and back that quickly. So its beginning takes longer, and it has caught up by the time the canopy brakes hard.
 */
export function unpacked(open: number): number {
  const at = [[0, 0], [OPENS.throws[0], 0.19], [OPENS.throws[1], 0.35], [OPENS.tight, 0.5], [1.05, 1.05]];
  const i = at.findIndex(([o]) => open < o);
  if (i < 1) return i ? open : 0;
  const [o0, c0] = at[i - 1], [o1, c1] = at[i];
  return c0 + ((c1 - c0) * (open - o0)) / (o1 - o0);
}

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/** Slow and never the same: three waves that don't fit each other. `k`: which one of them all. */
const drift = (t: number, k: number): number => 0.5 * Math.sin(t * 1.9 + k * 1.7) + 0.3 * Math.sin(t * 3.13 + k * 4.1) + 0.2 * Math.sin(t * 4.9 + k * 2.9);
const flutter = (t: number, k: number): number => Math.sin(t * (37 + (k % 5) * 2.3) + k * 2.3) * (0.55 + 0.45 * Math.sin(t * 5.3 + k * 3.7));

interface Spring {
  a: number;
  v: number;
}
/** Towards `to`: `rate` 1/s, `damping` 1 without overshoot. In short steps, so a slow picture ends in the same place. */
function spring(s: Spring, to: number, rate: number, damping: number, dt: number): void {
  const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (rate * rate * (to - s.a) - 2 * damping * rate * s.v) * h;
    s.a += s.v * h;
  }
}

/** Each angle's name, for its spring and its air. */
const KIND: string[] = (() => {
  const names = Object.keys(AT) as (keyof typeof AT)[];
  const [trunk, arm, leg] = [names.slice(0, ARM_AT[0]), names.slice(ARM_AT[0], ARM_AT[1]), names.slice(ARM_AT[1])];
  return [...trunk, ...arm, ...arm, ...leg, ...leg];
})();

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _pole = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const RAD = Math.PI / 180;

export class Skydive {
  /** The joints now, before the air and the hands' reach; where they are going; and what is laid on the figure */
  private readonly now = pose();
  private readonly speed = new Float64Array(ANGLES);
  private readonly to = pose();
  readonly laid: Pose = pose();
  private readonly held: Pose = pose();
  /** The whole body: turned ahead round the hips (0 upright, 90 flat), rolled to the right, and its heading left of the view (degrees) */
  readonly pitch: Spring = { a: LIES.box, v: 0 };
  readonly bank: Spring = { a: 0, v: 0 };
  readonly yaw: Spring = { a: 0, v: 0 };
  /** The canopy over it: rolled into the turn and tipped back (degrees), round the shoulders */
  readonly roll: Spring = { a: 0, v: 0 };
  readonly tip: Spring = { a: 0, v: 0 };
  /** How far each toggle is pulled (0 by the ear .. 1 at the hip), and how much each hand holds its own */
  readonly pull: [Spring, Spring] = [{ a: 0, v: 0 }, { a: 0, v: 0 }];
  readonly holds: [number, number] = [0, 0];
  /** 0 lying on the wind .. 1 hanging from the shoulders */
  hangs = 0;
  private reach = 0;
  private trail = 0;
  private tight = false;
  /** How far it comes down onto its soles, near the ground */
  private stands = 0;
  private flared = 0;
  /** Coming upright over its feet, near the ground (0 .. 1) */
  private upright = 0;
  /** Seconds since the step out; and what is left of it (1 .. 0) */
  private since = 99;
  private wind = 1;
  private gustIn = 3;
  /** Each its own moment: two people falling together don't move alike */
  private t = Math.random() * 100;
  readonly turn = new THREE.Quaternion();
  readonly hips = new THREE.Vector3();

  /** A fresh drop: from the step out (`out`), or already lying on the wind, or already hanging (`openT` s since the canopy began to open). */
  restart(out: boolean, openT: number | null = null): void {
    const hanging = openT !== null && openT > OPENS.up[1];
    this.now.set(hanging ? HANG : out ? STEP : BOX);
    this.speed.fill(0);
    this.since = out ? 0 : 99;
    Object.assign(this.pitch, { a: hanging ? LIES.hang : out ? LIES.step : LIES.box, v: out ? 120 : 0 });
    // Half turned out of the door, one shoulder first.
    const s = Math.random() < 0.5 ? -1 : 1;
    Object.assign(this.bank, { a: out ? 12 * s : 0, v: out ? 70 * s : 0 });
    Object.assign(this.yaw, { a: out ? 26 * s : 0, v: 0 });
    for (const x of [this.roll, this.tip, ...this.pull]) x.a = x.v = 0;
    this.holds[0] = this.holds[1] = hanging ? 1 : 0;
    this.hangs = hanging ? 1 : 0;
    this.tight = hanging;
    this.reach = this.flared = this.upright = this.stands = this.trail = 0;
    this.wind = out ? 0.25 : 1;
  }

  /** One frame. */
  step(m: DropMove, dt: number): void {
    this.t += dt;
    this.since += dt;
    const o = m.openT, open = o ?? 0;
    const air = Math.min(1.25, (Math.max(0, m.wind) / DROP.fallDown) ** 1.4);
    this.wind += (air - this.wind) * (1 - Math.exp(-dt * 3));
    // The heading after the view.
    const { yaw } = this;
    yaw.a = Math.max(-HEADING.most, Math.min(HEADING.most, yaw.a - m.turned / RAD));
    const into = Math.max(-1, Math.min(1, yaw.a / HEADING.full)); // the view is to the right of the body: into a turn to the right
    const hang = (this.hangs = o === null ? 0 : smooth(OPENS.tight, OPENS.tight + 0.5, open));
    // Half of it to level out, the rest just before the feet are down.
    const flare = o !== null && open > DROP.deploy && m.landed === null ? 0.6 * smooth(DROP.flareAt, DROP.flareAt * 0.62, m.air) + 0.4 * smooth(1.15, 0.25, m.air) : 0;
    this.flared = Math.max(flare, m.landed === null ? 0 : this.flared);
    if (hang < 1) this.falling(m, into, dt);
    if (o !== null) this.opening(m, open, hang);

    // The body as a whole.
    const quick = o === null ? 1 : 1.35;
    const track = Math.max(0, m.ahead) * (1 - m.dive), slip = Math.max(0, -m.ahead) * (1 - m.dive);
    const early = 1 - smooth(0.12, 0.62, this.since);
    let lies = LIES.box + (LIES.track - LIES.box) * track + (LIES.slip - LIES.box) * slip + (LIES.dive - LIES.box) * m.dive;
    lies += (LIES.tumble - lies) * early;
    const upright = this.upright = o === null || open < DROP.deploy ? 0 : m.landed !== null ? 1 : smooth(2, 0.5, m.air); // over its feet for the ground
    const lean = (LIES.hang - 3 * m.brake + 3 * m.fast - 2 * this.flared) * (1 - 0.8 * upright);
    // The lines pull the shoulders up and the body swings on through under them.
    if (hang > 0) spring(this.pitch, m.landed === null ? lean : 0, m.landed === null ? 5.6 : 9, m.landed === null ? 0.34 : 0.8, dt);
    else spring(this.pitch, lies, 5, 0.62, dt);
    const flat = Math.min(1, track + m.dive);
    const slide = m.side * (1 - 0.6 * m.dive);
    spring(this.bank, hang > 0 ? 0 : BANK.slide * slide + BANK.turn * into * (1 - 0.4 * flat), hang > 0 ? 4 : 5.6, hang > 0 ? 0.4 : 0.62, dt);
    spring(yaw, 0, o === null ? HEADING.rate : HEADING.rate * 0.8, HEADING.damping, dt);
    // The canopy leans into a turn, tips back when both toggles come down, and noses over when it is let run.
    spring(this.roll, m.landed === null ? 22 * m.steer * hang : 0, 3, 0.55, dt);
    spring(this.tip, m.landed === null ? hang * (3.5 * m.brake - 4 * m.fast + 4 * this.flared) * (1 - 0.6 * upright) : 0, 3.2, 0.5, dt);
    this.stands = m.landed !== null ? 1 : o === null ? 0 : smooth(1.2, 0.1, m.air);

    // Every joint towards its place.
    for (let i = 0; i < ANGLES; i++) {
      const [rate, damping] = HOLD[KIND[i]];
      const leg = i >= LEG_AT[0];
      const s = { a: this.now[i], v: this.speed[i] };
      // The legs under the canopy hang free: they swing on.
      spring(s, this.to[i], rate * (leg && hang > 0.5 ? 0.85 : quick), leg && hang > 0 ? damping + (0.24 - damping) * hang : damping, dt);
      this.now[i] = s.a;
      this.speed[i] = s.v;
    }
    this.blow(m, hang, dt);
  }

  /** On the wind: where each joint should be. */
  private falling(m: DropMove, into: number, dt: number): void {
    const { to } = this;
    const track = Math.max(0, m.ahead) * (1 - m.dive), slip = Math.max(0, -m.ahead) * (1 - m.dive);
    const box = Math.max(0, 1 - track - slip - m.dive);
    const all = box + track + slip + m.dive;
    const early = 1 - smooth(0.12, 0.62, this.since);
    for (let i = 0; i < ANGLES; i++) {
      const p = (BOX[i] * box + TRACK[i] * track + SLIP[i] * slip + DIVE[i] * m.dive) / all;
      to[i] = p + (TUMBLE[i] - p) * early;
    }
    // The shoulders banked into a slide or a turn, the arm on the low side pressed down into the wind, the other knee too.
    const flat = Math.min(1, track + m.dive);
    const side = Math.max(-1, Math.min(1, m.side + into)) * (1 - 0.55 * flat);
    this.trail += (side - this.trail) * (1 - Math.exp(-dt * 9)); // the legs a moment after the shoulders
    to[AT.bend] += BANK.bend * side;
    to[AT.twist] -= BANK.twist * side + HEADING.chest * this.yaw.a;
    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1, share = (x: number) => (s * x > 0 ? s * x : s * x * BANK.high), k = share(side), l = share(this.trail), arm = ARM_AT[i], leg = LEG_AT[i];
      to[arm + AT.plane] += BANK.plane * k;
      to[arm + AT.roll] -= BANK.roll * k;
      to[arm + AT.lift] -= BANK.lift * k;
      to[arm + AT.elbow] -= BANK.elbow * k;
      to[leg + AT.knee] -= BANK.knee * l;
      to[leg + AT.flex] -= BANK.flex * l;
    }
    // The head looks where the view does: the chest first gives it its place.
    const chest = this.pitch.a - this.now[AT.arch];
    to[AT.look] = -this.yaw.a * (1 - HEADING.chest) - 14 * m.side;
    to[AT.nod] = Math.max(8, Math.min(50 - 26 * m.dive, m.gaze / RAD + chest)) * (1 - early) + to[AT.nod] * early;
    to[AT.tilt] = 5 * side;
    // A gust.
    this.gustIn -= dt;
    if (this.gustIn < 0) {
      this.gustIn = GUST.every[0] + Math.random() * (GUST.every[1] - GUST.every[0]);
      const s = Math.random() < 0.5 ? -1 : 1, k = (0.5 + Math.random() * 0.5) * this.wind * (1 - 0.5 * flat), i = s > 0 ? 0 : 1; // from under its left (1) or its right
      this.bank.v += GUST.bank * s * k;
      this.speed[ARM_AT[i] + AT.plane] -= GUST.arm * k;
      this.speed[ARM_AT[i] + AT.roll] += GUST.arm * 0.7 * k;
      this.speed[LEG_AT[i] + AT.flex] -= GUST.leg * k;
      this.speed[LEG_AT[i] + AT.knee] += GUST.leg * 1.5 * k;
    }
  }

  /** From the reach for the handle to hanging in the harness and down. */
  private opening(m: DropMove, open: number, hang: number): void {
    const { to } = this;
    const reach = smooth(OPENS.reach[0], OPENS.reach[1], open), thrown = smooth(OPENS.throws[0], OPENS.throws[1], open);
    const over = 1 - smooth(OPENS.throws[1] + 0.05, OPENS.tight + 0.05, open);
    this.reach = reach * (1 - thrown);
    for (let i = 0; i < ARM_AT[1] - ARM_AT[0]; i++) {
      const l = ARM_AT[0] + i, r = ARM_AT[1] + i;
      to[l] += (BALANCE[l] - to[l]) * reach * over * (i <= AT.elbow ? 1 : 0);
      to[r] += (THROW[r] - to[r]) * reach * over;
    }
    // The lines are tight: the arms fly up, the legs swing through.
    if (!this.tight && open > OPENS.tight) {
      this.tight = true;
      if (open < DROP.deploy) {
        for (const i of [0, 1]) {
          this.speed[LEG_AT[i] + AT.flex] += 210 + 30 * i;
          this.speed[LEG_AT[i] + AT.knee] -= 90;
        }
        this.speed[AT.arch] -= 120;
      }
    }
    const down = smooth(11, 4, m.air) * (open > DROP.deploy ? 1 : 0);
    const tuck = smooth(4.4, 2.7, m.air) * smooth(0.7, 1.9, m.air) * down; // the knees up a little, then the feet down for the ground
    const jerk = 1 - smooth(OPENS.tight + 0.2, OPENS.tight + 0.95, open);
    if (hang > 0) {
      for (let i = 0; i < ANGLES; i++) {
        const p = HANG[i] + (READY[i] - HANG[i]) * down, q = p + (JERK[i] - p) * jerk;
        to[i] += (q - to[i]) * hang;
      }
      // Hanging: looking up at the canopy as it opens, then about where they glide to; into a turn first.
      const check = smooth(0.7, 1, open) * (1 - smooth(1.7, 2.3, open));
      to[AT.nod] += (Math.max(-13, Math.min(20, m.gaze / RAD * 0.55 + 3)) * (1 - check) + 40 * check - 6 * this.flared - to[AT.nod]) * hang;
      to[AT.look] += (-30 * m.steer + 9 * drift(this.t * 0.35, 31) * (1 - check) - to[AT.look]) * hang;
      to[AT.twist] += (-7 * m.steer - to[AT.twist]) * hang;
      to[AT.bend] += (6 * m.steer - to[AT.bend]) * hang;
      // The legs swing out of a turn, both to the same side; ahead in the flare and the braking, back at speed.
      const out = Math.max(-15, Math.min(15, 0.3 * this.roll.v + 0.35 * this.roll.a));
      for (const i of [0, 1] as const) {
        const leg = LEG_AT[i], s = i ? -1 : 1;
        to[leg + AT.out] += s * out * hang * (1 - 0.6 * down);
        to[leg + AT.flex] += ((9 * m.brake - 9 * m.fast + 8 * this.flared) * (1 - 0.9 * this.upright) + (i ? 9 : 16) * tuck) * hang;
        to[leg + AT.knee] += (7 * m.fast - 8 * this.flared + (i ? 20 : 26) * tuck) * hang;
      }
    }
    // The hands: up to the toggles one after the other, the inside one down to turn, both to brake, all the way to flare.
    for (const i of [0, 1] as const) {
      const late = i ? 0 : 0.09;
      this.holds[i] = m.landed !== null ? Math.max(0, 1 - m.landed / 0.3) : smooth(OPENS.up[0] + late, OPENS.up[1] + late, open);
      const inside = Math.max(0, (i ? 1 : -1) * m.steer);
      const by = Math.max(this.flared, Math.min(0.72, 0.05 + 0.6 * inside + 0.5 * m.brake) - 0.05 * m.fast);
      this.pullTo[i] = by;
    }
  }
  private readonly pullTo: [number, number] = [0, 0];

  /** The air on top of where the joints are, the body's place, and the hands on their toggles. */
  private blow(m: DropMove, hang: number, dt: number): void {
    const { t, laid } = this;
    // On the wind all of it; under the canopy a light breeze.
    const slow = m.landed !== null ? 0 : this.wind * (1 - hang) + 0.35 * hang, fast = this.wind ** 2 * (1 - hang) + 0.06 * hang;
    const flat = Math.min(1, Math.max(0, m.ahead) + m.dive);
    for (let i = 0; i < ANGLES; i++) {
      const [s, f] = AIR[KIND[i]];
      laid[i] = this.now[i] + s * slow * (1 - 0.35 * flat) * drift(t * (hang > 0.5 ? 0.6 : 1), i * 3.1) + (f ? f * fast * flutter(t, i * 1.9) : 0);
    }
    const k = slow * (1 - hang);
    const lean = this.pitch.a + SWAY.pitch * k * drift(t * 0.7, 37);
    const roll = this.bank.a + SWAY.bank * k * drift(t * 0.8, 33) + this.roll.a;
    const yaw = this.yaw.a + SWAY.yaw * k * drift(t * 0.6, 39);
    this.turn.setFromAxisAngle(Y, yaw * RAD).multiply(_q.setFromAxisAngle(Z, roll * RAD)).multiply(_q.setFromAxisAngle(X, (lean - this.tip.a) * RAD));
    this.rise = SWAY.lift * k * drift(t * 0.8, 41);
    for (const i of [0, 1] as const) spring(this.pull[i], this.pullTo[i], 7.5, 0.85, dt);
  }
  private rise = 0;

  /** Lays it on a figure, `weight` of it over the pose the figure has. */
  lay(person: Person, weight = 1): void {
    const { laid, held, turn, hips } = this;
    const pelvis = person.restOf('Body'), sh = person.restOf('UpperArmL');
    // Lying it turns round the hips; hanging, round the shoulders it hangs from.
    hips.copy(pelvis);
    hips.y += this.rise;
    if (this.hangs > 0) {
      _v.set(0, sh.y - pelvis.y, sh.z - pelvis.z);
      hips.addScaledVector(_v, this.hangs).addScaledVector(_v.applyQuaternion(turn), -this.hangs);
    }
    clamp(laid);
    for (const i of [0, 1] as const) {
      const arm = ARM_AT[i], k = this.holds[i];
      if (k > 0) {
        const a = Math.max(0, Math.min(1.05, this.pull[i].a));
        // Along a curve: down past the chest, not through it.
        const [p0, p1, p2] = TOGGLE;
        const s = i ? -1 : 1, u = 1 - a;
        _v.set(0, 0, 0).addScaledVector(p0, u * u).addScaledVector(p1, 2 * u * a).addScaledVector(p2, a * a);
        _v.set(s * _v.x, sh.y - pelvis.y + _v.y, sh.z - pelvis.z + _v.z);
        this.hand(person, i, _v, _pole.lerpVectors(ELBOW[0], ELBOW[1], a), k);
        held[arm + AT.turn] = 42 + 22 * a;
        held[arm + AT.wrist] = 4 + 14 * a;
        held[arm + AT.curl] = 0.96;
        for (const n of [AT.turn, AT.wrist, AT.curl]) laid[arm + n] += (held[arm + n] - laid[arm + n]) * k;
      } else if (i && this.reach > 0) {
        _v.set(-HANDLE.x, HANDLE.y, HANDLE.z);
        this.hand(person, 1, _v, BEHIND, this.reach);
        laid[arm + AT.turn] += (30 - laid[arm + AT.turn]) * this.reach;
        laid[arm + AT.curl] += (0.8 - laid[arm + AT.curl]) * this.reach;
      }
    }
    clamp(laid);
    person.lay(laid, hips, turn, weight, this.stands);
  }

  /** `k` of an arm's angles to where its wrist is at `at`: m from the pelvis of the standing body, turned with it. */
  private hand(person: Person, i: 0 | 1, at: THREE.Vector3, pole: THREE.Vector3, k: number): void {
    at.applyQuaternion(this.turn).add(this.hips);
    at.set(-at.x, at.y, -at.z); // the holder's space
    person.reach(this.laid, this.hips, this.turn, i, at, pole, this.held);
    for (const n of [AT.lift, AT.plane, AT.roll, AT.elbow]) this.laid[ARM_AT[i] + n] += (this.held[ARM_AT[i] + n] - this.laid[ARM_AT[i] + n]) * k;
  }
}
