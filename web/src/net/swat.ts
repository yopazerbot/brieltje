import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { gunModel, WEAPON_IDS, type WeaponId } from '../weapon';
import { muzzleFlash } from '../world/effects';
import { paintMaterial, wearPaint } from '../world/paintOn';
import { seeThrough } from './seeThrough';
import { halfSize, loadFile } from '../world/textureFiles';
import { asFloats } from '../world/drawAhead';
import type { Everyday } from './everyday';
import { gripPose, fitGrip, newBar, slideBack, alignHand, type Bar } from './grip';
import { ARM_MOST, giveWay } from './barReach';
import { CLEAR, clears } from './clear';
import { BOB, bobOf, FACE, Facing, Gait, phaseFor, strideAt, WARP_BY, type Way } from './gait';
import { brought, Level, foothold, footOver, onGround, STAIR, Stairs, swungOn, swungUp } from './stairs';
import { Jolt, limping, type Blow } from './limp';
import { FAR, PoseTurns } from './poseTurns';
import { posing, quick, type Quick } from './quickBones';
import { Pivot, PIVOT } from './pivot';
import { Recoil } from './recoil';
import { Hang, Heft, KILOS, Pulls } from './armWeight';
import { Fidget, FIDGETS } from './fidget';
import { CarryOver, comeRound } from './carryOver';
import { Onward } from './onward';
import { asTurn, fromTurn, Inertia } from './inertia';
import { bendOf, bent, HANDS, offThigh, THIGH, thumbAt, wrapped, type Finger } from './runPose';
import { kickAt, type Kick } from './kickPose';
import type { AtPlay, Holding, OnBench, OnSwing } from '../toys/held';
import { SITS } from '../toys/swingArc';
import type { RiderFeel } from '../world/horses';

/**
 * The players' figures: a rigged, animated person in combat clothes and gear (public/models/player.glb and, the woman,
 * player_woman.glb, fetched when someone is one; our own:
 * tools/player.py sculpts, dresses and bakes it, tools/player_rig.py gives it its skeleton and its movements), with a
 * helmet in the player's colour and the gun they hold.
 *
 * One mesh, one draw. The relief of the cloth and the gear, the shade the figure casts on itself, how rough each thing
 * is and the wear of the cloth are baked pictures all figures share (FigureMaps); the colours come from a small picture
 * per player (the palette: suit, gear, skin, visor, helmet, and a team game's marks) through a second set of texture
 * coordinates. So a figure costs one draw and one shadow draw, and every figure shares one shader. Two meshes share the
 * skeleton: the full one near by, a lighter one further off (setFigureDetail: from nearer on Low and phones). Its bounds
 * are set by hand (an animated body isn't where its rest pose is), so figures out of view and out of the sun's shadow
 * area cost nothing.
 *
 * Moving: the walk, run, strafe and run-back clips are blended by speed and
 * direction and all played at one shared phase of the stride, which advances
 * with the distance covered: the feet stay planted at any speed. Standing, the
 * upper body turns to where they look and the legs follow with a step when the
 * twist gets large. Crouching bends the knees (the hips go down, the legs reach
 * the feet where the clip put them). In the air the legs tuck up, and a hard
 * landing dips the knees. Flying, the legs hang and the body leans into the
 * flight. On a horse they sit in the saddle, the balls of their feet on the stirrups' treads and their hands on
 * the reins (the left alone with the pistol): the seat goes with the horse's back, rises at the trot, goes forward
 * into a half seat at the gallop and folds over a jump.
 * The head looks up and down with them, and a shot hit plays a flinch on top.
 *
 * Both hands hold the gun: after the animation has posed the body, each arm
 * is bent (two-bone IK) so the hands land on the gun's grip and fore-end.
 * Long guns sit in the right shoulder, with the chest turned a little so the
 * left hand reaches; the pistol is held out in front with both hands. A shot pushes the gun back and up, and the hands
 * go with it.
 */

export interface Pose {
  /** m/s, and its parts along and across where they face */
  speed: number;
  forward: number;
  side: number;
  armed: boolean;
  /** The gun at their eye: the head goes down to the sights, the shoulders in */
  aim?: boolean;
  alive: boolean;
  crouch: boolean;
  flying: boolean;
  pitch: number;
  weapon: WeaponId;
  /** Where they look (rad, world, as a camera's yaw): the root faces this way */
  yaw: number;
  /** How high their feet are over the ground under them (m), and how fast they rise (m/s) */
  air: number;
  vy: number;
  /** On a horse: the way it faces (as a camera's yaw); null on foot */
  seat: number | null;
  /** Metres from the camera: far figures are updated less often and hold no gun in view */
  far: number;
  /** Another player's: posed less often while nobody sees them (net/poseTurns.ts) */
  waits?: boolean;
  /** On a bike (world/bike.ts, with `seat`): where the feet go (the pedals) and the hands (the grips), left then right, in the world */
  bike?: {
    pedals: [THREE.Vector3, THREE.Vector3];
    /** How far each heel is up (rad): then the balls of the feet go on the pedals, not the ankles */
    tilt?: [number, number];
    /** 0..1: it stands, its left "pedal" a place on the ground (world/bikeStand.ts) */
    stands?: number;
    grips: [THREE.Vector3, THREE.Vector3];
    bars?: [Bar, Bar];
    /** Where the bike itself is, and how fast it goes (m/s) */
    at?: { x: number; y: number; z: number; yaw: number; v: number };
    /** On the way on or off (world/bikeBoard.ts): how far over the bars (rad), and how far each knee goes out to its side (0..1), the leg over the bike */
    lean?: number;
    out?: [number, number];
    /** The head: how far it turns into a bend (rad, to the left), and comes upright from the body's own lean (rad, to the right) */
    head?: readonly [number, number];
    /** Worn on it (world/helmet.ts): the quads' and mountain bikes' riders (a horse's has it from the horse) */
    helmet?: { geometry: THREE.BufferGeometry; material: THREE.Material };
  } | null;
  /**
   * In a car's seat (world/carPeople.ts, with `seat`): where the ankles and the wrists go, left then right, in the world;
   * how far the head turns (rad, to the left); how far apart the knees go (m); `frame`: the turn of a seat that leans with
   * what it is in (a helicopter), its nose to -z: the knees and the lean over the sticks go by it instead of the world's up;
   * `bars` (a bike's too): the rim or the grips themselves, the hands then turned to them and closed round them; `lap`: a
   * passenger, whose hands lie flat on their thighs (LAP) instead of where `hands` says
   */
  car?: { feet: [THREE.Vector3, THREE.Vector3]; hands: [THREE.Vector3, THREE.Vector3]; head: number; knees: number; frame?: THREE.Quaternion; bars?: [Bar, Bar]; lap?: boolean } | null;
  /** In a drop: a parachute's pack is on the back instead of their own (world/harness.ts). */
  chute?: boolean;
  /** On a horse (world/horses.ts, with `seat`): its stirrups and how its saddle moves */
  horse?: RiderFeel | null;
  /** Getting on or off a horse (net/avatars.ts): how far into the saddle, 0 standing beside it .. 1 seated */
  ride?: number;
  /** A village police officer's gesture (server/police.mjs, wire FLAG.gesture): seen you (a hand to the radio, pointing), or the arrest */
  gesture?: 'holster' | 'spot' | 'cuff' | null;
  /** Taken in by an officer (net/handsUp.ts): both hands up over the head, no gun */
  handsUp?: boolean;
  /**
   * Where they look from the way the figure faces (rad: `yaw` to the left, `pitch` up), when the figure walks its own way
   * (filmed from behind, world/footCam.ts): the head, the neck and a little of the chest turn to it (LOOK).
   */
  look?: { yaw: number; pitch: number } | null;
  /** The ground's height under a point (x, z) near the floor `y` the figure stands on: each foot on its own step or slope (FOOTING). Null: the floor under both. */
  ground?: ((x: number, z: number, y: number) => number) | null;
  /** The speed they are going for (m/s, the world), where that is known (yours: from the keys): they run from the first step and lean before the feet follow. Not known: both from how they gain speed */
  wish?: { x: number; z: number };
  /** Another player's, walking their own way: how fast they go (m/s, the world) and which way they face a moment from now, as their states have it already, and how far from here that is (m) (MOVE) */
  next?: { x: number; z: number; yaw: number; far: number } | null;
  /** Going down in the knees for a jump (player.ts COIL) */
  coil?: boolean;
  /** Coming to a stand, or standing: where (world). Yours: no key is held (world/footCam.ts); another's: their newest state doesn't move on. Null: they go on. Not known: standing once they hardly move (HALT) */
  rest?: { x: number; z: number } | null;
  /** Out of their depth in a pond or ditch (world/water.ts FLOAT): swimming (SWIM), not walking on the bottom */
  swim?: boolean;
  /** Wading: how deep the water they stand in is (m; 0 on dry land). Deep, the hands and the gun come up out of it (WADE) */
  wade?: number;
  /** A reload under way: how far it has got (0 to 1; RELOAD). Null: none */
  reload?: number | null;
  /** Someone close by (their eyes, world): the head turns to them now and then (NOTICE) */
  notice?: { x: number; y: number; z: number } | null;
  /** On the play tower's ladder (world/playground.ts onLadder), facing it: climbing (LADDER) */
  ladder?: { up: number; hold: number; rung: number; slant: number; off: number; rail: number; grab: number; top: number; rails?: boolean } | null;
  /**
   * Going down the play tower's slide (world/playground.ts onSlide), facing down it: sitting (SIT), its slope (rad). Or on
   * a swing (toys/toys.ts): sitting on its seat, the hands on its ropes (SWING); the caller turns the figure with them.
   * Or on a bench or a chair (toys/rest.ts), going down onto it and up from it (BENCH).
   */
  slide?: { slope: number; swing?: OnSwing; bench?: OnBench } | null;
  /** Turning over in the air above a trampoline (toys/toys.ts): how far (rad); tucked in on the way round (ROLL) */
  flip?: number;
  /** At a game with a place of its own (toys/play.ts): what the hands hold, the lean and where the feet stand (PLAY) */
  play?: AtPlay | null;
  /** Something in the right hand while they go about (toys/treats.ts): a mug, a waffle (HOLD). No gun meanwhile */
  hold?: Holding | null;
  /** Your own, seen from its own eyes: drawn without its head */
  headless?: boolean;
  /**
   * And riding (world/riderEyes.ts): it sits back out of the picture, so its arms are `long` times as long and come from
   * lower down where they are still too short, their shoulders up to `low` m under the body's; `free`: how much so (0: as anyone's)
   */
  arms?: { long: number; low: number; free: number } | null;
  /** On foot, taking hold of something (world/carJack.ts): where the wrists go, left then right, in the world, and how much (0 to 1) */
  grab?: { hands: [THREE.Vector3, THREE.Vector3]; w: number } | null;
}

export interface Body {
  /** Feet at y = 0, facing -z */
  root: THREE.Object3D;
  /** Invisible hit boxes, userData { player, part } */
  hits: THREE.Mesh[];
  animate(dt: number, pose: Pose): void;
  /** Muzzle flash; returns where the muzzle is */
  flash(): THREE.Vector3 | null;
  /** Where the muzzle of the gun they hold is now; null without one in view */
  muzzle?(): THREE.Vector3 | null;
  /** The gun they hold, as drawn last: its barrel along its own -z, its right side +x (where a spent casing leaves it); null without one in view */
  gun?(): THREE.Object3D | null;
  /** A short flinch when hit; `by`: where the hit came from (they rock away from it) */
  flinch?(by?: Blow): void;
  /** What puts them down now, or just did: which way they fall (net/limp.ts) */
  fell?(by: Blow): void;
  /** How much of the figure is drawn (1 whole): a thin screen when it hides you (net/seeThrough.ts) */
  see?(share: number): void;
  /** Drawn again after a while out of the picture (a ride, looking out of its own eyes): its feet start where it stands now */
  afresh?(): void;
  /**
   * Its stride as posed last: where in it (0..1), how much of it (and the frame before), a run or a walk, its feet held on the ground; the
   * way its legs face, the way they go from there, and how much of it goes backwards; crouched; the gun carried low, and across the chest
   */
  readonly stride?: {
    phase: number; go: number; last: number; run: boolean; held: number; yaw: number; way: Facing; back: number; duck: number; low: number; one: number; port: number;
    /** On whose bones (a man's or a woman's), and SETTLE: the stop of a person it is in */
    made: number; settle: import('./moves').Settle | null;
    /** MOVE: what it plays of a person's turn or start just now, where it was a picture ago and how its feet were drawn */
    move: { mover: import('./moves').Mover; plays: boolean; at: THREE.Vector3; own: number; off: number; drew: THREE.Matrix4[][]; drewIn: number } | null;
  };
  /** Made instead of `was` (another look, another team, a model that came in): it goes on with that one's stride, instead of from a stand */
  goesOn?(was: Body): void;
  /** Where the balls of its feet and its wrists are, left then right, as drawn last: getting on a bike starts from there (world/bikeBoard.ts) */
  limbs?(): { feet: [THREE.Vector3, THREE.Vector3]; hands: [THREE.Vector3, THREE.Vector3] };
  /** Down: where the body has come to lie, away from its root (net/limp.ts); null: at the root */
  lies?: { x: number; y: number; z: number } | null;
  /** Throwing a grenade (THROW) */
  throwNade?(): void;
  /** Kicking a football (KICK: net/kickPose.ts), `hard` 0 standing to 1 at a run */
  kickBall?(hard: number): void;
  /** Down from a glide (a parachute): the knees give `depth` m and are straight again `time` s later */
  land?(depth: number, time: number): void;
  /** How hard the wind tears at the suit (0 none, 1 a free fall): it flaps, on Medium and up (net/figureLook.ts) */
  wind?(strength: number): void;
  /** Geometry shared with other figures (not to be disposed) */
  shared?: boolean;
  /** A foot came down in the last animate (the footsteps follow the legs) */
  footfall?: boolean;
  /** Turning round as a person did it (net/moves.ts): the way the whole of it faces (a camera's yaw), which it goes by then; null when not */
  turns?: number | null;
  /** How far the hips are lowered (crouching), 0..1, for the name over them */
  crouched?: number;
  /** Let go of what this figure alone uses on the graphics card */
  dispose?(): void;
}

export interface Outfit {
  main: string;
  dark: string;
}

/** How far the hips sit under the saddle's point when riding (m, from where the feet would be standing). */
export const SEAT_HIP = 0.8;
/**
 * The seat on a horse (m, rad): the hip joints over the saddle's deepest point and a little behind it, the ankles over
 * and behind the stirrup's tread (the ball of the foot on it), the heels down, the toes a little out; the back upright
 * at a halt and a walk, a little forward at the trot, a half seat at the gallop and the fold over a jump.
 */
const RIDE = {
  hipUp: 0.085, hipBack: 0.03, ankleUp: 0.03, ankleBack: 0.07, ankleIn: 0.03, heel: 0.3, toeOut: 0.12,
  lean: { halt: 0.05, trot: 0.12, post: 0.08, gallop: 0.42, jump: 0.38 },
  post: 0.07, // m the hips rise out of the saddle at a rising trot
};
/**
 * Which of the model's animations to use when holding a gun. The arms are posed by IK
 * either way; these give the legs and a square, upright stance (the 'Gun_Shoot' clip
 * turns the body side-on and bows the head).
 */
export const CLIPS = { armedIdle: 'Idle_Gun_Pointing', armedRun: 'Run_Shoot' };
/**
 * The locomotion clips: how fast each carries the body when played at its own pace (m/s: tools/player_rig.py GAITS,
 * which makes them, has the same numbers). In all of them the left foot comes down at 0, and they are all played at one
 * phase of the stride, so the feet stay planted in any blend.
 */
const GAIT = {
  Walk: 1.4, Walk_Slow: 0.7, Walk_Back: 1.2, Jog: 2.45, Run: 3.5, Run_Shoot: 3.5, Run_Back: 2.6,
  Crouch_Walk: 0.63, Crouch_Back: 0.63, // crouching: a recorded low walk (0.45 of the walk's speed)
} as const;
/** What each of them is, for how long a stride is at a pace (net/gait.ts). */
const WAYS: Record<keyof typeof GAIT, Way> = {
  Walk: 'walk', Walk_Slow: 'walk', Walk_Back: 'back', Jog: 'run', Run: 'run', Run_Shoot: 'run', Run_Back: 'back',
  Crouch_Walk: 'crouch', Crouch_Back: 'crouchBack',
};
/** A long gun's butt ahead of the shoulder's joint (m: on the vest, not in it), and how far the left hand may slide back along the gun. */
const BUTT = 0.085;
const SLIDE = 0.2;
const CROUCH_DROP = 0.3; // m the hips go down crouching (the head ends near a crouching player's eye)
const CROUCH_LEAN = 0.45; // rad the upper body leans forward crouching
/**
 * The gun carried low (as in the open-world games): not aiming and not having fired for `quiet` s, standing, walking or
 * running, the barrel tips down `pistol` / `long` rad in front of the body (a long gun's butt stays in the shoulder) and
 * the pistol comes `in` m closer; it goes down at `down` 1/s and comes up quickly to aim (`up` 1/s, both critically
 * damped: eased straight up, the arms moved a third of the way in the first frame, 12 to 14 rad/s; at 36 1/s the pistol still
 * leapt up, 7 m/s in one frame: 25 Dec 2026), at once to fire. It was low
 * only from a jog on: walking and standing the pistol was held out at arm's length, and stopping raised it (Yoshi,
 * 18 Dec 2026, "another check of the character"). It bobs with each step, no faster than `bobs` m/s.
 */
const CARRY = { quiet: 1.2, pistol: 0.7, long: 0.5, in: 0.12, down: 9, up: 20, bobs: 0.3 };
/**
 * The pistol carried low in the right hand alone, as GTA has it: the hand where the walk, run or idle clip swings it, the
 * barrel `down` rad below level, and the left arm free to swing with the stride (both hands held it in front of the
 * belly, the arms still while the legs ran: Yoshi, 18 Dec 2026, "I really need this to be high end"). Standing, the
 * relaxed idle instead of the pointing one, so the free arm hangs. Long guns stay in both hands.
 */
const ONE_HAND = { down: 1.2 };
/**
 * A long gun in both hands: the shoulders go with the gun. The strides turn them up to 39 degrees each step while the gun
 * stays on its way, and the left hand, at the end of its reach, slid up to 15 cm along the barrel and back in every stride
 * (measured at a jog with the rifle, 25 Dec 2026; it stayed on the gun).
 * `share` of that turning about its own middle is taken back (`mid` 1/s: how fast the middle follows); carried low, `low` of it,
 * and the gun swings with what is left, from side to side with the strides.
 */
const SQUARE = { share: 0.75, low: 0.6, mid: 1.5 };
/**
 * A long gun on the run, not aiming and not firing: across the chest, as people run with one (Yoshi, 25 Dec 2026: "arm
 * movement ... also when they are holding things"; it stayed straight out in front with the left arm stretched, 31 degrees
 * from straight). The barrel `round` rad to the left and `up` rad over level, its grip `aside`, `down` and `ahead` m from the
 * right shoulder, the chest turned aside only `twist` of what it is behind a gun held to the shoulder; the right elbow out
 * (`elbow`: m to the side, up, ahead of the shoulder, where it points), so that the stock passes under the forearm. At a jog `jog` of the way.
 * Up at once to aim or fire, as from low (CARRY). The bazooka stays on its shoulder.
 */
const PORT = { round: 0.8, up: 0.55, aside: -0.08, down: 0.25, ahead: 0.25, twist: 0.35, elbow: [0.6, -0.1, -0.35], jog: 0.95, ease: 8 };
/**
 * On a horse, not aiming and not firing: the gun in the right hand alone, on the right thigh, and the left on the reins, or on
 * the saddle climbing on and off (both hands stayed on a rifle, and it was held up to aim all the way: 25 Dec 2026). It goes
 * with the hips and points where the horse goes, not where they look. `long`: where its butt stands (m from the hips' bone: to
 * the right, up, ahead), `up` rad over level and `out` rad to the side; `pistol`: its grip, pointing `low` rad down past the
 * horse's neck. `clear` m higher while the leg swings over the saddle.
 */
const MOUNT_GUN = { long: [0.19, -0.04, 0.13], up: 1.12, out: 0.6, pistol: [0.2, 0.05, 0.2], low: 0.3, clear: 0.12 };
/**
 * The reins in a rider's hands (world/reins.ts), as a rider is taught to hold them: two fists a hand's width apart low over
 * the withers, the thumbs up and their tops a little in, the knuckles ahead and a little down, in line with the forearm and
 * the horse's mouth. m from the saddle's deepest point: `ahead` and `up`, `apart` to each side (`one`: both reins in the
 * left hand); `along` the way the hand points (in, down, ahead), `tops` how far the tops lean in; `out`: the rein's middle out of
 * the palm. They give with the neck's nod, `give` m a radian, so the mouth isn't pulled. Someone behind the rider has the
 * hands at the rider's sides instead (`behind`: ahead, up, apart).
 */
const REINS = { ahead: 0.33, up: 0.15, apart: 0.055, one: 0.02, along: [0.2, -0.3, 0.93], tops: 0.3, out: 0.02, give: 0.35, behind: [0.32, 0.2, 0.19] };
/** The chest turned aside behind a long gun, so that the left arm reaches (rad; the shotgun's pump lies furthest out). The head turns back, `neck` of it in the neck: the eyes stay on the mark. */
const ASIDE = { gun: 0.55, shotgun: 0.85, neck: 0.5 };
/**
 * Leaning. Into a bend the whole body by `share` of what a runner's balance asks (atan(speed x turn / g)), up to `bend` rad,
 * turned about the ground between the feet as a runner leans, so a planted foot stays put (turned about the hips the feet
 * swung out up to 22 cm; Yoshi, 18 Dec 2026: "the tilt to the right is really weird"). It is slow and small (Yoshi, 23 Dec
 * 2026: "tilting sideways, feels a bit weird"): the bend counts as it goes on (`curve` 1/s: a change of direction is hardly a
 * lean, a long bend is), from a jog on (`pace` m/s: none to all of it), and the body goes over and comes up without swinging
 * (`roll` 1/s^2, critically damped). The neck takes `level` of it back: the eyes stay level, as people's do.
 *
 * Towards where their speed is gaining (28 Dec 2026; Yoshi: "character movement still needs a serious improvement"): a body
 * that sets off falls ahead of its feet and pushes itself on, one that stops sits back behind them, one that turns round is
 * over to the new way before it has turned. `start` rad per m/s^2 (balance asks 0.1), at most `ahead` and `back` rad, a third
 * of it sideways (`aside`), no more there with the bend's own lean than the larger of the two. Yours goes by the keys: what
 * is wanting to the speed they ask for, `push` 1/s of it, at most `most` 1/s of their pace (a walk leans 6 degrees, a jog
 * 10): the body goes first and is back over the feet as they come to a stand. Against a wall it gives up (`tries` s).
 * Others' goes by the gain itself, taken from their speed at `sees` 1/s, and no further: who plays from their own eyes is
 * at a walk in 0.14 s, and nodded over by 16 degrees. From your own eyes `eyes` of it, in the spine. `whole` of it is the whole body about the
 * ground, its feet left where the clips have them (they came along, the front one into the ground, so until then it was the
 * spine alone, 7 degrees, that bent); the rest in the spine (`spread`: the hips, the belly, the chest). Stopping, all of it is
 * the whole body, and the spine comes `sits` of it back up over the hips: people sit into it, they don't fall over backwards. `low`: m the hips go
 * down over the knees, all of it ahead and all of it back. A spring (`spring` 1/s^2, `damping` of the critical): a little past
 * and settling, as a body does after a stop. The neck takes `head` of it back, so the eyes stay on the way.
 *
 * In a running jump the chest comes up as they rise and goes over the landing as they come down: `air` rad per m/s, at most `chest`.
 */
const LEAN = {
  share: 0.4, bend: 0.13, curve: 5, pace: [1.2, 4.5], roll: 60, level: 0.75, path: 0.6,
  start: 0.036, ahead: 0.23, back: 0.17, aside: 0.35, push: 3.2, most: 2, tries: [0.12, 0.35], sees: 22, eyes: 0.3, whole: 0.65, sits: 0.75, spread: [0.4, 0.35, 0.25], low: [0.02, 0.05], spring: 170, damping: 0.7, head: 0.7,
  air: 0.03, chest: 0.13,
};
/**
 * PUSH: pushing off, the leg at its full length behind the body: the heel comes up over the ball of the foot, which stays on
 * the ground, up to `most` rad more than the clip has it. Until 28 Dec 2026 the leg ended there and the whole foot was pulled
 * off the ground after it, flat. It begins `soft` m before the leg's end, for a foot `behind` m behind the hip (none of it to
 * all of it): a leg that stands straight under the body keeps its heel down. Toes `on` m off the ground push nothing (all of
 * it to none), and the heel comes up and goes down again no faster than `turns` rad/s: a foot let go of in the air had it up
 * at once, and one that began its last step to a stand had it down at once, 55 degrees in one picture (measured 29 Dec 2026).
 */
const PUSH = { most: 1, soft: 0.006, behind: [0.04, 0.16], on: [0.03, 0.09], turns: 14 };
const FAR_ARMS = 60; // m: past this the hands, the arms' own weight and the thighs' room for them are left as the clips have them
const TWIST = 1.05; // rad the upper body turns before the legs step round (standing)
/** Looking round (Pose.look): the most the head, neck and chest turn together (rad), past where the head comes back to the front, and how fast (1/s). */
const LOOK = { max: 1.3, behind: 2.1, ease: 6 };
/**
 * Noticing people (Yoshi, 18 Dec 2026: high end; in GTA and Red Dead people look at those they pass): someone within
 * `far` m and in front (within `front` rad of the way the figure faces; Pose.notice, the nearest), the head and neck
 * turn to them, `look` s at a time (from .. to) with `away` s between. Turning the camera away (Pose.look past `cam`
 * rad) wins; never aiming, riding, swimming or on a ladder. The villagers already look at you (world/villagers.ts).
 */
export const NOTICE = { far: 7, front: 1.2, look: [2.5, 4], away: [2, 5], ease: 4, cam: [0.2, 0.45], most: 1.0 } as const;
/**
 * A hard landing (Yoshi: "polished AAA game"): from faster than `from` m/s down (about 2 m; the fall speed is eased), the hips go on down at that
 * speed and stop up to `most` m lower, the body over the knees and a hand to the ground a little after it (`hand` 1/s), and up
 * again over the rest of `time` s. (Both stopped dead first: the hand then went down at 19 m/s, its elbow flipped over.)
 */
const HARD_LAND = { from: 6, most: 0.45, time: 0.8, bend: 0.75, hand: 16 };
/**
 * A lighter one, from faster than `from` m/s down: the hips go on down at `share` of the speed they came with (aiming
 * `aim` less) and come up again, critically damped (`ease` 1/s), so the body never stops dead: 9 cm from a jump, up again
 * in 0,4 s. (It dipped only from 2,5 m/s on, and a jump comes down at 2,47 as the fall speed is eased: never. Yoshi,
 * 25 Dec 2026: "proper leg movement at all speeds and all movements".)
 */
const LAND = { from: 1.2, ease: 8.5, share: 1, aim: 0.4, bend: 1.6 };
/** COIL (player.ts): down for a jump by `drop` m in the knees, at `ease` 1/s, the trunk `bend` rad over them, the arms `arms` rad back. */
const COIL = { drop: 0.16, ease: 34, up: 16, bend: 0.32, arms: 0.7 };
/**
 * Out of their depth (world/water.ts FLOAT) a swimmer, as in GTA, instead of the walk (Yoshi, 18 Dec 2026: "I really
 * need this to be high end"; filmed, the figure stood upright in the pond and crept along its bottom). Swimming along,
 * the body lies forward up to `lie` rad about the water line (`pivot` m over the feet: the shoulders, the head out) and
 * swims breaststroke, `rate[0]` strokes a second plus `rate[1]` per m/s, the chest up `breathe` rad as the hands sweep
 * in; treading water it stands nearly upright (`tread`), the hands sculling and the legs scissoring `scull` times a second.
 * The neck and head tilt back by `head` of the lie to look ahead. The gun is put away meanwhile.
 * Up out of it onto their feet again it goes as quickly as `stands` (per s): about half a second.
 */
const SWIM = { stands: 7, lie: 1.15, tread: 0.12, pivot: 1.38, rate: [0.45, 0.45], scull: 0.8, breathe: 0.16, head: [0.35, 0.4] };
/** On a bike (world/bikeStand.ts): each foot's toes out (rad), and the back's three joints against its lean, standing on one foot */
const BIKE = { out: 0.08, back: 0.045 };

/**
 * On the play tower's ladder (world/playground.ts onLadder), as GTA's figure climbs one (Yoshi, 18 Dec 2026; filmed, it
 * stood upright and rose with the gun in its hand): facing it, leaning `lean` rad with it about the feet (at its foot, and
 * from `upright` m up, between the handles), each foot up two rungs at a time one after the other (lifted `lift` m and
 * drawn back off the rung on the way, the ankle `ankle` m behind the rung), each hand up its handle with the other foot,
 * `hands` m over the feet, closed round it, and off it on the way (`slack` m). The head tilts back `head` of the lean to
 * look up the ladder. The gun put away.
 */
const LADDER = { lean: [0.28, 0.1], upright: 0.6, hands: 1.05, slack: 0.03, lift: 0.08, ankle: 0.1, head: 0.6, takes: 14 }; // `takes`: how quickly they take hold and let go (1/s)
/**
 * Going down the play tower's slide (world/playground.ts onSlide): sitting, as a body goes down one (Yoshi, 18 Dec 2026;
 * filmed, the figure went down it in the crouch): the hips `hips` m over the slide, the legs out ahead down its slope
 * (the ankles `legs` m from the hips), the knees a little up, the back `back` rad back, the hands on its sides `hands`
 * m over it. Facing down it; the gun put away.
 */
const SIT = { hips: 0.14, legs: 0.84, back: 0.15, hands: 0.2, up: 12 }; // `up`: how quickly they get up (1/s); down: toys/swingArc.ts SITS
/**
 * On a swing (toys/toys.ts), in its seat's own frame: the hips `hips` m over the seat and `behind` m behind its ropes, the
 * thighs along it, the shins (m: `thigh`, `shin`) from tucked under going back, over hanging, to nearly straight out going
 * ahead (rad down from the seat's way: `tuck`, `hang`, `out`); the back `back` rad back, `more` with the legs out and
 * `more` less with them tucked; the hands `up` m up the ropes, `wide` m either side, round them with the thumbs up; the
 * head keeps `level` of the way back to upright.
 */
const SWING = { lets: 14, hips: 0.115, behind: 0.06, thigh: 0.42, shin: 0.41, tuck: 2.15, hang: 1.35, out: 0.3, back: 0.2, more: 0.14, up: 0.6, wide: 0.225, level: 0.5 };
/**
 * On a bench or a chair (toys/rest.ts), and on the way down onto it and up from it: the feet stay where they stand, the
 * hips go back and down to `hips` m over the seat while the body bends `bend` rad over the feet, most of it half way, as
 * people sit down; then the back `back` rad back, the hands flat on the thighs (`thigh` of the way to the knee, `over` m
 * above the bone, turned out by `roll`, the fingers `lie` towards the fist: straighter than they hang, net/runPose.ts).
 * Sitting on, now and then another way of it for a while (s, from .. to): bent forward, the forearms on the thighs and the
 * hands together before the knees (`fore`), or back with the legs stretched and the ankles crossed (`out`); each as a turn
 * of the back (rad), which the head takes back by `level`.
 */
const BENCH = {
  hips: 0.1, bend: 0.62, back: 0.09, thigh: 0.6, over: 0.1, roll: 0.1, lie: -0.65, level: 0.7, keep: [9, 20], ease: 1.6,
  fore: { lean: 0.5, hands: 0.09 }, out: { lean: -0.13, ahead: 0.17, cross: 0.1, lift: 0.045 },
};
/** A passenger's hands in a car or the helicopter: flat on the thighs as on a bench, nearer the hips (how far along them), for they lean back. */
const LAP = 0.42;
/** How far (m) a figure's hand is from lying on its thigh, for the checks: `bone` gives a bone's place in the world, `s` its side. */
export function offLap(bone: (name: string) => THREE.Vector3, s: 'L' | 'R'): number {
  const palm = bone(`Middle1${s}`);
  return Math.abs(new THREE.Line3(bone(`UpperLeg${s}`), bone(`LowerLeg${s}`)).closestPointToPoint(palm, true, new THREE.Vector3()).distanceTo(palm) - BENCH.over - 0.036); // the knuckles over the middle of what the hand lies on
}
/**
 * At a table (BENCH with a `desk`): the forearms on it, one hand over the other `on` m past its edge, `over` m above it;
 * as far as the arms are too short for that (`arm` m from the hips) the body leans to it, at most `lean` rad. With a computer
 * before them (the desk's third number) the left hand lies on its keys, `key` m to the left, the right one on its mouse.
 */
const DESK = { on: 0.13, over: -0.012, stack: 0.026, arm: 0.36, lean: 0.34, ease: 5, key: 0.07, mouse: 0.285, high: 0.022 };
/**
 * At a game (toys/play.ts): each hand to what it holds, the body leaning and turned at the waist as it says; the feet go
 * to their places one after the other, `lift` m off the floor, in `step` s.
 */
const PLAY = { ease: 9, lift: 0.045, step: 0.5, tip: 0.021, back: [0.62, 0.23, 0.15] };
/**
 * Turning over in the air above a trampoline (toys/toys.ts): tucked in from `in` of the way round to `out`, as a gymnast
 * turns: the knees up to the chest, the ankles `ahead` m before the hips and `below` m under them, the back `bend` rad over,
 * the chin down, the hands round the shins. Opened out again to land. (The caller turns the figure.) As it opens the hands
 * let go of the shins where they are before the chest: held on to them, they came past the shoulders, the arms folded shut
 * and an elbow went across at 10 m/s in one frame (28 Dec 2026).
 */
const ROLL = { in: [0, 0.4], out: [0.72, 0.94], ahead: 0.2, below: 0.12, bend: 0.8, chin: 0.35 } as const;
/** The body's hit box: the middle of the trunk on its bone, `up` and `ahead` (m), and how far `over` that its top is (the trunk gets no shorter as they go down); it is `high` m whole, and gets no lower than `least` of that. */
const BOX = { up: 0.115, ahead: 0.05, over: 0.24, high: 1.455, least: 0.6 } as const;
/** And the legs, as they are drawn: how thick they are for a shot (m, from the bone out), and how far a shoe goes on `past` its ball. */
const LIMB = { thigh: 0.085, shin: 0.065, foot: 0.055, past: 0.06 } as const;
/**
 * Wading deep, as GTA's figure does (Yoshi, 18 Dec 2026; filmed, the arms and the gun carried low swung through the
 * water): from `from` m deep, fully at `full`, the free hands come up `over` m above the surface, a little ahead and
 * out, the elbows out; a gun comes up in both hands, over the water.
 */
const WADE = { from: 0.7, full: 1.05, over: 0.1 };
/**
 * Changing guns (Yoshi, 18 Dec 2026; filmed, one gun model swapped for the next from one frame to the other): the gun
 * in their hands goes down `drop` m and out `out` m to the right, the muzzle `tip` rad down, in `time` s it is the
 * other gun at the bottom and comes back up; the left hand lets go on the way down and takes the new one on the way up.
 * The new one starts where the hand and the old one were and goes over into its own place in the last `over` of the time, the
 * chest turns over between `turns` of it, and the hand stays within the arm's reach (25 Dec 2026; measured, both hands leapt
 * 9 to 15 m/s in the frame of the change, the right one up to 13 cm off its grip).
 */
const SWAP = { time: 0.45, drop: 0.28, out: 0.1, tip: 0.9, over: 0.45, turns: [0.15, 0.85] };
/**
 * Fired from low (CARRY) the gun is up in this time (s): in one frame both hands leapt at 44 m/s. Its flame waits until it
 * points where it shoots, the smoke comes where the muzzle is then, and the legs take LOW_LEGS s to stand to it.
 */
const SHOT_UP = 0.08;
const LOW_LEGS = 0.22;
/** The chest's turn behind each gun (ASIDE), and whether it is a long one. */
const asideOf = (w: WeaponId): number => (w === 'pistol' ? 0 : w === 'shotgun' ? ASIDE.shotgun : ASIDE.gun);
const longOf = (w: WeaponId): number => (w === 'pistol' ? 0 : 1);
/**
 * Falling from a height (Yoshi, 18 Dec 2026; filmed, a 4,5 m drop held the jump's tuck all the way down, the arms at
 * the sides): dropping faster than `from` m/s, fully at `full`, the legs reach down for the ground a little apart, one
 * knee up, pedalling slowly; free arms go out and up for balance, waving `wave` m at `rate` rad/s; the body leans back
 *  `back` rad. A jump lands at 3,1 m/s (player.ts JUMP_HEIGHT), under `from`. `up`, `down`: how fast the arms go there and back (1/s).
 */
const FALL = { from: -4, full: -6.5, wave: 0.07, rate: 7, back: 0.14, up: 16, down: 14 };
/**
 * Out of breath (Yoshi, 18 Dec 2026: high end; as in Red Dead): sprinting (over `fast` m/s) for `build` s fills it, it
 * ebbs over `rest` s after. Slowed down to a walk or standing it shows: the chest heaves `chest` rad, from `rate[0]` up
 * to `rate[0] + rate[1]` breaths a second, the upper body a little over (`bend` rad), the head nodding with each breath.
 */
const PUFF = { fast: 3.0, build: 5, rest: 8, rate: [0.45, 0.6], chest: 0.05, bend: 0.1, head: 0.04 };
/** SWIM's breaststroke, each key: [where in the stroke, m ahead, down, out to the side]. The hands from the shoulders. */
const STROKE_ARM: readonly (readonly [number, number, number, number])[] = [
  [0, 0.56, 0.1, -0.1], // reaching ahead, the hands together
  [0.3, 0.4, 0.24, 0.3], // swept out
  [0.48, 0.08, 0.42, 0.12], // in under the chest
  [0.6, 0.14, 0.36, -0.12], // together under the chin
  [0.8, 0.52, 0.12, -0.08], // shot ahead
  [1, 0.56, 0.1, -0.1],
];
/** The frog kick in time with the arms, the ankles from the hips: straight through the pull, drawn up, kicked out wide, together. */
const STROKE_LEG: readonly (readonly [number, number, number, number])[] = [
  [0, -0.84, 0.02, 0.09],
  [0.45, -0.84, 0.02, 0.09],
  [0.62, -0.5, -0.16, 0.17],
  [0.76, -0.66, -0.06, 0.4],
  [0.9, -0.84, 0.02, 0.1],
  [1, -0.84, 0.02, 0.09],
];
/**
 * A foot on a step or a slope (Pose.ground): at most this far over or under the figure's floor (m; past it, a ledge: the
 * foot stays as it is), and how fast it follows (1/s). Its toes over a higher step than its heel (going up stairs:
 * measured, the toes cut up to 14 cm into the next riser), the foot goes up onto that step, the heel over the edge
 * (Yoshi, 19 Dec 2026). A foot in the air looks `ahead` m past its toes the way they move, and goes up `up` times
 * quicker than it comes down, so it is over the step before it gets there. `most` is the player's own step up
 * (player.ts STEP_UP): a stride reaches two risers up (35 cm) while the figure still stands lower than the feet. A foot
 * LOCK holds is on the ground where it is held, not where the clips have it (setting off down stairs it stood on the
 * tread above and was pushed 18 cm into it). So is one up on its held toes: walking down, the heel let go and the
 * foot went down to the tread the clips had moved on to, the toes still held on the one above and 16 cm into it.
 * Past `most` the toes still take the foot up one step (`rise` m over the step the foot is on): walking up, a foot
 * coming down on the second step had its toes over the third, 55 cm over the figure's floor, and they went up to 8 cm
 * into its riser. A wall rises more than a step over the foot, so it stays a ledge. The ground a foot is on already it
 * keeps `keep` m further up: running down a stair the body is three steps lower (51 cm and more) before the back foot
 * leaves its own, and counted a ledge the foot went 12 to 24 cm into the tread it stood on (another player's more than
 * your own: their figure goes down each stair in 50 ms, yours eases down it). When the figure itself goes down or up
 * (a stair, a kerb), each foot starts from where it was in the world: counted from the floor, a foot standing on its
 * tread went down with the figure and eased back up, 4 to 5 cm into the tread at each stair. A step takes an ankle no
 * higher than `fold` m under the hips: sprinting down a stair the back foot, kicked up behind in the clip and over a
 * tread up to 40 cm over the floor, went 20 cm higher than the hips (which are down for the front foot), and the knee
 * bent up over them for three frames each stride. The treads under the foot and under its toes still count: neither
 * is put into one. Crouched, the hips go down after the lower foot only as far as a knee's joint stays `knee` m over
 * the ground under it, and up by `rise` at the most where a knee is over a higher step: down on one knee on a stair
 * the back foot is a step lower, and the hips went 20 to 38 cm into the treads after it. A figure that has stayed
 * where it is (within `stay` m) for `settle` s keeps each knee over the highest ground it has been over since: a
 * knee at the edge of a step moves over the edge as the hips come up, and went from the one step to the other and
 * back with them (3,6 to 7 cm, without end). Not sooner: going down on the knee, the knees pass over other steps.
 * A foot in the air `behind` m or more behind the body, the way it goes, does not take the hips down (less than that
 * behind, in part). No foot goes up or down to its ground faster than `quick` m/s: turning back on a stair one was a whole
 * tread higher from one picture to the next (measured 29 Dec 2026).
 */
const FOOTING = { most: 0.5, ease: 18, quick: 6, ahead: 0.12, up: 2.5, rise: 0.25, keep: 0.3, fold: 0.22, knee: 0, stay: 0.03, settle: 0.6, behind: 0.15 };
const MAX_TWIST = 1.4;
/** How far short of straight a leg starts to stretch more slowly (m: `reach`'s `soft`; at 0.025 a walking foot stood up to 1.6 cm over the ground as the body passed over it, and at 0.012 the leg they stand on, 173 degrees in the recording, was 167) */
const LEG_SOFT = 0.005;
/** The same for the arms on the gun (changing guns it goes down and out: an arm met its full stretch in one frame, 12 to 14 rad/s). */
const ARM_SOFT = 0.03;
/** The knee bends to the front of the line from the hip to the ankle: the point it bends towards at least this far (m) over that line, where the foot is ahead of the hip. */
const KNEE_OVER = 0.35;
/**
 * WARP, going another way than they look: the legs turn towards it and walk ahead or backwards (net/gait.ts, Facing), the
 * spine turns the chest back to the aim, and the feet go the rest of the way (orientation warping, as Lyra does it).
 * Straight aside the recorded side steps crossed the legs, the shins 0 to 7 cm apart. While they turn faster than
 * `turning` rad/s (a runner swinging round to a new way) they keep the stride they have.
 */
const WARP = { turning: 3 };
/**
 * Setting off from standing (Yoshi, 19 Dec 2026: high end; games play a start or begin the cycle there): the stride
 * begins where one foot swings past the other (the phase, measured on the walk: the right foot at `right`, the left at
 * `left`), both feet under the body as they stand. The one not carrying the weight (IDLE's sway) goes first. It began
 * where the last stop left it: a foot could be planted far ahead, which LOCK held until it slid there.
 */
const START = { right: 0.3, left: 0.8 };
/**
 * The stride's weight against standing comes up at `rise` and goes at `fall` per second (Yoshi, 19 Dec 2026; measured:
 * turning round on the run, the speed went through nought in a few frames, the stride dropped to standing in two frames
 * and the hips turned 27°, then START began it again from standing and they turned back). A short dip in speed leaves
 * the stride going; it goes over to standing in a quarter of a second, stopping (HALT) in a third (`halts`). Others' figures go for the speed they
 * will have `ahead` s from now, as they gain it.
 */
const GO = { rise: 8, fall: 4, halts: 3, ahead: 0.2 };
/**
 * HALT: coming to a stand (25 Dec 2026). The foot in the air hung 4 cm over the ground for up to half a second while the
 * stride faded out under it, and two or three steps came after that, the last up to 0,9 s after the key. Now, as soon as
 * they no longer mean to go on (Pose.rest: where they will stand), the stride lets go of the feet. The one in the air
 * comes down where it will stand under the body once that is there (distance matching, as Paragon has it), further on the
 * faster they came (`ahead`: m from a walk, a jog, a sprint): it takes the body's way. (6 cm until 28 Dec 2026: the body
 * stopped upright over both feet, as if it had walked into a wall.) If both are in the air, only the first. That takes `time` s, and `by` s more for each metre it goes and is up.
 * The other steps beside it if it is LOCK.reach off, once the first is `next` of the way. Both in the air: the one behind
 * `after` s later. The hips come round to where they look with the steps, if they are over `turn` rad off. A step goes
 * `lift` m high, less under `far` m long, and the ball of the foot at least `toes` m: the toes hang as the stride had them,
 * pushing off (28 Dec 2026: they scraped along the ground for up to 47 cm). It is set down level, its toes out as it will
 * stand: the stride fading out turned it on the spot by 28 degrees. `ease` s after setting off again the feet are the stride's.
 * On a stair or a kerb each foot goes to where it lies on one tread (net/stairs.ts foothold; looked for again once that is
 * `again` m off), also one that stands more than `poor` m off such a place: in a riser, or half over an edge. It stands on the
 * ground `mid` m ahead of its ankle: its heel may stick out. A step that turns the foot lifts as one of `about` m a radian does.
 * Down a flight (29 Dec 2026) the foot left behind on a higher tread comes once the first is `soon` of the way, and where the
 * two stand on different treads the hips go at most `gives` m lower than those have them, for a leg that is short.
 */
const HALT = { time: 0.1, by: 0.27, ahead: [0.03, 0.16, 0.22], next: 0.8, after: 0.1, turn: 0.35, lift: 0.05, far: 0.2, about: 0.26, toes: 0.035, ease: 0.12, mid: 0.05, again: 0.05, poor: 0.04, gives: 0.12, soon: 0.25 } as const;
/**
 * ONWARD (net/onward.ts, 29 Dec 2026): a foot that goes another way from one picture to the next (its step to a stand begins,
 * or is cut short as they go on; a turn round, another moment of the stride) goes on from where and how it is drawn. What it
 * is off its new way goes at `back` 1/s. A new way that changes its pace by no more than `sudden` m/s, or how it is turned by
 * `nods` rad/s, is no other way. Drawn under the ground there it comes up at `rises` m/s at the most. The hips' own height,
 * as they go, the same: at `hips` 1/s after a leap of more than `drops` m/s (a foot let go of or set on another tread; on a
 * stair they went 18 cm down in one picture). Jumping, the hips go by the body, and down on a stair by its treads again: on
 * from where they were drawn both ways, as the foot whose tread is let go of. (30 to 106 cm in one picture until 29 Dec 2026,
 * and the hips 27.) Further off than `far` m neither goes on from there: it was left behind (on a floor above or below, or
 * where it was as they went out of sight). In the air it is `skims` m over the ground, coming up to that at `lifts` m/s; let
 * go of over `home` m from its way it goes back like that too, and not along the ground. A step to stand on, on a flight, is
 * up over a higher tread at `climbs` m/s, which it sees `early` s ahead (or as far as it still goes, `sheds` of what it is off
 * its way being gone by then).
 */
const ONWARD = { back: 20, sudden: 1.2, nods: 5, hips: 12, drops: 2.5, rises: 6, skims: 0.03, home: 0.1, lifts: 0.8, climbs: 3, early: 0.06, sheds: 0.4, far: 1 } as const;
/**
 * The strides' mix (walk, jog, run, and to the side and back) goes over to the one for the speed at `ease` per second,
 * all at the same rate, so the mix stays whole and the stride's length stays the one of the pose shown. Taken straight
 * from the speed, slowing hard (turning round on the run, 0,22 m/s a frame) went from the jog to the walk in two frames;
 * at the same point of the stride they put the foot 10 cm apart, and the thigh turned at 17 to 21 rad/s.
 */
const MIX = { ease: 10 };
/**
 * Turning round on the run (net/pivot.ts, 24 Dec 2026): the foot it turns on goes round with the legs up to `foot` rad and
 * then stays as it is while they turn on over it; the legs face the new way sooner than in a bend (`legs` 1/s). In any
 * turn the eyes go first and the chest after them: the head `head` s ahead of the body's turn (at most `most` rad), the
 * chest `chest` of that; people look where they are going to go.
 */
const ROUND = { foot: 1.3, legs: 16, head: 0.06, most: 0.55, chest: 0.35, ease: 14 };

/**
 * A running jump is one long stride (Yoshi, 19 Dec 2026; filmed, the stride stopped in the air wherever the jump caught
 * it, often with the feet passing each other, and both came up into a tuck: a hop, not a leap). Taking off (going up
 * faster than `vy` m/s), the stride goes on to `hold` before the next foot comes down: the legs apart, that foot ahead.
 * It holds there in the air and that foot leads, so it is the one that lands and the stride goes on from there. It goes
 * on at the rate it had and settles there critically damped (`ease` 1/s), never past it (eased straight at it, the legs
 * ran at two and a half times their sprint for the first frames: a thigh at 25 to 31 rad/s).
 *
 * Coming down, the leading leg reaches for the ground: over the last `reach` s before they land (from their height and
 * their fall, at `g` m/s2) the stride goes on from the hold to `land` past that footfall, and the leading foot's lift
 * goes. Held to the end, the pose stood still for 0,3 to 0,45 s of a 0,65 s jump, and the leading foot was still 21 cm
 * up as they touched down: it came down a tenth of a second after the body (measured at a jog, 19 Dec 2026).
 */
const LEAP = { hold: 0.06, ease: 8, vy: 1, reach: 0.3, land: 0.03, g: 9.81 };
/**
 * Into the air and out of it (the jump's tuck and reach), critically damped at `up` and `down` 1/s (Yoshi, 19 Dec 2026;
 * measured, eased straight at the target the pose moved most in the first frame: a fifth of the way at take-off, the
 * leading thigh turning 27 rad/s). It builds up over a few frames and is about as quick overall. `toes`: how far (rad) an
 * ankle goes as they push off, the heel coming up over the toes.
 */
const AIR = { up: 20, down: 26, toes: 0.87 };
/**
 * The legs in a jump (0,5 m high): the feet come up `up` m under the hips, in a running jump the leading one `lead` m
 * more and `ahead` m forward, the other `behind` m back (Yoshi, 19 Dec 2026: "look at these legs"; filmed from above as
 * the game films it, hopping about: the feet came up 0,30 m, a squat in the air on each hop, and a running jump spread
 * them 1,16 m). The feet come in under the hips: `under` of the way from standing, `leap` of it running. Over the top of a
 * running jump the leading knee drives `drive` m up and the other foot comes `through` m under the body, both back by
 * the landing (22 Dec 2026: the legs hung still for 0,3 s of it).
 */
/** ALOFT: the upper body in the air. `over`: its weight over the other clips' in a jump from standing; `leap`: in a running jump, where the run's own arms mostly stay (one ahead, one back); `turn`: the climb or fall (m/s) at which it is all the moment going up or the one coming down. */
const ALOFT = { over: 12, leap: 1.6, turn: 1.5 };
// (A weight of 12 is over half the pose at a tenth of the way: the arms went up 23 cm in the first frame of a jump. So it is
// worked out from how much of the pose it should be: as much as they are in the air.)
const TUCK = { up: 0.05, lead: 0.03, ahead: 0.06, behind: 0.03, under: 0.85, leap: 0.25, drive: 0.09, through: 0.14 };
/**
 * Over a fence or up onto a ledge (player.ts vault, ledge) you are higher than a jump takes you (0.5 m) and not falling:
 * the legs drawn up, the feet `up` m more under the hips and `ahead` m forward, between `from` and `to` m over the
 * ground, let down again as you come down (`fall`, m/s), eased in and out at `ease` 1/s (past this height on the way
 * up from a trampoline: a little of it). From what the others are sent as well: how high, how fast.
 */
const OVER_TUCK = { from: [0.5, 0.7], to: [1.35, 1.6], fall: [-2.5, -5], up: 0.3, ahead: 0.14, ease: 22 };
/**
 * Aiming, reloading and crouching come in and go the same way, critically damped at `ease` 1/s (eased straight at the
 * target, the arms or legs moved most in the first frame: measured 10 to 14 rad/s for one frame at the start of an aim,
 * a reload and a crouch, against 1 to 3 around it). About as quick overall as before.
 */
const POSE = { ease: 18 };
/** A weight `s` ({w, v}: its value and rate) on to `to` (0 or 1), critically damped at `K` 1/s, over `dt` s. */
function settle(s: { w: number; v: number }, to: number, K: number, dt: number): number {
  for (let left = dt; left > 1e-6; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    s.v += (K * K * (to - s.w) - 2 * K * s.v) * h;
    s.w = Math.min(1, Math.max(0, s.w + s.v * h));
  }
  return s.w;
}
/**
 * Reloading (Yoshi, 19 Dec 2026: high end; third-person shooters show it): the gun comes up in front of the chest
 * (`pitch` rad, the pistol `in` m nearer), canted `roll` rad (the magazine towards the left hand), the eyes on it. The
 * left hand goes from the fore-end to the magazine well (`well`: m ahead of the grip, m under it), down to a pouch on
 * the vest (`pouch`: m up from the hips, m ahead, m to the left), back up, seats it with a push and returns. The shotgun
 * takes `shells` trips, a shell at a time. Pose.reload: how far it has got. The magazine (the gun's part `mag`) comes
 * out with the hand at the well and goes with it to the pouch and back, home again at the well (`mag`: from when to
 * when; filmed, the hand went to the pouch and back with nothing in it).
 */
const RELOAD = { pitch: -0.3, in: 0.15, roll: 0.35, well: [0.12, 0.07], pouch: [0.22, 0.2, 0.12], push: 0.03, shells: 4, look: [-0.45, -0.15], mag: [0.15, 0.6] };
// The left hand's way: [time, 0 fore-end, 1 well, 2 pouch, 3 well pushed in] (RELOAD).
/**
 * Throwing a grenade (Yoshi, 19 Dec 2026: high end): the left hand leaves the gun, winds up over and behind the
 * shoulder, throws overarm and comes down across the body before it goes back, `time` s in all (THROW_WAY: when it is
 * where), the chest turning with it (`twist` rad: back, then through). The grenade leaves as the key is pressed, so the
 * wind-up is short. On its way up the hand goes out to the side first, the arm half open: straight up from the gun it
 * passed by the shoulder, the arm folded shut and the elbow flipped across (measured, the forearm turned 150° a frame
 * for three frames). The hand goes through the points in one curve (`along`), not stopping at each, and the elbow
 * with it: down and back as the hand comes out to the side, up and out wound up, so it never points where the hand
 * is (there the arm has no side to bend to: measured, the elbow dropped 15 cm for a frame). It starts from where the hand is,
 * on the gun or hanging, and takes `eases` s to be the arm's own (25 Dec 2026: 23 m/s in the first two frames).
 */
const THROW = { time: 0.66, twist: [0.3, -0.25], eases: [0.12, 0.16], elbow: 14 };
// [s, 0 on the gun, 4 out to the side, 1 wound up, 2 thrown, 3 through] (THROW).
const THROW_WAY: [number, number][] = [[0, 0], [0.09, 4], [0.17, 1], [0.27, 2], [0.43, 3], [0.66, 0]];
/** THROW: when the arm is wound up and when it has thrown (s), for the chest's turn */
const THROW_AT = [1, 2].map((i) => THROW_WAY.find((k) => k[1] === i)![0]);
const MAG_WAY: [number, number][] = [[0, 0], [0.15, 1], [0.38, 2], [0.6, 1], [0.66, 3], [0.72, 1], [0.9, 0], [1, 0]];
const SHELL_WAY: [number, number][] = (() => {
  const out: [number, number][] = [[0, 0], [0.1, 1]];
  for (let i = 0; i < RELOAD.shells; i++) {
    const a = 0.1 + (i * 0.8) / RELOAD.shells;
    const d = 0.8 / RELOAD.shells;
    out.push([a + d * 0.45, 2], [a + d * 0.85, 3], [a + d, 1]);
  }
  out.push([1, 0]);
  return out;
})();
/**
 * Standing still, not aiming: the weight goes slowly from one leg to the other (the hips `sway` m to the side over a
 * `period` of s, a little lower over the leg that takes it; the held feet stay, LOCK), and a figure that looks nowhere in
 * particular (no Pose.look: others' figures, the villagers) glances aside now and then: every `every` s (from .. to), up
 * to `most` rad, held `hold` s (from .. to).
 */
const IDLE = { sway: 0.02, period: 7, ease: 1.5, every: [4, 9], most: 0.6, hold: [0.8, 1.8] } as const;
/**
 * Feet that stay where they are put (Yoshi, 18 Dec 2026: "really smooth and triple-A worthy"). A foot the clips have on
 * the ground holds its place and its heading, as a real foot does, instead of gliding with the blend of the strides
 * (setting off, stopping, a change of pace); when the clips lift it, it follows them again over `release` s. Standing
 * (under `still` m/s and not speeding up), a foot the body has moved or turned away from (past `reach` m or `turn` rad
 * from where the clips want it) lifts and takes a short step there, one foot at a time (`time` s, `lift` m high); past
 * `going` m/s such a step gives way to the stride. Moving, a foot stays put until the clips lift it, as a planted foot
 * does when setting off, and steps only once it is `stretch` times that far off (turning round). On the ground: the
 * ankle under `ground` m over its standing height.
 *
 * Moving, the toes too (Yoshi, 18 Dec 2026; measured, the ball of the foot slid 2 to 4 cm forward each step as the heel
 * came up and the ankle let go): once the heel lifts, or a foot comes down on its ball (sprinting), the ball of the foot
 * holds its place until the clips lift the toes, the heel rising about it, and lets go over `release` s.
 *
 * Letting go, a foot goes over to the stride from where it was held, as the body carries that place along (not left
 * where it was in the world: running on, the gap grew), over the time it takes at `catch` m/s (at least `release` s),
 * eased in and out (Yoshi, 19 Dec 2026; measured: turning at a jog, the legs turned over a held foot until it stood 50 cm
 * out and behind, and the fixed `release` s pulled it back 55 cm in five frames, the knee flipping forward 30° in a
 * frame). Carried with the stride instead, a foot let go as the figure stopped slid along with the clips' change of pose.
 * Its heading turns back to the legs' at no more than `spin` rad/s in that time (setting off, a standing foot 48° out
 * turned back in a tenth of a second, the foot at 17 to 20 rad/s).
 *
 * Kneeling (crouched and still), the back foot stands on its ball, its ankle 9 cm over its standing height: it counts
 * as on the ground up to `ball` m more, in step with the crouch (20 Dec 2026; measured turning on one knee, it never
 * counted, so no standing step began: the figure turned on the spot like a statue, the back foot spinning with it at
 * 200°/s and the front one held while the legs turned 77° away over it). Getting down to it and up from it, its toes hold
 * and not its ankle, until the stride is `push` of the way in (24 Dec 2026; measured: held by the ankle, the toes swung
 * 12 to 15 cm over the ground at up to 6 m/s as the heel came down).
 *
 * Put somewhere else (a portal, a spawn, a message that came late: further than `fast` m/s and `leap` m take them between two
 * frames), they let go of the old place at once (25 Dec 2026; filmed, both legs lay stretched out behind the body towards it,
 * for seconds; put a metre on, a foot flew up as high as the head: 29 Dec). On another floor of the same place too (over
 * `floor` m up or down, more than a fall takes them): the hips hung from the stair they had been on.
 */
const LOCK = { reach: 0.16, turn: 0.5, time: 0.22, lift: 0.07, ground: 0.035, ball: 0.12, push: 0.5, release: 0.1, catch: 2, spin: 4, still: 0.15, going: 0.6, stretch: 2.5, leap: 0.15, fast: 12, floor: 0.6 };
/**
 * The palette's columns: what each part of the model is painted with (tools/player_gear.py has the same numbers). The
 * upper arms, the bands round them, the plate carrier and the band round the helmet have columns of their own for a team
 * game's marks (TeamLook); outside one they are painted as the suit and the gear. Then the boots' soles and the webbing.
 * main 0, dark 1, skin 2, visor 3, helmet 4, sleeve 5, arm band 6, vest 7, helmet band 8, sole 9, webbing 10.
 */
const SLOTS = 16;
const SKIN = '#a87c62';
const VISOR = '#0c0d10';
const SOLE = '#1a1917';
const HAIR = '#3b2a1e'; // shared/look.mjs HAIRS, its first

/**
 * A team's look in a team game (net/avatars.ts): its suit for everyone on it instead of their own outfit, its colour on
 * the helmet, both upper arms and the plate carrier, and a band of a second colour round the helmet and each arm.
 */
export interface TeamLook {
  suit: Outfit;
  /** The helmet and the upper arms */
  mark: string;
  /** The plate carrier, front and back */
  vest: string;
  /** The bands round the helmet and the arms */
  band: string;
  /** The bands catch light at night (reflective, as the cat's eyes on a helmet band); else only the colours do */
  bandGlows: boolean;
  /** A peak at the front of the helmet: the village police's cap (net/avatars.ts POLICE_LOOK) */
  cap?: boolean;
}

interface Template {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  flinch: THREE.AnimationClip | null;
  /** The full mesh and the lighter one, on one skeleton */
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  /** The finest mesh, close by on Medium and up (a file of its own, `fetchHero`); null until it is in */
  hero: THREE.BufferGeometry | null;
  /** The same two without what hangs on the back, for a seat */
  seated: { near: THREE.BufferGeometry; far: THREE.BufferGeometry; hero: THREE.BufferGeometry | null };
  grip: ReturnType<typeof gripPose>;
}
/** The bodies' figures as they come in (shared/look.mjs BODIES: the man, the woman), each its own model on the same bones. */
const templates: (Template | null)[] = [null, null];
/** Where each body's model and pictures are (public/models). */
const BODY_FILES = ['player', 'player_woman'];

/** A figure's mesh without the pack and the pouches behind: they come last in it (tools/player.py BEHIND). */
function withoutPack(mesh: THREE.Mesh): THREE.BufferGeometry {
  const { points, corners } = mesh.userData as { points: number; corners: number };
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(mesh.geometry.attributes)) {
    const part = new THREE.BufferAttribute(new (a.array.constructor as Float32ArrayConstructor)(points * a.itemSize), a.itemSize, a.normalized);
    for (let i = 0; i < points; i++) for (let k = 0; k < a.itemSize; k++) part.setComponent(i, k, a.getComponent(i, k));
    g.setAttribute(name, part);
  }
  g.setIndex(new THREE.BufferAttribute(mesh.geometry.index!.array.slice(0, corners), 1));
  return g;
}

const bodyLoads: (Promise<boolean> | undefined)[] = [];
/**
 * Body `i`'s model, fetched the first time it is asked for (the man at once, below; the woman when someone is one);
 * resolves false if it can't be loaded (the man's figure is drawn then; without his, block figures).
 */
export function bodyReady(i: number): Promise<boolean> {
  return (bodyLoads[i] ??= new GLTFLoader().loadAsync(`/models/${BODY_FILES[i]}.glb`).then(
  (gltf) => {
    const clips = new Map(gltf.animations.map((c) => [c.name, c]));
    // The hit reaction, played on top of whatever the body is doing (rotations only, so it doesn't slide).
    const hit = clips.get('HitRecieve');
    let flinch: THREE.AnimationClip | null = null;
    if (hit) {
      flinch = hit.clone();
      flinch.tracks = flinch.tracks.filter((tr) => tr.name.endsWith('.quaternion'));
      THREE.AnimationUtils.makeClipAdditive(flinch);
    }
    const mesh = gltf.scene.getObjectByName('Figure_near') as THREE.SkinnedMesh;
    const light = gltf.scene.getObjectByName('Figure_far') as THREE.SkinnedMesh;
    mesh.name = 'SwatFigure';
    mesh.material = new THREE.MeshStandardMaterial();
    light.removeFromParent(); // only its shape is used, on the same skeleton
    const reference = SkeletonUtils.clone(gltf.scene);
    reference.rotation.y = Math.PI;
    templates[i] = { scene: gltf.scene, clips, flinch, near: mesh.geometry, far: light.geometry, hero: null, seated: { near: withoutPack(mesh), far: withoutPack(light), hero: null }, grip: gripPose(reference, clips.get('Grip')!, clips.get('Hold')!) };
    if (finest && !lowDetail) fetchHero(i);
    return true;
  },
  () => false,
  ));
}
/** Which points of a body's two nearest meshes hang loose, once they and net/looseGear.ts are in. */
function hangGear(t: Template | null): void {
  if (!t || !gear) return;
  const names = (t.scene.getObjectByName('SwatFigure') as THREE.SkinnedMesh).skeleton.bones.map((b) => b.name);
  for (const [whole, seated] of [[t.near, t.seated.near], [t.hero, t.seated.hero]]) {
    if (!whole || whole.getAttribute('cSway')) continue;
    gear.shareGear(whole, names);
    seated!.setAttribute('cSway', new THREE.BufferAttribute(whole.getAttribute('cSway').array.slice(0, seated!.attributes.position.count * 4), 4, true)); // the same points without the last ones (withoutPack)
  }
}
const heroes: boolean[] = [];
/** Body `i`'s finest mesh (three times the full one's triangles), fetched once; without it the full one stays. */
function fetchHero(i: number): void {
  const t = templates[i];
  if (!t || heroes[i]) return;
  heroes[i] = true;
  // The bones' numbers as floats, on a computer: in bytes the first figure's shadow made one more version of its shader in
  // the frame that drew it, as you landed (world/drawAhead.ts). Under 1 MB a body; a phone keeps the bytes.
  for (const g of [t.near, t.far, t.seated.near, t.seated.far]) asFloats(g);
  new GLTFLoader().loadAsync(`/models/${BODY_FILES[i]}_hero.glb`).then((gltf) => {
    const mesh = gltf.scene.getObjectByName('Figure_hero') as THREE.Mesh;
    asFloats(mesh.geometry);
    t.seated.hero = withoutPack(mesh);
    t.hero = mesh.geometry;
    hangGear(t);
  }, () => undefined);
}
/** Starts loading at once; resolves false if the model can't be loaded (block figures are used then). */
export const swatReady: Promise<boolean> = bodyReady(0);

export const hasSwat = (): boolean => !!templates[0];

let standIn: THREE.SkinnedMesh | null = null;
/**
 * A figure that stands in for every figure's shadow: never drawn, only handed to the renderer to have its shader built
 * (main.ts, before the warm-up frames). three builds the shader that draws a caster into the shadow maps the first time
 * the caster is drawn, inside a frame, and asks the chip about it at once: the page stopped 1.4 to 2.5 s at the first
 * figure in view (measured, 20 Dec 2026). The material is what three makes for a figure there (its depth material with
 * the caster's shadow side and map: WebGLShadowMap getDepthMaterial), so the shader built for this one is the one three
 * then finds. Kept for good: the shader goes when its last material does. Null until the man's model is in.
 */
export function shadowStandIn(): THREE.Object3D | null {
  const t = templates[0];
  if (!t) return null;
  return (standIn ??= new THREE.SkinnedMesh(t.near, new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: NO_GLOW })));
}
/** The same for a figure in clothes of its own, whose hair is cut out of its picture (three gives that one an alpha test). */
export function shadowOf(figure: THREE.SkinnedMesh): THREE.Object3D {
  const m = figure.material as THREE.MeshStandardMaterial;
  return new THREE.SkinnedMesh(figure.geometry, new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: m.map, alphaTest: m.alphaToCoverage ? 0.5 : m.alphaTest }));
}
/** Everyday clothes to put on a figure (net/everyday.ts): the shapes, and what makes the material for a skin, hair and top. */
export interface Clothes {
  of: Everyday;
  cloth: (of: Everyday, skin: string, hair: string, top: string) => THREE.MeshStandardMaterial;
}
/** Body `i`'s bones as they are at rest, for a person of another make on them (net/everyday.ts); null until its model is in. */
export function restSkeleton(i: number): THREE.Skeleton | null {
  return (templates[i]?.scene.getObjectByName('SwatFigure') as THREE.SkinnedMesh | undefined)?.skeleton ?? null;
}
/** Body `i`'s model is in. */
export const hasBody = (i: number): boolean => !!templates[i];
/** How many bodies' models are in: a figure made before its own was is made again when this changes (world/footCam.ts). */
export const bodiesIn = (): number => templates.filter(Boolean).length;

/**
 * The baked pictures every figure shares (tools/player_maps.py), laid out as glTF's coordinates: the normals; and the
 * shade the figure casts on itself (R), how rough it is (G) and how light the cloth is (B). 2048 pixels, 512 on phones.
 */
interface FigureMaps { normal: THREE.Texture; aos: THREE.Texture; tint: THREE.Texture }
const maps: (FigureMaps | undefined)[] = [];
let mapRenderer: THREE.WebGLRenderer | undefined;
/** Low and phones (setFigureDetail) */
let lowDetail = false;
/**
 * Body `body`'s pictures, fetched the first time with the renderer setFigureDetail gave (the compressed ones); before
 * there is one (your character on the start screen: net/figurePreview.ts) the plain ones.
 */
function figureMaps(body = 0): FigureMaps {
  const renderer = mapRenderer;
  if (!renderer) return previewMaps(body);
  const dir = `/models/${BODY_FILES[body]}`;
  const one = (name: string): THREE.Texture => {
    const t = loadFile(`${dir}/ktx2${halfSize ? '/half' : ''}/${name}.ktx2`, `${dir}/${name}.webp`, false, renderer, { flipY: false }).texture;
    t.flipY = false;
    t.anisotropy = 4;
    return t;
  };
  return (maps[body] ??= { normal: one('normal'), aos: one('aos'), tint: one('tint') });
}

const plainMaps: (FigureMaps & { ready: Promise<unknown> } | undefined)[] = [];
/**
 * Body `body`'s pictures as plain images (the small .webp ones), for a second renderer: the character screen's preview
 * (the compressed ones belong to the game's renderer). Fetched the first time the screen shows that body; `ready` once
 * they are in, or could not be had.
 */
export function previewMaps(body = 0): FigureMaps & { ready: Promise<unknown> } {
  const had = plainMaps[body];
  if (had) return had;
  const loads: Promise<void>[] = [];
  const one = (name: string): THREE.Texture => {
    const t = new THREE.Texture();
    loads.push(new Promise((done) => new THREE.TextureLoader().load(`/models/${BODY_FILES[body]}/${name}.webp`, (got) => {
      t.image = got.image;
      t.needsUpdate = true;
      done();
    }, undefined, () => done())));
    t.flipY = false;
    t.anisotropy = 4;
    return t;
  };
  return (plainMaps[body] = { normal: one('normal'), aos: one('aos'), tint: one('tint'), ready: Promise.all(loads) });
}

/**
 * The colours' own detail on a figure's material: the palette's colour of each point times the tint picture there (the
 * skin's photograph, the cloth's print and wear; kept halved, 0.5 is the colour as it is). The picture goes by the
 * normals' coordinates. One program for every figure; each material has its own picture.
 */
export function tinted(m: THREE.MeshStandardMaterial, tint: THREE.Texture): void {
  m.onBeforeCompile = (shader) => {
    if (look && !lowDetail) look(shader, m);
    shader.uniforms.figWind = m.userData.figWind ??= { value: new THREE.Vector2() };
    shader.uniforms.tintMap = { value: tint };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n#define FIGURE_TINT\nuniform sampler2D tintMap;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_NORMALMAP\n\tdiffuseColor.rgb *= texture2D( tintMap, vNormalMapUv ).rgb * 2.0;\n#endif');
  };
  m.customProgramCacheKey = () => (look && !lowDetail ? 'figure-look' : 'figure-tint');
}

/** The close look (net/figureLook.ts), once it is in: fetched on Medium and up only. */
let look: typeof import('./figureLook').figureLook | null = null;
/** What hangs loose on them (net/looseGear.ts): it comes in with the look. */
let gear: typeof import('./looseGear') | null = null;
let looking = false;
/** Real people's turns, starts and stops (net/moves.ts), once their file is in: Medium and up. */
let real: typeof import('./moves') | null = null;
/** The materials of the figures there are now: made again when the look comes in or goes (setFigureDetail). */
const paints = new Set<THREE.Material>();
const repaint = (): void => paints.forEach((m) => (m.needsUpdate = true));

/**
 * How the figures are drawn (main.ts, with the graphics settings): fetches their pictures the first time; `light` (Low
 * and phones): the lighter mesh from a few metres off, never the finest one, and the plain material.
 */
export function setFigureDetail(renderer: THREE.WebGLRenderer, light: boolean): void {
  mapRenderer = renderer;
  figureMaps();
  if (light !== lowDetail) {
    lowDetail = light;
    repaint();
  }
  if (!lowDetail) wantFinest();
}
/** The same before the game has a renderer: your character on the start screen (net/figurePreview.ts), by the setting kept. */
export function previewDetail(light: boolean): void {
  if (mapRenderer) return; // the game has said so itself
  lowDetail = light;
  if (!light) wantFinest();
}
let finest = false;
/** The finest meshes and the close look (Medium and up): fetched once, for every body there is and those to come. */
function wantFinest(): void {
  finest = true;
  templates.forEach((t, i) => t && fetchHero(i));
  if (looking) return;
  looking = true;
  void Promise.all([import('./figureLook'), import('./looseGear')]).then(([m, g]) => {
    look = m.figureLook;
    gear = g;
    templates.forEach(hangGear);
    repaint();
  }, () => (looking = false));
  void import('./moves').then((m) => m.loadMoves(() => !lowDetail).then(() => playMoves(m))).catch(() => undefined); // (without it: as before)
}
/** From now on they turn round as people did (net/moves.ts, its file in). */
export const playMoves = (m: typeof import('./moves') | null): void => void (real = m);
/** Whether the plain figures must do (Low and phones), and what the pictures are read with: for the officers (net/officer.ts). */
export const figuresPlain = (): boolean => lowDetail;
export const figureRenderer = (): THREE.WebGLRenderer | undefined => mapRenderer;
/** From how far (m) the lighter mesh is drawn: your own figure, 3 m ahead of the camera, is always the full one. */
const FAR_FROM = { full: 16, low: 5 };
/** Up to how far (m) the finest mesh is drawn, on Medium and up. */
const HERO = 8;

/**
 * Dying (Yoshi, 19 Dec 2026; filmed, the gun was gone and the arms and chest out of its hold from one frame to the
 * next, the shoulders 31° round): the body goes over from the pose it had into the fall in `time` s. Back alive, the
 * same from the pose it lay in (measured, the arms went to the gun in one frame). Back further than `near` m from where
 * they fell (at their start, not helped up), they stand there at once: they lay at the new place first, feet ahead, and
 * sprang up in a fifth of a second (25 Dec 2026, filmed in a team game).
 */
const LETGO = { time: 0.25, near: 2.5 };

/**
 * Dying with a gun in their hands, it drops: `ahead` m/s forward plus `carry` of their own speed, `up` m/s up, turning
^ * `spin` rad/s, the muzzle going down. Its lowest point (its box, turned as it is) lands on the ground; it tips over
 * onto its side (`settle`), resting on it, and lies there till they are back.
 */
const DROP = { ahead: 0.4, carry: 0.5, up: 0.4, spin: 1.8, g: 9.8, settle: 10 };

/** Where the police cap's peak sits from the head bone in the rest pose (m): up, and ahead of it. */
const CAP = { up: 0.118, ahead: 0.15 };
/** HOLD: the lips, up from the head's joint and ahead of it (m); how far the head goes back over an empty mug (rad); from the palm to what it closes round (m). */
const HOLD = { up: -0.041, ahead: 0.114, back: 0.3, palm: 0.02, finger: 0.0085, flat: [0.2, 0.34, 0.62] };
let peakGeo: THREE.BufferGeometry | null = null;
const peakMats = new Map<string, THREE.Material>();
/** The cap's peak: a thin half disc, tilted down a little at the front. */
function capPeak(): THREE.BufferGeometry {
  if (!peakGeo) {
    peakGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.012, 14, 1, false, Math.PI / 2, Math.PI); // the half towards -z: ahead
    peakGeo.scale(1, 1, 0.75);
    peakGeo.rotateX(-0.18); // its front edge lower
  }
  return peakGeo;
}
function capMaterial(color: string): THREE.Material {
  let m = peakMats.get(color);
  if (!m) peakMats.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 })));
  return m;
}

/** A holder on a bone whose units are metres again (bones carry the model's scale). */
function holder(bone: THREE.Object3D, model: THREE.Object3D): THREE.Group {
  model.updateMatrixWorld(true);
  const s = bone.getWorldScale(new THREE.Vector3()).divide(model.parent ? model.parent.getWorldScale(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1));
  const h = new THREE.Group();
  h.scale.set(1 / s.x, 1 / s.y, 1 / s.z);
  bone.add(h);
  return h;
}

/**
 * A player's palette: one pixel per part (see SLOTS), sRGB, read without filtering. In a team game the team's suit and
 * marks; else their own outfit, the helmet in their colour, the marks' places painted as what is round them.
 */
function palette(outfit: Outfit, color: string, team: TeamLook | null = null, skin = SKIN, hair = HAIR): THREE.DataTexture {
  const suit = team?.suit ?? outfit;
  const webbing = `#${new THREE.Color(suit.dark).lerp(new THREE.Color(suit.main), 0.25).getHexString()}`;
  return paletteOf(team
    ? [suit.main, suit.dark, skin, VISOR, team.mark, team.mark, team.band, team.vest, team.band, SOLE, webbing, hair]
    : [suit.main, suit.dark, skin, VISOR, color, suit.main, suit.main, suit.dark, suit.dark, SOLE, webbing, hair]);
}

/** One pixel per column, sRGB (`k` scales the colours: a glow's strength), the rest black. */
function paletteOf(cols: (string | null)[], k: number[] = []): THREE.DataTexture {
  const data = new Uint8Array(SLOTS * 4);
  const c = new THREE.Color();
  cols.forEach((hex, i) => {
    if (!hex) return;
    c.setStyle(hex, THREE.NoColorSpace).multiplyScalar(k[i] ?? 1); // the hex's own (sRGB) numbers: the texture is decoded as sRGB
    data.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255], i * 4);
  });
  const tex = new THREE.DataTexture(data, SLOTS, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.channel = 1; // the second set of texture coordinates
  tex.needsUpdate = true;
  return tex;
}

/**
 * The marks at night: what of a figure shows its own light (the emissive map; the same columns as the palette), one
 * shared by everyone of a team, none outside a team game. Every figure has one (so all share one shader) and the same
 * strength (GLOW, set by the night: setTeamGlow): by day next to nothing, at night as a reflective band in a street
 * lamp's light, never a lamp.
 */
const NO_GLOW = paletteOf([]);
const glows = new Map<TeamLook, THREE.DataTexture>();
const glowOf = (team: TeamLook | null): THREE.DataTexture => {
  if (!team) return NO_GLOW;
  let tex = glows.get(team);
  if (!tex) {
    const band = team.bandGlows ? team.band : null;
    tex = paletteOf([null, null, null, null, team.mark, team.mark, band, team.vest, band], [0, 0, 0, 0, 1, 1, 1, 0.4, 1]);
    glows.set(team, tex);
  }
  return tex;
};
const GLOW = new THREE.Color(0, 0, 0);
/** The night's strength of the figures' own light (setTeamGlow), shared with the police officer's material (net/officer.ts) */
export const FIGURE_GLOW = GLOW;
const GLOW_DAY = 0.04;
const GLOW_NIGHT = 0.36;

/** How dark it is (0 day .. 1 night, main.ts mood.night): how much the team's marks show their own light. */
export function setTeamGlow(night: number): void {
  GLOW.setScalar(GLOW_DAY + GLOW_NIGHT * Math.min(1, Math.max(0, night)));
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const _r = new THREE.Quaternion();
/** Only of `reach`: it runs up to ten times a pose, and what it is given may be any of the others */
const _bend = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _ray = new THREE.Ray();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();
const _box = new THREE.Box3();
const _sphere = new THREE.Sphere();

const _s = new THREE.Vector3();
/** A bone's world rotation from its world matrix (kept up to date by whoever moved it). */
const worldQuat = (o: THREE.Object3D, out: THREE.Quaternion) => {
  o.matrixWorld.decompose(_s, out, _s);
  return out;
};
const worldPos = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld);

/**
 * Turn a bone (in world space) so that the direction `from` comes to point along `to`. The
 * bone's and its parent's world matrices must be up to date; the bone's branch is brought up to date.
 */
function turnBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
  _q.setFromUnitVectors(from.normalize(), to.normalize());
  worldQuat(bone, _p);
  _p.premultiply(_q); // the new world rotation
  worldQuat(bone.parent!, _q);
  bone.quaternion.copy(_q.invert().multiply(_p));
  bone.updateMatrixWorld(true);
}

/** The fingers in the order PlayHand.curl has them (toys/held.ts) */
const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

/** rad a finger's three joints bend on past the grip of a gun, for each 1 its curl is over 1: round something thinner */
const TIGHTER = [0.8, 0.6, 0.35];
function closeFinger(f: { bone: THREE.Object3D; q: THREE.Quaternion; joint: number }, k: number): void {
  f.bone.quaternion.slerp(f.q, Math.min(1, k));
  if (k > 1) f.bone.quaternion.multiply(_q.setFromAxisAngle(_a.set(-1, 0, 0), (k - 1) * TIGHTER[f.joint]));
}

/** A finger `run` of the way from hanging to a loose fist, or round a bar (net/runPose.ts), `w` of that. */
function bendFinger(f: { bone: THREE.Object3D; joint: number; left: boolean; of: Finger | 'Thumb'; body: number }, run: number | 'bar', w: number): void {
  if (f.of === 'Thumb') f.bone.quaternion.slerp(thumbAt(f.body, f.joint, run, f.left, _q), w);
  else f.bone.quaternion.multiply(_q.setFromAxisAngle(_a.set(-1, 0, 0), (bent(f.of, f.joint, run) - bendOf(f.bone.quaternion)) * w));
}

/** Turn a bone by `angle` round a world axis (its children go with it; matrices are brought up to date by the caller). */
export function rotateWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-4) return;
  _r.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(_p);
  _p.premultiply(_r);
  bone.parent!.getWorldQuaternion(_q);
  bone.quaternion.copy(_q.invert().multiply(_p));
}

/**
 * Two-bone IK: bend upper arm and forearm so the wrist reaches `target` (as far as the
 * arm can), with the elbow pointing towards `pole`. Legs too: thigh, shin, ankle, knee.
 *
 * With `soft` (m), the last of the reach is eased: past `soft` short of straight, the limb stretches ever more slowly
 * and never locks, and `target` is moved to where it reaches (Yoshi, 19 Dec 2026). Hard, a joint snaps out of line as a
 * target comes back in from out of reach (measured: a foot pulled in from trailing behind a turn, the knee swung 40 cm
 * in two frames); and a foot hung from the root was drawn at a target the leg could not reach, up to 13 cm off the end
 * of the shin.
 */
function reach(upper: THREE.Object3D, lower: THREE.Object3D, wrist: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3, soft = 0): void {
  const a = worldPos(upper, _a);
  const b = worldPos(lower, _b);
  const c = worldPos(wrist, _c);
  const lab = a.distanceTo(b);
  const lbc = b.distanceTo(c);
  const dir = _d.copy(target).sub(a);
  let want = Math.max(dir.length(), 0.01);
  const from = lab + lbc - soft;
  if (soft > 0 && want > from) {
    want = from + soft * (1 - Math.exp((from - want) / soft));
    target.copy(a).addScaledVector(dir, want / dir.length());
  }
  const lat = Math.min(want, (lab + lbc) * 0.999);
  dir.normalize();
  const cosA = Math.min(1, Math.max(-1, (lab * lab + lat * lat - lbc * lbc) / (2 * lab * lat)));
  const bend = _bend.copy(pole).sub(a);
  bend.addScaledVector(dir, -bend.dot(dir)).normalize();
  const elbow = _to.copy(a).addScaledVector(dir, cosA * lab).addScaledVector(bend, Math.sqrt(1 - cosA * cosA) * lab);
  turnBone(upper, _from.copy(b).sub(a), elbow.sub(a));
  worldPos(lower, _b);
  worldPos(wrist, _c);
  turnBone(lower, _from.copy(_c).sub(_b), _to.copy(target).sub(_b));
}

/**
 * The knee to the front of the leg, never back under it: lifts the point it bends towards (`to`) KNEE_OVER clear of the
 * line from the hip to the foot's `target`, where the foot is ahead of the hip (`fwd`: the way the figure faces). With a
 * foot as high as the hips ahead of them (down on one knee on a stair, the front foot two steps up) the knee pointed
 * down into the steps.
 */
function kneeFront(hip: THREE.Vector3, target: THREE.Vector3, to: THREE.Vector3, fwd: THREE.Vector3): void {
  const ahead = (target.x - hip.x) * fwd.x + (target.z - hip.z) * fwd.z;
  const far = (to.x - hip.x) * fwd.x + (to.z - hip.z) * fwd.z;
  if (ahead > 0.05 && far > 0.2) to.y = Math.max(to.y, hip.y + Math.min(2, (target.y - hip.y) / ahead) * far + KNEE_OVER);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
/**
 * Where a hand is `t` s along a way of [s, point] knots: one smooth curve through the points (each knot's speed from
 * the knots either side of it, by their times), at rest only at its two ends.
 */
function along(way: readonly (readonly [number, number])[], pts: readonly THREE.Vector3[], t: number, out: THREE.Vector3): THREE.Vector3 {
  let i = 1;
  while (i < way.length - 1 && way[i][0] < t) i++;
  const [t0, a] = way[i - 1];
  const [t1, b] = way[i];
  const h = t1 - t0;
  const u = Math.min(1, Math.max(0, (t - t0) / h));
  const speed = (k: number, o: THREE.Vector3) =>
    k <= 0 || k >= way.length - 1 ? o.set(0, 0, 0) : o.copy(pts[way[k + 1][1]]).sub(pts[way[k - 1][1]]).divideScalar(way[k + 1][0] - way[k - 1][0]);
  speed(i - 1, _va);
  speed(i, _vb);
  const u2 = u * u;
  const u3 = u2 * u;
  return out
    .copy(pts[a])
    .multiplyScalar(2 * u3 - 3 * u2 + 1)
    .addScaledVector(pts[b], 3 * u2 - 2 * u3)
    .addScaledVector(_va, h * (u3 - 2 * u2 + u))
    .addScaledVector(_vb, h * (u3 - u2));
}
/** Where a SWIM track is at `u` (0..1): x along the body, y to its front, z out to the side (m), eased between its keys. */
function track(keys: readonly (readonly [number, number, number, number])[], u: number, out: THREE.Vector3): THREE.Vector3 {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const [u0, a0, f0, s0] = keys[i];
  const [u1, a1, f1, s1] = keys[i + 1];
  const e = smooth(u0, u1, u);
  return out.set(a0 + (a1 - a0) * e, f0 + (f1 - f0) * e, s0 + (s1 - s0) * e);
}
type Loco = keyof typeof GAIT;
const LOCO = Object.keys(GAIT) as Loco[];
const NOWHERE = [0, 0, 0] as const, NOWHERE3 = new THREE.Vector3();
const ARMS = new Set(['L', 'R'].flatMap((s) => [`Shoulder${s}`, `UpperArm${s}`, `LowerArm${s}`, `Wrist${s}`]));
const rises = new WeakMap<THREE.AnimationClip, Float32Array>();
/** A stride's rise and fall: how high the hips are at even steps through it, from their mean (m). Made once, for every figure. */
function riseOf(clip: THREE.AnimationClip): Float32Array {
  let r = rises.get(clip);
  if (!r) {
    const at = clip.tracks.find((t) => t.name === 'Body.position')?.values ?? [0, 0, 0, 0, 0, 0];
    const n = at.length / 3;
    r = new Float32Array(n);
    let mean = 0;
    for (let i = 0; i < n - 1; i++) mean += at[3 * i + 1] / (n - 1); // the last key is the first again
    for (let i = 0; i < n; i++) r[i] = at[3 * i + 1] - mean;
    rises.set(clip, r);
  }
  return r;
}

const tracks = new WeakMap<THREE.AnimationClip, Float32Array>();
/** Where a stride has its feet, key by key (net/gait.ts, phaseFor): the left and the right one ahead of the hips the way it goes, and over their lowest (m). */
function feetOf(clip: THREE.AnimationClip, back: boolean): Float32Array {
  let f = tracks.get(clip);
  if (!f) {
    const at = (name: string) => clip.tracks.find((t) => t.name === `${name}.position`)?.values ?? [0, 0, 0, 0, 0, 0];
    const [hips, l, r] = [at('Body'), at('FootL'), at('FootR')];
    const n = hips.length / 3 - 1;
    f = new Float32Array(4 * n);
    let [lowL, lowR] = [Infinity, Infinity];
    for (let i = 0; i < n; i++) (lowL = Math.min(lowL, l[3 * i + 1])), (lowR = Math.min(lowR, r[3 * i + 1]));
    for (let i = 0; i < n; i++) f.set([(l[3 * i + 2] - hips[3 * i + 2]) * (back ? -1 : 1), (r[3 * i + 2] - hips[3 * i + 2]) * (back ? -1 : 1), l[3 * i + 1] - lowL, r[3 * i + 1] - lowR], 4 * i);
    tracks.set(clip, f);
  }
  return f;
}

export function buildSwat(name: string, color: string, outfit: Outfit, hitMaterial: THREE.Material, headBox: THREE.BufferGeometry, bodyBox: THREE.BufferGeometry, team: TeamLook | null = null, skin?: string, shape = 0, hair?: string, dress: Clothes | null = null): Body {
  if (!templates[shape]) shape = 0; // not in yet (bodyReady): the man's, made again when it is
  const t = templates[shape]!;
  const model = SkeletonUtils.clone(t.scene) as THREE.Group;
  model.rotation.y = Math.PI; // the model faces +z; players face -z
  const root = new THREE.Group();
  root.add(model);

  // One material: the player's palette, and the baked pictures all figures share.
  const { normal, aos, tint } = figureMaps(shape);
  const figure = model.getObjectByName('SwatFigure') as THREE.SkinnedMesh;
  const paint = new THREE.MeshStandardMaterial({
    map: palette(outfit, color, team, skin, hair), emissiveMap: glowOf(team), normalMap: normal, aoMap: aos, roughnessMap: aos, roughness: 1, metalness: 0,
  });
  paint.normalScale.y = -1; // the pictures are laid out as glTF's, their rows from the top
  tinted(paint, tint);
  paint.shadowSide = THREE.DoubleSide; // the side to the sun casts too: no light leaks onto the cloth behind it
  paint.emissive = GLOW; // shared by every figure: the night's strength (setTeamGlow)
  figure.material = paint;
  paints.add(paint);
  figure.castShadow = true;
  model.traverse((o) => (o.userData.ignoreRay = true));

  const bone = (n: string) => model.getObjectByName(n)!;
  const head = bone('Head');
  const neck = bone('Neck');
  const chest = bone('Chest');
  const spine = [bone('Abdomen'), bone('Torso'), chest];
  const leanBones = [bone('Hips'), bone('Abdomen'), bone('Torso')]; // the spine's lower half: the legs hang from Body
  const hips = bone('Body'); // the pelvis: the upper body and both thighs hang from it
  const arms = {
    r: { upper: bone('UpperArmR'), lower: bone('LowerArmR'), wrist: bone('WristR') },
    l: { upper: bone('UpperArmL'), lower: bone('LowerArmL'), wrist: bone('WristL') },
  };
  const armList = [arms.r, arms.l];
  const weights = armList.flatMap((a) => [new Inertia(a.upper), new Inertia(a.lower), new Inertia(a.wrist)]);
  // What the body does with its speed, and what that does to the arms and to a long gun in them (net/armWeight.ts)
  const pulls = new Pulls(), hangs = [new Hang(1), new Hang(-1)], heft = new Heft();
  let looseW = 0; // how much the arms are free to go along
  let portW = 0; // PORT: how far a long gun is across the chest
  let gunBob = 0; // CARRY: how far up it is with the step (m)
  let gunSwing = 0; // SQUARE: how far the shoulders are turned with a long gun in the hands (rad, to the left): it goes with them
  const leftArm = [arms.l.upper, arms.l.lower, arms.l.wrist];
  const freeArm = leftArm.map(() => new THREE.Quaternion()); // ONE_HAND: the left arm as the clip had it
  const knuckles = [bone('Middle1R'), bone('Middle1L')]; // where the hands point (net/runPose.ts)
  const curled = [bone('Middle2R'), bone('Middle2L')];
  root.updateWorldMatrix(true, true);
  const armLengths = armList.map((arm) => {
    const elbow = worldPos(arm.lower, new THREE.Vector3());
    return worldPos(arm.upper, new THREE.Vector3()).distanceTo(elbow) + elbow.distanceTo(worldPos(arm.wrist, new THREE.Vector3()));
  });
  // Pose.arms: how long they are drawn, and where their shoulders were before they came lower
  let armsLong = 1;
  let armsMoved = false;
  const armsAt = armList.map(() => new THREE.Vector3());
  /** An arm too short for `to` from where the body sits: its shoulder comes nearer, and lower. */
  const fromBelow = (arm: (typeof armList)[number], to: THREE.Vector3, a: { low: number; free: number }, up: THREE.Vector3): void => {
    const i = armList.indexOf(arm), most = armLengths[i] * armsLong * 0.93;
    const from = worldPos(arm.upper, swimA), over = from.distanceTo(to) - most;
    if (!armsMoved) armList.forEach((o, k) => armsAt[k].copy(o.upper.position));
    armsMoved = true;
    if (over <= 0 || a.free <= 0) return;
    from.addScaledVector(up, -a.low * a.free * Math.min(1, over / 0.15)).sub(to);
    from.setLength(Math.min(from.length(), most + over * (1 - a.free))).add(to);
    arm.upper.position.copy(arm.upper.parent!.worldToLocal(from));
    arm.upper.updateMatrixWorld(true);
  };
  // The feet hang from the root, not from the shins: lowering the hips leaves them planted.
  const legs = (['L', 'R'] as const).map((s) => ({
    upper: bone(`UpperLeg${s}`), lower: bone(`LowerLeg${s}`), ankle: bone(`LowerLeg${s}_end`), foot: bone(`Foot${s}`), toe: bone(`Toe${s}`),
    sign: s === 'L' ? -1 : 1, // the model's left is the player's left: -x in the root
    planted: new THREE.Vector3(), target: new THREE.Vector3(),
    /** How far the ground under this foot is above (+) or below the figure's floor (m, eased: FOOTING) */
    off: 0,
    /** FOOTING: how high the ground is that this foot is on (m in the world; NaN on none: in the air, or past a ledge) */
    stood: NaN,
    /** FOOTING, crouched: the ground this knee is over (m in the world; still, the highest it has been over) */
    kneeOn: 0,
    /** LOCK: held in place (where, and the way the legs faced then), or stepping from `from` (`step` 0..1, -1 not stepping) */
    held: false, stand: false, w: 0, at: new THREE.Vector3(), atYaw: 0, from: new THREE.Vector3(), fromYaw: 0, byYaw: 0, step: -1, lift: 0,
    /** HALT: where it stands in the standing clips (in the model: at ease, behind a gun), where a step goes to and how far past it (the way they went), how long that takes (s), how high it was as it began, how high it goes and its toes at least (m), how much the foot is set down by it and its sole level (0..1), the way it will point (rad from the legs' heading) and how far it is turned for that now; where it was drawn a frame ago, how fast it moves (m/s), and how far on that would take it in that time (m) */
    ease: new THREE.Vector3(), aims: new THREE.Vector3(), goal: new THREE.Vector3(), past: new THREE.Vector3(), time: LOCK.time as number, high: 0, arch: 0, toes: 0, flat: 0, sole: 0, out: 0, round: 0,
    last: new THREE.Vector3(NaN, 0, 0), moves: new THREE.Vector3(), swings: new THREE.Vector3(),
    /** HALT, on steps: how far it points out standing (rad; gun down, up), how far off its place it has room, looked for at (and with this heading), whether it stands badly now, and whether its step goes up one */
    outs: [0, 0], room: new THREE.Vector3(), roomAt: new THREE.Vector3(NaN, 0, 0), roomYaw: 0, poor: false, climbs: false, sets: false, lands: 0,
    /** LOCK, letting go: where it was held, in the body's frame (and its heading from the legs', rad), over `fade` s */
    lag: new THREE.Vector3(), lagYaw: 0, fade: 0.1, toeLag: new THREE.Vector3(), toeFade: 0.1,
    /** CLEAR: how far it had to go as it was let go (its toes too), where its toes were drawn last, how much it is lifted now */
    gap: 0, toeGap: 0, wasX: NaN, wasZ: NaN, clear: 0,
    /** The ankle's height over the floor standing (m, from the model as it is made) */
    rest: 0,
    /** LOCK, moving: the ball of the foot held (where), how much (and as it was held anew), the toes' height standing and where the clips have them */
    toeHeld: false, toeNew: false, toeW: 0, toeWas: 0, toeAt: new THREE.Vector3(), toeRest: 0, clipToe: new THREE.Vector3(),
    /** The way the clips have its toes point over the ground (a heading, rad), and how far up from level (under 0: down); the hinge it nods about, in the foot itself */
    heads: 0, hangs: 0, hinge: new THREE.Vector3(1, 0, 0),
    /**
     * STAIRS: how far through its stride it was a frame ago (0..1), through its swing now (-1: down), which way the stair went on
     * where it was, how far ahead of the body it lands (part of the stride; and whether that was running), where it comes down
     * now and how high, how far that moves it (m), from which height and how far through its swing it goes there, how much over
     * that for an edge (and whether its height goes by that: `led`), how much less it is kicked up, the least height its ankle
     * needs (and `soon`, for the edge it comes to), how far its toes are ahead of that, how far it is lifted for them, where in
     * its stride it leaves the ground, how far its sole comes down as on a tread (0..1), and the sole's turn down (rad): in all,
     * and the heel over the ball
     */
    at1: 0, swing: -1, back: 0, along: new THREE.Vector3(), looks: 0, comes: false, sure: 1, slides: 0, put: new THREE.Vector3(), reach: NaN, ran: false, treadAt: new THREE.Vector3(), treadY: NaN, shift: 0, fromY: 0, leftY: 0, fromU: 0, over: 0, led: false, less: 0, need: 0, soon: 0, nose: 0, raise: 0, leaves: 0.55, lays: 0, point: 0, tip: 0,
    /** How long the leg is (m), and how much too short to reach where the foot should be (a frame ago; under 0: it reaches) */
    long: 0, strain: 0,
    /** Where the clips themselves have the ankle (`planted` and `clipToe`: with the stride as long as the pace asks) */
    clip: new THREE.Vector3(),
    /** From the ankle to the ball of the foot, standing (m over the ground) */
    ball: 0.13,
    /** AIR: how much it pushes off now (0..1), and how much it comes up with the body instead; the whole way in this jump, as it was in the air */
    push: 0, swung: 0, comesUp: false,
    /** PUSH: how far the heel is up over the ball beyond what the clip has (rad) */
    heel: 0,
    /** MOVE: from the thigh's own axes to the way the knee points as they stand, and where that is now (the world) */
    faces: new THREE.Quaternion(), front: new THREE.Vector3(),
    /** MOVE: the foot as it was drawn the last two pictures (the world) */
    drew: [new THREE.Matrix4(), new THREE.Matrix4()],
    /** ONWARD: it goes another way from this picture on; what it is drawn off that by: its place (m), and how far the foot points down and its toes bend up (rad); those two as drawn, and how fast they go */
    cut: false, strays: new Onward(3, ONWARD.back, ONWARD.sudden, ONWARD.far), nods: new Onward(2, ONWARD.back, ONWARD.nods), nod: [0, 0], nodding: [0, 0],
    /** And MOVE: how far it is drawn turned off its own way still, once one is over (about the world's axes, rad) */
    spins: new Onward(3, ONWARD.back), spun: false, spin: 0, tilts: 0, // `spin`: that about the upright one; `tilts`: how far its toes are up for it
  }));
  /** LOCK: from a foot's ankle to its toes over the ground, as drawn (turned with the heading it is held by, and as it still is from a move); in swimT. */
  const toeOver = (l: (typeof legs)[number], legsYaw: number, hold: number) => {
    swimT.copy(l.clipToe).sub(l.planted);
    if (l.w > 0 || l.round) swimT.applyAxisAngle(UP, wrap(l.atYaw - legsYaw) * smooth(0, 1, l.w) * hold + l.round);
    if (l.spins.left) swimT.applyQuaternion(fromTurn(footTurns.fromArray(l.spins.off), footQ));
    return swimT.setY(0);
  };
  const footTurns = new THREE.Vector3(), footQ = new THREE.Quaternion(), footR = new THREE.Quaternion();
  /** MOVE: put down, a foot's heading is the hold's: out of what it is still turned by from a move, that part. */
  const headed = (l: (typeof legs)[number]) => {
    asTurn(fromTurn(footTurns.fromArray(l.spins.off), footQ).multiply(footR.setFromAxisAngle(UP, -l.spin)), footTurns);
    l.spins.take(1, false);
    footTurns.toArray(l.spins.off);
    l.spin = 0;
  };
  const acrossIt = new THREE.Vector3();
  /**
   * The way a foot turned as `q` has its toes point over the ground, and how far up from level, its toes `to` from its ankle
   * (m, the world): into `heads` and `hangs`. Whichever way up it is: kicked up behind, the toes hang past straight down,
   * towards the back, and by their own place alone the foot had turned round there, and hung less again (29 Dec 2026;
   * stopping with a foot up there, it was swung half round on its way down).
   */
  const pointed = (l: (typeof legs)[number], q: THREE.Quaternion, to: THREE.Vector3, into: { heads: number; hangs: number }) => {
    acrossIt.copy(l.hinge).applyQuaternion(q);
    const flat = Math.hypot(acrossIt.x, acrossIt.z) || 1, fx = acrossIt.z / flat, fz = -acrossIt.x / flat;
    const ahead = to.x * fx + to.z * fz, aside = to.x * fz - to.z * fx, by = Math.abs(ahead), over = Math.hypot(ahead, aside);
    const w = smooth(0.25, 0.6, by / (Math.hypot(over, to.y) || 1)); // (straight down they point no way of their own)
    into.heads = Math.atan2(fx, fz) + Math.atan2(aside, by) * w;
    into.hangs = Math.atan2(to.y, (by + (over - by) * w) * (ahead < 0 ? -1 : 1));
    if (into.hangs > 2) into.hangs -= 2 * Math.PI;
  };
  const ikLegs = legs.every((l) => l.upper && l.lower && l.ankle && l.foot) && !!hips;
  const nodTo = [0, 0], nodAt = { heads: 0, hangs: 0 }, goesTo = [0, 0, 0], wasAt = [0, 0, 0], wentBy = [0, 0, 0]; // ONWARD, for one foot at a time
  /** Where the feet are drawn now, how far ahead of the body the way it goes (m; left, right); not where they weren't held (LOCK). */
  const feetAhead = [0, 0];
  const feetNow = (vx: number, vz: number): boolean => {
    const speed = Math.hypot(vx, vz);
    if (!ikLegs || lockW < 0.5 || speed < 1e-3) return false;
    const e = root.matrixWorld.elements;
    legs.forEach((l, i) => (feetAhead[i] = ((l.target.x - e[12]) * vx + (l.target.z - e[14]) * vz) / speed));
    return true;
  };
  /** The moment of the stride they set off with whose feet are nearest to that (net/gait.ts); `first`: the foot to go first where it makes no difference; `stands`: the one that stands. */
  const matched = (first: number, stands = 0): number => {
    const n: Loco = crouchClips && crouchW > 0.5 ? (facing.back ? 'Crouch_Back' : 'Crouch_Walk') : facing.back ? 'Walk_Back' : gait.run ? (loco.get('Run')!.w > 0.5 ? 'Run' : 'Jog') : 'Walk';
    const l = loco.get(n)!;
    return phaseFor(l.feet, strideAt(WAYS[n], GAIT[n]) / l.stride, feetAhead[0], feetAhead[1], first, stands);
  };
  if (ikLegs) {
    root.updateWorldMatrix(true, true);
    for (const l of legs) l.rest = Math.max(0, Math.min(0.15, worldPos(l.ankle, new THREE.Vector3()).y - root.position.y));
    for (const l of legs) if (l.toe) l.toeRest = Math.max(0, Math.min(0.1, worldPos(l.toe, new THREE.Vector3()).y - root.position.y));
    for (const l of legs) l.faces.copy(l.upper.getWorldQuaternion(_p)).invert().multiply(model.getWorldQuaternion(_q));
    for (const l of legs) {
      if (!l.toe) continue;
      l.hinge.copy(worldPos(l.toe, new THREE.Vector3())).sub(worldPos(l.ankle, new THREE.Vector3())).setY(0);
      l.ball = l.hinge.length();
      l.hinge.set(-l.hinge.z, 0, l.hinge.x).normalize().applyQuaternion(l.foot.getWorldQuaternion(_q).invert());
    }
  }
  // The bones posed here after the clips, and their pose straight from the clips. The mixer only
  // writes a bone whose value changed (and never one no clip moves, like the abdomen), so each
  // frame they are put back to the clips' pose first: what is done here never adds up.
  // (The bone over the pelvis with them: a recorded gait holds it still, and the lean setting off added up in it.)
  const fingers = [...t.grip.fingers].map(([name, q]) => ({ bone: bone(name), q, free: new THREE.Quaternion(), joint: Number(name.at(-2)) - 1, cup: name.endsWith('L') ? t.grip.cupped.get(name)! : q, left: name.endsWith('L'), of: name.replace(/\d[LR]$/, '') as Finger | 'Thumb', body: shape, n: FINGERS.findIndex((f) => name.startsWith(f)) })).filter((f) => !!f.bone);
  const armOut = HANDS.clear[shape];
  /** HOLD: how long the bones of the right hand's fingers are (m), by finger and joint */
  root.updateWorldMatrix(true, true);
  const bones = FINGERS.map((n) => {
    const at = [1, 2, 3].map((j) => worldPos(bone(`${n}${j}R`), new THREE.Vector3()));
    return [at[0].distanceTo(at[1]), at[1].distanceTo(at[2]), PLAY.tip];
  });
  let roundIt: number[][] = [], holdR = -1; // their bends round what is held now
  /** The tip of a finger or a thumb, from its last two joints. */
  const tipOf = (finger: 'Thumb' | 'Index', s: number, out: THREE.Vector3): THREE.Vector3 => {
    const side = s < 0 ? 'L' : 'R';
    worldPos(bone(`${finger}2${side}`), out);
    const last = worldPos(bone(`${finger}3${side}`), _c);
    return out.sub(last).normalize().multiplyScalar(-PLAY.tip).add(last);
  };
  const touched = [hips, leanBones[0], ...spine, neck, head, ...legs.flatMap((l) => [l.upper, l.lower, l.foot, l.toe]), arms.r.upper, arms.r.lower, arms.r.wrist, arms.l.upper, arms.l.lower, arms.l.wrist, bone('ShoulderL'), bone('ShoulderR'), ...fingers.map((f) => f.bone)].filter(Boolean);
  const clipPose = touched.map((b) => ({ b, q: b.quaternion.clone(), p: b.position.clone() }));

  // HOLD: the lips, and which way the face and the crown go, on the head as it is made (upright, the figure facing -z).
  root.updateWorldMatrix(true, true);
  const headLips = head.worldToLocal(worldPos(head, new THREE.Vector3()).add(new THREE.Vector3(0, HOLD.up, -HOLD.ahead)));
  const headBack = head.getWorldQuaternion(new THREE.Quaternion()).invert();
  const headFace = new THREE.Vector3(0, 0, -1).applyQuaternion(headBack), headCrown = new THREE.Vector3(0, 1, 0).applyQuaternion(headBack);

  // A rider's helmet, made when first worn (world/helmet.ts): on the head, whose joint is its origin.
  const headSize = head.getWorldScale(new THREE.Vector3()).x;
  let helm: THREE.Mesh | null = null;
  const wear = (h: { geometry: THREE.BufferGeometry; material: THREE.Material } | null) => {
    if (h && !helm) {
      helm = new THREE.Mesh();
      helm.quaternion.copy(headBack);
      helm.scale.setScalar(1 / headSize);
      helm.castShadow = helm.userData.ignoreRay = true;
      head.add(helm);
    }
    if (!helm) return;
    helm.visible = !!h;
    if (h && helm.material !== h.material) [helm.geometry, helm.material] = [h.geometry, h.material];
  };

  // The police's cap: a short peak over the eyes, on the head (it turns and nods with it). One shared shape and colour.
  let peak: THREE.Mesh | null = null;
  if (team?.cap) {
    peak = new THREE.Mesh(capPeak(), capMaterial(team.mark));
    peak.userData.ignoreRay = true;
    peak.castShadow = true;
    root.updateWorldMatrix(true, true);
    const at = worldPos(head, new THREE.Vector3());
    peak.position.set(at.x, at.y + CAP.up, at.z - CAP.ahead); // the figure faces -z
    root.add(peak);
    head.attach(peak);
  }

  // Guns: one per weapon, the one in use shown. They hang from the figure itself and are
  // placed each frame where the hands hold them.
  const guns = new Map<WeaponId, THREE.Group>();
  for (const w of WEAPON_IDS) {
    const g = gunModel(w);
    const box = new THREE.Box3().setFromObject(g); // in the gun's own frame: barrel along -z, grip at 0
    g.userData.bounds = box;
    g.traverse((o) => (o.userData.ignoreRay = true));
    g.userData.meshes = [] as THREE.Mesh[];
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) (g.userData.meshes as THREE.Mesh[]).push(o);
    });
    const muzzle = g.getObjectByName('muzzle');
    const mag = g.getObjectByName('mag') ?? null; // RELOAD: it comes out
    if (mag) mag.userData.rest = mag.position.clone();
    g.userData.mag = mag;
    const flash = muzzleFlash(w === 'pistol' ? 0.18 : 0.3);
    flash.position.copy(muzzle ? muzzle.position : new THREE.Vector3(0, 0, box.min.z));
    g.add(flash);
    g.userData.flash = flash;
    g.visible = g.matrixWorldAutoUpdate = false;
    root.add(g);
    guns.set(w, g);
  }
  const gunList = [...guns.values()];

  // Hit boxes: the head's follows the head bone, the body's the trunk (BOX).
  const hitHead = new THREE.Mesh(headBox, hitMaterial);
  hitHead.position.y = 0.1;
  hitHead.userData = { player: name, part: 'head' };
  holder(head, root).add(hitHead);
  const hitBody = new THREE.Mesh(bodyBox, hitMaterial);
  hitBody.position.y = 0.73;
  hitBody.userData = { player: name, part: 'body' };
  root.add(hitBody);

  // Bounds for the camera's (and the sun's) culling: a ball round the body that holds every
  // pose, lying down included, in the mesh's own units.
  root.updateMatrixWorld(true);
  const inv = _m.copy(figure.matrixWorld).invert();
  figure.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0).applyMatrix4(inv), 1.9 / figure.matrixWorld.getMaxScaleOnAxis());
  figure.frustumCulled = true;

  // Worked out only when something about them changed; most fingers wait until the pose is done (net/quickBones.ts).
  const parts: Quick[] = [root];
  model.traverse((o) => void (!(o as THREE.Mesh).isMesh && o.matrixAutoUpdate && o.matrixWorldAutoUpdate && parts.push(o)));
  quick(...parts);
  for (const o of parts) o.later = /^(Thumb1|Index1|Middle3|Ring1|Pinky1)/.test(o.name);
  // A ray is tried against the body (for paintball's paint) only when it passes through one of
  // the hit boxes: everything else that passes near costs nothing.
  const skinnedRaycast = THREE.SkinnedMesh.prototype.raycast;
  const crosses = (box: THREE.Mesh, ray: THREE.Ray) => {
    const g = box.geometry;
    _ray.copy(ray).applyMatrix4(_m.copy(box.matrixWorld).invert());
    if (g.boundingBox === null) g.computeBoundingBox();
    if (g.boundingSphere === null) g.computeBoundingSphere();
    return box === hitHead ? _ray.intersectsSphere(_sphere.copy(g.boundingSphere!)) : _ray.intersectsBox(_box.copy(g.boundingBox!));
  };
  // The legs as well, as they are drawn: turning round, braking and on one knee they stand a stride apart, out of the box (a
  // third of what you saw of them in a turn let shots through: measured 29 Dec 2026). How far along the ray, or not at all.
  const from = new THREE.Vector3(), to = new THREE.Vector3(), onRay = new THREE.Vector3();
  const meetsLeg = (ray: THREE.Ray): number => {
    let least = Infinity;
    if (ray.distanceSqToPoint(from.setFromMatrixPosition(hips.matrixWorld)) > 1.5) return least;
    for (const l of legs) {
      from.setFromMatrixPosition(l.upper.matrixWorld);
      for (const [bone, thick] of [[l.lower, LIMB.thigh], [l.foot, LIMB.shin], [l.toe, LIMB.foot]] as const) {
        if (!bone) continue;
        to.setFromMatrixPosition(bone.matrixWorld);
        if (bone === l.toe) to.addScaledVector(onRay.subVectors(to, from).normalize(), LIMB.past);
        const off = ray.distanceSqToSegment(from, to, onRay);
        if (off < thick * thick) least = Math.min(least, Math.max(0, onRay.distanceTo(ray.origin) - Math.sqrt(thick * thick - off)));
        from.setFromMatrixPosition(bone.matrixWorld);
      }
    }
    return least;
  };
  const boxRaycast = THREE.Mesh.prototype.raycast;
  hitBody.raycast = function (raycaster, intersects) {
    const had = intersects.length;
    boxRaycast.call(this, raycaster, intersects);
    if (intersects.length > had) return;
    const distance = meetsLeg(raycaster.ray);
    if (distance === Infinity || distance < raycaster.near || distance > raycaster.far) return;
    const point = raycaster.ray.at(distance, new THREE.Vector3());
    const normal = raycaster.ray.direction.clone().negate().transformDirection(_m.copy(this.matrixWorld).invert());
    intersects.push({ distance, point, object: this, face: { a: 0, b: 0, c: 0, normal, materialIndex: 0 } });
  };
  figure.raycast = function (raycaster, intersects) {
    if (!crosses(hitBody, raycaster.ray) && !crosses(hitHead, raycaster.ray) && meetsLeg(raycaster.ray) === Infinity) return;
    skinnedRaycast.call(this, raycaster, intersects);
  };
  wearPaint(figure, name, root); // the paint look's splats on the body (world/paintOn.ts)
  const screens = [seeThrough(paint)];

  // In everyday clothes: a person on the same bones is drawn instead (net/everyday.ts), and this figure stays for the
  // rays that look for its body, and for Low.
  let person: THREE.SkinnedMesh | null = null;
  if (dress) {
    const cloth = dress.cloth(dress.of, skin ?? SKIN, hair ?? HAIR, outfit.main);
    cloth.shadowSide = THREE.DoubleSide;
    paintMaterial(cloth, name, 'restAt', 'restN');
    screens.push(seeThrough(cloth));
    person = new THREE.SkinnedMesh(dress.of.near, cloth);
    person.name = 'EverydayFigure';
    person.bind(new THREE.Skeleton(figure.skeleton.bones, dress.of.inverses), figure.bindMatrix);
    person.boundingSphere = figure.boundingSphere;
    person.castShadow = person.receiveShadow = true;
    person.userData.ignoreRay = true;
    person.userData.noAO = true; // it has its own shade
    person.raycast = () => undefined;
    figure.parent!.add(person);
    figure.visible = lowDetail;
    person.visible = !lowDetail;
  }

  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  const action = (n: string) => {
    let a = actions.get(n);
    if (!a) {
      a = mixer.clipAction(t.clips.get(n) ?? (n === 'Jog' ? t.clips.get('Run') : undefined) ?? t.clips.get('Idle')!); // a model from before the jog: its run
      if (n === 'Death') {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      a.enabled = true;
      a.weight = 0;
      a.play();
      actions.set(n, a);
    }
    return a;
  };
  // The strides: each locomotion clip held still, its time set from the shared phase.
  // (`late`: how far on it is from the others, after they went on from where the feet were)
  const loco = new Map<Loco, { a: THREE.AnimationAction; stride: number; w: number; rise: Float32Array; feet: Float32Array; late: number }>();
  for (const n of LOCO) {
    const a = action(n);
    a.timeScale = 0;
    loco.set(n, { a, stride: GAIT[n] * a.getClip().duration, w: 0, rise: riseOf(a.getClip()), feet: feetOf(a.getClip(), n.endsWith('Back')), late: 0 });
  }
  const idleArmed = action(CLIPS.armedIdle);
  const idleFree = action('Idle_Neutral');
  const idleSeat = t.clips.has('Idle_Seat') ? action('Idle_Seat') : null; // the back in a seat, on a ladder, a rope, in the water: even and upright
  // What they do now and then as they stand (net/fidget.ts): the clip goes by its own clock.
  const fidgets = FIDGETS.filter((n) => t.clips.has(n)).map(action);
  for (const a of fidgets) a.timeScale = 0;
  const fidget = new Fidget(fidgets.map((a) => a.getClip().duration));
  // Crouching from recorded clips (down on one knee, a low walk); a model without them keeps the hips let down over the walk.
  const crouchClips = ['Crouch_Idle', 'Crouch_Walk', 'Crouch_Back'].every((n) => t.clips.has(n));
  const idleCrouch = crouchClips ? action('Crouch_Idle') : null;
  for (const l of legs) {
    for (const [a, to] of [[idleFree, l.ease], [idleArmed, l.aims]] as const) {
      const at = a.getClip().tracks.find((t) => t.name === `Foot${l.sign < 0 ? 'L' : 'R'}.position`)?.values;
      if (at) to.fromArray(at as unknown as number[]);
      const turned = a.getClip().tracks.find((t) => t.name === `Foot${l.sign < 0 ? 'L' : 'R'}.quaternion`)?.values;
      if (turned && l.toe) _c.copy(l.toe.position).applyQuaternion(_q.fromArray(turned as unknown as number[])), (l.outs[to === l.aims ? 1 : 0] = Math.atan2(_c.x, _c.z));
    }
  }
  /** HALT, on steps: where the foot has room near its place (`l.goal`), pointing as it stands there (the gun up: `armed`). */
  const findRoom = (l: (typeof legs)[number], y: number, armed: number, ground: NonNullable<Pose['ground']>) => {
    const yaw = Math.atan2(fwd.x, fwd.z) + l.outs[0] + (l.outs[1] - l.outs[0]) * armed;
    foothold(l.goal.x, l.goal.z, Math.sin(yaw), Math.cos(yaw), y, ground, l.room);
    l.roomAt.copy(l.goal);
    l.roomYaw = legYaw;
  };
  const ownCrouch = crouchClips ? 0 : 1;
  // ALOFT: the back and the arms in the air, going up and coming down (clips of the upper body only; a model without
  // them keeps the arms as the stride or the standing clip has them).
  const airUp = t.clips.has('Air_Up') && t.clips.has('Air_Down') ? action('Air_Up') : null;
  const airDown = airUp ? action('Air_Down') : null;
  const death = action('Death');
  /** An action's share of the pose; one with none is switched off, so the mixer skips it. */
  const weigh = (a: THREE.AnimationAction, w: number) => {
    a.enabled = w > 1e-3;
    a.weight = w;
  };
  const flinch = t.flinch ? mixer.clipAction(t.flinch) : null;
  if (flinch) {
    flinch.blendMode = THREE.AdditiveAnimationBlendMode;
    flinch.setLoop(THREE.LoopOnce, 1);
  }

  let jolt = new Jolt();
  const pivot = new Pivot();
  let mover: import('./moves').Mover | null = null; // MOVE: what it plays of real people's turns and starts
  let settling: import('./moves').Settle | null = null; // and as it comes to a stand
  let taken: import('./moves').Taken | null = null;
  let takes: { b: THREE.Object3D; i: number; arm: boolean; leg: boolean; toe: number }[] = []; // the bones of the file, in this figure (which one; an arm's; of which foot the toes, or -1), but for the feet: they go by themselves
  const made = shape; // whose bones it has (0 the man's, 1 the woman's)
  let playing = false; // under way (a picture ago)
  let lagX = 0, lagZ = 1; // SETTLE: the way they went, as they face
  let brakes: import('./moves').Brakes | null = null; // another coming to a stand from a run
  // As one is over the strides under it go on from another moment at once: the hips and the back go on from how they are drawn.
  const backs = [hips, leanBones[0], ...spine, neck, head, bone('ShoulderL'), bone('ShoulderR')].flatMap((b) => (b ? [new Inertia(b)] : []));
  const hipsOn = new Onward(3, ONWARD.back), hipsTo = [0, 0, 0], hipsAt = [0, 0, 0], hipsBy = [0, 0, 0];
  let hipsSeen = false; // whether they are known of the picture before
  let leapt = 0; // for how many pictures yet
  const upOn = new Onward(1, ONWARD.back), upTo = [0], upAt = [0], upGo = [0]; // (and how far the upper body is turned on the legs)
  let legWas = NaN, legSpin = 0; // how fast the legs turn (rad/s)
  let goingFor = 0; // how long ago they stood (s)
  let drawnFor = 0; // for how many pictures in a row its feet are drawn where they stand: how fast they go is known from the second
  let drewIn = 1 / 60; // and how long the last of them took (s): not as long as the next one, when the page stutters
  const rootWas = new THREE.Vector3(NaN, 0, 0); // where it was a picture ago
  let whirls = false; // broken off half way round, the legs come round to their own way no faster than people turn, until they are there
  let legOwn = 0, legOff = 0, turnedUp = 0; // the way the legs would face without it; and as it began, how far they faced off that person's (rad), and how far the upper body was turned on the legs
  /** How a foot was drawn the last two pictures. */
  const drawnFoot = (l: (typeof legs)[number]): import('./moves').Drawn => {
    const at = new THREE.Vector3(), q = new THREE.Quaternion(), at0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), down = l.step < 0;
    l.drew[0].decompose(at, q, _c);
    l.drew[1].decompose(at0, q0, _c);
    (at.y -= lockAt.y + l.off), (at0.y -= lockAt.y + l.off);
    return { at, q, at0, q0, ball: l.toe ? l.toe.position.clone() : new THREE.Vector3(), low: [l.rest, l.toeRest], stands: down && (l.held || l.toeHeld), flat: down && l.held };
  };
  let pivotYaw = 0, pivotBy = 0; // the way the legs faced as it began, and how far they have turned since (ROUND)
  let pivotPace = 0; // the strides' pace in it, and what is left of that after it (m/s)
  let turnRate = 0; // how fast they turn (rad/s, to the left), eased: the eyes go ahead of it (ROUND)
  let handRun = 0; // how far their empty hands are closed for a run (net/runPose.ts)
  let handOpen = 0; // and how far they stay flat: held up, in the water
  let flashTime = 0;
  const recoil = new Recoil();
  let lowW = 0; // CARRY: how far the gun is carried low
  const under = new THREE.Vector3(); // a jump from standing: the hips, the feet drawn up under them
  let sinceShot = 9; // s since this figure last fired
  let held: WeaponId | null = null; // SWAP: the gun in their hands (p.weapon once changed over)
  let swapT = 1; // SWAP: how far through changing guns (1: done)
  let asideWas = 0, longWas = 0; // SWAP: the chest's turn, and a long gun in the hands, as it began
  const handOver = new CarryOver(); // SWAP, SHOT_UP: the gun and the right hand go over from where they were
  let lowWas = 0, freeWas = 0, freeNow = 0, legLow = 0, aimPitch = 0; // SHOT_UP: how low it was, and the left hand off it, as it began; how low the legs stand; the pitch they aim at
  let shownGun: THREE.Group | null = null;
  // LETGO: the bones the fall takes over and their pose the last frame alive
  const letBones = [...spine, neck, head, arms.l.upper, arms.l.lower, arms.l.wrist, arms.r.upper, arms.r.lower, arms.r.wrist, ...legs.flatMap((l) => [l.upper, l.lower, l.foot])].filter((b) => !!b);
  const letSnap = letBones.map((b) => b.quaternion.clone());
  let letT: number = LETGO.time; // from the last pose so far (s); LETGO.time: not now
  let letAlive = true; // LETGO: alive the frame before
  // DROP: the gun falling from their hands, where it is (world), its way and its turn
  let dropGun: THREE.Group | null = null;
  let dropRest = false;
  const dropAt = new THREE.Vector3();
  const dropV = new THREE.Vector3();
  const dropQ = new THREE.Quaternion();
  const dropAxis = new THREE.Vector3();
  const dropTurn = new THREE.Quaternion();
  const dropLie = new THREE.Quaternion(); // DROP: how it lies once down
  const dropM = new THREE.Matrix4();
  const dropX = new THREE.Vector3();
  const dropY = new THREE.Vector3();
  const dropZ = new THREE.Vector3();
  // The legs and how they move
  let phase = 0;
  let goLast = 0; // START: the stride's weight the frame before
  let goEase = 0; // GO: the stride's weight from the speed, eased
  const gait = new Gait(); // walking or running
  let longer = 1; // the stride against the recorded ones' (net/gait.ts)
  let leapTo = -1; // LEAP: the stride's phase a running jump holds in the air (-1: none)
  let leapSign = -1; // LEAP: the leading foot's side (-1 left, 1 right)
  let airLast = false; // LEAP: in the air the frame before
  let leapV = 0; // LEAP: the stride's rate in the air (strides/s)
  let leapAt = 0; // LEAP: the stride's phase on its way to the hold, without the reach for the ground
  let leapReach = 0; // LEAP: how far the leading leg reaches for the ground (0 to 1)
  let rateWas = 0; // LEAP: the stride's rate the frame before (strides/s)
  let legYaw = NaN;
  let stepping = false;
  let armedW = NaN; // how far a gun is in the hands; from the first pose on (below)
  let oneHand = 0; // ONE_HAND: a pistol carried low in one hand, their arms as they swing (a picture ago)
  let aimW = 0;
  let upW = 0; // hands up (Pose.handsUp)
  let barW = 0; // the hands closed round a wheel's rim or a bike's grips (Pose.car.bars)
  let heldBars: [Bar, Bar] | null = null;
  let lapW = 0; // LAP
  const barAt = [new THREE.Vector3(), new THREE.Vector3()]; // where both wrists go on a bike's grips, and the most their arms reach
  const barMost = [0, 0];
  const barTurn = new THREE.Quaternion();
  const rope = newBar(); // SWING
  const barFree = new THREE.Quaternion();
  const noTurn = new THREE.Quaternion();
  let backW = 0; // how much of the stride goes backwards
  let mixed = false; // MIX: the strides' mix set (the first frame takes it whole: a mix that is not yet whole shows the bind pose)
  const facing = new Facing(); // WARP: how far the legs are turned to the way they go, and whether they walk backwards
  const footFwd = new THREE.Vector3(0, 0, 1); // the way the feet point: ahead of the legs, turned a little on to where they go
  const footRight = new THREE.Vector3(1, 0, 0);
  const footAcross = new THREE.Vector3(1, 0, 0); // that of the foot being placed, as it is drawn
  let crouchW = 0;
  let airW = 0;
  let shoulderMid = NaN; // SQUARE: the middle the shoulders turn about (rad from the way they face)
  let airV = 0; // AIR: how fast airW changes (1/s)
  let overW = 0; // OVER_TUCK
  let fallW = 0; // FALL: how much they fall from a height
  const fallE = { w: 0, v: 0 }; // (its way there and back: settle)
  let fallT = 0; // FALL: its pedalling and waving (rad)
  const fallS = new THREE.Vector3(); // FALL: a shoulder
  const fallH = new THREE.Vector3(); // FALL: the hand's way out
  const fallP = new THREE.Vector3(); // FALL: its elbow's pole
  const [fallU, fallL] = [new THREE.Quaternion(), new THREE.Quaternion()]; // FALL: that arm as it was
  let lookYaw = 0;
  let lookPitch = 0;
  let flyW = 0;
  let deathW = 0;
  let wasDead = false;
  let begun = false; // posed before
  const fellAt = new THREE.Vector3(); // LETGO: where they stood as they went down (the world)
  let fall = 0; // the fastest fall of this time in the air (m/s, negative)
  let landT = -1; // s since landing hard
  let landDepth = 0;
  /** A hard landing (HARD_LAND): deeper and longer, a hand to the ground */
  let hardLand = false;
  let landLen = 0.36;
  /** s it takes the hips to come down as low as they go (HARD_LAND), and how far the hand is on its way to the ground */
  let landDown = 0.1;
  const plantE = { w: 0, v: 0 };
  let give = 0; // LAND: how far the knees give now (m), and how fast (m/s)
  let giveV = 0;
  let jumpWas = 0; // the horse's jump height a frame ago: going up or coming down
  // Leaning into a turn (rad, to the left) and into a start or a stop (rad, ahead)
  let bank = 0;
  let surge = 0;
  let bankV = 0; // how fast the lean changes (rad/s): LEAN's spring
  let surgeV = 0;
  let gainX = 0, gainZ = 0, goesX = NaN, goesZ = NaN; // LEAN: where their speed is gaining (m/s^2, world), the speed it is taken from
  let triesFor = 0; // LEAN: s they have been wanting on without getting there
  const coilE = { w: 0, v: 0 }; // COIL
  let tipX = 0, tipZ = 0, tipVX = 0, tipVZ = 0; // LEAN: how far over that way (rad, world), and how fast that changes
  let lockW = 0; // LOCK: how much the feet may hold their places (on foot, on the ground)
  const lockAt = { x: NaN, y: NaN, z: NaN }; // LOCK: where the figure was, posed last
  let lockSpeed = 0; // LOCK: the speed a frame ago (setting off: no standing step)
  let halt = false; // HALT: coming to a stand, or standing since
  let speedOf = 0; // HALT: the speed a frame ago
  let foldY = Infinity; // FOOTING: as high as a step takes an ankle (m in the world: `fold` under the hips, as they were drawn last)
  /** STAIRS: the treads along the way they go (net/stairs.ts), and how much of the stride keeps to them. */
  const stairs = new Stairs();
  const flight = new Stairs(); // MOVE: a flight of them where a recorded one would play
  const level = new Level(); // the height the hips hang from
  let hipGives = 0; // HALT: and how much lower than that, for a leg that is short
  let flatW = 1; // the ground is level under both feet, and has been for a moment (0..1)
  const hipLine = new Onward(1, ONWARD.hips, ONWARD.drops, ONWARD.far), hipTo = [0], hipWas = [0], hipWent = [0], hipBy = [0]; // ONWARD: that height itself, as they go: where it is to be, was and how fast it went
  let hipOff = false, hipRoot = NaN; // ONWARD: off the ground a picture ago, and how high the body was then
  let stairW = 0;
  let stairBob = 0; // how much of that the strides' own rise and fall goes by: eased, also as they stop (it dropped the hips 3 cm at once)
  let stairLow = 0;
  let stairStride = NaN; // the stride that makes whole treads (m), eased
  let stairOut = 0; // how much further ahead of the body the feet should land than the treads have them (m): the stride's phase makes it up
  let floorWas = NaN; // FOOTING: how high the figure stood a frame ago (m in the world; NaN: its feet were not on steps then)
  let kneeMost = Infinity; // FOOTING, crouched: as far down as the hips go after the feet before a knee is in the ground under it (m; under 0: up)
  const kneeAt = { x: NaN, z: NaN, yaw: 0 }; // FOOTING: where the figure was, and faced, when it last moved
  let kneeStill = 0; // FOOTING: how long it has been there, crouched (s)
  let idleW = 0; // IDLE: how still they stand
  const idleSeed = Math.random() * 10; // not all in step
  let glanceIn = IDLE.every[0] + Math.random() * (IDLE.every[1] - IDLE.every[0]);
  let glanceLeft = 0;
  let glanceYaw = 0;
  let noticeW = 0; // NOTICE: how much the head is turned to someone
  let reloadW = 0; // RELOAD: how much the reload pose shows
  const reloadS = { w: 0, v: 0 }, aimS = { w: 0, v: 0 }, crouchS = { w: 0, v: 0 }, lowS = { w: 0, v: 0 }, portS = { w: 0, v: 0 }, ropeS = { w: 0, v: 0 }, sitS = { w: 0, v: 0 }; // POSE, CARRY, PORT: the weights' state
  const flatFwd = new THREE.Vector3(), flatSide = new THREE.Vector3(); // the way they face and to their right, level
  const footToe = new THREE.Vector3(); // FOOTING: where a foot's toes are
  const footWay = new THREE.Vector3(); // FOOTING: the way they move, flat
  const treadMid = new THREE.Vector3();
  let wayWas = NaN; // STAIRS: which way that was a frame ago (a yaw), and how it bends (rad for each m)
  let wayBend = 0;
  let wayOff = 0; // how far to the left of where they face they go (rad)
  const wayAt = new THREE.Vector3(0, NaN, 0); // where they were a frame ago (y: which way they faced)
  let reloadR = 0; // RELOAD: how far it has got
  let throwT: number = THROW.time; // THROW: s since a throw began
  let actAt = -Infinity; // when a flinch, a throw or a kick last began (ms, performance.now)
  // KICK: s since it began, how hard, at a run, with which leg (LEFT -1, right 1), and what it asks of the figure now
  let kickT = Infinity, kickHard = 0, kickRuns = false, kickLeg = 1, kicked = false;
  const kickNow: Kick = { w: 0, ahead: 0, up: 0, toes: 0, lean: 0, turn: 0, sink: 0 };
  const kickWay = new THREE.Vector3(); // KICK: the way they look, flat
  const throwPts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; // THROW: on the gun, wound up, thrown, through, out to the side
  const throwPoles = throwPts.map(() => new THREE.Vector3()); // THROW: where the elbow points at each
  const throwF = new THREE.Vector3(); // THROW: ahead, flat
  const throwL = new THREE.Vector3(); // THROW: to the left, flat
  const elbowOff = [new THREE.Vector3(), new THREE.Vector3()] as const; // THROW, SIT: where each elbow was from its shoulder, in the last picture
  let elbowSeen = -1; // and when that was
  const wayPts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; // RELOAD: fore-end, well, pouch, well pushed
  let puff = 0; // PUFF: how out of breath
  let puffShown = 0; // PUFF: how much it shows
  let breath = 0; // PUFF: the breath's phase (rad)
  let noticing = false;
  let noticeT = 0; // NOTICE: s left looking at them, or away
  let noticeYaw = 0;
  let noticePitch = 0;
  let yawWas = NaN;
  let bendRate = 0; // LEAN: how fast the way they go turns, as it goes on (rad/s, to the left)
  let headingWas = NaN; // LEAN: the way they went last frame
  let swimW = 0; // SWIM: in the water out of their depth
  let swimIn = 0; // SWIM: what swimW follows, so that the body goes over and up again without a jerk
  let swimGo = 0; // SWIM: swimming along (0: treading water)
  let stroke = 0; // SWIM: where in the stroke, 0..1
  let lie = 0; // SWIM: how far the body lies forward now (rad)
  let ladW = 0; // LADDER: how much they hold on
  const ladE = { w: 0, v: 0 };
  let sitW = 0; // SIT: how much they sit on the slide
  let slideY = -Infinity; // SIT: how high the slide was under them (it ends over the ground),
  let seatY = 0; // and what they rise from as they get up
  let sat = false; // SIT: whether they sat in the last picture
  let wadeW = 0; // WADE: how much the hands keep out of the water
  let wadeLine = 0; // WADE: the water's height over their feet (m)
  let sitSlope = 0; // SIT: its slope where they last were (rad)
  let rollW = 0; // ROLL
  const rollHeld = [new THREE.Vector3(), new THREE.Vector3()]; // where the hands had the shins, in the chest's frame
  let swingW = 0; // SWING: 1 on a swing, 0 on the slide
  let swingKick = 0;
  let swingA = 0;
  let benchW = 0; // BENCH: 1 on a bench or a chair, 0 on the slide or a swing
  let benchK = 0; // BENCH: how far down onto it
  let benchTop = 0.46;
  let benchFeet: OnBench['feet'] = null;
  const benchWay = [0, 0]; // BENCH: how much bent forward, and back with the legs out
  let benchTo = -1; // BENCH: which of those now (-1 upright)
  let benchIn = BENCH.keep[0];
  let benchDesk: readonly [number, number, number?] | null = null; // DESK: the table before the seat
  let deskW = 0; // DESK: the arms on it
  let playW = 0; // PLAY: how much
  let playOf: AtPlay | null = null;
  let playStep = 0; // PLAY: the feet on their way to their places (0 to 1)
  const slopeFwd = new THREE.Vector3(); // SIT: ahead, down the slope
  const ladS = { up: 0, rung: 0.26, slant: 0.54, off: 0.3, rail: 0.34, grab: 0.38, top: 1.8, rails: false }; // LADDER: the last one held (for letting go)
  const bodyAx = new THREE.Vector3(); // SWIM: along the body to the head, in the world
  const bodyFr = new THREE.Vector3(); // SWIM: the body's front
  const armAx = new THREE.Vector3(); // SWIM: the stroke's ahead: the body's along treading, level and a little down swimming
  const armFr = new THREE.Vector3();
  const swimA = new THREE.Vector3();
  const swimB = new THREE.Vector3();
  const swimT = new THREE.Vector3();
  const leanQ = new THREE.Quaternion(), leanBack = new THREE.Quaternion(); // LEAN: how far the whole body is over (in the root's frame), and back up again (in the world)
  const swimQ = new THREE.Quaternion();
  const swimX = new THREE.Vector3(1, 0, 0);
  let distant = false;
  let close = false; // the finest mesh (HERO)
  let clock = 0;
  const turns = new PoseTurns();
  const ofBody = shape;
  let hanging: import('./looseGear').Loose | null = null; // what hangs on them goes along with a little weight: Medium and up
  turns.watch(figure);
  if (person) turns.watch(person);
  const q = new THREE.Quaternion();
  const rootQ = new THREE.Quaternion();
  const barrel = new THREE.Vector3();
  const side = new THREE.Vector3();
  const upAxis = new THREE.Vector3();
  const back = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const gunAt = new THREE.Vector3();
  const v = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const target = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const gripFrame = new THREE.Quaternion();
  const gripOffsets = [new THREE.Vector3(), new THREE.Vector3()];
  const shoulders = [new THREE.Vector3(), new THREE.Vector3()];
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const seatFwd = new THREE.Vector3();
  const seatRight = new THREE.Vector3();
  const seatUp = new THREE.Vector3();

  // On a horse: how far the seat is in a half seat (the gallop) and in the fold over a jump, for the hands.
  let seatGallop = 0;
  let seatAir = 0;
  /**
   * The seat on a horse (`w`: how far into the saddle): the pelvis goes with the saddle's roll and half its pitch, and a
   * walk swings it; the hip joints sit just over the saddle's deepest point (SEAT_HIP over the root, see net/avatars.ts),
   * rising out of it on one beat of each stride at the trot, held just off it at the gallop (the knees taking the
   * horse's bounce), and up and back over a jump. The back stays over the hips against the roll. Returns how far it
   * leans forward (rad).
   */
  const seatOnHorse = (h: RiderFeel, w: number): number => {
    const rising = h.jump > jumpWas + 1e-4;
    jumpWas = h.jump;
    seatAir = h.fold ?? smooth(0.05, 0.35, h.jump) * (rising ? 1 : 0.6); // folded on the way up and over, opening to land
    seatGallop = h.gallop;
    const post = h.trot * (1 - h.gallop) * Math.max(0, Math.sin(h.gait)) ** 1.5; // a rising trot: up one beat a stride
    const up = RIDE.hipUp + RIDE.post * post + h.gallop * (0.035 - 0.5 * h.bounce) + 0.06 * seatAir;
    const back = RIDE.hipBack + 0.05 * h.gallop + 0.08 * seatAir;
    const swing = (1 - h.trot - h.gallop) * Math.min(1, Math.abs(h.speed) / 1.2) * Math.sin(h.gait) * 0.06;
    rotateWorld(hips, fwd, h.roll * 0.8 * w);
    rotateWorld(hips, UP, swing * w);
    rotateWorld(hips, right, -h.pitch * 0.5 * w);
    hips.updateMatrixWorld(true);
    worldPos(root, v).addScaledVector(UP, SEAT_HIP + up).addScaledVector(fwd, -back);
    worldPos(legs[0].upper, _c).add(worldPos(legs[1].upper, _d)).multiplyScalar(0.5);
    v.sub(_c).multiplyScalar(w);
    worldPos(hips, _c).add(v);
    hips.position.copy(hips.parent!.worldToLocal(_c));
    hips.updateMatrixWorld(true);
    rotateWorld(spine[0], fwd, -h.roll * 0.6 * w);
    const L = RIDE.lean;
    return w * (h.own?.lean ?? L.halt + h.trot * L.trot + post * L.post + h.gallop * L.gallop + seatAir * L.jump);
  };
  /** Into `rope`: a hand flat on its thigh, `far` of the way to the knee (BENCH, LAP), in a seat with this up and right; returns the knee. */
  const onThigh = (s: number, far: number, up: THREE.Vector3, side: THREE.Vector3): THREE.Vector3 => {
    const l = legs.find((e) => e.sign === s)!;
    const hip = worldPos(l.upper, swimA);
    const knee = worldPos(l.lower, swimB);
    rope.at.copy(hip).lerp(knee, far).addScaledVector(up, BENCH.over);
    rope.along.copy(knee).sub(hip).normalize().addScaledVector(side, -s * 0.28);
    rope.palm.copy(up).multiplyScalar(-1).addScaledVector(side, s * BENCH.roll);
    return knee;
  };
  /** A hand on the reins: low in front of the saddle's pommel, further up the neck at the gallop and over a jump (`s`: -1 left, 1 right). */
  let onto: RiderFeel | null = null; // the horse under them, this frame
  const rein = newBar();
  const toReins = (arm: (typeof armList)[number], s: number, w: number, one = false, has = w) => {
    worldPos(arm.wrist, v);
    worldPos(root, rein.at).addScaledVector(UP, SEAT_HIP + REINS.up - 0.03 * seatGallop).addScaledVector(fwd, REINS.ahead + 0.08 * seatGallop + 0.12 * seatAir + REINS.give * (onto?.nod ?? 0));
    rein.at.addScaledVector(right, s * (one ? REINS.one : REINS.apart));
    if (onto?.own) rein.at.addScaledVector(fwd, onto.own.ahead).addScaledVector(UP, onto.own.up).addScaledVector(right, s * onto.own.apart);
    if (onto?.behind) worldPos(root, rein.at).addScaledVector(UP, SEAT_HIP + REINS.behind[1]).addScaledVector(fwd, REINS.behind[0]).addScaledVector(right, s * REINS.behind[2]);
    rein.along.copy(fwd).multiplyScalar(REINS.along[2]).addScaledVector(UP, REINS.along[1]).addScaledVector(right, -s * REINS.along[0]);
    rein.palm.copy(right).multiplyScalar(-s).addScaledVector(UP, -REINS.tops);
    t.grip.onBar(s < 0 ? 'left' : 'right', rein, target, barTurn, REINS.out);
    const holds = onto?.pommel ? onto.holds ?? 0 : 0;
    if (holds) target.lerp(_c.copy(onto!.pommel!).addScaledVector(right, s * 0.07), holds); // getting on or off: on the saddle
    target.lerp(v, 1 - w);
    if (onto?.own) fromBelow(arm, target, onto.own, UP);
    worldPos(arm.upper, pole).addScaledVector(UP, -0.5).addScaledVector(right, s * (onto?.own ? 0.4 : 0.25)).addScaledVector(fwd, -0.2);
    reach(arm.upper, arm.lower, arm.wrist, target, pole);
    barFree.copy(arm.wrist.quaternion);
    alignHand(arm.wrist, barTurn, noTurn);
    arm.wrist.quaternion.slerp(barFree, 1 - w * (1 - holds));
    const held = onto?.reins;
    if (!held || has < 0.95) return;
    // Say where the rein is, in the hand as it came to be (a short arm stops before).
    rein.at.add(worldPos(arm.wrist, _c)).sub(target);
    rein.palm.crossVectors(rein.along, rein.palm).multiplyScalar(s < 0 ? -1 : 1).normalize();
    for (const i of one ? [0, 1] : [s < 0 ? 0 : 1]) {
      held.at[i].copy(rein.at).addScaledVector(right, one ? (i ? 0.008 : -0.008) : 0);
      held.up[i].copy(rein.palm);
    }
    held.one = one;
    held.said = one ? 3 : held.said | (s < 0 ? 1 : 2);
  };

  const body: Body = {
    root,
    hits: [hitHead, hitBody],
    shared: true,
    footfall: false,
    crouched: 0,
    flash() {
      sinceShot = 0;
      const low = lowW > 0.05;
      if (low) handOver.start(SHOT_UP), (lowWas = lowW), (freeWas = freeNow);
      lowW = lowS.w = lowS.v = 0; // up at once to fire (SHOT_UP)
      flashTime = 0.06;
      if (!shownGun) return null;
      for (const [w, g] of guns) if (g === shownGun) recoil.shot(w, 1 - 0.4 * crouchW); // braced on a knee, the body gives less
      const f = shownGun.userData.flash as ReturnType<typeof muzzleFlash>;
      f.fire();
      const at = f.getWorldPosition(new THREE.Vector3());
      if (!low) return at;
      // SHOT_UP: up in a moment, and there the smoke belongs.
      const out = shownGun === guns.get('bazooka') ? 0.27 : shownGun === guns.get('pistol') ? 0.5 : (shownGun.userData.bounds as THREE.Box3).max.z + BUTT;
      return worldPos(arms.r.upper, at).add(new THREE.Vector3(0, 0, -out - f.position.length()).applyAxisAngle(swimX, aimPitch).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())));
    },
    muzzle: () => (shownGun ? (shownGun.userData.flash as THREE.Object3D).getWorldPosition(new THREE.Vector3()) : null),
    gun: () => shownGun,
    see(share) {
      for (const s of screens) s.value = share;
      if (shownGun) shownGun.visible = share > 0.6 && !shownGun.userData.away; // the guns' and caps' materials are everyone's: they go at once
      if (peak) peak.visible = share > 0.6;
    },
    get stride() {
      return { phase, go: goEase, last: goLast, run: gait.run, held: lockW, yaw: legYaw, way: facing, back: backW, duck: crouchW, low: lowW, one: oneHand, port: portS.w, settle: settling && settling.w > 0 ? settling : null, made, move: mover && mover.share > 0 ? { mover, plays: playing, at: rootWas, own: legOwn, off: legOff, drew: legs.map((l) => l.drew), drewIn } : null };
    },
    goesOn({ stride: s }) {
      if (!s) return;
      ({ phase, go: goEase, last: goLast, run: gait.run, held: lockW, yaw: legYaw, back: backW } = s);
      Object.assign(facing, s.way);
      crouchW = crouchS.w = s.duck;
      lowW = lowS.w = legLow = s.low;
      portS.w = s.port;
      oneHand = s.one;
      if (s.made !== made) return; // (a man's bones or a woman's)
      if (s.settle) settling = s.settle; // SETTLE: it brakes on
      if (!s.move) return;
      // MOVE: in the middle of one, or just out of it: it goes on with that.
      (mover = s.move.mover), (playing = s.move.plays), (drawnFor = 2), (drewIn = s.move.drewIn), rootWas.copy(s.move.at);
      (legOwn = s.move.own), (legOff = s.move.off);
      legs.forEach((l, i) => l.drew.forEach((m, j) => m.copy(s.move!.drew[i][j])));
    },
    afresh() {
      lockAt.x = lockAt.z = NaN;
      // What began a while ago, or was under way when it was last posed, is over: a throw through your own eyes was played
      // once you were filmed again. (Not what has just begun: hit for the last time, it is seen from outside from then on.)
      if (performance.now() - actAt < 200) return;
      throwT = THROW.time;
      kickT = Infinity;
      flinch?.stop();
      jolt = new Jolt();
    },
    limbs() {
      const ahead = new THREE.Vector3(0, 0, -1).transformDirection(root.matrixWorld);
      const ball = (s: number) => {
        const l = legs.find((o) => o.sign === s)!;
        return worldPos(l.foot, new THREE.Vector3()).addScaledVector(ahead, l.ball).addScaledVector(UP, -l.rest);
      };
      return { feet: [ball(-1), ball(1)], hands: [worldPos(arms.l.wrist, new THREE.Vector3()), worldPos(arms.r.wrist, new THREE.Vector3())] };
    },
    land(depth, time) {
      landT = 0;
      hardLand = false;
      landLen = time;
      landDepth = depth;
    },
    wind(strength) {
      const w = (paint.userData.figWind ??= { value: new THREE.Vector2() }).value as THREE.Vector2;
      w.set(strength, strength > 0 ? (performance.now() / 1000) % 1000 : 0);
    },
    flinch(by) {
      actAt = performance.now();
      flinch?.reset().setEffectiveWeight(by ? 0.3 : 0.9).play(); // the rest of it is the jolt's
      if (by) jolt.take(root, by, 1 - 0.25 * crouchW);
    },
    throwNade() {
      throwT = 0;
      actAt = performance.now();
    },
    kickBall(hard) {
      kickT = 0;
      kickHard = hard;
      actAt = performance.now();
    },
    dispose() {
      paint.map!.dispose(); // the baked pictures stay: every figure shares them
      (person?.material as THREE.Material | undefined)?.dispose();
      paint.dispose();
      paints.delete(paint);
      // Each clone's own skeleton: its bone texture on the graphics chip goes with it.
      const skeletons = new Set<THREE.Skeleton>();
      model.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((o as THREE.SkinnedMesh).skeleton);
      });
      for (const s of skeletons) s.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
    animate(dtFrame, p) {
      body.footfall = false;
      if (gear && !lowDetail) (hanging ??= new gear.Loose(figure, person, ofBody)).passed += dtFrame;
      // Far away, or out of the picture: not for every picture (net/poseTurns.ts).
      const passed = turns.next(dtFrame, p.far, !!p.waits, p.alive === wasDead || flashTime > 0);
      if (passed < 0) return;
      // Two pictures at one moment: as good as no time. (Never none: 0 / 0 is no number, and each pose goes on from the last.
      // One such picture on a stair and 49 of the 54 bones had no place for as long as the figure was there.)
      const dt = passed || 1e-3;
      const near = p.far <= FAR;
      clock += dt;
      const k = (rate: number) => 1 - Math.exp(-dt * rate);
      const alive = p.alive;
      const edge = lowDetail ? FAR_FROM.low : FAR_FROM.full;
      distant = p.far > (distant ? edge * 0.9 : edge);
      const shape = (p.seat !== null && p.car) || p.chute ? t.seated : t; // no pack between the back and a seat, or under a parachute's
      close = !lowDetail && !!shape.hero && p.far < (close ? HERO * 1.1 : HERO);
      figure.geometry = distant ? shape.far : close ? shape.hero! : shape.near;
      if (person) {
        figure.visible = lowDetail;
        person.visible = !lowDetail;
        person.geometry = p.far > HERO ? dress!.of.mid : dress!.of.near;
      }
      const riding = p.seat !== null && alive;
      const flying = p.flying && alive && !riding;
      const swimming = !!p.swim && alive && !flying && !riding;
      if (hanging) {
        hanging.free = alive && !swimming && !(riding && p.car);
        hanging.sits = riding;
      }
      swimIn += ((swimming ? 1 : 0) - swimIn) * k(swimming ? 9 : SWIM.stands);
      swimW += (swimIn - swimW) * k(swimming ? 9 : SWIM.stands);
      swimGo += ((swimming ? smooth(0.15, 0.6, p.speed) : 0) - swimGo) * k(3);
      if (swimW > 0.001) stroke = (stroke + dt * (swimGo > 0.3 ? SWIM.rate[0] + SWIM.rate[1] * p.speed : SWIM.scull)) % 1;
      const lad = alive && !flying && !riding ? p.ladder ?? null : null;
      const sit = alive && !flying && !riding && p.slide?.bench?.feet !== null ? p.slide ?? null : null; // walking to a bench: on their feet
      const deep = alive && !flying && !riding && !p.swim ? smooth(WADE.from, WADE.full, p.wade ?? 0) : 0;
      wadeW += (deep - wadeW) * k(6);
      if (deep > 0) wadeLine = p.wade ?? 0;
      const wet = swimming ? Infinity : p.wade ?? 0; // how deep they stand (m)
      const slid = !swingW && !benchW; // the slide, or getting up off it
      if (sit?.bench || !(sit || sat || slid)) (sitW += ((sit ? 1 : 0) - sitW) * k(SIT.up)), (sitS.w = sitW), (sitS.v = 0); // (BENCH has its own way down)
      else sitW = settle(sitS, sit || (sat && !slid) ? 1 : 0, sit || !slid ? SITS : SIT.up, dt); // (off a swing a picture longer than they sit: their feet's place goes down under them from the next one on, player.ts UNFOLD)
      sat = !!sit;
      const onSeat = !!sit && !sit.bench; // a swing's, or the slide
      const ropeW = settle(ropeS, sit?.swing ? 1 : 0, SWING.lets, dt);
      const round = Math.abs(p.flip ?? 0) / (Math.PI * 2);
      const over = round - Math.floor(round);
      const rollWant = alive && !riding && !flying && round > 0 ? smooth(ROLL.in[0], ROLL.in[1], over) * (1 - smooth(ROLL.out[0], ROLL.out[1], over)) : 0;
      rollW += (rollWant - rollW) * k(18);
      if (benchW) {
        // BENCH: another way of sitting now and then; upright again to get up.
        benchIn -= dt;
        if (!sit || benchK < 0.999) [benchTo, benchIn] = [-1, BENCH.keep[0] + Math.random() * 4];
        else if (benchIn <= 0) {
          const any = Math.random();
          benchTo = benchTo >= 0 || any < 0.2 ? -1 : any < 0.62 ? 0 : 1;
          benchIn = BENCH.keep[0] + Math.random() * (BENCH.keep[1] - BENCH.keep[0]);
        }
        if (benchDesk && benchTo === 0) benchTo = -1; // not between the knees: under the table
        for (const i of [0, 1]) benchWay[i] += ((benchTo === i ? 1 : 0) - benchWay[i]) * k(benchK < 0.999 ? 9 : BENCH.ease);
      }
      deskW += ((sit?.bench && benchDesk && benchK > 0.9 ? 1 : 0) - deskW) * k(sit?.bench && benchK > 0.9 ? DESK.ease : 12);
      const play = alive && !flying && !riding && !sit && !lad ? p.play ?? null : null;
      if (play) playOf = play;
      wear((alive && (p.bike ?? (team ? null : p.horse))?.helmet) || null); // (on a horse in a team game: the team's own helmet, in its colour)
      const headless = p.headless || play?.hidden === 'head' || (alive && p.hold?.eyes) ? 0.001 : 1;
      const armsNow = p.arms?.long ?? 1;
      if (armsMoved) armList.forEach((arm, i) => arm.upper.position.copy(armsAt[i]));
      armsMoved = false;
      if (armsLong !== armsNow) for (const arm of armList) arm.upper.scale.setScalar(armsNow), arm.wrist.scale.setScalar(1 / armsNow); // the hands stay as large
      armsLong = armsNow;
      if (neck.scale.x !== headless) neck.scale.setScalar(headless); // PLAY: seen from its own eyes; from the collar up, or a stretched chin stays behind
      playW += ((play ? 1 : 0) - playW) * k(PLAY.ease);
      playStep = Math.max(0, Math.min(1, playStep + (play?.feet ? dt : -dt) / PLAY.step));
      if (sit) {
        sitSlope = sit.slope;
        swingW = sit.swing ? 1 : 0;
        benchW = sit.bench ? 1 : 0;
        if (sit.bench) [benchK, benchTop, benchFeet, benchDesk] = [sit.bench.k, sit.bench.top, sit.bench.feet, sit.bench.desk ?? null];
        if (sit.swing) [swingKick, swingA] = [sit.swing.kick, sit.swing.a];
      }
      ladW = settle(ladE, lad ? lad.hold : 0, LADDER.takes, dt);
      if (lad) Object.assign(ladS, { up: lad.up, rung: lad.rung, slant: lad.slant, off: lad.off, rail: lad.rail, grab: lad.grab, top: lad.top, rails: !!lad.rails });
      const onLegs = alive && !flying && !riding && !swimming && !lad && !sit;
      // (Going up past the edge of a higher tread, a centimetre over it, they are not down on it.)
      const inAir = onLegs && (p.air > 0.2 || (p.air > 0.06 && Math.abs(p.vy) > 1.5) || (airLast && p.air > 0 && p.vy > LEAP.vy));
      const hops = onLegs && p.air > 0.04 && p.vy > LEAP.vy; // from the first picture off the ground
      const wasInAir = airW > 0.5;
      crouchW = settle(crouchS, p.crouch && alive && !riding && !sit ? 1 : 0, POSE.ease, dt); // on the slide they sit (SIT), not crouch
      for (let left = dt, K = inAir ? AIR.up : AIR.down; left > 1e-6; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        airV += (K * K * ((inAir ? 1 : 0) - airW) - 2 * K * airV) * h;
        airW = Math.min(1, Math.max(0, airW + airV * h));
      }
      flyW += ((flying ? 1 : 0) - flyW) * k(5);
      // A new figure begins as its first pose has it. It began with a gun in its hands whatever the pose: without one,
      // its first frame stood in the gun's stance (the left foot 28 cm ahead of the right) and the feet held their place
      // from there (LOCK), under a figure standing at ease (Yoshi, 19 Dec 2026, of the character screen: "wtf these legs?").
      if (Number.isNaN(armedW)) armedW = p.armed ? 1 : 0;
      armedW += ((p.armed ? 1 : 0) - armedW) * k(8);
      aimW = settle(aimS, p.aim && p.armed && alive ? 1 : 0, POSE.ease, dt);
      upW += ((p.handsUp && alive && !riding ? 1 : 0) - upW) * k(8);
      if (inAir || (wasInAir && p.air > 0.01)) fall = Math.min(fall, p.vy);
      else {
        // Down from a jump or a fall: the knees take it, deeper the harder it was.
        if (wasInAir && !swimming) {
          if (hardLand && landT >= 0 && landT < landDown) {
            // (Past the edge of a tread on the way down: they are going down in the knees already.)
          } else if (fall < -HARD_LAND.from) {
            landT = -dt / 2; // they came down somewhere in this picture
            hardLand = true;
            landLen = HARD_LAND.time;
            landDepth = Math.min(HARD_LAND.most, 0.25 + (-fall - HARD_LAND.from) * 0.03);
            landDown = (2 * landDepth) / -fall; // from the speed they fell at to none
          } else if (fall < -LAND.from) giveV = Math.max(giveV, -fall * LAND.share * (1 - LAND.aim * aimW));
        }
        fall = 0;
      }
      const coilW = settle(coilE, p.coil && onLegs ? 1 : 0, p.coil ? COIL.ease : COIL.up, dt);
      const falling = inAir ? smooth(-FALL.from, -FALL.full, -p.vy) : 0;
      fallW = settle(fallE, falling, inAir ? FALL.up : FALL.down, dt);
      fallT = fallW > 0.01 ? fallT + dt * FALL.rate : 0;
      for (let left = dt; left > 1e-6; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        giveV -= (LAND.ease * LAND.ease * give + 2 * LAND.ease * giveV) * h;
        give = Math.max(0, give + giveV * h);
      }
      if (landT > -1) landT = landT + dt > landLen ? -1 : landT + dt;
      // Rolling out of it (net/landRoll.ts): no hand planted; the hips go on down a little and come up again.
      if (round > 0 && landT >= 0) (give = landDepth * (1 - Math.max(0, 1 - landT / landDown) ** 2)), (giveV = Math.max(0, ((2 * landDepth) / landDown) * (1 - landT / landDown))), (landT = -1);
      // Hard: on down at the speed of the fall (landDown), up again slowly; else a quick dip and back.
      const dip = landT < 0 ? give : hardLand ? landDepth * (landT < landDown ? 1 - (1 - landT / landDown) ** 2 : 1 - smooth(landDown, landLen, landT)) : landDepth * Math.sin(Math.PI * Math.pow(landT / landLen, 0.65));
      const plantW = settle(plantE, hardLand && landT >= 0 && alive && !riding ? dip / landDepth : 0, HARD_LAND.hand, dt); // after the body, not before it
      /** An arm `w` of the way from how it is to its wrist at `to`, its elbow towards `by`: turned there, so no elbow flips over on the way. */
      const armTo = (arm: { upper: THREE.Object3D; lower: THREE.Object3D; wrist: THREE.Object3D }, to: THREE.Vector3, by: THREE.Vector3, w: number) => {
        fallU.copy(arm.upper.quaternion);
        fallL.copy(arm.lower.quaternion);
        reach(arm.upper, arm.lower, arm.wrist, to, by);
        arm.upper.quaternion.slerp(fallU, 1 - w);
        arm.lower.quaternion.slerp(fallL, 1 - w);
        arm.upper.updateMatrixWorld(true);
      };
      /** Landing hard: the left hand to the ground ahead and to the side, as the knees take it (after any gun's hold). */
      const plantHand = () => {
        if (plantW <= 0.01 || !arms.l.upper || !arms.l.lower || !arms.l.wrist) return;
        target.copy(worldPos(hips!, v)).addScaledVector(fwd, 0.38).addScaledVector(right, -0.34);
        target.y = root.matrixWorld.elements[13] + 0.06;
        pole.copy(worldPos(arms.l.upper, v)).addScaledVector(right, -0.4).addScaledVector(fwd, -0.2);
        armTo(arms.l as Parameters<typeof armTo>[0], target, pole, plantW);
      };
      // The last of the pose: the hand down on a hard landing, then LETGO.
      const plant = () => {
        plantHand();
        if (alive !== letAlive) (letAlive = alive), (letT = 0); // dying, or back: from the pose of the frame before
        if (letT < LETGO.time) {
          letT += dt;
          const w = 1 - smooth(0, LETGO.time, letT);
          for (let i = 0; i < letBones.length; i++) letBones[i].quaternion.slerp(letSnap[i], w);
        } else for (let i = 0; i < letBones.length; i++) letSnap[i].copy(letBones[i].quaternion);
        if (playW > 0.01) playOf?.body?.(root, playW); // PLAY: all of it moves by itself (a dance)
      };

      // Dying: the fall plays from its start and takes over in a sixth of a second.
      if (!alive && !wasDead) death.reset().play(), root.getWorldPosition(fellAt);
      // Down already as the figure is first seen (made again for another team, or you joined just now): it lies there, the fall is over.
      if (!alive && !begun) (death.time = death.getClip().duration), (deathW = 1);
      begun = true;
      const anew = alive && wasDead && root.getWorldPosition(v).distanceTo(fellAt) > LETGO.near;
      wasDead = !alive;
      deathW = anew ? 0 : Math.min(1, Math.max(0, deathW + (alive ? -dt / 0.2 : dt / 0.16)));
      if (anew) (letAlive = true), (letT = LETGO.time), (legYaw = yawWas = p.yaw);

      // Where the legs face: where they look while moving; standing, the upper body turns first
      // and the legs step round when the twist gets large. On a horse, the horse's way.
      if (Number.isNaN(legYaw)) legYaw = p.yaw;
      // The way they go, in the world.
      const vx = -p.forward * Math.sin(p.yaw) + p.side * Math.cos(p.yaw);
      const vz = -p.forward * Math.cos(p.yaw) - p.side * Math.sin(p.yaw);
      if (!alive || riding || flying) pulls.afresh();
      else {
        root.getWorldQuaternion(rootQ); // the way the figure faces, not where they look (p.yaw): standing it stays as the camera turns
        pulls.step(dt, vx, vz, p.air > 0.02 ? p.vy : 0, Math.atan2(2 * (rootQ.x * rootQ.z + rootQ.w * rootQ.y), 1 - 2 * (rootQ.x * rootQ.x + rootQ.y * rootQ.y)));
      }
      // PIVOT: turning round on the run, over one foot; the strides go on as at the pace they had.
      const rounding = pivot.step(dt, { vx, vz, yaw: p.yaw, phase, free: ikLegs && alive && !flying && !riding && !inAir && !swimming && !lad && !sit && !!p.look && crouchW < 0.3 && near && !mover?.m, stops: !!p.rest });
      // MOVE: the same as a person did it, when their recordings are in (net/moves.ts).
      if (real && !lowDetail && real.moves() && near) {
        root.getWorldPosition(v);
        // (How fast: from where they were a picture ago. As told, their speed comes after them by a moment.)
        const seen = Math.hypot(v.x - rootWas.x, v.z - rootWas.z) < LOCK.leap + LOCK.fast * dt;
        if (!seen) mover?.stop(); // (put elsewhere)
        const goes = { x: v.x, z: v.z, vx: seen && dt > 0 ? (v.x - rootWas.x) / dt : vx, vz: seen && dt > 0 ? (v.z - rootWas.z) / dt : vz, free: seen && drawnFor > 1 && ikLegs && alive && !flying && !riding && !inAir && !swimming && !lad && !sit && !play && !!p.look && crouchW < 0.3 && stairW < 0.05 && lockW > 0.5, wish: p.wish, next: p.wish ? null : p.next };
        const high = v.y, onFlight = (x: number, z: number): boolean => !!p.ground && (flight.look(goes.x, goes.z, x, z, high, real!.MOVE.stairs, p.ground), flight.going > 0);
        if (mover?.on && onFlight(-Math.sin(mover.to), -Math.cos(mover.to))) goes.free = false;
        // Yours at once, by the keys; another's as soon as it shows: in what is known of them a moment ahead of where they are drawn, or else as they are drawn.
        goingFor = p.speed < LOCK.still ? 0 : goingFor + dt;
        const { next } = p, sees = !p.wish && next ? real.seesBack(goes.vx, goes.vz, p.yaw, next, p.speed) : 0;
        const back = p.wish ? real.turnsBack(goes.vx, goes.vz, p.wish) : !!sees || rounding;
        const off = p.wish ? goEase < 0.4 && real.setsOff(goes.vx, goes.vz, p.wish) : !!next && goingFor < real.MOVE.under && real.seesOff(goes.vx, goes.vz, next);
        if (goes.free && !mover?.on && (back || off)) {
          mover ??= new real.Mover(real.moves()!);
          const [x, z] = p.wish ? [p.wish.x, p.wish.z] : off ? [next!.x, next!.z] : sees ? [-goes.vx, -goes.vz] : [pivot.x, pivot.z], far = Math.hypot(x, z), speed = -(goes.vx * x + goes.vz * z) / far;
          // On the foot that comes down next, and round to that side; another, the way they are seen to turn.
          // Setting off, the foot ahead pushes and the other swings past it; to the side, the one behind.
          const ahead = (legs[0].target.x - legs[1].target.x) * x + (legs[0].target.z - legs[1].target.z) * z > 0 ? -1 : 1, across = Math.abs(wrap(Math.atan2(-x, -z) - legYaw)) > 0.7;
          // (Another's is under way as that shows: the foot that stands pushes, or the one behind.)
          const lone = p.wish || goEase < 0.15 ? 0 : legs[0].held === legs[1].held ? -ahead : legs[0].held ? -1 : 1;
          const m = off ? mover.file.pick('start', made, lone || (across ? -ahead : ahead), p.wish ? far : 0) : mover.file.pick('round', made, p.wish ? (phase < 0.5 ? 1 : -1) : sees || pivot.round, Math.max(speed, rounding ? pivot.pace / PIVOT.pace : 0));
          const pace = Math.max(1e-3, Math.hypot(goes.vx, goes.vz));
          if (m && !onFlight(x / far, z / far) && (off || !onFlight(goes.vx / pace, goes.vz / pace))) {
            mover.begin(m, x / far, z / far, goes, legYaw, legSpin, [drawnFoot(legs[0]), drawnFoot(legs[1])], drewIn);
            pivot.stop();
            for (const l of legs) l.strays.clear(), l.nods.clear(), l.spins.clear(), (l.cut = l.spun = false), (l.spin = l.tilts = l.heel = 0); // (from where they are drawn, a heel that was up as well: that it does itself)
          }
        }
        mover?.step(dt, goes);
        rootWas.copy(v);
        // Another's stop shows as they brake, and with it where they will stand.
        // (Not one who turns round: on a stair no recorded turn takes over, and they stood still halfway.)
        if (next && p.rest === undefined && !sees) (brakes ??= new real.Brakes()).step(dt, goes, next, !!p.aim, p.speed, wrap(next.yaw - p.yaw));
        else if (brakes) brakes.at = null; // (also when nothing more is known of what they do next)
      } else {
        mover?.stop(), (rootWas.x = NaN);
        if (brakes) brakes.at = null;
      }
      const rest = brakes?.at ?? p.rest;
      const moveW = mover?.share ?? 0, played = playing; // how much of the body is in it
      playing = !!mover?.on; // (its feet go by it whole)
      if (played && !playing) for (const l of legs) l.cut = l.spun = true;
      const comesRound = pivot.on || playing; // turning round on the run, one way or the other
      pivotPace = pivot.on ? pivot.pace : playing ? 0 : Math.max(0, pivotPace - PIVOT.eases * dt); // (also when they stop: gone at once, the hips hopped 5 cm)
      const pace = Math.max(p.speed, playing && mover!.m!.kind === 'round' ? LOCK.going + 1 : pivotPace);
      const roundW = Math.max(pivot.weight, moveW);
      const moving = !alive || flying || riding ? 0 : smooth(0.1, 0.2, pace);
      const halted = halt; // a frame ago
      halt = (rest === undefined ? p.speed < LOCK.still && p.speed < speedOf + 0.02 : !!rest) && ikLegs && lockW > 0.5 && alive && !flying && !riding && !inAir && !swimming && !lad && !sit && !comesRound && crouchW < 0.3 && near;
      speedOf = p.speed;
      // SETTLE: coming to a stand from a run, the body brakes and settles as a person's does, over its own feet.
      if (real && !lowDetail && real.moves() && near) {
        const left = halt && rest ? Math.hypot(rest.x - root.getWorldPosition(v).x, rest.z - v.z) : 0;
        // (Not on a flight of stairs: its second foot sets off before it is known to a few centimetres where they will stand, and came down with its toes in a riser.)
        const onFlight = (): boolean => !!p.ground && (flight.look(v.x, v.z, vx / p.speed, vz / p.speed, v.y, real!.MOVE.stairs, p.ground), flight.going > 0);
        if (halt && !halted && rest && !play && p.speed > real.SETTLE.from && Math.abs(wrap(Math.atan2(-vx, -vz) - legYaw)) < real.SETTLE.aside && !onFlight()) {
          settling ??= new real.Settle(real.moves()!);
          const m = settling.file.pick('stop', made, phase < 0.5 ? 1 : -1, p.speed); // on the foot that comes down next
          if (m && settling.w < 0.05) settling.begin(m, left, p.speed); // (else it goes on with the one it was in)
        }
        settling?.step(dt, left, p.speed, halt);
      } else settling?.stop();
      const settleW = settling?.w ?? 0, bodyW = 1 - (1 - moveW) * (1 - settleW); // how much of the body, but for the legs, is a person's
      let turned = 0;
      if (alive && moveW > 0 && !playing) legYaw = legOwn; // MOVE: on its way out: their own way goes on under it
      if (riding) legYaw = p.seat!;
      else if (alive) {
        // WARP: on the ground, the legs turned towards the way they go (the yaw grows to the left).
        const turning = Number.isNaN(yawWas) ? 0 : Math.abs(wrap(p.yaw - yawWas)) / Math.max(dt, 1e-3);
        const goes = Math.hypot(p.forward, p.side) > FACE.from && !comesRound;
        const walks = moving > 0.3 && !halt;
        if (walks && flyW < 0.5 && airW < 0.5 && goes) facing.step(dt, Math.atan2(p.side, p.forward), turning < WARP.turning);
        else facing.rest(dt, comesRound || flyW >= 0.5 ? 0 : walks || airW > 0.5 ? facing.turn : wrap(p.yaw - legYaw));
        const tw = wrap(p.yaw - (walks || airW > 0.5 ? facing.turn : 0) - legYaw);
        whirls = moveW > 0 || (whirls && Math.abs(tw) > 0.15);
        const by = tw * k(pivot.on ? ROUND.legs : 10), most = whirls && real ? real.MOVE.turns * dt : Infinity; // MOVE
        if (walks || flyW > 0.5 || airW > 0.5) legYaw += Math.max(-most, Math.min(most, by));
        else {
          if (Math.abs(tw) > (halt && goEase > 0 ? HALT.turn : TWIST)) stepping = true;
          if (stepping) {
            turned = Math.sign(tw) * Math.min(Math.abs(tw), dt * 4.5);
            legYaw += turned;
            if (Math.abs(tw) < 0.12) stepping = false;
          }
        }
        const left = wrap(p.yaw - legYaw);
        if (Math.abs(left) > MAX_TWIST) legYaw = p.yaw - Math.sign(left) * MAX_TWIST;
        if (playing) {
          // MOVE: as that person faced.
          legOff = 0;
          legOwn = legYaw = wrap(mover!.yaw);
        } else if (moveW > 0) {
          // (How far that is off their own way now, on from what it was: past half way round it doesn't go the other way about.)
          legOwn = legYaw;
          legOff += wrap(legOwn - mover!.yaw - legOff);
          legYaw = wrap(legOwn - legOff * mover!.w);
        }
        if (whirls && !playing) {
          // (All of it together no faster than that either: the rest comes later.)
          const turns = wrap(legYaw - legWas), past = turns - Math.max(-most, Math.min(most, turns));
          if (past) (legYaw = wrap(legYaw - past)), (legOwn = wrap(legOwn - past));
        }
      }
      body.turns = playing ? legYaw : null;
      legSpin = dt > 0 && !Number.isNaN(legWas) ? wrap(legYaw - legWas) / dt : 0;
      legWas = legYaw;
      const twist = wrap(p.yaw - legYaw) * (1 - deathW);
      // MOVE: it is the turn they had as it began that goes, and the one they will have as it is over that comes: on its way the legs may face right behind them.
      if (playing) (upAt[0] = turnedUp), upOn.from(upAt, upGo);
      else {
        upTo[0] = moveW > 0 ? wrap(p.yaw - legOwn) * (1 - deathW) : twist;
        if (played) (upAt[0] = upTo[0] + wrap(turnedUp - upTo[0])), upOn.cut(dt, upTo, upAt, upGo); // (broken off early, that turn shows already: it goes on from there)
        else upOn.step(dt, upTo);
        turnedUp = upTo[0] + upOn.off[0];
      }
      // The whole body leans into a turn taken at speed, ahead as it sets off and back as it stops.
      const onFoot = alive && !flying && !riding && !inAir;
      // Into a bend by how fast the way they go turns (the path's curve), not the way they face: turning round, the
      // figure swings to face the other way while the body brakes and sets off along a line, and banked hard as if in a
      // tight bend (Yoshi, 18 Dec 2026). Below `LEAN.path` m/s the way isn't measured (it flips as the speed goes through 0).
      const heading = Math.atan2(-vx, -vz); // as a yaw: grows to the left
      const pathRate = p.speed > LEAN.path && !Number.isNaN(headingWas) ? wrap(heading - headingWas) / dt : 0;
      headingWas = p.speed > LEAN.path ? heading : NaN;
      bendRate += (Math.max(-6, Math.min(6, pathRate)) - bendRate) * k(LEAN.curve);
      const spun = Number.isNaN(yawWas) || !p.look || !onFoot ? 0 : wrap(p.yaw - yawWas) / Math.max(dt, 1e-3);
      turnRate += (Math.max(-12, Math.min(12, spun)) - turnRate) * k(ROUND.ease);
      yawWas = p.yaw;
      const bankTo = onFoot && !comesRound ? Math.max(-LEAN.bend, Math.min(LEAN.bend, Math.atan((bendRate * p.speed) / 9.81) * LEAN.share * smooth(LEAN.pace[0], LEAN.pace[1], p.speed))) : 0;
      const surgeTo = !onFoot && inAir ? Math.max(-LEAN.chest, Math.min(LEAN.chest, -p.vy * LEAN.air * smooth(1, 2.5, p.forward))) : 0;
      // Towards where their speed is gaining, whichever way they face (theirs, turned round on the spot, is the same way still).
      if (Number.isNaN(goesX) || !onFoot || dt <= 0) (goesX = vx), (goesZ = vz);
      gainX = (vx - goesX) * LEAN.sees;
      gainZ = (vz - goesZ) * LEAN.sees;
      goesX += (vx - goesX) * k(LEAN.sees);
      goesZ += (vz - goesZ) * k(LEAN.sees);
      let tipToX = 0, tipToZ = 0;
      if (onFoot && !p.crouch && !swimming && !lad && !sit && !play) {
        // Another's: the same at most as yours, by the pace they go at or came from.
        const gains = Math.hypot(gainX, gainZ), much = Math.min(1, (LEAN.most * Math.max(p.speed, Math.hypot(goesX, goesZ))) / Math.max(1e-3, gains));
        let ax = gainX * much, az = gainZ * much;
        if (p.wish) {
          ax = p.wish.x - vx;
          az = p.wish.z - vz;
          const far = Math.hypot(ax, az);
          triesFor = far > 0.4 && gainX * ax + gainZ * az < far ? triesFor + dt : 0;
          const by = far > 1e-3 ? (Math.min(LEAN.push * far, LEAN.most * Math.max(p.speed, Math.hypot(p.wish.x, p.wish.z))) / far) * (1 - smooth(LEAN.tries[0], LEAN.tries[1], triesFor)) : 0;
          ax *= by;
          az *= by;
        }
        const own = p.headless ? LEAN.eyes : 1;
        const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
        const on = Math.max(-LEAN.back, Math.min(LEAN.ahead, (-ax * s - az * c) * LEAN.start)) * own;
        let over = Math.max(-LEAN.back, Math.min(LEAN.back, (ax * c - az * s) * LEAN.start)) * LEAN.aside * own; // to the right; the bank: to the left
        over = over > 0 ? Math.max(0, over - Math.max(0, -bank)) : Math.min(0, over + Math.max(0, bank));
        const theirs = playing ? 0 : 1 - bodyW; // (MOVE: a person's lean is in it)
        tipToX = (-s * on + c * over) * theirs;
        tipToZ = (-c * on - s * over) * theirs;
      }
      // The spring, in steps of at most 1/60 s (far figures are updated less often).
      const damp = 2 * Math.sqrt(LEAN.spring) * LEAN.damping;
      const chestDamp = 2 * Math.sqrt(110) * 0.55;
      for (let left = dt; left > 1e-5; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        bankV += (LEAN.roll * (bankTo - bank) - 2 * Math.sqrt(LEAN.roll) * bankV) * h;
        surgeV += (110 * (surgeTo - surge) - chestDamp * surgeV) * h;
        tipVX += (LEAN.spring * (tipToX - tipX) - damp * tipVX) * h;
        tipVZ += (LEAN.spring * (tipToZ - tipZ) - damp * tipVZ) * h;
        tipX += tipVX * h;
        tipZ += tipVZ * h;
        bank += bankV * h;
        surge += surgeV * h;
      }
      model.rotation.set(0, Math.PI - twist, 0);
      // Into a bend about the ground between the feet (the model's origin); setting off and stopping, in the spine below.
      model.position.set(0, 0, 0);
      leanQ.identity(); // in the root's frame: how far the whole body is over, about the ground
      if (Math.abs(bank) > 1e-3) leanQ.setFromEuler(_e.set(0, 0, bank));
      const tip = Math.hypot(tipX, tipZ);
      const tipBack = smooth(0, 0.06, tipX * Math.sin(p.yaw) + tipZ * Math.cos(p.yaw));
      const tipWhole = p.headless ? 0 : (LEAN.whole + (1 - LEAN.whole) * tipBack) * lockW;
      if (tip * tipWhole > 1e-3) {
        const c = Math.cos(p.yaw), n = Math.sin(p.yaw);
        leanQ.premultiply(_q.setFromAxisAngle(v.set((tipX * n + tipZ * c) / tip, 0, -(tipX * c - tipZ * n) / tip), tip * tipWhole));
      }
      model.quaternion.premultiply(leanQ);
      // SWIM: lying forward about the water line (the model's own right; its forward is +z), the chest up as the hands sweep in.
      const breathe = swimGo * Math.sin(Math.PI * smooth(0.25, 0.7, stroke));
      lie = swimW * (SWIM.tread + (SWIM.lie - SWIM.tread) * swimGo - SWIM.breathe * breathe);
      if (lie > 1e-3) {
        model.quaternion.multiply(swimQ.setFromAxisAngle(swimX, lie));
        const h = SWIM.pivot + 0.04 * breathe * swimW;
        model.position.set(0, h, 0).sub(swimT.set(0, h, 0).applyQuaternion(model.quaternion));
      }
      const ladLean = ladW * (LADDER.lean[0] + (LADDER.lean[1] - LADDER.lean[0]) * Math.min(1, ladS.up / LADDER.upright)); // LADDER: with the ladder, about the feet
      if (ladLean > 1e-3) model.quaternion.multiply(swimQ.setFromAxisAngle(swimX, ladLean));

      // The blend of the strides: by direction (relative to the legs) and by speed (walk to run).
      const len = Math.hypot(p.forward, p.side);
      let veer = 0; // CLEAR: how far the strides' mix is from the way they go now
      if (len > 0.1) {
        const want = facing.back && !comesRound ? 1 : 0;
        backW += (want - backW) * k(9);
        veer = Math.min(1, Math.abs(want - backW) * 3);
      }
      // Walking or running, any way they go (net/gait.ts); ahead, the jog (the move keys' own pace, 2.45 m/s), then the sprint.
      // By the pace they are going for, where that is more: a run begins as one, and a turn on the way is no walk.
      const gains = p.speed > 0.05 ? (gainX * vx + gainZ * vz) / p.speed : 0;
      const wants = halt ? pace : Math.max(pace, p.wish ? Math.hypot(p.wish.x, p.wish.z) : p.speed + Math.max(0, gains) * GO.ahead);
      const run = halt ? (gait.run ? 1 : 0) : gait.step(dt, wants) ? 1 : 0;
      const jogIn = run;
      const jogOut = smooth(2.75, 3.3, wants);
      const slow = (1 - smooth(0.75, 1.2, pace)) * (1 - wadeW); // short steps: crouching, creeping (wading deep: a slow upright walk)
      const fw = 1 - backW;
      // Turning on the spot: a few small steps. With legs that reach their feet, the held feet step round instead (LOCK).
      const stepW = stepping && !ikLegs ? Math.min(0.55, Math.abs(turned) / dt / 6) : 0;
      const goWant = halt ? 0 : Math.max(moving, stepW);
      goEase = goWant > goEase ? Math.min(goWant, goEase + dt * GO.rise) : Math.max(goWant, goEase - dt * (halt ? GO.halts : GO.fall));
      const go = goEase * (1 - deathW) * (1 - swimW) * (1 - ladW) * (1 - sitW); // no stride in the water, on a ladder or a slide
      const wantLoco: Record<Loco, number> = {
        Walk: fw * (1 - jogIn) * (1 - slow),
        Jog: fw * jogIn * (1 - jogOut),
        Walk_Slow: fw * slow,
        Walk_Back: backW * (1 - run),
        // The shooting run (low, the knees deep) only with the gun up; carried low (CARRY) the plain run's longer, upright
        // stride (Yoshi, 18 Dec 2026: the sprint looked like a lunge).
        Run: fw * jogOut * (1 - armedW * (1 - lowW)),
        Run_Shoot: fw * jogOut * armedW * (1 - lowW),
        Run_Back: backW * run,
        Crouch_Walk: 0, Crouch_Back: 0,
      };
      // Crouching: the recorded low walk takes over from every other stride (a model without it keeps the hips let down).
      const duck = crouchClips ? crouchW : 0;
      if (duck > 0) {
        for (const n of LOCO) wantLoco[n] *= 1 - duck;
        wantLoco.Crouch_Walk = fw * duck;
        wantLoco.Crouch_Back = backW * duck;
      }
      if (moving < stepW) {
        // On the spot: the walk only, its feet stepping round.
        for (const n of LOCO) wantLoco[n] = n === 'Walk_Slow' ? 1 - duck : n === 'Crouch_Walk' ? duck : 0;
      }
      let stride = 0;
      let asked = 0;
      let total = 0;
      for (let i = 0; i < LOCO.length; i++) {
        const n = LOCO[i];
        const l = loco.get(n)!;
        l.w = mixed && goLast > 0.02 ? l.w + (wantLoco[n] - l.w) * k(MIX.ease) : wantLoco[n]; // (standing: at once the one they set off with)
        if (l.w < 1e-4) continue;
        stride += l.w * l.stride;
        asked += l.w * strideAt(WAYS[n], pace);
        total += l.w;
      }
      // As long as people's is at this pace: the feet are set that much nearer or further (below), where they are held (LOCK).
      // On a flight of steps a whole number of treads (net/stairs.ts).
      asked *= 1 - FACE.short * Math.sin(facing.path) ** 2;
      if (stairW > 0.01 && total > 0) {
        const fit = 2 * stairs.fit(asked / total / 2, pace);
        stairStride = Number.isNaN(stairStride) ? fit : stairStride + (fit - stairStride) * k(STAIR.fits); // a tread more or less: not in one frame, the feet would leap with it
        asked += (stairStride * total - asked) * stairW;
      } else stairStride = NaN;
      longer = total > 0 && moving >= stepW ? 1 + (Math.min(WARP_BY[1], Math.max(WARP_BY[0], asked / stride)) - 1) * lockW : 1;
      stride = total > 0 ? (stride / total) * longer : 1.8;
      mixed = true;
      // The phase goes on with the ground covered (not in the air), so the planted foot stays put.
      const ended = played && !playing, stands = !ended || mover!.stands(0) === mover!.stands(1) ? 0 : mover!.stands(0) ? -1 : 1; // MOVE: one is over: the foot that stands (0: both or neither)
      if ((goLast === 0 || (halted && goLast < 0.35)) && !halt && go > 0 && moving >= stepW) {
        // START: from standing, one foot swings past the other.
        const sway = Math.sin((Math.PI * 2 * clock) / IDLE.period + idleSeed) * idleW; // over to the right foot (+) or the left
        const near = (a: number) => Math.min(Math.abs(phase - a), 1 - Math.abs(phase - a));
        phase = duck > 0.5 ? START.right // off one knee the foot behind goes first
          : Math.abs(sway) > 0.3 ? (sway > 0 ? START.left : START.right) : near(START.left) < near(START.right) ? START.left : START.right;
        if (feetNow(vx, vz)) phase = matched(Math.abs(sway) > 0.3 ? -Math.sign(sway) : 0);
        for (const l of legs) l.cut = true;
        if (real && goLast > 0) leapt = 2; // (not at rest yet)
      } else if (facing.anew && !comesRound && go > 0 && feetNow(vx, vz)) {
        // Back the way they came: on from where the feet are, the strides that go out as they were. (MOVE: and one is over, so the foot that stands goes on standing.)
        const to = ended ? matched(-stands, stands) : matched(legs.find((l) => !l.held && l.planted.y - root.matrixWorld.elements[13] - l.rest > LOCK.ground)?.sign ?? 0);
        for (const n of LOCO) if (n.endsWith('Back') !== facing.back) loco.get(n)!.late += phase - to;
        else loco.get(n)!.late = 0;
        phase = to;
        for (const l of legs) l.cut = true;
        if (real) leapt = 2;
      } else if (ended && go > 0 && feetNow(vx, vz)) {
        // MOVE: one is over: the strides go on from where the feet are, the one that stands standing.
        if (mover!.broke > 0.15) (phase = matched(-stands, stands)), (leapt = 2);
      }
      goLast = go;
      const before = phase;
      if (inAir && !airLast && go > 0.5 && p.vy > LEAP.vy) {
        // LEAP: on to just before the next footfall (never back), from the rate it had.
        leapSign = phase < 0.5 ? 1 : -1;
        leapTo = Math.max(phase, (phase < 0.5 ? 0.5 : 1) - LEAP.hold);
        leapV = Math.max(0, rateWas);
        leapAt = phase;
        leapReach = 0;
      }
      airLast = inAir;
      if (!inAir) leapTo = -1;
      if (leapTo >= 0) {
        for (let left = dt; left > 1e-6 && leapAt < leapTo; left -= 1 / 120) {
          const h = Math.min(left, 1 / 120);
          leapV += (LEAP.ease * LEAP.ease * (leapTo - leapAt) - 2 * LEAP.ease * leapV) * h;
          leapAt = Math.min(leapTo, leapAt + leapV * h);
        }
        // The reach for the ground, from the time left in the air. (Kept after they land: the lift it takes away goes
        // out with the pose in the air.)
        const fall = (p.vy + Math.sqrt(Math.max(0, p.vy * p.vy + 2 * LEAP.g * p.air))) / LEAP.g;
        leapReach += (1 - smooth(0.03, LEAP.reach, fall) - leapReach) * k(40);
        const footfall = leapTo < 0.5 ? 0.5 : 1;
        phase = (leapAt + Math.max(0, footfall + LEAP.land - leapAt) * leapReach) % 1;
      } else if (pivot.on) phase = pivot.phase;
      else {
        let ground = moving >= stepW ? p.speed * dt * (1 - airW) : Math.abs(turned) * 0.3;
        if (stairW > 0.01) {
          const by = Math.max(-STAIR.pace * ground, Math.min(STAIR.pace * ground, stairOut));
          stairOut -= by;
          ground += by * stairW;
        }
        if (!(round > 0)) phase = (((phase + ground / stride) % 1) + 1) % 1; // (turning over, no steps)
      }
      rateWas = dt > 0 ? ((((phase - before) % 1) + 1.5) % 1 - 0.5) / dt : 0;
      if (playing ? mover!.feet[0].lands || mover!.feet[1].lands : go > 0.3 && airW < 0.5 && !halt && !played && (Math.floor(before * 2) !== Math.floor(phase * 2) || phase < before)) body.footfall = true;
      // The body's rise and fall with it (BOB), and the hips over legs that reach less far: how much higher (m).
      let hipsUp = 0;
      stairBob += (stairW - stairBob) * k(14);
      for (let j = 0; j < LOCO.length; j++) {
        const n = LOCO[j];
        const l = loco.get(n)!;
        const T = l.a.getClip().duration;
        if (l.w * go < 1e-3) l.late = 0;
        const now = (((phase + l.late) % 1) + 1) % 1;
        l.a.time = now * T;
        weigh(l.a, l.w * go);
        if (l.w * go * lockW < 1e-3) continue;
        const running = n === 'Jog' || n.startsWith('Run');
        const at = now * (l.rise.length - 1);
        const i = Math.floor(at);
        const rise = l.rise[i] + (l.rise[Math.min(i + 1, l.rise.length - 1)] - l.rise[i]) * (at - i);
        const bob = bobOf(running, longer, stride / Math.max(0.1, pace) / T) * (1 - (1 - STAIR.bob) * stairBob);
        hipsUp += l.w * go * lockW * (rise * (bob - 1) + (running ? BOB.run : BOB.walk) * l.stride * l.stride * (1 - longer * longer));
      }
      const still = (1 - go) * (1 - deathW);
      legLow = Math.max(lowW, legLow - dt / LOW_LEGS);
      const relaxed = armedW * Math.max((held ?? p.weapon) === 'pistol' ? smooth(0, 1, legLow) : 0, swapT < 1 ? Math.sin(Math.PI * swapT) ** 2 : 0); // ONE_HAND, SWAP: the free arm hangs
      weigh(idleArmed, still * (armedW - relaxed) * (1 - duck));
      const atEase = still * (1 - armedW + relaxed) * (1 - duck);
      fidget.step(dt, idleW > 0.7 && armedW < 0.01 && Math.abs(p.look?.yaw ?? 0) < 0.5 && !noticing && !p.hold && p.far < 40);
      const placed = !idleSeat ? 0 : riding ? 1 : Math.max(flyW, swimW, ladW, sitW, playW);
      weigh(idleFree, atEase * (1 - fidget.w) * (1 - placed));
      if (idleSeat) weigh(idleSeat, atEase * placed);
      for (let i = 0; i < fidgets.length; i++) {
        weigh(fidgets[i], i === fidget.which ? atEase * fidget.w * (1 - placed) : 0);
        if (i === fidget.which) fidgets[i].time = fidget.at;
      }
      if (idleCrouch) weigh(idleCrouch, still * duck); // down on one knee
      weigh(death, deathW);
      if (airUp && airDown) {
        // Without a gun (a gun's arms are the grip's). Weighed ALOFT.over times the other clips: they keep their weights for
        // the legs, which these clips leave alone.
        const aloft = airW * (1 - armedW) * (1 - flyW) * (1 - swimW) * (1 - ladW) * (1 - sitW) * (1 - deathW) * (riding ? 0 : 1);
        const rising = smooth(-ALOFT.turn, ALOFT.turn, p.vy);
        const leap = smooth(0.8, 2.2, p.speed);
        const whole = ALOFT.over + (ALOFT.leap - ALOFT.over) * leap, part = (aloft * whole) / (1 + whole);
        const share = part / (1 - part);
        weigh(airUp, share * rising);
        weigh(airDown, share * (1 - rising));
      }
      recoil.step(dt);
      jolt.step(dt, root);
      for (let i = 0; i < clipPose.length; i++) {
        const s = clipPose[i];
        s.b.quaternion.copy(s.q);
        s.b.position.copy(s.p);
      }
      mixer.update(dt);
      for (let i = 0; i < clipPose.length; i++) {
        const s = clipPose[i];
        s.q.copy(s.b.quaternion);
        s.p.copy(s.b.position);
      }
      if (bodyW > 0) {
        // MOVE: the whole body as that person had it, over the strides (the arms too, but for what holds a gun up or a long one).
        const theirArms = 1 - armedW * (1 - oneHand);
        hipsUp *= 1 - bodyW;
        const { file } = (mover ?? settling)!;
        if (!takes.length) (taken = new real!.Taken(file.bones.length)), (takes = file.bones.map((n, i) => ({ b: bone(n), i, arm: ARMS.has(n), leg: n.includes('Leg'), toe: ['ToeL', 'ToeR'].indexOf(n) })).filter((x) => !['FootL', 'FootR'].includes(file.bones[x.i])));
        if (settling?.m && settleW > 0) {
          const { q, p: at } = file.sample(settling.m, settling.f, taken!), way = wrap(Math.atan2(-vx, -vz) - legYaw);
          for (const { b, i, arm, leg, toe } of takes) if (!leg && toe < 0) b.quaternion.slerp(_q.fromArray(q, i * 4), arm ? settleW * theirArms : settleW);
          _c.fromArray(at, 0);
          if (p.speed > 0.1) (lagX = Math.sin(way)), (lagZ = Math.cos(way));
          (_c.x -= settling.lag * lagX), (_c.z -= settling.lag * lagZ);
          hips!.position.lerp(_c, settleW);
        }
        const { last } = mover ?? { last: null };
        if (mover) for (const one of last ? [last, mover] : [mover]) {
          if (!one.m) continue; // (first what is still left of the one before)
          const { q, p: at } = file.sample(one.m, one.f, taken!);
          for (const { b, i, arm, toe } of takes) {
            b.quaternion.slerp(_q.fromArray(q, i * 4), arm ? one.w * theirArms : toe >= 0 && one === mover ? mover.toes(toe) : one.w);
          }
          hips!.position.lerp(_c.fromArray(at, 0), one.w);
        }
      }
      if (real || hipsOn.left) {
        // Going over to other strides, the hips and the back go on from how they are drawn.
        hips!.position.toArray(hipsTo);
        if (leapt === 2) hipsOn.cut(dt, hipsTo, hipsAt, hipsBy);
        else hipsOn.step(dt, hipsTo);
        for (let i = 0; i < 3; i++) {
          const at = hipsTo[i] + hipsOn.off[i];
          (hipsBy[i] = dt > 0 && hipsSeen ? (at - hipsAt[i]) / dt : 0), (hipsAt[i] = at);
        }
        hipsSeen = true;
        hips!.position.fromArray(hipsAt);
        for (const b of backs) b.step(dt, leapt > 0 ? 0.2 : Infinity);
        if (dt > 0) leapt = Math.max(0, leapt - 1);
      } else if (leapt >= 0) hipsOn.clear(), backs.forEach((b) => b.afresh()), (leapt = -1), (hipsSeen = false);

      // Everything from here on works in the world: bring the bones' matrices up to date once (not the guns': all eight hang from the root).
      root.updateWorldMatrix(true, false);
      model.updateWorldMatrix(false, true);
      root.getWorldQuaternion(rootQ);
      const legsQ = model.getWorldQuaternion(_q);
      fwd.set(0, 0, 1).applyQuaternion(legsQ).setY(0).normalize(); // the model's forward is +z
      right.crossVectors(fwd, UP).normalize();
      bodyAx.copy(UP).multiplyScalar(Math.cos(lie)).addScaledVector(fwd, Math.sin(lie)); // SWIM
      bodyFr.copy(fwd).multiplyScalar(Math.cos(lie)).addScaledVector(UP, -Math.sin(lie));
      // The hands reach level ahead under the surface, not along the body (lying head up, that points out of the water).
      const reachOut = lie + (Math.PI / 2 + 0.1 - lie) * swimGo;
      armAx.copy(UP).multiplyScalar(Math.cos(reachOut)).addScaledVector(fwd, Math.sin(reachOut));
      armFr.copy(fwd).multiplyScalar(Math.cos(reachOut)).addScaledVector(UP, -Math.sin(reachOut));
      // LEAN ahead or back: the spine's lower half bends over the hips, each bone its share (about the legs' right).
      const jogs = loco.get('Jog')!.w * go * (1 - airW * (1 - armedW));
      const runs = loco.get('Run')!.w * go * (1 - airW * (1 - armedW));
      if (Math.abs(surge) > 1e-3) {
        for (let i = 0; i < leanBones.length; i++) rotateWorld(leanBones[i], right, -surge * LEAN.spread[i]), leanBones[i].updateMatrixWorld(true); // minus: over the toes
        rotateWorld(neck, right, surge * 0.6);
      }
      if (tip > 1e-3) {
        const own = tip * (1 - tipWhole - LEAN.sits * tipBack) * (1 - deathW);
        swimT.set(tipZ / tip, 0, -tipX / tip);
        for (let i = 0; i < leanBones.length; i++) rotateWorld(leanBones[i], swimT, own * LEAN.spread[i]), leanBones[i].updateMatrixWorld(true);
        rotateWorld(neck, swimT, -tip * (LEAN.head - LEAN.sits * tipBack) * (1 - deathW));
      }
      if (Math.abs(bank) > 1e-3) rotateWorld(neck, fwd, bank * LEAN.level); // the eyes level in a bend
      // COIL, LAND: over the knees as they give, the eyes ahead.
      const stoop = (COIL.bend * coilW + (hardLand && landT >= 0 ? 0 : LAND.bend * give)) * (1 - aimW) * (1 - deathW);
      if (stoop > 1e-3) {
        for (let i = 0; i < leanBones.length; i++) rotateWorld(leanBones[i], right, -stoop * LEAN.spread[i]), leanBones[i].updateMatrixWorld(true);
        rotateWorld(neck, right, stoop * 0.7);
        const back = COIL.arms * coilW * (1 - armedW);
        if (back > 1e-3) for (const a of armList) rotateWorld(a.upper, right, -back), a.upper.updateMatrixWorld(true);
      }

      // Lower body: hips down (crouching, landing), legs reaching their feet (or tucked, hanging, in
      // the stirrups). Standing, walking and running the clips' legs are left as they are.
      const sitting = riding && p.car ? p.car : null; // in a car's seat
      const saddle = riding && !p.bike && !sitting && p.horse ? p.horse : null; // on a horse
      const rideW = saddle ? Math.max(0, Math.min(1, p.ride ?? 1)) : 0;
      // In a seat that leans with what it is in (a helicopter in a turn), on a bike that leans: its own forward, right and up; else the world's.
      const tilted = sitting?.frame ?? (riding && p.bike ? rootQ : null);
      if (tilted) {
        seatFwd.set(0, 0, -1).applyQuaternion(tilted);
        seatUp.set(0, 1, 0).applyQuaternion(tilted);
        seatRight.crossVectors(seatFwd, seatUp).normalize();
      } else {
        seatFwd.copy(fwd);
        seatRight.copy(right);
        seatUp.copy(UP);
      }
      // KICK: standing with the right leg, on the run with the one that is off the ground.
      if (kickT === 0) {
        kickRuns = p.speed > LOCK.still;
        kickLeg = kickRuns && legs[0].planted.y > legs[1].planted.y ? -1 : 1;
      }
      const kick = ikLegs && alive && !riding && !flying && airW < 0.5 && swimW < 0.2 && sitW < 0.2 ? kickAt(kickT, kickHard, kickRuns, kickNow) : null;
      if (kick) kickWay.copy(fwd).applyAxisAngle(UP, Math.max(-0.9, Math.min(0.9, twist)));
      else if (kicked && !kickRuns && p.speed < LOCK.still) body.footfall = true; // and the foot is down again
      kicked = !!kick;
      kickT += dt;
      // LOCK: on its feet, alive and on the ground, the feet hold their places. Every figure posed each frame: it went
      // with the lighter mesh (16 m off, 5 m on a phone), and from there another player's feet slid 0,3 to 0,5 m/s as they
      // walked and as they stood still after a stop (measured at 22 m, 19 Dec 2026). It costs nothing to measure (0,145 ms a
      // figure with it, 0,144 without).
      const lockable = ikLegs && alive && !riding && !flying && airW < 0.2 && flyW < 0.2 && swimW < 0.2 && ladW < 0.2 && sitW < 0.2 && !onSeat && deathW < 0.01 && near;
      lockW += ((lockable ? 1 : 0) - lockW) * k(lockable ? 12 : lad ? 8 : 25); // (onto a ladder the foot leaves its place as the other takes a rung)
      const [, , , , , , , , , , , , atX, atY, atZ] = root.matrixWorld.elements;
      const moved = !(Math.hypot(atX - lockAt.x, atZ - lockAt.z) < LOCK.leap + LOCK.fast * dt && Math.abs(atY - lockAt.y) < LOCK.floor + 2 * Math.abs(p.vy) * dt);
      if (lockW < 0.01 || moved) for (const l of legs) Object.assign(l, { held: false, w: 0, step: -1, lift: 0, toeHeld: false, toeW: 0 });
      if (moved || riding) for (const l of legs) l.strays.clear(), l.nods.clear(), (l.cut = false);
      if (moved) {
        stairs.clear();
        stairW = 0;
        floorWas = NaN;
        for (const l of legs) (l.swing = -1), (l.treadY = l.stood = NaN), (l.off = l.over = l.shift = l.point = l.tip = l.lays = l.raise = l.back = 0);
      }
      // Put elsewhere (a trip, an admin's call, back after being beaten): what it held or stood on there is let go of at once.
      // Those places are in the world: off a rope the arms went on reaching for it across the village for half a second, and
      // snapped back (measured 26 Dec 2026: a hand at 35 m/s in one frame).
      if (moved) [playW, playStep] = [play ? 1 : 0, play?.feet ? 1 : 0];
      Object.assign(lockAt, { x: atX, y: atY, z: atZ });
      const idle = lockable && go < 0.05 && crouchW < 0.3 && aimW < 0.1 && !p.handsUp && !p.gesture && !p.grab;
      idleW += ((idle ? 1 : 0) - idleW) * k(idle ? IDLE.ease : 6);
      // Where the clips have the feet, and where a stride as long as the pace asks has them (net/gait.ts): the whole foot
      // nearer to the hips or further from them along the way the strides go, and swung that much lower or higher.
      if (ikLegs) {
        // LEAN: the body is over, its feet are not.
        const upright = lockW > 0.01 && Math.abs(leanQ.w) < 1 - 1e-8;
        if (upright) leanBack.copy(rootQ).multiply(_q.copy(leanQ).invert()).multiply(_p.copy(rootQ).invert()), leanBack.slerp(_q.identity(), 1 - lockW);
        const ground = worldPos(root, under);
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          worldPos(l.foot, l.clip); // (the foot's own place, not the end of its leg: between two clips those were up to 8 cm apart. The leg comes after it.)
          if (upright) {
            l.clip.sub(ground).applyQuaternion(leanBack).add(ground);
            const above = l.foot.parent!;
            worldPos(l.foot, _c).sub(ground).applyQuaternion(leanBack).add(ground);
            l.foot.getWorldQuaternion(_p).premultiply(leanBack);
            l.foot.position.copy(above.worldToLocal(_c));
            l.foot.quaternion.copy(above.getWorldQuaternion(_q).invert()).multiply(_p);
            l.foot.updateMatrixWorld(true);
          }
          if (playing) {
            // MOVE: where that person's stood, or on its way there.
            const { at, q } = mover!.feet[i], above = l.foot.parent!;
            l.clip.copy(at).y += ground.y;
            l.foot.position.copy(above.worldToLocal(_c.copy(l.clip)));
            l.foot.quaternion.copy(above.getWorldQuaternion(_q).invert()).multiply(q);
            l.foot.updateMatrixWorld(true);
          }
          l.planted.copy(l.clip);
          if (l.toe) worldPos(l.toe, l.clipToe), pointed(l, l.foot.getWorldQuaternion(_q), swimT.copy(l.clipToe).sub(l.planted), l);
          if (moveW > 0) l.front.set(0, 0, 1).applyQuaternion(l.faces).applyQuaternion(l.upper.getWorldQuaternion(_p)); // MOVE: the way their knee pointed
          if (moved) {
            l.target.copy(l.clip);
            l.last.x = l.wasX = l.roomAt.x = l.stood = NaN;
            l.sets = false;
          }
        }
        // WARP: about the hips, on round to the way they go; the feet point that way too, a part of it.
        const round = -facing.path * go * lockW * (1 - moveW);
        const turned = round * FACE.foot;
        footFwd.copy(fwd).applyAxisAngle(UP, turned);
        footRight.copy(right).applyAxisAngle(UP, turned);
        if (Math.abs(round) > 1e-3 && !playing) {
          worldPos(hips, v);
          for (let i = 0; i < legs.length; i++) {
            const l = legs[i];
            swimT.copy(l.clipToe).sub(l.clip).applyAxisAngle(UP, turned);
            l.heads += turned;
            l.planted.sub(v).applyAxisAngle(UP, round).add(v);
            l.clipToe.copy(l.planted).add(swimT);
          }
        }
        const by = (longer - 1) * go * (1 - moveW);
        if (Math.abs(by) > 1e-3 && !playing) {
          footWay.copy(fwd).multiplyScalar(fw > backW ? 1 : -1).applyAxisAngle(UP, round);
          // By the ball of the foot, which stays where it is as the heel comes up over it.
          const at = worldPos(hips, v).dot(footWay);
          const high = 1 - Math.sqrt(1 + by);
          for (let i = 0; i < legs.length; i++) {
            const l = legs[i];
            const d = (l.toe ? l.clipToe.dot(footWay) - l.ball * footFwd.dot(footWay) - at : l.clip.dot(footWay) - at) * by;
            const down = high * Math.max(0, l.clip.y - root.matrixWorld.elements[13] - l.rest - BOB.low);
            l.planted.addScaledVector(footWay, d).y -= down;
            l.clipToe.addScaledVector(footWay, d).y -= down;
          }
        }
      }
      // HALT: standing, a step goes to where the standing clips have the foot, not to where the stride still fading out does.
      const sets = ikLegs && !comesRound && crouchW < 0.3 && (halt || (p.speed < LOCK.still && p.speed <= lockSpeed + 0.02));
      if (ikLegs) {
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          if (sets) model.localToWorld(l.goal.copy(l.ease).lerp(l.aims, armedW - relaxed));
          else if (l.step < 0 || !l.stand) l.goal.copy(l.planted); // (a step on its way ends where it was going)
          if (sets && rest) (l.goal.x += rest.x - root.matrixWorld.elements[12]), (l.goal.z += rest.z - root.matrixWorld.elements[14]);
          if (sets) {
            const y = root.matrixWorld.elements[13];
            if (!l.sets) {
              // Coming to a stand: does it stand well where it is?
              l.past.copy(l.room.set(0, 0, 0));
              if (p.ground) {
                const yaw = Math.atan2(l.clipToe.x - l.planted.x, l.clipToe.z - l.planted.z) + (l.w > 0 ? wrap(l.atYaw - Math.atan2(footFwd.x, footFwd.z)) * smooth(0, 1, l.w) : 0);
                foothold(l.target.x, l.target.z, Math.sin(yaw), Math.cos(yaw), y, p.ground, l.room);
              }
              l.poor = Math.hypot(l.room.x, l.room.z) > HALT.poor;
              l.roomAt.x = NaN;
            }
            l.goal.add(l.past);
            if (p.ground && (!(Math.hypot(l.goal.x - l.roomAt.x, l.goal.z - l.roomAt.z) < HALT.again) || Math.abs(wrap(legYaw - l.roomYaw)) > 0.2)) findRoom(l, y, armedW - relaxed, p.ground), l.step >= 0 && (l.cut = true);
            l.goal.add(l.room);
          }
          l.sets = sets;
        }
      }
      // STAIRS (net/stairs.ts): the treads ahead looked for, and each landing moved so that the foot lies on one.
      const climbs = ikLegs && !!p.ground && lockW > 0.5 && go > 0.6 && !halt && p.speed > 0.4 && airW < 0.05 && crouchW < 0.4 && swimW < 0.05 && !comesRound && !flying && !riding && !hops && wet < 0.3;
      if (climbs) {
        const e = root.matrixWorld.elements;
        // The way they go now, so far to the left of where they face: from where they were a frame ago. In a turn their speed as told comes after it by a moment, and their legs later still.
        const gx = e[12] - wayAt.x, gz = e[14] - wayAt.z, gone = Math.hypot(gx, gz);
        if (Number.isNaN(wayAt.y) || gone > 1) wayOff = Math.atan2(-p.side, p.forward);
        else if (gone > 0.001) {
          const by = wrap(Math.atan2(-gx, -gz) - p.yaw + wrap(p.yaw - wayAt.y) / 2 - wayOff);
          wayOff += Math.abs(by) > STAIR.about ? by : by * k(STAIR.ways); // (who turns back goes the other way at once, not round by the side)
        }
        wayAt.set(e[12], p.yaw, e[14]);
        footWay.set(-Math.sin(p.yaw + wayOff), 0, -Math.cos(p.yaw + wayOff));
        // How their way bends (a winding stair): the treads are looked for along the bend.
        const way = Math.atan2(footWay.x, footWay.z);
        const turned = Number.isNaN(wayWas) ? 0 : wrap(way - wayWas) / Math.max(0.004, p.speed * dt);
        wayBend += (Math.max(-2, Math.min(2, turned)) - wayBend) * k(STAIR.tells);
        wayWas = way;
        stairs.look(e[12], e[14], footWay.x, footWay.z, e[13], stride * (1.2 - onGround(jogIn > 0.5, p.speed)) + STAIR.shift, p.ground!, wayBend);
      } else {
        if (stairW > 0.01 && halt) for (const l of legs) l.cut = true;
        if (halt || stairW < 0.01) stairs.clear(), (stairW = 0); // (HALT: from where the feet and hips are drawn)
        wayWas = wayAt.y = NaN;
        wayBend = 0;
      }
      stairW += ((climbs && stairs.at.length > 0 ? 1 : 0) - stairW) * k(climbs ? 14 : 8);
      if (ikLegs && (stairW > 0.01 || climbs)) {
        const here = stairs.s(root.matrixWorld.elements[12], root.matrixWorld.elements[14]);
        const sole = footOver(footFwd.dot(footWay));
        const runs = jogIn > 0.5;
        const down = onGround(runs, p.speed);
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          // Through its stride: 0 as it comes down, off the ground from `down` on.
          const at = (phase + (l.sign < 0 ? 0 : 0.5)) % 1, swung = l.swing >= 0;
          const lined = stairs.at.length > 0;
          // Its place along the line itself: round a bend the inner foot comes further with the same step, and its sole takes more of a tread.
          const on = lined ? stairs.s(l.planted.x, l.planted.z) : here;
          const ahead = lined ? on - here : l.planted.x * footWay.x + l.planted.z * footWay.z - (root.matrixWorld.elements[12] * footWay.x + root.matrixWorld.elements[14] * footWay.z);
          const wide = lined ? stairs.wide(l.planted.x, l.planted.z) : 1;
          const front = sole.front * wide, behind = sole.back * wide, mid = (front - behind) / 2;
          // Turned round, it is moved on as far the way they go now as it was back along the old one: it stays where it is.
          lined ? stairs.way(on, swimT) : swimT.copy(footWay);
          const same = swimT.x * l.along.x + swimT.z * l.along.z;
          if (l.shift && same < 0.9) (l.shift *= same), (l.slides *= same), (l.cut = true);
          l.along.set(swimT.x, 0, swimT.z);
          if (at < l.at1) {
            // Just down: how far ahead of the body, and the tread it is on.
            l.reach = Number.isNaN(l.reach) || l.ran !== runs ? ahead / stride : l.reach + (ahead / stride - l.reach) * 0.6;
            l.ran = runs;
            l.comes = climbs && l.swing > 0.5 && !Number.isNaN(l.treadY) && stairs.at.length > 0;
            if (!Number.isNaN(l.treadY) && stairs.at.length) {
              // On the place it was meant for: it goes on a moment, and its middle may be over the next tread by now.
              if (!l.comes) stairs.spot(on + l.shift, l.treadAt), (l.treadY = stairs.h(on + l.shift + mid));
              stairs.go(treadMid.copy(l.treadAt), mid);
              const under = p.ground ? p.ground(treadMid.x, treadMid.z, l.treadY) : l.treadY; // what it really came down on
              if (Math.abs(under - l.treadY) < STAIR.most) l.treadY = under;
            }
          }
          // Off its tread as the clip lifts it, or sooner: once the leg is too short for it.
          if (l.swing < 0) l.leaves = l.strain > STAIR.strain && at > down * STAIR.soon ? Math.min(down, at - 1e-4) : down;
          const by = Math.max(0, at - l.at1) / (1 - l.leaves);
          l.at1 = at;
          if (climbs && at > l.leaves && lined) {
            const u = (at - l.leaves) / (1 - l.leaves);
            let lands = here + (1 - at + (Number.isNaN(l.reach) || l.ran !== runs ? (runs ? STAIR.runs : STAIR.reach) : l.reach)) * stride;
            lands += (on + swungOn(u) * stride - lands) * smooth(0.55, 0.85, u); // near its end, from where the foot is
            // The place itself stays; how far that is from where the stride would land goes with the pace. Too far (setting off, slowing down): another.
            const away = (): number => stairs.s(l.treadAt.x, l.treadAt.z) - lands;
            // The line turned out another one (onto a winding stair), and no foot lies there: another too.
            let off = false;
            if (l.swing >= 0 && l.sure === 0 && l.looks !== stairs.looks) {
              const s = stairs.s(l.treadAt.x, l.treadAt.z), to = stairs.place(s, front, behind, NaN, 0);
              off = Math.abs(to - s) > 0.06;
              if (Math.abs(to - s) > 0.003 && !off) stairs.spot(to, l.treadAt), (l.treadY = stairs.h(to + mid)); // a little: clear of the riser again
            }
            l.looks = stairs.looks;
            if (l.swing < 0 || (u < 0.85 && (off || Math.abs(away()) > STAIR.shift + 0.02))) {
              const other = legs[l.sign < 0 ? 1 : 0];
              const to = stairs.place(lands, front, behind, Number.isNaN(other.treadY) ? NaN : stairs.s(other.treadAt.x, other.treadAt.z) + mid);
              stairs.spot(to, l.treadAt);
              l.treadY = stairs.h(to + mid);
              stairOut = stairs.going ? stairs.ahead(lands) - (to - lands) : 0;
              l.fromY = (Number.isNaN(floorWas) ? root.matrixWorld.elements[13] : floorWas) + l.off - l.over;
              if (l.swing < 0) l.leftY = l.fromY; // the tread it left (another place chosen in the air: from as high as it is by then)
              l.fromU = Math.min(0.9, u);
              l.sure = 0;
            }
            // On a winding stair the line only comes near to how it goes: towards its end the place is looked at on the ground itself, there where this foot comes.
            if (l.sure === 0 && u >= STAIR.sure) {
              l.sure = 1;
              const by = stairs.s(l.treadAt.x, l.treadAt.z) - on;
              stairs.go(l.treadAt.copy(l.planted).setY(0), by);
              l.treadY = stairs.sure(l.treadAt, footFwd.x, footFwd.z, mid, l.treadY, p.ground!);
            }
            const was = l.shift;
            l.shift += (Math.max(-STAIR.shift, Math.min(STAIR.shift, away())) - l.shift) * brought(by, u);
            // Its toes stay before the riser past the tread it comes down on.
            const top = Math.max(l.treadY, l.leftY) + 0.02;
            const toes = on + l.shift + front + STAIR.gap;
            if (stairs.h(toes) > top) l.shift -= Math.min(STAIR.shift, Math.max(0, toes - (stairs.wall(toes - front, toes) || toes)));
            // The line looked at anew: no leap of the foot, and no start at full speed.
            const asks = (l.shift - was) / dt;
            const most = Math.min(STAIR.moves + STAIR.quick * p.speed, Math.max(0, l.slides * Math.sign(asks)) + STAIR.starts * dt);
            l.slides = Math.max(-most, Math.min(most, asks));
            l.shift = was + l.slides * dt;
            l.swing = u;
            // Several treads up or down at once: the heel is not kicked up behind as well.
            const less = STAIR.flat * Math.min(1, Math.abs(l.treadY - l.fromY) / 0.5) * stairW * Math.max(0, Math.min(l.planted.y - root.matrixWorld.elements[13] - l.rest, l.toe ? l.clipToe.y - root.matrixWorld.elements[13] - l.toeRest - 0.03 : 0));
            l.less += Math.max(-STAIR.sink * dt, Math.min(STAIR.sink * dt, less - l.less)); // (bit by bit: another tread chosen in the air, the foot went 11 cm up at once)
          } else {
            if (l.swing >= 0 && at > l.leaves) l.treadY = NaN; // stopped in mid-air (they turn back, or stand): it never came there
            l.swing = -1;
            l.slides = l.less = 0;
            if (!lined) l.shift += (0 - l.shift) * k(6);
            else if (l.comes && climbs && !l.held && at < STAIR.stops) {
              // Down, but not yet at rest: it stays on its place.
              const from = stairs.s(l.put.x, l.put.z), most = (STAIR.moves + STAIR.quick * p.speed) * dt;
              l.shift = Math.max(from - STAIR.goesBack * dt, Math.min(from + most, stairs.s(l.treadAt.x, l.treadAt.z))) - on;
            } else l.comes = false;
          }
          if (l.swing >= 0 !== swung) l.cut = true; // (off its tread its knee bends so far and no further, all at once)
          // Up, the sole comes down flat, not the heel first; down, the ball of the foot first, and then the heel.
          const goes = Number.isNaN(l.treadY) ? 0 : l.treadY - l.fromY;
          const w = Math.abs(goes) < 0.05 || !l.toe || footFwd.dot(footWay) < 0.7 ? 0 : stairW * (l.swing >= 0 ? smooth(goes > 0 ? 0.55 : 0.4, 0.95, l.swing) : 1 - smooth(0, 0.18, at));
          // (They turned back, the tread is another one after all: over to that way of coming down bit by bit.)
          const most = STAIR.lays * dt;
          l.lays += Math.max(-most, Math.min(most, w - l.lays));
          l.tip += Math.max(-most * STAIR.tip, Math.min(most * STAIR.tip, (goes < 0 ? STAIR.tip * w : 0) - l.tip));
          l.point = l.lays > 0.001 ? Math.max(0, Math.atan2(l.clipToe.y - l.planted.y, l.ball) - Math.atan2(l.toeRest - l.rest, l.ball)) * l.lays + l.tip : 0;
          for (const q of [l.planted, l.clipToe]) lined ? stairs.go(q, l.shift * stairW) : q.addScaledVector(footWay, l.shift * stairW);
          l.put.copy(l.planted);
        }
      } else {
        stairOut = 0;
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          (l.shift = l.point = l.tip = l.lays = 0), (l.swing = -1), (l.treadY = NaN);
        }
      }
      // Each foot on the ground under it (a kerb, a stair, a slope): its target up or down by the difference from the
      // floor the figure stands on, the hips down as far as the lower foot needs. On the ground only, walking or standing.
      let footing = false;
      let treads = false; // the feet take the ground under them this frame
      let ends = NaN; // the floor where they will stand (HALT): on a stair it can be a few treads up or down from here
      const fold = foldY;
      foldY = Infinity; // none, until the legs are placed again (below)
      // Not in water over half a metre deep: past the bed you see a pond goes on down unseen (world/water.ts), so the bed
      // under a foot is over the floor they walk on and would bend the knees. Bit by bit, from a third of a metre.
      if (ikLegs && p.ground && alive && !riding && !flying && airW < 0.5 && swimW < 0.5 && ladW < 0.5 && !(lad && lad.hold > 0.5) && sitW < 0.5 && !onSeat && !(sitW > 0.01 && inAir) && wet < 0.5 && play?.hang === undefined) { // (on a swing's seat, or leapt from it, from the first rung on, and on a rope, the feet look for no ground: over a roof close under it the hips went 30 cm down to that, and letting themselves down to their hands they stayed up to a metre over the rope)
        const floor = root.matrixWorld.elements[13];
        const bed = 1 - smooth(0.3, 0.5, wet);
        treads = true;
        ends = sets && rest ? p.ground(rest.x, rest.z, floor) : floor;
        // The figure a stair lower or higher than a frame ago: each foot starts from where it was in the world, not
        // from as far over the floor as it was.
        const sunk = Math.abs(floorWas - floor) <= FOOTING.most ? floorWas - floor : 0;
        floorWas = floor;
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          l.off += sunk;
          // Held (LOCK, as it was last frame): where it is held.
          const hw = lockW > 0.01 ? smooth(0, 1, l.w) : 0;
          let ax = l.planted.x + (l.at.x - l.planted.x) * hw;
          let az = l.planted.z + (l.at.z - l.planted.z) * hw;
          // Up on its held toes (LOCK, last frame): the ankle where it puts them, the toes where they are held.
          const tw = lockW > 0.01 && l.toe && l.step < 0 ? smooth(0, 1, l.toeW) : 0;
          footToe.copy(l.clipToe);
          if (tw > 0) {
            ax += (l.toeAt.x - (footToe.x - l.planted.x) - ax) * tw;
            az += (l.toeAt.z - (footToe.z - l.planted.z) - az) * tw;
          }
          const mid = sets ? HALT.mid : 0;
          let tread = p.ground(ax + footFwd.x * mid, az + footFwd.z * mid, floor);
          // (A foot that stands stays on its tread: braking or turning round, its ankle comes forward over its toes to the edge, and it sank to the tread below.)
          if (l.step < 0 && Math.abs(tread - l.stood) > 0.02 && (sets ? Math.abs(p.ground(ax, az, floor) - l.stood) < 0.02 : pivot.on && (l.held || l.toeHeld) && l.stood > tread && l.stood - tread < STAIR.most)) tread = l.stood;
          const d = tread - floor;
          // Past `most` a ledge: the foot as the clip has it. Not the ground it is on already, or lower ground than that:
          // there the body went down, the foot not up.
          const on = Math.abs(d) <= FOOTING.most || (d > 0 && d <= FOOTING.most + FOOTING.keep && tread <= l.stood + 0.02);
          l.stood = on ? tread : NaN;
          let want = on ? d : 0;
          const top = Math.max(FOOTING.most, want + FOOTING.rise); // the toes: one step over the foot's own
          let most = Math.max(fold, tread + l.rest) - l.planted.y; // up to the fold of the leg, or onto its tread
          if (l.step >= 0 && lockW > 0.01) {
            // LOCK, a step to where it will stand: up onto the ground there from its start, not once it is in the riser.
            const goal = Math.max(p.ground(l.goal.x, l.goal.z, floor), l.toe ? p.ground(footToe.x + l.goal.x - l.planted.x, footToe.z + l.goal.z - l.planted.z, floor) : -Infinity) - floor;
            if (goal > want && goal <= top) (want = goal), (most = Math.max(most, floor + goal + l.rest - l.planted.y));
          }
          if (l.toe) {
            // The toes over a higher step: the foot up onto it. In the air, a little ahead of them too.
            footToe.x += ax - l.planted.x;
            footToe.z += az - l.planted.z;
            const toeUp = p.ground(footToe.x, footToe.z, floor) - floor;
            most = Math.max(most, floor + toeUp + l.toeRest - footToe.y); // or its toes, as the clip points them, onto theirs
            if (toeUp > want && toeUp <= top) want = toeUp;
            if (l.planted.y - floor - l.rest > LOCK.ground && p.speed > LOCK.still) {
              footWay.copy(fwd).multiplyScalar(p.forward).addScaledVector(right, p.side).setY(0);
              if (footWay.lengthSq() > 1e-4) footToe.addScaledVector(footWay.normalize(), FOOTING.ahead);
              const aheadUp = p.ground(footToe.x, footToe.z, floor) - floor;
              most = Math.max(most, floor + aheadUp + l.toeRest - footToe.y); // and over the step they are coming to
              if (aheadUp > want && aheadUp <= top) want = aheadUp;
            }
          }
          if (want > 0) want = Math.min(want, Math.max(0, most));
          let ease = FOOTING.ease * (want > l.off ? FOOTING.up : 1), lands = NaN;
          if (sets && l.stand && l.step >= 0 && lockW > 0.01) {
            // HALT: with its step to the ground where it will stand, up first, down all along; and over the edges between. (Down last, as in a
            // stride, both feet hung 58 cm over their treads as the body went down a flight.)
            const to = p.ground(l.goal.x + footFwd.x * mid, l.goal.z + footFwd.z * mid, floor);
            const over = Math.max(p.ground(ax - footFwd.x * STAIR.heel, az - footFwd.z * STAIR.heel, floor), p.ground(ax + footFwd.x * STAIR.toes, az + footFwd.z * STAIR.toes, floor));
            if (Math.min(Math.abs(to - floor), Math.abs(to - ends)) <= FOOTING.most) (want = l.fromY + (to - l.fromY) * (to > l.fromY ? swungUp(l.step, true) : smooth(0, 1, l.step)) - floor), (lands = to);
            want = Math.max(want, Math.min(over, Math.max(to, l.fromY)) - floor); // (its heel still over a higher tread: as high as it set out from)
            l.climbs = to > l.fromY + 0.05;
            l.off += Math.max(-STAIR.sink * dt, Math.min(STAIR.raise * dt, want - l.off));
            ease = 0;
          }
          if (l.swing >= 0 && stairW > 0.5) {
            // STAIRS: from the tread it left to the one it comes down on, over the edges between.
            if (!l.led) l.led = l.cut = true;
            const s = stairs.s(ax, az);
            footWay.set(-Math.sin(p.yaw + wayOff), 0, -Math.cos(p.yaw + wayOff));
            const over = footOver(footFwd.dot(footWay));
            const wide = stairs.wide(ax, az);
            const edge = Math.max(stairs.line(s - over.back * wide), stairs.line(s), stairs.line(s + over.front * wide));
            const rises = l.treadY - l.fromY > 0.05;
            const path = l.fromY + (l.treadY - l.fromY) * swungUp((l.swing - l.fromU) / (1 - l.fromU), rises) + (rises ? STAIR.clear * smooth(0.1, 0.5, l.swing) * (1 - smooth(0.7, 1, l.swing)) : 0);
            const under = Math.max(0, edge - path) * (1 - smooth(0.6, 0.9, l.swing)); // over the edges of the treads on its way
            l.over += Math.max(-STAIR.sink * dt, Math.min(STAIR.raise * dt, under - l.over));
            want = Math.max(path + l.over - floor, l.off - STAIR.falls * dt);
            // No lower than the treads under its ankle and its toes, as the clip points them, there where it is drawn (ONWARD).
            const ball = l.toe ? (l.clipToe.x - l.planted.x) * footWay.x + (l.clipToe.z - l.planted.z) * footWay.z : 0;
            const ankle = s + (l.strays.off[0] * footWay.x + l.strays.off[2] * footWay.z) * wide;
            const toe = ankle + ball * wide;
            const flat = Math.min(1, Math.abs(ball) / l.ball); // the foot: 1 level, 0 the toes straight down
            l.nose = Math.max(over.front - STAIR.toes, ball + 0.02 + 0.07 * flat);
            const top = Math.max(l.treadY, l.leftY); // (past the tread it comes down on it stays before the riser)
            l.need = Math.max(Math.min(top, Math.max(stairs.h(ankle), stairs.h(ankle - over.back * 0.7 * wide))) + l.rest, Math.min(top, Math.max(stairs.h(toe - 0.03), stairs.h(toe), stairs.h(ankle + l.nose * wide))) + (l.toe ? l.toeRest + l.planted.y - l.clipToe.y + l.ball * Math.sin(l.point) + 0.065 * (1 - flat) : 0));
            // (and for the edge it comes to next)
            l.soon = l.need + Math.max(0, Math.min(top, stairs.h(ankle + (l.nose + Math.min(STAIR.sees, Math.max(0, l.moves.dot(footWay)) * STAIR.early)) * wide)) - Math.min(top, stairs.h(ankle + l.nose * wide)));
            ease = Infinity;
          } else {
            (l.over = 0), (l.led = false);
            // STAIRS: standing, on the tread it came down on. (Not while it is still drawn on another: LOCK lets go of it bit by bit as they turn back.)
            const there = !stairs.at.length || Math.abs(stairs.s(ax, az) - stairs.s(l.treadAt.x, l.treadAt.z)) < STAIR.there;
            if (stairW > 0.5 && !Number.isNaN(l.treadY) && there && Math.abs(l.treadY - floor) < FOOTING.most + FOOTING.keep) (want = l.treadY - floor), (l.stood = l.treadY), (ease = 40);
          }
          const by = (want * bed - l.off) * k(ease), fast = ease < Infinity ? FOOTING.quick * dt : Infinity;
          l.off += Math.max(-fast, Math.min(fast, by));
          l.lands = Number.isNaN(lands) ? floor + l.off : lands;
          if (Math.abs(l.off) > 0.005) footing = true;
        }
      } else {
        floorWas = NaN;
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          l.off += (0 - l.off) * k(FOOTING.ease);
          l.lands = root.matrixWorld.elements[13] + l.off;
          l.stood = NaN;
          if ((wet >= 0.5 || onSeat || play?.hang !== undefined) && Math.abs(l.off) > 0.005) footing = true;
        }
      }
      flatW = Math.max(0, Math.min(1, flatW + (footing ? -dt / 0.1 : dt / 0.2)));
      if (ikLegs && deathW < 0.99 && (coilW > 0.005 || crouchW > 0.005 || airW > 0.005 || flyW > 0.005 || swimW > 0.005 || ladW > 0.005 || sitW > 0.005 || riding || dip > 0 || footing || lockW > 0.01 || playW > 0.005 || kick)) {
        const live = 1 - deathW;
        if (sit && !swingW && !benchW) slideY = root.matrixWorld.elements[13];
        seatY = root.matrixWorld.elements[13];
        if (sitW > 0.005 && !swingW && !benchW) seatY = Math.max(seatY, Math.min(slideY, seatY + 0.5)); // from the slide, not from the ground under its end
        const sitDrop = sitW > 0.005 ? sitW * Math.max(0, worldPos(hips, v).y - seatY - (benchW ? benchTop + BENCH.hips : swingW ? SWING.hips : SIT.hips)) * (benchW ? benchK : 1) : 0; // SIT: down onto the slide
        // FOOTING: the hips down as far as the lower foot needs. Crouched, no further than a knee has room over the ground
        // under it, and up where a knee is over a higher step: down on one knee on a stair the hips went 20 to 38 cm into
        // the treads after the back foot, the knees with them (measured 20 Dec 2026).
        // A foot behind the body that the clip has in the air has that far to come down before the hips have to: sprinting
        // up a stair the back foot is over a lower tread while it is kicked up behind, and the hips went down after it
        // each stride (0,55 to 0,92 m over the floor, a knee and the toes 4 cm into a tread; measured 20 Dec 2026).
        // Behind, the way the figure goes: going down, the lower foot is the one ahead and about to land, and the hips
        // go down to it as they did. Not crouched: there the knees decide (below).
        footWay.copy(fwd).multiplyScalar(p.forward).addScaledVector(right, p.side).setY(0);
        const going = footing && crouchW < 1 && footWay.lengthSq() > LOCK.still * LOCK.still;
        if (going) footWay.normalize();
        const e0 = root.matrixWorld.elements;
        const lift = (l: (typeof legs)[number]): number =>
          going ? Math.max(0, l.planted.y - e0[13] - l.rest) * (1 - smooth(0, 1, l.w) * lockW) * (1 - crouchW) * smooth(0, FOOTING.behind, (e0[12] - l.planted.x) * footWay.x + (e0[14] - l.planted.z) * footWay.z) : 0;
        // Jumping off (`leaving`) they go up with the body at once: the legs stretch after it and let go of the ground (held
        // down until the pose in the air took over, they waited five frames and went up 25 cm in one: measured 25 Dec 2026).
        const leaving = p.vy > 0.5 ? (inAir ? 1 : smooth(0.01, 0.05, p.air)) : 0;
        let step = footing ? Math.max(0, -legs[0].off - lift(legs[0]), -legs[1].off - lift(legs[1])) * (1 - leaving) : 0;
        if (stairW > 0.01) {
          // STAIRS: the hips along the flight's slope, a little lower the steeper it is.
          const s = stairs.s(e0[12], e0[14]);
          stairLow += (Math.abs(stairs.steep(s)) * (STAIR.low + STAIR.lower * Math.max(0, p.speed - 1.4)) - stairLow) * k(8);
          step += (e0[13] - stairs.ramp(s) + stairLow - step) * stairW;
        } else stairLow = 0;
        // HALT: standing, the hips over the lower foot, up as well where both feet stand higher than the body's middle: a foot on
        // its way, by the tread it goes to (as high as they still were, coming to a stand on the way down a flight the hips rose 43 cm
        // over where they belong). Not on a bike or in a car: there they stay in their seat, up a hill and down it (they came 40 cm late off a jump).
        const rests = sets && airW < 0.01 && !riding;
        const lie = Math.min(legs[0].lands, legs[1].lands);
        if (rests) step = e0[13] - lie;
        // (A foot that stands on another tread than its fellow stands ahead of the body as well: the hips as much lower as its leg is short.)
        let short = -Infinity;
        if (rests && Math.abs(legs[0].lands - legs[1].lands) > 0.02) for (const l of legs) if (l.stand && (l.step < 0 ? l.held : l.step > 0.6)) short = Math.max(short, l.strain);
        hipGives = Math.max(0, Math.min(HALT.gives, hipGives + (short > -Infinity ? short + 0.003 : -hipGives) * k(14)));
        // ONWARD: going, a foot let go or set on another tread takes the hips there bit by bit. (Coming to a stand `level` does.)
        // Off the ground they go by the body, and down on it again by the treads, on from where they were drawn either way.
        const aloft = dt > 0 ? inAir || leaving > 0 : hipOff;
        hipTo[0] = aloft ? -step : e0[13] - step;
        if (rests || moved || riding || Number.isNaN(hipRoot)) hipLine.clear();
        else if (aloft !== hipOff) {
          // (Less what the body itself went up or came down since: not the tread it was set on as well.)
          const rose = e0[13] - hipRoot, by = hipWas[0] - (e0[13] - step);
          hipBy[0] = aloft ? by + (rose > 0 ? Math.min(rose, p.air) : Math.max(rose, 2 * Math.min(0, p.vy) * dt)) : by > 0 ? Math.max(0, by + Math.min(0, rose)) : by;
          hipLine.from(hipTo, hipBy);
        } else if (aloft) hipLine.step(dt, hipTo);
        else hipLine.follow(dt, hipTo, hipWas, hipWent);
        hipTo[0] += hipLine.off[0] + (aloft ? e0[13] : 0);
        (hipOff = aloft), (hipRoot = e0[13]);
        hipWent[0] = dt > 0 ? (hipTo[0] - hipWas[0]) / dt : 0;
        hipWas[0] = hipTo[0];
        const even = e0[13] - level.to(hipTo[0], rests, dt);
        step = even + (step - even) * (onSeat ? smooth(0, 0.3, sitW) : smooth(0, 0.1, play?.hang ?? 0)); // (the way up onto a seat is no stair, nor the way down off a rope: the hips waited under it, and over it)
        if (crouchW > 0.01 && kneeMost < step) step += (kneeMost - step) * crouchW;
        // LEAN: down over the knees, setting off and more so stopping.
        const lean1 = (-tipX * Math.sin(p.yaw) - tipZ * Math.cos(p.yaw)) * lockW;
        const leans = lean1 > 0 ? LEAN.low[0] * Math.min(1, lean1 / LEAN.ahead) : LEAN.low[1] * Math.min(1, -lean1 / LEAN.back);
        const drop = (CROUCH_DROP * crouchW * ownCrouch + dip + COIL.drop * coilW + sitDrop + step + hipGives + PIVOT.drop * pivot.size * pivot.weight + leans + recoil.sink + jolt.sink + (playOf?.drop ?? 0) * playW + (kick?.sink ?? 0) - hipsUp) * live;
        const ride = riding ? 1 : 0;
        const bob = flyW * Math.sin(clock * 1.7) * 0.04;
        // IDLE: the weight from one leg to the other, the hips a little lower over the one that takes it.
        const sway = idleW > 0.01 && lockW > 0.5 ? Math.sin((Math.PI * 2 * clock) / IDLE.period + idleSeed) * IDLE.sway * idleW * armedW : 0; // (without a gun the recorded stand has a sway of its own)
        if (Math.abs(drop) > 1e-3 || bob !== 0 || sway !== 0) {
          worldPos(hips, v);
          v.y -= drop - bob + Math.abs(sway) * 0.3;
          v.addScaledVector(right, sway);
          jolt.push(v);
          if (swingW) v.addScaledVector(fwd, -SWING.behind * sitW * live);
          hips.position.copy(hips.parent!.worldToLocal(v));
          hips.updateMatrixWorld(true);
        }
        // Leaning: forward crouching, into the flight when flying.
        const cycling = riding && p.bike ? p.bike : null;
        const deskLean = benchDesk ? deskW * Math.min(DESK.lean, BENCH.back + 0.05 + Math.max(0, benchDesk[1] + (benchDesk[2] ?? DESK.on) - DESK.arm) * 1.9) : 0;
        const benchLean = benchW ? BENCH.bend * Math.sin(Math.PI * benchK) - BENCH.back * benchK + BENCH.fore.lean * benchWay[0] + BENCH.out.lean * benchWay[1] + deskLean : 0;
        let lean = CROUCH_LEAN * crouchW * ownCrouch * live - (benchW ? -benchLean : swingW ? (SWING.back + SWING.more * swingKick) * (ropeW / Math.max(sitW, 1e-6)) : SIT.back) * sitW - FALL.back * fallW + ROLL.bend * rollW * live + flyW * 0.35 * Math.max(0, Math.min(1, p.forward / 3)) + (cycling ? cycling.lean ?? 0.3 : 0) + dip * 1.5; // on a bike, over the bars; landing, over the knees
        if (rollW > 0.01) rotateWorld(neck, right, -ROLL.chin * rollW * live);
        if (swingW && sitW > 0.01) {
          // SWING: the head stays nearer upright than the back and the ropes.
          const nod = (swingA + SWING.back + SWING.more * swingKick) * SWING.level * sitW * live;
          rotateWorld(neck, right, -nod * 0.5);
          rotateWorld(head, right, -nod * 0.5);
        }
        if (benchW && sitW > 0.01) {
          // BENCH: the head up over the bend, the eyes ahead.
          const nod = benchLean * BENCH.level * sitW * live;
          rotateWorld(neck, right, nod * 0.5);
          rotateWorld(head, right, nod * 0.5);
        }
        onto = saddle;
        const seatLean = saddle ? seatOnHorse(saddle, rideW) : 0; // on a horse, as its gait asks
        lean += seatLean;
        rotateWorld(spine[0], seatRight, -lean);
        if (kick) {
          rotateWorld(spine[0], right, kick.lean * live);
          rotateWorld(spine[0], UP, -kickLeg * kick.turn * live);
        }
        if (seatLean > 0) {
          // Leaning over the horse the head stays up, looking ahead.
          rotateWorld(neck, right, seatLean * 0.4);
          rotateWorld(head, right, seatLean * 0.4);
        }
        if (cycling) {
          // Over a bike's bars too: eyes on the road, not on the wheel.
          const nod = cycling.lean ?? 0.3;
          rotateWorld(neck, seatRight, nod * 0.35);
          rotateWorld(head, seatRight, nod * 0.5);
          if (cycling.head) for (const [b, share] of [[neck, 0.4], [head, 0.6]] as const) {
            // Level in a bend, looking round it (world/bikeBody.ts).
            rotateWorld(b, seatFwd, cycling.head[1] * share);
            rotateWorld(b, UP, cycling.head[0] * share);
          }
          if (cycling.stands) {
            // Standing on one foot: the back upright again over the leaning bike.
            for (const b of spine) rotateWorld(b, seatFwd, BIKE.back * cycling.stands);
            rotateWorld(head, seatFwd, BIKE.back * cycling.stands);
          }
        }
        // Feet: where the clip put them; in the air drawn up (less as they drop fast), flying
        // hanging back, on a horse in the stirrups.
        const tuck = airW * (1 - 0.6 * smooth(-1, -5, p.vy)) * (1 - fallW); // FALL: reaching down instead
        const overNow = smooth(OVER_TUCK.from[0], OVER_TUCK.from[1], p.air) * (1 - smooth(OVER_TUCK.to[0], OVER_TUCK.to[1], p.air)) * (1 - smooth(OVER_TUCK.fall[0], OVER_TUCK.fall[1], p.vy));
        overW += (overNow - overW) * (1 - Math.exp(-OVER_TUCK.ease * dt));
        const over = airW * overW * (1 - fallW);
        // A running jump leads with one knee; one from standing brings both up together, the feet under the hips (it
        // took the stance's feet, one ahead of the other, and the running jump's lead: Yoshi, 18 Dec 2026).
        const hop = smooth(0.8, 2.2, p.speed);
        if (airW > 0.01) worldPos(hips, under);
        const kneel = crouchW * (1 - go) * live * ownCrouch; // crouching still: the back foot up on its ball
        const trail = flyW * 0.2;
        // LOCK: each foot down in the clips holds its place; standing, the one furthest off steps first, one at a time.
        const floorY = root.matrixWorld.elements[13];
        const footTurn = wrap(Math.atan2(footFwd.x, footFwd.z) - Math.atan2(fwd.x, fwd.z)); // WARP
        const legsYaw = Math.atan2(footFwd.x, footFwd.z);
        const held = lockW > 0.01 && !riding;
        /** HALT: how much of its sole's way to level a foot has gone (0..1), stepping to a stand or down. */
        const levelOf = (l: (typeof legs)[number]) => l.sole * smooth(0, 1, l.flat) * smooth(0, 0.25, goEase) * lockW * live;
        /** HALT: how far up from level a foot points as it does (rad; under 0: down). */
        const pointsOf = (l: (typeof legs)[number]) => l.hangs + (Math.atan2(l.toeRest - l.rest, l.ball) - l.hangs) * levelOf(l);
        /** ONWARD: how far a foot is drawn pointing down, its own way asking for `points` and its toes bent up `bends` (rad). */
        const nods = (l: (typeof legs)[number], points: number, bends: number) => {
          (nodTo[0] = points), (nodTo[1] = bends);
          if (l.cut && !l.spun) l.nods.cut(dt, nodTo, l.nod, l.nodding);
          else l.nods.step(dt, nodTo);
          // (MOVE: as one is over, how it pointed last is from before it: no speed comes of that.)
          for (let i = 0; i < 2; i++) (l.nodding[i] = l.spun ? 0 : (nodTo[i] + l.nods.off[i] - l.nod[i]) / Math.max(dt, 1e-3)), (l.nod[i] = nodTo[i] + l.nods.off[i]);
          return l.nod[0];
        };
        /** ONWARD: into `at`, where its ankle's way has it: where it is drawn. There the ground holds it from now on. (That way just another one: where it was on its way to.) */
        const drawnAt = (l: (typeof legs)[number], at: THREE.Vector3) => {
          const x = l.strays.take(0), z = l.strays.take(2);
          if (l.cut && l.last.x > -Infinity) at.set(l.last.x + l.moves.x * dt, 0, l.last.z + l.moves.z * dt);
          else (at.x += x), (at.z += z);
        };
        const mixing = held && !comesRound ? Math.min(1, Math.max(4 * goEase * (1 - goEase), 4 * crouchW * (1 - crouchW), veer * goEase) * 1.5) : 0; // CLEAR
        if (playing) for (const l of legs) Object.assign(l, { held: false, stand: false, w: 0, step: -1, lift: 0, toeHeld: false, toeNew: false, toeW: 0, flat: 0, sole: 0, round: 0 }); // (MOVE: they stand by themselves)
        else if (held) {
          // Standing: slow and not setting off. A standing step under way when they set off gives way to the stride.
          const still = halt || (p.speed < LOCK.still && p.speed <= lockSpeed + 0.02);
          if (played && !moved) for (let i = 0; i < legs.length; i++) {
            // MOVE: it is over: a foot on the ground stays there, on its toes and turned as it was drawn (PUSH: its heel up).
            const l = legs[i], { down, at, ball, q } = mover!.feet[i];
            l.toeAt.copy(ball).applyQuaternion(q).add(at).setY(0);
            _q.setFromRotationMatrix(l.drew[0]);
            swimT.copy(ball).applyQuaternion(_q);
            pointed(l, _q, swimT, nodAt);
            l.spin = wrap(nodAt.heads - l.heads);
            l.spins.from(NOWHERE, asTurn(footQ.copy(_q).multiply(l.foot.getWorldQuaternion(footR).invert()), footTurns).toArray(wasAt)); // (to a hair below, once the rest of it is known)
            if (!down) continue;
            (l.held = true), (l.w = 1);
            l.at.set(l.toeAt.x - swimT.x, 0, l.toeAt.z - swimT.z);
            l.atYaw = legsYaw + l.spin;
            headed(l);
            if (l.toe) Object.assign(l, { toeHeld: true, toeNew: false, toeW: 1 });
          }
          const here = (l: (typeof legs)[number]) => drawnAt(l, l.at);
          const letGo = (l: (typeof legs)[number]) => {
            l.held = false;
            l.lag.set(l.at.x - atX, 0, l.at.z - atZ); // (it comes along with the body, but doesn't turn with it: whirling round, that threw it)
            l.lagYaw = wrap(l.atYaw - legsYaw);
            l.gap = Math.hypot(l.at.x - l.planted.x, l.at.z - l.planted.z);
            l.fade = Math.max(LOCK.release, l.gap / LOCK.catch, Math.abs(l.lagYaw) / LOCK.spin);
          };
          if (p.speed > LOCK.going && !halt) for (const l of legs) if (l.step >= 0 && l.stand) Object.assign(l, { step: -1, lift: 0, cut: true }), letGo(l);
          const off = (l: (typeof legs)[number]) => Math.max(Math.hypot((sets ? l.target.x : l.at.x) - l.goal.x, (sets ? l.target.z : l.at.z) - l.goal.z) / LOCK.reach, Math.abs(wrap(legsYaw - l.atYaw)) / LOCK.turn, sets && l.poor ? 1.1 : 0);
          /** HALT: a step to stand on, from where the foot is drawn. */
          const setDown = (l: (typeof legs)[number], more = 0, ahead = 0, first = false) => {
            l.fromYaw = legsYaw + (l.w > 0 ? wrap(l.atYaw - legsYaw) * smooth(0, 1, l.w) : 0);
            l.byYaw = 0;
            l.from.set(l.target.x, 0, l.target.z);
            l.high = Math.max(0, l.target.y - floorY - l.off - l.rest);
            l.fromY = floorY + l.off;
            l.climbs = false;
            l.goal.sub(l.room).sub(l.past).add(l.past.set(vx * ahead, 0, vz * ahead));
            if (p.ground) findRoom(l, floorY, armedW - relaxed, p.ground);
            l.goal.add(l.room);
            const far = Math.hypot(l.goal.x - l.from.x, l.goal.z - l.from.z);
            const goes = Math.max(far, Math.abs(wrap(legsYaw - l.fromYaw)) * HALT.about); // (turning on the spot it is its toes that go)
            l.arch = Math.max(0, HALT.lift * Math.min(1, goes / HALT.far) - l.high);
            l.toes = HALT.toes * Math.min(1, goes / HALT.far);
            l.time = HALT.time + HALT.by * (goes + l.high) + more;
            if (settling?.m) {
              // SETTLE: from a run the first is down well before they stand, the other beside it as they do.
              const { first: [least, metre], second, high } = real!.SETTLE;
              l.time = first ? least + metre * goes : Math.max(second, settling.secs);
              if (!first) l.arch = Math.max(0, high * Math.min(1, goes / HALT.far) - l.high * 0.5);
            }
            l.poor = false;
            l.out = l.outs[0] + (l.outs[1] - l.outs[0]) * (armedW - relaxed);
            // A foot on its way goes on from the speed it has (no further than it can stop in).
            l.swings.copy(l.moves).multiplyScalar(l.time);
            const on = Math.hypot(l.swings.x, l.swings.z);
            const most = l.high > 0.01 ? Math.min(1, (2.5 * far) / Math.max(1e-3, on)) : 0;
            l.swings.set(l.swings.x * most, l.high > 0.01 ? Math.max(-2.5 * l.high, Math.min(HALT.lift, l.swings.y)) : 0, l.swings.z * most);
            Object.assign(l, { step: 0, stand: true, held: true, toeHeld: false, toeNew: false, toeW: 0, cut: true });
          };
          if (sets && halt && !halted) {
            const up = legs.filter((l) => l.step < 0 && !l.held && !l.toeHeld);
            const behind = up.length === 2 && (legs[0].target.x - legs[1].target.x) * vx + (legs[0].target.z - legs[1].target.z) * vz > 0 ? legs[1] : legs[0];
            const brake = settling?.m ? HALT.ahead[0] : HALT.ahead[0] + (HALT.ahead[1] - HALT.ahead[0]) * smooth(1.2, 2.45, p.speed) + (HALT.ahead[2] - HALT.ahead[1]) * smooth(2.45, 3.5, p.speed);
            for (const l of up) setDown(l, up.length === 2 && l === behind ? HALT.after : 0, up.length === 2 && l === behind ? 0 : brake / Math.max(1e-3, p.speed), l !== behind || up.length === 1);
          }
          if (rounding) {
            // PIVOT: the one foot stays where it is drawn now, the other comes round to the front.
            (pivotYaw = legsYaw), (pivotBy = 0);
            for (let i = 0; i < legs.length; i++) {
              const l = legs[i];
              const was = l.step >= 0 ? 1 : smooth(0, 1, l.w);
              l.at.set(l.planted.x + (l.at.x - l.planted.x) * was, 0, l.planted.z + (l.at.z - l.planted.z) * was);
              if (l.toeW > 0) l.at.lerp(swimT.set(l.planted.x + l.toeAt.x - l.clipToe.x, 0, l.planted.z + l.toeAt.z - l.clipToe.z), smooth(0, 1, l.toeW));
              here(l);
              l.atYaw = legsYaw + wrap(l.atYaw - legsYaw) * was;
              l.fromYaw = l.atYaw;
              l.byYaw = 0;
              Object.assign(l, { held: true, w: 1, stand: false, lift: 0, cut: true });
              if (l.sign === pivot.foot) {
                l.step = -1;
                if (l.toe && !(l.toeHeld && l.toeW === 1)) (l.toeHeld = l.toeNew = true), (l.toeWas = 0);
                l.toeW = l.toe ? 1 : 0;
              } else {
                l.step = 0;
                l.toeHeld = l.toeNew = false;
                l.toeW = 0;
                l.from.copy(l.at);
              }
            }
          }
          for (let i = 0; i < legs.length; i++) {
            const l = legs[i];
            if (l.step >= 0) continue; // stepping: its toes let go when the step began
            if (pivot.on && l.sign === pivot.foot) {
              pivotBy += wrap(legsYaw - pivotYaw - pivotBy); // (past half round too: back and on to the side, it swung back)
              const round = Math.max(0, pivotBy * pivot.round);
              l.atYaw = l.fromYaw + pivot.round * Math.min(ROUND.foot, round); // (from where it points: the legs may be well round already)
              if (l.toeHeld && l.toeNew) continue; // its toes come down first: from there on
              const under = l.toeHeld ? l.toeAt : l.at;
              pivot.trails((root.matrixWorld.elements[12] - under.x) * pivot.x + (root.matrixWorld.elements[14] - under.z) * pivot.z);
              continue;
            }
            // (HALT: a foot on the ground stays there until its step, whatever the stride fading out does.)
            // (Killed, they are held no longer: held where they were drawn as the fall came in, a foot went 60 cm in one picture.)
            const toesDown = alive && !!l.toe && ((halt && l.toeHeld) || l.clipToe.y - floorY - l.toeRest < LOCK.ground);
            // Down on one knee, getting down to it and up from it, a foot turns over its ball, which stays where it is.
            const ball = toesDown && duck > 0.01 && goEase < LOCK.push && l.planted.y - floorY - l.rest < LOCK.ground + LOCK.ball;
            const down = alive && (ball || (halt && l.held) || l.planted.y - floorY - l.rest < LOCK.ground + (still ? LOCK.ball * duck : 0));
            if (down && !l.held) {
              // Down again: held where it is drawn now (still part held where it was, if it had only just let go).
              l.held = true;
              const was = smooth(0, 1, l.w);
              l.at.set(l.planted.x + (l.at.x - l.planted.x) * was, 0, l.planted.z + (l.at.z - l.planted.z) * was);
              // Its toes held (as in a turn round: the toes hold through it, the heel comes down as they slow): where they
              // put the ankle, not where the clips have it.
              if (l.toeW > 0) l.at.lerp(swimT.set(l.planted.x + l.toeAt.x - l.clipToe.x, 0, l.planted.z + l.toeAt.z - l.clipToe.z), smooth(0, 1, l.toeW));
              here(l);
              if (!l.toeHeld) l.toeW = 0; // (what was left of their old hold is in that: let go a metre back, it went on pulling and threw the foot 50 cm)
              l.atYaw = legsYaw + wrap(l.atYaw - legsYaw) * was + l.spin;
              if (l.spins.left) headed(l);
            } else if (!down && l.held && !(mover?.broken && mover.w > real!.MOVE.keeps)) letGo(l); // the clips lift it: it follows them again (as a move is broken off not yet: let go for five pictures it came 9 cm along the ground)
            if (!l.held && l.w > 0) {
              l.at.set(atX + l.lag.x, 0, atZ + l.lag.z);
              l.atYaw = legsYaw + l.lagYaw;
            }
            l.w = l.held ? 1 : Math.max(0, l.w - dt / l.fade);
            // Moving: the ball of the foot held where it is drawn as the toes come down; the heel comes up about it.
            // They let go when the clips lift the toes, or slowing down once the heel holds the foot (standing, the heel's
            // hold alone, which turns the foot about the ankle).
            const moving = p.speed > LOCK.still || ball;
            // On its ball the ankle's own place goes with it, so that nothing pulls it back once the heel is down.
            if (ball && l.held && l.toeHeld && !l.toeNew) {
              toeOver(l, legsYaw, lockW * live);
              l.at.set(l.toeAt.x - swimT.x, 0, l.toeAt.z - swimT.z);
            }
            if (!l.toeHeld && toesDown && moving) (l.toeHeld = l.toeNew = true), (l.toeWas = l.toeW); // held where it is drawn this frame (below)
            else if (l.toeHeld && (!toesDown || (!moving && l.held))) {
              l.toeHeld = false;
              l.toeGap = Math.hypot(l.toeAt.x - l.clipToe.x, l.toeAt.z - l.clipToe.z);
              // (They are there before the stride has this foot down again: the left at its beginning, the right half way through it.)
              const soon = p.speed > LOCK.still && go > 0.5 ? (Math.max(0, ((l.sign < 0 ? 1.95 : 1.45) - phase) % 1) * stride) / p.speed : Infinity;
              l.toeFade = Math.max(LOCK.release, Math.min(l.toeGap / LOCK.catch, soon));
              l.toeLag.set(l.toeAt.x - atX, 0, l.toeAt.z - atZ);
            }
            if (!l.toeHeld && l.toeW > 0) l.toeAt.set(atX + l.toeLag.x, 0, atZ + l.toeLag.z);
            l.toeW = l.toeHeld ? 1 : Math.max(0, l.toeW - dt / l.toeFade);
          }
          // One foot steps at a time: standing, the one furthest off; moving, one left far behind.
          // (Crouching, sooner: getting up off one knee, the back foot stayed down until it trailed 90 cm behind.)
          if (sets) {
            const [a, b] = legs;
            const far = a.step >= 0 ? b : b.step >= 0 ? a : off(a) >= off(b) ? a : b;
            const other = far === a ? b : a;
            // (Down a flight the one left behind on a higher tread comes soon after the other: the hips go down past it, and took it into the step.)
            const lifts = settling?.m ? real!.SETTLE.lifts : far.lands - other.lands > 0.05 ? HALT.soon : HALT.next;
            if (far.step < 0 && (far.held || far.toeHeld) && (other.step < 0 ? other.held || other.toeHeld : other.step > lifts) && off(far) > 1) setDown(far);
          } else if (legs.every((l) => l.step < 0)) {
            const far = off(legs[0]) >= off(legs[1]) ? legs[0] : legs[1];
            if (far.held && (still ? legs.every((l) => l.held) && off(far) > 1 : off(far) > LOCK.stretch - 1.3 * duck)) {
              far.step = 0;
              far.stand = still;
              far.time = LOCK.time;
              far.high = 0;
              far.arch = LOCK.lift;
              // The toes let go with it (held, they would pull the foot back where it stood once the step is done).
              far.toeHeld = far.toeNew = false;
              far.toeW = 0;
              far.cut = true;
              far.from.copy(far.at);
              far.fromYaw = far.atYaw;
              far.byYaw = 0;
            }
          }
          for (let i = 0; i < legs.length; i++) {
            const l = legs[i];
            if (l.step < 0) continue;
            l.step = pivot.on && !l.stand ? Math.max(l.step, pivot.done * 0.999) : Math.min(1, l.step + dt / (l.stand ? l.time : LOCK.time));
            const e = l.step * l.step * (3 - 2 * l.step);
            const to = l.stand ? l.goal : l.planted;
            const on = l.stand ? l.step * (1 - l.step) ** 2 : 0;
            const far = l.stand && l.climbs ? smooth(0.2, 1, l.step) : e; // up a step it goes up first
            l.at.set(l.from.x + (to.x - l.from.x) * far + l.swings.x * on, 0, l.from.z + (to.z - l.from.z) * far + l.swings.z * on);
            l.byYaw += wrap(legsYaw - l.fromYaw - l.byYaw); // (with the legs, also past half round: the short way there would be the other way)
            l.atYaw = l.fromYaw + l.byYaw * e;
            l.lift = l.stand ? l.high * (1 - e) + l.swings.y * on + l.arch * Math.sin(Math.PI * l.step) : Math.sin(Math.PI * l.step) * LOCK.lift;
            l.w = 1;
            // (On a flight it is over once the foot is there: held where it was drawn, short of its tread, its heel stayed in the step above.)
            if (l.step >= 1 && treads && sets && l.stand && Math.hypot(l.room.x, l.room.z) > 0.01 && Math.hypot(l.strays.off[0], l.strays.off[2]) > 0.03) l.step = 0.999;
            if (l.step >= 1) {
              l.step = -1;
              l.lift = 0;
              here(l);
              body.footfall = true;
            }
          }
          // HALT: set down by a step to stand on, a foot lies flat where it is until they go on.
          for (let i = 0; i < legs.length; i++) {
            const l = legs[i];
            const lies = sets && l.stand && (l.step >= 0 || l.held) && (l.step >= 0 || l.flat > 0);
            if (lies && l.flat < 1) l.cut = true;
            l.flat = lies ? 1 : Math.max(0, l.flat - dt / HALT.ease);
            l.sole = l.flat <= 0 ? 0 : l.step >= 0 ? Math.max(l.sole, smooth(0, 0.85, l.step)) : l.held ? 1 : l.sole;
            // And its toes point as they will standing: from there on the stride fading out would twist it on the ground.
            l.round = l.sole > 0 && l.toe ? wrap(l.out - wrap(l.heads - legsYaw)) * levelOf(l) : 0;
          }
        }
        lockSpeed = p.speed;
        foldY = worldPos(hips, v).y - FOOTING.fold;
        let kneeRoom = Infinity;
        const rx = root.matrixWorld.elements[12];
        const rz = root.matrixWorld.elements[14];
        if (!(Math.hypot(rx - kneeAt.x, rz - kneeAt.z) < FOOTING.stay) || Math.abs(wrap(legsYaw - kneeAt.yaw)) > 0.1 || crouchW < 0.9) {
          Object.assign(kneeAt, { x: rx, z: rz, yaw: legsYaw });
          kneeStill = 0;
        } else kneeStill += dt;
        for (let i = 0; i < legs.length; i++) {
          const l = legs[i];
          l.target.copy(l.planted);
          if (cycling) {
            // On the pedals, going round with them: the ball of the foot there, the ankle behind and over it.
            const i = l.sign < 0 ? 0 : 1;
            const tilt = cycling.tilt?.[i];
            l.target.copy(cycling.pedals[i]);
            if (tilt !== undefined) {
              const s = Math.sin(tilt), c = Math.cos(tilt);
              swimT.copy(seatUp).lerp(UP, i ? 0 : cycling.stands ?? 0).normalize();
              l.target.addScaledVector(seatFwd, l.rest * s - l.ball * c).addScaledVector(swimT, l.ball * s + l.rest * c);
            }
          } else if (sitting) {
            l.target.copy(sitting.feet[l.sign < 0 ? 0 : 1]); // on the car's floor
          } else if (saddle) {
            // The ball of the foot on the stirrup's tread: the ankle a little over and behind it.
            v.copy(saddle.stirrups[l.sign < 0 ? 0 : 1]).addScaledVector(UP, RIDE.ankleUp).addScaledVector(fwd, -RIDE.ankleBack).addScaledVector(right, -l.sign * RIDE.ankleIn);
            l.target.lerp(v, rideW);
          } else if (ride) {
            l.target.copy(worldPos(hips, v)).addScaledVector(UP, -0.6).addScaledVector(right, l.sign * 0.27).addScaledVector(fwd, 0.1);
          } else {
            let scrapes = 0; // how far off the ground its toes are to be, stepping
            // Jumping, both knees come up (a hop, not a glide): the leading one higher and ahead, the other under the body.
            const lead = l.sign < 0;
            const ahead = l.sign * leapSign > 0; // LEAP: the foot that lands first
            if (airW > 0.01) {
              const w = airW * (TUCK.under + (TUCK.leap - TUCK.under) * hop);
              l.target.x += (under.x + right.x * l.sign * 0.13 - l.target.x) * w;
              l.target.z += (under.z + right.z * l.sign * 0.13 - l.target.z) * w;
            }
            l.target.addScaledVector(UP, tuck * (TUCK.up + hop * (ahead ? TUCK.lead : -TUCK.lead)) * (ahead ? 1 - leapReach * hop : 1) + flyW * 0.09).addScaledVector(fwd, airW * (hop * (ahead ? TUCK.ahead : -TUCK.behind) + (1 - hop) * 0.05) - trail);
            if (over > 0.01) l.target.addScaledVector(UP, over * OVER_TUCK.up).addScaledVector(fwd, over * OVER_TUCK.ahead * (ahead ? 1.4 : 0.4));
            const top = airW * hop * Math.max(0, 1 - (p.vy / 2.9) ** 2); // 1 at the top of the jump, 0 at both ends
            if (top > 0.01) l.target.addScaledVector(UP, top * TUCK.drive).addScaledVector(fwd, top * (ahead ? 0.3 * TUCK.through : TUCK.through));
            if (!lead) l.target.addScaledVector(UP, 0.06 * kneel).addScaledVector(fwd, -0.05 * kneel);
            if (fallW > 0.01) {
              // FALL: a little apart, one knee up, pedalling slowly.
              const c = fallT * 0.6 + (lead ? 0 : Math.PI);
              l.target.addScaledVector(right, l.sign * 0.07 * fallW).addScaledVector(UP, (0.08 + 0.07 * Math.sin(c)) * fallW).addScaledVector(fwd, (0.04 + 0.07 * Math.cos(c)) * fallW);
            }
            // On its own step; jumping off, the foot that was on the ground stays there, the other comes up with the body (one
            // that was on its way to a stand as well).
            l.comesUp = leaving > 0 && (l.comesUp || l.step >= 0);
            const swung = leaving > 0 ? leaving * (l.comesUp ? 1 : smooth(0.02, 0.08, l.planted.y - floorY - l.rest)) : 0;
            if (Math.abs((swung - l.swung) * l.off) > 0.08) l.cut = true; // (off a stair, or down on one: the height of its tread, let go of or taken at once)
            l.swung = swung;
            l.push = leaving * (1 - swung) * (1 - smooth(0.4, 0.9, airW));
            l.target.y += l.off * live * (1 - swung);
            if (l.tip > 0) l.target.y += l.ball * Math.sin(l.tip); // STAIRS: up on its ball as it comes down
            if (l.swing >= 0 && stairW > 0.01) {
              l.target.y -= l.less;
              // STAIRS: a knee bends so far and no further.
              const past = l.target.y - (worldPos(hips, v).y - STAIR.fold - STAIR.soft);
              if (past > 0) l.target.y -= (past - STAIR.soft * (1 - Math.exp(-past / STAIR.soft))) * stairW;
              // Up over an edge as fast as a leg lifts, and only then on over the tread.
              const miss = Math.max(0, l.need - l.target.y);
              l.raise = Math.max(l.raise - STAIR.sink * dt, Math.min(Math.max(0, l.soon - l.target.y), l.raise + STAIR.raise * dt));
              l.target.y += l.raise * stairW;
              let back = 0;
              if (miss - l.raise > 0.005) {
                const s = stairs.s(l.target.x, l.target.z);
                const wall = stairs.wall(s, s + l.nose);
                if (wall > 0 || wall <= 0) back = Math.min(STAIR.shift, s + l.nose + STAIR.gap - wall);
              }
              l.back = Math.max(back, l.back - (STAIR.moves + STAIR.quick * p.speed) * dt); // (over it, on again gradually, not in one frame)
              if (l.back > 0) l.target.addScaledVector(footWay, -l.back * stairW);
            } else l.raise = l.back = 0;
            if (held && l.w > 0) {
              // LOCK: held where it stood (its height from the clips), or stepping
              const w = smooth(0, 1, l.w) * lockW * live;
              l.target.x += (l.at.x - l.target.x) * w;
              l.target.z += (l.at.z - l.target.z) * w;
              const flat = smooth(0, 1, l.flat) * smooth(0, 0.25, goEase);
              l.target.y += l.lift * lockW * (1 - flat) + (floorY + l.rest + l.off + l.lift - l.target.y) * flat * lockW * live;
              if (l.step >= 0 && l.stand && l.toe) {
                // HALT: on the way its toes are off the ground too. They hang as the stride had them, pushing off: they scraped along it.
                const long = Math.hypot(l.ball, l.toeRest - l.rest);
                const up = l.target.y - floorY - l.off - l.toeRest + long * Math.sin(nods(l, pointsOf(l), 0) + l.tilts);
                scrapes = l.toes * Math.sin(Math.PI * l.step) * lockW * live;
                l.target.y += Math.max(0, scrapes - up) * lockW * live;
              }
            }
            if (held && l.toeW > 0 && l.step < 0) {
              // LOCK, the toes: the ankle where it puts the ball of the foot back where it came down (the drawn toes
              // follow the ankle).
              // The toes from the ankle as drawn: as the clips have them, turned with the foot's held heading (below).
              const toeRel = toeOver(l, legsYaw, lockW * live);
              // Taken where the toes are drawn as they come down: with the ankle as placed so far (a held ankle letting go of
              // where it stood still part held), not where the ankle last stood.
              if (l.toeNew) {
                const was = smooth(0, 1, l.toeWas);
                l.toeAt.set(l.target.x + (l.toeAt.x - toeRel.x - l.target.x) * was, 0, l.target.z + (l.toeAt.z - toeRel.z - l.target.z) * was);
                drawnAt(l, l.toeAt);
                l.toeAt.add(toeRel);
              }
              l.toeNew = false;
              const w = smooth(0, 1, l.toeW) * lockW * live;
              l.target.x += (l.toeAt.x - toeRel.x - l.target.x) * w;
              l.target.z += (l.toeAt.z - toeRel.z - l.target.z) * w;
            }
            // STAIRS: and back over its heel, the ball staying where it is.
            if (l.tip > 0) l.target.addScaledVector(footFwd, l.ball * (1 - Math.cos(l.tip)) + l.rest * Math.sin(l.tip));
            {
              // CLEAR: on its way it is off the ground, its toes and its heel.
              const tx = l.target.x + l.clipToe.x - l.planted.x, tz = l.target.z + l.clipToe.z - l.planted.z;
              const v = Math.min(4, Math.hypot(tx - l.wasX, tz - l.wasZ) / Math.max(dt, 1e-3));
              (l.wasX = tx), (l.wasZ = tz);
              let want = 0;
              if (held && l.step < 0 && v < 4) {
                const off = Math.max(0, Math.min(l.planted.y - l.rest, l.toe ? l.clipToe.y - l.toeRest : Infinity) - floorY);
                want = Math.max(clears(l.w, l.gap), clears(l.toeW, l.toeGap), clears(0, 0, playing && !mover!.feet[i].down ? 1 : mixing, v)) - off;
              }
              l.clear += (Math.max(0, want) - l.clear) * k(want > l.clear ? CLEAR.up : CLEAR.down);
              if (l.clear > 1e-4) l.target.y += l.clear * lockW * live;
            }
            const give = jolt.knee(l.sign < 0) * live; // hit in that leg: it gives
            if (give > 1e-3) l.target.addScaledVector(UP, 0.12 * give).addScaledVector(fwd, -0.16 * give);
            if (swimW > 0.005) {
              // SWIM: the frog kick in time with the arms; treading water, the legs nearly straight, a slow scissor kick.
              track(STROKE_LEG, stroke, swimA);
              const c = 2 * Math.PI * (stroke + (l.sign > 0 ? 0.5 : 0));
              swimA.lerp(swimB.set(-0.82 + 0.02 * Math.cos(c), 0.04 + 0.13 * Math.sin(c), 0.12), 1 - swimGo);
              swimT.copy(worldPos(l.upper, v)).addScaledVector(bodyAx, swimA.x).addScaledVector(bodyFr, swimA.y).addScaledVector(right, l.sign * swimA.z);
              l.target.lerp(swimT, swimW * live);
            }
            if (ladW > 0.005) {
              // LADDER: each foot up two rungs at a time, the left onto the even rungs and the right onto the odd ones,
              // lifted and drawn back off the rung on the way; the rungs go towards the tower as they go up.
              const c = ladS.up / (2 * ladS.rung) + (l.sign > 0 ? 0.5 : 0);
              const f = c - Math.floor(c);
              const m = Math.min(1, 2 * f);
              const rel = 2 * ladS.rung * (m * m * (3 - 2 * m) - f);
              const arc = f < 0.5 ? Math.sin(2 * Math.PI * f) : 0;
              worldPos(root, swimT).addScaledVector(UP, l.rest + rel + LADDER.lift * arc).addScaledVector(fwd, ladS.off + ladS.slant * rel - LADDER.ankle - 0.1 * arc).addScaledVector(right, l.sign * 0.13);
              l.target.lerp(swimT, ladW * live);
            }
            if (sitW > 0.005) {
              // SIT: the legs out ahead down the slide, the heels on it.
              slopeFwd.copy(fwd).multiplyScalar(Math.cos(sitSlope)).addScaledVector(UP, -Math.sin(sitSlope));
              swimT.copy(worldPos(l.upper, v)).addScaledVector(slopeFwd, SIT.legs).addScaledVector(right, l.sign * 0.1).addScaledVector(UP, 0.04);
              if (swingW) {
                // SWING: the thighs along the seat, the shins out ahead or tucked under it.
                const down = SWING.hang + (swingKick > 0 ? SWING.out - SWING.hang : SWING.hang - SWING.tuck) * swingKick;
                swimT.copy(worldPos(l.upper, v)).addScaledVector(fwd, SWING.thigh + SWING.shin * Math.cos(down)).addScaledVector(UP, -0.03 - SWING.shin * Math.sin(down)).addScaledVector(right, l.sign * 0.03);
              }
              if (benchW && benchFeet) {
                // BENCH: each foot where it stands on the floor; the legs out ahead, a heel over the other foot.
                const [x, up, z] = benchFeet[l.sign < 0 ? 0 : 1];
                swimT.set(x, floorY + l.rest + up + (l.sign > 0 ? BENCH.out.lift * benchWay[1] : 0), z)
                  .addScaledVector(fwd, BENCH.out.ahead * benchWay[1]).addScaledVector(right, -l.sign * BENCH.out.cross * benchWay[1]);
              }
              l.target.lerp(swimT, sitW * live);
            }
            if (playOf?.feet && playStep > 0.005) {
              // PLAY: each foot to its place, the right one first.
              const [x, z, up = 0] = playOf.feet[l.sign < 0 ? 0 : 1];
              const w = smooth(l.sign > 0 ? 0 : 0.42, l.sign > 0 ? 0.58 : 1, playStep) * live;
              const far = Math.min(1, Math.hypot(x - l.target.x, z - l.target.z) / 0.06);
              l.target.lerp(swimT.set(x, floorY + l.rest + up, z), w).addScaledVector(UP, PLAY.lift * Math.sin(Math.PI * w) * far);
            }
            if (rollW > 0.005) {
              // ROLL: the heels to the seat.
              swimT.copy(worldPos(l.upper, v)).addScaledVector(fwd, ROLL.ahead).addScaledVector(UP, -ROLL.below).addScaledVector(right, l.sign * 0.03);
              l.target.lerp(swimT, rollW * live);
            }
            if (kick && l.sign === kickLeg) {
              // KICK: from the hip through the ball, the way they look.
              // (no lower than its toes, pointed down, have room: they went 4 cm into the ground at the ball)
              const down = Math.max(0, kick.toes * kick.w - Math.atan2(l.clipToe.y - l.planted.y, l.ball) + Math.atan2(l.toeRest - l.rest, l.ball));
              const toes = 0.22 * Math.sin(Math.min(1.4, down)) - l.rest * (1 - Math.cos(Math.min(1.4, down)));
              swimT.copy(worldPos(l.upper, v)).addScaledVector(kickWay, kick.ahead).setY(floorY + l.rest + l.off + Math.max(kick.up, toes));
              l.target.lerp(swimT, kick.w * live);
            }
            // ONWARD: on from where it is drawn.
            l.target.toArray(goesTo);
            if (l.cut && l.last.x > -Infinity) l.strays.cut(dt, goesTo, l.last.toArray(wasAt), l.moves.toArray(wentBy));
            else l.strays.step(dt, goesTo);
            const { off } = l.strays;
            const steps = treads && sets && l.stand && l.step >= 0;
            // (Let go far from there it goes home over the ground as well: both low, it went 40 cm along it.)
            const far = !l.held && !l.toeHeld && l.step < 0 && Math.hypot(off[0], off[2]) > ONWARD.home;
            if (off[1] < 0 || steps || far) {
              // Drawn lower than the new way goes: its heel and its toes no lower than the ground there.
              let high = -Infinity;
              const under = (x: number, z: number): number => {
                const y = treads ? p.ground!(x, z, floorY) : floorY + l.off;
                if (y - (steps ? Math.max(floorY, ends) : floorY) > FOOTING.most) return -Infinity; // (a ledge, a wall)
                high = Math.max(high, y);
                return y;
              };
              const x = goesTo[0] + off[0], z = goesTo[2] + off[2];
              let least = under(x, z) + l.rest;
              if (l.toe) {
                const toes = toeOver(l, legsYaw, lockW * live), flat = Math.max(0, Math.cos(l.nod[0]));
                const tip = 1 + (0.02 + 0.05 * flat) / Math.max(0.02, toes.length()); // (the shoe goes on past its ball, and pointed down it goes lower)
                // (HALT: and over the edge it comes to next, as far as it still goes.)
                const goes = l.moves.x ** 2 + l.moves.z ** 2, left = (l.goal.x - goesTo[0] - ONWARD.sheds * off[0]) * l.moves.x + (l.goal.z - goesTo[2] - ONWARD.sheds * off[2]) * l.moves.z;
                const soon = steps && goes > 0.01 ? Math.max(0, Math.min(ONWARD.early, left / goes)) : 0;
                least = Math.max(least, Math.max(under(x + toes.x, z + toes.z), under(x + toes.x * tip + l.moves.x * soon, z + toes.z * tip + l.moves.z * soon)) + l.toeRest + scrapes - Math.hypot(l.ball, l.toeRest - l.rest) * Math.sin(l.nod[0] + l.tilts) + 0.065 * (1 - flat));
              }
              // (A step to stand on, drawn ahead of its way over a higher tread: up over that.)
              const over = steps && high > floorY + l.off + 0.02;
              l.strays.atLeast(1, over ? least - goesTo[1] : Math.min(0, least - goesTo[1]), (over ? ONWARD.climbs : ONWARD.rises) * dt);
              if (!l.held && !l.toeHeld) l.strays.atLeast(1, Math.min(far ? ONWARD.skims : 0, least + ONWARD.skims * smooth(0.5, 2, Math.hypot(l.moves.x, l.moves.z)) - goesTo[1]), ONWARD.lifts * dt); // (on its way over it, not along it)
            }
            l.target.set(goesTo[0] + off[0] * live, goesTo[1] + off[1] * live, goesTo[2] + off[2] * live);
          }
          // The knees forward and out (in the stirrups wide; on a bike forward and up, over the pedals; in a car as wide as the seat says).
          if (saddle) worldPos(l.upper, pole).addScaledVector(fwd, 0.7).addScaledVector(right, l.sign * (0.04 + 0.2 * rideW)).addScaledVector(UP, -0.25); // along the saddle's flap
          else worldPos(hips, pole).addScaledVector(seatFwd, 0.8).addScaledVector(seatRight, l.sign * (sitting ? sitting.knees : 0.12 + ride * (cycling ? 0.04 : 0.3))).addScaledVector(seatUp, cycling || sitting ? 0.4 : -0.3);
          const across = saddle?.over?.[l.sign < 0 ? 0 : 1] ?? 0;
          if (across > 0) pole.lerp(worldPos(l.upper, swimT).addScaledVector(right, l.sign * 0.5).addScaledVector(UP, 0.9).addScaledVector(fwd, 0.15), across); // the leg over the horse
          const wide = cycling?.out?.[l.sign < 0 ? 0 : 1] ?? 0;
          if (wide > 0) pole.lerp(worldPos(l.upper, swimT).addScaledVector(seatRight, l.sign * 0.8).addScaledVector(seatUp, 0.7).addScaledVector(seatFwd, -0.1), wide); // the leg over the bike: its knee out and up
          if (swimW > 0.005 && !riding) {
            // SWIM: the knees to the body's front, out wide in the kick.
            swimT.copy(worldPos(l.upper, v)).addScaledVector(bodyFr, 0.6).addScaledVector(right, l.sign * (0.15 + 0.3 * swimGo)).addScaledVector(bodyAx, -0.3);
            pole.lerp(swimT, swimW);
          }
          if (ladW > 0.005 && !riding) {
            // LADDER: the knees towards the ladder.
            swimT.copy(worldPos(l.upper, v)).addScaledVector(fwd, 0.8).addScaledVector(right, l.sign * 0.1).addScaledVector(UP, -0.2);
            pole.lerp(swimT, ladW);
          }
          if (sitW > 0.005 && !riding) {
            // SIT: the knees a little up.
            swimT.copy(worldPos(l.upper, v)).addScaledVector(slopeFwd, 0.5).addScaledVector(UP, 0.6).addScaledVector(right, l.sign * 0.1);
            if (benchW) swimT.copy(worldPos(l.upper, v)).addScaledVector(fwd, 0.8).addScaledVector(UP, 0.5 * benchK).addScaledVector(right, l.sign * (0.06 + 0.12 * benchK)); // BENCH: ahead, a little apart
            pole.lerp(swimT, sitW);
          }
          if (rollW > 0.005 && !riding) {
            // ROLL: the knees up to the chest.
            swimT.copy(worldPos(l.upper, v)).addScaledVector(fwd, 0.5).addScaledVector(UP, 0.45).addScaledVector(right, l.sign * 0.08);
            pole.lerp(swimT, rollW);
          }
          if (Math.abs(footTurn) > 1e-3 && !riding) pole.sub(worldPos(hips, v)).applyAxisAngle(UP, footTurn).add(v); // WARP: the knees over the feet
          if (!riding) kneeFront(worldPos(l.upper, v), l.target, pole, footFwd);
          if (moveW > 0 && !riding) pole.lerp(worldPos(l.upper, swimT).addScaledVector(l.front, 0.8), moveW); // MOVE: the way that person's knee pointed
          l.long ||= worldPos(l.upper, v).distanceTo(worldPos(l.lower, swimT)) + swimT.distanceTo(worldPos(l.ankle, v));
          l.strain = worldPos(l.upper, v).distanceTo(l.target) - l.long;
          if (l.swing >= 0 && stairW > 0.01) {
            // STAIRS: off its tread with a bent knee, not hanging from a straight leg.
            const long = l.long * (1 - STAIR.bend * (smooth(0, 0.33, l.swing) - smooth(0.6, 0.9, l.swing)));
            const past = 1 - long / (l.strain + l.long);
            if (past > 0) l.target.lerp(v, past * stairW);
          }
          // PUSH: at its full length behind the body, the heel up over the ball of the foot.
          const rose = l.step < 0 && held && !l.cut ? l.heel : 0; // (a step goes on from where it is drawn, and so does a foot on a new way: ONWARD)
          l.heel = 0;
          const aloft = l.target.y - l.planted.y + l.clipToe.y - floorY - l.off - l.toeRest; // its toes over the ground: up there it bears nothing
          const bears = held && l.toe && !riding ? Math.max(playing && mover!.feet[i].down ? 1 : 0, l.step < 0 ? smooth(0, 1, l.w) : 0, smooth(0, 1, l.toeW)) * lockW * live * (1 - stairW) * (1 - smooth(PUSH.on[0], PUSH.on[1], aloft)) : 0;
          const asks = bears > 0.01 && l.strain > -PUSH.soft;
          if (asks || rose > 1e-3) {
            toeOver(l, legsYaw, lockW * live); // in swimT: from the ankle to the ball, over the ground
            const long = swimT.length(), high = l.planted.y - l.clipToe.y; // the ankle behind the ball and over it
            const r = Math.max(0.05, Math.hypot(long, high)), at = Math.atan2(high, long);
            swimT.divideScalar(Math.max(1e-6, long));
            swimA.copy(l.target).addScaledVector(swimT, long).y -= high; // the ball
            v.copy(worldPos(l.upper, v)).sub(swimA);
            const ahead = v.dot(swimT), up = v.y;
            const trails = smooth(PUSH.behind[0], PUSH.behind[1], ahead - long);
            const far = l.long - PUSH.soft, side = v.lengthSq() - ahead * ahead - up * up;
            const m = (ahead * ahead + up * up + r * r - (far * far - side)) / (2 * r * Math.hypot(ahead, up));
            const to = Math.atan2(up, -ahead) - Math.acos(Math.max(-1, Math.min(1, m)));
            l.heel = Math.max(rose - PUSH.turns * dt, Math.min(rose + PUSH.turns * dt, asks ? Math.max(0, Math.min(PUSH.most, to - at)) * bears * trails : 0));
            if (l.heel > 1e-4) l.target.copy(swimA).addScaledVector(swimT, -r * Math.cos(at + l.heel)).y += r * Math.sin(at + l.heel);
          }
          reach(l.upper, l.lower, l.ankle, l.target, pole, LEG_SOFT);
          if (l.last.x > -Infinity) l.moves.copy(l.target).sub(l.last).divideScalar(Math.max(dt, 1e-3));
          l.last.copy(l.target);
          if (treads && crouchW > 0.01) {
            // FOOTING: the room this knee has left, as it is drawn (past `most` over the floor a wall, not a step).
            worldPos(l.lower, v);
            const g = p.ground!(v.x, v.z, floorY);
            const on = g - floorY <= FOOTING.most ? g : floorY;
            l.kneeOn = kneeStill > FOOTING.settle ? Math.max(l.kneeOn, on) : on;
            kneeRoom = Math.min(kneeRoom, v.y - l.kneeOn - FOOTING.knee);
          }
          // The foot (hung from the root) follows its ankle when the ankle moved.
          v.copy(l.target).sub(l.clip);
          if (v.lengthSq() > 1e-6) {
            worldPos(l.foot, _c).add(v);
            l.foot.position.copy(l.foot.parent!.worldToLocal(_c));
            l.foot.updateMatrixWorld(true);
          }
          footAcross.copy(footRight);
          if (held && !playing) {
            // LOCK: the foot keeps the heading it was put down with, as the legs turn over it (WARP: on the way, pointing where it goes).
            const own = l.round + (l.w > 0 ? wrap(l.atYaw - legsYaw) * smooth(0, 1, l.w) * lockW * live : 0);
            if (Math.abs(footTurn + own) > 1e-3) {
              rotateWorld(l.foot, UP, footTurn + own);
              l.foot.updateMatrixWorld(true);
            }
            if (Math.abs(own) > 1e-3) footAcross.applyAxisAngle(UP, own); // (its heel comes up over its own toes, whichever way the legs go)
            if (l.flat > 0) {
              // HALT: the sole level as it comes down, whatever the stride still fading out has it do.
              const level = levelOf(l);
              rotateWorld(l.foot, footAcross, (Math.atan2(l.toeRest - l.rest, l.ball) - l.hangs) * level);
              l.foot.updateMatrixWorld(true);
            }
          }
          if (!riding) {
            // In the air the toes hang; up on the ball of the foot the toes stay flat.
            const heel = (l.sign > 0 ? 0.6 * kneel : 0) + l.heel;
            // Pushing off, the toes stay on the ground as the heel comes up over them; coming down they touch it first, never go in.
            const room = Math.asin(Math.max(0, Math.min(1, (l.target.y - floorY - Math.max(0, l.off) * live * (1 - l.swung) + p.air - l.rest) / l.ball))); // (over its own tread)
            const hang = -(heel + l.point + Math.min(room, Math.max(l.push * AIR.toes, airW * (l.sign < 0 ? 0.25 : 0.7))) + swimW * 0.8 + (playOf?.hang ?? 0) * playW * 0.8); // swimming or hanging by the hands, the toes pointed
            if (hang < -1e-3) {
              rotateWorld(l.foot, footAcross, hang);
              l.foot.updateMatrixWorld(true);
              if (heel > 1e-3) rotateWorld(l.toe, footAcross, heel);
              if (l.tip > 1e-3 && l.toe) rotateWorld(l.toe, footAcross, l.tip);
              l.foot.updateMatrixWorld(true);
            }
            if (l.step < 0 || !l.stand) nods(l, pointsOf(l) + Math.min(0, hang), hang < -1e-3 ? heel + l.tip : 0);
            l.cut = false;
            const [points, bends] = l.nods.off;
            if (Math.abs(points) > 1e-3 || Math.abs(bends) > 1e-3) {
              rotateWorld(l.foot, footAcross, points);
              l.foot.updateMatrixWorld(true);
              if (l.toe) rotateWorld(l.toe, footAcross, bends);
              l.foot.updateMatrixWorld(true);
            }
          }
          if (real && !playing && (l.spun || l.spins.left)) {
            // MOVE: one is over: the foot goes on turning from how it was drawn.
            l.foot.getWorldQuaternion(_q);
            if (l.spun) {
              _p.setFromRotationMatrix(l.drew[0]);
              asTurn(_r.setFromRotationMatrix(l.drew[1]).invert().premultiply(_p), swimT).divideScalar(drewIn).toArray(wentBy);
              l.spins.step(dt, NOWHERE);
              l.spins.cut(dt, NOWHERE, asTurn(_p.multiply(_r.copy(_q).invert()), swimT).toArray(wasAt), wentBy);
              l.spun = false;
            } else l.spins.step(dt, NOWHERE);
            const ball = l.toe ? l.toe.position : NOWHERE3;
            pointed(l, _q, swimT.copy(ball).applyQuaternion(_q), nodAt);
            const { heads, hangs } = nodAt;
            _q.premultiply(fromTurn(swimT.fromArray(l.spins.off), _p));
            pointed(l, _q, swimT.copy(ball).applyQuaternion(_q), nodAt);
            (l.spin = wrap(nodAt.heads - heads)), (l.tilts = wrap(nodAt.hangs - hangs));
            l.foot.quaternion.copy(l.foot.parent!.getWorldQuaternion(_p).invert()).multiply(_q);
            l.foot.updateMatrixWorld(true);
          }
          if (l.toe && onLegs && !playing && flatW > 0 && (l.spins.left || l.held)) {
            // Still pointing down as it stands, its heel stays up that long: its toes went into the ground. (Not on stairs: there they hang over the edge.)
            const deep = Math.min(0.05, floorY - p.air + l.off + l.toeRest - worldPos(l.toe, swimT).y) * smooth(0, 1, flatW);
            if (deep > 0.002) {
              l.target.y += deep;
              reach(l.upper, l.lower, l.ankle, l.target, pole, LEG_SOFT);
              worldPos(l.foot, _c).y += l.target.y - l.last.y;
              l.foot.position.copy(l.foot.parent!.worldToLocal(_c));
              l.last.y = l.target.y;
              l.foot.updateMatrixWorld(true);
            }
          }
          if (kick && l.sign === kickLeg) {
            rotateWorld(l.foot, right, -kick.toes * kick.w * live);
            l.foot.updateMatrixWorld(true);
          }
          if (cycling?.tilt) {
            // Along the bike, the toes a little out, the heel up; the foot on the ground flat on its ball, whatever the bike leans.
            const i = l.sign < 0 ? 0 : 1;
            rotateWorld(l.foot, seatUp, wrap(Math.atan2(seatFwd.x, seatFwd.z) - Math.atan2(l.clipToe.x - l.clip.x, l.clipToe.z - l.clip.z)) - l.sign * BIKE.out);
            const stands = i ? 0 : cycling.stands ?? 0;
            if (stands) rotateWorld(l.foot, seatFwd, Math.asin(Math.max(-1, Math.min(1, -seatRight.y))) * -stands);
            rotateWorld(l.foot, seatRight, -cycling.tilt[i]);
            if (stands && l.toe) rotateWorld(l.toe, seatRight, cycling.tilt[i] * stands);
            l.foot.updateMatrixWorld(true);
          }
          if (saddle) {
            // In the stirrup: the heel down, the toes a little out.
            rotateWorld(l.foot, right, RIDE.heel * rideW);
            rotateWorld(l.foot, UP, -l.sign * RIDE.toeOut * rideW);
            l.foot.updateMatrixWorld(true);
          }
          if (real) l.drew[1].copy(l.drew[0]), l.drew[0].copy(l.foot.matrixWorld);
        }
        drawnFor = real && (!moved || playing) ? drawnFor + 1 : 0;
        drewIn = Math.max(dt, 1e-3);
        if (kneeRoom < Infinity) {
          // Up by a step at the most; quicker as the room goes than as it comes.
          const most = Math.max(-FOOTING.rise, step + kneeRoom);
          kneeMost = kneeMost < Infinity ? kneeMost + (most - kneeMost) * k(FOOTING.ease * (most < kneeMost ? FOOTING.up : 1)) : most;
        } else kneeMost = Infinity;
      } else {
        kneeMost = Infinity;
        // ONWARD: the feet as the clips have them (too far off to see them slide): they don't go on later from where they were drawn before.
        for (const l of legs) l.strays.clear(), l.nods.clear(), (l.cut = false), (l.last.x = NaN);
        drawnFor = 0;
        hipLine.clear();
        hipRoot = NaN;
      }

      // Upper body: turned back to where they look (shared down the spine and neck), and the head
      // looking up and down with them.
      const upper = turnedUp * (1 - moveW);
      if (Math.abs(upper) > 1e-3) {
        const share = [0.2, 0.25, 0.25];
        const square = armedW * go; // WARP: going another way than the gun points, the chest square behind it (the hands stay where they hold it)
        for (let i = 0; i < spine.length; i++) rotateWorld(spine[i], UP, upper * share[i] * (1 + (0.3 / 0.7) * square));
        rotateWorld(neck, UP, upper * 0.15 * (1 - square));
        rotateWorld(head, UP, upper * 0.15 * (1 - square));
      }
      if (playW > 0.005 && playOf) {
        // PLAY: the body leans, and turns at the waist.
        const [x, z] = playOf.lean;
        const by = Math.hypot(x, z);
        const level = playOf.level ?? 0;
        if (by > 1e-3) {
          swimT.set(z / by, 0, -x / by);
          // Bent far over it is shared by the whole back, and the head comes up out of it.
          const hinge = playOf.hinge ?? 0;
          if (hinge) rotateWorld(leanBones[0], swimT, by * playW * hinge); // (the thighs hang from Body: they stay)
          if (level) spine.forEach((b, i) => rotateWorld(b, swimT, by * playW * PLAY.back[i] * (1 - hinge)));
          else rotateWorld(spine[0], swimT, by * playW);
          if (level) for (const b of [neck, head]) rotateWorld(b, swimT, -by * playW * level * 0.5);
        }
        if (Math.abs(playOf.twist) > 1e-3) spine.forEach((b) => rotateWorld(b, UP, (playOf!.twist / 3) * playW));
      }
      // Looking round while walking its own way (as in the open-world games): the head, the neck and the chest share
      // the turn up to LOOK.max; further round, behind it, the head comes back to the front instead of twisting off.
      const lk = p.look && alive && !riding ? p.look : null;
      // IDLE: looking nowhere in particular, a glance aside now and then.
      if (!lk && idleW > 0.5) {
        glanceLeft -= dt;
        glanceIn -= dt;
        if (glanceIn <= 0) {
          glanceYaw = (Math.random() * 2 - 1) * IDLE.most;
          glanceLeft = IDLE.hold[0] + Math.random() * (IDLE.hold[1] - IDLE.hold[0]);
          glanceIn = glanceLeft + IDLE.every[0] + Math.random() * (IDLE.every[1] - IDLE.every[0]);
        }
      } else glanceLeft = 0;
      const glance = glanceLeft > 0 ? glanceYaw * idleW : 0;
      // NOTICE: someone close by, in front, now and then.
      const nt = alive && !riding && aimW < 0.1 && swimW < 0.5 && ladW < 0.5 && (sitW < 0.5 || benchW) && !p.handsUp && !p.gesture ? p.notice ?? null : null;
      let inView = false;
      if (nt) {
        const e = root.matrixWorld.elements;
        const dx = nt.x - e[12];
        const dz = nt.z - e[14];
        const d = Math.hypot(dx, dz);
        const rel = wrap(Math.atan2(-dx, -dz) - p.yaw);
        inView = d > 0.4 && d < NOTICE.far && Math.abs(rel) < NOTICE.front;
        if (inView) {
          noticeYaw = Math.max(-NOTICE.most, Math.min(NOTICE.most, rel));
          noticePitch = Math.max(-0.4, Math.min(0.3, Math.atan2(nt.y - (e[13] + 1.6 - 0.3 * crouchW), d)));
        }
      }
      if (!inView) (noticing = false), (noticeT = Math.min(noticeT, 0.5));
      noticeT -= dt;
      if (noticeT <= 0) {
        noticing = inView && !noticing;
        const [a, b] = noticing ? NOTICE.look : NOTICE.away;
        noticeT = a + Math.random() * (b - a);
      }
      const camFree = lk ? 1 - smooth(NOTICE.cam[0], NOTICE.cam[1], Math.abs(lk.yaw)) : 1;
      noticeW += ((noticing ? camFree : 0) - noticeW) * k(NOTICE.ease);
      // RELOAD: under way, the eyes on the gun.
      const rl = alive && !riding && p.armed && swimW < 0.5 && ladW < 0.5 && sitW < 0.5 && p.reload != null ? p.reload : null;
      reloadW = settle(reloadS, rl !== null ? 1 : 0, POSE.ease, dt);
      if (rl !== null) reloadR = rl;
      let wantYaw = lk && Math.abs(lk.yaw) < LOOK.behind ? Math.max(-LOOK.max, Math.min(LOOK.max, lk.yaw)) : glance;
      wantYaw *= 1 - roundW; // turning round they look where they are going, not back
      wantYaw += (noticeYaw - wantYaw) * noticeW;
      wantYaw += (RELOAD.look[1] - wantYaw) * reloadW * 0.8;
      lookYaw += (wantYaw - lookYaw) * k(LOOK.ease);
      let wantPitch = lk ? Math.max(-0.6, Math.min(0.5, lk.pitch)) : 0;
      wantPitch += (noticePitch - wantPitch) * noticeW;
      wantPitch += (RELOAD.look[0] - wantPitch) * reloadW * 0.8;
      lookPitch += (wantPitch - lookPitch) * k(LOOK.ease);
      if (Math.abs(lookYaw) > 1e-3) {
        rotateWorld(spine[2], UP, lookYaw * 0.15);
        rotateWorld(neck, UP, lookYaw * 0.35);
        rotateWorld(head, UP, lookYaw * 0.5);
      }
      const lead = Math.max(-ROUND.most, Math.min(ROUND.most, turnRate * ROUND.head)) * (1 - deathW) * (1 - bodyW);
      if (Math.abs(lead) > 1e-3) {
        rotateWorld(spine[2], UP, lead * ROUND.chest);
        rotateWorld(neck, UP, lead * 0.3);
        rotateWorld(head, UP, lead * 0.35);
      }
      if (sitting && Math.abs(sitting.head) > 1e-3) {
        // In a car: the head turns a little into the corner.
        rotateWorld(neck, UP, sitting.head * 0.4);
        rotateWorld(head, UP, sitting.head * 0.6);
      }
      const pitch = (aimPitch = Math.max(-1.2, Math.min(1.2, p.pitch + lookPitch)) * (1 - deathW));
      if (Math.abs(pitch) > 0.005 || aimW > 0.01) {
        side.set(0, 0, -1).applyQuaternion(rootQ).setY(0).normalize().cross(UP).normalize();
        // A nod is the head's own first; the neck bends for what is over 20 degrees.
        const nod = 0.15 * Math.max(-0.35, Math.min(0.35, pitch));
        rotateWorld(neck, side, pitch * (p.armed ? 0.2 : 0.3) - nod);
        rotateWorld(head, side, pitch * (p.armed ? 0.35 : 0.45) + nod);
        // Aiming: the shoulders come forward over the gun, the head stays up and the eyes on the mark.
        if (aimW > 0.01) {
          rotateWorld(spine[2], side, -0.12 * aimW);
          rotateWorld(head, side, 0.1 * aimW);
        }
      }
      jolt.pose(spine, neck, head, rotateWorld);
      if (!p.armed) jolt.bend(arms.l.upper, 'armL', 0.7, rotateWorld), jolt.bend(arms.r.upper, 'armR', 0.7, rotateWorld);
      if (plantW > 0.01) {
        // Landing hard: the body over the knees, down to the hand; the head up, the eyes ahead.
        side.set(0, 0, -1).applyQuaternion(rootQ).setY(0).normalize().cross(UP).normalize();
        rotateWorld(spine[0], side, -HARD_LAND.bend * plantW);
        rotateWorld(neck, side, HARD_LAND.bend * 0.5 * plantW);
      }
      // PUFF: out of breath after a sprint, shown once slowed down.
      puff = Math.max(0, Math.min(1, puff + (alive && !riding && p.speed > PUFF.fast && airW < 0.5 ? dt / PUFF.build : -dt / PUFF.rest)));
      const puffWant = alive && !riding && swimW < 0.5 && ladW < 0.5 && (sitW < 0.5 || benchW) && aimW < 0.5 ? puff * (1 - smooth(1.6, 2.8, p.speed)) : 0;
      puffShown += (puffWant - puffShown) * k(3);
      if (puffShown > 0.01) {
        breath += dt * Math.PI * 2 * (PUFF.rate[0] + PUFF.rate[1] * puffShown);
        const b = Math.sin(breath); // in (+) and out (-)
        // About `right` a positive turn tilts back: over a little at the waist, the chest up as it breathes in, the
        // eyes kept ahead.
        rotateWorld(spine[0], right, -PUFF.bend * puffShown);
        rotateWorld(spine[2], right, PUFF.chest * puffShown * b);
        rotateWorld(neck, right, PUFF.bend * 0.6 * puffShown);
        rotateWorld(head, right, PUFF.head * puffShown * b);
      }
      if (lie > 0.01) {
        // SWIM: lying in the water the head tilts back to look ahead.
        rotateWorld(neck, right, lie * SWIM.head[0]);
        rotateWorld(head, right, lie * SWIM.head[1]);
      }
      if (ladLean > 0.01) {
        // LADDER: looking up the ladder.
        rotateWorld(neck, right, ladLean * LADDER.head * 0.5);
        rotateWorld(head, right, ladLean * LADDER.head * 0.5);
      }
      // SQUARE: with a long gun in both hands the shoulders go with it; the head stays as it is.
      const both = shownGun && alive && !riding && p.far < FAR_ARMS ? armedW * (swapT < 1 ? longWas + (longOf(p.weapon) - longWas) * smooth(SWAP.turns[0], SWAP.turns[1], swapT) : longOf(held ?? p.weapon)) : 0;
      if (both > 0.01) {
        chest.updateWorldMatrix(true, true);
        v.copy(worldPos(arms.r.upper, swimA)).sub(worldPos(arms.l.upper, swimB));
        const line = Math.atan2(v.dot(fwd), v.dot(right));
        shoulderMid = Number.isNaN(shoulderMid) ? line : shoulderMid + (line - shoulderMid) * k(SQUARE.mid);
        const back = (line - shoulderMid) * (SQUARE.share + (SQUARE.low - SQUARE.share) * lowW) * both;
        rotateWorld(chest, UP, -back);
        rotateWorld(neck, UP, back);
        gunSwing = (line - shoulderMid - back) * both;
      } else (shoulderMid = NaN), (gunSwing = 0);
      // The hands loosely closed, as they hang or on the run (what they hold closes them all the way, below).
      handRun += (smooth(1.5, 3, p.speed) * go - handRun) * k(HANDS.ease);
      handOpen += ((alive && (p.handsUp || p.gesture || swimW > 0.5 || fallW > 0.5) ? 1 : 0) - handOpen) * k(HANDS.ease);
      if (p.far < HANDS.far && handOpen < 0.99) for (let i = 0; i < fingers.length; i++) {
        const f = fingers[i];
        f.free.copy(f.bone.quaternion), bendFinger(f, handRun + (idleW > 0.01 ? 0.12 * idleW * Math.sin(clock * 0.8 + idleSeed + (f.left ? 2 : 0)) : 0), 1 - handOpen);
      }
      spine[0].updateMatrixWorld(true); // the upper body (arms and head with it) as turned
      const armRun = (jogs + runs) * (1 - handOpen) * (1 - bodyW);
      const loose = alive && !riding && !flying && bodyW < 0.5 && both < 0.5 && swimW < 0.5 && ladW < 0.5 && sitW < 0.5 && playW < 0.5 && fallW < 0.5 && !p.handsUp && !p.gesture && !p.grab;
      looseW += ((loose ? 1 : 0) - looseW) * k(8);
      if (p.far < FAR_ARMS && handOpen < 0.99) for (let i = 0; i < armList.length; i++) {
        const arm = armList[i], hung = hangs[i], way = i ? 1 : -1; // out to the side: about the way they face, the right arm the other way round
        const elbow = worldPos(arm.lower, swimT), hand = worldPos(arm.wrist, swimB), from = worldPos(arm.upper, swimA);
        // An arm that hangs hangs clear of the leg (net/runPose.ts).
        let out = armOut * smooth(0.8, 0.95, (from.y - hand.y) / from.distanceTo(hand)) * (1 - handOpen) * (1 - bodyW), along = 0;
        if (looseW > 0.01) {
          // Its weight: behind as they set off or turn, on as they stop, down as they land; and never quite still (net/armWeight.ts).
          v.copy(elbow).sub(from);
          hand.sub(elbow).normalize();
          hung.step(dt, pulls, Math.atan2(-way * v.dot(right), -v.y), Math.acos(Math.max(-1, Math.min(1, -hand.y))), idleW, clock, idleSeed);
          const w = looseW * (1 - 0.35 * armRun);
          along = hung.along * w;
          out += hung.out * w;
          if (Math.abs(hung.elbow) > 2e-3) {
            v.normalize().cross(hand);
            rotateWorld(arm.lower, v.lengthSq() > 1e-3 ? v.normalize() : v.copy(right), hung.elbow * w);
          }
        } else hung.afresh();
        const turn = Math.hypot(along, out);
        if (turn > 1e-3) rotateWorld(arm.upper, v.copy(right).multiplyScalar(along / turn).addScaledVector(fwd, (way * out) / turn), turn), arm.upper.updateMatrixWorld(true);
      }
      if (armRun > 0.01 && p.far < FAR_ARMS) {
        for (let i = 0; i < 2; i++) {
          const arm = i ? arms.l : arms.r, knuckle = knuckles[i], finger = curled[i], leg = legs[1 - i];
          if (!knuckle) continue;
          // The fist over and round the thigh that comes up beside it (not down over both knees: HARD_LAND).
          const hip = worldPos(leg.upper, swimT), fist = worldPos(arm.wrist, swimB).lerp(worldPos(knuckle, swimA), 0.6);
          if (finger) fist.lerp(worldPos(finger, swimA), 0.5);
          v.copy(worldPos(leg.lower, swimA)).sub(hip);
          fist.sub(hip).addScaledVector(v, -Math.max(0, Math.min(1, fist.dot(v) / v.lengthSq())));
          const d = fist.length();
          if (d >= THIGH.near || d < 0.01) continue;
          v.copy(fist).divideScalar(d).addScaledVector(right, leg.sign * THIGH.out).normalize();
          worldPos(arm.wrist, swimT).addScaledVector(v, offThigh(d, v.dot(fist) / d) * armRun * (1 - plantW));
          reach(arm.upper, arm.lower, arm.wrist, swimT, worldPos(arm.lower, swimA));
          arm.upper.updateMatrixWorld(true);
        }
      }

      // Their weight: what the clips change in one frame, the arms go over in several (net/inertia.ts).
      for (let i = 0; i < weights.length; i++) if (alive && p.far < FAR_ARMS) weights[i].step(dt, 0.4 + 0.6 * handRun);
      else weights[i].afresh();

      figure.castShadow = !sitting; // in a car, the car casts the shadow
      // The body's hit box goes over and down with the trunk as it is drawn (leaning, crouched, turning round, braking): what
      // you see is what you hit. It stands on the ground under them, and passes as near to the hips as to the chest.
      let low = 1 - 0.25 * crouchW;
      swimT.copy(UP);
      if (onLegs) {
        root.worldToLocal(swimA.set(0, BOX.up, BOX.ahead).applyMatrix4(spine[1]!.matrixWorld));
        root.worldToLocal(worldPos(hips, swimB));
        const n = Math.max(0.1, swimA.y * swimA.y + swimB.y * swimB.y); // (rolling, both may be near the ground)
        swimT.set((swimA.x * swimA.y + swimB.x * swimB.y) / n, 1, (swimA.z * swimA.y + swimB.z * swimB.y) / n).normalize();
        low = Math.max(BOX.least, Math.min(1, (swimA.length() + BOX.over) / BOX.high));
      }
      hitBody.scale.y = low;
      hitBody.quaternion.setFromUnitVectors(UP, swimT);
      hitBody.position.copy(swimT).multiplyScalar(0.73 * low);
      body.crouched = crouchW;

      const armedNow = p.armed && alive && swimW < 0.5 && ladW < 0.3 && sitW < 0.3; // swimming, climbing: put away
      // SWAP: another gun asked for while one is in their hands: down, changed over at the bottom, back up. Drawn from
      // nothing, it is just there.
      if (!armedNow || held === null) (held = p.weapon), (swapT = 1);
      else if (held !== p.weapon && swapT >= 1) (swapT = 0), (asideWas = asideOf(held)), (longWas = longOf(held));
      if (swapT < 1) {
        swapT = Math.min(1, swapT + dt / SWAP.time);
        if (swapT >= 0.5 && held !== p.weapon) (held = p.weapon), handOver.start(SWAP.time * SWAP.over), (lowWas = freeWas = 0);
      }
      const swapW = swapT < 1 ? Math.sin(Math.PI * swapT) ** 2 : 0;
      // DROP: dying with a gun in their hands, it falls from them.
      if (alive) dropGun = null;
      else if (shownGun && !dropGun) {
        dropGun = shownGun;
        dropRest = false;
        const mag = shownGun.userData.mag as THREE.Object3D | null; // RELOAD: back in
        if (mag) mag.position.copy(mag.userData.rest);
        shownGun.getWorldPosition(dropAt);
        shownGun.getWorldQuaternion(dropQ);
        dropV.copy(fwd).multiplyScalar(DROP.ahead + Math.max(0, p.forward) * DROP.carry).addScaledVector(UP, DROP.up);
        dropAxis.copy(right).negate().addScaledVector(UP, (Math.random() - 0.5) * 0.6).normalize(); // the muzzle down
      }
      const gun = armedNow ? guns.get(held) ?? guns.get('pistol')! : dropGun;
      if (gun !== shownGun) {
        // A gun put away isn't kept up to date either (the renderer would every frame).
        if (shownGun) shownGun.visible = shownGun.matrixWorldAutoUpdate = false;
        if (gun) gun.visible = gun.matrixWorldAutoUpdate = true;
        shownGun = gun;
      }
      if (dropGun) {
        // How far its lowest point is under where it is held from (its box turned as the gun is).
        const box = dropGun.userData.bounds as THREE.Box3;
        const under = () =>
          -v.copy(box.min).add(box.max).multiplyScalar(0.5).applyQuaternion(dropQ).y +
          Math.abs(v.set(1, 0, 0).applyQuaternion(dropQ).y) * (box.max.x - box.min.x) * 0.5 +
          Math.abs(v.set(0, 1, 0).applyQuaternion(dropQ).y) * (box.max.y - box.min.y) * 0.5 +
          Math.abs(v.set(0, 0, 1).applyQuaternion(dropQ).y) * (box.max.z - box.min.z) * 0.5;
        const ground = p.ground ? p.ground(dropAt.x, dropAt.z, dropAt.y) : root.matrixWorld.elements[13];
        if (!dropRest) {
          dropV.y -= DROP.g * dt;
          dropAt.addScaledVector(dropV, dt);
          dropQ.premultiply(dropTurn.setFromAxisAngle(dropAxis, DROP.spin * dt));
          if (dropAt.y - under() <= ground) {
            dropAt.y = ground + under();
            dropRest = true;
            // How it will lie, chosen as it lands: on its side (its x up or down, whichever is nearer), the barrel
            // level the way it points (stood on end, the way they faced).
            dropX.set(1, 0, 0).applyQuaternion(dropQ);
            dropZ.set(0, 0, 1).applyQuaternion(dropQ).setY(0);
            if (dropZ.lengthSq() < 0.04) dropZ.copy(fwd).negate();
            dropZ.normalize();
            dropX.set(0, dropX.y < 0 ? -1 : 1, 0);
            dropY.crossVectors(dropZ, dropX);
            dropLie.setFromRotationMatrix(dropM.makeBasis(dropX, dropY, dropZ));
          }
        } else {
          dropQ.slerp(dropLie, k(DROP.settle));
          dropAt.y = ground + under(); // tipping over, on the ground
        }
        dropGun.position.copy(root.worldToLocal(v.copy(dropAt)));
        dropGun.quaternion.copy(dropQ).premultiply(root.getWorldQuaternion(dropTurn).invert());
        dropGun.updateMatrixWorld(true);
      }
      handOver.step(dt);
      const rises = handOver.secs === SHOT_UP && handOver.t < SHOT_UP * 0.7; // not up yet: its flame waits
      if (!rises) flashTime -= dt;
      for (let i = 0; i < gunList.length; i++) {
        const g = gunList[i];
        (g.userData.flash as THREE.Object3D).visible = g === shownGun && flashTime > 0 && !rises && g !== guns.get('laser'); // a laser has no flame: its beam's glow (effects.ts)
      }
      const grips = riding && !shownGun ? p.bike?.grips ?? sitting?.hands : undefined;
      // The hands close once they are there: getting in, the seat has no `bars` until they reach the wheel (world/carBoard.ts).
      const bars = grips ? p.bike?.bars ?? sitting?.bars : undefined;
      if (bars) heldBars = bars;
      barW = bars ? barW + (1 - barW) * k(12) : grips ? barW * (1 - k(12)) : 0;
      // Let go, and nowhere near it any more (the car it sat in last): no arm reaching back for it.
      if (!bars && barW > 0 && heldBars && worldPos(arms.l.upper, _c).distanceToSquared(heldBars[0].at) > 1.5 * 1.5) barW = 0;
      lapW = !grips ? 0 : lapW + ((sitting?.lap ? 1 : 0) - lapW) * k(8);
      if (grips) {
        // On a bike: both hands on the grips, the elbows bent down and a little out, further with the knees wide (in a car on the wheel, or the lap).
        const broad = p.bike?.out && !sitting ? Math.min(...p.bike.out) : 0;
        if (p.bike && !sitting && heldBars && barW >= 0.01) {
          // Neither lets go: the trunk gives way first (net/barReach.ts).
          for (const i of [0, 1] as const) {
            t.grip.onBar(i ? 'right' : 'left', heldBars[i], barAt[i], barTurn, 0.031);
            barAt[i].lerp(grips[i], 1 - barW);
            barMost[i] = armLengths[i ? 0 : 1] * armsLong * ARM_MOST + (1 - barW) * 0.5 + (p.arms ? p.arms.free * 0.6 : 0);
          }
          giveWay(spine, [neck, head], [arms.l.upper, arms.r.upper], barAt, barMost);
        }
        for (const [arm, grip, s] of [[arms.l, grips[0], -1], [arms.r, grips[1], 1]] as const) {
          worldPos(arm.upper, pole).addScaledVector(seatUp, -0.45 + 0.35 * broad).addScaledVector(seatRight, s * (0.3 + 0.3 * broad)).addScaledVector(seatFwd, -0.15);
          if (barW < 0.01) {
            reach(arm.upper, arm.lower, arm.wrist, grip, pole);
            if (lapW < 0.01) continue;
            onThigh(s, LAP, seatUp, seatRight);
            t.grip.onBar(s < 0 ? 'left' : 'right', rope, target, barTurn);
            reach(arm.upper, arm.lower, arm.wrist, target.lerp(worldPos(arm.wrist, swimT), 1 - lapW), pole);
            barFree.copy(arm.wrist.quaternion);
            alignHand(arm.wrist, barTurn, noTurn);
            arm.wrist.quaternion.slerp(barFree, 1 - lapW);
            continue;
          }
          t.grip.onBar(s < 0 ? 'left' : 'right', heldBars![s < 0 ? 0 : 1], target, barTurn, 0.031);
          target.lerp(grip, 1 - barW);
          if (p.arms) fromBelow(arm, target, p.arms, seatUp);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
          barFree.copy(arm.wrist.quaternion);
          alignHand(arm.wrist, barTurn, noTurn);
          arm.wrist.quaternion.slerp(barFree, 1 - barW);
        }
        if (barW > 0.01) for (const f of fingers) bendFinger(f, 'bar', barW);
        else if (lapW > 0.01) for (const f of fingers) bendFinger(f, BENCH.lie, lapW);
      }
      if (saddle && !shownGun && rideW > 0.01) {
        // On a horse with no gun in hand: both hands on the reins, the fingers closed round them.
        for (const f of fingers) bendFinger(f, 1, 1);
        toReins(arms.l, -1, rideW);
        toReins(arms.r, 1, rideW);
      }
      if (p.grab && p.grab.w > 0.01 && !shownGun && !riding) {
        for (const [arm, hand, s] of [[arms.l, p.grab.hands[0], -1], [arms.r, p.grab.hands[1], 1]] as const) {
          target.copy(worldPos(arm.wrist, _c)).lerp(hand, p.grab.w);
          worldPos(arm.upper, pole).addScaledVector(UP, -0.5).addScaledVector(right, s * 0.35).addScaledVector(fwd, -0.1);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
        }
      }
      // FALL: an arm out and up for balance, waving (`w` of the way from where it is).
      const flail = (i: number, w: number) => {
        if (w < 0.01) return;
        const arm = armList[i];
        const s = arm === arms.l ? -1 : 1;
        worldPos(arm.upper, fallS);
        const wave = Math.sin(fallT + (s > 0 ? 0 : 2.1));
        fallH.copy(right).multiplyScalar(s * 0.82).addScaledVector(UP, 0.32 + wave * FALL.wave * 2).addScaledVector(fwd, 0.22).normalize();
        fallH.multiplyScalar(armLengths[i] * 0.9).add(fallS).addScaledVector(fwd, wave * FALL.wave);
        fallP.copy(fallS).addScaledVector(UP, -0.4).addScaledVector(fwd, -0.3);
        armTo(arm, fallH, fallP, w);
      };
      const armAt = (arm: (typeof armList)[number]) => armList.indexOf(arm);
      if (!shownGun) for (let i = 0; i < armList.length; i++) flail(i, fallW);
      if (upW > 0.01 && !shownGun) {
        // Hands up (taken in): both arms up over the head, a little apart and forward, the elbows out to the sides.
        for (let i = 0; i < armList.length; i++) {
          const arm = armList[i];
          const s = arm === arms.l ? -1 : 1;
          const shoulder = worldPos(arm.upper, v);
          worldPos(arm.wrist, _c);
          target.copy(UP).multiplyScalar(0.92).addScaledVector(right, s * 0.32).addScaledVector(fwd, 0.18).normalize();
          target.multiplyScalar(armLengths[i] * 0.9).add(shoulder).lerp(_c, 1 - upW);
          pole.copy(shoulder).addScaledVector(right, s * 0.6).addScaledVector(fwd, -0.15);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
        }
      }
      if (swimW > 0.01 && !shownGun) {
        // SWIM: breaststroke swimming along, sculling treading water; the elbows out to the sides, under the water.
        for (const [arm, s] of [[arms.l, -1], [arms.r, 1]] as const) {
          const shoulder = worldPos(arm.upper, v);
          track(STROKE_ARM, stroke, swimA);
          swimA.lerp(swimB.set(-0.24 + 0.04 * Math.cos(2 * Math.PI * stroke), 0.3, 0.1 + 0.07 * (1 + Math.sin(2 * Math.PI * stroke))), 1 - swimGo);
          target.copy(shoulder).addScaledVector(armAx, swimA.x).addScaledVector(armFr, swimA.y).addScaledVector(right, s * swimA.z);
          target.lerp(worldPos(arm.wrist, swimT), 1 - swimW);
          pole.copy(shoulder).addScaledVector(right, s * 0.5).addScaledVector(armFr, 0.1).addScaledVector(armAx, -0.1 - 0.2 * (1 - swimGo));
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
        }
      }
      if (wadeW > 0.01 && !shownGun) {
        // WADE: the hands up out of the water, a little ahead and out, the elbows out.
        for (const [arm, s] of [[arms.l, -1], [arms.r, 1]] as const) {
          worldPos(arm.wrist, target);
          swimT.copy(target).addScaledVector(fwd, 0.12).addScaledVector(right, s * 0.08);
          swimT.y = Math.max(target.y, root.matrixWorld.elements[13] + wadeLine + WADE.over);
          target.lerp(swimT, wadeW);
          worldPos(arm.upper, pole).addScaledVector(UP, -0.3).addScaledVector(right, s * 0.5).addScaledVector(fwd, -0.2);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
        }
      }
      if (benchW && sitW > 0.01 && !shownGun) {
        // BENCH: the hands on the thighs once down (reaching for the knees on the way); together before the knees, bent forward.
        const w = sitW * smooth(0.25, 0.8, benchK);
        const together = benchWay[0];
        for (const f of fingers) bendFinger(f, BENCH.lie, w * (1 - together)), f.bone.quaternion.slerp(f.q, w * 0.75 * together);
        for (const [arm, s] of [[arms.l, -1], [arms.r, 1]] as const) {
          const knee = onThigh(s, BENCH.thigh, UP, right);
          if (together > 0.01) {
            // Before and between the knees, one hand round the other.
            fallP.copy(knee).addScaledVector(right, -s * (0.5 * worldPos(legs[0].lower, fallH).distanceTo(worldPos(legs[1].lower, fallS)) - 0.03)).addScaledVector(fwd, BENCH.fore.hands).addScaledVector(UP, 0.03 + (s > 0 ? 0.02 : 0));
            rope.at.lerp(fallP, together);
            rope.along.lerp(fallH.copy(fwd).multiplyScalar(0.5).addScaledVector(right, -s * 0.8).addScaledVector(UP, -0.3), together).normalize();
            rope.palm.lerp(fallH.copy(right).multiplyScalar(-s * 0.5).addScaledVector(fwd, -0.8), together).normalize();
          }
          if (deskW > 0.01 && benchDesk) {
            // DESK: on the table before them, the right hand over the left; or one at the keys and one at the mouse.
            const keys = benchDesk[2];
            fallP.copy(worldPos(hips, fallH)).addScaledVector(fwd, benchDesk[1] + (keys ?? DESK.on + (s > 0 ? 0.015 : 0))).addScaledVector(right, keys ? (s < 0 ? -DESK.key : DESK.mouse) : s * 0.035);
            fallP.y = root.matrixWorld.elements[13] + benchDesk[0] + DESK.over + (keys ? DESK.high : s > 0 ? DESK.stack : 0) + 0.07 * Math.sin(Math.PI * deskW);
            rope.at.lerp(fallP, deskW);
            rope.along.lerp(fallH.copy(fwd).multiplyScalar(keys ? 1 : 0.55).addScaledVector(right, -s * (keys ? (s < 0 ? 0.35 : 0.1) : 0.83)), deskW).normalize();
            rope.palm.lerp(fallH.copy(UP).multiplyScalar(-1), deskW).normalize();
          }
          t.grip.onBar(s < 0 ? 'left' : 'right', rope, target, barTurn);
          target.lerp(worldPos(arm.wrist, swimT), 1 - w);
          worldPos(arm.upper, pole).addScaledVector(UP, -0.4).addScaledVector(right, s * (0.42 - 0.12 * together - 0.16 * deskW)).addScaledVector(fwd, -0.22 + 0.3 * together + 0.2 * deskW);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
          barFree.copy(arm.wrist.quaternion);
          alignHand(arm.wrist, barTurn, noTurn);
          arm.wrist.quaternion.slerp(barFree, 1 - w);
        }
      } else if ((sitW > 0.01 || ropeW > 0.01) && !shownGun) {
        // SIT: the hands on the slide's sides, a little ahead of the hips, the fingers round them.
        const holds = swingW ? ropeW : sitW; // SWING: they let go of the ropes smoothly (18 % in the first picture: 12 m/s)
        for (const f of fingers) f.bone.quaternion.slerp(f.q, holds);
        for (const [arm, s] of [[arms.l, -1], [arms.r, 1]] as const) {
          target.copy(worldPos(hips, swimT)).addScaledVector(right, s * 0.3).addScaledVector(fwd, 0.1);
          target.y = seatY + SIT.hands;
          if (swingW) {
            // SWING: round the ropes.
            if (sit) worldPos(root, rope.at).addScaledVector(UP, SWING.up);
            else worldPos(hips, rope.at).addScaledVector(fwd, SWING.behind).addScaledVector(UP, SWING.up - SWING.hips); // letting go: with the body, their feet's place drops as the legs come down
            rope.at.addScaledVector(right, s * SWING.wide);
            rope.along.copy(fwd).addScaledVector(UP, 0.5);
            rope.palm.copy(right).multiplyScalar(-s);
            t.grip.onBar(s < 0 ? 'left' : 'right', rope, target, barTurn);
          }
          target.lerp(worldPos(arm.wrist, swimA), 1 - holds);
          // The elbow with the hand: it turned to its own side in one picture as they sat down and as they got up (10 m/s).
          const shoulder = worldPos(arm.upper, fallS);
          pole.copy(shoulder).addScaledVector(UP, swingW ? -0.5 : -0.3).addScaledVector(right, s * (swingW ? 0.25 : 0.4)).addScaledVector(fwd, -0.3);
          pole.lerp(worldPos(arm.lower, swimA), 1 - holds);
          if (clock - elbowSeen < 0.1) comeRound(shoulder, target, pole, elbowOff[s < 0 ? 0 : 1], THROW.elbow * dt);
          reach(arm.upper, arm.lower, arm.wrist, target, pole);
          if (swingW) {
            barFree.copy(arm.wrist.quaternion);
            alignHand(arm.wrist, barTurn, noTurn);
            arm.wrist.quaternion.slerp(barFree, 1 - holds);
          }
        }
      }
      if (playW > 0.01 && playOf && !shownGun) {
        // PLAY: each hand to what it holds, the fingers as far round it as it says.
        for (const [arm, hand, s] of [[arms.l, playOf.hands[0], -1], [arms.r, playOf.hands[1], 1]] as const) {
          const w = hand ? hand.w * playW : 0;
          if (!hand || w < 0.01) continue;
          for (const f of fingers) if (f.left === s < 0) {
            if (p.far < HANDS.far && handOpen < 0.99) f.bone.quaternion.slerp(_p.copy(f.free).slerp(f.q, HANDS.play[f.n]), w);
            closeFinger(f, w * hand.curl[f.n]);
          }
          t.grip.onBar(s < 0 ? 'left' : 'right', hand, target, barTurn);
          target.lerp(worldPos(arm.wrist, swimT), 1 - w);
          reach(arm.upper, arm.lower, arm.wrist, target, hand.elbow);
          barFree.copy(arm.wrist.quaternion);
          alignHand(arm.wrist, barTurn, noTurn);
          arm.wrist.quaternion.slerp(barFree, 1 - w);
          if (!hand.prop) continue;
          arm.wrist.updateMatrixWorld(true);
          tipOf('Thumb', s, hand.prop.position).add(tipOf('Index', s, swimT)).multiplyScalar(0.5);
          hand.prop.updateMatrixWorld(true);
        }
      }
      if (rollW > 0.01 && !shownGun) {
        // ROLL: a hand round each shin, just under the knee.
        const lets = over > ROLL.out[0] || !rollWant;
        for (const [arm, s] of [[arms.l, -1], [arms.r, 1]] as const) {
          const l = legs.find((e) => e.sign === s)!, held = rollHeld[s < 0 ? 0 : 1];
          if (lets) chest!.localToWorld(target.copy(held));
          else {
            target.copy(worldPos(l.lower, swimT)).lerp(worldPos(l.ankle, swimA), 0.38).addScaledVector(fwd, 0.07).addScaledVector(right, s * 0.05);
            chest!.worldToLocal(held.copy(target));
          }
          // (The elbow out and back: never in line with the hand, which goes from ahead of the chest to under the shoulder as the knees open.)
          worldPos(arm.upper, pole).addScaledVector(UP, -0.15).addScaledVector(right, s * 0.5).addScaledVector(fwd, -0.4);
          armTo(arm, target, pole, rollW);
        }
      }
      if (ladW > 0.01 && !shownGun) {
        // LADDER: each hand up its handle with the other foot (the left with the right), closed round it while it is in reach.
        for (const [arm, s] of [[arms.l, -1], [arms.r, 1]] as const) {
          const c = ladS.up / (2 * ladS.rung) + (s < 0 ? 0.5 : 0);
          const f = c - Math.floor(c);
          const m = Math.min(1, 2 * f);
          const way = f < 0.5 && ladS.up + LADDER.hands < ladS.top ? Math.sin(2 * Math.PI * f) : 0; // on its way up
          const hand = Math.min(LADDER.hands + 2 * ladS.rung * (m * m * (3 - 2 * m) - f), ladS.top - ladS.up); // no higher than the handle goes
          const shoulder = worldPos(arm.upper, v);
          // Upright handles stand still as you go up; a ladder's own rails lean away over you.
          const ahead = ladS.off + (ladS.rails ? ladS.slant * hand : ladS.grab - ladS.slant * ladS.up);
          worldPos(root, rope.at).addScaledVector(UP, hand).addScaledVector(fwd, ahead - LADDER.slack * way).addScaledVector(right, s * ladS.rail);
          rope.along.copy(fwd).addScaledVector(UP, Math.min(0.3, Math.max(-0.7, rope.at.y - shoulder.y + 0.2)));
          rope.palm.copy(right).multiplyScalar(-s);
          t.grip.onBar(s < 0 ? 'left' : 'right', rope, target, barTurn, 0.031);
          const w = ladW * (1 - smooth(1, 1.15, shoulder.distanceTo(target) / armLengths[s < 0 ? 1 : 0]));
          for (const g of fingers) if (g.left === s < 0) bendFinger(g, 'bar', w * (1 - 0.4 * way));
          pole.copy(shoulder).addScaledVector(UP, -0.5).addScaledVector(right, s * 0.4).addScaledVector(fwd, -0.3);
          armTo(arm, target, pole, w);
          barFree.copy(arm.wrist.quaternion);
          alignHand(arm.wrist, barTurn, noTurn);
          arm.wrist.quaternion.slerp(barFree, 1 - w);
        }
      }
      const hold = alive && !shownGun && !riding && !flying ? p.hold ?? null : null;
      if (hold && hold.w > 0.005) {
        // HOLD: a mug, a waffle or a bag in the right hand: before the chest, to the lips, or out to a place in the world.
        const arm = arms.r, w = hold.w, stand = fallH;
        if (hold.tip > 0.01 && !hold.eyes) rotateWorld(head, right, HOLD.back * hold.tip * hold.mouth);
        worldPos(spine[2], rope.at).addScaledVector(right, hold.at[0]).addScaledVector(UP, hold.at[1]).addScaledVector(fwd, hold.at[2]);
        stand.copy(UP).addScaledVector(fwd, 0.06);
        rope.along.copy(fwd).multiplyScalar(Math.cos(hold.way)).addScaledVector(right, -Math.sin(hold.way));
        if (hold.mouth > 0.005 && hold.out < 0.995) {
          // To the lips, wherever the head has them, tipped back over its near edge; the hand comes round it.
          head.getWorldQuaternion(barFree);
          const face = swimA.copy(headFace).applyQuaternion(barFree), crown = swimB.copy(headCrown).applyQuaternion(barFree);
          const [c, d] = [Math.cos(hold.tip), Math.sin(hold.tip)];
          const lips = head.localToWorld(fallP.copy(headLips));
          fallS.copy(crown).multiplyScalar(c).addScaledVector(face, -d);
          lips.addScaledVector(fallS, -hold.rim[0]).addScaledVector(crown, d * hold.rim[1]).addScaledVector(face, c * hold.rim[1]);
          rope.at.lerp(lips, hold.mouth);
          stand.lerp(fallS, hold.mouth);
          rope.along.lerp(swimT.copy(face).applyAxisAngle(crown, hold.way + 0.33), hold.mouth);
        }
        rope.at.lerp(hold.place, hold.out);
        stand.lerp(hold.stand, hold.out).normalize();
        rope.along.lerp(hold.along, hold.out);
        rope.along.addScaledVector(stand, -rope.along.dot(stand)).normalize();
        // What lies flat in the hand leans a little, its fingers up.
        if (hold.flat) (swimT.crossVectors(rope.along, stand), stand.applyAxisAngle(swimT, -0.3 * hold.flat * (1 - hold.out)), rope.along.applyAxisAngle(swimT, -0.3 * hold.flat * (1 - hold.out)));
        rope.palm.crossVectors(stand, rope.along);
        t.grip.onBar('right', rope, target, barTurn, HOLD.palm + hold.r);
        const off = fallS.copy(rope.at).sub(target); // from the wrist to it, the hand turned so
        if (holdR !== hold.r) (roundIt = bones.map((long) => wrapped(long, hold.r, HOLD.palm, HOLD.finger))), (holdR = hold.r);
        if (p.far < HANDS.far) for (const f of fingers) if (!f.left) {
          // Each finger lies round it, every bone against it at its middle; the thumb round its near side.
          if (f.of === 'Thumb') f.bone.quaternion.slerp(thumbAt(f.body, f.joint, 'cup', false, _q).slerp(thumbAt(f.body, f.joint, 'bar', false, _p), Math.max(0, Math.min(1, (0.0415 - hold.r) / 0.0255))), w);
          else {
            const to = roundIt[f.n][f.joint] * (1 - hold.flat) + HOLD.flat[f.joint] * hold.flat;
            f.bone.quaternion.multiply(_q.setFromAxisAngle(_a.set(-1, 0, 0), (to - bendOf(f.bone.quaternion)) * w));
          }
        }
        target.lerp(worldPos(arm.wrist, swimT), 1 - w);
        // The further its fingers point to the left, the further out the elbow.
        worldPos(arm.upper, pole).addScaledVector(UP, -0.5).addScaledVector(right, 0.3 + 0.55 * Math.max(0, hold.way - 0.42) * (1 - hold.out)).addScaledVector(fwd, -0.14);
        reach(arm.upper, arm.lower, arm.wrist, target, pole);
        barFree.copy(arm.wrist.quaternion);
        alignHand(arm.wrist, barTurn, noTurn);
        arm.wrist.quaternion.slerp(barFree, 1 - w);
        // Where the hand has it now, for what draws it.
        arm.wrist.updateWorldMatrix(true, false);
        arm.wrist.getWorldQuaternion(barFree).multiply(barTurn.invert());
        const palm = rope.palm.applyQuaternion(barFree);
        stand.applyQuaternion(barFree);
        hold.held.makeBasis(palm, stand, swimT.crossVectors(palm, stand)).setPosition(worldPos(arm.wrist, swimA).add(off.applyQuaternion(barFree)));
        hold.drawn++;
      }
      throwT = Math.min(THROW.time, throwT + dt); // THROW: with the gun gone or the figure down too, or it went on where it was at their return
      if (!shownGun || dropGun) return plant();
      // Far off the gun itself isn't drawn (a few pixels), its muzzle flash still is; its shadow only close by.
      const pieces = shownGun.userData.meshes as THREE.Mesh[];
      for (let i = 0; i < pieces.length; i++) {
        const m = pieces[i];
        m.visible = p.far < 50;
        m.castShadow = p.far < 14;
      }

      // CARRY: not aiming or firing, the gun low in front of the body.
      sinceShot += dt;
      // THROW: under way, the left hand off the gun for it.
      const throwW = alive && !riding && throwT < THROW.time ? smooth(0, THROW.eases[0], throwT) * (1 - smooth(THROW.time - THROW.eases[1], THROW.time, throwT)) : 0;
      const lowWant = alive && (!riding || saddle) && aimW < 0.1 && sinceShot > CARRY.quiet && wadeW < 0.5 && reloadW < 0.05 ? 1 : 0; // wading deep: up, over the water (WADE); reloading, up (RELOAD)
      lowW = settle(lowS, lowWant, lowWant ? CARRY.down : CARRY.up, dt);
      const offW = handOver.left; // SWAP, SHOT_UP: how much of where it was is left
      const long = shownGun !== guns.get('pistol');
      const one = (oneHand = !long ? lowW * (1 - rideW) : 0); // ONE_HAND
      const rests = saddle ? lowW * (1 - reloadW) * rideW : 0; // MOUNT_GUN
      // Carried low a long gun has its weight (net/armWeight.ts), and swings with the shoulders; aimed or fired it is where they aim.
      const heavy = long && alive && (!riding || saddle) ? lowW * (1 - reloadW) * (1 - rideW) : 0;
      if (heavy > 0.001) heft.step(dt, pulls, KILOS[held ?? p.weapon] ?? 1);
      else heft.afresh();
      portW = settle(portS, long && alive && !riding && shownGun !== guns.get('bazooka') ? Math.min(1, jogs * PORT.jog + runs) : 0, PORT.ease, dt);
      const across = portW * heavy;
      const apart = Math.max(one, swapW, long ? rests : rideW, freeWas * offW);
      const free = (freeNow = apart * (1 - throwW)); // the left hand off the gun: ONE_HAND, on the reins, or changing guns (SWAP); throwing, it throws (THROW)
      const aimNow = Math.max(-1.4, pitch + recoil.up + (-(long ? CARRY.long - (CARRY.long + PORT.up) * portW : CARRY.pistol + (ONE_HAND.down - CARRY.pistol) * one) - pitch) * lowW - SWAP.tip * swapW + heft.tip * heavy);
      const aim = aimNow + (RELOAD.pitch - aimNow) * reloadW + ((long ? MOUNT_GUN.up : -MOUNT_GUN.low) - aimNow) * rests; // RELOAD: in front of the chest
      // Aiming frame: barrel where they look, `side` to their right, `upAxis` the top of the gun.
      barrel.set(0, 0, -1).applyQuaternion(rootQ).setY(0).normalize();
      flatFwd.copy(barrel);
      flatSide.crossVectors(barrel, UP).normalize();
      if (heavy > 0.001) barrel.applyAxisAngle(UP, (heft.round + gunSwing + PORT.round * portW) * heavy);
      if (rests > 0.001) barrel.applyAxisAngle(UP, (Math.atan2(barrel.z * fwd.x - barrel.x * fwd.z, barrel.dot(fwd)) - (long ? MOUNT_GUN.out : 0)) * rests);
      side.crossVectors(barrel, UP).normalize();
      barrel.multiplyScalar(Math.cos(aim)).setY(Math.sin(aim));
      upAxis.crossVectors(side, barrel).normalize();
      if (reloadW > 0.001) {
        // RELOAD: canted, the magazine towards the left hand.
        side.applyAxisAngle(barrel, RELOAD.roll * reloadW);
        upAxis.applyAxisAngle(barrel, RELOAD.roll * reloadW);
      }
      if (heavy > 0.001) {
        side.applyAxisAngle(barrel, heft.roll * heavy);
        upAxis.applyAxisAngle(barrel, heft.roll * heavy);
      }
      back.copy(barrel).negate();

      // Upper body: lean with the aim, and for a long gun turn the chest so the left shoulder comes forward.
      q.setFromAxisAngle(flatSide, (pitch + recoil.up) * (1 - lowW) * 0.25 + recoil.lean);
      const aside = (swapT < 1 ? asideWas + (asideOf(p.weapon) - asideWas) * smooth(SWAP.turns[0], SWAP.turns[1], swapT) : asideOf(held ?? p.weapon)) * (1 + (PORT.twist - 1) * Math.max(across, portW * lowWas * offW)) * (1 - rests); // ASIDE
      if (aside > 1e-4) q.multiply(_p.setFromAxisAngle(UP, -aside));
      if (heavy > 0.001) q.premultiply(_p.setFromAxisAngle(UP, heft.round * heavy * 0.6)); // the chest stays behind with it
      if (recoil.turn > 1e-4) q.multiply(_p.setFromAxisAngle(UP, -recoil.turn)); // the butt pushes the right shoulder back (net/recoil.ts)
      if (throwW > 0) {
        // THROW: the chest turns the left shoulder back to wind up, then through.
        const [w1, w2] = THROW_AT;
        const [back1, through] = THROW.twist;
        const tw = throwT < w1 ? back1 * smooth(0, w1, throwT) : throwT < w2 ? back1 + (through - back1) * smooth(w1, w2, throwT) : through * (1 - smooth(w2, THROW.time, throwT));
        q.multiply(_p.setFromAxisAngle(UP, tw * throwW));
      }
      chest.getWorldQuaternion(_q);
      chest.quaternion.multiply(_r.copy(_q).invert().multiply(q).multiply(_q));
      if (aside > 0.001) rotateWorld(neck, UP, aside * ASIDE.neck), rotateWorld(head, UP, aside * (1 - ASIDE.neck));
      chest.updateMatrixWorld(true);

      // Place the gun: long guns with the butt in the right shoulder, the pistol held out in
      // front between the shoulders. A shot pushes it back.
      const box = shownGun.userData.bounds as THREE.Box3;
      const shoulder = worldPos(arms.r.upper, v);
      if (shownGun === guns.get('bazooka')) gunAt.copy(shoulder).addScaledVector(upAxis, 0.05).addScaledVector(barrel, 0.27).addScaledVector(side, 0.01);
      else if (long) gunAt.copy(shoulder).addScaledVector(side, -0.05).addScaledVector(upAxis, -0.02).addScaledVector(barrel, box.max.z + BUTT);
      else gunAt.copy(shoulder).addScaledVector(side, -0.16).addScaledVector(upAxis, 0.03).addScaledVector(barrel, 0.5 - CARRY.in * lowW - RELOAD.in * reloadW);
      if (across > 0.001) gunAt.lerp(v2.copy(shoulder).addScaledVector(flatSide, PORT.aside).addScaledVector(UP, -PORT.down).addScaledVector(flatFwd, PORT.ahead), across);
      if (rests > 0.001) {
        // MOUNT_GUN: on the right thigh.
        const [out, up, ahead] = long ? MOUNT_GUN.long : MOUNT_GUN.pistol;
        worldPos(hips, v2).addScaledVector(right, out).addScaledVector(UP, up + MOUNT_GUN.clear * (onto?.holds ?? 0)).addScaledVector(fwd, ahead);
        if (long) v2.addScaledVector(barrel, box.max.z);
        gunAt.lerp(v2, rests);
      }
      gunAt.addScaledVector(barrel, -recoil.push);
      // Carried along with each step (and never at once: as other strides take over, it was 2 cm lower in one picture).
      const bob = Math.cos(phase * Math.PI * 4) * 0.008 * go * (1 - 0.6 * aimW) - Math.cos(phase * Math.PI * 4 - 0.9) * 0.012 * (jogs + runs) * heavy;
      gunBob += Math.max(-CARRY.bobs * dt, Math.min(CARRY.bobs * dt, bob - gunBob));
      gunAt.addScaledVector(UP, gunBob);
      if (heavy > 0.001) gunAt.addScaledVector(UP, heft.up * heavy).addScaledVector(side, heft.aside * heavy);
      gunAt.addScaledVector(UP, -SWAP.drop * swapW).addScaledVector(side, SWAP.out * swapW); // SWAP: down and out
      basis.makeBasis(side, upAxis, back);
      gripFrame.setFromRotationMatrix(basis);
      handOver.turn(gripFrame, rootQ); // SWAP, SHOT_UP
      const anchors = t.grip.guns[held ?? p.weapon];
      gripOffsets[0].copy(anchors.right.at).applyQuaternion(gripFrame);
      gripOffsets[1].copy(anchors.left.at).applyQuaternion(gripFrame);
      for (let i = 0; i < armList.length; i++) worldPos(armList[i].upper, shoulders[i]);
      // The butt stays in front of the shoulder: the left hand comes back along the gun as far as its arm asks.
      if (long && anchors.left.cup) gripOffsets[1].addScaledVector(back, slideBack(v2.copy(gunAt).add(gripOffsets[1]), shoulders[1], back, armLengths[1] * 0.97, SLIDE));
      else fitGrip(gunAt, gripOffsets, shoulders, armLengths);
      // ONE_HAND: the grip where the clip has the right hand (its swing with the stride), the gun hanging from it. Falling
      // (FALL), that hand out to the side with it.
      flail(armAt(arms.r), fallW * one);
      if (one > 0.001) gunAt.lerp(worldPos(arms.r.wrist, v2).sub(gripOffsets[0]), one);
      const handAt = _c.copy(gunAt).add(gripOffsets[0]); // the right hand's place
      handOver.move(handAt, rootQ, root.getWorldPosition(v2));
      gunAt.copy(handAt).sub(gripOffsets[0]);
      if (swapW > 0.001) {
        const reachR = v2.copy(gunAt).add(gripOffsets[0]).sub(shoulders[0]).length();
        if (reachR > armLengths[0] * 0.97) gunAt.addScaledVector(v2, (armLengths[0] * 0.97) / reachR - 1); // SWAP: within reach
      }
      handOver.keep(gripFrame, _c.copy(gunAt).add(gripOffsets[0]), rootQ, root.getWorldPosition(v2));
      shownGun.quaternion.copy(gripFrame).premultiply(_r.copy(rootQ).invert());
      root.worldToLocal(shownGun.position.copy(gunAt));
      shownGun.updateMatrixWorld(true);

      // Hands: the right closed round the grip, the left under the fore-end or round the front grip; on the pistol the
      // left hand cups the right. Elbows point down and out.
      for (let i = 0; i < fingers.length; i++) {
        const f = fingers[i];
        const want = anchors.left.cup ? f.cup : f.q;
        if (f.left && free > 0.001) f.bone.quaternion.slerp(want, 1 - free); // ONE_HAND, SWAP: the free hand as the clip has it
        else f.bone.quaternion.copy(want);
      }
      target.copy(gunAt).add(gripOffsets[0]);
      pole.copy(shoulder).addScaledVector(UP, -0.5).addScaledVector(across > 0.001 ? flatSide : side, 0.35).addScaledVector(across > 0.001 ? flatFwd : barrel, -0.2);
      if (across > 0.001) pole.lerp(v2.copy(shoulder).addScaledVector(flatSide, PORT.elbow[0]).addScaledVector(UP, PORT.elbow[1]).addScaledVector(flatFwd, PORT.elbow[2]), across);
      if (one > 0.001) pole.lerp(worldPos(arms.r.lower, v2), one); // ONE_HAND: the elbow where the clip has it too (held out it stood off 45 to 64 degrees, their left one 20)
      reach(arms.r.upper, arms.r.lower, arms.r.wrist, target, pole, ARM_SOFT);
      alignHand(arms.r.wrist, gripFrame, anchors.right.turn);
      // On a horse the left hand has the reins while the right one holds the gun (a pistol always; MOUNT_GUN).
      if (saddle && free > 0.001) {
        toReins(arms.l, -1, rideW, true, rideW * free);
        for (let i = 0; i < fingers.length; i++) if (fingers[i].left) bendFinger(fingers[i], 1, rideW * free);
        arms.l.upper.updateMatrixWorld(true);
      }
      if (free > 0.999) return flail(armAt(arms.l), fallW), plant(); // ONE_HAND, SWAP: the left arm as the clip swings it (FALL: waving)
      if (free > 0.001) for (let i = 0; i < 3; i++) freeArm[i].copy(leftArm[i].quaternion);
      target.copy(gunAt).add(gripOffsets[1]);
      if (reloadW > 0.001) {
        // RELOAD: the left hand to the magazine well, down to the vest's pouch and back (the shotgun, shell by shell).
        const [wa, wd] = RELOAD.well;
        const [pu, pa, pl] = RELOAD.pouch;
        wayPts[0].copy(target);
        wayPts[1].copy(gunAt).add(gripOffsets[0]).addScaledVector(barrel, long ? wa : 0).addScaledVector(upAxis, -(long ? wd : 0.1));
        wayPts[3].copy(wayPts[1]).addScaledVector(upAxis, RELOAD.push);
        swimT.set(0, 0, -1).applyQuaternion(rootQ).setY(0).normalize(); // ahead, flat
        wayPts[2].copy(worldPos(hips, v2)).addScaledVector(UP, pu).addScaledVector(swimT, pa).addScaledVector(swimT.set(swimT.z, 0, -swimT.x), pl);
        const way = (held ?? p.weapon) === 'shotgun' ? SHELL_WAY : MAG_WAY;
        let i = 1;
        while (i < way.length - 1 && way[i][0] < reloadR) i++;
        const [t0, a] = way[i - 1];
        const [t1, b] = way[i];
        const e = smooth(t0, t1, reloadR);
        v2.copy(wayPts[a]).lerp(wayPts[b], e);
        target.lerp(v2, reloadW);
      }
      const mag = shownGun.userData.mag as THREE.Object3D | null;
      if (mag) {
        // RELOAD: out with the hand from the well, as far from where it rests as the hand is from the well.
        const [out, home] = RELOAD.mag;
        mag.position.copy(mag.userData.rest);
        if (reloadW > 0.5 && reloadR > out && reloadR < home && (held ?? p.weapon) !== 'shotgun') mag.position.add(shownGun.worldToLocal(v2.copy(target))).sub(shownGun.worldToLocal(v.copy(wayPts[1])));
      }
      const left = worldPos(arms.l.upper, new THREE.Vector3());
      pole.copy(left).addScaledVector(UP, -0.5).addScaledVector(across > 0.001 ? flatSide : side, -0.3).addScaledVector(across > 0.001 ? flatFwd : barrel, -0.1);
      if (throwW > 0.001) {
        // THROW: over and behind the shoulder, out ahead and up, down across the body; the elbow out to the side.
        throwF.set(0, 0, -1).applyQuaternion(rootQ).setY(0).normalize();
        throwL.set(throwF.z, 0, -throwF.x);
        throwPts[0].copy(target);
        if (apart > 0.001) throwPts[0].lerp(worldPos(arms.l.wrist, v2), apart); // from where the hand is
        throwPts[1].copy(left).addScaledVector(UP, 0.18).addScaledVector(throwF, -0.15).addScaledVector(throwL, 0.05);
        throwPts[2].copy(left).addScaledVector(UP, 0.12).addScaledVector(throwF, 0.5);
        throwPts[3].copy(left).addScaledVector(UP, -0.35).addScaledVector(throwF, 0.35).addScaledVector(throwL, -0.2);
        throwPts[4].copy(left).addScaledVector(UP, -0.1).addScaledVector(throwF, 0.2).addScaledVector(throwL, 0.3);
        throwPoles[0].copy(pole);
        throwPoles[1].copy(left).addScaledVector(throwL, 0.5).addScaledVector(UP, 0.1).addScaledVector(throwF, -0.1);
        throwPoles[2].copy(left).addScaledVector(throwL, 0.4).addScaledVector(UP, -0.1);
        throwPoles[3].copy(left).addScaledVector(throwL, 0.3).addScaledVector(UP, -0.4);
        throwPoles[4].copy(left).addScaledVector(throwL, 0.3).addScaledVector(UP, -0.35).addScaledVector(throwF, -0.25);
        target.copy(along(THROW_WAY, throwPts, throwT, v2));
        pole.lerp(along(THROW_WAY, throwPoles, throwT, v2), throwW);
        if (clock - elbowSeen < 0.1) comeRound(left, target, pole, elbowOff[0], THROW.elbow * dt);
      }
      reach(arms.l.upper, arms.l.lower, arms.l.wrist, target, pole, ARM_SOFT);
      const wristWas = throwW > 0.001 ? _q.copy(arms.l.wrist.quaternion) : null; // THROW: the hand as the arm carries it
      alignHand(arms.l.wrist, gripFrame, anchors.left.turn);
      if (wristWas) {
        arms.l.wrist.quaternion.slerp(wristWas, throwW);
        arms.l.wrist.updateMatrixWorld(true);
      }
      if (free > 0.001) {
        for (let i = 0; i < 3; i++) leftArm[i].quaternion.slerp(freeArm[i], free);
        arms.l.upper.updateMatrixWorld(true);
        flail(armAt(arms.l), fallW * free);
      }
      worldPos(arms.l.lower, elbowOff[0]).sub(worldPos(arms.l.upper, v2));
      worldPos(arms.r.lower, elbowOff[1]).sub(worldPos(arms.r.upper, v2));
      elbowSeen = clock;
      plant();
    },
  };
  const pose = body.animate;
  body.animate = (dt, p) => posing(pose, dt, p);
  return limping(body, figure, () => lowDetail, () => shownGun);
}
