import type { Matrix4, Object3D, Vector3 } from 'three';

/**
 * What the things to play on (toys/toys.ts) ask of the player, and give back for each frame they have them (src/player.ts
 * `toy`). Types only: the player's code loads on a phone too, the toys never do.
 */

/** Where the player is and how they move. */
export interface Rider {
  x: number;
  z: number;
  feet: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  /** The ground's height under them */
  floor: number;
}

/** Of the frame's input (controls/input.ts), what a toy listens to. */
export interface ToyInput {
  moveX: number;
  moveY: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  downHeld: boolean;
  sprint: boolean;
  fireHeld: boolean;
  aimHeld: boolean;
  /** R, or Square: at a game, the café's regular comes or goes */
  reloadPressed: boolean;
  /** The number keys, a bit each: down now, and gone down since the last frame */
  digits: number;
  digitsPressed: number;
}

/** A frame in a toy's hands. */
export interface Held {
  x: number;
  z: number;
  feet: number;
  vx: number;
  vy: number;
  vz: number;
  /** The eyes from the feet: along x, up and along z (m) */
  eye: [number, number, number];
  /** The view tips up with it (rad), and turns with it this frame */
  tip?: number;
  turn?: number;
  /** The view tips by this much this frame, for good (rad) */
  nod?: number;
  /** The view leans over with it (rad, + to the left), as far as Camera movement lets it */
  roll?: number;
  sitting?: boolean;
  /** What you stand or sit on (the footsteps' surface) */
  mat: string;
  /** It lets go of you: from the next frame on you fall or walk with the speed above */
  done?: boolean;
  /** Thrown up in the air: jump held is no wish to fly until you stand again */
  thrown?: boolean;
  /** The down key is one of its own: nobody crouches */
  upright?: boolean;
  /** Letting go of someone who sat: how far their feet still come down under them, to stand (m) */
  fold?: number;
}

export interface Toy {
  /** One frame: what it does with the player, or null when it doesn't have them. `looked`: they looked round themselves. */
  step(p: Rider, dt: number, input: ToyInput, looked: boolean): Held | null;
  /** Coming down at (x, z) on it: it takes the speed, nothing thuds. */
  takes(x: number, z: number): boolean;
  /** Let go at once: put elsewhere, flying, down. */
  drop(): void;
  /** Turning over in the air: how far (rad, + forward; 0 upright) */
  readonly flip: number;
}

/** Someone sitting down, sitting or getting up again (toys/rest.ts), for their figure (net/swat.ts BENCH). */
export interface OnBench {
  /** 0 standing, their back to the seat, to 1 sitting on it */
  k: number;
  /** The seat's top over the floor (m) */
  top: number;
  /** Where the left and the right foot stand: x, how high they are lifted off the floor, z (world). Null: still walking to it */
  feet: [[number, number, number], [number, number, number]] | null;
  /** A table before them, for the forearms: its top over the floor, and how far its edge is ahead of the hips (m) */
  desk?: readonly [number, number, number?] | null;
}

/** What a hand does while its owner plays at something: it closes round `at`, points `along` (wrist to knuckles), its palm to `palm`, the elbow towards `elbow` (all in the world). */
export interface PlayHand {
  /** How much it does it (0 to 1) */
  w: number;
  at: Vector3;
  along: Vector3;
  palm: Vector3;
  elbow: Vector3;
  /** The fingers from half open (0: HANDS.play in net/runPose.ts) to round a gun's grip (1) and on, round something thinner: the thumb, then the four */
  curl: readonly [number, number, number, number, number];
  /** Held between the thumb and the first finger: put there each frame, turned as it is */
  prop?: Object3D | null;
}

/** Something in the right hand while its owner goes about (toys/treats.ts), for their figure (net/swat.ts HOLD): before the chest, to the lips and back, or out to a place in the world. */
export interface Holding {
  /** How much the hand has it up (0 to 1) */
  w: number;
  /** How thick it is where the hand has it (its radius, m; the fingers close round that), or flat (1: they lie along it, the thumb on its front) */
  r: number;
  flat: number;
  /** The way the fingers go round or along it, from straight ahead to the left (rad) */
  way: number;
  /** From the upper chest's joint: to the right, up, ahead (m) */
  at: readonly [number, number, number];
  /** At the lips this much (0 to 1), tipped back `tip` rad there; `rim`: what of it touches them, from its middle up and towards the face (m) */
  mouth: number;
  tip: number;
  rim: readonly [number, number];
  /** At `place` instead, this much of the way (0 to 1): the way it stands there and the way the fingers go (all in the world) */
  out: number;
  place: Vector3;
  stand: Vector3;
  along: Vector3;
  /** Seen out of its owner's own eyes: the figure without its head */
  eyes: boolean;
  /** Before the camera, for that (world/footCam.ts) */
  see?(camera: Object3D): void;
  /** Written by the figure each time it is posed: where its hand has it (x from the palm to it, y the way it stands), and how often */
  held: Matrix4;
  drawn: number;
}

/** Someone at a game with a place of its own (toys/play.ts), for their figure (net/swat.ts PLAY). */
export interface AtPlay {
  /** The way the figure faces (a camera's yaw) */
  yaw: number;
  /** Left and right; null: as it hangs */
  hands: [PlayHand | null, PlayHand | null];
  /** The body leans this way (rad, towards x and z), and turns at the waist (rad, to the left) */
  lean: readonly [number, number];
  twist: number;
  /** Where the left and the right foot stand (x, z, and how high over the figure's own floor if they aren't on it), once there; null: as they walk */
  feet: readonly [readonly [number, number, number?], readonly [number, number, number?]] | null;
  /** Hanging by the hands (0 to 1): the toes point down */
  hang?: number;
  /** Bent far over: the hips this much lower (m), and how much of the lean the head makes good, looking ahead (0 to 1) */
  drop?: number;
  level?: number;
  /** How much of the lean is in the hips (0 to 1): over a low table the back stays nearly straight; the rest, or all of it, at the waist */
  hinge?: number;
  /** Your own figure, filmed from so near that it would be in the way: not drawn; 'head': only that, you look out from where it is */
  hidden?: boolean | 'head';
  /** The whole of `figure` moves by itself: laid on it after all the rest of its pose, `w` of the way (0 to 1; toys/danceBody.ts) */
  body?(figure: Object3D, w: number): void;
}

/** Someone sitting on a swing, for their figure (net/swat.ts SWING). */
export interface OnSwing {
  /** The ropes' angle (rad, + ahead of them) and their legs: -1 tucked under to 1 out ahead */
  a: number;
  kick: number;
}
