import * as THREE from 'three';
import type { Body } from '../net/swat';

/**
 * Your own drop seen from behind (shared/parachute.mjs, docs/parachute/README.md): while you jump the camera
 * leaves your eyes and films your figure from behind and a little above, the map below (Yoshi: as in a
 * battle-royale skydive). Your figure is the one the others see (net/avatars.ts), posed by the parachute as
 * theirs are (world/parachutes.ts). The camera turns with you and your look (the mouse, the look stick or a
 * drag): where you look up and down swings it round you. It frames the figure in the free fall and backs off
 * for the canopy as it opens, stays clear of the ground, and on landing goes back into your eyes.
 *
 * Cheap: no extra pass and nothing on the graphics chip besides the figure and its parachute (one skinned
 * mesh each), and one ground look-up a frame.
 */

/** Seconds to leave your eyes at the start, and to come back into them after landing. */
const OUT_S = 0.9;
const IN_S = 0.6;
/** The point filmed, over your feet (m), and how far the camera is from it: in the free fall, under the canopy. */
const FALL = { height: 1.15, dist: 3.9 };
const CANOPY = { height: 1.9, dist: 5.5 };
/** The camera this much above the line it looks along (times its distance): the figure a little below the middle. */
const LIFT = { fall: 0.13, canopy: 0.04 };
/**
 * Under the canopy the camera stays about level with you when you look down (this share of the look moves it): over the
 * canopy, as it used to be, the canopy hid you.
 */
const LEVEL = 0.45;
/**
 * The air on the camera (the settings' camera movement scales it: player.motion.strength): its slow drift (m), its quick
 * shaking (m, rad) and the view's widening in a full fall; the jolt of the opening (m/s down, and its spring).
 */
const AIR = { drift: 0.09, shake: 0.011, turn: 0.0022, wide: 0.13, jolt: 3.6, spring: 7, damping: 0.32 };
/** At least this far over the ground under the camera (m). */
const CLEAR = 0.8;
/** Seconds from another camera (the helicopter's, at a jump) to the drop's, eased; and the swing round from the side. */
const HAND_S = 0.45;
const SWING_S = 1.8;

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3();
const _from = new THREE.Vector3();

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
  private height = FALL.height;
  private dist = FALL.dist;
  private roll = 0;
  /** How much the camera moves with the air (0 to 1), and the view's own angle (degrees): set by main.ts */
  motion: () => number = () => 1;
  fov: () => number = () => 0;
  private t = 0;
  private rush = 0;
  private jolted = false;
  private jolt = { y: 0, v: 0 };
  private feet = NaN;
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
   * your feet that carries it and your parachute; `groundAt` the ground under a point, looking down from y.
   */
  constructor(
    private figure: (colour: string) => Body,
    private holder: THREE.Object3D,
    private groundAt: (x: number, z: number, y: number) => number,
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

  /** Seen from behind now (the figure shows; your eyes' parachute view doesn't). */
  get outside(): boolean {
    return this.mix > 0.45;
  }

  private nod = 0;
  private sway = 0;

  /** The air and the opening's jolt on the camera (AIR): moves `_p`, sets the shaking's turn. */
  private air(dt: number, s: DropState, open: number, b: number): void {
    const k = this.motion();
    this.t += dt;
    const t = this.t;
    const down = dt > 0 && !Number.isNaN(this.feet) ? Math.max(0, Math.min(16, (this.feet - s.feet) / dt)) : 0;
    this.feet = s.feet;
    const want = s.chute === null ? 0 : Math.min(1.3, down / 12) * (1 - open);
    this.rush += (want - this.rush) * (1 - Math.exp(-dt * 2.5));
    const r = this.rush * k;
    const quick = (n: number): number => Math.sin(t * 61 + n * 2.1) * (0.5 + 0.5 * Math.sin(t * 7.7 + n * 3.3));
    _p.x += r * (AIR.drift * Math.sin(t * 1.13) + AIR.shake * quick(1));
    _p.y += r * (AIR.drift * 0.7 * Math.sin(t * 1.57 + 1) + AIR.shake * quick(2));
    _p.z += r * (AIR.drift * Math.sin(t * 0.97 + 2) + AIR.shake * quick(3));
    this.nod = r * AIR.turn * quick(4);
    this.sway = r * AIR.turn * quick(5);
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
    _p.y += this.jolt.y * k;
    this.wide = 1 + AIR.wide * r * b;
  }

  private wide = 1;

  /**
   * Each frame after the player has set the camera in their eyes: films the drop from behind instead, or
   * eases between the two. Your figure shows while filmed from outside and `ready` (your parachute is there
   * to pose it, else it would stand upright in the sky).
   */
  update(dt: number, camera: THREE.PerspectiveCamera, s: DropState, ready: boolean): void {
    const dropping = s.chute !== null;
    this.mix = Math.max(0, Math.min(1, this.mix + (dropping ? dt / OUT_S : -dt / IN_S)));
    const b = ease(this.mix);
    if (b > 0) {
      // Framing: close behind the figure in the free fall, further back and higher for the canopy, a little
      // closer near the ground. Eased, so nothing jumps.
      const open = s.canopy === null ? 0 : ease(s.canopy / 1.6);
      const near = lerp(0.65, 1, Math.min(1, s.air / 12));
      const k = 1 - Math.exp(-dt * 3);
      this.height += (lerp(FALL.height, CANOPY.height, open) - this.height) * k;
      this.dist += (lerp(FALL.dist, CANOPY.dist, open) * (dropping ? near : 1) - this.dist) * k;
      this.roll += ((s.canopy === null ? 0 : -s.steer * 0.08) - this.roll) * k;
      const pitch = Math.max(-1.35, Math.min(0.6, s.pitch));
      const from = pitch * lerp(1, LEVEL, open); // where it films from; it looks along `pitch`
      const cp = Math.cos(from);
      if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt);
      const yaw = s.yaw + this.spin + this.swing * ease(this.swingT / SWING_S);
      const dx = -Math.sin(yaw) * cp, dy = Math.sin(from), dz = -Math.cos(yaw) * cp;
      _p.set(s.x - dx * this.dist, s.feet + this.height - dy * this.dist + lerp(LIFT.fall, LIFT.canopy, open) * this.dist, s.z - dz * this.dist);
      this.air(dt, s, open, b);
      _p.y = Math.max(_p.y, this.groundAt(_p.x, _p.z, _p.y + 2) + CLEAR);
      _q.setFromEuler(_e.set(pitch + this.nod, yaw + this.sway, this.roll));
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
      this.height = FALL.height;
      this.dist = FALL.dist;
      this.roll = 0;
      this.hand = 0;
      this.feet = NaN;
      this.rush = this.jolt.y = this.jolt.v = 0;
      this.swingT = 0;
    }
    if (this.body) this.body.root.visible = this.outside && ready;
  }

  /**
   * Your figure, for your parachute to pose: made at your first drop, made again in a new colour (a team's)
   * only between drops (a parachute holds on to the figure it poses). Null before the first drop.
   */
  own(colour: string, dropping: boolean): Body | null {
    if (dropping ? !this.body : this.body && colour !== this.colour && this.mix === 0) this.build(colour);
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
  }
}
