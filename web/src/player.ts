import * as THREE from 'three';
import type { FrameInput } from './controls/input';
import type { Ground, World } from './world/collision';
import { RUN_FACTOR } from '../shared/pace.mjs';
import { DROP, dropStep, roomToOpen } from '../shared/parachute.mjs';
import { FLOAT, wetGround, type Wet } from './world/water';
import type { PlayTower, Ride } from './world/playground';
import { ViewMotion } from './viewMotion';
import { OVER, PACE, footStep, overPace, overWay, ownStep, sprintShare, type OverWay } from './footMove';
import type { Toy } from './toys/held';
import { FLIP_MID } from './toys/turnOver';

const EYE = 1.65;          // m, eye height above the floor
export const HEIGHT = 1.8;        // m, body height for head clearance
const RADIUS = 0.25;       // m, body radius
export const STEP_UP = 0.5;       // m, highest edge you walk onto without jumping (two stair risers)
const SPRINT_FACTOR = RUN_FACTOR; // sprint speed = walking speed x this, the server's too
/**
 * The move keys' own pace on land = walking speed x this, a jog (2.45 m/s together); Alt walks (Yoshi: "This really needs to
 * feel like a polished AAA game"; the open-world games jog by default and walk on a key). The sprint is as it was.
 */
const JOG_FACTOR = 1.75;
const GRAVITY = 9.81;      // m/s2
const JUMP_HEIGHT = 0.5;   // m
const CORD = 3;             // m/s down before a parachute opens in the air (Player.base), and m over the ground on top of DROP.jumpMin
const CORD_ROOM = 0.5;
const LATE = 0.2;          // s more than a picture's 0.05 that a fall goes on through; after a longer hitch you go on from where you were
const FASTEST = 15.5;      // m/s: nobody falls faster (shared/falls.mjs FALL.top): the server lets no one come down at more than 16
const RISE = 4;            // m/s: lifted out of a roof that came in round you
const LIFT_MAX = 0.3;      // m: up onto a drawn roof at most this in one frame, however you got there
const CUT = { x: 0, z: 0 }; // World.roofStep's answer, reused
/**
 * Jumping off from standing (under `pace` m/s), filmed from behind: `time` s down in the knees first, the arms back, then up
 * (28 Dec 2026). A jump begins there in every body; without it the figure went up from straight legs in one picture. Running,
 * from your own eyes and onto a ledge the jump comes at once, as before.
 */
const COIL = { time: 0.11, pace: 0.9 };
/**
 * And a jump throws you on the way you go: the legs add up to this much (m/s), at most to your pace. The first steps are slower
 * seen from behind (footMove.ts OWN), and a jump out of them fell short of what it was: 1.2 m where it had been 1.7.
 */
const LEAP = 1.2;
/** A drop: ground more than `deep` m lower than your feet where you are `ahead` s from now. */
const EDGE = { ahead: 0.35, deep: 0.6 };
const VEL = { x: 0, z: 0 }; // the speed on foot for footMove.ts, reused
const STUMBLE = 0.7;       // s a hard landing shakes you
/**
 * The landing roll: crouch pressed at most `late` ms before you land from over `from` m (shared/falls.mjs ROLL) takes you over
 * your shoulder and up again in `time` s, the way you came, at `slow` to `fast` m/s and never over the next edge. From your own
 * eyes a deep dip (`dip` m) and a nod (rad), no full turn; from outside the figure goes over (net/landRoll.ts).
 */
const ROLL = { late: 350, from: 2.2, time: 0.72, slow: 2.3, fast: 3.5, dip: 0.36, nod: 0.5, tip: 0.2 };

/**
 * How the knees take a landing at `speed` m/s: how far the eyes dip (m), over how long (s), and how hard
 * a stumble (0 none, from about 3 m up, to 1).
 */
export function landingFeel(speed: number): { depth: number; time: number; stumble: number } {
  const k = Math.max(0, speed - 2.5);
  return {
    depth: Math.min(0.34, 0.025 + k * 0.045),
    time: 0.28 + Math.min(0.3, k * 0.04),
    stumble: speed > 8 ? Math.min(1, 0.4 + (speed - 8) / 6) : 0,
  };
}
const FLY_HOLD = 0.25;     // s holding jump before you start flying
/**
 * A jump pressed this long before you land still jumps as you land, and one pressed this long after you walked off an
 * edge still jumps (s). Pressed a moment too early or too late, a jump was lost, and the controls felt like they missed
 * presses; action games all forgive it this way.
 */
/**
 * Up onto a ledge (Yoshi: "This really needs to feel like a polished AAA game"): jump facing an edge higher than a jump
 * takes you (`low`) and at most `most` m above your feet, with room to stand on it, and you pull yourself up: the
 * feet rise first (`up` of the time), then you move onto it. Takes `time` s plus `per` s a metre. Within the server's
 * budget for going up on foot (game.mjs FOOT_RISE: 3 m/s, 5 m stored). In the air too, while still rising or at the top.
 */
const MANTLE = { low: 0.6, most: 1.6, reach: 0.45, up: 0.6, time: 0.3, per: 0.2 };
/**
 * Over a fence or a thin wall (MANTLE's edge, too thin to stand on): up to `most` m over your feet, at most `thick` m
 * across, the far side at most `drop` m below where you started (and no higher than `rise` over it), with room to land.
 * Deeper than that you go over it all the same and fall (a roof's rail, a bridge's: shared/falls.mjs).
 * Hands on the top, over it and down at the pace you came with (footMove.ts OVER). Running, you go for it from further
 * off: `ahead` s of the way you do faster than `from` m/s.
 */
const VAULT = { most: 1.3, thick: 0.5, drop: 1.0, rise: 0.3, ahead: 0.25, from: 1 };
/** The longest step main.ts hands on (s): a frame that took longer is cut off to it. */
const DT_MOST = 0.05;
/** Down under a parachute: a few steps on (s, m/s: a walk), then you stop as feet do (footMove.ts). Dying away to nothing instead, the last step took half a second, one leg left behind. */
const RUN_OUT = { time: 0.7, speed: 1.7 };
/** Tops you don't climb onto or over: hedges give way under you. */
const SOFT_TOPS = new Set(['hedge', 'nb_hedge']);
const JUMP_EARLY = 0.15;
const JUMP_LATE = 0.12;
const FLY_SPEED = 3.0;     // m/s up or down while flying
const DOUBLE_TAP = 0.3;    // s between two jump presses that ends flying
const YAW_SPEED = 2.6;     // rad/s at full right stick
const PITCH_SPEED = 1.8;   // rad/s at full right stick
const MOUSE_SENS = 0.0022; // rad per pixel
const SWIM = 0.6;          // swimming speed = walking speed x this (x 1.4 with sprint)
const EYE_SIT = 0.85;      // m, eye height over the seat, sitting on the slide
const UNFOLD = { legs: 12, eyes: 7 }; // 1/s, up from a swing's seat: the legs coming down (as the figure's: net/swat.ts sitW), the eyes going up
const GLIDE = 0.6;         // s after the slide's end in which the speed you stand up with dies away slowly

export class Player {
  x: number;
  z: number;
  feet: number;
  yaw: number;
  pitch = 0;
  /** Walking speed in m/s; set from the settings (sprint is 2.5 times this) */
  walkSpeed = 1.4;
  /** Times faster, walking and flying: 1, or 15 for the admin who asks for it (src/main.ts). */
  turbo = 1;
  /** How much the gun in your hands slows you (1: not at all; main.ts sets it from weapon.ts WEIGHT, less again while aiming) */
  carry = 1;
  /**
   * Filmed from behind and not aiming: the figure turns to run where the keys go (world/footCam.ts `facing`, as in GTA), so
   * every way is its forward and gets the full jog and sprint. Set by main.ts each frame.
   */
  ownWay = false;
  /** The speed the keys or the stick ask for now (m/s, the world; none: 0) */
  wantX = 0;
  wantZ = 0;
  /** You see your own figure from behind (main.ts): then it has a body's weight (footMove.ts OWN) and goes down before it jumps (COIL) */
  filmed = false;
  /** Now with the weight of a body seen from behind (footMove.ts OWN) */
  heavy = false;
  /** COIL: s until it jumps off, going down for it (0: not) */
  private coiling = 0;
  flying = false;
  /** Off when the admin has turned flying off in multiplayer */
  canFly = true;
  /** Holding C / Circle on the ground: lower, slower, steadier aim, quieter steps */
  crouching = false;
  private crouchT = 0;
  /** Seconds left of running out a parachute's landing, and its speed (m/s across, world) */
  private runOut = 0;
  /** Down with the canopy's brake (back) still held: it counts as a step back only once let go of (braking) */
  private braked = false;
  private outX = 0;
  private outZ = 0;
  /** 0..1: lowers and tilts the view when you die */
  down = 0;
  /** Look settings: mouse and stick multipliers, inverted up/down, and a factor while zoomed in */
  mouseSens = 1;
  stickSens = 1;
  invertY = false;
  lookScale = 1;
  /** A footstep (speed in m/s) and landing after a fall (impact speed; how far you came down, m: shared/falls.mjs) */
  onStep: (speed: number) => void = () => {};
  /** Seen from outside: did a foot of your figure come down just now (null: you don't see it, the stride's clock tells). */
  drawnStep: () => boolean | null = () => null;
  onLand: (speed: number, fallen: number, rolled: boolean) => void = () => {};
  /** The highest your feet were since they stood on something, or something held you; no number after flying: that way down is no fall */
  private peak = 0;
  /** In a landing roll (ROLL): s since it began, its way across and how fast; and when crouch was last pressed (ms) */
  private roll: { t: number; x: number; z: number; v: number } | null = null;
  private ducked = -Infinity;
  /**
   * Jump pressed on the way down, high enough over the ground: whether your parachute may open there (main.ts). The press is
   * kept until you fall fast enough and are past what sticks out below the edge, and where holding it makes you fly, until you
   * let go: a tap opens it, holding on flies.
   */
  base: () => boolean = () => false;
  private cord = false;
  private cordFrom = NaN; // where that fall counts from, if the parachute is taken away again
  private noCord = false; // it was: no other one on this way down
  private rest = 0; // s this picture still goes on after this step (update)
  private wasDown = false;
  /** In a landing roll: how far through it (0 to 1) and the way it goes (a yaw); else null. */
  get rolling(): { k: number; yaw: number } | null {
    const r = this.roll;
    return r ? { k: r.t / ROLL.time, yaw: Math.atan2(-r.x, -r.z) } : null;
  }
  /** You jump: your feet leave the ground this frame */
  onJump: () => void = () => {};
  /** Your hands on an edge of this material, to climb onto it or over it */
  onClimb: (mat?: string) => void = () => {};
  ground: Ground = { y: 0 };
  /**
   * In a pond or ditch (world/water.ts): its level, how deep it is where you are and whether you swim; null on
   * dry land or over the water (flying, jumping). Wading slows you by the depth; out of your depth you float
   * with your head above it and swim slowly, and walk out where the bank comes up under you.
   */
  water: Wet | null = null;
  private wetHere: Wet | null = null;
  /** This frame you pushed against the edge of the game or flew into its ceiling (main.ts says so) */
  atEdge = false;
  /**
   * In a drop (shared/parachute.mjs): seconds since it began, or null on your feet. The free fall first: the
   * move keys steer it, the dive key (crouch) dives, jump opens the canopy. No jumping, flying or crouching.
   */
  chute: number | null = null;
  /** Where a jump from a drawn roof left it, until you land: up its slope the jump goes no faster than walking. */
  private jumpFrom: { x: number; z: number } | null = null;
  /** What is left of this frame's LIFT_MAX. */
  private liftLeft = LIFT_MAX;
  /** Seconds since your canopy began to open, or null (on your feet, or still in the free fall) */
  canopy: number | null = null;
  /** Your feet over the ground under you (m): for opening the canopy by itself and for the flare */
  air = 0;
  /** Landed from a drop */
  onChuteLand: () => void = () => {};
  /**
   * The school's play tower (world/playground.ts), set by main.ts: its ladder and its slide are rides along a line
   * (`ride`), the platform is a block like any other. `towerHint`: at the ladder's foot facing it, or on the ladder.
   * `onRung`: your feet passed a rung (a creak).
   */
  tower: PlayTower | null = null;
  ride: Ride | null = null;
  /** The trampolines and swings (toys/toys.ts), once the village has them; never on a phone. */
  toy: Toy | null = null;
  /** The ladders and ropes over the roofs round the church (roofs/roofs.ts) */
  ways: Pick<Toy, 'step' | 'drop'> | null = null;
  /** Thrown up by one: until you stand again, jump held is no wish to fly */
  private thrown = false;
  /** Just let go by one: how far the feet still come down under you (m), and how far the eyes and the view are still from where they belong */
  private unfold = { legs: 0, x: 0, y: 0, z: 0, tip: 0 };
  towerHint: 'climb' | 'ladder' | null = null;
  onRung: () => void = () => {};
  private glide = 0;
  /** Dropped off the ladder, until your feet are down: the speed across as it always was there (not footMove.ts). */
  private offLadder = false;
  private rideLook = false;
  private rideAgain = 0;
  private stooped = false;
  private ease = { x: 0, z: 0, y: 0 };
  /**
   * The drop's look (shared/parachute.mjs): the view (filmed from behind you, src/world/dropView.ts) looks down
   * in the free fall and ahead under the canopy, eased, until you look round yourself. The knees give on
   * touchdown (`dip`). Only the camera: where you aim and what the others see don't change.
   */
  private autoLook = false;
  /** Under the canopy: the steering, picked up and let go of gently (-1 left .. 1 right) */
  steer = 0;
  private dip = -1;
  /** How far the eyes dip in the landing (m) and how long it takes (s): by how hard you came down */
  private dipDepth = 0.3;
  private dipTime = 0.45;
  /** A hard landing: 0 to 1 how hard, the seconds since, and which way the view tips */
  private stumble = 0;
  private stumbleT = 0;
  private stumbleSide = 1;
  private lastStep = 0;
  /** How fast you go through the air, down and across (m/s): the wind in a drop (world/dropSound.ts) */
  get airSpeed(): number {
    return Math.hypot(this.vx, this.vy, this.vz);
  }
  private vx = 0;
  private vz = 0;
  private vy = 0;
  /** Pulling yourself up onto a ledge (MANTLE): from where to where, s gone and s it takes */
  private mantle: {
    x0: number; z0: number; y0: number; x1: number; z1: number; y1: number; t: number; len: number; hx: number; hz: number; dx: number; dz: number;
    /** The edge's height */
    top: number;
    /** A vault: its way, how far along it (m) and how fast (m/s), and on with `keep` m/s after */
    over: (OverWay & { keep: number; on: number; v: number; /** Nothing beyond it to stand on: you fall */ deep: boolean }) | null;
  } | null = null;
  /** Over a fence the body is drawn up and the eyes come up less than the feet (OVER.duck, m) */
  private duck = 0;
  /** Pulling yourself up onto a ledge (for the figure: hands on the edge) */
  /** The way your own figure faces, seen from behind with the view turned free of it (world/footCam.ts facing); else null */
  facing: number | null = null;
  get climbing(): boolean {
    return this.mantle !== null;
  }
  /** Climbing: the middle of the edge the hands hold (x, y, z), the way onto it (dx, dz) and how firmly (w: let go at the end) */
  get ledgeHold(): { x: number; y: number; z: number; dx: number; dz: number; w: number } | null {
    const m = this.mantle;
    if (!m) return null;
    const k = m.t / m.len;
    const off = m.over ? 1 - Math.max(0, (k - 0.5) / 0.2) : 1 - Math.max(0, (k - 0.75) / 0.25); // over a fence: let go halfway
    const near = Math.min(1, Math.max(0, (0.85 - Math.hypot(m.hx - this.x, m.hz - this.z)) / 0.3)); // running at it: they go out to it as you get there
    return { x: m.hx, y: m.top, z: m.hz, dx: m.dx, dz: m.dz, w: Math.max(0, off) * near };
  }
  eyeY: number;
  /**
   * The stride's clock, in steps: a heel strikes (and a footstep sounds) at each whole number. The view's movement
   * (viewMotion.ts) and the gun's bob (weapon.ts) both keep to it.
   */
  stride = 0;
  /** The view moving with your body on foot (viewMotion.ts): only the drawing, main.ts draws with it. */
  readonly motion = new ViewMotion();
  private holdTime = 0;
  private lastJumpPress = -1;
  /** When you last stood on the ground, and when a jump was pressed in the air (this.clock, s): JUMP_LATE, JUMP_EARLY */
  private groundAt = -Infinity;
  private jumpWant = -Infinity;
  private clock = 0;

  constructor(private world: World, spawn: { x: number; z: number; yaw: number }) {
    this.x = spawn.x;
    this.z = spawn.z;
    this.yaw = spawn.yaw;
    this.feet = world.groundAt(this.x, this.z, 100, 0).y;
    this.eyeY = this.feet + EYE;
  }

  /** How fast you move across the plan (m/s), over a fence too: a grenade takes it along, the camera trails it (camWeight.ts). */
  get velocity(): { x: number; z: number } {
    const m = this.mantle;
    return m?.over ? { x: m.dx * m.over.v, z: m.dz * m.over.v } : { x: this.vx, z: this.vz };
  }

  /** How fast you go up (m/s), in a jump or a fall. */
  get rising(): number {
    return this.vy;
  }

  /** Put the player somewhere directly, camera included (used by the dev test hook). */
  place(x: number, z: number, feet: number, yaw: number, pitch: number): void {
    this.toy?.drop();
    this.ways?.drop();
    Object.assign(this, { x, z, feet, yaw, pitch, vx: 0, vz: 0, vy: 0, eyeY: feet + EYE, coiling: 0, flying: false, chute: null, canopy: null, openAfter: undefined, openSoon: undefined, dip: -1, stumble: 0, roll: null, peak: feet, water: null, wetHere: null, ride: null, towerHint: null, glide: 0, offLadder: false, jumpFrom: null, mantle: null, thrown: false, unfold: { legs: 0, x: 0, y: 0, z: 0, tip: 0 } });
  }

  /** Going down the play tower's slide: how fast (m/s along it); 0 off it. */
  get slideSpeed(): number {
    return this.ride?.kind === 'slide' ? this.ride.speed : 0;
  }

  /**
   * Start a drop from where you are (place yourself up high first): the free fall, then the canopy. `jump`: out of
   * the helicopter (shared/parachute.mjs jumpStart): its speed along and the canopy opening by itself after a moment.
   */
  startDrop(jump?: { vx: number; vz: number; vy: number; openAfter: number; openSoon: number }): void {
    Object.assign(this, { chute: 0, canopy: null, coiling: 0, flying: false, mantle: null, vy: jump?.vy ?? 0, vx: jump?.vx ?? 0, vz: jump?.vz ?? 0, steer: 0, autoLook: true, lastStep: performance.now(), openAfter: jump?.openAfter, openSoon: jump?.openSoon });
    this.air = Math.max(0, this.feet - this.world.groundAt(this.x, this.z, this.feet, 0).y);
  }
  /** No parachute after all (the server's word on `base`): on down as you were, a fall from where it began. */
  cutAway(): void {
    if (this.chute !== null) Object.assign(this, { chute: null, canopy: null, openAfter: undefined, openSoon: undefined, peak: Math.max(this.feet, this.cordFrom || this.feet), noCord: true });
  }
  /** After a jump from the helicopter: the canopy opens by itself this many seconds in (else at DROP.openAt only). */
  private openAfter: number | undefined;
  /** After a jump: the canopy opens low down only from this many seconds in (clear of the machine first) */
  private openSoon: number | undefined;
  /** In a drop that began as a jump from the helicopter. */
  get jumped(): boolean {
    return this.chute !== null && this.openAfter !== undefined;
  }

  /**
   * How far the mouse and right stick turn the view this frame (radians: right, up), with
   * the look settings. Stick response is curved so small movements stay precise.
   */
  look(dt: number, input: FrameInput): [number, number] {
    const curve = (v: number) => Math.sign(v) * v * v;
    const flip = this.invertY ? -1 : 1;
    const stick = this.stickSens * this.lookScale;
    const mouse = MOUSE_SENS * this.mouseSens * this.lookScale;
    return [curve(input.lookX) * YAW_SPEED * stick * dt + input.mouseX * mouse, flip * (curve(input.lookY) * PITCH_SPEED * stick * dt - input.mouseY * mouse)];
  }

  /**
   * A picture of `dt` s. `late`: how much longer it took than the most one moves you (main.ts). On the way down you go on
   * through that too, in steps of the same size: on a slow page a fall is as fast as the world's, along the same way, and the
   * server knows it for a fall (shared/falls.mjs: one curve, by the page's clock). Also through one in which your parachute
   * opens; a drop that was on already keeps to the clock by itself (step).
   */
  update(dt: number, input: FrameInput, camera: THREE.PerspectiveCamera, late = 0): void {
    const drop = this.chute !== null;
    this.rest = late > LATE ? 0 : late;
    this.step(dt, input, camera);
    while (this.rest > 0 && this.vy < 0 && this.feet > this.ground.y + 0.001 && !this.flying && !drop && !this.water) {
      const t = Math.min(this.rest, 0.05);
      this.rest -= t;
      this.step(t, { ...input, jumpPressed: false, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0 }, camera);
    }
  }

  private step(dt: number, input: FrameInput, camera: THREE.PerspectiveCamera): void {
    this.liftLeft = LIFT_MAX;
    // A drop keeps to the clock, not to the frames: the server ends it after DROP.maxMs whatever the page
    // does, so slow frames (the village loading behind it, a slow phone) must not stretch it. Steps of at most 0.5 s.
    // Only those: `dt` is the time between two pictures, cut off at DT_MOST. This clock is read somewhere in a frame's
    // work, a few ms earlier or later each time, and taken every frame it made the whole fall tremble.
    const wall = performance.now();
    if (this.chute !== null && dt >= DT_MOST) dt = Math.min(0.5, Math.max(dt, (wall - this.lastStep) / 1000));
    if (dt > 0) this.lastStep = wall;
    this.clock += dt;

    const [turn, tilt] = this.look(dt, input);
    if (turn !== 0 || tilt !== 0) this.autoLook = false; // looking round yourself: the drop's camera lets go
    this.yaw -= turn;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + tilt));
    if (input.downHeld && !this.wasDown) this.ducked = wall;
    this.wasDown = input.downHeld;
    const roll = this.rolls(dt);
    if (roll) input = { ...input, jumpPressed: false, jumpHeld: false }; // on your back: no jump
    if (this.playTower(dt, input, camera, turn !== 0 || tilt !== 0)) return; // on the ladder or the slide: this frame is theirs
    if (this.played(this.ways, dt, input, camera, turn !== 0 || tilt !== 0)) return; // on a ladder or a rope over the roofs
    if (this.played(this.toy, dt, input, camera, turn !== 0 || tilt !== 0)) return; // on a trampoline's mat or a swing

    // Walking, relative to where you look. Crouching: slow, no sprint.
    // In water: slower the deeper it is, running hardly helps from knee deep, swimming is slow.
    const w = this.water;
    this.stooped = !this.flying && !!this.tower?.underRoof(this.x, this.z, this.feet); // under the play tower's little roof
    this.crouching = !this.flying && (input.downHeld || this.stooped || !!roll) && !w?.swimming;
    this.crouchT += ((this.crouching ? 1 : 0) - this.crouchT) * (1 - Math.exp(-dt * 12));
    // The full sprint only forward; sideways and backwards 70 % of it (footMove.ts sprintShare). Running your own way, every way.
    const share = w?.swimming || this.ownWay ? 1 : sprintShare(input.moveX, input.moveY);
    const sprint = !w ? 1 + (SPRINT_FACTOR - 1) * share : w.swimming ? 1.4 : 1 + (SPRINT_FACTOR - 1) * share * Math.max(0, 1 - w.depth / 0.6);
    const wade = !w ? 1 : w.swimming ? SWIM : 1 / (1 + 1.1 * w.depth);
    // Just after a hard landing: slowed for a moment while you find your feet.
    const shaken = this.stumble > 0 && this.stumbleT < STUMBLE ? 1 - 0.6 * this.stumble * (1 - this.stumbleT / STUMBLE) : 1;
    const jog = !w ? 1 + (JOG_FACTOR - 1) * share : 1; // in the water as before: wading and swimming keep their pace
    const speed = (this.crouching ? this.walkSpeed * 0.45 : this.walkSpeed * (input.sprint ? sprint : input.walk ? 1 : jog)) * wade * this.turbo * shaken * this.carry;
    if (this.chute !== null) {
      // The skydive (shared/parachute.mjs): in the free fall the move keys track and slide and the dive key
      // dives; jump opens the canopy. Under it left and right turn (picked up and let go of gently), forward
      // and back glide faster or brake.
      this.chute += dt;
      this.crouching = false;
      this.steer += ((this.canopy === null ? 0 : input.moveX) - this.steer) * (1 - Math.exp(-dt * 4));
      this.yaw -= this.steer * DROP.turn * dt;
      const s = { t: this.chute, open: this.canopy, vx: this.vx, vz: this.vz, vy: this.vy, air: this.air, openAfter: this.openAfter, openSoon: this.openSoon };
      dropStep(s, { moveX: input.moveX, moveY: input.moveY, dive: input.downHeld, open: input.jumpPressed }, this.yaw, dt);
      Object.assign(this, { canopy: s.open, vx: s.vx, vz: s.vz, vy: s.vy });
    } else {
      this.steer = 0;
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      let tx = (-sin * input.moveY + cos * input.moveX) * speed;
      let tz = (-cos * input.moveY - sin * input.moveX) * speed;
      // Just out of a parachute: a few steps run the glide out, until you walk yourself.
      if (this.runOut > 0) {
        this.runOut = Math.hypot(input.moveX, input.moveY) > 0.1 || this.flying || w?.swimming ? 0 : Math.max(0, this.runOut - dt);
        if (this.runOut > 0) [tx, tz] = [this.outX, this.outZ];
      }
      this.wantX = tx;
      this.wantZ = tz;
      // On your feet the speed builds up and stops as a body's does (footMove.ts). Flying, swimming and just off the
      // slide keep their own; so does a speed past any pace on foot (just out of a drop): it dies away as it did.
      const top = this.walkSpeed * SPRINT_FACTOR * this.turbo;
      const air = this.feet > this.ground.y + 0.01; // feet off the ground as the last frame left them: a jump or a fall
      if (!air) this.offLadder = false;
      if (roll) Object.assign(this, { vx: roll.x * roll.v, vz: roll.z * roll.v }); // over you go, whatever the keys say
      else if (this.glide > 0 || this.offLadder || this.flying || w?.swimming || Math.hypot(this.vx, this.vz) > top + 0.01) {
        const blend = 1 - Math.exp(-(this.glide > 0 ? 3 : 12) * dt); // just off the slide: its speed dies away slowly
        this.vx += (tx - this.vx) * blend;
        this.vz += (tz - this.vz) * blend;
      } else {
        Object.assign(VEL, { x: this.vx, z: this.vz });
        // Filmed from behind and not aiming, with more weight; not on a roof or before a drop: there they stop at once.
        this.heavy = this.ownWay && this.filmed && !air && !this.ground.drawn && this.world.groundAt(this.x + this.vx * EDGE.ahead, this.z + this.vz * EDGE.ahead, this.feet, STEP_UP).y > this.feet - EDGE.deep;
        (this.heavy ? ownStep : footStep)(VEL, tx, tz, dt, (this.walkSpeed * this.turbo) / PACE, air); // in the air a quarter of the control, the speed kept
        this.vx = VEL.x;
        this.vz = VEL.z;
      }
      this.glide = Math.max(0, this.glide - dt);
    }

    if (this.mantle) this.vx = this.vz = 0; // climbing: vertical() moves you
    // Move in small steps so fast movement can't skip through thin glass. The edge of the game
    // stops you like a wall, after the walls (none of them can push you over it).
    this.atEdge = false;
    const dist = Math.hypot(this.vx, this.vz) * dt;
    const steps = Math.max(1, Math.ceil(dist / 0.08));
    const pos = { x: this.x, z: this.z };
    for (let i = 0; i < steps; i++) {
      const was = { x: pos.x, z: pos.z };
      let sx = (this.vx * dt) / steps;
      let sz = (this.vz * dt) / steps;
      // Up a roof slower the steeper it is: full pace to 35 degrees, none from 60, along and down free; only the part of a
      // step straight up the roof is cut (World.roofStep). A jump from a roof keeps to the slope it left.
      const onRoof = this.chute === null && !this.flying && !!this.ground.drawn && this.feet <= this.ground.y + 0.01;
      if (onRoof || (this.jumpFrom && this.chute === null && !this.flying)) {
        const at = onRoof || !this.jumpFrom ? pos : this.jumpFrom;
        const cut = this.world.roofStep(at.x, at.z, sx, sz, CUT);
        sx = cut.x;
        sz = cut.z;
      }
      pos.x += sx;
      pos.z += sz;
      this.world.resolve(pos, this.feet, RADIUS, STEP_UP, HEIGHT);
      if (this.world.keepIn(pos, RADIUS)) this.atEdge = true;
      // A drawn roof rising beside you (a gable over a lower roof, a chimney, a dormer, a low eave) pushes you off as a
      // wall does; one ahead stops you: along it on x or z, else stay. From a spot inside one (put or landed there) every
      // way is open, and the feet go up onto it (World.roofOut, in vertical): nobody is stuck between roofs.
      this.world.roofPush(pos, this.feet, RADIUS, STEP_UP, HEIGHT);
      const roofIn = (x: number, z: number) => this.world.roofBlocks(x, z, this.feet, STEP_UP, HEIGHT);
      if (roofIn(pos.x, pos.z) && !roofIn(was.x, was.z)) {
        if (!roofIn(pos.x, was.z)) pos.z = was.z;
        else if (!roofIn(was.x, pos.z)) pos.x = was.x;
        else Object.assign(pos, was);
      }
      this.ground = this.world.groundAt(pos.x, pos.z, this.feet, STEP_UP);
      this.wetHere = this.chute === null ? wetGround(pos.x, pos.z, this.ground) : null; // a pond's floor, or afloat
      if (this.ground.y > this.feet && this.vy <= 0) this.feet = this.lifted(this.ground.y); // step up
    }
    this.x = pos.x;
    this.z = pos.z;

    const feetWas = this.feet;
    if (this.chute !== null) this.descend(dt);
    else this.vertical(dt, input);
    if (this.feet !== feetWas) {
      // Moved up or down this frame (a drop, a fall, a jump, flying) into a block's or a home barrier's height: out of
      // it now, not a frame later (the move across came first). The homes' access control on the page (shared/homes.mjs
      // bands, main.ts homeLocks.barrier): never inside a locked home's inside for a single frame.
      pos.x = this.x;
      pos.z = this.z;
      this.world.resolve(pos, this.feet, RADIUS, STEP_UP, HEIGHT);
      if (this.world.keepIn(pos, RADIUS)) this.atEdge = true;
      if (pos.x !== this.x || pos.z !== this.z) {
        this.x = pos.x;
        this.z = pos.z;
        this.ground = this.world.groundAt(pos.x, pos.z, this.feet, STEP_UP);
      }
    }
    this.air = Math.max(0, this.feet - this.ground.y);
    this.water = this.wetHere && !this.flying && this.feet < this.wetHere.level ? this.wetHere : null;
    const swim = this.water?.swimming ? 1 : 0;

    // Camera: smooth the height so stairs feel like steps, not jolts.
    const moving = Math.hypot(this.vx, this.vz);
    const onFoot = !this.flying && this.feet <= this.ground.y + 0.01;
    // A footstep every stride: about 0.85 m walking, 1.2 m running. The stride's clock goes on with each.
    if (onFoot && moving > 0.3 && this.vy >= 0 && !roll) {
      const was = Math.floor(this.stride);
      this.stride += (moving * dt) / (0.65 + 0.15 * moving);
      if (this.drawnStep() ?? Math.floor(this.stride) > was) this.onStep(moving);
    }
    // The view's movement on foot (viewMotion.ts): not swimming, flying or in a drop. Only the drawing moves.
    if (!swim && !this.flying && this.chute === null) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      this.motion.feed({
        phase: this.stride, speed: moving / this.turbo, ahead: (-sin * this.vx - cos * this.vz) / this.turbo, right: (cos * this.vx - sin * this.vz) / this.turbo,
        grounded: onFoot, sprint: input.sprint && !this.crouching,
      });
    }
    // Afloat: a slow rise and fall on the water. (The stride's movement is drawn, not here: viewMotion.ts.)
    const un = this.unfold;
    if (!this.mantle) this.duck *= Math.exp(-dt * 12);
    const target = this.feet + EYE - this.crouchT * 0.5 - this.duck + Math.sin(this.clock * 1.9) * 0.03 * swim + un.y;
    const follow = !onFoot || this.vy < 0 || target < this.eyeY - 0.4 ? 1 : 1 - Math.exp(-dt * 16); // (onto a trampoline: still falling)
    this.eyeY += (target - this.eyeY) * follow;

    // The drop's look, until you look round yourself: down at the ground below in the free fall, ahead and
    // down to where you are going under the canopy, nearly level for the touchdown.
    if (this.chute !== null && this.autoLook) {
      const look = this.canopy === null ? -0.6 : this.air < 12 ? -0.16 : -0.26;
      this.pitch += (look - this.pitch) * (1 - Math.exp(-dt * 1.5));
    }
    // Touching down: the knees give and straighten again, deeper and slower the harder you came down. With the
    // camera's movement off (viewMotion.ts) a smaller dip, still telling you that you landed, and no stumbling view.
    const still = this.motion.strength <= 0;
    let knees = 0;
    if (this.dip >= 0) {
      this.dip += dt / this.dipTime;
      knees = this.dip < 1 ? (swim ? Math.min(0.15, this.dipDepth) : this.dipDepth) * Math.sin(Math.PI * this.dip) * (1 - this.dip * 0.4) : 0; // into deep water: a shallow dip, eyes above it
      if (this.dip >= 1) this.dip = -1;
      if (still) knees *= 0.4;
    }
    // A hard landing: the view pitches down and tips to one side, and comes back (only the view).
    let nod = 0;
    let tip = 0;
    if (this.stumble > 0) {
      this.stumbleT += dt;
      const t = this.stumbleT / STUMBLE;
      if (t >= 1) this.stumble = 0;
      else {
        const e = still ? 0 : Math.sin(Math.PI * Math.min(1, t * 2.2)) * (1 - t) ** 0.5; // (its slowing down, above, stays)
        nod = -0.14 * this.stumble * e;
        tip = 0.09 * this.stumble * this.stumbleSide * e;
      }
    }
    if (roll) {
      const over = Math.sin(Math.PI * Math.min(1, roll.t / ROLL.time));
      knees = Math.max(knees, ROLL.dip * over * (still ? 0.4 : 1));
      if (!still) [nod, tip] = [-ROLL.nod * over, ROLL.tip * over];
    }
    camera.position.set(this.x + un.x, this.eyeY - this.down * 1.3 - knees, this.z + un.z);
    camera.rotation.set(this.pitch + nod + un.tip, this.yaw, this.down * 0.5 + tip, 'YXZ');
    if (un.x || un.y || un.z || un.tip) {
      const left = Math.exp(-dt * UNFOLD.eyes);
      for (const k of ['x', 'y', 'z', 'tip'] as const) un[k] = Math.abs(un[k]) < 1e-3 ? 0 : un[k] * left;
    }
    const flip = still ? 0 : this.toy?.flip ?? 0;
    if (flip) {
      // Turning over above a trampoline: the eyes go round the body's middle, the view with them.
      const up = this.eyeY - this.feet - FLIP_MID;
      camera.position.set(this.x - Math.sin(this.yaw) * Math.sin(flip) * up, this.feet + FLIP_MID + Math.cos(flip) * up, this.z - Math.cos(this.yaw) * Math.sin(flip) * up);
      camera.rotation.x -= flip;
    }
  }

  /**
   * A trampoline's mat or a swing's seat (toys/toys.ts) has you, or a ladder or a rope (roofs/ways.ts): it says where you
   * are, no walking or falling. True while it does; in the air over a mat you fall as ever, and it takes you again.
   */
  private played(toy: Pick<Toy, 'step' | 'drop'> | null, dt: number, input: FrameInput, camera: THREE.PerspectiveCamera, looked: boolean): boolean {
    if (!toy) return false;
    if (this.chute !== null || this.flying || this.water || this.down > 0 || this.mantle) {
      toy.drop();
      return false;
    }
    const { x, z, feet, yaw, pitch, vx, vy, vz } = this;
    const h = toy.step({ x, z, feet, yaw, pitch, vx, vy, vz, floor: this.ground.y }, dt, input, looked);
    if (!h) return false;
    Object.assign(this, { x: h.x, z: h.z, feet: h.feet, vx: h.vx, vy: h.vy, vz: h.vz, thrown: !!h.thrown, holdTime: 0, air: 0, atEdge: false, stooped: false, jumpFrom: null, runOut: 0, glide: 0, dip: -1, stumble: 0, peak: h.feet });
    this.yaw += h.turn ?? 0;
    this.pitch += h.nod ?? 0;
    this.ground = { y: h.feet, mat: h.mat, name: this.world.groundAt(h.x, h.z, h.feet, STEP_UP).name }; // the room it is in keeps its name, and its light
    this.crouching = !!h.sitting || (input.downHeld && !h.upright);
    this.crouchT += ((this.crouching ? 1 : 0) - this.crouchT) * (1 - Math.exp(-dt * 12));
    const low = this.crouchT * 0.5;
    const sat = h.sitting || h.fold !== undefined;
    this.eyeY = h.feet + h.eye[1] - (sat ? 0 : low);
    const tip = this.motion.strength > 0 ? h.tip ?? 0 : 0;
    camera.position.set(h.x + h.eye[0], this.eyeY, h.z + h.eye[2]);
    camera.rotation.set(this.pitch + tip, this.yaw, (h.roll ?? 0) * Math.min(1, this.motion.strength), 'YXZ');
    this.unfold = { legs: h.fold ?? 0, x: h.eye[0], y: h.done ? h.eye[1] - EYE + (sat ? low : 0) : 0, z: h.eye[2], tip };
    return true;
  }

  /**
   * The play tower's ladder and slide (world/playground.ts): onto one from where you are, along it, and off at its end
   * or with a jump (off the ladder you drop; off the slide you hop to the side the stick says, with its speed). True
   * while on one: the frame is theirs, no walking or falling. On the slide you sit (the crouch the others see), the
   * view low, swaying a little and looking down the slide until you look round yourself.
   */
  private playTower(dt: number, input: FrameInput, camera: THREE.PerspectiveCamera, looked: boolean): boolean {
    const tw = this.tower;
    this.towerHint = null;
    if (!tw || this.chute !== null || this.flying || this.water || this.down > 0) {
      this.ride = null;
      return false;
    }
    if (!this.ride) {
      if (this.clock < this.rideAgain) return false; // just let go: not straight back on
      this.ride = tw.grab(this.x, this.z, this.feet, this.yaw, input.moveY, this.vx, this.vz) ?? tw.enter(this.x, this.z, this.feet, this.vx, this.vz);
      if (!this.ride) {
        if (tw.atFoot(this.x, this.z, this.feet, this.yaw)) this.towerHint = 'climb';
        return false;
      }
      // From where you were onto the ride's line over a few frames, so the view doesn't jump.
      const from = this.ride.kind === 'ladder' ? tw.climbPose(this.ride.s) : tw.slidePose(this.ride);
      this.ease = { x: this.x - from.x, z: this.z - from.z, y: this.feet - from.feet };
      this.rideLook = this.ride.kind === 'slide';
      this.vy = 0;
    }
    const r = this.ride;
    const { v, w } = tw.t;
    let pose: { x: number; z: number; feet: number };
    let roll = 0;
    if (input.jumpPressed) {
      // Let go: off the ladder you drop, a little away from it; off the slide a hop with its speed, to the side you steer.
      if (r.kind === 'ladder') {
        [this.vx, this.vz, this.vy] = [-w[0], -w[1], 0];
        this.offLadder = true;
      }
      else {
        const s = r.speed * Math.cos(tw.slidePose(r).slope);
        [this.vx, this.vz, this.vy] = [w[0] * s + v[0] * input.moveX * 1.5, w[1] * s + v[1] * input.moveX * 1.5, Math.sqrt(2 * GRAVITY * JUMP_HEIGHT)];
        this.glide = GLIDE;
      }
      this.ride = null;
      this.crouching = false;
      this.rideAgain = this.clock + 0.6;
      return false;
    }
    if (r.kind === 'ladder') {
      const step = tw.climb(r, dt, input.moveY, tw.facing(this.yaw));
      for (let k = 0; k < step.rungs; k++) this.onRung();
      pose = tw.climbPose(r.s);
      this.vx = this.vz = 0;
      if (step.end) this.ride = null; // on the platform, or back on the ground
    } else {
      const done = tw.slide(r, dt);
      const p = tw.slidePose(r);
      pose = p;
      const s = r.speed * Math.cos(p.slope);
      [this.vx, this.vz] = [w[0] * s, w[1] * s];
      roll = p.sway * 0.9;
      if (looked) this.rideLook = false;
      if (this.rideLook) {
        // Looking down the slide, eased: the way it goes and a little below its slope.
        let turn = tw.yaw - this.yaw;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        const k = 1 - Math.exp(-dt * 3);
        this.yaw += turn * k;
        this.pitch += (-(p.slope * 0.7 + 0.12) - this.pitch) * k;
      }
      if (done) {
        [this.vx, this.vz] = tw.carry(r); // standing up with a little speed
        this.glide = GLIDE;
        this.ride = null;
      }
    }
    const fade = Math.exp(-dt * 8);
    this.ease = { x: this.ease.x * fade, z: this.ease.z * fade, y: this.ease.y * fade };
    const end = !this.ride;
    this.x = pose.x + (end ? 0 : this.ease.x);
    this.z = pose.z + (end ? 0 : this.ease.z);
    this.feet = this.peak = pose.feet + (end ? 0 : this.ease.y);
    this.ground = end ? this.world.groundAt(this.x, this.z, this.feet, STEP_UP) : { y: this.feet, name: tw.name, mat: 'oak' };
    this.towerHint = this.ride?.kind === 'ladder' ? 'ladder' : null;
    this.air = 0;
    this.atEdge = false;
    const sitting = this.ride?.kind === 'slide';
    this.stooped = !sitting && tw.underRoof(this.x, this.z, this.feet); // the ladder's top step, under the roof
    this.crouching = sitting || this.stooped;
    this.crouchT += ((this.crouching ? 1 : 0) - this.crouchT) * (1 - Math.exp(-dt * 12));
    this.eyeY += (this.feet + (sitting ? EYE_SIT : EYE - this.crouchT * 0.5) - this.eyeY) * (1 - Math.exp(-dt * 10));
    camera.position.set(this.x, this.eyeY - this.down * 1.3, this.z);
    camera.rotation.set(this.pitch, this.yaw, roll, 'YXZ');
    return true;
  }

  /** The keys of this picture, before `update`: braking down to the ground you come to a stand there, you don't turn round and walk back. */
  braking(input: FrameInput): void {
    this.braked = input.moveY < -0.3 && (this.chute === null ? this.braked : this.canopy !== null);
    if (this.braked && this.chute === null) input.moveY = 0;
  }
  /** After `update`: the way the keys ask you to go (a yaw), or null for none. The brake is none, not even in the picture it brings you down in. */
  asked({ moveX, moveY }: FrameInput): number | null {
    const ahead = this.braked ? 0 : moveY;
    return Math.hypot(moveX, ahead) > 0.15 ? this.yaw + Math.atan2(-moveX, ahead) : null;
  }

  /**
   * In a drop: falling, then sinking under the canopy, slower in the flare near the ground (dropStep set the
   * speed); on your feet when you touch the ground, roofs included (or when a drop takes far too long). Never
   * up: no ceiling to keep to (the drop starts over the flying ceiling, and the server allows that only now).
   */
  private descend(dt: number): void {
    const t = this.chute ?? 0;
    let next = this.feet + Math.min(0, this.vy) * dt;
    if (next <= this.ground.y || t > DROP.maxMs / 1000) {
      if (next <= this.ground.y) Object.assign(this, { dip: 0, dipDepth: 0.3, dipTime: 0.45 }); // on your feet: the knees give
      next = Math.max(next, this.ground.y);
      this.vy = 0;
      this.chute = this.canopy = null;
      const sp = Math.hypot(this.vx, this.vz);
      if (sp > 0.4) Object.assign(this, { runOut: RUN_OUT.time, outX: (this.vx / sp) * RUN_OUT.speed, outZ: (this.vz / sp) * RUN_OUT.speed });
      this.onChuteLand();
    }
    this.feet = this.peak = next;
  }

  /** On through a landing roll by `dt` s: null once you are up again, or off the ground, in the water or beaten. */
  private rolls(dt: number): { t: number; x: number; z: number; v: number } | null {
    const r = this.roll;
    if (r && ((r.t += dt) >= ROLL.time || this.feet - this.ground.y > STEP_UP || this.water || this.flying || this.chute !== null || this.down > 0)) this.roll = null;
    return this.roll;
  }

  /** Down, and over: the way you came, standing still the way you face, a step short of the next edge. */
  private goOver(): void {
    const sp = Math.hypot(this.vx, this.vz);
    const yaw = this.facing ?? this.yaw;
    const x = sp > 0.5 ? this.vx / sp : -Math.sin(yaw);
    const z = sp > 0.5 ? this.vz / sp : -Math.cos(yaw);
    let v = Math.min(ROLL.fast, Math.max(ROLL.slow, sp));
    for (let d = 0.3, y = this.feet; d < v * ROLL.time + 0.6; d += 0.3) {
      const on = this.world.groundAt(this.x + x * d, this.z + z * d, y, STEP_UP).y;
      if (y - on > STEP_UP) v = Math.max(0, d - 0.6) / ROLL.time;
      y = on;
    }
    this.roll = { t: 0, x, z, v };
  }

  /**
   * Down on your feet at `speed` m/s: the knees take it, a few centimetres from a jump, a third of a metre
   * from a roof; from a big drop you stumble (not into deep water, which takes it; not flying down).
   */
  private landed(speed: number): void {
    if (this.flying) return;
    const { depth, time, stumble } = landingFeel(speed);
    Object.assign(this, { dip: 0, dipDepth: depth, dipTime: time });
    if (this.wetHere?.swimming) {
      if (speed < 4) this.dip = -1; // a plunge into deep water: the view dips and comes up
      return;
    }
    if (stumble > 0) Object.assign(this, { stumble, stumbleT: 0, stumbleSide: Math.random() < 0.5 ? -1 : 1 });
  }

  /** Something hard hit you (a cobblestone: shared/stones.mjs): you stumble as after a hard landing, `hard` 0 to 1. */
  stagger(hard: number): void {
    if (!this.flying) Object.assign(this, { stumble: hard, stumbleT: 0, stumbleSide: Math.random() < 0.5 ? -1 : 1 });
  }

  /** Jumping, falling, and Minecraft-style flying (hold jump to rise, C or Circle to sink). */
  /**
   * An edge ahead (the way you move, standing still the way you look) between MANTLE.low and MANTLE.most above the feet,
   * with room to stand on it and nothing in the way up or across: starts the climb and says so. Walls, roofs and the
   * homes' barriers all count (World.resolve), so it never takes you anywhere walking couldn't be.
   */
  private ledge(): boolean {
    if (this.flying || this.chute !== null || this.crouching) return false;
    const sp = Math.hypot(this.vx, this.vz);
    const yaw = this.facing ?? this.yaw;
    const dx = sp > 0.3 ? this.vx / sp : -Math.sin(yaw);
    const dz = sp > 0.3 ? this.vz / sp : -Math.cos(yaw);
    const close = RADIUS + 0.31;
    let reach = close + VAULT.ahead * Math.max(0, Math.min(sp, OVER.most) - VAULT.from);
    let low: { d: number; top: number } | null = null; // no way over this one: a rail may stand on it or right behind it
    for (let d = RADIUS + 0.02; d <= reach; d += 0.03) {
      const edge = this.world.groundAt(this.x + dx * d, this.z + dz * d, this.feet, MANTLE.most);
      if (edge.mat && SOFT_TOPS.has(edge.mat)) return false; // a hedge: nothing to stand on
      const top = edge.y;
      const rise = top - this.feet;
      if (rise < MANTLE.low || rise > MANTLE.most || (low && top < low.top + 0.1)) continue;
      // Where you stand afterwards: a body's width past the edge, on the same top.
      const land = d + RADIUS + 0.1;
      const x1 = this.x + dx * land;
      const z1 = this.z + dz * land;
      if (Math.abs(this.world.groundAt(x1, z1, top, 0.1).y - top) > 0.08) {
        if (rise > VAULT.most) return false;
        if (this.vault(d, dx, dz, edge, sp, low?.d)) return true;
        if (low) return false;
        low = { d, top };
        reach = d + VAULT.thick;
        continue;
      }
      if (d > close || low) return false; // up onto it: from close by
      // Nothing over your head on the way up, nothing across the top on the way in, nothing where you end.
      if (this.world.ceilingAbove(this.x, this.z, RADIUS, this.feet + HEIGHT, top + HEIGHT + 0.05) !== null) return false;
      const p = { x: this.x, z: this.z };
      for (let i = 1; i <= 6; i++) {
        const wx = this.x + (x1 - this.x) * (i / 6);
        const wz = this.z + (z1 - this.z) * (i / 6);
        p.x = wx;
        p.z = wz;
        this.world.resolve(p, top + 0.02, RADIUS, 0.05, HEIGHT);
        if (Math.hypot(p.x - wx, p.z - wz) > 0.01) return false;
      }
      if (this.world.roofBlocks(x1, z1, top, STEP_UP, HEIGHT) || this.world.keepIn({ x: x1, z: z1 }, RADIUS)) return false;
      this.mantle = { x0: this.x, z0: this.z, y0: this.feet, x1, z1, y1: top, t: 0, len: MANTLE.time + MANTLE.per * rise, hx: this.x + dx * (d - 0.06), hz: this.z + dz * (d - 0.06), dx, dz, top, over: null };
      this.vx = this.vz = this.vy = 0;
      this.jumpFrom = null;
      this.onClimb(edge.mat);
      return true;
    }
    return false;
  }

  /**
   * Over the fence or thin wall whose top is `d` m ahead (`dx`, `dz`) at `edge`: where its far side is, room and ground
   * to land on past it, nothing in the way over it (walls, roofs, the homes' barriers: World.resolve). Starts the vault
   * and says so. `from`: a lower wall right before it, a rail's (the church's roof walk): the two are one fence.
   */
  private vault(d: number, dx: number, dz: number, edge: { y: number; mat?: string }, sp: number, from = d): boolean {
    const top = edge.y;
    const along = (l: number) => this.world.groundAt(this.x + dx * l, this.z + dz * l, top, 0.1).y;
    // Something to put both hands on: the top goes on a shoulder's width each side (not a post or a bollard).
    const hx = this.x + dx * (d + 0.02), hz = this.z + dz * (d + 0.02);
    for (const side of [-0.3, 0.3]) if (this.world.groundAt(hx - dz * side, hz + dx * side, top, 0.1).y < top - 0.1) return false;
    let far = -1;
    for (let l = d + 0.05; l <= from + VAULT.thick + 0.001; l += 0.05) if (along(l) < top - 0.3) { far = l; break; }
    if (far < 0) return false;
    if (this.world.ceilingAbove(this.x, this.z, RADIUS, this.feet + HEIGHT, top + HEIGHT + 0.1) !== null) return false;
    // Room to land just past it, or no vault. Your pace takes you further on only as far as you could have walked from there,
    // and you go for it from further off only where nothing is in your way to it: no fence opens that stopped you before.
    const least = far + RADIUS + 0.1;
    const past = this.beyond(least, dx, dz, top);
    if (past === null) return false;
    const { y: down, deep } = past;
    const upTo = from - RADIUS - 0.1;
    if (from > RADIUS + 0.31 && this.walkable(0, () => upTo, dx, dz, this.feet).l < upTo - 0.001) return false;
    let near = from; // where it begins, to a centimetre
    while (from === d && near > d - 0.05 && along(near - 0.01) > top - 0.1) near -= 0.01;
    const fence = { near, far, rise: top - this.feet, speed: sp };
    const { l: land, y: y1 } = deep ? { l: least, y: down } : this.walkable(least, (y) => overWay({ ...fence, down: y - this.feet }).land, dx, dz, down, top);
    const way = overWay({ ...fence, land, down: y1 - this.feet });
    this.mantle = {
      x0: this.x, z0: this.z, y0: this.feet, x1: this.x + dx * land, z1: this.z + dz * land, y1, t: 0, len: way.time, hx: this.x + dx * (d + 0.02), hz: this.z + dz * (d + 0.02), dx, dz, top,
      over: { ...way, keep: sp > 0.5 ? Math.min(way.pace, overPace(sp)) : way.pace * 0.4, on: 0, v: sp, deep },
    };
    this.vx = this.vz = this.vy = 0;
    this.jumpFrom = null;
    this.onClimb(edge.mat);
    return true;
  }

  /**
   * How far you could walk along (`dx`, `dz`) from `l` m ahead with your feet at `y`: the last place with room, and its
   * height. No further than `to` says for the height there. `top`: you come down to it from over there.
   */
  private walkable(l: number, to: (y: number) => number, dx: number, dz: number, y: number, top?: number): { l: number; y: number } {
    const p = { x: 0, z: 0 };
    while (l < to(y) - 0.001) {
      const on = Math.min(to(y), l + 0.1);
      const x = (p.x = this.x + dx * on), z = (p.z = this.z + dz * on);
      const ground = this.world.groundAt(x, z, y, STEP_UP).y;
      if (ground < this.feet - VAULT.drop || ground > this.feet + VAULT.rise || to(ground) < on - 0.001) break;
      this.world.resolve(p, ground, RADIUS, STEP_UP, HEIGHT);
      if (Math.hypot(p.x - x, p.z - z) > 0.01) break;
      if (this.world.roofBlocks(x, z, ground, STEP_UP, HEIGHT) || this.world.keepIn({ x, z }, RADIUS)) break;
      if (top !== undefined && this.world.ceilingAbove(x, z, RADIUS, ground + HEIGHT, top + HEIGHT + 0.1) !== null) break;
      l = on;
      y = ground;
    }
    return { l, y };
  }

  /**
   * The ground `land` m on (`dx`, `dz`), over a fence with its top at `top`, if there is a free way over to it and room to stand
   * there; else null. `deep`: it lies too far down for that: the way ends as high as you started, and from there you fall.
   */
  private beyond(land: number, dx: number, dz: number, top: number): { y: number; deep: boolean } | null {
    const x1 = this.x + dx * land;
    const z1 = this.z + dz * land;
    const ground = this.world.groundAt(x1, z1, top, 0.1).y;
    if (ground > this.feet + VAULT.rise) return null;
    const deep = ground < this.feet - VAULT.drop;
    const y1 = deep ? this.feet : ground;
    if (this.world.ceilingAbove(x1, z1, RADIUS, y1 + HEIGHT, top + HEIGHT + 0.1) !== null) return null;
    // Over the top at its height, then standing where you land.
    const p = { x: this.x, z: this.z };
    const n = Math.max(8, Math.ceil(land / 0.15));
    for (let i = 1; i <= n; i++) {
      const wx = this.x + (x1 - this.x) * (i / n);
      const wz = this.z + (z1 - this.z) * (i / n);
      p.x = wx;
      p.z = wz;
      this.world.resolve(p, top + 0.05, RADIUS, 0.05, HEIGHT);
      if (Math.hypot(p.x - wx, p.z - wz) > 0.01) return null;
    }
    p.x = x1;
    p.z = z1;
    this.world.resolve(p, y1, RADIUS, STEP_UP, HEIGHT);
    if (Math.hypot(p.x - x1, p.z - z1) > 0.01) return null;
    if (this.world.roofBlocks(x1, z1, y1, STEP_UP, HEIGHT) || this.world.keepIn({ x: x1, z: z1 }, RADIUS)) return null;
    return { y: y1, deep };
  }

  /** A frame of the climb onto a ledge: up first, then across onto it; at the end on your feet there. A vault: up, over, down. */
  private climb(dt: number): void {
    const m = this.mantle!;
    const late = Math.max(0, m.t + dt - m.len);
    m.t = Math.min(m.len, m.t + dt);
    const k = m.t / m.len;
    const ease = (a: number) => a * a * (3 - 2 * a);
    if (m.over) {
      const { along, up } = m.over.at(m.t);
      if (dt - late > 1e-4) m.over.v = (along - m.over.on) / (dt - late);
      m.over.on = along;
      this.feet = m.y0 + up;
      this.duck = OVER.duck * ease(Math.min(1, Math.max(0, up / Math.max(0.1, m.top - OVER.under - m.y0))));
      this.x = m.x0 + m.dx * along;
      this.z = m.z0 + m.dz * along;
      this.vy = 0;
      if (k >= 1) {
        this.mantle = null;
        this.feet = m.y1;
        if (m.over.deep) this.vy = -m.over.drop;
        else this.groundAt = this.clock;
        this.vx = m.dx * m.over.keep;
        this.vz = m.dz * m.over.keep;
        this.x += this.vx * late; // what is left of the frame: no hitch as you land
        this.z += this.vz * late;
      }
      this.ground = this.world.groundAt(this.x, this.z, this.feet, STEP_UP);
      this.peak = m.over.deep ? Math.max(this.peak, this.feet) : this.feet; // over a rail and down: from over the rail
      if (k >= 1 && !m.over.deep) {
        this.onLand(m.over.drop, 0, false);
        this.landed(m.over.drop);
      } else if (this.ground.y > Math.max(m.y0, m.y1)) this.ground = { ...this.ground, y: Math.max(m.y0, m.y1) }; // over its top: still in the air
      return;
    }
    const up = ease(Math.min(1, k / MANTLE.up));
    const across = ease(Math.max(0, (k - MANTLE.up * 0.7) / (1 - MANTLE.up * 0.7)));
    this.feet = this.peak = m.y0 + (m.y1 + 0.02 - m.y0) * up;
    this.x = m.x0 + (m.x1 - m.x0) * across;
    this.z = m.z0 + (m.z1 - m.z0) * across;
    this.vy = 0;
    if (k >= 1) {
      this.mantle = null;
      this.feet = m.y1;
      this.groundAt = this.clock;
      this.onStep(this.walkSpeed); // on your feet up there
    }
    this.ground = this.world.groundAt(this.x, this.z, this.feet, STEP_UP);
  }

  /** Feet going up to `floor`: a block's step at once, onto a drawn roof at most what is left of LIFT_MAX this frame. */
  private lifted(floor: number): number {
    if (floor <= this.feet || !this.ground.drawn) return floor;
    const y = Math.min(floor, this.feet + this.liftLeft);
    this.liftLeft -= y - this.feet;
    return y;
  }

  private vertical(dt: number, input: FrameInput): void {
    if (this.mantle) return this.climb(dt);
    // Feet inside a roof's solid that walls stand under (a model's roof came in round you after you stood there:
    // world/modelRoofs.ts; or you were put there): up out of it at RISE. Under a roof with no wall you stay on your floor.
    const out = this.flying ? null : this.world.roofOut(this.x, this.z, this.feet, STEP_UP);
    if (out !== null) {
      this.comeDown(this.feet); // fallen into its slope: that is where it ended
      this.feet = this.peak = Math.min(out, this.feet + Math.min(this.liftLeft, RISE * dt));
      this.liftLeft = 0;
      return;
    }
    if (this.unfold.legs > 0.01) {
      // Up from a swing's seat: the feet come down under the body. Standing up from it, that is all; leapt from it, on they fly.
      const down = this.unfold.legs * (1 - Math.exp(-dt * UNFOLD.legs));
      this.unfold.legs -= down;
      this.feet = Math.max(this.ground.y, this.feet - down);
      if (this.vy === 0 && !input.jumpPressed && this.feet - this.ground.y <= STEP_UP) return;
    }
    const grounded = !this.flying && this.vy <= 0 && this.feet <= this.ground.y + 0.001;
    if (grounded) {
      if (this.vy < 0 && !this.bounces()) this.comeDown(this.feet); // falling and moving on, into a slope: landed, before anything else
      this.groundAt = this.clock;
      this.peak = this.feet;
    }
    // Just off an edge (falling, not from a jump of your own), or a press waiting for the ground (JUMP_EARLY, JUMP_LATE).
    const footing = grounded || (!this.flying && this.vy <= 0 && this.clock - this.groundAt < JUMP_LATE);
    const waiting = !input.jumpPressed && grounded && this.clock - this.jumpWant < JUMP_EARLY;

    if (input.jumpPressed || waiting) {
      if (input.jumpPressed && this.flying && this.clock - this.lastJumpPress < DOUBLE_TAP) {
        this.flying = false; // double tap: stop flying and drop
      } else if (!footing && !this.flying && input.jumpPressed && this.vy > -2 && !this.water && this.ledge()) {
        this.jumpWant = this.groundAt = -Infinity; // in the air at an edge: up onto it
      } else if (!footing && !this.flying && input.jumpPressed) {
        this.jumpWant = this.clock; // in the air: jumps as you land, if that is soon
        this.cord = !this.noCord;
      } else if (footing && !this.water && !this.stooped && this.ledge()) {
        this.jumpWant = this.groundAt = -Infinity; // facing an edge: up onto it, no jump
      } else if (footing && !this.water?.swimming && !this.stooped) { // no jumping into the play tower's roof
        this.jumpWant = this.groundAt = -Infinity;
        if (grounded && this.filmed && this.ownWay && !this.water && this.coiling <= 0 && Math.hypot(this.vx, this.vz) < COIL.pace) this.coiling = COIL.time;
        else if (this.coiling <= 0) this.jumpOff();
      }
      if (input.jumpPressed) this.lastJumpPress = this.clock;
    }
    if (this.coiling > 0) {
      this.coiling = grounded && !this.water ? this.coiling - dt : 0; // the ground gone from under them: no jump
      if (grounded && !this.water && this.coiling <= 0) this.jumpOff();
    }
    if (footing || this.flying) this.cord = this.noCord = false;
    else if (this.cord && this.vy < -CORD && !(input.jumpHeld && this.canFly) && !this.water && this.roomToOpen(dt + this.rest)) {
      this.cord = false;
      if (this.base()) {
        this.cordFrom = this.peak;
        this.startDrop({ vx: this.vx, vz: this.vz, vy: Math.max(-DROP.jumpSink, this.vy), openAfter: 0, openSoon: 0 });
        return this.descend(dt); // on down in this picture too: the server opens one for who falls, and would see them hang still
      }
    }
    if (grounded) this.thrown = false;
    this.holdTime = input.jumpHeld && !this.thrown ? this.holdTime + dt : 0;
    if (!this.flying && this.canFly && this.holdTime > FLY_HOLD) this.flying = true;

    if (this.flying) {
      this.peak = NaN;
      this.vy = ((input.jumpHeld ? FLY_SPEED : 0) - (input.downHeld ? FLY_SPEED : 0)) * Math.min(this.turbo, 8);
    } else {
      // Walking down stairs: stay on the steps. Only a real drop makes you fall.
      if (this.vy === 0 && this.feet - this.ground.y <= STEP_UP) {
        this.feet = this.peak = this.lifted(this.ground.y);
        this.jumpFrom = null;
        return;
      }
      this.vy = Math.max(-FASTEST, this.vy - GRAVITY * dt);
    }

    let next = this.feet + this.vy * dt;
    if (this.vy > 0) {
      // Head against a ceiling: stop rising.
      const ceiling = this.world.ceilingAbove(this.x, this.z, RADIUS, this.feet + HEIGHT, next + HEIGHT);
      if (ceiling !== null) {
        next = Math.max(this.feet, ceiling - HEIGHT - 0.01);
        this.vy = 0;
      }
    }
    // The ceiling over the game (shared/bounds.json): high enough to see the village from above.
    const sky = this.world.skyAt(this.x, this.z);
    if (next > sky) {
      if (this.vy > 0) this.atEdge = true;
      next = Math.max(this.ground.y, sky);
      this.vy = Math.min(this.vy, 0);
    }
    this.peak = Math.max(this.peak, next);
    if (next <= this.ground.y && this.bounces()) {
      next = this.ground.y; // a trampoline takes the speed from here (played)
      this.jumpFrom = null;
    } else if (next <= this.ground.y) {
      next = this.lifted(this.ground.y);
      this.jumpFrom = null;
      this.comeDown(next);
      if (this.flying && input.downHeld) this.flying = false; // landed
    }
    this.feet = next;
  }

  /** Up they go. */
  private jumpOff(): void {
    this.coiling = 0;
    this.groundAt = -Infinity;
    // Wading: the water holds you back, lower the deeper it is. Afloat there is nothing to jump off.
    this.vy = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT * (this.water ? Math.max(0.3, 1 - this.water.depth / FLOAT) : 1));
    this.jumpFrom = this.ground.drawn ? { x: this.x, z: this.z } : null;
    if (this.filmed && this.ownWay && !this.water && !this.ground.drawn) this.leap();
    this.motion.jumped(); // the knees give a little as you go (only the drawing)
    this.onJump();
  }

  /** LEAP: on the way asked for, no faster than they went or than the pace asked for. */
  private leap(): void {
    const want = Math.hypot(this.wantX, this.wantZ), had = Math.hypot(this.vx, this.vz);
    if (want < 0.1) return;
    const more = Math.min(LEAP, want - (this.vx * this.wantX + this.vz * this.wantZ) / want);
    if (more <= 0) return;
    this.vx += (this.wantX / want) * more;
    this.vz += (this.wantZ / want) * more;
    const over = Math.hypot(this.vx, this.vz) / Math.max(want, had);
    if (over > 1) [this.vx, this.vz] = [this.vx / over, this.vz / over];
  }

  /** Going down for a jump: on the way into the knees (COIL). */
  get coils(): boolean {
    return this.coiling > 0;
  }

  /** Over a trampoline that takes them. */
  private bounces(): boolean {
    return !this.flying && this.ground.mat === 'trampoline' && !!this.toy?.takes(this.x, this.z);
  }

  /** A parachute that opens now brakes before you are down, from where this picture (`dt` s more) leaves you: in the open, and off the church's roof walk over the slope under it. */
  private roomToOpen(dt: number): boolean {
    const { x, z, feet, vx, vy, vz } = this;
    return roomToOpen({ x, z, feet, vx, vy, vz }, (ax, az) => this.world.groundAt(ax, az, feet, 0).y, CORD_ROOM - vy * dt);
  }

  /** On something at `floor`, whatever speed they had down: over, felt and heard from a step's height up, with the metres since the highest point. */
  private comeDown(floor: number): void {
    const speed = -this.vy, fallen = this.peak - floor;
    this.vy = 0;
    if (speed <= 2.5) return;
    const rolled = fallen > ROLL.from && performance.now() - this.ducked <= ROLL.late && !this.flying && !this.wetHere?.swimming;
    this.onLand(speed, fallen > 0 ? fallen : 0, rolled);
    if (rolled) this.goOver();
    else this.landed(speed);
  }
}
