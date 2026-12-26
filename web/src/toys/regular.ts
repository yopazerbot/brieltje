import * as THREE from 'three';
import { REGULAR } from '../../shared/regular.mjs';
import { t, type PlainKey } from '../i18n';
import { Body, Dances } from '../world/dances';
import { Steps } from '../world/danceSteps';
import { frameOf } from './danceBody';
import type { AtPlay } from './held';
import type { PlayDeps } from './play';
import { Ways } from './ways';

/**
 * The café's regular in the room (shared/regular.mjs plays for them): somebody who stands by the stove or at the bar and
 * comes over when you begin alone at the dart board or the pool table, throws and strikes as a player's figure does
 * (toys/dartPose.ts, poolPose.ts), waits where a second player waits, claps when you win and shakes their head at a bad
 * one, and goes back when you stop or another player comes. Drawn as the other players are (net/avatars.ts guest), so they
 * walk, stand, look at you and cast a shadow like one; nobody can hit them, and they are on no list of players.
 */

/** A game's regular: where they stand when nobody plays with them (x, z, the way they look: a camera's yaw), and their look (shared/look.mjs). */
export interface Home {
  at: readonly [number, number, number];
  look: string;
}

/** Where each game's regular is to be found, and who they are. */
export const HOMES: Readonly<Record<string, Home>> = {
  sparrenhof: { at: [660.65, 956.8, -1.07], look: 'b0s1o1c4h5' },
  keet: { at: [541.15, -717.85, 0.45], look: 'b0s2o1c1h1' },
  'keet-pool': { at: [538.6, -722.6, -2.61], look: 'b1s1o1c5h2' },
};

/** What they say, a few words at a time (i18n.ts), one after another. */
const WORDS = {
  hello: ['regular.hello1', 'regular.hello2'],
  good: ['regular.good1', 'regular.good2', 'regular.good3'],
  miss: ['regular.miss1', 'regular.miss2', 'regular.miss3'],
  won: ['regular.won1', 'regular.won2'],
  lost: ['regular.lost1', 'regular.lost2'],
  bye: ['regular.bye'],
} as const satisfies Record<string, readonly PlainKey[]>;
export type Word = keyof typeof WORDS;
/** s what they say stays to be read, and s between two remarks on how it goes */
const SAID = 3.4;
const HUSH = 11;

/** Whether you want them to come when you are alone, for as long as the page is open (the reload key turns it). */
export const company = { on: true };

/** Their name for a line on the screen; anybody else's as it is. */
export const nameOf = (name: string): string => (name === REGULAR ? t('play.regular') : name);

/** What net/avatars.ts draws them by. */
export interface Guest {
  x: number;
  y: number;
  z: number;
  /** The way their figure faces, and where they look (a camera's yaw; up +) */
  face: number;
  yaw: number;
  pitch: number;
  /** They stand still */
  still: boolean;
}

/** Where they belong while they play: the place, the way they face there, and what they look at (world); `way`: round what stands between. */
export interface Post {
  x: number;
  z: number;
  face: number;
  eyes: readonly [number, number, number];
}

type Mood = 'cheer' | 'clap' | 'shake';
/** m/s they walk; s they take over a cheer, applause, shaking their head; s between their pose at the game and the cheer */
const PACE = 1.5;
const LONG: Record<Mood, number> = { cheer: 3.6, clap: 3.4, shake: 1.5 };
const LETS_GO = 0.3;
/** s at most that what they throw or strike waits for them to get there: the server doesn't know how far they have come */
export const LATE = 2.5;
/** m from the game that they are there to be seen, and that they are gone again */
const NEAR = 22;
const FAR = 27;
/** The clips, by who they are */
const CLIPS = { cheer: ['cheerA', 'cheerB'], clap: ['applaudA', 'applaudC'] } as const;

const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const secs = (): number => performance.now() / 1000;

export class RegularFigure {
  readonly name: string;
  readonly at: Guest;
  /** At their post, ready to throw or strike */
  there = false;
  private shown = false;
  /** On the way to the game, by the ways round what stands there; and back */
  private coming = true;
  private readonly back: Ways;
  private walk = 0;
  private quiet = 0;
  private mood: { what: Mood; t: number; long: number } | null = null;
  /** You were near while they had nothing to do: they come from where they stand, not out of thin air */
  private idle = false;
  /** What they said last, how long ago (s), and how often of each */
  private word: { key: PlainKey; t: number } | null = null;
  private readonly told: Partial<Record<Word, number>> = {};
  private dances: Dances | null = null;
  private asked = false;
  private readonly steps = new Steps();
  private readonly body = new Body();
  private readonly glad: AtPlay = { yaw: 0, hands: [null, null], lean: [0, 0], twist: 0, feet: null, body: (figure, w) => this.lay(figure, w) };
  private gaze: [number, number] = [0, 0];

  /** `id`: the game's; (x, z): its middle; `ways`: how one walks up to it. */
  constructor(id: string, private readonly home: Home, private readonly floor: number, x: number, z: number, private readonly ways: Ways, private readonly deps: PlayDeps) {
    this.name = REGULAR + id;
    const [hx, hz, face] = home.at;
    this.at = { x: hx, y: floor, z: hz, face, yaw: face, pitch: 0, still: true };
    this.back = new Ways(x, z, Math.max(3.4, Math.hypot(hx - x, hz - z) + 0.8), (a, b) => deps.free(a, b, floor), [[hx, hz]]);
  }

  /** A few words. `good` and `miss` only now and then. */
  say(what: Word): void {
    if ((what === 'good' || what === 'miss') && this.word && this.word.t < HUSH) return;
    const n = (this.told[what] = (this.told[what] ?? -1) + 1);
    this.word = { key: WORDS[what][n % WORDS[what].length], t: 0 };
  }

  /** What they say now; '' for nothing. */
  get says(): string {
    return this.word && this.word.t < SAID ? t(this.word.key) : '';
  }

  /** Something to be glad about, or not; `long`: s they are at it. */
  react(what: Mood, long: number = LONG[what]): void {
    this.mood = { what, t: -LETS_GO, long };
    if (what === 'shake' || this.deps.low()) return;
    this.need();
  }

  /** The recordings, fetched the first time somebody has something to cheer about. */
  need(): void {
    if (this.asked || this.deps.low()) return;
    this.asked = true;
    Dances.load().then((d) => (this.dances = d), () => (this.asked = false));
  }

  /** What they do with their arms instead of playing: null while there is nothing of the kind; undefined on the way there. */
  get gesture(): AtPlay | null | undefined {
    const m = this.mood;
    if (!m || m.what === 'shake' || !this.dances) return null;
    return m.t < 0 || m.t > m.long - LETS_GO ? undefined : this.glad;
  }

  /** How far what was in their hands is out of them for it (0 to 1). */
  get free(): number {
    const m = this.mood;
    return m && this.gesture !== null ? Math.max(0, Math.min(1, (m.t + LETS_GO) / LETS_GO, (m.long - m.t) / LETS_GO)) : 0;
  }

  /**
   * One frame. `post`: where they belong in the game; null: not in it, they go back to where they were. `way`: the next step
   * from there to there, round the table; `near`: m from your eyes to the game.
   */
  update(dt: number, near: number, post: Post | null, way: (from: [number, number], to: [number, number]) => [number, number]): void {
    const a = this.at;
    if (this.word) this.word.t += dt;
    // On Low they are there for the game alone: a figure less in the room for whoever only has a look.
    const wanted = !!post || !this.deps.low() || (this.shown && Math.hypot(a.x - this.home.at[0], a.z - this.home.at[1]) > 0.1);
    if (!this.shown && near < NEAR && wanted) {
      this.shown = true;
      // Come upon in the middle of a game: at it already.
      const [x, z, face] = post && !this.idle ? [post.x, post.z, post.face] : this.home.at;
      Object.assign(a, { x, z, face, yaw: face, pitch: 0 });
      this.coming = !post || this.idle;
    } else if (this.shown && (near > FAR || !wanted)) this.gone();
    this.idle = !post && near < NEAR;
    if (near < 9 && (!post || this.idle)) this.back.update(dt);
    if (post) this.need(); // (there by the end of the game)
    if (!this.shown) return;
    const m = this.mood;
    if (m && (m.t += dt) > m.long) this.mood = null;

    // On foot: first by the ways there are round chairs and tables, then the last steps to the very place.
    let to: [number, number], left: number;
    if (post) {
      const afoot = this.coming ? this.ways.far(a.x, a.z) : 0;
      this.coming &&= afoot > 0.3 && afoot < Infinity;
      left = Math.hypot(post.x - a.x, post.z - a.z);
      to = (this.coming && this.ways.next(a.x, a.z)) || way([a.x, a.z], [post.x, post.z]);
      if (this.coming) left = Math.max(afoot, 0.5);
    } else {
      const [hx, hz] = this.home.at, afoot = this.back.far(a.x, a.z);
      this.coming = true;
      left = Math.hypot(hx - a.x, hz - a.z);
      to = (left > 0.3 && this.back.next(a.x, a.z)) || [hx, hz];
      // (in the first moments nobody knows a way yet: they wait for it, unless it is a step)
      if (left > 0.6 && afoot === Infinity) (to = [a.x, a.z]), (left = 0);
      else if (left > 0.3) left = Math.max(afoot, left);
    }
    // They stay where they are while they cheer.
    if (this.gesture !== null) left = 0;
    this.walk = left > 0.03 ? this.walk + dt : 0;
    const [dx, dz] = [to[0] - a.x, to[1] - a.z], l = Math.hypot(dx, dz);
    const go = left > 0.03 ? Math.min(l, Math.min(PACE + Math.max(0, Math.min(0.6, left - 1.6)), 0.25 + left * 3, 0.4 + this.walk * 3) * dt) : 0;
    if (l > 1e-4) (a.x += (dx / l) * go), (a.z += (dz / l) * go);
    a.still = left <= 0.03;
    const face = left > 0.4 && l > 1e-3 ? Math.atan2(-dx, -dz) : post ? post.face : this.home.at[2];
    a.face += turnTo(a.face, face) * (1 - Math.exp(-dt * (left > 0.4 ? 7 : 5)));
    this.there = !!post && left < 0.12 && Math.abs(turnTo(a.face, face)) < 0.25;

    // Their eyes: on what goes on there, or ahead as they walk; shaking their head at a bad one.
    const eyes = post?.eyes;
    let [gy, gp] = [0, 0];
    if (eyes) {
      gy = Math.max(-1.15, Math.min(1.15, turnTo(a.face, Math.atan2(a.x - eyes[0], a.z - eyes[2]))));
      gp = Math.max(-0.6, Math.min(0.3, Math.atan2(eyes[1] - (this.floor + 1.62), Math.hypot(eyes[0] - a.x, eyes[2] - a.z))));
      if (left > 0.4) (gy *= 0.35), (gp *= 0.5);
    }
    const k = 1 - Math.exp(-dt * 6);
    this.gaze[0] += (gy - this.gaze[0]) * k;
    this.gaze[1] += (gp - this.gaze[1]) * k;
    const no = m?.what === 'shake' && m.t > 0 ? Math.sin(m.t * 11) * 0.34 * Math.sin((Math.PI * m.t) / m.long) : 0;
    a.yaw = a.face + this.gaze[0] + no;
    a.pitch = this.gaze[1] - (m?.what === 'shake' && m.t > 0 ? 0.22 * Math.sin((Math.PI * m.t) / m.long) : 0);
    this.deps.guest?.(this.name, this.home.look, a);
    if (this.dances) this.cheers(dt);
  }

  private cheers(dt: number): void {
    this.steps.step(dt, 0.4);
    const m = this.mood;
    if (!m || m.what === 'shake') return void (this.quiet = 0);
    if (this.quiet++) return; // (begun already)
    const d = this.dances!, of = CLIPS[m.what];
    this.steps.to({ clip: d.clip(of[this.name.length % of.length]), flip: false, by: 'time', part: 0, from: 4, at: secs(), rate: 1, hands: null }, false);
  }

  private lay(figure: THREE.Object3D, w: number): void {
    const f = this.dances && this.steps.act && frameOf(figure);
    if (f) f.lay(this.steps.fit(this.dances!, f.rig, 0, secs(), this.body), w);
  }

  /** Nobody of the kind here now: a team game or Zombies is on, or the café is far off. */
  gone(): void {
    if (this.shown) this.deps.guest?.(this.name, this.home.look, null);
    this.shown = this.idle = false;
    this.mood = this.word = null;
  }
}
