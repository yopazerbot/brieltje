import * as THREE from 'three';
import { DRUMS_EDGE, type KickerPlace } from '../../shared/toyPlaces.mjs';
import { t } from '../i18n';
import { keyName } from '../keys';
import { key, type Control } from '../shortcuts';
import type { Note } from './bandNotes';
import { band } from './bandSound';
import { KIT, type Part } from './bandSynth';
import { clamp, Corner, secs, turnTo } from './corner';
import { audience } from './crowd';
import { DrumLook, inKit } from './drumLook';
import { Drummer, KIT_AT, STOOL, STRUCK, struckOf, type Struck } from './drumPose';
import type { AtPlay, ToyInput } from './held';
import type { PlayDeps } from './play';

/**
 * The drums on the stage of the Sparrenhof's party hall (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the
 * game for people to interact with"): sit down on the stool, take the sticks and play. You strike what you look at; the
 * snare, the bass drum, the hats and the cymbals have keys of their own, so that a whole rhythm can be played without
 * looking round. No goal and no right or wrong: but keep a beat for a few seconds and the people in the café clap along
 * for as long as you hold it (toys/crowd.ts), and applaud when you stop.
 *
 * Everyone near hears it and sees who plays (toys/corner.ts). The sounds are toys/bandSynth.ts, the hands toys/drumPose.ts,
 * the cymbals that rock toys/drumLook.ts.
 */

/** Your eyes on the stool (the kit's plan), a little high for a view of all of it; how far round you may look, up and down (rad) */
const EYE = [0.02, 1.6, 0.4] as const;
const AROUND = 1.35;
const UP = 0.4;
const DOWN = -1.2;
const OUT = [[1.2, 0.3], [1.2, -0.5], [-0.9, -1], [0.2, -1.05], [1, -1.05]] as const;
/** s a key is held before it becomes a roll; blows a second in one */
const HOLD = 0.27;
const ROLL = 8.5;
/** s between two blows on the same drum at least */
const AGAIN = 0.045;
/** How heavy a part of the kit weighs in the beat */
const WEIGHT: Partial<Record<Part, number>> = { bass: 1.25, snare: 1.15, hat: 0.6, open: 0.7, ride: 0.7, pedal: 0.4 };
const KEEP = 'briel.drums';

export class DrumCorner extends Corner<DrumLook> {
  /** What you look at */
  private pick: Struck = 'snare';
  private readonly was = { fire: false, aim: false, x: 0, y: 0 };
  private held = { fire: 0, aim: 0 };
  private readonly lastOf = new Map<Part, number>();
  private lastBlow = 0;
  /** The keys for the hats and the cymbals have been used */
  private sides = 0;
  /** The hats: open (0 to 1) */
  private hats = 0;
  private open = false;
  private readonly drummer = new Drummer();
  /** Beats they clapped along with you: now, and at most ever */
  private beats = 0;
  private best = 0;

  constructor(b: KickerPlace, deps: PlayDeps) {
    super(b, deps, {
      kind: 'drums', half: [DRUMS_EDGE[0] + 0.3, DRUMS_EDGE[1] + 0.13], at: STOOL, by: [0.02, 0.68], out: OUT,
      eye: EYE, fov: 72, tilt: -0.78, close: 1.1, most: [24, 14], lamps: [1, 2], tall: 1.36, takes: inKit, reach: 1,
    });
    try {
      const kept = Number(localStorage.getItem(KEEP) ?? 0);
      if (Number.isInteger(kept) && kept > 0 && kept < 1e5) this.best = kept;
    } catch {} // private window: as for someone new
  }

  ready(): void {
    band.kit();
  }

  protected build(mesh: THREE.Mesh, to: THREE.Matrix4): DrumLook | null {
    return DrumLook.on(mesh, to);
  }

  protected override placed(look: DrumLook): void {
    for (const s of look.sticks) this.deps.group.add(s);
    look.rest(this.root.matrixWorld);
  }

  protected begin(mine: boolean): void {
    band.kit();
    if (!mine) return;
    this.sides = this.beats = 0;
    this.was.fire = this.was.aim = true; // the key that brought you here is no blow
    this.held = { fire: -9, aim: -9 };
  }

  protected rest(): void {
    this.look?.rest(this.root.matrixWorld);
  }

  protected override stops(): void {
    this.keep();
    super.stops();
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  protected looks(yaw: number, pitch: number, _dt: number, seated: boolean): [number, number] {
    const at = this.b.yaw + clamp(turnTo(this.b.yaw, yaw), -AROUND, AROUND);
    const up = clamp(pitch, DOWN, UP);
    if (seated && !this.there) this.was.fire = this.was.aim = true;
    if (seated) this.aim(at, up);
    return [at, up];
  }

  /** What you look at: the drum nearest the middle of your view, for its size. */
  private aim(yaw: number, pitch: number): void {
    const way = _d.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).transformDirection(this.inv);
    let least = Infinity;
    let best = this.pick;
    for (const s of STRUCK) {
      const k = KIT_AT[s];
      _v.set(k.mid[0] - EYE[0], k.mid[1] - k.rim * 0.6 - EYE[1], k.mid[2] - EYE[2]);
      const far = _v.length();
      const off = _v.angleTo(way) - 0.85 * Math.atan(k.r / far) - (s === this.pick ? 0.03 : 0);
      if (off < least) [least, best] = [off, s];
    }
    this.pick = best;
    this.drummer.looks(best);
    this.look?.round(best);
  }

  /** Your keys: what you look at, the snare, the bass drum, and the four round the walking hand. */
  protected keys(input: ToyInput, dt: number): void {
    const { was, held } = this;
    // Pressed: a blow, harder after a rest. Held on: a roll.
    const press = (id: 'fire' | 'aim', on: boolean, part: Part, hard: number): void => {
      if (on && !was[id]) {
        held[id] = 0;
        this.strike(part, hard + (secs() - this.lastBlow > 0.6 ? 0.1 : 0) + (Math.random() - 0.5) * 0.1);
      } else if (on) {
        held[id] += dt;
        if (held[id] >= HOLD) {
          held[id] -= 1 / ROLL;
          this.strike(part, 0.5 + Math.random() * 0.14);
        }
      } else held[id] = 0;
      was[id] = on;
    };
    const down = input.downHeld;
    if (this.open !== down) {
      this.open = down;
      if (!down && this.hats > 0.5) this.strike('pedal', 0.5);
    }
    const hat = (p: Struck): Part => (p === 'hat' && down ? 'open' : p);
    press('fire', input.fireHeld, hat(this.pick), 0.76);
    press('aim', input.aimHeld, 'snare', 0.8);
    if (input.jumpPressed) this.strike('bass', 0.86 + (Math.random() - 0.5) * 0.08);
    // The walking keys: each once as it goes down.
    const [x, y] = [Math.abs(input.moveX) > 0.5 ? Math.sign(input.moveX) : 0, Math.abs(input.moveY) > 0.5 ? Math.sign(input.moveY) : 0];
    const side = (part: Struck, hard: number): void => {
      this.sides++;
      this.strike(hat(part), hard + (Math.random() - 0.5) * 0.1);
    };
    if (x && x !== was.x) side(x < 0 ? 'hat' : 'ride', x < 0 ? 0.68 : 0.72);
    if (y && y !== was.y) side(y > 0 ? 'crash' : 'floor', 0.8);
    [was.x, was.y] = [x, y];
  }

  /** You strike `part`. */
  private strike(part: Part, hard: number): void {
    const now = secs();
    if (now - (this.lastOf.get(part) ?? -9) < AGAIN || !this.allowed()) return;
    this.lastOf.set(part, now);
    this.lastBlow = now;
    this.hit(part, hard, 0);
    this.lands(part, hard, now);
    this.told(KIT.indexOf(part), hard, now);
  }

  /** The line: at first what the keys do, then how long you have held the beat. */
  line(control: Control): string {
    if (!this.playing) return '';
    const k = control === 'kbm';
    if (this.beats >= 4) return t(this.beats >= this.best ? 'drums.clapBest' : 'drums.clap', { n: this.beats, best: this.best });
    const names = { shoot: key('shoot', control), aim: key('aim', control), jump: key('jump', control), down: key('down', control), use: key('use', control) };
    if (this.struck < 8 || this.since < 12) return t('drums.how', names);
    if (this.sides < 4 && this.since < 34) {
      return t(k ? 'drums.how2.kbm' : 'drums.how2.stick', { ...names, hat: keyName('KeyA'), ride: keyName('KeyD'), crash: keyName('KeyW'), floor: keyName('KeyS') });
    }
    return t('drums.beat', { use: names.use });
  }

  // ---- What is heard and what moves -----------------------------------------------------------------------------

  protected sounds(n: Note, when: number): void {
    this.hit(KIT[n.which], n.hard, when);
  }

  protected falls(n: Note): void {
    this.lands(KIT[n.which], n.hard, n.at);
  }

  /** A blow is heard, `when` s from now. */
  private hit(part: Part, hard: number, when: number): void {
    const s = struckOf(part);
    const [x, y, z] = s ? KIT_AT[s].mid : part === 'bass' ? [0, 0.3, -0.05] : KIT_AT.hat.mid;
    const at = _v.set(x, y, z).applyMatrix4(this.root.matrixWorld);
    band.hit(part, hard, { x: at.x, y: at.y, z: at.z }, this.clockAt(when));
  }

  /** And falls, at `at`: the cymbal, the hands, the beat. */
  private lands(part: Part, hard: number, at: number): void {
    this.struck++;
    this.drummer.hit(part, hard);
    this.look?.struck(part, hard);
    if (part === 'open') this.hats = 1;
    if (part === 'pedal' || part === 'hat') this.hats = 0;
    audience.hit(this, at, (WEIGHT[part] ?? 0.9) * hard);
  }

  /** The longest they ever clapped along with you. */
  private keep(): void {
    if (this.beats <= this.best) return;
    this.best = this.beats;
    try {
      localStorage.setItem(KEEP, String(this.best));
    } catch {} // private window: only for now
  }

  protected get busy(): boolean {
    return this.drummer.at >= 0.05;
  }

  protected figure(dt: number, there: boolean): AtPlay {
    this.sway[1] = -0.012 * this.drummer.nod;
    return this.drummer.step(dt, this.root.matrixWorld, this.b.yaw, there, this.ours ? this.look?.sticks ?? null : null);
  }

  protected frame(dt: number, _now: number, show: boolean): void {
    if (this.playing) {
      if (audience.beats < this.beats) this.keep();
      this.beats = audience.beats;
    }
    const { look } = this;
    if (!look) return;
    if (!this.on || !this.there) look.round(null);
    if (!this.who || this.going) look.rest(this.root.matrixWorld);
    for (const s of look.sticks) s.visible = show;
    if (!show) return;
    look.hats(Math.max(this.hats, this.open && this.on ? 0.7 : 0));
    if (this.on && !this.open) this.hats = 0;
    look.step(dt);
  }
}

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
