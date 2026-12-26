import * as THREE from 'three';
import type { AtPlay, PlayHand } from '../toys/held';
import type { WayRope } from './rope';

/**
 * How someone goes over a rope, for their figure (net/swat.ts PLAY): foot before foot on it; on a bridge a hand sliding on
 * along each hand rope, on a single rope the arms out and working against the lean; or hanging under it, hand over hand.
 * From the place alone, so others see it without a word more in the messages: how far along, how high, how far aside.
 */

/** m from one foot to the next, the same for the hands on a bridge and under the rope */
const STEP = { single: 0.4, bridge: 0.48, hand: 0.34, hang: 0.3 };
/** The share of a stride a foot (a hand) is on its way, and the longest that takes (s) */
const AIR = 0.45;
const LAST = 0.5;
/** Turning round on it, feet where they are: how fast (1/s), and seen from your own eyes, which are round at once */
const ROUND = { turn: 4.8, eyes: 12 };
/**
 * The arms on a single rope: from the shoulders, `up` high (m) and `wide` from the middle, out to the side and a little ahead
 * (`ahead`, rad; from your own eyes further, or you wouldn't see them), the elbows soft (`long`, m from the shoulder to the palm). While it
 * is calm the hands are held low (rad under the shoulders); as the rope swings or you lean they come up and further out: `calm`
 * and `busy`. They tilt as one against a fall, by how far you lean and by how fast (`lean`, `quick`), and near the edge of it
 * they go round (`wave` rad, `beat` 1/s). `in` and `off`: s to put them out in, m before an end they come down in.
 * (No study gives the arms' angles on a rope. Slackliners who can do it hold theirs out and move both together; the rest is what
 * looked right.)
 */
const ARMS = { up: 1.4, wide: 0.17, ahead: [0.3, 0.92], long: [0.585, 0.61], calm: -0.68, busy: 0.08, eyes: -0.1, lean: 1.05, quick: 0.5, wave: 0.36, beat: 9, in: 0.6, off: 0.45 } as const;
/** What makes the arms busy: a lean (1/rad), how fast it goes (s/rad), the rope under you going aside (s/m); how fast they get so, and calm again (1/s) */
/** Which way the elbows point from the middle of the arm (m: up, forward): held out, and going down to the rope and up with it. */
const ELBOW = { held: [-0.5, -0.5], down: [0, -0.6] };
const BUSY = { lean: 2.1, quick: 0.8, rope: 1.5, comes: 4, goes: 0.8 };

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

type Curl = [number, number, number, number, number];
const newHand = (): PlayHand & { curl: Curl } => ({ w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] });

const P = { x: 0, y: 0, z: 0 };
const V = new THREE.Vector3();
const FROM = new THREE.Vector3();

/** Something that jumps, shown without the jump: what it was goes on into what it is (a critically damped spring). */
class Carried {
  private was = NaN;
  private off = 0;
  private speed = 0;

  /** `v` as it is shown; faster than `most` a second is a jump. */
  step(dt: number, v: number, most: number, rate: number): number {
    if (Math.abs(v - this.was) > most * dt + 0.02) this.off += this.was - v;
    this.was = v;
    const fall = Math.exp(-rate * dt), push = this.speed + rate * this.off;
    this.off = (this.off + push * dt) * fall;
    this.speed = (this.speed - rate * push * dt) * fall;
    return v + this.off;
  }

  fresh(): void {
    [this.was, this.off, this.speed] = [NaN, 0, 0];
  }
}

/**
 * Two feet, or two hands, along a rope (m from its start). Each stays where it was put until you have gone on from it, then
 * goes past the other one. Whoever stops finishes the step, whoever goes backwards steps back. (By the way gone alone a foot
 * stayed in the air for as long as somebody stood still, and slid along the rope on the way back.)
 */
class Pair {
  readonly at: [number, number] = [0, 0];
  private readonly k: [number, number] = [1, 1];
  private readonly from: [number, number] = [0, 0];
  private readonly to: [number, number] = [0, 0];
  private was = 0;
  private v = 0;
  private way = 1;

  /** Both put down round `mid`, `apart` from each other: the second one ahead (+ along the rope). */
  put(mid: number, apart: number): void {
    [this.at[0], this.at[1]] = [mid - apart / 2, mid + apart / 2];
    this.k[0] = this.k[1] = 1;
    [this.was, this.v] = [mid, 0];
  }

  /** How high one is on its way (0 to 1). */
  arc(i: 0 | 1): number {
    return this.k[i] < 1 ? Math.sin(Math.PI * this.k[i]) : 0;
  }

  step(dt: number, mid: number, stride: number): void {
    if (dt <= 0) return;
    this.v += ((mid - this.was) / dt - this.v) * (1 - Math.exp(-dt * 10));
    this.was = mid;
    const { v } = this;
    const goes = Math.abs(v) > 0.08;
    if (goes) this.way = Math.sign(v);
    const half = stride * (1 - AIR) * this.way;
    const rate = Math.max(Math.abs(v) / (2 * AIR * stride), 1 / LAST);
    for (const i of [0, 1] as const) {
      if (this.k[i] >= 1) continue;
      this.k[i] = Math.min(1, this.k[i] + rate * dt);
      this.to[i] += (mid + half + (v * (1 - this.k[i])) / rate - this.to[i]) * (1 - Math.exp(-dt * 16));
      this.at[i] = lerp(this.from[i], this.to[i], ease(this.k[i]));
    }
    if (!goes || this.k[0] < 1 || this.k[1] < 1) return;
    const i = (this.at[0] - this.at[1]) * this.way < 0 ? 0 : 1; // the one behind
    if ((mid - this.at[i] - half) * this.way <= 0) return;
    [this.from[i], this.to[i], this.k[i]] = [this.at[i], mid + half + v / rate, 0];
  }
}

export class RopeWalker {
  private readonly left = newHand();
  private readonly right = newHand();
  private readonly feet: [[number, number, number], [number, number, number]] = [[0, 0, 0], [0, 0, 0]];
  readonly pose: AtPlay & { lean: [number, number] } = { yaw: 0, hands: [this.left, this.right], lean: [0, 0], twist: 0, feet: this.feet, hang: 0 };
  /** Where they were along it (NaN: not on it), and s on it */
  private was = NaN;
  private on = 0;
  private clock = Math.random() * 10;
  private readonly tread = new Pair();
  private readonly holds = new Pair();
  /** The way they face, rad round from the rope's own way: now, how fast it goes, and where to */
  private face = 0;
  private faced = 0;
  private to = 0;
  private dir = 1;
  /** Their lean as it is shown (rad, + to the rope's right), a frame ago, how fast it goes, and how busy the arms are with it (0 to 1) */
  private readonly tip = new Carried();
  private leant = 0;
  private leans = 0;
  private busy = 0;

  /** Off it: the next time starts afresh. */
  off(): null {
    this.was = NaN;
    return null;
  }

  /**
   * Someone `d` m along `rope`, their feet at (x, y, z), going over it one way or the other (`dir`), leaning by `lean`
   * (rad, + to the rope's right). `hang`: how far they are down from standing on it (0) to hanging under it (1).
   * `eyes`: seen from their own eyes, the arms out a little further ahead, or you wouldn't see them at all.
   */
  step(dt: number, rope: WayRope, d: number, x: number, y: number, z: number, dir: 1 | -1, lean: number, hang: number, eyes = false): AtPlay {
    this.clock += dt;
    const { way, right, length, spec } = rope;
    const bridge = spec.kind === 'bridge';
    if (!(Math.abs(d - this.was) < 0.4)) {
      this.on = this.faced = this.leans = this.busy = 0;
      this.dir = dir;
      this.face = this.to = dir > 0 ? 0 : Math.PI;
      this.leant = lean;
      this.tip.fresh();
      this.tread.put(d, 0.8 * STEP.single * dir);
      this.holds.put(d, 0);
    }
    this.was = d;
    this.on += dt;
    // Turning round: over the side they don't lean to, and back the way they came if they think better of it.
    if (dir !== this.dir) {
      const left = this.to - this.face;
      this.to += Math.PI * (Math.abs(left) > 0.4 ? -Math.sign(left) : lean * dir > 0 ? 1 : -1);
      this.dir = dir;
    }
    const turn = eyes ? ROUND.eyes : ROUND.turn;
    const pull = this.faced + turn * (this.face - this.to);
    this.face = this.to + (this.face - this.to + pull * dt) * Math.exp(-turn * dt);
    this.faced = (this.faced - turn * pull * dt) * Math.exp(-turn * dt);
    const [cos, sin] = [Math.cos(this.face), Math.sin(this.face)];
    const [wx, wz] = [way[0] * cos + right[0] * sin, way[1] * cos + right[1] * sin]; // the way they face
    const [rx, rz] = [right[0] * cos - way[0] * sin, right[1] * cos - way[1] * sin]; // to their own right
    const p = this.pose;
    p.yaw = Math.atan2(-wx, -wz);
    p.hang = hang;
    // Their lean, how fast it goes, and what the rope does under them.
    const tip = this.tip.step(dt, lean, 2.2, 9);
    if (dt > 0) this.leans += ((tip - this.leant) / dt - this.leans) * (1 - Math.exp(-dt * 12));
    this.leant = tip;
    const own = tip * cos;
    const u = clamp(d / length, 0, 1);
    const busy = Math.min(1, Math.abs(tip) * BUSY.lean + Math.abs(this.leans) * BUSY.quick + Math.abs(rope.swung) * 4 * u * (1 - u) * BUSY.rope);
    this.busy += (busy - this.busy) * (1 - Math.exp(-dt * (busy > this.busy ? BUSY.comes : BUSY.goes)));
    // The feet: one before the other on the rope, the one on its way past the other round the outside.
    if (hang > 0.9) this.tread.put(d, 0.8 * STEP.single * dir);
    else this.tread.step(dt, d, bridge ? STEP.bridge : STEP.single);
    const under = ease(hang * 1.6);
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      const arc = this.tread.arc(i);
      const along = this.tread.at[i];
      const foot = this.feet[i];
      if (along > 0 && along < length) rope.point(along / length, P);
      else {
        P.x = x + way[0] * (along - d);
        P.y = rope.floor(along);
        P.z = z + way[1] * (along - d);
      }
      const out = s * (0.02 + 0.09 * arc);
      // Under it the legs hang, one a little before the other, and swing after the body.
      const swing = 0.07 * Math.sin(this.clock * 2.1 + i * 2.4) + (i ? 0.08 : -0.05);
      foot[0] = lerp(P.x + rx * out, x + wx * swing + rx * s * 0.09, under);
      foot[1] = lerp(P.z + rz * out, z + wz * swing + rz * s * 0.09, under);
      foot[2] = lerp(P.y - y + 0.05 * arc, (i ? 0.1 : 0.02) + 0.03 * Math.sin(this.clock * 2.1 + i * 2), under);
    }
    // The hands: out as they step on, down again before the end; round on a bridge they let go of one rope and take the other.
    const put = ease(this.on / ARMS.in) * ease(Math.min(d, length - d) / ARMS.off);
    const lead = bridge ? (eyes ? 0.38 : 0.24) : eyes ? 0.1 : 0.04;
    const holds = bridge ? ease((Math.abs(cos) - 0.3) / 0.5) : 1;
    if (bridge ? holds < 0.02 || this.on <= dt : hang <= 0) this.holds.put(d + lead * cos, (bridge ? -STEP.hand : STEP.hang) * 0.5 * Math.sign(cos));
    else this.holds.step(dt, d + lead * cos, bridge ? STEP.hand : STEP.hang);
    const hurry = Math.min(1, Math.abs(own) / 0.6) ** 2 * (1 - hang);
    const tilt = clamp(-ARMS.lean * own - ARMS.quick * this.leans * cos, -0.9, 0.9) + hurry * ARMS.wave * Math.sin(this.clock * ARMS.beat);
    const mid = lerp(eyes ? ARMS.eyes : ARMS.calm, ARMS.busy, this.busy);
    const long = lerp(ARMS.long[0], ARMS.long[1], this.busy);
    for (const [hand, s, i] of [[this.left, -1, 0], [this.right, 1, 1]] as const) {
      const arc = this.holds.arc(i);
      if (bridge) {
        hand.w = put * holds;
        rope.hand(this.holds.at[i] / length, s * (cos < 0 ? -1 : 1), P);
        hand.at.set(P.x - rx * s * 0.02 * arc, P.y + 0.012 + 0.035 * arc, P.z - rz * s * 0.02 * arc);
        hand.along.set(wx * 0.6 + rx * s * 0.75, -0.12, wz * 0.6 + rz * s * 0.75);
        hand.palm.set(-rx * s * 0.25, -1, -rz * s * 0.25);
        hand.elbow.set(x + rx * s * 0.75 - wx * 0.35, y + 0.95, z + rz * s * 0.75 - wz * 0.35);
        hand.curl.fill(1.25 - 0.75 * arc);
        continue;
      }
      // Out to the side, the one they lean away from higher; each a little by itself too.
      hand.w = Math.max(put, ease(hang * 3));
      const e = clamp(mid + s * tilt + (0.035 + 0.05 * this.busy) * Math.sin(this.clock * (1.3 + 0.24 * i) + i * 2.2), -1.15, 1.2);
      const ahead = ARMS.ahead[eyes ? 1 : 0] + s * hurry * 0.3 * Math.cos(this.clock * ARMS.beat);
      // Where the hand is from the shoulder: round (rad, 0 straight out to its side, + up), forward (of 1), how far (m).
      let [round, front, far] = [e, Math.cos(e) * Math.sin(ahead), long];
      FROM.set(x + rx * s * ARMS.wide + right[0] * tip * 0.35, y + ARMS.up, z + rz * s * ARMS.wide + right[1] * tip * 0.35);
      const up = Math.sin(e);
      hand.along.set(rx * s + wx * 0.25, up * 0.4 + 0.2, rz * s + wz * 0.25);
      hand.palm.set(rx * s * up * 0.5, -1, rz * s * up * 0.5);
      const open = lerp(-0.1, -0.25, this.busy);
      hand.curl.fill(open);
      const down = ease(hang * 1.8);
      if (hang > 0) {
        // Down off it: both hands down to the rope, which goes up past the chest till it is over them; hand over hand along it.
        rope.point(this.holds.at[i] / length, P);
        V.set(P.x + rx * s * 0.015, P.y + 0.05 * arc, P.z + rz * s * 0.015).sub(FROM);
        const reach = V.length();
        let there = Math.atan2(V.y, (V.x * rx + V.z * rz) * s);
        if (there > Math.PI / 2) there -= 2 * Math.PI; // round under the shoulder and up on the inside, not over it
        round = lerp(round, there, down);
        front = lerp(front, (V.x * wx + V.z * wz) / Math.max(reach, 0.01), down);
        far = lerp(far, reach, down);
        hand.along.lerp(V.set(rx * s * 0.12 + wx * 0.15, 1, rz * s * 0.12 + wz * 0.15), down);
        hand.palm.lerp(V.set(-rx * s, 0.1, -rz * s), down);
        hand.curl.fill(lerp(open, 1.2 - 0.7 * arc, down));
      }
      const flat = Math.sqrt(1 - Math.min(1, front * front));
      const [side, high] = [Math.cos(round) * flat, Math.sin(round) * flat];
      hand.at.set((rx * side * s + wx * front) * far, high * far, (rz * side * s + wz * front) * far);
      // The elbow under and behind a hand held out, behind one that goes down to the rope and up with it: never in line with the
      // hand, there it whips round. Well away from it too: with a foot over the edge the shoulders hang 17 cm lower than this counts on.
      hand.elbow.copy(hand.at).multiplyScalar(0.5).add(FROM);
      const back = lerp(ELBOW.held[1], ELBOW.down[1], down);
      hand.elbow.x += wx * back;
      hand.elbow.y += lerp(ELBOW.held[0], ELBOW.down[0], down);
      hand.elbow.z += wz * back;
      hand.at.add(FROM);
    }
    const over = tip * (1 - hang) * 0.8;
    const fore = (bridge ? 0.07 : 0.02) * (1 - hang);
    p.lean[0] = right[0] * over + wx * fore;
    p.lean[1] = right[1] * over + wz * fore;
    return p;
  }
}
