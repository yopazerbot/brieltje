import * as THREE from 'three';
import { PARTY_MS } from '../../shared/party.mjs';
import { GUESTS, UP } from '../../shared/partyGuests.mjs';
import { BEATS } from '../toys/partyTune';
import { BODY, Body, Dances, Moment, Rig, soft } from './dances';
import { Steps, type Act } from './danceSteps';
import { lot } from './fright';
import type { BonePicture } from './limpCrowd';
import { late, moveOf, partnerOf } from './partyMoves';
import { partyPeople, type AtParty } from './partyPeople';
import { dayNow, seasonOn } from './season';

/**
 * What the café's guests do with their arms and legs at a party in the Sparrenhof's hall (world/partyPeople.ts says where they
 * are): up from table, dancing, clapping along, applause, and down on their chair again. All of it is recorded movement
 * (world/dances.ts), written each frame into the rows of the villagers' picture of bones kept for it, as the Christmas
 * market's people's is (world/marketPeople.ts). Walking there and back they walk as any villager does.
 */

/** s to go over from one dance into the next; from walking or standing into a dance and out of it; and at the chair, from sitting */
const NEXT = 0.95;
const INTO = 0.55;
const SIT = 0.35;
/** How far up from the chair (0 to 1) the hips leave the seat: until then they are where the villager's own way of sitting has them */
const LIFTS = [0.24, 0.55] as const;
/** m/s at which they walk rather than dance: to somebody who dances yourself, or out of your way; and at which they dance again */
const WALKS = 0.75;
const STANDS = 0.3;
/** s before its end that they begin to thank the band (toys/party.ts) */
const THANKS = 2.6;
/** The applause: whose hands, and how far into it (s); some cheer first, for so long (s) */
const THANK: readonly string[] = ['applaudB', 'applaudA', 'applaudC', 'applaudA', 'cheerA', 'applaudB', 'applaudA', 'applaudC', 'applaudC', 'cheerB', 'applaudB', 'applaudB'];
const CHEER = 3.4;

interface Doing extends Steps {
  /** By what `act` was picked */
  key: string;
  /** How far it has gone over from the villager's own clip to all this (0 to 1) */
  w: number;
  /** When they began to thank the band, and when they were last drawn so (s) */
  thanks: number;
  seen: number;
}
/** Who is drawn (world/villagers.ts). */
interface Figure {
  kind: number;
  scale: number;
  speed: number;
  x: number;
  z: number;
  yaw: number;
}

export class PartyCrowd {
  private readonly rigs: (Rig | null)[];
  /** Per kind which of BODY's bones each of its own is; -1: none, that one stays */
  private readonly bones: number[][];
  private readonly doing: Doing[] = GUESTS.map(() => Object.assign(new Steps(), { key: '', w: 0, thanks: 0, seen: 0 }));
  /** Per kind where its hips are on a chair, and how far a recorded one's are above and before that (m) */
  private readonly sits: { up: number; ahead: number }[];
  private readonly body = new Body();
  private readonly row: Float32Array;
  private readonly winter = seasonOn(dayNow()).christmas;
  private dt = 0;
  private now = 0;
  /** When the music began, also just after it stopped (s) */
  private since = 0;
  private touched = false;

  /**
   * `lines`: a row of the picture for each guest; `sat`: the one in which each kind sits; `skins`: each kind's figure, whose
   * bones are named `names[kind]_…`; `tall` (m).
   */
  constructor(private readonly dances: Dances, private readonly picture: BonePicture, private readonly lines: readonly number[], sat: readonly number[], skins: readonly Pick<THREE.SkinnedMesh, 'skeleton' | 'bindMatrix'>[], names: readonly string[], tall: readonly number[]) {
    this.bones = skins.map((s, k) => s.skeleton.bones.map((b) => (BODY as readonly string[]).indexOf(b.name.slice(names[k].length + 1))));
    this.row = new Float32Array(Math.max(...this.bones.map((b) => b.length)) * 12);
    this.rigs = skins.map((s, k) => {
      if (BODY.some((_, i) => !this.bones[k].includes(i))) return null; // a dog
      const rest = new Float32Array(BODY.length * 3), bind = _m.copy(s.bindMatrix).invert();
      this.bones[k].forEach((b, i) => b >= 0 && _p.setFromMatrixPosition(_m2.copy(s.skeleton.boneInverses[i]).invert().premultiply(bind)).toArray(rest, b * 3));
      return new Rig(rest, tall[k]);
    });
    const data = picture.tex.image.data as unknown as Uint16Array, up = dances.clip('up');
    this.sits = this.rigs.map((rig, k) => {
      if (!rig) return { up: 0, ahead: 0 };
      const o = picture.at(sat[k]) + this.bones[k].indexOf(0) * 12, at = [4, 8].map((row) => [0, 1, 2, 3].reduce((sum, i) => sum + THREE.DataUtils.fromHalfFloat(data[o + row + i]) * (i < 3 ? rig.rest[i] : 1), 0));
      const b = rig.fit(dances.sample(up, 0, new Moment(), false, true), rig.stands(dances, up), new Body());
      return { up: at[0] - b.at[1], ahead: at[1] - b.at[2] };
    });
  }

  /** Before the first of a frame. */
  begin(dt: number): void {
    this.dt = dt;
    this.now = performance.now() / 1000;
    this.since = partyPeople.since ?? this.since;
  }

  /**
   * Guest `a`, drawn as `v`, in what they do now, over rows `rA` and `rB` mixed by `mix` (their villager's own clip): the row
   * to draw them from, or -1 when that clip has all of it. `free`: nothing else holds them (a fall, a fright).
   */
  person(v: Figure, a: AtParty, rA: number, rB: number, mix: number, free: boolean): number {
    const s = this.doing[a.g.id], rig = this.rigs[v.kind], { dt } = this;
    if (!rig) return -1;
    if (this.now - s.seen > 0.2) s.to(null, false), (s.key = ''), (s.w = 0); // at table meanwhile, or out of sight
    s.seen = this.now;
    const act = free ? this.next(s, a, v) : null;
    if (act && act !== s.act) s.to(act, s.w > 0.02);
    if (!s.act) return -1;
    const chair = s.act.by === 'part', up = s.act.clip.name === 'up';
    if (a.rise >= 0) s.act.part = up ? a.rise : 1 - a.rise;
    else if (chair) s.act.part = s.act.part > 0.5 ? 1 : 0;
    const rise = up ? s.act.part : 1 - s.act.part;
    s.step(dt, s.act.by === 'beat' ? NEXT : INTO);
    s.w = Math.max(0, Math.min(1, s.w + (act ? dt : -dt) / (chair ? SIT : INTO)));
    // On the chair itself the villager's own way of sitting has them.
    const w = soft(s.w) * (chair ? soft((rise * UP) / SIT) : 1);
    if (w <= 0) {
      if (!act) s.to(null, false), (s.key = '');
      return -1;
    }
    const seat = this.sits[v.kind], on = chair ? 1 - soft((rise - LIFTS[0]) / (LIFTS[1] - LIFTS[0])) : 0;
    const b = s.fit(this.dances, rig, this.now - this.since - late(a.g.id), this.now, this.body, seat.up * on, seat.ahead * on);
    if (chair) this.seat(b, a, v, rig, rise, up);
    return this.write(v.kind, a.g.id, b, rig, rA, rB, mix, w);
  }

  /** After the last of a frame. */
  end(): void {
    if (this.touched) this.picture.tex.needsUpdate = true;
    this.touched = false;
  }

  /** What they do now: what they did, or something new; null: what any villager does. */
  private next(s: Doing, a: AtParty, v: Figure): Act | null {
    const { dances, now } = this, { id } = a.g;
    const act = (key: string, name: string, by: Act['by'], flip: boolean, from = 0, hands: string | null = null): Act => {
      if (s.key === key && s.act) return s.act;
      s.key = key;
      return { clip: dances.clip(name), flip, by, part: 0, from, at: now, rate: 0.93 + 0.15 * lot(id, 3), hands: hands === null ? null : dances.clip(hands) };
    };
    if (a.rise >= 0) return partyPeople.clock.on ? act('up', 'up', 'part', a.g.turn < 0) : act('down', 'down', 'part', a.g.turn < 0);
    if (a.sit || v.speed > (s.act ? WALKS : STANDS)) return null;
    const t = partyPeople.since === null ? -1 : now - partyPeople.since;
    if (a.thanks >= 0 || (a.there && t > PARTY_MS / 1000 - THANKS)) {
      if (!s.key.startsWith('thanks')) s.thanks = now;
      const cheers = THANK[id].startsWith('cheer') && now - s.thanks < CHEER;
      return cheers ? act('thanks 1', THANK[id], 'time', false, lot(id, 5) * 4) : act('thanks 2', THANK[id].startsWith('cheer') ? 'applaudA' : THANK[id], 'time', id % 2 > 0, lot(id, 5) * 14);
    }
    if (!a.dances || t < 0) return null;
    // On to another dance only as a bar begins.
    const bar = Math.max(0, Math.floor((((t - late(id)) * BEATS) / 60 + 0.001) / dances.bar));
    const m = a.with ? partnerOf(id, a.with.d) : moveOf(id, bar, this.winter);
    return act(`${m.clip} ${m.flip} ${m.shift} ${m.hands}`, m.clip, 'beat', m.flip, m.shift * dances.bar * dances.per, m.hands);
  }

  /**
   * Getting up or sitting down goes from the chair: the recording has them on it at (0, 0) and standing beside it. Where the
   * villager is drawn meanwhile (shared/partyGuests.mjs) is taken off again; and what the recording ends short of their place
   * beside the chair is added on the way.
   */
  private seat(b: Body, a: AtParty, v: Figure, rig: Rig, rise: number, up: boolean): void {
    const [sx, sz, face] = a.g.seat, clip = this.dances.clip(up ? 'up' : 'down');
    const c = Math.cos(face) / v.scale, n = Math.sin(face) / v.scale;
    const [dx, dz] = [v.x - sx, v.z - sz], [ex, ez] = [a.g.side[0] - sx, a.g.side[1] - sz];
    const m = this.dances.sample(clip, up ? clip.n - 1 : 0, _end, a.g.turn < 0, true), k = soft((rise - 0.2) / 0.7), size = rig.leg / m.leg;
    rig.place(b, face - v.yaw, dx * c - dz * n - (ex * c - ez * n - m.hips[0] * size) * k, dx * n + dz * c - (ex * n + ez * c - m.hips[2] * size) * k);
  }

  /** `b` into the guest's row of the picture, `w` of it over what their own clip has. */
  private write(kind: number, id: number, b: Body, rig: Rig, rA: number, rB: number, mix: number, w: number): number {
    const { picture, row, lines } = this, bones = this.bones[kind], { rest } = rig, n = bones.length * 12;
    const data = picture.tex.image.data as unknown as Uint16Array, from = THREE.DataUtils.fromHalfFloat, to = THREE.DataUtils.toHalfFloat;
    bones.forEach((j, i) => {
      const o = i * 12;
      if (j < 0) return void (row.fill(0, o, o + 12), (row[o] = row[o + 5] = row[o + 10] = 1));
      const [x, y, z, q] = [b.turn[j * 4], b.turn[j * 4 + 1], b.turn[j * 4 + 2], b.turn[j * 4 + 3]], [p, r, t] = [rest[j * 3], rest[j * 3 + 1], rest[j * 3 + 2]];
      (row[o] = 1 - 2 * (y * y + z * z)), (row[o + 1] = 2 * (x * y - z * q)), (row[o + 2] = 2 * (x * z + y * q));
      (row[o + 4] = 2 * (x * y + z * q)), (row[o + 5] = 1 - 2 * (x * x + z * z)), (row[o + 6] = 2 * (y * z - x * q));
      (row[o + 8] = 2 * (x * z - y * q)), (row[o + 9] = 2 * (y * z + x * q)), (row[o + 10] = 1 - 2 * (x * x + y * y));
      for (let e = 0; e < 3; e++) row[o + e * 4 + 3] = b.at[j * 3 + e] - row[o + e * 4] * p - row[o + e * 4 + 1] * r - row[o + e * 4 + 2] * t;
    });
    const line = lines[id], base = picture.at(line);
    if (w < 1) {
      const [oa, ob] = [picture.at(rA), picture.at(rB)];
      for (let i = 0; i < n; i++) row[i] = row[i] * w + (from(data[oa + i]) * (1 - mix) + from(data[ob + i]) * mix) * (1 - w);
    }
    for (let i = 0; i < n; i++) data[base + i] = to(row[i]);
    if (picture.tex.userData.up) picture.tex.addUpdateRange(base, n); // on the chip already: only this row again
    this.touched = true;
    return line;
  }
}

const _end = new Moment();
const _p = new THREE.Vector3();
const [_m, _m2] = [new THREE.Matrix4(), new THREE.Matrix4()];
