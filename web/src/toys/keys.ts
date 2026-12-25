import * as THREE from 'three';
import { KEYS_EDGE, type KickerPlace } from '../../shared/toyPlaces.mjs';
import { t } from '../i18n';
import { keyName } from '../keys';
import { key, type Control } from '../shortcuts';
import { dayNow, seasonOn } from '../world/season';
import type { Note } from './bandNotes';
import { band, type Key } from './bandSound';
import { VOICES } from './bandSynth';
import { clamp, Corner, secs, turnTo } from './corner';
import { audience } from './crowd';
import type { AtPlay, ToyInput } from './held';
import { inKeys, KeyLook } from './keyLook';
import { blackBy, HIGH, keyAt, LOW, Pianist, STAND, whiteAt, WIDE } from './keyPose';
import type { PlayDeps } from './play';
import { CHORDS, Follow, ROW, TUNES, type Chord } from './tunes';

/**
 * The keyboard on the stage of the Sparrenhof's party hall (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the
 * game for people to interact with"): stand behind it and play. The number row plays ten white keys, the mouse or the right
 * stick moves your hand along all of them and the shoot key plays the one it is over; the walking keys are chords for the
 * left hand. A soft light goes ahead to the next key of a tune that everybody knows (toys/tunes.ts): it waits for you, the
 * left hand joins in by itself, and whoever would rather play something else is left to it.
 *
 * Everyone near hears it and sees who plays (toys/corner.ts). The sounds are toys/bandSynth.ts, the hands toys/keyPose.ts,
 * the keys that go down toys/keyLook.ts.
 */

/** Your eyes behind it; how far up and down you may look (rad) */
const EYE = [0, 1.54, 0.36] as const;
const UP = 0.35;
const DOWN = -1.3;
/** m your hand goes along the keys for a rad that you look round; the view goes along with it this much, and turns to it (rad a m) */
const ALONG = 0.36;
const WITH = 0.15;
const TURNS = 0.22;
/** A key this near the next one of the tune (in keys) does for that one; s of a still hand before it goes there by itself */
const NEAR = 0.9;
const STILL = 0.35;
/** s between two keys when you slide along them */
const SLIDE = 0.055;
/** How hard a key goes down, a chord, and the left hand that joins in by itself; s that one holds a chord after the last note */
const HARD = 0.72;
const CHORD = 0.5;
const SOFT = 0.34;
const HOLDS = 2.2;
/** s without chords of your own before it joins in again */
const OWN = 4;
/** s a key of somebody else's stays down at most: whatever was lost on the way */
const LONGEST = 8;
/** s the line says what a sound is called, and that a tune is done; the next one begins after that */
const NAMED = 2;
const DONE = 4;
/** Two sounds each: down, and up again */
const COST = 2;
const KEEP = 'briel.tunes';
/** The walking keys' chords: to the left, ahead, to the right, back */
const SIDES: readonly (readonly [number, number, Chord])[] = [[-1, 0, 'C'], [0, 1, 'F'], [1, 0, 'G'], [0, -1, 'Am']];

export class KeyCorner extends Corner<KeyLook> {
  private readonly pianist = new Pianist();
  private readonly at: { x: number; y: number; z: number };
  /** What holds which key down: a number key, the shoot key, a finger of the left hand */
  private readonly down = new Map<string, { n: number; key: Key | null }>();
  private readonly theirs = new Map<number, { key: Key | null; at: number }>();
  /** The sound chosen (VOICES), yours or theirs */
  private voice = 0;
  private named = -9;
  /** Where your hand is along the keys (m); s it has been still; moved by you, not by a number key */
  private hand = 0;
  private still = 0;
  private steers = true;
  private slid = -9;
  private yaw = NaN;
  private readonly was = { fire: false, aim: false, down: false };
  /** The left hand: the chord of the walking keys, those held, and when it last was yours; when one that joined in ends */
  private chord: Chord | null = null;
  private sides: Chord[] = [];
  private own = -9;
  private till = 0;
  private follow = new Follow(false);
  /** When a tune was done (s at it) */
  private done = -9;
  /** The tunes you know, a bit each (TUNES) */
  private known = 0;
  private marks = false;

  constructor(b: KickerPlace, deps: PlayDeps) {
    super(b, deps, {
      kind: 'keys', half: [KEYS_EDGE[0] + 0.3, KEYS_EDGE[1] + 0.13], at: STAND, by: STAND,
      out: [STAND, [STAND[0], 0.66], [-0.1, -0.75], [-0.6, -0.75], [0.5, -0.75], [0.95, 0.4], [-1, 0.4]],
      eye: EYE, fov: 49, tilt: -1.1, close: 1, most: [30, 28], lamps: [2, 3], tall: 1.74, takes: inKeys, reach: 0.7,
    });
    const at = new THREE.Vector3(0, 0.88, 0).applyMatrix4(this.root.matrixWorld);
    this.at = { x: at.x, y: at.y, z: at.z };
    try {
      const kept = Number(localStorage.getItem(KEEP) ?? 0);
      if (Number.isInteger(kept) && kept > 0) this.known = kept & (2 ** TUNES.length - 1);
    } catch {} // private window: as for someone new
  }

  ready(): void {
    band.voice(VOICES[this.voice]);
  }

  protected build(mesh: THREE.Mesh, to: THREE.Matrix4): KeyLook | null {
    return KeyLook.on(mesh, to);
  }

  protected begin(mine: boolean): void {
    this.ready();
    if (!mine) return;
    // Round Christmas that one first; else the first one you don't know yet.
    const winter = seasonOn(dayNow()).christmas;
    const list = new Follow(winter).list;
    this.follow = new Follow(winter, (list.find((s) => !(this.known & (1 << TUNES.indexOf(s)))) ?? list[0]).id);
    this.hand = keyAt(this.follow.next ?? 60);
    this.pianist.over(whiteAt(this.hand));
    this.steers = true;
    this.still = 0;
    this.yaw = NaN;
    this.done = this.named = this.own = -9;
    this.chord = null;
    this.sides = [];
    this.was.fire = this.was.aim = this.was.down = true; // the key that brought you here is none of these
  }

  protected rest(): void {
    for (const id of [...this.down.keys()]) this.up(id);
    for (const k of this.theirs.values()) band.release(k.key);
    this.theirs.clear();
    this.till = 0;
    this.pianist.clear();
    this.look?.rest();
    this.look?.show(null, null, false);
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  /** Looking round moves your hand along the keys; you look down at them, or up into the hall. */
  protected looks(yaw: number, pitch: number, dt: number, seated: boolean): [number, number] {
    const by = seated && !Number.isNaN(this.yaw) ? turnTo(this.yaw, yaw) : 0;
    if (Math.abs(by) > 1e-4) {
      this.hand = clamp(this.hand - by * ALONG, keyAt(LOW), keyAt(HIGH));
      this.still = 0;
      this.steers = true;
    } else this.still += dt;
    // Left alone, it goes to the next key of the tune, unless you have something else in mind.
    const { next } = this.follow;
    if (seated && next !== null && this.follow.along && this.still > STILL && !this.down.has('fire')) this.hand += (keyAt(next) - this.hand) * (1 - Math.exp(-dt * 12));
    this.sway[0] += (this.hand * WITH - this.sway[0]) * (1 - Math.exp(-dt * 4));
    if (seated || this.since > 0) this.yaw = this.b.yaw - (this.sway[0] / WITH) * TURNS;
    else return [yaw, clamp(pitch, DOWN, UP)];
    // From how you came to it, gently.
    const k = Math.min(1, this.since / 0.6);
    this.yaw = this.since < 0.6 ? yaw + turnTo(yaw, this.yaw) * k : this.yaw;
    return [this.yaw, clamp(pitch, DOWN, UP)];
  }

  protected keys(input: ToyInput, dt: number): void {
    const { was } = this;
    const now = secs();
    // The number row: 1 to 9 and 0, each for as long as it is held.
    for (let i = 0; i < ROW.length; i++) {
      const bit = 1 << (i + 1) % 10;
      const id = `n${i}`;
      if (input.digitsPressed & bit) {
        this.steers = false;
        this.hand = keyAt(ROW[i]);
        this.still = 0;
        this.play(id, ROW[i]);
      } else if (!(input.digits & bit) && this.down.has(id)) this.up(id);
    }
    // The key under your hand; held and moved on, you slide along them. The black one beside it with the aim key.
    const under = whiteAt(this.hand);
    if (input.fireHeld && !was.fire) {
      this.steers = true;
      this.slid = now;
      this.play('fire', this.towards(under));
    } else if (!input.fireHeld && was.fire) this.up('fire');
    else if (input.fireHeld && this.down.get('fire') && this.down.get('fire')!.n !== under && this.still < 0.1 && now - this.slid > SLIDE) {
      this.slid = now;
      this.play('fire', under);
    }
    if (input.aimHeld && !was.aim) this.play('aim', blackBy(under));
    else if (!input.aimHeld && was.aim) this.up('aim');
    was.fire = input.fireHeld;
    was.aim = input.aimHeld;
    // The walking keys: a chord for as long as one is held, the last one pressed first.
    const want = SIDES.filter(([x, y]) => (x ? input.moveX * x : input.moveY * y) > 0.5).map((s) => s[2]);
    const fresh = want.find((c) => !this.sides.includes(c));
    const chord = fresh ?? (this.chord && want.includes(this.chord) ? this.chord : want[0] ?? null);
    this.sides = want;
    if (chord) this.own = now;
    if (chord !== this.chord) {
      this.chord = chord;
      this.left(chord, CHORD, 0);
    }
    if (input.jumpPressed) {
      this.voice = (this.voice + 1) % 4;
      this.named = this.since;
      this.ready();
      this.told(this.voice, 1, now);
    }
    if (input.downHeld && !was.down) {
      this.follow.begin(true);
      this.done = -9;
      this.named = this.since - NAMED;
    }
    was.down = input.downHeld;
    this.follow.step(dt);
    if (this.steers) this.pianist.over(under);
    if (this.done > 0 && this.since - this.done > DONE) {
      this.done = -9;
      this.follow.begin(true);
    }
  }

  /** The next key of the tune when `n` is as good as that one. */
  private towards(n: number): number {
    const { next } = this.follow;
    return next !== null && this.follow.along && Math.abs(keyAt(next) - this.hand) < NEAR * WIDE ? next : n;
  }

  /** A key of the melody, and what it does for the tune. */
  private play(id: string, n: number): void {
    if (!this.press(id, n, HARD + (Math.random() - 0.5) * 0.1)) return;
    const { follow } = this;
    const step = follow.played(n);
    if (!step) return;
    const now = secs();
    if (step.chord && now - this.own > OWN) this.left(step.chord, SOFT, now + HOLDS);
    else if (this.till) this.till = now + HOLDS;
    if (follow.next === n) this.look?.again();
    if (follow.left) return;
    // All of it: applause.
    this.done = this.since;
    this.known |= 1 << TUNES.indexOf(follow.tune);
    audience.applaud(true);
    try {
      localStorage.setItem(KEEP, String(this.known));
    } catch {} // private window: only for now
  }

  /** The left hand: `chord` down, what it had before up; by itself it lets go at `till` (s; 0: when you do). */
  private left(chord: Chord | null, hard: number, till: number): void {
    for (const id of ['l0', 'l1', 'l2']) this.up(id);
    this.till = 0;
    if (!chord) return;
    this.till = till;
    CHORDS[chord].forEach((n, i) => this.press(`l${i}`, n, hard));
  }

  private press(id: string, n: number, hard: number): boolean {
    this.up(id);
    if (!this.allowed(COST)) return false;
    for (const [other, k] of this.down) if (k.n === n) this.up(other); // struck again by another finger
    const now = secs();
    const voice = VOICES[this.voice];
    this.down.set(id, { n, key: band.press(band.has(voice, n) ? voice : VOICES[0], n, hard, this.at) });
    this.lands(n, hard, now);
    this.told(n, hard, now);
    return true;
  }

  private up(id: string): void {
    const k = this.down.get(id);
    if (!k) return;
    this.down.delete(id);
    band.release(k.key);
    this.lands(k.n, 0, 0);
    this.told(k.n, 0, secs());
  }

  /** The line: what the keys do, how far the tune is, what was chosen. */
  line(control: Control): string {
    this.marks = control === 'kbm';
    if (!this.playing) return '';
    const { follow, since } = this;
    const k = control === 'kbm';
    const tune = t(`tune.${follow.tune.id}`);
    const names = { shoot: key('shoot', control), jump: key('jump', control), down: key('down', control), use: key('use', control), tune };
    if (since - this.named < NAMED) return t('keys.voice', { voice: t(`voice.${VOICES[this.voice] as 'piano'}`) });
    if (this.done > 0) {
      const of = follow.list.length;
      return t('keys.done', { tune, n: follow.list.filter((s) => this.known & (1 << TUNES.indexOf(s))).length, of });
    }
    if (follow.next !== null && follow.at) return t('keys.tune', { tune, n: follow.left });
    if (follow.next !== null && this.struck < 12) return t(k ? 'keys.how.kbm' : 'keys.how.stick', names);
    const chords = [keyName('KeyA'), keyName('KeyW'), keyName('KeyD'), keyName('KeyS')].join(' ');
    if (follow.next !== null) return t(k ? 'keys.next.kbm' : 'keys.next.stick', { ...names, chords });
    return t(k ? 'keys.free.kbm' : 'keys.free.stick', { ...names, chords });
  }

  // ---- What is heard and what moves -----------------------------------------------------------------------------

  protected override state(s: Record<string, unknown>): void {
    if (Number.isInteger(s.v) && (s.v as number) >= 0 && (s.v as number) < 4) this.voice = s.v as number;
  }

  protected sounds(n: Note, when: number): void {
    if (n.which < LOW) {
      this.voice = n.which;
      this.ready();
      return;
    }
    const was = this.theirs.get(n.which);
    if (was) band.release(was.key, this.clockAt(when));
    this.theirs.delete(n.which);
    if (!n.hard) return;
    const voice = VOICES[this.voice];
    this.theirs.set(n.which, { key: band.press(band.has(voice, n.which) ? voice : VOICES[0], n.which, n.hard, this.at, this.clockAt(when)), at: n.at });
  }

  protected falls(n: Note): void {
    if (n.which >= LOW) this.lands(n.which, n.hard, n.at);
  }

  /** Key `n` goes down, or up (`hard` 0): the key, the hand, the beat. */
  private lands(n: number, hard: number, at: number): void {
    this.look?.key(n, hard > 0);
    if (!hard) return this.pianist.release(n);
    this.struck++;
    this.pianist.press(n, hard);
    audience.hit(this, at, (n < 58 ? 0.45 : 1) * hard);
  }

  protected get busy(): boolean {
    return this.pianist.at >= 0.05;
  }

  protected figure(dt: number, there: boolean): AtPlay {
    this.sway[1] = -0.008 * this.pianist.nod;
    return this.pianist.step(dt, this.root.matrixWorld, this.b.yaw, there);
  }

  protected frame(dt: number, now: number, show: boolean): void {
    if (this.till && now > this.till) this.left(null, 0, 0);
    for (const [n, k] of this.theirs) {
      if (now - k.at < LONGEST) continue;
      band.release(k.key);
      this.theirs.delete(n);
      this.lands(n, 0, 0);
    }
    const { look } = this;
    if (!look || !show) return;
    const at = this.playing && this.there;
    look.show(at ? this.follow.next : null, at && this.steers ? whiteAt(this.hand) : null, at && this.marks);
    look.step(dt);
  }
}
