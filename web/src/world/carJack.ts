import * as THREE from 'three';
import { STREET, jackTimes, streetOf } from '../../shared/streetCars.mjs';
import type { CarState, Car } from './car';
import type { World } from './collision';
import type { Traffic } from './traffic';
import { VILLAGER_KIND as K, type Extra, type Villagers } from './villagers';
import type { Body, Pose } from '../net/swat';

/**
 * Stopping a car that drives by and taking it (Yoshi, 16 Dec 2026: "some kind of a hijacking of a driving car, which
 * needs to show like they are pulling out the current driver and getting in instead"), as the open-world games show it:
 * the driver brakes, you run to their door, it swings open, you take them by the shoulders and pull them out, they
 * stumble and run off, and you get in and shut the door. Two to three seconds, filmed from outside; Use gets you out of it.
 * Nobody is hurt. Only the village's own drivers, never a player (server/streetCars.mjs).
 *
 * The server says who takes which car where (`jack`); every page plays the same scene from that, so the others see it too.
 * And the village's drivers themselves: a villager at the wheel of each car of the traffic near you (the villagers' own
 * figures, no draw call more), the one you then pull out.
 */

/** The server's word that `by` stopped `car` (server/streetCars.mjs): from where it rolls to its place, how fast, and how far they were from its door. */
export interface JackMsg {
  t: 'jack';
  by: string;
  car: CarState;
  v: number;
  far: number;
  from: [number, number, number];
}

/** m from the eye within which a car of the traffic shows its driver. */
const DRIVER_FAR = 45;
/** The villagers' way of sitting (tools/villagers.py: a bench 45 cm high, the hips 6 cm back): the hips over the figure's feet. */
const SIT_HIP = 0.52;
/** How big the drivers sit: the cars' roofs are low. */
const SIT_SCALE = 0.9;
/** Where the hips go in each model, in its frame (world/carPeople.ts CABINS): x, y, z. */
const SEATS: Record<string, [number, number, number]> = { hatch: [-0.36, 0.56, 0.2], estate: [-0.36, 0.56, 0.04], van: [-0.47, 0.94, -0.76] };
/** s the camera takes from yours to the scene's, and back. */
const CUT = 0.45;
/** s the driver runs off before they are gone. */
const RUN = 4.5;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const turnTo = (a: number, b: number, u: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
/** A figure at (x, z) looking at (tx, tz): its yaw (facing -z at 0). */
const towards = (x: number, z: number, tx: number, tz: number) => Math.atan2(-(tx - x), -(tz - z));

type Driver = Extra & { quat: THREE.Quaternion };
interface Spot { x: number; z: number }

interface Scene {
  car: Car;
  by: string;
  mine: boolean;
  t: number;
  times: ReturnType<typeof jackTimes>;
  from: { x: number; y: number; z: number; yaw: number };
  to: { x: number; y: number; z: number; yaw: number };
  roll: number;
  /** The way to the door, round the car when they come from its other side */
  path: Spot[];
  length: number;
  body: Body;
  face: number;
  last: Spot;
  driver: Driver | null;
  opened: boolean;
  shouted: boolean;
  seated: boolean;
}

/** A driver pulled out, running off. */
interface Runner { who: Driver; t: number; yaw: number; speed: number }

/** A driver whose car somebody ran into: still at the wheel until it stands, then out by themselves. */
interface Leaver { who: Driver; car: Car; t: number; still: number; out: number; side: number; seat: Spot & { y: number } }

interface Deps {
  villagers: Villagers;
  traffic: () => Traffic;
  world: World;
  holder: THREE.Object3D;
  /** A player's figure as the others see it */
  figure: (name: string) => Body;
  ground: (x: number, z: number, y: number) => number;
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const HALF = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

export class CarJacks {
  private scenes = new Map<string, Scene>();
  private runners: Runner[] = [];
  private leavers: Leaver[] = [];
  /** The drivers at the wheel, by the car's number in the traffic */
  private drivers = new Map<number, Driver>();
  private shownNow: Driver[] = [];
  private clock = 0;
  // Your own scene's camera.
  private film = { w: 0, p: new THREE.Vector3(), q: new THREE.Quaternion(), side: 0, look: new THREE.Vector3() };
  private readonly cam = new THREE.PerspectiveCamera();

  constructor(private d: Deps) {
    d.villagers.addExtras(() => this.shownNow);
  }

  /** `name` is still on their way into their seat (world/carPeople.ts: not sitting there yet). */
  boarding(name: string): boolean {
    for (const s of this.scenes.values()) if (s.by === name && !s.seated) return true;
    return false;
  }

  /** You are taking `car` now: it doesn't drive yet. */
  mine(car: Car): boolean {
    return !!this.scenes.get(car.id)?.mine;
  }

  /** `m` as the server told it (alone: as this page made it): the scene on `car`, `by` coming from (x, z). */
  start(m: JackMsg, car: Car, mine: boolean, at: { x: number; z: number; yaw: number }): void {
    this.end(car.id);
    const n = streetOf(m.car.id)?.n ?? -1;
    const seen = this.d.traffic().mover(n);
    // From where it is drawn here (another page may have it a few metres on), when that is near what the server says.
    const close = seen && Math.hypot(seen.x - m.from[0], seen.z - m.from[1]) < 15;
    const from = close ? { x: seen.x, y: seen.y, z: seen.z, yaw: seen.yaw } : { x: m.from[0], y: m.car.y, z: m.from[1], yaw: m.from[2] };
    const to = { x: m.car.x, y: m.car.y, z: m.car.z, yaw: m.car.yaw };
    const path = this.way(car, to, at);
    const length = path.reduce((a, p, i) => a + (i ? Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) : 0), 0);
    const body = this.d.figure(m.by);
    for (const h of body.hits) h.removeFromParent();
    body.hits.length = 0;
    body.root.traverse((o) => (o.userData.ignoreRay = true));
    this.d.holder.add(body.root);
    const driver = this.drivers.get(n) ?? this.dress();
    this.drivers.delete(n);
    const s: Scene = {
      car, by: m.by, mine, t: 0, times: jackTimes(m.v, length), from, to, roll: Math.max(0.25, m.v / STREET.jackBrake), path, length, body, face: at.yaw, last: { x: at.x, z: at.z },
      driver, opened: false, shouted: false, seated: false,
    };
    car.stage = { ...from, speed: m.v };
    this.scenes.set(car.id, s);
    if (mine) {
      this.film.w = 0;
      this.film.side = 0;
    }
  }

  /** The scene on car `id` is over (cut short: its driver runs off from where they are). */
  end(id: string): void {
    const s = this.scenes.get(id);
    if (!s) return;
    this.scenes.delete(id);
    s.car.stage = null;
    if (s.opened && !s.seated) s.car.openDoor(true, 0.6);
    if (s.driver) this.runOff(s.driver, s.car.yaw + Math.PI * 0.42);
    s.body.root.removeFromParent();
    s.body.dispose?.();
    if (!s.body.shared) s.body.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }

  /**
   * Somebody ran into `car`, one of the traffic (world/carCrashes.ts): its driver sits it out and gets out by themselves
   * once it stands, shaken but unhurt, and is off. Asked every frame while nobody is at its wheel; only the one who drove it
   * here gets out, once.
   */
  hit(car: Car): void {
    const n = streetOf(car.id)?.n ?? -1;
    const who = this.drivers.get(n);
    if (!who || this.scenes.has(car.id)) return;
    this.drivers.delete(n);
    this.leavers.push({ who, car, t: 0, still: 0, out: 0, side: 0, seat: { x: 0, y: 0, z: 0 } });
  }

  private leave(l: Leaver, dt: number): boolean {
    const { who, car } = l;
    l.t += dt;
    l.still = Math.abs(car.speed) < 0.3 ? l.still + dt : 0;
    const to = { x: car.x, y: car.y, z: car.z, yaw: car.yaw };
    if (!l.out && (l.t < 1 || l.still < 0.7) && l.t < 12 && !car.driver) {
      car.frame(_m);
      this.sit(who, car.kind ?? 'hatch-', _m);
      l.seat = { x: who.x, y: who.y, z: who.z };
      this.shownNow.push(who);
      return true;
    }
    if (!l.out) {
      // Out on their own side, or where there is room.
      const room = (side: number) => {
        const p = this.beside(car, to, side > 0 ? 0.6 : -car.spec.width - 0.6, 0.9);
        return !this.d.world.touching(p.x, p.z, car.y + 0.5, car.y + 1.5, 0.25, `car-${car.id}`);
      };
      l.side = room(1) || !room(-1) ? 1 : -1;
      if (l.side > 0) car.openDoor(true, 1.6);
      who.yaw = to.yaw + Math.PI;
    }
    l.out += dt;
    const q = clamp(l.out / 1.1, 0, 1);
    const p = this.beside(car, to, l.side > 0 ? 0.6 : -car.spec.width - 0.6, 0.9);
    const go = ease((q - 0.2) / 0.8);
    who.x = lerp(l.seat.x, p.x, go);
    who.z = lerp(l.seat.z, p.z, go);
    who.y = lerp(l.seat.y, this.d.ground(who.x, who.z, car.y + 0.6), ease((q - 0.2) / 0.5));
    who.yaw = turnTo(to.yaw, to.yaw + (l.side * Math.PI) / 2, ease(q / 0.6)) + Math.PI;
    who.quat.setFromEuler(_e.set(0.35 * Math.sin(Math.PI * q), who.yaw, 0));
    who.clip = q < 0.3 ? 'Sit' : 'Walk';
    who.time += dt * 1.2;
    who.scale = lerp(SIT_SCALE, 1, q);
    this.shownNow.push(who);
    if (q < 1) return true;
    this.runOff(who, to.yaw + l.side * Math.PI * 0.42);
    return false;
  }

  /** The way from `at` to the driver's door: straight, or round the nearer end of the car. */
  private way(car: Car, to: Scene['to'], at: Spot): Spot[] {
    const fx = -Math.sin(to.yaw);
    const fz = -Math.cos(to.yaw);
    const dx = at.x - to.x;
    const dz = at.z - to.z;
    const ahead = dx * fx + dz * fz;
    const right = -dx * fz + dz * fx;
    const hw = car.spec.width / 2 + 0.55;
    const hl = car.spec.length / 2 + 0.55;
    const spot = (r: number, a: number): Spot => ({ x: to.x + fx * a - fz * r, z: to.z + fz * a + fx * r });
    const list: Spot[] = [{ x: at.x, z: at.z }];
    if (right > -hw + 0.3) {
      const end = ahead > 0 ? hl : -hl;
      if (right > hw - 0.4 && Math.abs(ahead) < hl) list.push(spot(hw, end));
      list.push(spot(-hw, end));
    }
    list.push(this.beside(car, to, 0.62, 1.0));
    return list;
  }

  /** `out` m from the driver's side of the car as it stands at `to`, `back` m behind its door's hinges. */
  private beside(car: Car, to: Scene['to'], out: number, back: number): Spot {
    const fx = -Math.sin(to.yaw);
    const fz = -Math.cos(to.yaw);
    const ahead = car.hingeAhead - back;
    const r = -(car.spec.width / 2 + out);
    return { x: to.x + fx * ahead - fz * r, z: to.z + fz * ahead + fx * r };
  }

  /** Every frame, before the cars are drawn. */
  update(dt: number, eye: THREE.Vector3): void {
    this.clock += dt;
    this.shownNow = [];
    this.seatDrivers(eye);
    for (const s of [...this.scenes.values()]) {
      if (s.car.driver !== s.by && s.t > 0.5) this.end(s.car.id); // they got out again, or never got it
      else this.play(s, dt, eye);
    }
    this.leavers = this.leavers.filter((l) => this.leave(l, dt));
    for (const r of this.runners) this.run(r, dt);
    this.runners = this.runners.filter((r) => {
      if (r.t < RUN) return true;
      this.d.villagers.freeRow(r.who.pal);
      return false;
    });
  }

  // ------------------------------------------------------------------ the village's drivers

  private dress(): Driver | null {
    const kind = [K.man, K.woman][Math.floor(Math.random() * 2)];
    const row = this.d.villagers.dressRow(kind, {}, 0);
    return row ? { kind, x: 0, y: -100, z: 0, yaw: 0, scale: SIT_SCALE, clip: 'Sit', time: Math.random() * 8, pal: row.pal, fade: 1, flags: row.flags, quat: new THREE.Quaternion() } : null;
  }

  private seatDrivers(eye: THREE.Vector3): void {
    const traffic = this.d.traffic();
    for (let n = 0; n < traffic.moverCount; n++) {
      const c = traffic.mover(n);
      const near = !!c?.near && Math.hypot(c.x - eye.x, c.z - eye.z) < DRIVER_FAR;
      let who = this.drivers.get(n);
      if (!near) {
        if (who && (!c || Math.hypot(c.x - eye.x, c.z - eye.z) > DRIVER_FAR + 15)) {
          this.d.villagers.freeRow(who.pal);
          this.drivers.delete(n);
        }
        continue;
      }
      if (!who) {
        who = this.dress() ?? undefined;
        if (!who) continue;
        this.drivers.set(n, who);
      }
      c.body.updateWorldMatrix(true, false);
      this.sit(who, c.kind, c.body.matrixWorld);
      this.shownNow.push(who);
    }
  }

  /** `who` at the wheel of a car of `kind` whose frame is `m`. */
  private sit(who: Driver, kind: string, m: THREE.Matrix4): void {
    const seat = SEATS[kind.split('-')[0]];
    _v.set(seat[0], seat[1] - SIT_HIP * SIT_SCALE, seat[2]).applyMatrix4(m);
    m.decompose(_s, _q, _s);
    who.x = _v.x;
    who.y = _v.y;
    who.z = _v.z;
    who.quat.copy(_q).multiply(HALF); // the villagers face +z, the cars -z
    who.clip = 'Sit';
    who.time = this.clock + who.pal;
    who.scale = SIT_SCALE;
  }

  private runOff(who: Driver, yaw: number): void {
    // Away from the car, where there is room to run.
    const free = (a: number) => {
      const p = { x: who.x, y: who.y + 0.9, z: who.z };
      return !this.d.world.blocked(p, { x: p.x - Math.sin(a) * 9, y: p.y, z: p.z - Math.cos(a) * 9 }, 0.3);
    };
    const way = [0, 0.5, -0.5, 1, -1, 1.6, -1.6].map((a) => yaw + a).find(free) ?? yaw;
    this.runners.push({ who, t: 0, yaw: way, speed: 1.2 });
  }

  private run(r: Runner, dt: number): void {
    r.t += dt;
    const w = r.who;
    r.speed += (3.6 - r.speed) * (1 - Math.exp(-dt * 2.2));
    const x = w.x - Math.sin(r.yaw) * r.speed * dt;
    const z = w.z - Math.cos(r.yaw) * r.speed * dt;
    if (!this.d.world.touching(x, z, w.y + 0.5, w.y + 1.6, 0.25)) {
      w.x = x;
      w.z = z;
    } else r.yaw += dt * 4;
    w.y += (this.d.ground(w.x, w.z, w.y + 0.6) - w.y) * (1 - Math.exp(-dt * 14));
    w.yaw = turnTo(w.yaw, r.yaw + Math.PI, 1 - Math.exp(-dt * 9));
    // Still off balance at first: bent forward, swaying.
    const off = Math.exp(-r.t * 2.6);
    w.quat.setFromEuler(_e.set(0.55 * off, w.yaw, 0.22 * off * Math.sin(r.t * 9)));
    const clip = this.d.villagers.clipOf(w.kind, 'Jog') ? 'Jog' : 'Walk';
    const c = this.d.villagers.clipOf(w.kind, clip);
    w.clip = clip;
    w.time += c && c.dist > 0 ? (r.speed / (c.dist / c.duration)) * dt : dt;
    w.scale = lerp(w.scale, 1, 1 - Math.exp(-dt * 6));
    w.fade = clamp((RUN - r.t) / 0.9, 0, 1);
    this.shownNow.push(w);
  }

  // ------------------------------------------------------------------ the scene

  private play(s: Scene, dt: number, eye: THREE.Vector3): void {
    s.t += dt;
    const ms = s.t * 1000;
    const { stop, open, out, in: done } = s.times;
    const { car, to } = s;
    // The car: its driver brakes hard, it rolls to its place.
    const k = clamp(s.t / s.roll, 0, 1);
    const u = 1 - (1 - k) * (1 - k);
    const speed = (Math.hypot(to.x - s.from.x, to.z - s.from.z) * 2 * (1 - k)) / s.roll;
    car.stage = { x: lerp(s.from.x, to.x, u), y: lerp(s.from.y, to.y, u), z: lerp(s.from.z, to.z, u), yaw: turnTo(s.from.yaw, to.yaw, u), speed };
    if (!s.opened && ms > stop + 90) {
      s.opened = true;
      car.openDoor(true);
    }

    // The one taking it.
    const spot = (o: number, b: number) => this.beside(car, to, o, b);
    const inwards = to.yaw - Math.PI / 2; // facing the car from its left side
    let p: Spot;
    let face: number;
    let sink = 0;
    let grab = 0;
    const pull = clamp((ms - open) / (out - open), 0, 1);
    const enter = clamp((ms - out) / (done - out), 0, 1);
    if (ms < stop) {
      p = this.along(s, ease(clamp(ms / stop, 0, 1)) * 0.35 + clamp(ms / stop, 0, 1) * 0.65);
      const v = Math.hypot(p.x - s.last.x, p.z - s.last.z);
      face = v > 0.01 && ms < stop - 160 ? towards(s.last.x, s.last.z, p.x, p.z) : inwards;
    } else if (ms < open) {
      const q = ease((ms - stop) / (open - stop));
      const [a, b] = [spot(0.62, 1.0), spot(0.72, 1.18)];
      p = { x: lerp(a.x, b.x, q), z: lerp(a.z, b.z, q) };
      face = inwards;
      grab = q;
    } else if (pull < 1) {
      // In to take hold of them, then back, swinging them out behind.
      const reachIn = Math.sin(Math.PI * clamp(pull / 0.45, 0, 1));
      const back = ease((pull - 0.3) / 0.5);
      p = spot(0.72 - 0.3 * reachIn + 0.62 * back, 1.18 + 0.12 * back);
      face = inwards - 0.9 * ease((pull - 0.4) / 0.5);
      grab = 1 - ease((pull - 0.78) / 0.2);
      sink = 0.5 * reachIn;
    } else {
      const q = ease(enter / 0.62);
      const [a, b] = [spot(1.34, 1.3), spot(-0.12, 0.85)];
      p = { x: lerp(a.x, b.x, q), z: lerp(a.z, b.z, q) };
      face = turnTo(inwards - 0.9, inwards, ease(enter / 0.25));
      face = turnTo(face, to.yaw, ease((enter - 0.3) / 0.35));
      sink = ease((enter - 0.2) / 0.4);
    }
    if (!s.seated && enter > 0.6) {
      s.seated = true; // now they sit (world/carPeople.ts), and the door goes shut behind them
      car.openDoor(false);
    }
    s.face = turnTo(s.face, face, 1 - Math.exp(-dt * 14));
    const ground = this.d.ground(p.x, p.z, to.y + 0.6);
    const y = lerp(ground, to.y + 0.22, pull >= 1 ? ease((enter - 0.15) / 0.4) : 0);
    const vx = dt > 0 ? (p.x - s.last.x) / dt : 0;
    const vz = dt > 0 ? (p.z - s.last.z) / dt : 0;
    s.last = p;
    const root = s.body.root;
    root.visible = !s.seated;

    // The driver: at the wheel, then out by the shoulders, over the sill and past the one who pulls.
    if (s.driver) {
      const w = s.driver;
      car.frame(_m);
      const kind = car.kind ?? 'hatch-';
      if (pull <= 0.12) {
        this.sit(w, kind, _m);
        if (pull > 0 && !s.shouted) {
          s.shouted = true;
          this.d.villagers.shout(w.x, w.y, w.z, w.kind);
        }
      } else {
        const q = (pull - 0.12) / 0.88;
        this.sit(w, kind, _m);
        const seat = { x: w.x, y: w.y, z: w.z };
        const [a, b] = [spot(0.28, 0.85), spot(2.0, 1.75)];
        const one = ease(q / 0.5);
        const two = ease((q - 0.42) / 0.58);
        w.x = lerp(lerp(seat.x, a.x, one), b.x, two);
        w.z = lerp(lerp(seat.z, a.z, one), b.z, two);
        const floor = this.d.ground(w.x, w.z, to.y + 0.6);
        w.y = lerp(seat.y, floor, ease((q - 0.25) / 0.4));
        // Turned out of the seat, bent over, then stumbling the way they are swung.
        const heading = turnTo(to.yaw, to.yaw + Math.PI * 0.6, ease(q / 0.8));
        w.yaw = heading + Math.PI;
        const bend = 0.75 * Math.sin(Math.PI * clamp(q / 1.15, 0, 1));
        w.quat.setFromEuler(_e.set(bend, w.yaw, 0.35 * Math.sin(Math.PI * q)));
        w.clip = q < 0.3 ? 'Sit' : 'Walk';
        w.time += dt * 1.8;
        w.scale = lerp(SIT_SCALE, 1, q);
      }
      w.fade = 1;
      this.shownNow.push(w);
      if (pull >= 1) {
        this.runOff(w, to.yaw + Math.PI * 0.42);
        s.driver = null;
      }
    }

    if (root.visible) {
      root.position.set(p.x, y, p.z);
      root.rotation.set(0, s.face, 0, 'YXZ');
      root.updateMatrixWorld(true);
      const sin = Math.sin(s.face), cos = Math.cos(s.face);
      const pose: Pose = {
        speed: Math.min(7, Math.hypot(vx, vz)), forward: -vx * sin - vz * cos, side: vx * cos - vz * sin, armed: false, alive: true, crouch: sink > 0.45, flying: false,
        pitch: -0.25 * sink, weapon: 'pistol', yaw: s.face, air: 0, vy: 0, seat: null, far: eye.distanceTo(root.position), grab: null,
      };
      if (grab > 0.01) {
        // Both hands on the door's handle, then on the driver's shoulders.
        const at = s.driver && pull > 0.05 ? _v.set(s.driver.x, s.driver.y + lerp(0.98, 1.28, ease((pull - 0.4) / 0.4)) * s.driver.scale, s.driver.z) : _v.set(...this.handle(s));
        const right = new THREE.Vector3(Math.cos(s.face), 0, -Math.sin(s.face));
        const wide = s.driver && pull > 0.05 ? 0.17 : 0.04;
        pose.grab = { w: grab, hands: [at.clone().addScaledVector(right, -wide), at.clone().addScaledVector(right, wide)] };
      }
      s.body.animate(dt, pose);
    }
    if (ms >= done) {
      this.scenes.delete(car.id);
      car.stage = null;
      root.removeFromParent();
      s.body.dispose?.();
      if (!s.body.shared) root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    }
  }

  /** The door's handle: at its back edge, a little under the window. */
  private handle(s: Scene): [number, number, number] {
    const h = this.beside(s.car, s.to, 0.03, 1.02);
    return [h.x, s.to.y + (s.car.spec.height > 2 ? 1.15 : 0.82), h.z];
  }

  /** A share `u` of the way along the path to the door. */
  private along(s: Scene, u: number): Spot {
    let left = u * s.length;
    for (let i = 1; i < s.path.length; i++) {
      const [a, b] = [s.path[i - 1], s.path[i]];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= d || i === s.path.length - 1) {
        const f = d > 0 ? Math.min(1, left / d) : 1;
        return { x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f) };
      }
      left -= d;
    }
    return s.path[s.path.length - 1];
  }

  /**
   * After every other camera: your own scene filmed from outside, from behind the car on the driver's side (from in front
   * when a wall stands there), eased over from your view and back to the one behind the car.
   */
  shoot(dt: number, camera: THREE.PerspectiveCamera): void {
    const f = this.film;
    const s = [...this.scenes.values()].find((x) => x.mine);
    f.w = clamp(f.w + (s ? dt : -dt) / CUT, 0, 1);
    if (f.w <= 0) return;
    if (s) {
      const look = this.beside(s.car, s.to, 0.35, 0.95);
      const target = { x: look.x, y: s.to.y + 0.95, z: look.z };
      const room = (b: number, o: number) => {
        const c = this.beside(s.car, s.to, o, b);
        let free = 1;
        for (; free > 0.35; free -= 0.1) {
          const p = { x: lerp(target.x, c.x, free), y: target.y + 0.75 * free, z: lerp(target.z, c.z, free) };
          if (!this.d.world.blocked(target, p, 0.12) && p.y > this.d.ground(p.x, p.z, p.y) + 0.3) break;
        }
        return { x: lerp(target.x, c.x, free), y: target.y + 0.75 * free, z: lerp(target.z, c.z, free), free };
      };
      const long = s.car.spec.height > 2 ? 1.15 : 1;
      const push = 1 - 0.1 * ease((s.t * 1000) / s.times.in);
      const behind = room(3.7 * long * push, 2.9 * long * push);
      const ahead = room(-3.0 * long * push, 2.4 * long * push);
      if (!f.side) f.side = behind.free >= ahead.free - 0.15 ? 1 : -1;
      const c = f.side > 0 ? behind : ahead;
      this.cam.position.set(c.x, c.y, c.z);
      this.cam.lookAt(target.x, target.y - 0.1, target.z);
      f.p.copy(this.cam.position);
      f.q.copy(this.cam.quaternion);
    }
    const w = ease(f.w);
    camera.position.lerp(f.p, w);
    camera.quaternion.slerp(f.q, w);
  }
}
