import * as THREE from 'three';

/**
 * The arms of the recorded strides, set right once as a model comes in (Yoshi, 25 Dec 2026: "arm movement of characters
 * should be better"); nothing of it is left to do in a frame. What the recordings lacked, measured on both bodies: walking,
 * the left arm came 84 ms late against the right one (227 creeping); at a jog the left swung 47 degrees and the right 64; at a
 * sprint the left hung 14 degrees further back; walking, the elbow went from 22 to 51 degrees where people's hardly bends
 * (14 to 17 degrees between its ends: doi.org/10.3390/app15126593); and the hand went stiffly with the forearm.
 *
 * Both arms get the mean of the two (`own` of each one's own way stays, or it looks like a machine), half a stride apart.
 * `late`: how long after the opposite thigh an arm swings (part of the stride). `after`: how long after the arm its elbow
 * bends: walking the forearm is carried along and comes last; at a sprint the elbow bends as the arm comes up, before it is
 * furthest ahead (37 and 58 ms, both recorded arms alike), and the hands come up in front. `elbow`: where the elbow's bend has
 * its middle (degrees), and how much of its swing stays. `trail`: how far the hand stays behind the forearm (s of the forearm's
 * own turning, `lag` s after it, no more than `most` rad). No study was found for these times: chosen by eye, from the side.
 */
export const SWING: Record<string, { late: number; after: number; elbow?: readonly [number, number]; trail: number }> = {
  Walk: { late: 0.04, after: 0.05, elbow: [24, 0.6], trail: 0.05 },
  Walk_Slow: { late: 0.05, after: 0.05, elbow: [20, 0.45], trail: 0.06 },
  Jog: { late: 0.015, after: 0.045, trail: 0.05 },
  Run: { late: 0.01, after: -0.05, trail: 0.045 },
};
export const HAND = { own: 0.15, lag: 0.035, most: 0.24 } as const;

/** A bone's turn at a moment of the stride (0..1, going round), into `out`. */
type Turn = (at: number, out: THREE.Quaternion) => THREE.Quaternion;

const _s = new THREE.Quaternion();
const _v = new THREE.Vector3();
const TAU = Math.PI * 2;

/** A bone's own turn in a clip; one the clip leaves alone stands still. */
function turnOf(clip: THREE.AnimationClip, bone: THREE.Object3D): Turn {
  const track = clip.tracks.find((t) => t.name === `${bone.name}.quaternion`);
  if (!track) {
    const q = bone.quaternion.clone();
    return (_at, out) => out.copy(q);
  }
  const { times, values } = track, n = times.length, end = times[n - 1];
  return (at, out) => {
    const t = (at - Math.floor(at)) * end;
    let i = Math.min(n - 2, Math.max(0, Math.floor((t / end) * (n - 1))));
    while (i > 0 && times[i] > t) i--;
    while (i < n - 2 && times[i + 1] <= t) i++;
    return out.fromArray(values, i * 4).slerp(_s.fromArray(values, i * 4 + 4), Math.min(1, Math.max(0, (t - times[i]) / (times[i + 1] - times[i]))));
  };
}
/** A bone's turn in the model: all the bones over it with it. */
function inModel(clip: THREE.AnimationClip, bone: THREE.Object3D): Turn {
  const chain: Turn[] = [];
  for (let b: THREE.Object3D | null = bone; b; b = b.parent) chain.unshift(turnOf(clip, b));
  const q = new THREE.Quaternion();
  return (at, out) => {
    out.identity();
    for (const turn of chain) out.multiply(turn(at, q));
    return out;
  };
}
/** The same turn on the other side of the body (the model's bones left and right are each other's mirror image). */
const mirrored = (q: THREE.Quaternion): THREE.Quaternion => q.set(q.x, -q.y, -q.z, q.w);

/** How far ahead of hanging straight down a bone points (rad; the bones lie along their own y, the model faces +z). */
const ahead = (q: THREE.Quaternion): number => (_v.set(0, 1, 0).applyQuaternion(q), Math.atan2(_v.z, -_v.y));
/** How far a forearm is bent from its upper arm (rad), from its own turn. */
const bend = (q: THREE.Quaternion): number => Math.acos(Math.min(1, Math.max(-1, _v.set(0, 1, 0).applyQuaternion(q).y)));

/** When in the stride (0..1) `f` is at its most, going by its one swing a stride. */
export function peak(f: (at: number) => number, n = 48): number {
  let c = 0, s = 0;
  for (let i = 0; i < n; i++) {
    const x = f(i / n);
    c += x * Math.cos((TAU * i) / n);
    s += x * Math.sin((TAU * i) / n);
  }
  return Math.atan2(s, c) / TAU;
}
/** The way from phase `a` to phase `b`, the short way round (-0.5..0.5). */
const apart = (a: number, b: number): number => b - a - Math.round(b - a);

/** Sets the arms of the strides in `clips` right (SWING). `scene`: the model, for how its bones hang together. */
export function evenArms(clips: Map<string, THREE.AnimationClip>, scene: THREE.Object3D): void {
  const get = (n: string): THREE.Object3D | null => scene.getObjectByName(n) ?? null;
  const sides = (['L', 'R'] as const).map((s) => ({ s, clav: get(`Shoulder${s}`), upper: get(`UpperArm${s}`), lower: get(`LowerArm${s}`), wrist: get(`Wrist${s}`), thigh: get(`UpperLeg${s}`) }));
  if (sides.some((b) => !b.clav || !b.upper || !b.lower || !b.wrist || !b.thigh)) return;
  for (const [name, want] of Object.entries(SWING)) {
    const clip = clips.get(name);
    if (clip) even(clip, want, sides as Side[]);
  }
}
interface Side { s: 'L' | 'R'; clav: THREE.Object3D; upper: THREE.Object3D; lower: THREE.Object3D; wrist: THREE.Object3D; thigh: THREE.Object3D }

function even(clip: THREE.AnimationClip, want: (typeof SWING)[string], sides: Side[]): void {
  const q = new THREE.Quaternion(), r = new THREE.Quaternion();
  // As recorded, the left arm and the right one; and when each swings, against the middle of what both thighs do.
  const of = sides.map((b) => ({
    over: inModel(clip, b.clav.parent!), clav: turnOf(clip, b.clav), upper: inModel(clip, b.upper), lower: turnOf(clip, b.lower), wrist: turnOf(clip, b.wrist),
  }));
  const thighs = sides.map((b) => { const t = inModel(clip, b.thigh); return peak((at) => ahead(t(at, q))); });
  const left = thighs[0] + apart(thighs[0], thighs[1] - 0.5) / 2; // the left thigh ahead; the right one half a stride later
  const to = [left + 0.5 + want.late, left + want.late]; // the left arm goes with the right thigh
  const shift = of.map((o, i) => apart(peak((at) => ahead(o.upper(at, q))), to[i]));
  const shiftLow = of.map((o, i) => apart(peak((at) => bend(o.lower(at, q))), to[i] + want.after));

  /** One of an arm's turns for side `i`: the mean of its own and the other's in the mirror, half a stride on. */
  const mean = (part: 'clav' | 'upper' | 'lower', by: number[]) => {
    const one = (i: number): Turn => (at, out) => of[i][part](at - by[i], out);
    return sides.map((_b, i): Turn => {
      const own = one(i), other = one(1 - i), o = new THREE.Quaternion();
      return (at, out) => own(at, out).slerp(mirrored(other(at + 0.5, o)), 0.5 * (1 - HAND.own));
    });
  };
  const clav = mean('clav', shift), upper = mean('upper', shift), bent = mean('lower', shiftLow);
  let middle = 0;
  for (let i = 0; i < 32; i++) middle += bend(bent[0](i / 32, q)) / 32;
  const axis = new THREE.Vector3();
  const lower = bent.map((f): Turn => (at, out) => {
    f(at, out);
    if (!want.elbow) return out;
    const is = bend(out), be = (want.elbow[0] * Math.PI) / 180 + (is - middle) * want.elbow[1];
    axis.set(0, 1, 0).applyQuaternion(out);
    axis.set(axis.z, 0, -axis.x); // from straight on to where it points
    return axis.lengthSq() < 1e-6 ? out : out.premultiply(r.setFromAxisAngle(axis.normalize(), be - is));
  });
  const still = sides.map((_b, i) => {
    // The hand on its forearm, in the middle of all it does.
    const sum = new THREE.Vector4(), first = of[i].wrist(0, new THREE.Quaternion());
    for (let k = 0; k < 32; k++) {
      for (const h of [of[i].wrist(k / 32, q), mirrored(of[1 - i].wrist(k / 32, r))]) {
        const s = first.dot(h) < 0 ? -1 : 1;
        sum.x += h.x * s; sum.y += h.y * s; sum.z += h.z * s; sum.w += h.w * s;
      }
    }
    return new THREE.Quaternion(sum.x, sum.y, sum.z, sum.w).normalize();
  });

  const T = clip.duration, over = new THREE.Quaternion(), arm = new THREE.Quaternion(), fore = new THREE.Quaternion(), low = new THREE.Quaternion();
  const foreAt = (i: number, at: number): THREE.Quaternion => fore.copy(upper[i](at, arm)).multiply(lower[i](at, low));
  const put = (bone: THREE.Object3D, times: Float32Array, values: Float32Array): void => {
    const track = new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times as unknown as number[], values as unknown as number[]);
    const at = clip.tracks.findIndex((t) => t.name === track.name);
    if (at < 0) clip.tracks.push(track);
    else clip.tracks[at] = track;
  };
  const made: [THREE.Object3D, Float32Array, Float32Array][] = [];
  sides.forEach((b, i) => {
    const track = clip.tracks.find((t) => t.name === `${b.upper.name}.quaternion`);
    if (!track) return;
    const times = Float32Array.from(track.times), n = times.length, end = times[n - 1];
    const values = [b.clav, b.upper, b.lower, b.wrist].map((bone) => { const v = new Float32Array(n * 4); made.push([bone, times, v]); return v; });
    for (let k = 0; k < n; k++) {
      const at = k === n - 1 ? 0 : times[k] / end; // it goes round: the last key is the first
      clav[i](at, q).normalize().toArray(values[0], k * 4);
      over.copy(of[i].over(at, r)).multiply(q);
      upper[i](at, q);
      q.premultiply(over.invert()).normalize().toArray(values[1], k * 4);
      lower[i](at, q).normalize().toArray(values[2], k * 4);
      // The hand stays behind the way its forearm turns, a moment later.
      const was = at - HAND.lag / T, step = 0.02;
      const from = ahead(foreAt(i, was - step)), upTo = ahead(foreAt(i, was + step));
      const rate = (Math.atan2(Math.sin(upTo - from), Math.cos(upTo - from))) / (2 * step * T);
      const by = -HAND.most * Math.tanh((want.trail * rate) / HAND.most);
      foreAt(i, at);
      q.copy(fore).invert().multiply(r.setFromAxisAngle(_v.set(-1, 0, 0), by)).multiply(fore).multiply(still[i]).normalize().toArray(values[3], k * 4);
    }
  });
  for (const [bone, times, values] of made) put(bone, times, values);
}
