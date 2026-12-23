/**
 * The cars and the helicopter as the motion blur sees them (src/motionBlurPass.ts): a box each, as they are drawn this
 * frame. What you sit in, and the nearest cars that drive near you: the village's traffic and the other players'.
 */
import * as THREE from 'three';
import HELIS from '../shared/heli.json';
import { streetSpec } from '../shared/streetCars.mjs';
import type { Car } from './world/car';
import type { Heli } from './world/heli';
import type { Traffic } from './world/traffic';
import { OTHERS, type Moving } from './motionBlurPass';

/** m: a car further off covers few pixels, and its smear is none. */
const NEAR = 60;

const carFrame = (c: Car): Moving => {
  const { position: p, rotation: r } = c.group;
  return { x: p.x, y: p.y, z: p.z, yaw: c.yaw, pitch: r.x, roll: r.z, width: c.spec.width, height: c.spec.height, length: c.spec.length, speed: c.speed };
};

export function rideFrame(car: Car | null, heli: Heli | null): Moving | null {
  if (car) return carFrame(car);
  if (!heli) return null;
  const s = heli.s;
  const { tail, cabin, rotor } = HELIS.size;
  return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: -s.pitch, roll: -s.roll, width: cabin.halfX * 2 + 0.6, height: rotor.y, length: tail * 2, speed: 0, slab: rotor };
}

export function ridesNear(eye: THREE.Vector3, cars: readonly Car[], mine: Car, traffic: Traffic): Moving[] {
  const list: Moving[] = [];
  const near = (o: { x: number; z: number }) => Math.abs(o.x - eye.x) < NEAR && Math.abs(o.z - eye.z) < NEAR;
  for (const c of cars) if (c !== mine && c.driver && near(c)) list.push(carFrame(c));
  for (let n = 0; n < traffic.moverCount; n++) {
    const m = traffic.mover(n);
    const spec = m && near(m) && m.v > 1 ? streetSpec(m.kind) : null;
    if (m && spec) list.push({ x: m.x, y: m.y, z: m.z, yaw: m.yaw, pitch: 0, roll: 0, width: spec.width, height: spec.height, length: spec.length, speed: m.v });
  }
  const far = (o: Moving) => (o.x - eye.x) ** 2 + (o.z - eye.z) ** 2;
  return list.length > OTHERS ? list.sort((a, b) => far(a) - far(b)).slice(0, OTHERS) : list;
}
