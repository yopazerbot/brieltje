/**
 * The body on the run and hands with nothing in them (24 Dec 2026). What the recorded strides lack, measured over whole
 * strides against how people run: at a jog the trunk was 19 degrees over (5 to 8 is how one jogs), at a sprint 20 (10 to
 * 15), all of the back with it (7 and 27 degrees where standing it is -11 and 9), the neck 40 ahead and the eyes 9 down:
 * an old man's shuffle. The elbows went as straight as 33 degrees, the heel came no higher at a sprint than at a jog,
 * and every finger was straight but for 26 degrees at the knuckles, in every gait: hands like paddles.
 *
 * Plain numbers and no three.js, so it has a test of its own; net/swat.ts turns the bones by them, weighed by how much of
 * the jog and of the sprint shows. Everyone sees the same: it follows from the strides alone.
 */

/** How far the bones of the lower back (Hips, Abdomen, Torso) come up from each stride's own stoop, and the chin down again after them (rad). */
export const UPRIGHT = {
  Jog: { back: [0.12, 0.08, 0.05], chin: 0.13 },
  Run: { back: [0.08, 0.06, 0.06], chin: 0.12 },
} as const;

/** The elbows on the run: `about` degrees, and how much of their own swing round `mean` they `keep`; the wrists go `wrist` of the way to straight. */
export const ELBOW = { about: 92, mean: 76, keep: 0.5, wrist: 0.5 } as const;
/** How much further an elbow bends (rad), bent `flex` rad now. */
export const elbowMore = (flex: number): number => ((ELBOW.about - ELBOW.mean * ELBOW.keep) * Math.PI) / 180 - (1 - ELBOW.keep) * flex;

/** At a sprint the heel comes up behind: `most` m more, once the ankle is `from` m off the ground, all of it at `to`. */
export const HEEL = { from: 0.18, to: 0.38, most: 0.1, shin: 0.43 } as const;
/** How much higher the ankle goes (m), `h` m over where it stands. */
export function heelMore(h: number): number {
  const x = Math.min(1, Math.max(0, (h - HEEL.from) / (HEEL.to - HEEL.from)));
  return HEEL.most * x * x * (3 - 2 * x);
}

/**
 * Empty hands: at rest they hang half curled, more so towards the little finger; on the run they are loosely closed.
 * How far each finger goes from the strides' flat hand to a fist round a grip. `ease`: how fast they change (1/s); past
 * `far` m nobody sees it.
 */
export const HANDS = {
  rest: { Thumb: 0.15, Index: 0.24, Middle: 0.32, Ring: 0.38, Pinky: 0.42 },
  run: { Thumb: 0.45, Index: 0.55, Middle: 0.6, Ring: 0.63, Pinky: 0.65 },
  ease: 5, far: 30,
} as const;
export type Finger = keyof typeof HANDS.rest;
/** A finger's curl with the hand `run` of the way (0 at rest, 1 running). */
export const curl = (f: Finger, run: number): number => HANDS.rest[f] + (HANDS.run[f] - HANDS.rest[f]) * run;
