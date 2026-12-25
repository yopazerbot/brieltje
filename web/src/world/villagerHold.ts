import * as THREE from 'three';
import { LIGHT_HAND, REAL_HAND, type RestHand } from './crowdHands';

/**
 * What a villager carries hangs or stands by itself (world/villagers.ts): it turned with the hand that had it, so a
 * handbag tilted up to 70 degrees at every step and an old one's stick hung over the ground. Those two kinds have one
 * bone more in the bone picture. A handbag hangs straight down from the fingers and swings a little after them; a stick
 * stands with its end on the ground, goes ahead with the left foot, and the hand goes with the stick. The arm that carries
 * has clips of its own (their names end in `Bg`): with a bag it hangs a little out from the leg, swings a third as far and
 * does not talk along; who sits, ducks or cheers has the bag beside the feet, and an old one on a bench has a hand on the
 * stick. All of it once, as the clips are sampled. (How far an arm with a bag swings: by eye, no study found.)
 */
const KINDS: Record<string, 'L' | 'R'> = { woman: 'L', elder: 'R' };
/** What they carry goes by its group (tools/villagers.py: a bag), in the light and in the photoreal figures. */
export const BAG_GROUP = 2;
const LEATHER = 13;

const HAND = 0.88; // a woman's and an elder's beside a man's
/** From the right wrist's joint, at rest: to what goes through the bent fingers (out along them, to the thumb's side, off the palm), and to the stick's end (m) */
export const THROUGH = [0.096, 0.027, 0.011] as const;
export const STICK_END = [-0.003, -0.812, 0.031] as const;

/** The arm that carries. `long`: a stick's length from the fingers to its end as they have it standing (m); 0 for a bag */
export interface Carrier {
  bones: [number, number, number];
  held: number;
  /** The left leg's joints: the hip, the knee, the ankle */
  leg: [Joint, Joint, Joint];
  /** Where its joints are at rest, what goes through the fingers (and through a light figure's, which are straight), its other end, and the way it lies through them */
  at: [V, V, V];
  grip: V;
  light: V;
  end: V;
  bar: V;
  side: 1 | -1;
  long: number;
}
interface Joint { bone: number; at: THREE.Vector3 }
interface Clip { row: number; frames: number; duration: number; dist: number }
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type V = THREE.Vector3;
type Row = Float32Array;

const v = (x = 0, y = 0, z = 0): V => new THREE.Vector3(x, y, z);
const of = (l: Row, b: number): THREE.Matrix4 => {
  const o = b * 12;
  return new THREE.Matrix4().set(l[o], l[o + 1], l[o + 2], l[o + 3], l[o + 4], l[o + 5], l[o + 6], l[o + 7], l[o + 8], l[o + 9], l[o + 10], l[o + 11], 0, 0, 0, 1);
};
const put = (l: Row, b: number, m: THREE.Matrix4): void => {
  const e = m.elements;
  l.set([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]], b * 12);
};
const smooth = (u: number): number => u * u * (3 - 2 * u);
/** Turned by `q` round `p`. */
const about = (q: THREE.Quaternion, p: V): THREE.Matrix4 => new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(p.clone().sub(p.clone().applyQuaternion(q)));
/** The frame of a hand or of what it holds: `y` as given, `x` as near to it as can be. */
const frame = (x: V, y: V): THREE.Matrix4 => {
  const b = y.clone().normalize(), a = x.clone().addScaledVector(b, -x.dot(b)).normalize();
  return new THREE.Matrix4().makeBasis(a, b, a.clone().cross(b));
};

/** The bone a kind has more, by its name; null for who carries nothing in the hand. */
export const heldBone = (kind: string): string | null => (KINDS[kind] ? `Held${KINDS[kind]}` : null);

/**
 * What a figure of `kind` has in its hand, by its points: they go with the bone that is for it (`bones`: four to a point).
 * `what`: a point's colour and 16 times its group; `light`: it is a light figure. A stick is in the bags' group from here on: who has none is drawn without.
 */
export function intoHand(kind: string, c: Carrier, position: Attr, normal: Attr, what: Attr, bones: Uint8Array | Uint16Array, light = false): void {
  const mine: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const u = what.getX(i), group = Math.floor(u / 16);
    if (group !== BAG_GROUP && (group || Math.floor(u) !== LEATHER || kind !== 'elder')) continue;
    mine.push(i);
    bones.fill(c.held, i * 4, i * 4 + 4);
    what.setX(i, BAG_GROUP * 16 + (u % 16));
  }
  if (mine.length && !c.long) bagInHand(position, normal, mine, c, light ? c.light : c.grip);
}

/** The handbag was made beside the hand (tools/villagers.py: a box, and a ring half in it): a higher handle, through the fingers, and the bag under it, a little bigger and narrower at its top. */
function bagInHand(position: Attr, normal: Attr, mine: readonly number[], c: Carrier, to: V): void {
  const box = new THREE.Box3(), p = v(), n = v();
  for (const i of mine) box.expandByPoint(p.fromBufferAttribute(position, i));
  const mid = box.getCenter(v()), lid = box.max.y - 0.068, deep = lid - box.min.y, yaw = Math.atan2(c.bar.x, c.bar.z);
  for (const i of mine) {
    p.fromBufferAttribute(position, i).sub(mid).setY(position.getY(i) - lid);
    if (Math.abs(p.x) < 0.015 && Math.abs(p.z) < 0.075) p.y += p.y > 0 ? (HIGH * p.y) / Math.hypot(p.y, p.z) : 0;
    else {
      const up = 1 + p.y / deep;
      p.x *= 1.25 - 0.5 * up, p.y *= 1.12, p.z *= 1.15 - 0.17 * up;
    }
    p.y -= 0.06 + HIGH;
    p.applyAxisAngle(UP, yaw).add(to);
    position.setXYZ(i, p.x, p.y, p.z);
    n.fromBufferAttribute(normal, i).applyAxisAngle(UP, yaw);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
}
/** How much higher (m) */
const HIGH = 0.045, UP = new THREE.Vector3(0, 1, 0);

/** A kind's arm that carries; `rest` gives a bone's joint at rest. */
export function carrier(kind: string, bones: readonly string[], rest: (bone: number) => V): Carrier | null {
  const s = KINDS[kind];
  if (!s) return null;
  const nr = (n: string) => bones.indexOf(`${kind}_${n}`), joint = (n: string): Joint => ({ bone: nr(n), at: rest(Math.max(0, nr(n))) });
  const list = [`UpperArm${s}`, `LowerArm${s}`, `Hand${s}`].map(nr) as [number, number, number], held = nr(`Held${s}`), side = s === 'L' ? 1 : -1, leg: Carrier['leg'] = [joint('UpperLegL'), joint('LowerLegL'), joint('FootL')];
  if (Math.min(held, ...leg.map((j) => j.bone), ...list) < 0) return null;
  const at = list.map(rest) as [V, V, V], own = (a: readonly number[]) => v(-side * a[0], a[1], a[2]); // (measured on a right hand)
  const place = (h: RestHand, p: readonly number[]) => at[2].clone().addScaledVector(own(h.along), p[0] * HAND).addScaledVector(own(h.thumb), p[1] * HAND).addScaledVector(own(h.palm), p[2] * HAND);
  const grip = place(REAL_HAND, THROUGH);
  const end = kind === 'elder' ? at[2].clone().add(v(...STICK_END)) : grip.clone().add(v(0, -0.2, 0));
  return { bones: list, held, leg, at, grip, light: place(LIGHT_HAND, [0.11, 0.025, 0.036]), end, bar: own(REAL_HAND.thumb), side, long: kind === 'elder' ? 0.79 : 0 };
}

/** An arm so that its fingers close round `to`, the hand as it is or turned to `turn`: shoulder and elbow bend, the elbow stays on its side or goes to `pole`. */
function reach(l: Row, c: Carrier, to: V, turn: THREE.Quaternion | null, pole: V | null): void {
  const [upper, lower, hand] = c.bones, [ju, jl, jh] = c.at;
  const U = of(l, upper), L = of(l, lower), H = of(l, hand);
  const a = ju.clone().applyMatrix4(U), b = jl.clone().applyMatrix4(L), q = turn ?? new THREE.Quaternion().setFromRotationMatrix(H);
  const wrist = to.clone().sub(c.grip.clone().sub(jh).applyQuaternion(q));
  const la = ju.distanceTo(jl), lb = jl.distanceTo(jh), way = wrist.sub(a), far = Math.min(way.length(), (la + lb) * 0.998);
  way.normalize();
  const p = pole?.clone() ?? b.clone().sub(a);
  p.addScaledVector(way, -p.dot(way)).normalize();
  const cos = Math.max(-1, Math.min(1, (la * la + far * far - lb * lb) / (2 * la * far)));
  const elbow = a.clone().addScaledVector(way, la * cos).addScaledVector(p, la * Math.sqrt(1 - cos * cos)), end = a.clone().addScaledVector(way, far);
  const turnUp = about(new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), elbow.clone().sub(a).normalize()), a);
  U.premultiply(turnUp), L.premultiply(turnUp);
  const fore = end.clone().sub(elbow).normalize(), q2 = new THREE.Quaternion().setFromUnitVectors(jh.clone().applyMatrix4(L).sub(elbow).normalize(), fore);
  L.premultiply(about(q2, elbow));
  // Half of the hand's turn round the forearm is the forearm's own.
  const own = q.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(H.clone().premultiply(turnUp).premultiply(about(q2, elbow))).invert());
  if (own.w < 0) own.set(-own.x, -own.y, -own.z, -own.w);
  L.premultiply(about(new THREE.Quaternion().setFromAxisAngle(fore, Math.atan2(own.x * fore.x + own.y * fore.y + own.z * fore.z, own.w)), elbow));
  put(l, upper, U), put(l, lower, L);
  put(l, hand, new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(end.sub(jh.clone().applyQuaternion(q))));
}

/** Where the fingers of row `l` have it. */
const fingers = (l: Row, c: Carrier): V => c.grip.clone().applyMatrix4(of(l, c.bones[2]));
/** What they hold into row `l`: from the fingers towards `end`, a stick as long as it is. */
function hang(l: Row, c: Carrier, end: V): void {
  const H = of(l, c.bones[2]), from = c.grip.clone().applyMatrix4(H), way = end.clone().sub(from), was = c.end.clone().sub(c.grip);
  const m = frame(c.bar.clone().transformDirection(H), way).scale(v(1, (c.long || way.length()) / was.length(), 1)).multiply(frame(c.bar, was).transpose());
  put(l, c.held, m.setPosition(from.sub(c.grip.clone().applyMatrix4(m.clone().setPosition(0, 0, 0)))));
}
/** A stick with its end at `end`: the hand goes where its top is, bends down to it if it is a little far, and what is left then its end comes up. */
export function onStick(l: Row, c: Carrier, end: V, pole: V | null = null, turn: THREE.Quaternion | null = null, top: V | null = null): void {
  const to = end.clone().addScaledVector((top ?? fingers(l, c)).clone().sub(end).normalize(), c.long);
  reach(l, c, to, turn, pole);
  const at = fingers(l, c), far = at.distanceTo(to);
  if (far > 1e-3) {
    const H = of(l, c.bones[2]), wrist = c.at[2].clone().applyMatrix4(H), down = new THREE.Quaternion().setFromUnitVectors(at.sub(wrist).normalize(), end.clone().sub(wrist).normalize());
    reach(l, c, to, new THREE.Quaternion().slerp(down, Math.min(1, far / 0.05)).multiply(new THREE.Quaternion().setFromRotationMatrix(H)), pole);
  }
  hang(l, c, end);
}

/** The turn of a hand whose fingers go `along` and whose thumb is to `thumb`. */
function handTo(c: Carrier, along: V, thumb: V): THREE.Quaternion {
  const rest = v(-c.side * REAL_HAND.along[0], REAL_HAND.along[1], REAL_HAND.along[2]);
  return new THREE.Quaternion().setFromRotationMatrix(frame(thumb, along).multiply(frame(c.bar, rest).transpose()));
}

/** A bag under the fingers through a clip: straight down, and a little on after they turn back, a moment late. */
const SWAYS = { much: 0.45, most: 0.2, late: 0.07 };
function swing(lines: readonly Row[], c: Carrier, dt: number): void {
  const n = lines.length, at = lines.map((l) => fingers(l, c)), k = Math.max(1, Math.round(0.067 / dt)), late = Math.round(SWAYS.late / dt), mod = (i: number) => ((i % n) + n) % n;
  let push = at.map((p, i) => at[mod(i + k)].clone().add(at[mod(i - k)]).addScaledVector(p, -2).divideScalar((k * dt) ** 2 * 9.8));
  for (let s = 0; s < 3; s++) push = push.map((p, i) => p.clone().multiplyScalar(2).add(push[mod(i - 1)]).add(push[mod(i + 1)]).divideScalar(4));
  lines.forEach((l, i) => {
    const a = push[mod(i - late)], out = v(-a.x, 0, -a.z).multiplyScalar(SWAYS.much), len = out.length();
    if (len > 1e-6) out.multiplyScalar((SWAYS.most * Math.tanh(len / SWAYS.most)) / len);
    hang(l, c, at[i].clone().add(out.setY(-1).normalize().multiplyScalar(0.2)));
  });
}

/** With a bag: how far the arm hangs out and ahead (rad), and the hand from the hip and the knee at least (m); how much of its swing is left, how straight it is; the hand's thumb turned in (rad). */
const ARM = { out: 0.17, free: 0.175, ahead: 0.05, swing: 0.35, straight: 0.985, thumb: -0.2 };
/** Sitting, ducking and cheering the bag stands on the ground beside the feet (its handle, m from the ankle; rad). On a bench: a stick's end and how it leans (m) */
const DOWN = { at: [0.31, 0.306, 0.04], turn: 0.5 } as const, BESIDE = { end: [-0.25, 0.006, 0.5], top: [0.03, 1, -0.17] } as const;
/** Walking with a stick: it comes down so long after the left foot is furthest ahead and stands for so much of the loop; m ahead of the hand as it does, how far it is lifted, how far out it stands, and the hand further out than without */
const STICK = { down: 0.04, stands: 0.5, ahead: 0.2, lift: 0.05, out: -0.28, wide: -0.045 };
/** Standing: a stick's end, a little out from the toes and beside them (m) */
const STANDS = [-0.29, 0.006, 0.15] as const;

/**
 * Everything a kind carries put right in its clips' `rows`, and the arm's own clips added to them. `few`: only what it can't
 * do without (a phone, Low).
 */
export function carry(kind: string, rows: Row[], clips: Map<string, Clip>, c: Carrier | null, few: boolean): void {
  // The second stroll has the hands close behind the hips, where a man's bag is (world/villagerBag.ts): with one he strolls as in the first.
  const calm = clips.get('Stroll');
  if (kind === 'man' && calm) clips.set('Stroll2Bg', calm);
  if (!c) return;
  const joint = (l: Row, j: Joint) => j.at.clone().applyMatrix4(of(l, j.bone));
  const lines = (k: Clip) => rows.slice(k.row, k.row + k.frames);
  const more = (name: string, from: Clip): Row[] => {
    const own = lines(from).map((l) => l.slice());
    clips.set(`${name}Bg`, { ...from, row: rows.length });
    rows.push(...own);
    return own;
  };
  const was = [...clips];
  if (kind === 'elder') {
    const over = handTo(c, v(0, -0.45, 0.89), v(1, 0, 0)), low = v(-0.6, -0.8, -0.2);
    for (const [name, clip] of was) {
      const all = lines(clip), n = clip.frames;
      if (name.startsWith('Sit')) {
        const end = v(...BESIDE.end), top = end.clone().add(v(...BESIDE.top));
        for (const l of more(name, clip)) onStick(l, c, end, low, over, top);
        for (const l of all) put(l, c.held, of(l, c.bones[2]));
      } else if (clip.dist) {
        const z = all.map((l) => joint(l, c.leg[2]).z), first = z.indexOf(Math.max(...z)) / n + STICK.down, hand = fingers(all[Math.round(first * n) % n], c).z;
        all.forEach((l, i) => {
          const u = (((i / n - first) % 1) + 1) % 1, front = hand + STICK.ahead, back = front - STICK.stands * clip.dist, w = (u - STICK.stands) / (1 - STICK.stands);
          const end = u < STICK.stands ? v(STICK.out, 0.006, front - u * clip.dist) : v(STICK.out, 0.006 + STICK.lift * Math.sin(Math.PI * w), back + (front - back) * smooth(w));
          onStick(l, c, end, null, null, fingers(l, c).add(v(STICK.wide)));
        });
      } else for (const l of all) onStick(l, c, v(...STANDS));
    }
    return;
  }
  const wrist = c.at[2], arm = c.at[0].distanceTo(c.at[1]) + c.at[1].distanceTo(wrist), back = v(0.35, 0, -1);
  const own = few ? /^(Walk|Stroll)\d?$/ : /^((Walk|Stroll|Idle)\d?|Talk|Wave|WalkUmb|StandUmb)$/;
  for (const [name, clip] of was) {
    const dt = clip.duration / clip.frames;
    if (/^(Sit|Duck|Cheer)/.test(name)) {
      const [x, y, z] = DOWN.at, at = v(x, y, z + joint(rows[clip.row], c.leg[2]).z).sub(c.grip.clone().applyAxisAngle(UP, DOWN.turn));
      for (const l of lines(clip)) put(l, c.held, new THREE.Matrix4().makeRotationY(DOWN.turn).setPosition(at));
      continue;
    }
    if (own.test(name) && !/^Idle[4-9]$/.test(name)) {
      const all = more(name, clip), from = (l: Row) => c.at[0].clone().applyMatrix4(of(l, c.bones[0]));
      const swings = all.map((l) => { const s = wrist.clone().applyMatrix4(of(l, c.bones[2])).sub(from(l)); return Math.atan2(s.z, -s.y); }), mid = swings.reduce((a, b) => a + b, 0) / all.length;
      all.forEach((l, i) => {
        const a = ARM.ahead + (clip.dist ? ARM.swing * (swings[i] - mid) : 0), out = Math.max(ARM.out, (Math.max(joint(l, c.leg[0]).x, joint(l, c.leg[1]).x) + ARM.free - from(l).x) / arm), way = v(out, -Math.cos(a), Math.sin(a)).normalize();
        const hand = handTo(c, v(0.03, -1, Math.sin(a) * 0.6), v(Math.sin(ARM.thumb), 0, Math.cos(ARM.thumb)));
        reach(l, c, from(l).addScaledVector(way, arm * ARM.straight).add(c.grip.clone().sub(wrist).applyQuaternion(hand)), hand, back);
      });
      swing(all, c, dt);
    }
    swing(lines(clip), c, dt);
  }
}

/** The clip for who has something in the hand, for clip `name`: its own if there is one. */
export const carrying = (clips: ReadonlyMap<string, unknown>, name: string): string => [`${name}Bg`, `${name.replace(/\d$/, '')}Bg`].find((n) => clips.has(n)) ?? name;
