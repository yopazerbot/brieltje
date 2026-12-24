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
  sitting?: boolean;
  /** What you stand or sit on (the footsteps' surface) */
  mat: string;
  /** It lets go of you: from the next frame on you fall or walk with the speed above */
  done?: boolean;
  /** Thrown up in the air: jump held is no wish to fly until you stand again */
  thrown?: boolean;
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
}

/** Someone sitting on a swing, for their figure (net/swat.ts SWING). */
export interface OnSwing {
  /** The ropes' angle (rad, + ahead of them) and their legs: -1 tucked under to 1 out ahead */
  a: number;
  kick: number;
}
