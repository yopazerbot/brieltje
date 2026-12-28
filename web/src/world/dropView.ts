import * as THREE from 'three';
import { DROP } from '../../shared/parachute.mjs';
import { backOff } from '../footView';
import type { Body } from '../net/swat';
import { ease, filmedFrom, framing, softMax } from './dropFrame';

/**
 * Your own drop seen from behind (shared/parachute.mjs, docs/parachute/README.md): while you jump the camera
 * leaves your eyes and films your figure from behind and a little above, the map below (Yoshi: as in a
 * battle-royale skydive). A drop that begins somewhere else at once (a start, a respawn) is seen from there from its first
 * picture on: you tumble out while the camera comes round behind you. Your figure is the one the others see
 * (net/avatars.ts), posed by the parachute as theirs are (world/parachutes.ts). The camera turns with you and your look (the
 * mouse, the look stick or a drag): where you look up and down swings it round you. It keeps the figure in the middle in the
 * free fall, a little further off and wider the faster it goes, and backs off to hold the whole canopy as it opens
 * (world/dropFrame.ts), stays clear of the ground and walls, and on landing goes back into your eyes, or to the one behind
 * you on foot (world/footCam.ts) once you stand.
 *
 * Cheap: no extra pass and nothing on the graphics chip besides the figure and its parachute (one skinned
 * mesh each), and one ground look-up a frame.
 */

/** Seconds to leave your eyes at the start, and to come back into them after landing. */
const OUT_S = 0.9;
const IN_S = 0.6;
/** Down, seen from behind on foot as well: your figure here goes on this long (s), until it stands, out of its harness (world/parachutes.ts). */
const STAYS = 0.95;
/**
 * The air on the camera (the settings' camera movement scales it: player.motion.strength): its slow drift round you (rad)
 * and the view's widening in a full fall, and what a track or a dive adds; the jolt of the opening (m/s down, and its spring).
 * The drift turns the camera round the point it films, so you stay in the middle. No quick shaking: at ten times a second it
 * read as stutter (Yoshi, 22 Dec 2026).
 */
const AIR = { drift: 0.022, wide: 0.1, fast: 0.07, jolt: 2.2, spring: 6.5, damping: 0.5 };
/** It catches up with a change of your speed over `after` s: until then it is behind by `by` s of that change, `most` m at the most. */
const LAG = { after: 0.55, by: 0.05, most: 0.32 };
/** Under the canopy the camera trails a turn by this much at full steering (rad), and tips into it. */
const TRAIL = 0.16;
const TIP = 0.08;
/** At least this far over the ground under the camera (m), reached softly; and never nearer than the second. */
const CLEAR = 0.9;
const LEAST = 0.3;
/** Lower than this over the ground (m) the camera looks out for walls between you and it. */
const WALLS = 16;
/** Seconds from another camera (the helicopter's, at a jump) to the drop's, eased; and the swing round from the side. */
const HAND_S = 0.45;
const SWING_S = 1.8;
/** A drop that begins somewhere at once: filmed from this far round to a side first (rad), and from so near (m). */
const FIRST = { round: 0.75, dist: 2.7 };
/** The light on your chest strap: this high over your feet, and this far out before you, past your hands (m). */
const LAMP = { up: 1.05, out: 1.3 };

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3();
const _from = new THREE.Vector3();
const _c = new THREE.Vector3();
const _l = new THREE.Vector3();

export interface DropState {
  x: number;
  z: number;
  feet: number;
  yaw: number;
  pitch: number;
  /** In a drop (seconds since it began), or null */
  chute: number | null;
  /** Seconds since the canopy began to open, or null */
  canopy: number | null;
  /** Feet over the ground (m) */
  air: number;
  /** Under the canopy: the steering, -1 left .. 1 right */
  steer: number;
}

export class DropView {
  /** Round you by this much (rad) from straight behind: 0 in the game; the dev checks look from the side. */
  spin = 0;
  /** 0: your own eyes, 1: from behind (eased in and out) */
  private mix = 0;
  private height = framing(0, 99).height;
  private dist = framing(0, 99).dist;
  /** Held up off the ground (m), and how much of the distance is free of walls (0 to 1): both eased */
  private lift = 0;
  private room = 1;
  /** The steering under the canopy, eased for the camera */
  private steer = 0;
  /** How much the camera moves with the air (0 to 1), and the view's own angle (degrees): set by main.ts */
  motion: () => number = () => 1;
  fov: () => number = () => 0;
  private t = 0;
  private rush = 0;
  private jolted = false;
  private jolt = { y: 0, v: 0 };
  /** Where you were, how you move (m/s, world), and that a little later (LAG) */
  private at = new THREE.Vector3(NaN, 0, 0);
  private vel = new THREE.Vector3();
  private late = new THREE.Vector3();
  /** Seconds since you came down while seen from here */
  private down = 99;
  private dropped = false;
  private body: Body | null = null;
  private colour = '';
  /** A handover (handover): s left, and where the camera was, from your feet then, and how it looked */
  private hand = 0;
  private handAt = new THREE.Vector3();
  private handQ = new THREE.Quaternion();
  /** After a jump: filmed from that side first (rad round you), swinging round behind you over SWING_S */
  private swing = 0;
  private swingT = 0;

  /**
   * `figure` builds your figure in a colour (net/avatars.ts: the one the others see); `holder` is the group at
   * your feet that carries it and your parachute; `groundAt` the ground under a point, looking down from y; `blocked`
   * whether a wall stands between two points.
   */
  constructor(
    private figure: (colour: string) => Body,
    private holder: THREE.Object3D,
    private groundAt: (x: number, z: number, y: number) => number,
    private blocked: (a: THREE.Vector3, b: THREE.Vector3) => boolean = () => false,
  ) {}

  /**
   * A drop that begins from another camera (a jump from the helicopter: its chase or pilot's view): the drop's view
   * from the first frame, reached from where `camera` is now over HAND_S, eased, moving along with you (your feet at
   * x, feet, z now). No snap, and your eyes' view never shows in between. `side` (1 right, -1 left): you stepped out
   * that way: filmed from out there first, the machine beyond you, swinging round behind you as it climbs away.
   */
  handover(camera: THREE.Camera, x: number, feet: number, z: number, side = 0): void {
    this.mix = 1;
    this.swing = side * 1.2;
    this.swingT = SWING_S;
    this.hand = HAND_S;
    this.handAt.set(camera.position.x - x, camera.position.y - feet, camera.position.z - z);
    this.handQ.copy(camera.quaternion);
  }

  /**
   * A drop that begins somewhere else at once (a start, a respawn, a command): seen from out here from its first picture,
   * from beside you as you tumble out, coming round behind you.
   */
  begin(): void {
    this.mix = 1;
    this.hand = 0;
    this.swing = Math.random() < 0.5 ? -FIRST.round : FIRST.round;
    this.swingT = SWING_S;
    this.dist = FIRST.dist;
    this.height = framing(0, 99).height;
    this.at.x = NaN;
  }

  /** Whether your figure here goes on until it stands once you are down: main.ts says so each frame, while you play seen from behind and don't aim or shoot. */
  stays = false;

  /** Seen from behind now (the figure shows; your eyes' parachute view doesn't). */
  get outside(): boolean {
    return this.mix > 0.45 || this.down < STAYS;
  }

  /** Where the light on your chest starts, out before you the way `camera` looks: none of you is in its beam (world/torch.ts). */
  lamp(camera: THREE.Camera): THREE.Vector3 {
    camera.getWorldDirection(_l).multiplyScalar(LAMP.out).add(this.at).y += LAMP.up;
    return _l;
  }

  private driftYaw = 0;
  private driftPitch = 0;

  /** How you move: from where you are each frame (a jump elsewhere isn't a speed). */
  private moves(dt: number, s: DropState): void {
    _l.set(s.x, s.feet, s.z);
    if (dt > 0) {
      const far = _l.distanceTo(this.at);
      if (far < 40 * dt + 0.5) this.vel.subVectors(_l, this.at).divideScalar(dt).clampLength(0, 25);
      else if (!(far < 1e9)) this.late.copy(this.vel.set(0, 0, 0));
      this.late.lerp(this.vel, 1 - Math.exp(-dt / LAG.after));
    }
    this.at.copy(_l);
  }

  /** The air and the opening's jolt on the camera (AIR): the drift, the view's widening and `jolt.y`. */
  private air(dt: number, s: DropState, open: number, b: number): void {
    const k = this.motion();
    this.t += dt;
    const t = this.t;
    const want = s.chute === null ? 0 : Math.min(1.3, Math.max(0, -this.vel.y) / DROP.trackDown) * (1 - open);
    this.rush += (want - this.rush) * (1 - Math.exp(-dt * 2.5));
    const r = this.rush * k;
    this.driftYaw = r * AIR.drift * Math.sin(t * 0.83);
    this.driftPitch = r * AIR.drift * 0.7 * Math.sin(t * 1.17 + 1);
    // The canopy catches: you are pulled up out of the picture, and the camera catches up.
    if (s.canopy === null) this.jolted = false;
    else if (!this.jolted && s.canopy > 0.6) {
      this.jolted = true;
      if (s.canopy < 1.5) this.jolt.v -= AIR.jolt;
    }
    for (let left = Math.min(dt, 0.2); left > 1e-6; left -= 1 / 60) {
      const h = Math.min(left, 1 / 60);
      this.jolt.v += (-AIR.spring * AIR.spring * this.jolt.y - 2 * AIR.damping * AIR.spring * this.jolt.v) * h;
      this.jolt.y += this.jolt.v * h;
    }
    this.wide = 1 + (AIR.wide * r + AIR.fast * Math.max(this.fast.across, this.fast.down) * k * (1 - open)) * b;
  }
  /** How fast you go across and down, of the most there is (0 to 1), eased */
  private fast = { across: 0, down: 0 };

  private wide = 1;
  private readonly behind = new THREE.Vector3();

  /**
   * Each frame after the player has set the camera in their eyes: films the drop from behind instead, or
   * eases between the two. Your figure shows while filmed from outside and `ready` (your parachute is there
   * to pose it, else it would stand upright in the sky).
   */
  update(dt: number, camera: THREE.PerspectiveCamera, s: DropState, ready: boolean): void {
    const dropping = s.chute !== null;
    this.down = dropping || !this.stays ? 99 : this.dropped && this.mix > 0.45 ? 0 : this.down + dt;
    this.dropped = dropping;
    this.moves(dt, s);
    this.mix = Math.max(0, Math.min(1, this.mix + (dropping ? dt / OUT_S : -dt / IN_S)));
    const b = ease(this.mix);
    if (b > 0) {
      // Framing (world/dropFrame.ts), eased, so nothing jumps. The camera looks at the point it turns round, whatever
      // moves it: you stay in the middle.
      const open = s.canopy === null ? 0 : ease(s.canopy / 1.6);
      const k = 1 - Math.exp(-dt * 3), { fast, vel } = this;
      fast.across += ((dropping ? Math.min(1, Math.hypot(vel.x, vel.z) / DROP.track) : 0) - fast.across) * k;
      fast.down += ((dropping ? Math.max(0, Math.min(1, (-vel.y - DROP.trackDown) / (DROP.diveDown - DROP.trackDown))) : 0) - fast.down) * k;
      const to = framing(open, dropping ? s.air : 0, camera.aspect, fast.across, fast.down);
      this.height += (to.height - this.height) * k;
      this.dist += (to.dist - this.dist) * k;
      this.steer += ((s.canopy === null ? 0 : s.steer) - this.steer) * k;
      this.air(dt, s, open, b);
      const pitch = Math.max(-1.35, Math.min(0.6, s.pitch));
      const from = filmedFrom(pitch, open) + this.driftPitch;
      const cp = Math.cos(from);
      if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt);
      const yaw = s.yaw + this.spin + this.swing * ease(this.swingT / SWING_S) + this.driftYaw + this.steer * TRAIL;
      const dx = -Math.sin(yaw) * cp, dy = Math.sin(from), dz = -Math.cos(yaw) * cp;
      // A change of your speed first shows on you: the camera comes after it.
      _l.subVectors(this.vel, this.late).multiplyScalar(-LAG.by * this.motion() * (dropping ? 1 : 0)).clampLength(0, LAG.most);
      this.behind.lerp(_l, 1 - Math.exp(-dt * 10));
      _c.set(s.x, s.feet + this.height, s.z).add(this.behind);
      const spot = (v: number) => _p.set(_c.x - dx * this.dist * v, _c.y - dy * this.dist * v, _c.z - dz * this.dist * v);
      // Low down: in front of a wall that would come between, in quickly and out gently.
      const free = s.air < WALLS && this.blocked(_c, spot(1)) ? Math.max(0.25, backOff((v) => !this.blocked(_c, spot(v)), 4)) : 1;
      this.room += (free - this.room) * (1 - Math.exp(-dt * (free < this.room ? 12 : 2.5)));
      spot(this.room);
      // Off the ground and the roofs under it, softly; a roof's edge passing under the camera doesn't kick it up.
      const floor = this.groundAt(_p.x, _p.z, _p.y + 2);
      const lift = softMax(_p.y, floor + CLEAR, 1.2) - _p.y;
      this.lift += (lift - this.lift) * (1 - Math.exp(-dt * (lift > this.lift ? 9 : 3)));
      _p.y = Math.max(_p.y + this.lift, floor + LEAST);
      // Held up, it looks down at you by as much more; the opening's jolt only moves it (you are pulled up in the picture).
      const flat = Math.max(0.5, Math.hypot(_c.x - _p.x, _c.z - _p.z));
      const look = pitch + this.driftPitch + Math.atan2(_c.y - _p.y, flat) - from;
      _p.y += this.jolt.y * this.motion();
      _q.setFromEuler(_e.set(look, yaw, -this.steer * TIP));
      camera.position.lerp(_p, b);
      camera.quaternion.slerp(_q, b);
      const fov = this.fov() * this.wide;
      if (fov > 0 && Math.abs(camera.fov - fov) > 0.01 && this.wide > 1.0005) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      if (this.hand > 0) {
        this.hand = Math.max(0, this.hand - dt);
        const k = ease(1 - this.hand / HAND_S);
        _from.set(s.x + this.handAt.x, s.feet + this.handAt.y, s.z + this.handAt.z);
        camera.position.copy(_from.lerp(camera.position, k));
        camera.quaternion.copy(_q.copy(this.handQ).slerp(camera.quaternion, k));
      }
    } else {
      ({ height: this.height, dist: this.dist } = framing(0, 99));
      this.steer = this.lift = 0;
      this.room = 1;
      this.hand = this.fast.across = this.fast.down = 0;
      this.behind.set(0, 0, 0);
      this.rush = this.jolt.y = this.jolt.v = 0;
      this.swingT = 0;
    }
    if (this.body) this.body.root.visible = this.outside && ready;
  }

  /** What your figure wears, as a word that changes with it (main.ts). */
  wears: () => string = () => '';
  private worn = '';

  /**
   * Your figure, for your parachute to pose: made at your first drop, made again in a new colour (a team's) or other
   * clothes (`wears`) only between drops (a parachute holds on to the figure it poses). Null before the first drop.
   */
  own(colour: string, dropping: boolean): Body | null {
    if (dropping ? !this.body : this.body && (colour !== this.colour || this.wears() !== this.worn) && this.mix === 0 && !this.outside) this.build(colour);
    return this.body;
  }

  /** Your figure in your colour, with nothing a ray could hit. */
  private build(colour: string): void {
    if (this.body) {
      this.body.root.removeFromParent();
      this.body.dispose?.();
      if (!this.body.shared) this.body.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    }
    const body = this.figure(colour);
    // Never in the way of a shot or a look-up: no hit boxes (you can't be shot in a drop, and never by yourself).
    for (const h of body.hits) h.removeFromParent();
    body.hits.length = 0;
    body.root.traverse((o) => (o.userData.ignoreRay = true));
    body.root.visible = false;
    this.holder.add(body.root);
    this.body = body;
    this.colour = colour;
    this.worn = this.wears();
  }
}
