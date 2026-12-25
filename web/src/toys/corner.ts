import * as THREE from 'three';
import type { KickerPlace } from '../../shared/toyPlaces.mjs';
import type { Control } from '../shortcuts';
import { Hears, Sends, type Note } from './bandNotes';
import { band } from './bandSound';
import { audience } from './crowd';
import { hallLight, type Asks } from './hallLight';
import type { AtPlay, Held, Rider, ToyInput } from './held';
import { Room } from './own';
import type { Film, PlayDeps, Table } from './play';
import { plainOf } from './roomMade';
import { hearsFrom, struckAt, Way } from './stage';

/**
 * An instrument on the stage of the Sparrenhof's party hall with one place at it (toys/drums.ts, keys.ts): who has it, the
 * way there and out again, the view from your own eyes, the café's own parts swapped for those that move, and what is
 * played on its way to the others and from them. Alone nothing leaves the page; together it sends which part, how hard and
 * when (shared/band.mjs, toys/bandNotes.ts), and the server checks that you are at it (server/toyTables.mjs).
 */

/** The parts of an instrument that move, in the place of the café's own; made a part at a time. */
export interface CornerLook {
  readonly root: THREE.Object3D;
  /** The next part, made; false when all are there */
  more(): boolean;
  dispose(): void;
}

/** What one instrument has of its own; places on its own plan (x to the right of whoever plays, z towards them, m). */
export interface CornerPlan {
  kind: 'drums' | 'keys';
  /** Half of it with the room a body needs beside it; your place at it, from where you step in to that, and where you may come out */
  half: readonly [number, number];
  at: readonly [number, number];
  by: readonly [number, number];
  out: readonly (readonly [number, number])[];
  /** Your eyes; degrees on a wide screen; how you look down at it to begin with (rad) */
  eye: readonly [number, number, number];
  fov: number;
  tilt: number;
  /** m from your place within which the view, on its way there, would go through your own back */
  close: number;
  /** Sounds a second, and at once, that a page plays and sends (server/toyTables.mjs takes as many) */
  most: readonly [number, number];
  /** Which of the stage's lamps go up for you (toys/hallLight.ts), and how tall you are at it (m) */
  lamps: readonly number[];
  tall: number;
  /** Of the café's own: what makes room, and within how many m of its middle */
  takes: (corners: readonly THREE.Vector3[]) => boolean;
  reach: number;
}

/** m before your place from where the view goes there */
const STEPS = 0.5;
/** m from which our own parts take the café's place, and from which those will do again; m from which you no longer hear who plays (server/toyTables.mjs HEAR) */
const OURS = [13, 16] as const;
const GONE = 29;
/** s before it is heard that a hand or a stick sets out */
const AHEAD = 0.035;

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export const secs = (): number => performance.now() / 1000;

export abstract class Corner<L extends CornerLook> implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 50, w: 0 };
  /** Who has the place */
  protected who: string | null = null;
  protected local = false;
  /** On the way out; at it, and for how long (s) */
  protected going = false;
  protected there = false;
  protected since = 0;
  /** Sounds since whoever plays began */
  protected struck = 0;
  private name = '';
  private asked = 0;
  /** s since the page last moved you */
  private idle = 0;
  private readonly here: [number, number] = [0, 0];
  private readonly way: Way;
  private bucket = 0;
  private readonly sends = new Sends();
  private readonly hears = new Hears();
  /** Beside the page's clock, the sound's */
  private lag = NaN;

  protected readonly root = new THREE.Group();
  /** From the world to its plan */
  protected readonly inv = new THREE.Matrix4();
  protected look: L | null = null;
  /** Ours stand in the place of the café's own */
  protected ours = false;
  private readonly room: Room;
  private lookOf: THREE.Material | null = null;
  private making: L | null = null;
  private looked = -9;
  private clock = 0;
  /** Where the view is now */
  private readonly eye = new THREE.Vector3();
  private gone = false;
  private readonly light: Asks;

  constructor(protected readonly b: KickerPlace, protected readonly deps: PlayDeps, private readonly plan: CornerPlan) {
    this.way = new Way({ x: b.x, z: b.z, yaw: b.yaw, half: plan.half }, plan.at, plan.by);
    this.root.position.set(b.x, b.floor, b.z);
    this.root.rotation.y = b.yaw;
    this.root.visible = false;
    this.root.updateMatrixWorld(true);
    this.inv.copy(this.root.matrixWorld).invert();
    this.room = new Room(this.root, plan.reach, plan.takes);
    const at = _v.set(plan.at[0], 0, plan.at[1]).applyMatrix4(this.root.matrixWorld);
    this.light = { lamps: plan.lamps, x: at.x, y: at.y, z: at.z, tall: plan.tall };
    deps.group.add(this.root);
    band.come();
  }

  // ---- What the instrument does ---------------------------------------------------------------------------------

  /** Its moving parts, out of the café's own mesh; `to`: from that to its plan. */
  protected abstract build(mesh: THREE.Mesh, to: THREE.Matrix4): L | null;
  /** They are there now: added beside `root` what doesn't belong on the plan. */
  protected placed(_look: L): void {}
  /** Someone sits down to it: you (`mine`), or somebody else. */
  protected abstract begin(mine: boolean): void;
  /** Nobody plays any more: everything back as it hangs and lies. */
  protected abstract rest(): void;
  /** You are at it and look `yaw`, `pitch`: how you look then, as far as a neck turns. */
  protected abstract looks(yaw: number, pitch: number, dt: number, seated: boolean): [number, number];
  /** Your keys, once you are there. */
  protected abstract keys(input: ToyInput, dt: number): void;
  /** The figure of whoever plays. */
  protected abstract figure(dt: number, there: boolean): AtPlay;
  /** The figure is at it, or still on its way out of it */
  protected abstract get busy(): boolean;
  /** A sound of somebody else's, heard `when` s from now; and the moment it falls. */
  protected abstract sounds(n: Note, when: number): void;
  protected abstract falls(n: Note, now: number): void;
  /** A frame of it; `show`: its parts are there to be seen. */
  protected abstract frame(dt: number, now: number, show: boolean): void;
  /** How far the view goes along with a hand or a nod (m, on the plan) */
  protected readonly sway: [number, number, number] = [0, 0, 0];
  /** What the state of it says further */
  protected state(_s: Record<string, unknown>): void {}
  abstract line(control: Control): string;
  abstract ready(): void;

  // ---- Who plays ------------------------------------------------------------------------------------------------

  /** You play it now. */
  protected get playing(): boolean {
    return this.on && !this.going && this.who === this.name;
  }

  offer(): 'play' | 'join' | 'full' {
    return this.deps.together() && this.who && this.who !== this.deps.me() ? 'full' : 'play';
  }

  join(): void {
    this.name = this.deps.me() || 'you';
    this.local = !this.deps.together();
    this.on = true;
    this.going = this.there = false;
    this.asked = this.since = this.idle = this.struck = 0;
    this.bucket = this.plan.most[1];
    this.film.w = 0;
    this.way.begin();
    this.sends.clear();
    this.begin(true);
    if (this.local) this.who = this.name;
    else this.deps.send({ t: 'toy', at: this.b.id, do: 'join' });
  }

  /** You stop: the place is free at once, and you walk out from behind it. */
  leave(): void {
    if (!this.on || this.going) return;
    this.going = true;
    this.there = false;
    this.way.leave(...this.here, this.plan.out, (x, z) => this.deps.free(x, z, this.b.floor));
    this.stops();
    if (this.local || this.who === this.name) this.who = null;
    if (!this.local) {
      // What was let go of just now goes out first: no key stays down for the others.
      const v = this.sends.all();
      if (v) this.deps.send({ t: 'toy', at: this.b.id, do: 'notes', v });
      this.deps.send({ t: 'toy', at: this.b.id, do: 'leave' });
    }
  }

  /** Whoever played stops: everything lies still, and the people applaud. */
  protected stops(): void {
    this.rest();
    audience.leaves(this, this.struck);
  }

  hear(m: Record<string, unknown>): void {
    if (this.local) return;
    const e = m.e;
    if (Array.isArray(e) && typeof e[0] === 'string') {
      if (e[0] !== this.who || (this.on && e[0] === this.name)) return;
      this.hears.hear(e[1], this.plan.kind);
      return;
    }
    const s = m.s as Record<string, unknown> | null | undefined;
    const p = s?.p;
    if (!s || !Array.isArray(p)) return;
    const who = Array.isArray(p[0]) && typeof p[0][0] === 'string' ? p[0][0] : null;
    if (who !== this.name || !this.on) this.state(s);
    if (who === this.who) return;
    this.hears.clear();
    if (this.who && !this.on) this.stops();
    this.who = who;
    if (this.on) return;
    this.struck = 0;
    if (who) this.begin(false);
  }

  // ---- You ------------------------------------------------------------------------------------------------------

  step(p: Rider, dt: number, input: ToyInput): Held {
    const { b, plan } = this;
    this.idle = 0;
    this.asked += dt;
    this.here[0] = p.x;
    this.here[1] = p.z;
    // Not let in (someone was quicker), put off it, or together no more: you are free again.
    if (!this.going && ((this.who !== this.name && this.asked > (this.who ? 0.3 : 2.5)) || this.local === this.deps.together())) this.leave();
    const { x, z, left } = this.way.step(dt, p.x, p.z);
    if (this.going && left < 0.05 && this.film.w < 0.3) this.on = false; // (not before you look up from it)
    const seated = this.playing && left < 0.04;

    // Your view goes to it as you come there, then it is yours again, as far as a neck turns.
    let [yaw, pitch] = [p.yaw, p.pitch];
    if (!this.going) {
      if (this.since < 0.6) {
        const k = 1 - Math.exp(-dt * 6);
        yaw += turnTo(yaw, b.yaw) * k;
        pitch += (plan.tilt - pitch) * k;
      }
      [yaw, pitch] = this.looks(yaw, pitch, dt, seated);
    } else pitch += (-0.12 - pitch) * (1 - Math.exp(-dt * 8));
    if (seated) {
      this.since += dt;
      this.bucket = Math.min(plan.most[1], this.bucket + dt * plan.most[0]);
      this.keys(input, dt);
    }
    this.there = seated;
    const pose = this.figure(dt, seated);
    if (left > 0.05) pose.yaw = Math.atan2(p.x - x, p.z - z);
    this.mine = this.on ? pose : null;
    this.camera(dt, yaw, pitch, left);
    // Your own eyes: the head is not in the way, and on the way there nothing of you is.
    pose.hidden = this.going ? this.film.w > 0.5 && 'head' : this.film.w > 0.98 ? 'head' : this.film.w > 0 && this.eye.distanceTo(this.film.p) < plan.close;
    return {
      x, z, feet: p.feet + (b.floor - p.feet) * (1 - Math.exp(-dt * 9)), vx: dt > 0 ? (x - p.x) / dt : 0, vy: 0, vz: dt > 0 ? (z - p.z) / dt : 0,
      eye: [0, 1.65, 0], mat: 'pave', turn: turnTo(p.yaw, yaw), nod: pitch - p.pitch, upright: true, done: !this.on,
    };
  }

  /** From your own eyes. */
  private camera(dt: number, yaw: number, pitch: number, left: number): void {
    const f = this.film;
    const { eye, fov } = this.plan;
    f.w = this.going ? Math.max(0, f.w - dt / 0.5) : left < STEPS ? Math.min(1, f.w + dt / 0.65) : f.w;
    f.p.set(eye[0] + this.sway[0], eye[1] + this.sway[1], eye[2] + this.sway[2]).applyMatrix4(this.root.matrixWorld);
    f.q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ'));
    const wide = Math.max(1, 1.6 / (innerWidth / Math.max(1, innerHeight)));
    f.fov = Math.min(95, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * wide)));
  }

  /** Whether one more sound of yours is let through: `cost` of them at once. */
  protected allowed(cost = 1): boolean {
    if (this.bucket < cost) return false;
    this.bucket -= cost;
    return true;
  }

  /** You played `which` (shared/band.mjs), `hard`: 0 (let go) to 1: the others hear it. */
  protected told(which: number, hard: number, now: number): void {
    struckAt[this.plan.kind] = now;
    if (!this.local) this.sends.add(which, hard, now);
  }

  /** `when` s from now on the sound's own clock (0: at once). One clock for all of somebody's, so that nothing of the rhythm gets lost between the page's and the sound's. */
  protected clockAt(when: number): number {
    const lag = band.now - secs();
    if (!(Math.abs(lag - this.lag) < 0.03)) this.lag = lag;
    return when > 0 ? secs() + when + this.lag : 0;
  }

  // ---- What the others see --------------------------------------------------------------------------------------

  other(name: string, x: number, z: number, y: number, _yaw: number, dt: number): AtPlay | null {
    const { b, plan } = this;
    if (name !== this.who || (this.on && name === this.name) || Math.hypot(x - b.x, z - b.z) > 2.4 || Math.abs(y - b.floor) > 1) return null;
    _v.set(plan.at[0], 0, plan.at[1]).applyMatrix4(this.root.matrixWorld);
    const near = Math.hypot(_v.x - x, _v.z - z) < 0.16;
    if (!near && !this.busy) return null; // still on their way
    return this.figure(dt, near);
  }

  /** The café's own parts out of the way while you are near, once ours are there; looked for now and then, as its rooms are made anew. */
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
        this.placed(next);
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
    if (mesh) hallLight.here(mesh);
    if (mesh && plainOf(mesh.material as THREE.Material) !== this.lookOf) {
      // The café's rooms are drawn another way than ours are made for: once more, out of the whole of it.
      this.ours = false;
      this.room.out(false);
      this.lookOf = plainOf(mesh.material as THREE.Material);
      this.making = this.build(mesh, new THREE.Matrix4().multiplyMatrices(this.inv, mesh.matrixWorld));
    } else if (this.look) {
      this.ours = true;
      this.room.out(true);
    }
  }

  update(dt: number, camera: THREE.Vector3): void {
    this.clock += dt;
    this.eye.copy(camera);
    this.swap(camera);
    band.heard(...hearsFrom(camera.x, camera.y, camera.z));
    const now = secs();
    if (this.on && (this.idle += dt) > 0.4) {
      // Put elsewhere: no way out to walk.
      this.leave();
      this.on = false;
    }
    if (!this.on) {
      this.mine = null;
      this.film.w = Math.max(0, this.film.w - dt / 0.45);
      if (this.who && (!this.deps.together() || Math.hypot(camera.x - this.b.x, camera.z - this.b.z) > GONE)) {
        this.who = null;
        this.rest();
        audience.leaves(this, 0);
      }
    } else if (!this.local && !this.going) {
      const v = this.sends.take(now);
      if (v) this.deps.send({ t: 'toy', at: this.b.id, do: 'notes', v });
    }
    // What the others play: the hands set out in time to land on the sound.
    for (const n of this.hears.come(now)) {
      this.sounds(n, n.at - now);
      struckAt[this.plan.kind] = now;
    }
    for (const n of this.hears.due(now + AHEAD)) this.falls(n, n.at);
    audience.step(now, dt);
    hallLight.ask(this, this.who ? this.light : null);
    hallLight.step(now, dt, camera, this.deps);
    const show = !!this.look && this.ours && this.room.there;
    this.root.visible = show;
    this.frame(dt, now, show);
  }

  dispose(): void {
    this.gone = true;
    if (this.who) this.rest();
    audience.leaves(this, 0);
    hallLight.ask(this, null);
    hallLight.out();
    this.room.out(false);
    this.making?.dispose();
    this.look?.dispose();
    this.look = this.making = null;
    band.done();
    this.root.removeFromParent();
  }
}

const _v = new THREE.Vector3();
const _e = new THREE.Euler();
