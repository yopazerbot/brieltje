import { BAR_MS, CHURCH_AT, CHURCH_GUESTS, DROP_MS, floorAt, toMap, toPlan, type ChurchGuest } from '../../shared/churchParty.mjs';
import { DanceCrowd } from './danceCrowd';
import { Body, type Dances } from './dances';
import { Steps } from './danceSteps';
import { lot } from './fright';
import { givesWay, inAisle, inTheWay, KEEPS } from './giveWay';
import type { Extra, Villagers } from './villagers';

/**
 * The villagers at the hidden party in the church (toys/churchParty.ts): a dozen and one, elders and children among them, in
 * the choir, the aisle and between the first chairs. They aren't anybody of the village: they come with the dark and go with
 * it, drawn with the villagers' own figures (world/villagers.ts Extra), and dance the same recorded dances as the guests in
 * the Sparrenhof (world/dances.ts), each with a few of their own, a little behind the beat, all of it from the beat alone. When
 * Jesus dances past they turn to him, and from players they keep a step away (world/giveWay.ts). On Low half of them come.
 */

/** Their dances in turn, the bar at which they change, s behind the beat; what they wear on top and below */
const OWN: readonly (readonly [dances: readonly string[], bar: number, late: number, top: string, legs: string])[] = [
  [['step', 'swing', 'easy'], 1, 0.03, '#b8433a', '#2f3a52'],
  [['cool', 'rock', 'step'], 5, 0.05, '#3f6b8c', '#3b3733'],
  [['calm', 'easy', 'step'], 3, 0.09, '#8d7b9a', '#4d4a52'],
  [['jump', 'silly', 'wild'], 6, 0.02, '#e0b23c', '#3d5a80'],
  [['silly', 'jump', 'step'], 2, 0.04, '#4e9a68', '#51453b'],
  [['wild', 'loose', 'cool'], 7, 0.03, '#d9d4c8', '#26303f'],
  [['easy', 'step', 'swing'], 4, 0.06, '#2f7f86', '#7a6a58'],
  [['easy', 'calm', 'swing'], 0, 0.1, '#a9552f', '#5b5148'],
  [['rock', 'step', 'loose'], 6, 0.05, '#6d8f4e', '#37383d'],
  [['loose', 'cool', 'jump'], 3, 0.02, '#c5577f', '#2c3f5e'],
  [['swing', 'calm', 'step'], 5, 0.07, '#e4dcc6', '#6b3f4a'],
  [['step', 'easy', 'calm'], 1, 0.08, '#5c6f94', '#524c46'],
  [['jump', 'wild', 'silly'], 4, 0.03, '#d2663a', '#3a4a42'],
];
const KINDS = { man: 0, woman: 1, elder: 2, teen: 3, child: 4 } as const;
/** Bars before somebody goes on to another dance; how many come on Low */
const PHRASE = 8;
const FEW = 7;
/** s to go over from one dance into the next, and from standing into the first */
const NEXT = 0.9;
/** m from which they turn to him, and how far (0 to 1) */
const SEES = 2.6;
const TURNS = 0.65;

interface Dancer {
  g: ChurchGuest;
  e: Extra;
  steps: Steps;
  key: string;
  /** How far it has gone over from standing there to dancing */
  w: number;
  /** m they stand aside for a player, along the church and across it */
  off: [number, number];
  /** Of those in the aisle: how much of them is there while somebody passes (0 to 1) */
  there: number;
}

/** Those who are drawn now: the villagers ask for them once a frame, and are asked to only once. */
let here: Extra[] = [];
let known: Villagers | null = null;

export class ChurchCrowd extends DanceCrowd {
  private readonly who: Dancer[] = [];
  private readonly body = new Body();
  private now = 0;
  private beat = -1;
  private dt = 0;

  private constructor(private readonly dances: Dances, private readonly villagers: Villagers, with_: ConstructorParameters<typeof DanceCrowd>, low: boolean) {
    super(...with_);
    for (const g of CHURCH_GUESTS.slice(0, low ? FEW : undefined)) {
      const kind = KINDS[g.kind], dress = villagers.dressRow(kind, { 2: OWN[g.id][3], 3: OWN[g.id][4] });
      if (!dress) continue;
      const e: Extra = { kind, x: g.x, y: g.y, z: g.z, yaw: g.yaw, scale: 0.96 + 0.07 * lot(g.id, 21), clip: 'Idle', time: 7 * lot(g.id, 22), pal: dress.pal, fade: 0, flags: dress.flags };
      const q: Dancer = { g, e, steps: new Steps(), key: '', w: 0, off: [0, 0], there: 1 };
      e.own = (_, rA, rB, mix) => this.dance(q, rA, rB, mix);
      this.who.push(q);
    }
    if (known !== villagers) villagers.addExtras(() => here);
    known = villagers;
  }

  /** null: the people of the village aren't in yet. */
  static of(dances: Dances, villagers: Villagers, low: boolean): ChurchCrowd | null {
    const got = villagers.forDances();
    return got && new ChurchCrowd(dances, villagers, got, low);
  }

  /** A frame, `ms` after the lever: how far they are there (0 to 1), and Jesus' place; `still`: the record is held; `players`: where those are who play, you first; `eye`: where the picture is seen from. */
  step(ms: number, dt: number, fade: number, still: boolean, him: { x: number; z: number } | null, players: readonly { x: number; z: number }[] = [], eye?: { x: number; z: number }): void {
    this.now = performance.now() / 1000;
    this.dt = dt;
    this.beat = (ms - DROP_MS) / 1000;
    here = [];
    if (fade <= 0.01) return;
    const at = players.map((p) => toPlan(p.x, p.z)), from = eye && toPlan(eye.x, eye.z);
    for (const q of this.who) {
      const { e, g } = q;
      e.fade = fade * this.aside(q, dt, at, from);
      if (!still) e.time += dt;
      let yaw = g.yaw;
      if (him && !still) {
        const far = Math.hypot(him.x - e.x, him.z - e.z), k = Math.max(0, Math.min(1, (SEES - far) / 0.8)) * TURNS;
        yaw += Math.atan2(Math.sin(Math.atan2(him.x - e.x, him.z - e.z) - yaw), Math.cos(Math.atan2(him.x - e.x, him.z - e.z) - yaw)) * k;
      }
      e.yaw += Math.atan2(Math.sin(yaw - e.yaw), Math.cos(yaw - e.yaw)) * (1 - Math.exp(-dt * 3));
      e.glad = this.beat > -1.5 ? 0.6 + 0.35 * lot(g.id, 6) : 0.1;
      here.push(e);
    }
  }

  /** Out of a player's way: a quick step, and at once for one who is put where they stand. How much of them is there (0 to 1). */
  private aside(q: Dancer, dt: number, players: readonly (readonly [number, number])[], eye?: readonly [number, number]): number {
    const { g, e, off } = q;
    if (inAisle(g.u, g.n)) {
      const away = inTheWay(g.u, g.n, players, players[0], eye);
      q.there = away && players.some(([u, n]) => Math.hypot(u - g.u, n - g.n) < 0.5 * KEEPS) ? 0 : Math.max(0, Math.min(1, q.there + (away ? -dt : dt) / 0.25));
      return q.there;
    }
    if (eye) players = [...players, eye];
    const near = players.filter(([u, n]) => Math.hypot(u - g.u, n - g.n) < 3 * KEEPS), to = givesWay(g.u, g.n, near, _to);
    const inside = near.some(([u, n]) => Math.hypot(u - g.u - off[0], n - g.n - off[1]) < 0.5 * KEEPS), k = inside ? 1 : 1 - Math.exp(-dt * 6);
    off[0] += (to[0] - g.u - off[0]) * k;
    off[1] += (to[1] - g.n - off[1]) * k;
    [e.x, e.z] = toMap(g.u + off[0], g.n + off[1]);
    e.y = CHURCH_AT.ground + floorAt(g.u + off[0]);
    return 1;
  }

  /** The row they are drawn from, over their own clip's; -1: they stand there still. */
  private dance(q: Dancer, rA: number, rB: number, mix: number): number {
    const { dances } = this, { id } = q.g, rig = this.rigs[q.e.kind], [list, own, late, ,] = OWN[id];
    if (!rig) return -1;
    if (this.beat < 0) return q.steps.to(null, false), (q.key = ''), (q.w = 0), -1;
    const bar = Math.max(0, Math.floor(((this.beat - late) * 1000) / BAR_MS + 0.001)), n = Math.floor((bar + own) / PHRASE), clip = list[n % list.length], key = `${clip} ${n}`;
    if (key !== q.key) {
      q.key = key;
      q.steps.to({ clip: dances.clip(clip), flip: (id + n) % 2 > 0, by: 'beat', part: 0, from: ((id * 3) % 8) * dances.bar * dances.per, at: this.now, rate: 1, hands: null }, q.w > 0.02);
    }
    q.steps.step(this.dt, NEXT);
    q.w = Math.min(1, q.w + this.dt / 0.5);
    const b = q.steps.fit(dances, rig, this.beat - late, this.now, this.body);
    const row = this.write(q.e.kind, id, b, rig, rA, rB, mix, q.w * q.w * (3 - 2 * q.w));
    this.end();
    return row;
  }

  /** They are gone, and their colours are somebody else's. */
  dispose(): void {
    here = [];
    for (const q of this.who) this.villagers.freeRow(q.e.pal);
    this.who.length = 0;
  }
}

const _to: [number, number] = [0, 0];
