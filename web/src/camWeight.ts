/**
 * The weight of the camera behind you on foot, and the one place every knock to the view goes through (Yoshi, 24 Dec
 * 2026: "Let's take it up a notch, aim for really AAA quality across the entire game!"). Measured from behind, the camera
 * was a point on a stick: the same height over you to a centimetre from standing to a sprint, the same angle to a hundredth
 * of a degree through a start, a stop, a jump and a landing. Now it hangs behind you as something with a mass: it falls back
 * two hands' breadth as you set off and comes up as you stop, gives as you land, rides a third of your own bounce on the run,
 * breathes while you stand. A shot, a blow and a blast knock it.
 *
 * Only the drawing moves (viewMotion.ts `plus`, `draw`): where a shot goes, what the server is told and what the walls leave
 * room for all see the camera where the game has it, and the crosshair stays on what the shot will hit. Nothing here turns
 * with a delay: the mouse is as sharp as it was. It stays straight behind you: no step to the side at all, and it leans
 * only into a long bend on the run, half a degree (Yoshi found a figure that tips sideways weird).
 *
 * All of it counts by one strength, the setting Camera movement (viewMotion.ts motionStrength): Off is still.
 * Plain numbers in, plain numbers out: tested without a page (camWeight.test.mjs).
 */

const DEG = Math.PI / 180;

/** Subtle on a computer (strength 1). Lengths in metres, angles in degrees, springs in 1/s (critically damped: no wobble). */
export const WEIGHT = {
  /** Setting off and stopping: how much of it the camera feels, how soon it is back, and the most it falls behind or comes up */
  drag: { feel: 0.9, spring: 5.5, back: 0.3, near: 0.22 },
  /** Landing: down and a nod, by how fast you came down (m/s; a jump lands at 3) */
  land: { spring: 12, dip: 0.022, dipMost: 0.16, nod: 0.36, nodMost: 2.4 },
  /** Your own bounce on the run: this share of what your hips do over their middle, at most `most`; the nod that goes with it */
  bounce: { share: 0.34, most: 0.024, nod: 4, middle: 4 },
  /** Standing still: a breath, `rate` a second; out of breath from a long sprint deeper and quicker (`tired`) */
  breath: { up: 0.004, rate: 0.24, tired: { up: 0.0065, rate: 0.34 }, after: 9, rest: 7 },
  /** Sprinting: the view this much wider (a share of it) */
  run: { from: 2.5, to: 3.5, fov: 0.045, spring: 6 },
  /** A long bend on the run: into it, degrees for each g of it, and at most */
  lean: { per: 1.4, most: 0.5, from: 2.2, spring: 4 },
  /** A shot, by the gun's kick (POWER): back, wider (a share), rolled; gone again by this spring */
  shot: { back: 0.045, fov: 0.02, roll: 0.55, spring: 24 },
  /** A blow: thrown back from the front, over to the side it pushes you, by how hard (0..1) */
  blow: { pitch: 1.3, roll: 1.1, back: 0.04, spring: 15 },
  /** A blast or a crash near you: how far it shakes at full strength, and how fast it dies away (1/s) */
  quake: { pitch: 1.35, yaw: 1.35, roll: 0.85, fade: 4 },
  /** The road under a vehicle you are in, at its hardest (world/roadFeel.ts rattle): metres up and down, degrees; the beat of a joint in the slabs; from inside so much of it, as the cabin's springs carry you there, and your own back and neck in a saddle */
  road: { up: 0.011, pitch: 0.17, roll: 0.13, follow: 6, joint: { up: 0.005, pitch: 0.09, spring: 26, most: 4 }, inside: 0.4 },
  /** Aiming, so much of the stride, the breath and the drag is left; in your own eyes so much of a shot */
  aimed: 0.25,
  eyes: 0.5,
};
/**
 * How much the cameras of the car, the bike and the helicopter lean, swing and widen: the same setting, Camera movement (0
 * Off, 1 Subtle, Full a little more, as a view that widens by a fifth is as far as it should go). main.ts sets it each frame.
 */
export const sway = { by: 1 };
export const SWAY_MOST = 1.4;
/** The kick that counts as 1 (rad: the shotgun's); a smaller gun counts more than its share, as the ear and the eye do. */
const KICK = 0.05;
export const power = (kick: number): number => Math.min(1.3, Math.sqrt(Math.max(0, kick) / KICK));

export interface Knock {
  /** metres up, and back along the view */
  up: number;
  back: number;
  /** radians: up, to the left, rolled (positive turns the view to the left, as three.js does) */
  pitch: number;
  yaw: number;
  roll: number;
  /** the view this much wider (a share of it) */
  fov: number;
}

/** What the camera feels each frame. */
export interface WeightFeed {
  /** 0 in your own eyes .. 1 behind you (world/footCam.ts); 0 in a vehicle */
  behind: number;
  /** Your speed over the ground, in the world (m/s), and where you look (rad) */
  vx: number;
  vz: number;
  yaw: number;
  /** On your feet: not in a jump, flying, swimming */
  grounded: boolean;
  /** How high your figure's hips are over its feet, as drawn (m); null: no figure */
  hips: number | null;
  /** Aiming (0..1), and through a scope */
  aim: number;
  scoped: boolean;
  /** Free room behind the camera (m): against a wall it doesn't fall back into it */
  room: number;
}

/** A critically damped spring to nought (exact over dt), knocked by adding to its speed. */
interface Spring { x: number; v: number }
const still = (): Spring => ({ x: 0, v: 0 });
function settle(s: Spring, to: number, w: number, dt: number): void {
  const d = s.x - to;
  const c = s.v + w * d;
  const e = Math.exp(-w * dt);
  s.x = to + (d + c * dt) * e;
  s.v = (s.v - w * c * dt) * e;
}
/** Knocks it so that from rest it goes `peak` far (after 1/w seconds). */
const knock = (s: Spring, peak: number, w: number) => (s.v += peak * Math.E * w);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** A bump for each whole number, up or down, all of a different height, eased from one to the next (-1..1). `row`: another road. */
export function bumps(t: number, row: number): number {
  const i = Math.floor(t), u = t - i;
  const at = (k: number) => { const s = Math.sin(k * 12.9898 + row * 78.233) * 43758.5453; return 2 * (s - Math.floor(s)) - 1; };
  return at(i) + (at(i + 1) - at(i)) * u * u * (3 - 2 * u);
}

export class CamWeight {
  /** This frame's knocks, already by the strength (viewMotion.ts plus) */
  readonly out: Knock = { up: 0, back: 0, pitch: 0, yaw: 0, roll: 0, fov: 0 };
  /** The setting Camera movement as a number (viewMotion.ts motionStrength); main.ts sets it each frame */
  strength = 1;
  // The camera behind you, in the world: how far it is from where it hangs, along x and z.
  private dragX = still();
  private dragZ = still();
  private last: { x: number; z: number } | null = null;
  private dip = still();
  private nod = still();
  private middle = NaN;
  private air = 1;
  private tired = 0;
  private breathing = 0;
  private wide = still();
  private lean = still();
  private shotBack = still();
  private shotWide = still();
  private shotRoll = still();
  private blowPitch = still();
  private blowRoll = still();
  private blowBack = still();
  private odd = 1;
  private shaking = 0;
  private clock = 0;
  private rough = 0;
  private rate = 9;
  private beats = 0;
  private jolt = still();
  /** The road under the vehicle you are in (world/roadFeel.ts rattle), null: in none, or off the ground. Set each frame. */
  road: { hard: number; rate: number } | null = null;

  /** You came down at `speed` m/s. */
  land(speed: number): void {
    const L = WEIGHT.land;
    knock(this.dip, -Math.min(L.dipMost, L.dip * Math.max(0, speed)), L.spring);
    knock(this.nod, -Math.min(L.nodMost, L.nod * Math.max(0, speed)) * DEG, L.spring);
  }

  /** You fired a gun with this kick (weapons.json, rad). `chance` 0..1 picks how far it rolls; it goes over by turns. */
  shot(kick: number, chance = Math.random()): void {
    const S = WEIGHT.shot;
    const p = power(kick);
    this.odd = -this.odd;
    knock(this.shotBack, S.back * p, S.spring);
    knock(this.shotWide, S.fov * p, S.spring);
    knock(this.shotRoll, S.roll * DEG * p * this.odd * (0.4 + 0.6 * chance), S.spring);
  }

  /** You were hit, the push going `ahead` and to the `right` of where you look (a direction), `hard` 0..1. */
  blow(ahead: number, right: number, hard: number): void {
    const B = WEIGHT.blow;
    const n = Math.hypot(ahead, right) || 1;
    const k = clamp(hard, 0, 1);
    knock(this.blowPitch, ((-ahead / n) * B.pitch * k) * DEG, B.spring); // from the front: the head goes back, the view up
    knock(this.blowRoll, ((-right / n) * B.roll * k) * DEG, B.spring); // pushed to the right: over to the right
    knock(this.blowBack, (-ahead / n) * B.back * k, B.spring);
  }

  /** A blast, a crash, a giant's step: the view shakes, `hard` 0..1 (the hardest counts, they don't add up). */
  quake(hard: number): void {
    this.shaking = Math.max(this.shaking, hard);
  }

  /** An axle of the vehicle you are in went over a joint in the road (`hard` 0..1), or it came down on the ground (to 4). */
  joint(hard: number): void {
    const J = WEIGHT.road.joint;
    knock(this.jolt, clamp(hard, 0, J.most), J.spring);
  }

  /** How hard it shakes now (0..1), for a view that shakes itself (world/carCockpit.ts). */
  get shake(): number {
    return this.shaking;
  }

  /** Once a frame, before drawing. `feed` null: not on foot (a vehicle, watching): the knocks only. `quaking` false: that view shakes itself. `inside`: seen from a cabin or a saddle, less of the road. */
  step(dt: number, feed: WeightFeed | null, quaking = true, inside = !quaking): Knock {
    const o = this.out;
    this.clock += dt;
    const behind = feed ? feed.behind : 0;
    const aim = feed ? (feed.scoped ? 0 : 1 - (1 - WEIGHT.aimed) * clamp(feed.aim, 0, 1)) : 1;
    this.follow(dt, feed);

    // The drag, along where you look only: never to the side.
    const sin = feed ? Math.sin(feed.yaw) : 0;
    const cos = feed ? Math.cos(feed.yaw) : 1;
    const D = WEIGHT.drag;
    const ahead = -sin * this.dragX.x - cos * this.dragZ.x;
    let back = clamp(-ahead, -D.near, D.back) * aim;
    let up = this.dip.x * aim;
    let pitch = this.nod.x * aim;

    // Your own bounce, and your breath once you stand.
    const speed = feed ? Math.hypot(feed.vx, feed.vz) : 0;
    const B = WEIGHT.bounce;
    if (feed && feed.hips !== null) {
      if (!Number.isFinite(this.middle)) this.middle = feed.hips;
      this.middle += (feed.hips - this.middle) * (1 - Math.exp(-dt * B.middle));
    } else this.middle = NaN;
    this.air += ((feed?.grounded ? 1 : 0) - this.air) * (1 - Math.exp(-dt * 10));
    const gait = clamp((speed - 0.3) / 0.9, 0, 1) * this.air * aim;
    const bounce = feed && feed.hips !== null ? clamp((feed.hips - this.middle) * B.share, -B.most, B.most) * gait : 0;
    up += bounce;
    pitch += bounce * B.nod * DEG * clamp((speed - 1.6) / 1.6, 0, 1);
    const H = WEIGHT.breath;
    this.tired = clamp(this.tired + (speed > 3 ? dt / H.after : -dt / H.rest), 0, 1);
    this.breathing = (this.breathing + dt * (H.rate + (H.tired.rate - H.rate) * this.tired)) % 1;
    const breath = (H.up + (H.tired.up - H.up) * this.tired) * Math.sin(this.breathing * Math.PI * 2);
    up += breath * (1 - clamp(speed / 1.2, 0, 1)) * this.air * aim;

    // A shot, a blow: also in your own eyes, less.
    const own = feed ? WEIGHT.eyes + (1 - WEIGHT.eyes) * behind : 0;
    const shot = own * (feed?.scoped ? 0 : 1);
    back = back * behind + this.shotBack.x * shot * behind + this.blowBack.x * behind;
    // Its back to a wall: nearer it may come, further not.
    if (feed) back = Math.min(back, Math.max(0, feed.room));
    o.back = back;
    o.up = up * behind;
    o.pitch = pitch * behind + this.blowPitch.x * own;
    o.roll = this.lean.x * behind * aim + this.shotRoll.x * shot + this.blowRoll.x * own;
    o.fov = this.wide.x * behind * aim + this.shotWide.x * shot;
    o.yaw = 0;
    if (quaking && this.shaking > 0.002) {
      // A blast nearby: a few beats that never line up, so it reads as a shake and not as a swing.
      const Q = WEIGHT.quake;
      const t = this.clock;
      o.pitch += (Math.sin(t * 53) + Math.sin(t * 31)) * 0.5 * Q.pitch * DEG * this.shaking;
      o.yaw += (Math.sin(t * 47) + Math.sin(t * 23)) * 0.5 * Q.yaw * DEG * this.shaking;
      o.roll += Math.sin(t * 41) * Q.roll * DEG * this.shaking;
    }
    this.shaking = this.shaking > 0.002 ? this.shaking * Math.exp(-dt * WEIGHT.quake.fade) : 0;
    this.roll(dt, o, inside ? WEIGHT.road.inside : 1);
    for (const k of ['up', 'back', 'pitch', 'yaw', 'roll', 'fov'] as const) o[k] = Math.abs(o[k]) < 1e-7 ? 0 : o[k] * this.strength;
    return o;
  }

  /** The road's own shaking: uneven bumps (never the same one twice), quicker on hard ground, eased from one surface into the next. */
  private roll(dt: number, o: Knock, share: number): void {
    const R = WEIGHT.road;
    this.rough += ((this.road?.hard ?? 0) - this.rough) * (1 - Math.exp(-dt * R.follow));
    if (this.road) this.rate += (this.road.rate - this.rate) * (1 - Math.exp(-dt * R.follow));
    this.beats += dt * this.rate;
    const j = this.jolt.x;
    settle(this.jolt, 0, R.joint.spring, dt);
    if (this.rough < 0.002 && Math.abs(j) < 1e-4) return;
    o.up += share * (this.rough * R.up * bumps(this.beats, 1) - j * R.joint.up);
    o.pitch += share * (this.rough * R.pitch * bumps(this.beats, 2) - j * R.joint.pitch) * DEG;
    o.roll += share * this.rough * R.roll * DEG * bumps(this.beats * 0.8, 3);
  }

  /** The springs, and what they feel of your speed. */
  private follow(dt: number, feed: WeightFeed | null): void {
    const D = WEIGHT.drag;
    if (feed && this.last) {
      const ax = feed.vx - this.last.x;
      const az = feed.vz - this.last.z;
      this.dragX.v -= ax * D.feel;
      this.dragZ.v -= az * D.feel;
      // A long bend on the run: how hard the way you go turns (g), to the left positive.
      const v = Math.hypot(feed.vx, feed.vz);
      const g = dt > 0 && v > 1 ? (feed.vz * ax - feed.vx * az) / v / dt / 9.81 : 0;
      const L = WEIGHT.lean;
      const run = clamp((v - L.from) / 0.8, 0, 1);
      settle(this.lean, clamp(g * L.per, -L.most, L.most) * DEG * run, L.spring, dt);
    } else settle(this.lean, 0, WEIGHT.lean.spring, dt);
    this.last = feed ? { x: feed.vx, z: feed.vz } : null;
    settle(this.dragX, 0, D.spring, dt);
    settle(this.dragZ, 0, D.spring, dt);
    settle(this.dip, 0, WEIGHT.land.spring, dt);
    settle(this.nod, 0, WEIGHT.land.spring, dt);
    const R = WEIGHT.run;
    const speed = feed ? Math.hypot(feed.vx, feed.vz) : 0;
    settle(this.wide, R.fov * clamp((speed - R.from) / (R.to - R.from), 0, 1), R.spring, dt);
    for (const s of [this.shotBack, this.shotWide, this.shotRoll]) settle(s, 0, WEIGHT.shot.spring, dt);
    for (const s of [this.blowPitch, this.blowRoll, this.blowBack]) settle(s, 0, WEIGHT.blow.spring, dt);
  }
}

/**
 * The gun's climb given to the view over `RISE_S` seconds instead of in one frame, most of it at once and the rest easing
 * off: a push, not a jump of the picture. Every bit of it arrives, and before the fastest gun's next shot (the rifle's, a
 * tenth of a second), so each shot leaves along the aim it had.
 */
export const RISE_S = 0.05;
export class Climb {
  private kicks: { pitch: number; yaw: number; t: number; done: number }[] = [];

  add(pitch: number, yaw: number): void {
    this.kicks.push({ pitch, yaw, t: 0, done: 0 });
  }

  /** What the view turns this frame (rad). */
  take(dt: number): { pitch: number; yaw: number } {
    const out = { pitch: 0, yaw: 0 };
    for (const k of this.kicks) {
      k.t += dt;
      const u = Math.min(1, k.t / RISE_S);
      const done = u >= 1 ? 1 : 1 - (1 - u) ** 2;
      out.pitch += k.pitch * (done - k.done);
      out.yaw += k.yaw * (done - k.done);
      k.done = done;
    }
    this.kicks = this.kicks.filter((k) => k.done < 1);
    return out;
  }

  /** Put away, or down: nothing more to come. */
  clear(): void {
    this.kicks.length = 0;
  }
}
