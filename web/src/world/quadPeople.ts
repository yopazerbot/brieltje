/** The people on the quads (world/quad.ts): the driver and whoever sits behind, you among them, as the quad is drawn this frame; and the view from your own eyes. */
import * as THREE from 'three';
import type { Seat } from '../net/avatars';
import { hasSwat, type Body, type Pose } from '../net/swat';
import { bikeCopy, saddled, saddleTime, type BikeSeat } from './bikeBoard';
import type { Car } from './car';
import { helmet } from './helmet';

/** s: a leg over it and onto the seat, and off again (main.ts). */
export const QUAD_BOARD_S = 1.3;

/** m from a sitting figure's hips up and forward to its eyes. */
const EYES = { up: 0.7, ahead: 0.14 };
const TOO_CLOSE = 0.7;
const _m = new THREE.Matrix4();

export class QuadPeople {
  readonly group = new THREE.Group();
  /** You look from your own eyes (V), not from behind. */
  eyes = false;
  private own: Body | null = null;
  private colour = '';
  private swat = false;
  private worn = '';
  private shown = new Set<Car>();
  private board: BikeSeat | null = null;
  private look = { yaw: 0, tilt: 0, still: 0, back: false };
  private pose: Pose = {
    speed: 0, forward: 0, side: 0, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol',
    yaw: 0, air: 0, vy: 0, seat: 0, far: 0, bike: null,
  };
  /** What your figure wears, as a word that changes with it (main.ts). */
  wears: () => string = () => '';

  constructor(private figure: (colour: string) => Body) {}

  /** Your figure on it, or on its way on or off. */
  get mine(): THREE.Object3D | null {
    return this.own?.root.visible ? this.own.root : null;
  }

  /** Every frame, once the quads are placed: their seats, and your own figure in yours (`mine`, as for the cars: world/carPeople.ts). */
  update(dt: number, cars: readonly Car[], mine: { car: Car; passenger: boolean; board?: { w: number; from: THREE.Vector3 } } | null, colour: string, camera: THREE.Camera): void {
    this.shown.clear();
    for (const car of cars) {
      if (!car.rig || !(car.driver || car.passenger || mine?.car === car)) continue;
      const frame = car.saddle(_m);
      if (!frame) continue;
      car.rig.helmet ??= helmet(car.spec.paint);
      car.rig.sit(frame, car.yaw);
      this.shown.add(car);
    }
    if (!mine || !this.shown.has(mine.car)) {
      if (this.own) this.own.root.visible = false;
      return;
    }
    let seat = mine.car.rig!.seats[mine.passenger ? 1 : 0];
    const w = mine.board ? Math.min(1, mine.board.w) : 1;
    if (w < 1) {
      const { x, y, z } = mine.board!.from;
      const stood = { x, y, z, yaw: mine.car.yaw };
      this.board ??= bikeCopy(seat);
      this.board.bike.grips = [new THREE.Vector3(), new THREE.Vector3()];
      seat = saddled(this.board, seat, stood, w * saddleTime(seat, stood));
    }
    if (!this.own || colour !== this.colour || (!this.swat && hasSwat()) || this.worn !== this.wears()) this.build(colour);
    const { root } = this.own!;
    const yaw = seat.yaw + Math.PI;
    root.position.set(seat.root.x, seat.root.y, seat.root.z);
    root.rotation.set(seat.pitch ?? 0, yaw, seat.roll ?? 0, 'YXZ');
    const inside = this.eyes && w >= 1;
    const eye = camera.position;
    root.visible = inside || Math.hypot(eye.x - seat.x, eye.y - seat.y - EYES.up, eye.z - seat.z) > TOO_CLOSE;
    const p = this.pose;
    p.yaw = p.seat = yaw;
    p.far = Math.hypot(eye.x - seat.x, eye.y - seat.y, eye.z - seat.z);
    p.bike = seat.bike;
    this.own!.animate(dt, p);
    root.getObjectByName('Head')?.scale.setScalar(inside ? 1e-4 : 1);
    if (inside) this.place(mine.car, seat, camera, mine.passenger);
  }

  /** Where another player sits on a quad drawn this frame; null on none. */
  seat(name: string): Seat | null {
    for (const car of this.shown) {
      if (car.driver === name) return car.rig!.seats[0];
      if (car.passenger === name) return car.rig!.seats[1];
    }
    return null;
  }

  /** The view on a quad: from behind it (world/car.ts chase), or from your own eyes (placed in update, once it is drawn); `press`: the view key. */
  view(car: Car, camera: THREE.PerspectiveCamera, dt: number, turn: number, tilt: number, press: boolean, back: boolean): void {
    if (press) this.eyes = !this.eyes;
    const l = this.look;
    car.chase(camera, dt, this.eyes ? 0 : turn, this.eyes ? 0 : tilt, back);
    l.back = back;
    if (!this.eyes) return;
    l.yaw = Math.max(-2.2, Math.min(2.2, l.yaw - turn));
    l.tilt = Math.max(-0.7, Math.min(0.8, l.tilt + tilt));
    l.still = turn || tilt ? 0 : l.still + dt;
    if (l.still > 1.5 && Math.abs(car.speed) > 1) for (const k of ['yaw', 'tilt'] as const) l[k] *= Math.exp(-dt * 2);
  }

  private place(car: Car, seat: BikeSeat, camera: THREE.Camera, passenger: boolean): void {
    const l = this.look;
    const [fx, fz] = [-Math.sin(car.yaw), -Math.cos(car.yaw)];
    const bend = passenger ? 0.1 : (seat.bike.lean ?? 0);
    const [ahead, up] = [EYES.ahead + EYES.up * Math.sin(bend) * 0.8 - 0.16, EYES.up * Math.cos(bend)];
    camera.position.set(seat.x + fx * ahead, seat.y + up, seat.z + fz * ahead);
    camera.rotation.set((seat.pitch ?? 0) * 0.6 - 0.3 - l.tilt, car.yaw + l.yaw + (l.back ? Math.PI : 0), (seat.roll ?? 0) * 0.5, 'YXZ');
  }

  private build(colour: string): void {
    if (this.own) {
      this.own.root.removeFromParent();
      this.own.dispose?.();
      if (!this.own.shared) this.own.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    }
    const body = (this.own = this.figure(colour));
    for (const h of body.hits) h.removeFromParent();
    body.hits.length = 0;
    body.root.traverse((o) => (o.userData.ignoreRay = true));
    this.colour = colour;
    this.swat = hasSwat();
    this.worn = this.wears();
    this.group.add(body.root);
  }
}
