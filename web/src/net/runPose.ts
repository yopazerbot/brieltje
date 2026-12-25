/**
 * The body on the run and hands with nothing in them (24 Dec 2026). What the recorded strides lack, measured over whole
 * strides against how people run: at a jog the trunk was 19 degrees over (5 to 8 is how one jogs), at a sprint 20 (10 to
 * 15), all of the back with it (7 and 27 degrees where standing it is -11 and 9), the neck 40 ahead and the eyes 9 down:
 * an old man's shuffle. (Part of that was our body's own stoop, counted twice in every clip: since 25 Dec 2026 the clips
 * have it once, tools/player_rig.py. What is left here is the recorded runner's.) The elbows went as straight as 33
 * degrees, the heel came no higher at a sprint than at a jog, and every finger was straight but for 26 degrees at the
 * knuckles, in every gait: hands like paddles.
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
 * Empty hands, by how far a finger's three joints are bent (degrees: at the knuckle, in the middle, before the tip).
 * Hanging, a hand is bent at the knuckles and in the middle and little at the tips, somewhat more towards the little
 * finger; on the run it closes to a loose fist. `bar`: closed round a bike's grip or a car's wheel (some 32 mm thick), each
 * bone lying on it. Until 25 Dec 2026 each finger went all or part of the way to the fist round a gun's grip, whose index
 * lies along the trigger and whose thumb stands off: on the run that was an open claw, and at the wheel a loose hook.
 * `ease`: how fast they change (1/s); past `far` m nobody sees it. (The people in everyday clothes have their last joint
 * some 10 degrees straighter than its bone.) `clear`: how much further out from the hips an arm hangs (rad; the man, the
 * woman): as the clips have it, the fingers were 4 to 5 cm inside the thigh. `play`: the half open hand, from the thumb on, that
 * the games' curls count from (toys/held.ts; how far from the strides' flat hand to the fist round a gun): their fingertips are
 * set by it.
 */
export const HANDS = {
  rest: { Index: [30, 35, 20], Middle: [35, 38, 22], Ring: [39, 42, 24], Pinky: [43, 45, 26] },
  run: { Index: [62, 82, 42], Middle: [66, 84, 44], Ring: [69, 85, 45], Pinky: [72, 84, 45] },
  bar: { Index: [56, 84, 24], Middle: [65, 85, 27], Ring: [53, 80, 28], Pinky: [31, 69, 27] },
  ease: 5, far: 30, clear: [0.07, 0.085], play: [0.15, 0.24, 0.32, 0.38, 0.42],
};
export type Finger = keyof typeof HANDS.rest;
/**
 * At a sprint the hand that comes down passes the thigh that comes up beside it; as recorded, the left one went through it.
 * `near`: a fist's middle stays this far (m) from the thigh's middle line, over it and round its outside (`out`: how much to
 * the side for each part straight away from it).
 */
export const THIGH = { near: 0.14, out: 0.8 } as const;
/** How far (m) a fist `d` m from that line has to go for it, on a way whose cosine with straight away from the line is `away`. */
export const offThigh = (d: number, away: number): number => (d >= THIGH.near ? 0 : Math.sqrt(away * away * d * d + THIGH.near * THIGH.near - d * d) - away * d);
/** How far a finger's joint (0: the knuckle) is bent (rad) with the hand `run` of the way (0 at rest, 1 running), or round a bar. */
export const bent = (f: Finger, joint: number, run: number | 'bar'): number => ((run === 'bar' ? HANDS.bar[f][joint] : HANDS.rest[f][joint] + (HANDS.run[f][joint] - HANDS.rest[f][joint]) * run) * Math.PI) / 180;
/** How far a finger's bone is bent now (rad): its turn from the bone before it, about its own -x. */
export const bendOf = (q: { x: number; w: number }): number => 2 * Math.atan2(q.w < 0 ? q.x : -q.x, Math.abs(q.w));

/**
 * How far a finger's three joints bend (rad) to lie round a thing `r` m thick (its radius), whose middle is `r` + `palm` out of
 * the hand's own bones and 1.45 cm behind the knuckle: as a hand closes, each joint its share, until the tip is on it.
 * `long`: its bones (m); `flesh`: from a bone's middle to its skin.
 */
export function wrapped(long: readonly number[], r: number, palm: number, flesh: number): number[] {
  const share = [1, 0.88, 0.5];
  let k = 0.2;
  for (; k < 1.45; k += 0.01) {
    let x = 0.0145, y = 0, way = 0;
    long.forEach((l, i) => ((way += share[i] * k), (x += l * Math.cos(way)), (y += l * Math.sin(way))));
    if (Math.hypot(x, y - r - palm) < r + flesh) break;
  }
  return share.map((q) => q * k);
}

/**
 * The left thumb's three joints, the man's and the woman's (her palm is shorter), each its turn from the bone before it
 * (x, y, z, w): hanging, beside the index with its nail to the front; in the fist, its pad on the index's second bone; round
 * a bar, on its far side beside the index; round a mug some 8 cm across, on the side away from the fingers (`cup`).
 * Found by trying turns until the thumb lay there without going through a finger. The right thumb is its mirror image: y
 * and z the other way.
 */
export const THUMB = [
  {
    rest: [[0.008, 0.099, -0.204, 0.974], [-0.057, -0.132, 0.13, 0.981], [0.056, -0.016, 0.125, 0.991]],
    run: [[-0.342, 0.164, -0.3, 0.875], [0.108, -0.119, 0.423, 0.892], [0.399, 0.007, 0.23, 0.887]],
    bar: [[-0.515, 0.087, -0.432, 0.735], [0.175, -0.109, 0.533, 0.82], [0.392, 0.006, 0.228, 0.891]],
    cup: [[-0.686, 0.078, -0.16, 0.706], [0.044, -0.126, 0.313, 0.94], [0.178, -0.008, 0.164, 0.97]],
  },
  {
    rest: [[-0.076, 0.121, -0.251, 0.958], [-0.023, -0.13, 0.187, 0.974], [0.031, -0.018, 0.116, 0.993]],
    run: [[-0.455, 0.127, -0.394, 0.788], [0.142, -0.114, 0.466, 0.866], [0.457, 0.011, 0.239, 0.857]],
    bar: [[-0.591, 0.134, -0.492, 0.626], [0.153, -0.113, 0.484, 0.854], [0.426, 0.009, 0.231, 0.875]],
    cup: [[-0.757, 0.015, -0.301, 0.58], [0.037, -0.126, 0.291, 0.948], [0.227, -0.005, 0.176, 0.958]],
  },
];
/** A thumb joint's turn of `body` (0 the man, 1 the woman) with the hand `run` of the way (0 at rest, 1 running) or round a bar, into `out`. */
export function thumbAt<Q extends { set(x: number, y: number, z: number, w: number): unknown }>(body: number, joint: number, run: number | 'bar' | 'cup', left: boolean, out: Q): Q {
  const own = THUMB[body], bar = typeof run === 'string', a = (bar ? own[run] : own.rest)[joint], b = own.run[joint], at = (i: number): number => a[i] + (bar ? 0 : (b[i] - a[i]) * run);
  const x = at(0), y = at(1), z = at(2), w = at(3);
  const long = Math.hypot(x, y, z, w), side = left ? long : -long;
  out.set(x / long, y / side, z / side, w / long);
  return out;
}
