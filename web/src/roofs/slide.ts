import * as THREE from 'three';
import type { CableSpec } from '../../shared/roofways.mjs';
import type { AtPlay, Rider } from '../toys/held';
import { asRope, WAITS, WayCable } from './cable';
import { CableRider } from './cablePose';
import type { RoofLook } from './look';
import { WayRope, type Load, type Point } from './rope';
import { RopeLook } from './ropeLook';
import { trolleyTick, Whirr } from './waySounds';

/** A cable you slide down (roofs/cable.ts), drawn: it bends under whoever is on it, a trolley runs along with them and goes back up by its line. */

/** m/s a trolley goes back up at, and how thick the cable is (m) */
const BACK = 4;
const THICK = 0.0075;
/** Others' trolleys seen at once */
const MORE = 2;

const P: Point = { x: 0, y: 0, z: 0 };

interface Trolley {
  group: THREE.Group;
  d: number;
  /** Whose it is: yours (''), someone else's, or nobody's */
  of: string | null;
}

interface Other {
  d: number;
  load: Load;
  rider: CableRider;
  tick: number;
  seen: boolean;
}

export class Slide {
  readonly group = new THREE.Group();
  readonly way: WayCable;
  /** Yours: how far along it, and how fast */
  d = WAITS;
  v = 0;
  private readonly look: RopeLook;
  private readonly trolleys: Trolley[];
  private readonly from: Point = { x: 0, y: 0, z: 0 };
  private readonly load: Load = { u: 0.01, w: 0, dip: 0, lat: 0 };
  private rider = new CableRider();
  private readonly others = new Map<string, Other>();
  private readonly whirr = new Whirr();
  private stirs = true;

  constructor(spec: CableSpec, look: RoofLook) {
    this.way = new WayCable(spec, new WayRope(asRope(spec)));
    this.look = new RopeLook(this.way.rope, look.cable, THICK);
    this.group.add(this.look.mesh);
    this.way.rope.point(WAITS / this.way.rope.length, this.from);
    this.trolleys = Array.from({ length: 1 + MORE }, (_, i) => {
      const group = new THREE.Group();
      group.add(...look.trolley.map((m) => (i ? m.clone() : m)));
      this.group.add(group);
      return { group, d: WAITS, of: null };
    });
  }

  takes(p: Rider): boolean {
    return this.way.takes(p.x, p.z, p.feet, p.vx, p.vz);
  }

  /** You take hold of the bar. */
  start(): void {
    this.d = WAITS;
    this.v = 0.6;
    this.load.w = 0;
    this.way.rope.loads.push(this.load);
    this.rider = new CableRider();
    const t = this.trolleys.find((q) => q.of === null) ?? this.trolleys[0];
    t.of = '';
    t.d = WAITS;
  }

  /** `dt` s down it; true at its end. */
  go(dt: number): boolean {
    [this.d, this.v] = this.way.step(this.d, this.v, dt);
    const { rope, spec } = this.way;
    this.load.u = this.d / rope.length;
    this.load.w = Math.min(1, this.load.w + dt * 4);
    this.load.dip = rope.give(this.load.u) * this.load.w;
    this.whirr.set(this.v);
    this.stirs = true;
    return this.d >= spec.end - 1e-3;
  }

  /** How your figure hangs there, its feet at (x, y, z). */
  pose(dt: number, x: number, y: number, z: number): AtPlay {
    return this.rider.step(dt, this.way, this.d, x, y, z);
  }

  /** Let go of, or at its end. */
  stop(): void {
    const { loads } = this.way.rope;
    if (loads.includes(this.load)) loads.splice(loads.indexOf(this.load), 1);
    this.way.rope.kick(this.load.dip * 5);
    for (const t of this.trolleys) if (t.of === '') t.of = null;
    this.whirr.set(0);
    this.stirs = true;
  }

  /** Whether someone else at (x, y, z) hangs from it. */
  holds(x: number, z: number, y: number): boolean {
    return this.way.other(x, z, y) !== null;
  }

  /** Each frame for someone else at (x, y, z): how they slide down it, for their figure; null when they don't. */
  other(name: string, x: number, z: number, y: number, dt: number): AtPlay | null {
    const d = this.way.other(x, z, y);
    let o = this.others.get(name);
    if (d === null) {
      if (o) this.forget(name, o);
      return null;
    }
    const { rope } = this.way;
    if (!o) {
      o = { d, load: { u: d / rope.length, w: 0, dip: 0, lat: 0 }, rider: new CableRider(), tick: 0, seen: true };
      rope.loads.push(o.load);
      this.others.set(name, o);
      const t = this.trolleys.find((q) => q.of === null);
      if (t) t.of = name;
    }
    o.seen = true;
    o.d = d;
    o.load.u = d / rope.length;
    o.load.w = Math.min(1, o.load.w + dt * 5);
    rope.fit(o.load, y + this.way.spec.drop, 0, 1 - Math.exp(-dt * 14));
    for (const t of this.trolleys) if (t.of === name) t.d = d;
    o.tick -= dt;
    if (o.tick <= 0 && o.rider.v > 0.6) {
      o.tick = 0.075;
      trolleyTick({ x, y: y + this.way.spec.drop, z }, o.rider.v);
    }
    this.stirs = true;
    return o.rider.step(dt, this.way, d, x, y, z);
  }

  private forget(name: string, o: Other): void {
    const { loads } = this.way.rope;
    loads.splice(loads.indexOf(o.load), 1);
    this.way.rope.kick(o.load.dip * 4);
    for (const t of this.trolleys) if (t.of === name) t.of = null;
    this.others.delete(name);
    this.stirs = true;
  }

  /** Every frame, after the others' figures. `far`: too far to see it stir. */
  update(dt: number, far: boolean): void {
    for (const [name, o] of this.others) {
      if (!o.seen) this.forget(name, o);
      o.seen = false;
    }
    const { rope } = this.way;
    if (this.stirs) {
      this.stirs = rope.sway(dt, 0) || rope.loads.length > 0;
      this.look.draw();
    }
    let home = false;
    for (const t of this.trolleys) {
      if (t.of === '') t.d = this.d;
      else if (t.of === null) t.d = Math.max(WAITS, t.d - BACK * dt);
      // One waits at the top; the others are there only while they are under way.
      const waits = t.of === null && t.d <= WAITS;
      t.group.visible = !waits || !home;
      home ||= waits;
      rope.point(t.d / rope.length, P);
      t.group.position.set(P.x - this.from.x, P.y - this.from.y, P.z - this.from.z);
    }
    this.look.mesh.castShadow = !far;
  }
}
