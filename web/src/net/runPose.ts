/**
 * Hands with nothing in them, and a running fist beside a thigh (24 Dec 2026). Until 28 Dec 2026 this also took the back up on
 * the run, held the elbows about square and lifted the heels at a sprint, against the faults of the strides of then; the
 * strides are whole recorded people now (tools/player_rig.py), who do all that as people do.
 *
 * Plain numbers and no three.js, so it has a test of its own; net/swat.ts turns the bones by them, weighed by how much of
 * the jog and of the sprint shows. Everyone sees the same: it follows from the strides alone.
 */

/**
 * Empty hands, by how far a finger's three joints are bent (degrees: at the knuckle, in the middle, before the tip).
 * Hanging, a hand is bent at the knuckles and in the middle and little at the tips, somewhat more towards the little
 * finger; on the run it closes to a loose fist. `bar`: closed round a bike's grip or a car's wheel (some 32 mm thick), each
 * bone lying on it. Until 25 Dec 2026 each finger went all or part of the way to the fist round a gun's grip, whose index
 * lies along the trigger and whose thumb stands off: on the run that was an open claw, and at the wheel a loose hook.
 * `ease`: how fast they change (1/s); past `far` m nobody sees it. (The people in everyday clothes have their last joint
 * some 10 degrees straighter than its bone.) `clear`: how much further out from the hips an arm hangs (rad; the man, the
 * woman): with less the fingers come into the thigh (0.07 and 0.085 until 28 Dec 2026, when arms of another recording hung in it; the elbows stood off the body). `play`: the half open hand, from the thumb on, that
 * the games' curls count from (toys/held.ts; how far from the strides' flat hand to the fist round a gun): their fingertips are
 * set by it.
 */
export const HANDS = {
  rest: { Index: [30, 35, 20], Middle: [35, 38, 22], Ring: [39, 42, 24], Pinky: [43, 45, 26] },
  run: { Index: [62, 82, 42], Middle: [66, 84, 44], Ring: [69, 85, 45], Pinky: [72, 84, 45] },
  bar: { Index: [56, 84, 24], Middle: [65, 85, 27], Ring: [53, 80, 28], Pinky: [31, 69, 27] },
  ease: 5, far: 30, clear: [0.02, 0.045], play: [0.15, 0.24, 0.32, 0.38, 0.42],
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
