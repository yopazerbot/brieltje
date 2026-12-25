import * as THREE from 'three';
import { CHALETS, TABLES } from '../../shared/christmasMarket.mjs';
import { atStall, INSIDE, marketDoing, MARKET_PEOPLE, ORDER, TREATS, type Doing } from '../../shared/marketPeople.mjs';
import { villagerPose, type VillagerDef, type VillagerPose, type VillagerSet } from '../../shared/villagers.mjs';
import { CrowdHands, handPose, handRig, LIGHT_HAND, REAL_HAND, type HandGoal, type HandPose, type HandRig } from './crowdHands';
import type { BonePicture } from './limpCrowd';
import { ASK, HAND_OVER, stands, THING, wispAt } from './marketStands';
import { CONE, LADLE, MUG, SKIMMER, toLips, WAFFLE } from './treatModels';
import { TreatPool, type Thing } from './treatPool';

/**
 * What the Christmas market's people do with their hands (Yoshi's market must live, 25 Dec 2026). Where everyone is and what
 * they are about comes from the shared plan (shared/marketPeople.mjs); world/villagers.ts walks and draws them; here each
 * gets a pose over the one their clip has (world/crowdHands.ts) and what they hold (world/treatPool.ts). As the big games
 * dress a market: everyone has small work of their own, and looks up from it for you.
 *
 * - The sellers stir the pot, lift waffles off the iron and dust them, scoop smoutebollen out of the fat, set candles
 *   straight. Someone at the counter: they look up, make what was asked for and hold it out.
 * - The guests take it over the counter, carry it to a table, sip or bite, look at their friend, at the tree, at you.
 *
 * Only for show and only near by (SEE); all of it follows from the shared clock, so every page sees the same.
 */

/** Someone there, as world/villagers.ts has them. */
export interface Guest {
  id: number;
  def: VillagerDef;
  kind: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  speed: number;
  /** The stop of their round they came to last, and how long ago (s) */
  stop: number;
  since: number;
}
/** How far off their hands are seen (m). */
export const SEE = 45;
/** Their breath is seen from this near (m). */
const BREATH = 14;

type V3 = THREE.Vector3;
type Spot = readonly [number, number, number];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 to 1 to 0: up between `a` and `b`, down between `c` and `d`. */
const hump = (a: number, b: number, c: number, d: number, x: number) => smooth(a, b, x) * (1 - smooth(c, d, x));
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** A waffle lies on the bent fingers, not in the palm (m, half its thickness and what is under it). */
const FLAT = WAFFLE.thick / 2 + 0.007;
/** Where a thing is held in front of the body: out to the hand's own side, up, ahead (m, a grown man's), and how thick it is there. */
const CARRY: Partial<Record<Thing, { at: Spot; r: number }>> = {
  mug: { at: [0.13, 1.15, 0.29], r: MUG.r },
  waffle: { at: [0.1, 1.17, 0.3], r: FLAT },
  cone: { at: [0.09, 1.12, 0.29], r: 0.031 },
  candle: { at: [0.1, 1.18, 0.3], r: 0.036 },
  bauble: { at: [0.13, 1.26, 0.32], r: 0.004 },
};
/** The kind with a stick in the right hand (world/villagers.ts VILLAGER_KIND). */
const ELDER = 2;
/** m: a standing table's top, and the counters'. */
const TABLE_TOP = 1.1;
const COUNTER_TOP = 1.025;

interface State {
  now: HandPose;
  fresh: boolean;
  seen: number;
  /** Looking at the player until then, and not again before */
  glance: number;
  rest: number;
}
/** What a hand is asked, in the chalet's frame (along the front, up from the ground, out of it). */
interface Work {
  hands: [HandGoal, HandGoal];
  things: [Thing | null, Thing | null];
  left: number;
  eyes: V3;
}

const _want = handPose();
const _doing: Doing = { act: 'via', item: 0, left: 1, bite: -1 };
const _pose: VillagerPose = { x: 0, z: 0, yaw: 0, hx: 0, hz: 1, speed: 0, here: true, road: false, sit: false, talk: false };
const [_v, _at, _eyes] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _m = new THREE.Matrix4();

/** A way past places at times, [s, along, up, out], eased from each to the next. */
function way(keys: readonly (readonly [number, number, number, number])[], t: number, out: V3): V3 {
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[Math.min(i + 1, keys.length - 1)]];
  const k = smooth(a[0], b[0] + 1e-6, t);
  return out.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k);
}

export class MarketPeople {
  readonly pool = new TreatPool({ mug: 8, waffle: 5, cone: 4, candle: 2, bauble: 1, ladle: 1, skimmer: 1, fork: 1, shaker: 2, ball: 4 });
  private hands: CrowdHands;
  private rigs: (HandRig | null)[];
  private states = new Map<number, State>();
  private slot = 0;
  private guests = 0;
  private clock = 0;
  private T = 0;
  private dt = 0;
  private me: { x: number; y: number; z: number } | null = null;
  /** Where each of them has their eyes now, by their place in MARKET_PEOPLE */
  private heads: V3[] = MARKET_PEOPLE.map(() => new THREE.Vector3(0, -1e4, 0));
  /** Who is served at each counter: since when (s), what, and how many of them */
  private served = CHALETS.map(() => ({ s: -1, item: 0, who: -1, two: false }));
  private rounds: VillagerDef[];
  private work: Work = { hands: handPose().hands, things: [null, null], left: 1, eyes: new THREE.Vector3() };

  /** `lines`: the rows of the bones' picture kept for this; `skins`: each kind's figure, whose bones are named `names[kind]_…`; `tall` (m). */
  constructor(private set: VillagerSet, picture: BonePicture, lines: readonly number[], skins: readonly Pick<THREE.SkinnedMesh, 'skeleton' | 'bindMatrix'>[], names: readonly string[], tall: readonly number[]) {
    this.hands = new CrowdHands(picture, lines);
    this.rigs = skins.map((s, k) => (k > 4 ? null : handRig(s as THREE.SkinnedMesh, `${names[k]}_`, tall[k])));
    this.rounds = set.list.filter((d) => d.what === 'market' && d.role === 'round');
    this.pool.moveTo(CHALETS[1].x + 2, stands.floors[1] ?? 0, TABLES[1].z);
  }

  /** Before the first one of a frame: `T` the shared clock, `me` the player's eyes when on foot. */
  begin(T: number, dt: number, me: { x: number; y: number; z: number } | null): void {
    this.T = T;
    this.dt = dt;
    this.clock += dt;
    this.me = me;
    this.slot = this.guests = stands.mugs.length = 0;
    this.pool.begin();
    for (const s of this.served) (s.s = -1), (s.who = -1);
    for (const d of this.rounds) {
      villagerPose(this.set, d.id, T, _pose);
      const stop = MARKET_PEOPLE[d.market!].stops![_pose.stop!], since = _pose.since!;
      if (stop.act !== 'order' || since > d.td[_pose.stop!] - d.ta[_pose.stop!]) continue;
      const s = this.served[TREATS[stop.item!]!.stall];
      (s.s = since), (s.item = stop.item!), (s.who = d.market!), (s.two = !!MARKET_PEOPLE[d.market! + 1]?.with);
    }
    // You: made in a wink, whoever else is waiting.
    const ask = stands.ask;
    if (!ask) return;
    const s = this.served[ask.stall];
    (s.s = ASK.from + ask.t * ASK.pace), (s.item = ask.item), (s.who = -2), (s.two = false);
  }

  /**
   * Someone's hands, over rows `a` and `b` mixed by `mix`, standing as `inst` says: the row to draw them from, or -1 for
   * their clip's own. `free`: not when they run from a bang, or lie there. `real`: drawn as a photoreal figure (world/crowd.ts).
   */
  person(v: Guest, umbrella: boolean, free: boolean, a: number, b: number, mix: number, inst: THREE.Matrix4, dist: number, real: boolean): number {
    const rig = this.rigs[v.kind], i = v.def.market!, m = MARKET_PEOPLE[i];
    const head = this.heads[i].set(v.x, v.y + (rig ? (rig.rest[rig.head * 3 + 1] + 0.06) * v.scale : 1.5), v.z);
    if (!rig || !free || dist > SEE || this.slot >= this.hands.size) {
      this.states.delete(v.id);
      return -1;
    }
    let st = this.states.get(v.id);
    if (!st || this.clock - st.seen > 0.5) this.states.set(v.id, (st = { now: handPose(), fresh: true, seen: 0, glance: -1, rest: 0 }));
    st.seen = this.clock;
    const h = (rig.rest[rig.head * 3 + 1] / 1.594) as number; // its size beside a man's
    const w = _want;
    w.lean = w.twist = w.look = w.yaw = w.pitch = 0;
    for (const g of w.hands) (g.w = 0), (g.mouth = 0), (g.tip = 0), (g.pinch = 0), g.up.set(0, 1, 0), g.along.set(0, 0, 1);
    const things: [Thing | null, Thing | null] = [null, null];
    let left = 1, turn = 0;
    if (m.sells !== undefined) left = this.seller(v, m.sells, w, things, st, head);
    else this.guests++, ([left, turn] = this.guest(v, i, h, umbrella, w, things, st, head));
    this.ease(st, w);
    if (dist < BREATH) this.breathe(v, i, head, st.now);
    const row = this.hands.pose(rig, this.slot++, a, b, mix, st.now, real ? REAL_HAND : LIGHT_HAND);
    for (const side of [0, 1] as const) {
      const thing = things[side];
      if (!thing) continue;
      this.pool.put(thing, _m.multiplyMatrices(inst, this.hands.held[side]), left, turn);
    }
    return row;
  }

  /** It is cold: every few seconds their breath, out of their mouth the way they look (world/steam.ts). */
  private breathe(v: Guest, i: number, head: V3, w: HandPose): void {
    const round = 3.3 + (i % 5) * 0.27, u = mod(this.T + i * 1.37, round), n = Math.floor(u / 0.1);
    if (u > 1 || n === Math.floor((u - this.dt) / 0.1)) return;
    const yaw = v.yaw + w.yaw * w.look, [x, z] = [Math.sin(yaw), Math.cos(yaw)], lean = 0.55 * Math.sin(w.lean), out = 0.1 * v.scale, fast = 0.5 + 0.3 * Math.random();
    wispAt(head.x + Math.sin(v.yaw) * lean + x * out, head.y - 0.075 * v.scale - 0.4 * w.lean * lean, head.z + Math.cos(v.yaw) * lean + z * out, x * fast, 0.04 + fast * Math.sin(w.pitch * w.look - 0.12), z * fast, 1.1 * Math.sin(Math.PI * Math.min(1, u + 0.15)), 0.045);
  }

  end(): void {
    stands.guests = this.guests;
    this.hands.done();
    this.pool.end();
  }

  /** What they do goes over into what they are to do, never at once. */
  private ease(st: State, w: HandPose): void {
    const n = st.now;
    const quick = st.fresh ? 1 : 1 - Math.exp(-this.dt * 11), slow = st.fresh ? 1 : 1 - Math.exp(-this.dt * 4.5);
    st.fresh = false;
    n.lean += (w.lean - n.lean) * slow;
    n.twist += (w.twist - n.twist) * slow;
    if (n.look < 0.02) (n.yaw = w.yaw), (n.pitch = w.pitch);
    n.look += (w.look - n.look) * slow;
    if (w.look > 0) (n.yaw += (w.yaw - n.yaw) * slow), (n.pitch += (w.pitch - n.pitch) * slow);
    n.hands.forEach((g, i) => {
      const to = w.hands[i];
      if (to.w > 0) {
        const k = g.w < 0.03 ? 1 : quick;
        g.at.lerp(to.at, k);
        g.up.lerp(to.up, k);
        g.along.lerp(to.along, k);
        (g.r = to.r), (g.rim = to.rim);
        g.pinch += (to.pinch - g.pinch) * k;
        g.tip += (to.tip - g.tip) * k;
      }
      g.mouth += (to.mouth - g.mouth) * quick;
      g.w += (to.w - g.w) * (to.w > g.w ? slow : quick * 0.5);
    });
  }

  /** The head to a place in the world, `much` of the way. */
  private lookAt(v: Guest, head: V3, x: number, y: number, z: number, much: number, w: HandPose): void {
    const [dx, dy, dz] = [x - head.x, y - head.y, z - head.z];
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const yaw = Math.atan2(dx * c - dz * s, dx * s + dz * c);
    if (Math.abs(yaw) > 2.1) return;
    w.yaw = Math.max(-1.15, Math.min(1.15, yaw));
    // Down at their hands with the eyes more than with the neck: further than this the chin went into the scarf.
    w.pitch = Math.max(-0.46, Math.min(0.45, Math.atan2(dy, Math.hypot(dx, dz))));
    w.look = much;
  }

  /** The player close by: they look up now and then, for a second or three. */
  private notice(st: State, head: V3, reach: number): boolean {
    const me = this.me;
    if (!me || Math.hypot(me.x - head.x, me.z - head.z) > reach || Math.abs(me.y - head.y) > 1.5) return false;
    if (this.clock > st.rest) {
      st.glance = this.clock + 1.4 + Math.random() * 2.2;
      st.rest = st.glance + 4 + Math.random() * 7;
    }
    return this.clock < st.glance;
  }

  /** A place in the world in someone's own frame, at rest size. */
  private own(v: Guest, x: number, y: number, z: number, out: V3): V3 {
    const [dx, dz] = [x - v.x, z - v.z], c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    return out.set(dx * c - dz * s, y - v.y, dx * s + dz * c).divideScalar(v.scale);
  }

  /** Thing `thing` in hand `side`, held before them. */
  private carry(g: HandGoal, side: 0 | 1, thing: Thing, h: number, u: number, left: number): void {
    const { at, r } = CARRY[thing]!;
    const out = side ? -1 : 1; // to the hand's own side
    g.w = 1;
    g.at.set(at[0] * out, at[1], at[2]).multiplyScalar(h);
    g.up.set(0, 1, 0.06);
    g.along.set(-0.42 * out, 0, 0.9);
    g.r = r;
    if (thing === 'bauble') g.pinch = 1;
    if (u < 0) return;
    toLips(thing, u, left, g);
  }

  /** A guest: what is in their hands and where they look; gives how much is left of it, and which way round it is held. */
  private guest(v: Guest, i: number, h: number, umbrella: boolean, w: HandPose, things: [Thing | null, Thing | null], st: State, head: V3): [number, number] {
    const m = MARKET_PEOPLE[i], leader = m.with ? this.set.list[v.def.leader] : v.def, lead = MARKET_PEOPLE[leader.market!];
    let { stop, since } = v;
    if (m.with) {
      villagerPose(this.set, leader.id, this.T, _pose);
      (stop = _pose.stop!), (since = _pose.since!);
    }
    const pause = lead.stops!.length > 1 ? leader.td[stop] - leader.ta[stop] : Infinity;
    // Whoever goes with someone does it a moment after them: is given theirs second, bites when the other one chews.
    const late = m.with ? 2.1 : 0;
    const d = marketDoing(lead, stop, Math.max(0, since - (since > pause ? 0 : late)), pause, v.def.seed, _doing);
    const moving = v.speed > 0.25;
    const at = lead.stops![stop], thing = THING[d.item];
    const free = !umbrella && v.kind !== ELDER; // the right hand: an elder's has a stick
    const side: 0 | 1 = !free || thing === 'cone' ? 0 : 1, other: 0 | 1 = side ? 0 : 1;
    const g = w.hands[side], o = w.hands[other];
    let turn = 0, both = 0;
    if (thing) {
      things[side] = thing;
      if (thing === 'mug' && !moving && d.bite < 0) stands.mugs.push(v.x, head.y - 0.4 * v.scale, v.z);
      this.carry(g, side, thing, h, moving ? -1 : d.bite, d.left);
      if (thing === 'cone' && free && d.bite >= 0 && !moving) {
        // One out of the cone, between two fingers.
        const u = d.bite;
        g.mouth = g.tip = 0;
        o.w = hump(0, 0.16, 0.86, 1, u);
        o.pinch = 1;
        o.r = 0.018;
        o.at.set(g.at.x, g.at.y + CONE.top + 0.03, g.at.z);
        o.up.set(0, 0.3, -0.95);
        o.along.set(0.8, -0.6, 0.2);
        o.mouth = hump(0.36, 0.58, 0.74, 0.92, u);
        o.rim = [0, -0.012];
        if (u > 0.3 && u < 0.69) things[other] = 'ball';
      } else if (thing === 'mug' && free && !moving && d.bite < 0 && mod(this.T + v.def.seed, 19) < 7 && d.act !== 'talk' && !m.talks) {
        // Both hands round it: it is cold.
        both = hump(0, 0.15, 0.85, 1, mod(this.T + v.def.seed, 19) / 7);
        o.w = both;
        o.at.copy(g.at);
        o.r = g.r;
        o.along.set(-0.42, 0, 0.9);
      }
      // The mug's handle to the front, and away from the face as it goes up.
      if (thing === 'mug') turn = (side ? -1 : 1) * (0.7 + 0.5 * both + 0.9 * g.mouth);
    }
    // Where they look: at what they are given, at their friend, at the tree, at you.
    const eyes = _eyes.set(0, -1e4, 0);
    let much = 0;
    if (!moving && at.act === 'order') {
      const stall = CHALETS[TREATS[at.item!]!.stall];
      const s = Math.max(0, since - late);
      const [ox, oz] = atStall(stall, HAND_OVER[0], HAND_OVER[2]);
      const y = (stands.floors[TREATS[at.item!]!.stall] ?? v.y) - 0.12 + HAND_OVER[1];
      if (s > ORDER.gives - 0.5 && s < ORDER.takes) {
        // It is held out: the hand goes there for it.
        const get = THING[at.item!]!, by: 0 | 1 = !free || get === 'cone' ? 0 : 1, hand = w.hands[by];
        hand.w = smooth(ORDER.gives - 0.5, ORDER.gives + 0.5, s);
        this.own(v, ox, y, oz, hand.at);
        hand.up.set(0, 1, 0);
        hand.along.set(by ? 0.35 : -0.35, 0, 0.93);
        hand.r = CARRY[get]!.r;
        w.lean = 0.1;
      }
      if (s > ORDER.gives - 0.8 && s < ORDER.takes + 0.6) eyes.set(ox, y, oz);
      else eyes.copy(this.heads[TREATS[at.item!]!.stall]);
      much = 0.9;
    } else if (!moving && at.act === 'eat' && !m.with) {
      // At a table: the free hand on it, now and then.
      const t = this.nearTable(v);
      if (t && free && o.w === 0 && (!m.talks || !this.speaks(i))) {
        const dx = t.x - v.x, dz = t.z - v.z, L = Math.hypot(dx, dz) || 1;
        this.own(v, v.x + (dx / L) * 0.42, v.y + TABLE_TOP, v.z + (dz / L) * 0.42, o.at);
        o.at.x += other ? -0.14 : 0.14;
        o.w = 0.95;
        o.r = 0;
        o.up.set(other ? 1 : -1, 0, 0);
        o.along.set(other ? 0.3 : -0.3, 0, 0.95);
      }
      w.lean = 0.05;
    } else if (!moving && at.act === 'look') {
      const stall = CHALETS.findIndex((c) => Math.hypot(c.x - v.x, c.z - v.z) < 1.4);
      const t = mod(this.T + v.def.seed * 3, 9);
      if (stall >= 0) {
        // Along what lies on the counter, and up at who sells it.
        const [x, z] = atStall(CHALETS[stall], Math.sin(this.T * 0.55 + v.id) * 0.7, 0);
        if (t < 6.5) eyes.set(x, v.y + 1.05, z);
        else eyes.copy(this.heads[stall]);
        much = 0.85;
      } else (eyes.set(529, v.y + 3.2 + 2.4 * Math.sin(this.T * 0.4), -765.5)), (much = 0.8); // the tree, up and down
    }
    // Together: to each other.
    const pair = m.talks ? i ^ 1 : m.mate ? i + 1 : m.with ? i - 1 : MARKET_PEOPLE[i + 1]?.with ? i + 1 : -1;
    if (!much && pair >= 0 && !moving) {
      const t = mod(this.T * 0.9 + v.def.seed, 11);
      const chat = !!m.talks || at.act === 'talk';
      if (chat ? t < 8.6 : t < 3.4) eyes.copy(this.heads[pair]), (much = chat ? 0.85 : 0.7);
    }
    if (d.bite > 0.15 && d.bite < 0.8) much = 0; // not over the mug's rim
    else if (!(at.act === 'order' && since > ORDER.gives - 0.8 && since < ORDER.takes) && this.notice(st, head, 2.6)) eyes.copy(this.me as unknown as V3), (much = 0.85);
    if (much && eyes.y > -1e3) this.lookAt(v, head, eyes.x, eyes.y, eyes.z, much, w);
    return [d.left, turn];
  }

  /** Whether person `i`, at a table with a friend, is the one who talks now: the clips of world/villagers.ts take turns the same way. */
  private speaks(i: number): boolean {
    return mod(this.T + (i & 1 ? 12 : 0), 24) < 12;
  }

  private nearTable(v: Guest): { x: number; z: number } | null {
    return TABLES.find((t) => Math.hypot(t.x - v.x, t.z - v.z) < 0.95) ?? null;
  }

  // ---- behind the counters -------------------------------------------------------------------------------------

  /** A seller: at their small work, or serving whoever stands there; gives how much is in what they hold out. */
  private seller(v: Guest, stall: number, w: HandPose, things: [Thing | null, Thing | null], st: State, head: V3): number {
    const j = this.work;
    for (const g of j.hands) (g.w = 0), (g.r = 0.012), (g.pinch = 0), g.up.set(0, 1, 0), g.along.set(0, 0, 1);
    j.things[0] = j.things[1] = null;
    j.left = 1;
    j.eyes.set(0, COUNTER_TOP, -0.05);
    const who = this.served[stall];
    let s = who.s;
    if (who.two && s > ORDER.takes) s = Math.min(s - 2.1, ORDER.takes + 1.4); // the friend's, right after
    const t = this.T + v.def.seed % 50;
    const serving = s >= 0 && s < ORDER.takes + 1.4 && who.item > 0;
    (stands.work[stall].t = t), (stands.work[stall].s = serving ? s : -1);
    [this.choco, this.waffles, this.bollen, this.candles][stall].call(this, j, t, serving ? s : -1, who.item);
    // From the chalet's frame to theirs: they stand INSIDE of its front, facing out of it.
    j.hands.forEach((g, i) => {
      const to = w.hands[i];
      to.w = g.w;
      to.r = g.r;
      to.pinch = g.pinch;
      to.at.set(g.at.x, g.at.y - 0.12, g.at.z - INSIDE).divideScalar(v.scale);
      to.up.copy(g.up);
      to.along.copy(g.along);
    });
    things[0] = j.things[0];
    things[1] = j.things[1];
    w.lean = 0.08;
    // They look up at whoever they serve, and at you as you come to the counter.
    const c = CHALETS[stall];
    let eyes: { x: number; y: number; z: number } | null = null;
    if (serving && (s < 1.6 || s > ORDER.gives - 1.2)) eyes = who.who === -2 ? this.me : this.heads[who.who];
    const me = this.me;
    if (!eyes && me && !serving) {
      const [dx, dz] = [me.x - c.x, me.z - c.z], out = dx * Math.sin(c.face) + dz * Math.cos(c.face), along = dx * Math.cos(c.face) - dz * Math.sin(c.face);
      if (out > 0.1 && out < 1.7 && Math.abs(along) < 1.3) eyes = me;
      else if (out > 0 && this.notice(st, head, 5)) eyes = me;
    }
    if (eyes) this.lookAt(v, head, eyes.x, eyes.y, eyes.z, 0.92, w);
    else {
      const [x, z] = atStall(c, j.eyes.x, j.eyes.z);
      this.lookAt(v, head, x, v.y - 0.12 + j.eyes.y, z, 0.8, w);
    }
    return j.left;
  }

  /** A hand laid flat on the counter. */
  private rest(g: HandGoal, side: 0 | 1, u: number, v: number): void {
    g.w = 0.95;
    g.r = 0;
    g.at.set(u, COUNTER_TOP, v);
    g.up.set(side ? 1 : -1, 0, 0);
    g.along.set(side ? 0.35 : -0.35, 0, 0.93);
  }

  /** The last part of serving: hand `g` with the thing out over the counter, and back empty. */
  private give(g: HandGoal, side: 0 | 1, s: number, from: Spot, r: number): void {
    const k = hump(ORDER.gives - 1.3, ORDER.gives, ORDER.takes + 0.3, ORDER.takes + 1.4, s);
    g.w = 1;
    g.r = r;
    g.at.set(from[0] + (HAND_OVER[0] - from[0]) * k, from[1] + (HAND_OVER[1] - from[1]) * k, from[2] + (HAND_OVER[2] - 0.03 - from[2]) * k);
    g.up.set(0, 1, 0);
    g.along.set(side ? 0.5 : -0.5, 0, 0.86);
  }

  /** The big pot of hot chocolate: stirred, a ladle of it lifted and run back; for someone, two ladles into a mug. */
  private choco(j: Work, t: number, s: number): void {
    const [l, r] = j.hands;
    const pot: Spot = [-0.38, 1.12, -0.05];
    const bowl = _v;
    let lift = 0;
    if (s < 0) {
      const u = mod(t, 15), turn = (t * Math.PI * 2) / (u < 9 ? 2.4 : 3.4);
      lift = 0.17 * hump(9.6, 10.6, 11.6, 12.6, u);
      bowl.set(pot[0] + Math.cos(turn) * 0.062 * (1 - lift * 5), pot[1] + lift, pot[2] + Math.sin(turn) * 0.055 * (1 - lift * 5));
      this.rest(l, 0, 0.27, -0.2);
      j.eyes.set(pot[0], 1.2, pot[2]);
    } else {
      // Two ladles, from the pot to the mug beside it.
      way([[0, pot[0], pot[1], pot[2]], [3.2, pot[0], pot[1], pot[2]], [3.8, pot[0] + 0.05, 1.33, pot[2]], [4.3, -0.13, 1.25, -0.09], [4.8, -0.13, 1.25, -0.09], [5.3, pot[0], pot[1], pot[2]], [5.7, pot[0] + 0.05, 1.33, pot[2]], [6.2, -0.13, 1.25, -0.09], [6.7, -0.13, 1.25, -0.09], [7.4, pot[0], pot[1], pot[2]]], s, bowl);
      const from: Spot = [-0.11, 1.09, -0.1];
      if (s < ORDER.gives - 1.3) {
        l.w = 1;
        l.r = MUG.r;
        way([[0, 0.27, 1.06, -0.2], [1.2, 0.16, 1.07, -0.06], [2, 0.16, 1.08, -0.06], [3, from[0], from[1], from[2]], [9, from[0], from[1], from[2]]], s, l.at);
        l.along.set(-0.45, 0, 0.9);
      } else this.give(l, 0, s, from, MUG.r);
      if (s > 1.9 && s < ORDER.takes) j.things[0] = 'mug';
      j.left = 0.5 * smooth(4.3, 4.8, s) + 0.5 * smooth(6.2, 6.7, s);
      j.eyes.set(from[0], 1.15, from[2]);
    }
    // The ladle leans to her, less so as she lifts it.
    const up = r.up.set(0.12, 0.86, -0.48 + lift).normalize();
    r.w = 1;
    r.r = 0.006;
    r.at.copy(bowl).addScaledVector(up, LADLE);
    r.along.set(0.45, 0.1, 0.88);
    j.things[1] = 'ladle';
  }

  /** The waffle iron: one off it with the fork, onto the pile, sugar over them; for someone, one in a paper. */
  private waffles(j: Work, t: number, s: number): void {
    const [l, r] = j.hands;
    const iron: Spot = [-0.42, 1.2, -0.08], pile: Spot = [-0.02, 1.17, -0.08];
    const tool = r.at;
    r.w = 1;
    const fork = () => {
      r.r = 0.01;
      r.up.set(-0.1, 0.62, -0.78);
      r.along.set(0.5, 0.35, 0.8);
      j.things[1] = 'fork';
    };
    /** The tin upside down over (u, v), shaken. */
    const shake = (u: number, v: number, on: number) => {
      r.r = 0.032;
      const b = Math.sin(t * 19) * 0.016 * on;
      tool.set(u + 0.02 * Math.sin(t * 2.1), 1.4 + b, v);
      r.up.set(0.35 * (1 - on), 1 - 1.75 * on, 0.35 * on);
      r.along.set(0.7, 0.1, 0.7);
      j.things[1] = 'shaker';
    };
    if (s < 0) {
      const u = mod(t, 17);
      if (u < 7.6) {
        way([[0, iron[0], 1.35, iron[2] - 0.2], [1.2, iron[0] + 0.02, iron[1] + 0.1, iron[2] - 0.17], [2.6, iron[0] + 0.02, iron[1] + 0.09, iron[2] - 0.15], [3.6, iron[0] + 0.1, 1.42, iron[2] - 0.17], [5, pile[0], 1.4, pile[2] - 0.17], [5.8, pile[0], pile[1] + 0.16, pile[2] - 0.17], [7.6, pile[0] - 0.1, 1.4, pile[2] - 0.2]], u, tool);
        fork();
        j.eyes.set(u < 3.4 ? iron[0] : pile[0], 1.12, -0.06);
      } else if (u < 13.4) {
        shake(pile[0] + 0.05, pile[2] - 0.02, hump(8.2, 8.9, 12.6, 13.4, u));
        j.eyes.set(pile[0], 1.1, -0.06);
      } else {
        // The fork again, to feel how the next one does.
        way([[13.4, pile[0], 1.4, pile[2] - 0.2], [14.6, iron[0] - 0.03, iron[1] + 0.12, iron[2] - 0.17], [15.2, iron[0] - 0.04, iron[1] + 0.09, iron[2] - 0.15], [16.2, iron[0] - 0.02, iron[1] + 0.09, iron[2] - 0.15], [17, iron[0], 1.35, iron[2] - 0.2]], u, tool);
        fork();
        j.eyes.set(iron[0], 1.12, -0.06);
      }
      this.rest(l, 0, 0.42, -0.21);
    } else {
      const from: Spot = [0.1, 1.24, -0.16];
      if (s < ORDER.gives - 1.3) {
        l.w = 1;
        l.r = FLAT;
        way([[0, 0.42, 1.06, -0.21], [1.4, 0.4, 1.14, -0.15], [2.4, 0.4, 1.16, -0.15], [3.6, from[0], from[1], from[2]], [9, from[0], from[1], from[2]]], s, l.at);
        l.along.set(-0.6, 0, 0.8);
      } else this.give(l, 0, s, from, FLAT);
      if (s > 2 && s < ORDER.takes) j.things[0] = 'waffle';
      if (s > 3.4 && s < 7.6) shake(from[0] - 0.02, from[2] + 0.03, hump(3.8, 4.4, 6.6, 7.2, s));
      else {
        r.r = 0.01;
        this.rest(r, 1, -0.24, -0.22);
      }
      j.eyes.set(from[0], 1.25, from[2]);
    }
  }

  /** The pan of fat: turned, scooped out six at a time, into the bowl; for someone, a cone full with sugar on. */
  private bollen(j: Work, t: number, s: number): void {
    const [l, r] = j.hands;
    const pan: Spot = [-0.4, 1.17, -0.06], bowl: Spot = [0.1, 1.2, -0.06];
    const dish = _v;
    r.w = 1;
    r.r = 0.009;
    r.up.set(0.1, 0.84, -0.52);
    r.along.set(0.45, 0.1, 0.88);
    j.things[1] = 'skimmer';
    if (s < 0) {
      const u = mod(t, 16);
      if (u < 8) {
        const a = t * 1.7;
        dish.set(pan[0] + Math.cos(a) * 0.07, pan[1] + 0.012 * Math.sin(a * 2), pan[2] + Math.sin(a) * 0.05);
      } else way([[8, pan[0], pan[1], pan[2]], [9, pan[0], 1.27, pan[2]], [10.4, pan[0] + 0.03, 1.26, pan[2]], [11.4, bowl[0], 1.26, bowl[2]], [12.4, bowl[0], 1.23, bowl[2]], [13.4, bowl[0], 1.27, bowl[2]], [15.4, pan[0], 1.24, pan[2]], [16, pan[0], pan[1], pan[2]]], u, dish);
      j.eyes.set(u > 10.6 && u < 13.6 ? bowl[0] : pan[0], 1.12, pan[2]);
      this.rest(l, 0, 0.42, -0.21);
    } else {
      const from: Spot = [0.16, 1.13, -0.16];
      way([[0, pan[0], pan[1], pan[2]], [2.8, pan[0], pan[1], pan[2]], [3.4, pan[0] + 0.05, 1.27, pan[2]], [4.1, 0.09, 1.29, -0.12], [4.8, 0.1, 1.27, -0.12], [5.4, pan[0], pan[1], pan[2]], [5.9, pan[0] + 0.05, 1.27, pan[2]], [6.4, 0.09, 1.29, -0.12], [6.9, 0.1, 1.27, -0.12], [7.8, pan[0], pan[1], pan[2]]], s, dish);
      if (s < ORDER.gives - 1.3) {
        l.w = 1;
        l.r = 0.031;
        way([[0, 0.42, 1.06, -0.21], [1.4, 0.6, 1.18, -0.12], [2, 0.6, 1.2, -0.12], [3.2, from[0], from[1], from[2]], [9, from[0], from[1], from[2]]], s, l.at);
        l.along.set(-0.6, 0, 0.8);
      } else this.give(l, 0, s, from, 0.031);
      if (s > 1.7 && s < ORDER.takes) j.things[0] = 'cone';
      j.left = 0.5 * smooth(4.2, 4.7, s) + 0.5 * smooth(6.4, 6.9, s);
      j.eyes.set(from[0], 1.2, from[2]);
    }
    r.at.copy(dish).addScaledVector(r.up.normalize(), SKIMMER);
  }

  /** Candles and baubles: one taken up, turned about, set down where it looks better; or held out to you. */
  private candles(j: Work, t: number, s: number, item: number): void {
    const [l, r] = j.hands;
    const n = Math.floor(t / 13), u = mod(t, 13);
    const spots = [0.3, 0.56, -0.18, 0.44];
    const from = spots[mod(n, 4)], to = spots[mod(n + 1, 4)];
    r.w = 1;
    r.r = 0.036;
    r.along.set(0.5, 0, 0.86);
    if (s < 0) {
      way([[0, from * 0.7, 1.12, -0.16], [1.6, from, 1.08, -0.06], [2.4, from, 1.08, -0.06], [4, -0.02, 1.36, -0.2], [7.6, 0, 1.35, -0.19], [9.4, to, 1.08, -0.06], [10.4, to, 1.08, -0.06], [11.6, to * 0.7, 1.14, -0.18], [13, to * 0.7, 1.12, -0.16]], u, r.at);
      if (u > 2 && u < 10) j.things[1] = 'candle';
      j.eyes.copy(r.at);
      this.rest(l, 0, 0.36, -0.22);
    } else {
      const bauble = THING[item] === 'bauble';
      this.give(r, 1, s, [-0.05, 1.3, -0.16], bauble ? 0.004 : 0.036);
      r.pinch = bauble ? 1 : 0;
      if (s > 2 && s < ORDER.takes) j.things[1] = bauble ? 'bauble' : 'candle';
      this.rest(l, 0, 0.36, -0.22);
      j.eyes.set(0, 1.3, -0.1);
    }
  }
}
