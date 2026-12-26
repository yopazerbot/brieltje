import * as THREE from 'three';
import { Party, PARTY_MS, PULL_MS } from '../../shared/party.mjs';
import type { SwitchPlace } from '../../shared/toyPlaces.mjs';
import { partyPeople } from '../world/partyPeople';
import { band } from './bandSound';
import { audience } from './crowd';
import { hallLight } from './hallLight';
import type { AtPlay, Held, PlayHand, Rider } from './held';
import { Room } from './own';
import { inBall, knobAt, PartyLook } from './partyLook';
import { PartyMusic } from './partyMusic';
import type { Film, PlayDeps, Table } from './play';
import { plainOf } from './roomMade';
import { hearsFrom } from './stage';
import { puff, ring } from './tones';

/**
 * A party in the Sparrenhof's hall: a switch on the wall by the stage. Its lever down, the hall goes over to the party's
 * light (toys/partyShade.ts), the mirror ball turns and the band's evening comes out of the loudspeakers (partyMusic.ts);
 * up again, or after four and a half minutes by itself, and the hall is as it was. The café's guests come and dance
 * (world/partyPeople.ts). Everybody near sees and hears the same:
 * all of it follows from how long the party has been on. Alone the page keeps that itself; together the server does
 * (shared/party.mjs, server/toyTables.mjs), and a page only says "on" or "off" to it.
 */

/** Where one stands to pull it (the switch's plan: x to the right, z out of the wall, m), and how fast one goes there (m/s) */
const STAND = [-0.15, 0.6] as const;
const PACE = 2.2;
/** s the hand is on its way to the lever, pulls it over, lets it go again; at most s on the way to it */
const REACH = 0.3;
const PULL = 0.24;
const BACK = 0.34;
const WAIT = 0.5;
/** m from which our own switch and ball are made; from which nothing is said of it any more (server/toyTables.mjs HEAR) */
const OURS = 19;
const GONE = 29;
/** s before its end that the people clap: the band's last chord */
const THANKS = 2.9;
/** m your own eyes lean over to it */
const FORE = 0.14;
/** Where the elbow points: down and behind you; the fingers round the knob */
const ELBOW = [0.36, -0.62, 1.05] as const;
const CURL = [0.55, 1.05, 1.1, 1.1, 1.05] as const;
/** The mirror ball's middle, on the switch's own plan (tools/sparrenhof_rooms.py mirror_ball, tools/toy_seats.py) */
const BALL = [-7.18, 1.09, 6.22] as const;

const secs = (): number => performance.now() / 1000;
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Somebody at the lever: s since the hand set out, and which way it goes. */
interface Pull {
  t: number;
  on: boolean;
  over: boolean;
}

export class PartySwitch implements Table {
  on = false;
  mine: AtPlay | null = null;
  readonly film: Film = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 60, w: 0, stays: true };
  private readonly rules = new Party();
  private local = true;
  /** When it began (s, the page's clock); null: it isn't on */
  private since: number | null = null;
  private thanked = false;
  /** Pulled last (s): the server doesn't listen for a while after */
  private pulled = -9;
  /** You: on the way there, then at it */
  private me: Pull | null = null;
  private walks = 0;
  private fore = 0;
  private idle = 0;
  /** The others at it, by name */
  private readonly others = new Map<string, Pull>();
  private readonly poses = new Map<string, AtPlay>();
  private readonly music = new PartyMusic();

  /** The lever: how far it is over (0 to 1) */
  private lever = 0;
  private readonly root = new THREE.Group();
  private readonly ball = new THREE.Group();
  private readonly room: Room;
  private look: PartyLook | null = null;
  private lookOf: THREE.Material | null = null;
  private making: PartyLook | null = null;
  private ours = false;
  private looked = -9;
  private clock = 0;
  private gone = false;

  constructor(private readonly b: SwitchPlace, private readonly deps: PlayDeps) {
    this.root.position.set(b.x, b.y, b.z);
    this.root.rotation.y = b.yaw;
    this.root.visible = false;
    this.root.updateMatrixWorld(true);
    // Its x along the hall's front, its z out of the building: as the light on it is worked out (toys/partyShade.ts).
    this.ball.position.set(...BALL).applyMatrix4(this.root.matrixWorld);
    this.ball.rotation.y = b.yaw + Math.PI;
    this.ball.updateMatrixWorld(true);
    this.room = new Room(this.ball, 0.3, inBall);
    deps.group.add(this.root, this.ball);
    band.come();
  }

  /** s since the party began; null: it isn't on. */
  private get t(): number | null {
    return this.since === null ? null : secs() - this.since;
  }

  offer(): 'play' | 'join' {
    return this.since === null ? 'play' : 'join';
  }

  get shut(): boolean {
    return secs() - this.pulled < PULL_MS / 1000;
  }

  ready(): void {
    this.music.ready();
    partyPeople.soon = true;
  }

  line(): string {
    return '';
  }

  // ---- You pull it ----------------------------------------------------------------------------------------------

  join(): void {
    this.on = true;
    this.walks = this.idle = this.fore = 0;
    this.me = { t: -1, on: this.since === null, over: false };
  }

  leave(): void {
    this.on = false;
    this.mine = null;
    this.film.w = 0;
  }

  step(p: Rider, dt: number): Held {
    const { b, me } = this;
    this.idle = 0;
    this.walks += dt;
    _v.set(STAND[0], 0, STAND[1]).applyMatrix4(this.root.matrixWorld);
    const [dx, dz] = [_v.x - p.x, _v.z - p.z];
    const far = Math.hypot(dx, dz), go = far > 1e-4 ? Math.min(far, Math.min(PACE, 0.25 + far * 6) * dt) / far : 0;
    if (me) {
      if (me.t < 0 && (far < 0.14 || this.walks > WAIT)) me.t = 0;
      else if (me.t >= 0) me.t += dt;
      if (me.t >= REACH + PULL && !me.over) this.over(me);
      if (me.t >= REACH + PULL + BACK) this.on = false;
      this.mine = this.on ? this.figure('', me, p.x, p.z) : null;
    }
    // Out of your own eyes you see your arm go there, and look at it.
    const eyes = !!this.deps.eyes?.();
    this.film.w = this.on ? 1 : 0;
    if (this.mine) this.mine.hidden = eyes && 'head';
    const k = eyes ? 1 - Math.exp(-dt * 7) : 0;
    // (a little forward: not into your own collar)
    this.fore += ((eyes && this.on ? FORE : 0) - this.fore) * (1 - Math.exp(-dt * 11));
    return {
      x: p.x + dx * go, z: p.z + dz * go, feet: p.feet + (b.floor - p.feet) * (1 - Math.exp(-dt * 9)), vx: dt > 0 ? (dx * go) / dt : 0, vy: 0, vz: dt > 0 ? (dz * go) / dt : 0,
      eye: [-Math.sin(p.yaw) * this.fore, 1.65, -Math.cos(p.yaw) * this.fore], mat: 'pave', turn: turnTo(p.yaw, b.yaw - 0.12) * k, nod: (-0.32 - p.pitch) * k, upright: true, done: !this.on,
    };
  }

  /** The lever is over: yours says so. */
  private over(me: Pull): void {
    me.over = true;
    this.pulled = secs();
    this.clack(me.on);
    if (this.local) {
      if (this.rules.pull(me.on, performance.now())) this.set(me.on ? 0 : -1);
    } else this.deps.send({ t: 'toy', at: this.b.id, do: 'party', on: me.on ? 1 : 0 });
  }

  // ---- What it is -----------------------------------------------------------------------------------------------

  hear(m: Record<string, unknown>): void {
    if (!this.deps.together()) return;
    this.local = false;
    const s = m.s as Record<string, unknown> | null | undefined;
    const ms = typeof s?.ms === 'number' && Number.isFinite(s.ms) ? Math.min(PARTY_MS, s.ms) : null;
    if (ms === null) return;
    const e = m.e;
    if (Array.isArray(e) && typeof e[0] === 'string') {
      this.pulled = secs();
      if (e[0] !== this.deps.me() && this.others.size < 8) this.others.set(e[0], { t: 0, on: ms >= 0, over: false });
    }
    this.set(ms);
  }

  /** On since `ms` ago, or off (-1). */
  private set(ms: number): void {
    const was = this.since;
    if (this.local) partyPeople.hear({ at: this.b.id, s: this.rules.state() }, false); // (together the server's word goes there as it comes: main.ts)
    this.since = ms >= 0 ? secs() - ms / 1000 : null;
    if (this.since !== null) {
      if (was !== null) {
        if (Math.abs(was - this.since) < 0.25) this.since = was; // as it was: the way here took a little longer or shorter
        return;
      }
      this.thanked = ms / 1000 > PARTY_MS / 1000 - THANKS;
      if (ms < 1500) audience.applaud(false);
    } else if (was !== null) {
      // By itself, the band has played its last; by hand, or for a team game, in the middle of it.
      const played = secs() - was;
      const early = played < PARTY_MS / 1000 - THANKS;
      this.music.stop(early);
      if (early && partyPeople.on) audience.applaud(true);
    }
  }

  quiet(): void {
    this.rules.stop(performance.now());
    this.set(-1);
    this.rules.guests.clear();
    if (this.local || !this.deps.together()) partyPeople.clear();
  }

  // ---- Figures --------------------------------------------------------------------------------------------------

  /** Whoever pulls the lever, standing at (x, z): the right hand goes to its knob, takes it over and lets it go. */
  private figure(who: string, p: Pull, x: number, z: number): AtPlay {
    let pose = this.poses.get(who);
    if (!pose) {
      const hand: PlayHand = { w: 0, at: new THREE.Vector3(), along: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: CURL };
      this.poses.set(who, (pose = { yaw: this.b.yaw, hands: [null, hand], lean: [0, 0], twist: 0, feet: null }));
    }
    const m = this.root.matrixWorld, hand = pose.hands[1]!;
    const w = smooth(p.t / REACH) * (1 - smooth((p.t - REACH - PULL) / BACK));
    const k = this.at(p);
    knobAt(k, hand.at).applyMatrix4(m);
    // The palm on the knob, the fingers over it to the wall: from below when it is up, straight on when it is down.
    const up = 0.55 * (1 - k) - 0.1;
    hand.along.set(-0.1, up, -1).normalize().transformDirection(m);
    hand.palm.set(-0.15, -1, -up).normalize().transformDirection(m);
    hand.elbow.set(...ELBOW).applyMatrix4(m);
    hand.w = w;
    // To the wall as the hand goes there, and down with the lever.
    const lean = 0.05 * w + (p.on ? 0.05 : -0.02) * bump((p.t - REACH) / PULL);
    _v.set(0, 0, -1).transformDirection(m);
    pose.lean = [_v.x * lean, _v.z * lean];
    pose.twist = 0.16 * w;
    pose.yaw = p.t < 0 ? Math.atan2(x - this.b.x, z - this.b.z) : this.b.yaw;
    return pose;
  }

  /** How far over the lever is in that pull. */
  private at(p: Pull): number {
    const k = smooth((p.t - REACH) / PULL);
    return p.on ? k : 1 - k;
  }

  other(name: string, x: number, z: number, y: number, _yaw: number, _dt: number): AtPlay | null {
    const p = this.others.get(name);
    if (!p || Math.hypot(x - this.b.x, z - this.b.z) > 1.8 || Math.abs(y - this.b.floor) > 1) return null;
    return this.figure(name, p, x, z);
  }

  // ---- The hall -------------------------------------------------------------------------------------------------

  /** Our switch, and our ball in the café's own one's place: made once you are near, and anew with another graphics setting. */
  private swap(far: number): void {
    const next = this.making;
    if (next) {
      if (next.more()) return;
      this.making = null;
      const of = this.lookOf;
      void this.deps.compile(next.all).then(() => {
        if (this.gone || of !== this.lookOf) return next.dispose();
        this.look?.dispose();
        this.look = next;
        this.root.add(next.root);
        this.ball.add(next.ball);
        this.looked = -9;
      });
      return;
    }
    if (this.clock - this.looked < 1.5 || far > OURS) return;
    this.looked = this.clock;
    const scene = this.deps.scene();
    if (!scene) return;
    this.room.find(scene);
    const mesh = this.room.mesh;
    if (!mesh) return;
    hallLight.here(mesh);
    if (plainOf(mesh.material as THREE.Material) !== this.lookOf) {
      this.lookOf = plainOf(mesh.material as THREE.Material);
      this.ours = false;
      this.room.out(false);
      const to = (o: THREE.Object3D) => new THREE.Matrix4().copy(o.matrixWorld).invert().multiply(mesh.matrixWorld);
      this.making = PartyLook.on(mesh, to(this.root), to(this.ball));
    } else if (this.look) {
      this.ours = true;
      this.room.out(this.look.ball.visible);
    }
  }

  update(dt: number, camera: THREE.Vector3): void {
    const { b, deps } = this;
    this.clock += dt;
    const now = secs(), far = Math.hypot(camera.x - b.x, camera.z - b.z);
    if (this.local === deps.together()) {
      // Alone now, or together: what was on there isn't here.
      this.quiet();
      this.local = !deps.together();
    }
    if (this.on && (this.idle += dt) > 0.4) this.leave(); // put elsewhere
    if (this.local) {
      if (this.rules.step(performance.now())) this.set(-1);
    } else if (this.since !== null && (far > GONE || now - this.since > PARTY_MS / 1000 + 2)) this.set(-1); // nothing is said of it here any more
    this.swap(far);

    // The lever goes with whoever's hand is on it, else where the party has it.
    let hand: Pull | null = this.on && this.me && this.me.t >= 0 ? this.me : null;
    for (const [name, p] of this.others) {
      p.t += dt;
      if (p.t >= REACH + PULL && !p.over) {
        p.over = true;
        this.clack(p.on);
      }
      if (p.t >= REACH + PULL + BACK) {
        this.others.delete(name);
        this.poses.delete(name);
      } else hand ??= p;
    }
    const to = this.since !== null ? 1 : 0;
    if (hand && hand.t < REACH + PULL) {
      if (hand.t > REACH) this.lever = this.at(hand);
    } else if (this.lever !== to && now - this.pulled > 0.6) {
      this.lever = to > this.lever ? Math.min(to, this.lever + dt / 0.12) : Math.max(to, this.lever - dt / 0.12);
      if (this.lever === to) this.clack(!!to);
    }

    const t = this.t;
    band.heard(...hearsFrom(camera.x, camera.y, camera.z));
    if (t !== null) {
      this.music.step(t, now, deps.music?.() ?? 0.5);
      if (!this.thanked && t > PARTY_MS / 1000 - THANKS) {
        this.thanked = true;
        audience.applaud(true);
      }
    }
    audience.step(now, dt);
    hallLight.party = t;
    hallLight.step(now, dt, camera, deps);
    const { look } = this;
    this.root.visible = this.ball.visible = !!look && this.ours && this.room.there;
    if (!look || !this.root.visible) return;
    look.pull(this.lever);
    look.turnOn(t !== null);
    look.ball.rotation.y = hallLight.shade.turn;
  }

  /** The lever's own sound, as it comes over. */
  private clack(on: boolean): void {
    const at = this.root.position;
    puff(at, 2400, 1.1, 0.16, 0.001, 0.035);
    puff(at, 380, 1.4, 0.3, 0.001, 0.07, 0.004);
    ring(at, on ? 1250 : 980, on ? 1180 : 900, 0.05, 0.11, 0.002, 'triangle');
    puff(at, 1700, 1.6, 0.07, 0.001, 0.03, 0.052);
  }

  dispose(): void {
    this.gone = true;
    this.set(-1);
    hallLight.out();
    this.room.out(false);
    this.making?.dispose();
    this.look?.dispose();
    this.look = this.making = null;
    band.done();
    this.root.removeFromParent();
    this.ball.removeFromParent();
  }
}

const smooth = (x: number): number => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * (3 - 2 * k);
};
const bump = (x: number): number => Math.sin(Math.PI * Math.max(0, Math.min(1, x)));
const _v = new THREE.Vector3();
