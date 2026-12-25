import * as THREE from 'three';
import { DRUMS_EDGE, type KickerPlace } from '../../shared/toyPlaces.mjs';
import { t } from '../i18n';
import { keyName } from '../keys';
import { key, type Control } from '../shortcuts';
import { Hears, Sends } from './bandNotes';
import { band } from './bandSound';
import { KIT, type Part } from './bandSynth';
import { DrumLook, inKit } from './drumLook';
import { Drummer, KIT_AT, STOOL, STRUCK, struckOf, type Struck } from './drumPose';
import { Crowd } from './crowd';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import { Room } from './own';
import type { Film, PlayDeps, Table } from './play';
import { Pulse } from './pulse';
import type { Round } from './round';
import { hearsFrom, PEOPLE, Way } from './stage';

/**
 * The drums on the stage of the Sparrenhof's party hall (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the
 * game for people to interact with"): sit down on the stool, take the sticks and play. You strike what you look at; the
 * snare, the bass drum, the hats and the cymbals have keys of their own, so that a whole rhythm can be played without
 * looking round. No goal and no right or wrong: but keep a beat for a few seconds and the people in the café clap along
 * for as long as you hold it (toys/pulse.ts), and applaud when you stop.
 *
 * Everyone near hears it and sees who plays. Alone nothing leaves the page; together it sends which drum, how hard and
 * when (shared/band.mjs, toys/bandNotes.ts), and the server checks that you sit there (server/toyTables.mjs). The sounds
 * are toys/bandSynth.ts, the hands toys/drumPose.ts, the cymbals that rock toys/drumLook.ts.
 */

/** The camera: from your own eyes on the stool (the kit's plan), a little high for a view of all of it; degrees on a wide screen; how you look to begin with, and how far round you may (rad) */
const EYE = [0.02, 1.6, 0.4] as const;
const FOV = 72;
const TILT = -0.78;
const AROUND = 1.35;
const UP = 0.4;
const DOWN = -1.2;
/** m before the stool from where the view goes there; where you step in to it, and come out again (on the kit's plan) */
const STEPS = 0.5;
/** m from there within which the view, on its way, would go through your own back */
const CLOSE = 1.1;
const STEP_IN = [0.02, 0.68] as const;
const OUT = [[1.2, 0.3], [1.2, -0.5], [-0.9, -1], [0.2, -1.05], [1, -1.05]] as const;
/** s a key is held before it becomes a roll; blows a second in one */
const HOLD = 0.27;
const ROLL = 8.5;
/** s between two blows on the same drum at least; blows a second, and at once, that a page plays and sends (server/toyTables.mjs takes as many) */
const AGAIN = 0.045;
const MOST = 24;
const ONCE = 14;
/** How heavy a part of the kit weighs in the beat */
const WEIGHT: Partial<Record<Part, number>> = { bass: 1.25, snare: 1.15, hat: 0.6, open: 0.7, ride: 0.7, pedal: 0.4 };
/** m from which our own parts take the café's place, and from which those will do again; m from which you no longer hear who plays (server/toyTables.mjs HEAR) */
const OURS = [13, 16] as const;
const GONE = 29;
/** People who clap along at first and at most, and the beats it takes for one more */
const CLAPS = [3, 9, 6] as const;
/** Blows before you are applauded; and beats they clapped along for a longer one */
const APPLAUD = 24;
const LONG = 24;
const KEEP = 'briel.drums';

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const secs = (): number => performance.now() / 1000;

export class DrumCorner implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: FOV, w: 0 };
  /** Who has the stool */
  private who: string | null = null;
  private name = '';
  private local = false;
  private asked = 0;
  /** On the way out */
  private going = false;
  private readonly way: Way;
  /** Where you are */
  private readonly here: [number, number] = [0, 0];
  private there = false;
  private since = 0;
  /** s since the page last moved you */
  private idle = 0;
  /** What you look at */
  private pick: Struck = 'snare';
  private readonly was = { fire: false, aim: false, down: false, x: 0, y: 0 };
  private held = { fire: 0, aim: 0 };
  private bucket: number = ONCE;
  private readonly lastOf = new Map<Part, number>();
  private struck = 0;
  private lastBlow = 0;
  /** The keys for the hats and the cymbals have been used */
  private keys = 0;
  /** The hats: open (0 to 1) */
  private hats = 0;
  private open = false;
  private readonly drummer = new Drummer();
  private readonly pulse = new Pulse();
  private readonly crowd: Crowd;
  private clapped = -9;
  /** Beats they have clapped along: now, at most this time, and at most ever */
  private beats = 0;
  private long = 0;
  private best = 0;
  private readonly sends = new Sends();
  private readonly hears = new Hears();
  /** Beside the page's clock, the sound's */
  private lag = NaN;

  private readonly root = new THREE.Group();
  private readonly inv = new THREE.Matrix4();
  private readonly room: Room;
  private look: DrumLook | null = null;
  private lookOf: THREE.Material | null = null;
  private making: DrumLook | null = null;
  private ours = false;
  private looked = -9;
  private clock = 0;
  /** Where the view is now */
  private readonly eye = new THREE.Vector3();
  private gone = false;

  constructor(private readonly b: KickerPlace, private readonly deps: PlayDeps) {
    const round: Round = { x: b.x, z: b.z, yaw: b.yaw, half: [DRUMS_EDGE[0] + 0.3, DRUMS_EDGE[1] + 0.13] };
    this.way = new Way(round, STOOL, STEP_IN);
    this.root.position.set(b.x, b.floor, b.z);
    this.root.rotation.y = b.yaw;
    this.root.visible = false;
    this.root.updateMatrixWorld(true);
    this.inv.copy(this.root.matrixWorld).invert();
    this.room = new Room(this.root, 1, inKit);
    this.crowd = new Crowd(PEOPLE.map(([x, z]) => new THREE.Vector3(x, 1.15, z).applyMatrix4(this.root.matrixWorld)));
    deps.group.add(this.root);
    band.come();
    try {
      const kept = Number(localStorage.getItem(KEEP) ?? 0);
      if (Number.isInteger(kept) && kept > 0 && kept < 1e5) this.best = kept;
    } catch {} // private window: as for someone new
  }

  // ---- Who plays ------------------------------------------------------------------------------------------------

  offer(): 'play' | 'join' | 'full' {
    return this.deps.together() && this.who && this.who !== this.deps.me() ? 'full' : 'play';
  }

  join(): void {
    this.name = this.deps.me() || 'you';
    this.local = !this.deps.together();
    this.on = true;
    this.going = this.there = false;
    this.asked = this.since = this.idle = this.struck = this.keys = this.beats = this.long = 0;
    this.film.w = 0;
    this.was.fire = this.was.aim = true; // the key that brought you here is no blow
    this.held = { fire: -9, aim: -9 };
    this.way.begin();
    this.pulse.clear();
    this.sends.clear();
    if (this.local) this.who = this.name;
    else this.deps.send({ t: 'toy', at: this.b.id, do: 'join' });
  }

  /** You get up: the stool is free at once, and you walk out from behind the drums. */
  leave(): void {
    if (!this.on || this.going) return;
    this.going = true;
    this.there = false;
    this.way.leave(...this.here, OUT, (x, z) => this.deps.free(x, z, this.b.floor));
    if (this.local || this.who === this.name) this.who = null;
    if (!this.local) this.deps.send({ t: 'toy', at: this.b.id, do: 'leave' });
    this.thanks();
    this.look?.rest(this.root.matrixWorld);
  }

  hear(m: Record<string, unknown>): void {
    if (this.local) return;
    const e = m.e;
    if (Array.isArray(e) && typeof e[0] === 'string') {
      if (e[0] !== this.who || (this.on && e[0] === this.name)) return;
      this.hears.hear(e[1], 'drums');
      return;
    }
    const p = (m.s as { p?: unknown } | null | undefined)?.p;
    if (!Array.isArray(p)) return;
    const who = Array.isArray(p[0]) && typeof p[0][0] === 'string' ? p[0][0] : null;
    if (who === this.who) return;
    this.hears.clear();
    if (this.who && !this.on) {
      this.thanks();
      this.look?.rest(this.root.matrixWorld);
    }
    this.who = who;
    if (this.on) return;
    this.pulse.clear();
    this.struck = this.beats = this.long = 0;
    if (who) band.kit();
  }

  /** Whoever played stops: the people applaud. */
  private thanks(): void {
    if (this.on) this.keep();
    if (this.struck >= APPLAUD) this.crowd.applaud(this.long > LONG ? 9 : 5, this.long > LONG ? 3.6 : 2.2);
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  step(p: Rider, dt: number, input: ToyInput): Held {
    const { b } = this;
    this.idle = 0;
    this.asked += dt;
    this.here[0] = p.x;
    this.here[1] = p.z;
    // Not let in (someone was quicker), put off the stool, or together no more: you are free again.
    if (!this.going && ((this.who !== this.name && this.asked > (this.who ? 0.3 : 2.5)) || this.local === this.deps.together())) this.leave();
    const step = this.way.step(dt, p.x, p.z);
    const { x, z, left } = step;
    if (this.going && left < 0.05) this.on = false;
    const seated = !this.going && this.who === this.name && left < 0.04;
    if (seated && !this.there) this.was.fire = this.was.aim = true;
    this.there = seated;

    // Your view goes to the drums as you sit down, then it is yours again, as far as a neck turns.
    let [yaw, pitch] = [p.yaw, p.pitch];
    if (!this.going) {
      if (this.since < 0.6) {
        const k = 1 - Math.exp(-dt * 6);
        yaw += turnTo(yaw, b.yaw) * k;
        pitch += (TILT - pitch) * k;
      }
      yaw = b.yaw + clamp(turnTo(b.yaw, yaw), -AROUND, AROUND);
      pitch = clamp(pitch, DOWN, UP);
    } else pitch += (-0.05 - pitch) * (1 - Math.exp(-dt * 5));
    if (seated) {
      this.since += dt;
      this.aim(yaw, pitch);
      this.keysOf(input, dt);
    }
    const going = left > 0.05;
    const pose = this.drummer.step(dt, this.root.matrixWorld, b.yaw, seated, this.ours ? this.look?.sticks ?? null : null);
    if (going) pose.yaw = Math.atan2(p.x - x, p.z - z);
    this.mine = this.on ? pose : null;
    this.camera(dt, yaw, pitch, left);
    // Your own eyes: the head is not in the way, and on the way there nothing of you is.
    pose.hidden = this.going ? this.film.w > 0.5 && 'head' : this.film.w > 0.98 ? 'head' : this.film.w > 0 && this.eye.distanceTo(this.film.p) < CLOSE;
    return {
      x, z, feet: p.feet + (b.floor - p.feet) * (1 - Math.exp(-dt * 9)), vx: dt > 0 ? (x - p.x) / dt : 0, vy: 0, vz: dt > 0 ? (z - p.z) / dt : 0,
      eye: [0, 1.65, 0], mat: 'pave', turn: turnTo(p.yaw, yaw), nod: pitch - p.pitch, done: !this.on,
    };
  }

  /** From your own eyes on the stool. */
  private camera(dt: number, yaw: number, pitch: number, left: number): void {
    const f = this.film;
    f.w = this.going ? Math.max(0, f.w - dt / 0.5) : left < STEPS ? Math.min(1, f.w + dt / 0.65) : f.w;
    f.p.set(EYE[0], EYE[1] - 0.012 * this.drummer.nod, EYE[2]).applyMatrix4(this.root.matrixWorld);
    f.q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
    const wide = Math.max(1, 1.6 / (innerWidth / Math.max(1, innerHeight)));
    f.fov = Math.min(95, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * wide)));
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
  private keysOf(input: ToyInput, dt: number): void {
    const { was, held } = this;
    this.bucket = Math.min(ONCE, this.bucket + dt * MOST);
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
      this.keys++;
      this.strike(hat(part), hard + (Math.random() - 0.5) * 0.1);
    };
    if (x && x !== was.x) side(x < 0 ? 'hat' : 'ride', x < 0 ? 0.68 : 0.72);
    if (y && y !== was.y) side(y > 0 ? 'crash' : 'floor', 0.8);
    [was.x, was.y] = [x, y];
  }

  /** You strike `part`. */
  private strike(part: Part, hard: number): void {
    const now = secs();
    if (this.bucket < 1 || now - (this.lastOf.get(part) ?? -9) < AGAIN) return;
    this.bucket--;
    this.lastOf.set(part, now);
    this.lastBlow = now;
    this.sounds(part, hard, 0);
    this.falls(part, hard, now);
    if (!this.local) this.sends.add(KIT.indexOf(part), hard, now);
  }

  /** The line: at first what the keys do, then how long you have held the beat. */
  line(control: Control): string {
    if (!this.on || this.who !== this.name || this.going) return '';
    const k = control === 'kbm';
    if (this.pulse.on && this.beats >= 4) return t(this.beats >= this.best ? 'drums.clapBest' : 'drums.clap', { n: this.beats, best: this.best });
    const names = { shoot: key('shoot', control), aim: key('aim', control), jump: key('jump', control), down: key('down', control), use: key('use', control) };
    if (this.struck < 8 || this.since < 12) return t('drums.how', names);
    if (this.keys < 4 && this.since < 34) {
      return t(k ? 'drums.how2.kbm' : 'drums.how2.stick', { ...names, hat: keyName('KeyA'), ride: keyName('KeyD'), crash: keyName('KeyW'), floor: keyName('KeyS') });
    }
    return t('drums.beat', { use: names.use });
  }

  // ---- What is heard and what moves -----------------------------------------------------------------------------

  /** A blow is heard, `when` s from now. */
  private sounds(part: Part, hard: number, when: number): void {
    const s = struckOf(part);
    const [x, y, z] = s ? KIT_AT[s].mid : part === 'bass' ? [0, 0.3, -0.05] : KIT_AT.hat.mid;
    const at = _v.set(x, y, z).applyMatrix4(this.root.matrixWorld);
    // One clock for all of theirs, so that nothing of the rhythm gets lost between the page's and the sound's.
    const lag = band.now - secs();
    if (!(Math.abs(lag - this.lag) < 0.03)) this.lag = lag;
    band.hit(part, hard, { x: at.x, y: at.y, z: at.z }, when > 0 ? secs() + when + this.lag : 0);
  }

  /** And falls, at `at`: the cymbal, the hands, the beat. */
  private falls(part: Part, hard: number, at: number): void {
    this.struck++;
    this.drummer.hit(part, hard);
    this.look?.struck(part, hard);
    if (part === 'open') this.hats = 1;
    if (part === 'pedal' || part === 'hat') this.hats = 0;
    this.pulse.hit(at, (WEIGHT[part] ?? 0.9) * hard);
  }

  /** The people in the café clap on every beat for as long as there is one. */
  private claps(now: number): void {
    const { pulse } = this;
    pulse.step(now);
    if (!pulse.on) {
      if (this.beats && this.on) this.keep();
      this.beats = 0;
      return;
    }
    const next = pulse.next(now);
    if (next - now > 0.1 || next < this.clapped + 0.6 / pulse.rate) return;
    this.clapped = next;
    this.beats++;
    this.long = Math.max(this.long, this.beats);
    this.crowd.clap(Math.min(CLAPS[1], CLAPS[0] + Math.floor(this.beats / CLAPS[2])), next - now);
  }

  private keep(): void {
    if (this.beats <= this.best) return;
    this.best = this.beats;
    try {
      localStorage.setItem(KEEP, String(this.best));
    } catch {} // private window: only for now
  }

  other(name: string, x: number, z: number, y: number, _yaw: number, dt: number): AtPlay | null {
    const { b } = this;
    if (name !== this.who || (this.on && name === this.name) || Math.hypot(x - b.x, z - b.z) > 2.4 || Math.abs(y - b.floor) > 1) return null;
    _v.set(STOOL[0], 0, STOOL[1]).applyMatrix4(this.root.matrixWorld);
    const near = Math.hypot(_v.x - x, _v.z - z) < 0.16;
    if (!near && this.drummer.at < 0.05) return null; // still on their way
    return this.drummer.step(dt, this.root.matrixWorld, b.yaw, near, this.ours ? this.look?.sticks ?? null : null);
  }

  ready(): void {
    band.kit();
  }

  /** The café's own cymbals and sticks out of the way while you are near, once ours are there; looked for now and then, as its rooms are made anew. */
  private swap(camera: THREE.Vector3): void {
    const far = Math.hypot(camera.x - this.b.x, camera.z - this.b.z);
    if (this.ours && far > OURS[1]) {
      this.ours = false;
      this.room.out(false);
    }
    const next = this.making;
    if (next) {
      if (next.more()) return;
      this.making = null;
      const of = this.lookOf;
      void this.deps.compile(next.root).then(() => {
        if (this.gone || of !== this.lookOf) return next.dispose();
        this.look?.dispose();
        this.look = next;
        this.root.add(next.root);
        for (const s of next.sticks) this.deps.group.add(s);
        next.rest(this.root.matrixWorld);
        this.looked = -9;
      });
      return;
    }
    if (this.clock - this.looked < 1.5 || far > OURS[this.ours ? 1 : 0]) return;
    this.looked = this.clock;
    const scene = this.deps.scene();
    if (!scene) return;
    this.room.find(scene);
    const mesh = this.room.mesh;
    if (mesh && mesh.material !== this.lookOf) {
      // The café's rooms are drawn another way than ours are made for: once more, out of the whole of it.
      this.ours = false;
      this.room.out(false);
      this.lookOf = mesh.material as THREE.Material;
      this.making = DrumLook.on(mesh, new THREE.Matrix4().multiplyMatrices(this.inv, mesh.matrixWorld));
    } else if (this.look) {
      this.ours = true;
      this.room.out(true);
    }
  }

  update(dt: number, camera: THREE.Vector3): void {
    this.clock += dt;
    this.eye.copy(camera);
    this.swap(camera);
    const [where, off] = hearsFrom(camera.x, camera.y, camera.z);
    band.heard(where, off);
    const now = secs();
    if (this.on && (this.idle += dt) > 0.4) {
      // Put elsewhere: no way out to walk.
      this.leave();
      this.on = false;
    }
    if (!this.on) {
      this.mine = null;
      this.film.w = Math.max(0, this.film.w - dt / 0.45);
      if (this.who && (!this.deps.together() || Math.hypot(camera.x - this.b.x, camera.z - this.b.z) > GONE)) this.who = null;
    } else if (!this.local) {
      const v = this.sends.take(now);
      if (v) this.deps.send({ t: 'toy', at: this.b.id, do: 'notes', v });
    }
    // What the others play: the sticks set out in time to land on the sound.
    for (const n of this.hears.come(now)) this.sounds(KIT[n.which], n.hard, n.at - now);
    for (const n of this.hears.due(now + 0.035)) this.falls(KIT[n.which], n.hard, n.at);
    this.claps(now);
    this.crowd.step(dt);
    const { look } = this;
    const show = !!look && this.ours && this.room.there;
    this.root.visible = show;
    if (!look) return;
    if (!this.on || !this.there) look.round(null);
    if (!this.who || this.going) look.rest(this.root.matrixWorld);
    for (const s of look.sticks) s.visible = show;
    if (!show) return;
    look.hats(Math.max(this.hats, this.open && this.on ? 0.7 : 0));
    if (this.on && !this.open) this.hats = 0;
    look.step(dt);
  }

  dispose(): void {
    this.gone = true;
    this.room.out(false);
    this.making?.dispose();
    this.look?.dispose();
    this.look = this.making = null;
    band.done();
    this.root.removeFromParent();
  }
}

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Euler();
