import * as THREE from 'three';
import type { V3 } from './rigid';
import { CHAIRS, terraceChair } from './cafeTerrace';
import KEET from '../data/keet_shell.json';
import { layOut, streetThings, type Thing, type ThingKind } from './loosePlaces';
import { looseProps, type KindSpec, type Place } from './looseProps';
import { ball, BALL, bale, crate, cone, bucket, pot, scooter, tin, TIN, wateringCan } from './looseShapes';
import { dayNow, marketNow } from './season';
import { snowy } from './snowCover';

/**
 * More to run into (Yoshi, 28 Dec 2026: "Check what else can improve in game graphics dynamics physics"; until then a
 * handful of bins, some bikes and posts were all that moved in two kilometres of village): crates of bottles in stacks
 * behind the cafés and the hall, cones round a mended road, buckets, watering cans and pots of heather by the houses,
 * balls that roll, children's scooters, the café's terrace chairs, bales of straw with a row of empty tins to shoot at.
 *
 * Where each stands is in world/loosePlaces.ts, what it looks like in world/looseShapes.ts, how it moves in
 * world/looseProps.ts and rigid.ts. Medium and up: Low and a phone never fetch this file. They stop nobody and no shot,
 * as another page may have them somewhere else, or not at all.
 */

type Spec = Omit<KindSpec, 'geometry' | 'material' | 'mode' | 'fine' | 'passes'> & { shape: () => THREE.BufferGeometry };

/** Points round a rim: `n` of them at `r`, `y` up. */
const ring = (r: number, y: number, n = 6): V3[] => Array.from({ length: n }, (_, i) => [Math.cos((i * 2 * Math.PI) / n) * r, y, Math.sin((i * 2 * Math.PI) / n) * r] as V3);

const SPECS: Record<ThingKind, Spec> = {
  crate: { shape: crate, tag: 'plastic', sound: 'bottles', mass: 9, push: 0.75, bounce: 0.12, friction: 0.55, tinted: true, far: 110 },
  // Its weight is in its foot: knocked over it swings round on its side.
  cone: { shape: cone, tag: 'plastic', sound: 'rubber', mass: 1.8, push: 1, bounce: 0.3, friction: 0.7, far: 140, box: [[-0.15, 0, -0.15], [0.15, 0.26, 0.15]], points: [[-0.15, 0, -0.15], [0.15, 0, -0.15], [-0.15, 0, 0.15], [0.15, 0, 0.15], ...ring(0.026, 0.5, 4)] },
  bucket: { shape: bucket, tag: 'plastic', sound: 'plastic', mass: 0.9, air: 0.4, push: 1, bounce: 0.3, friction: 0.5, tinted: true, far: 80, points: [...ring(0.11, 0, 6), ...ring(0.153, 0.275, 8)] },
  can: { shape: wateringCan, tag: 'steel', sound: 'tin', mass: 1.3, push: 1, bounce: 0.2, friction: 0.5, tinted: true, far: 80, box: [[-0.1, 0, -0.13], [0.1, 0.24, 0.13]], points: [...ring(0.11, 0, 6), ...ring(0.1, 0.21, 4), [0, 0.32, 0.37], [0, 0.345, -0.04], [0, 0.12, -0.17]] },
  pot: { shape: pot, tag: 'terracotta', sound: 'clay', mass: 3.2, push: 0.9, bounce: 0.1, friction: 0.6, far: 80, box: [[-0.125, 0, -0.125], [0.125, 0.24, 0.125]], points: [...ring(0.085, 0, 6), ...ring(0.133, 0.2, 8), ...ring(0.1, 0.33, 4)] },
  ball: { shape: ball, tag: 'plastic', sound: 'ball', mass: 0.43, air: 0.15, push: 1.5, bounce: 0.62, friction: 0.7, tinted: true, far: 90, ball: BALL },
  scooter: { shape: scooter, tag: 'steel', sound: 'metal', mass: 3.6, push: 0.9, bounce: 0.15, friction: 0.5, tinted: true, far: 80, reach: 0.3, box: [[-0.42, 0, -0.07], [0.42, 0.42, 0.07]], points: [[-0.33, 0, 0], [0.33, 0, 0], [-0.42, 0.1, 0], [0.42, 0.1, 0], [-0.2, 0.1, 0.055], [-0.2, 0.1, -0.055], [0.24, 0.74, 0.18], [0.24, 0.74, -0.18]] },
  chair: { shape: () => terraceChair(cold()), tag: 'oak', sound: 'metal', mass: 4.5, push: 1, bounce: 0.15, friction: 0.55, far: 90 },
  bale: { shape: bale, tag: 'straw', sound: 'straw', mass: 20, push: 0.5, bounce: 0.03, friction: 0.8, far: 160 },
  tin: { shape: tin, tag: 'steel', sound: 'tin', mass: 0.09, air: 0.9, push: 1.2, bounce: 0.35, friction: 0.45, far: 50, points: [...ring(TIN.r, 0, 6), ...ring(TIN.r, TIN.h, 6)] },
};

/** From October to March the café's chairs have sheepskins on them, as its terrace (world/cafeTerrace.ts). */
const cold = () => dayNow().m < 4 || dayNow().m > 9;

/** Everything of loosePlaces.ts and the café's chairs, on the ground where it is free, into looseProps. `cleared`: a plot whose things went with its house; `inLane`: where the traffic drives. */
export function placeLooseThings(boxes: readonly (readonly number[])[], groundAt: (x: number, z: number) => number, cleared: (x: number, z: number) => boolean, inLane: (x: number, z: number) => boolean): void {
  const free = (t: Thing) => !cleared(t.x, t.z) && !inLane(t.x, t.z) && looseProps.free(t.x, t.z, t.yaw, 0.3, 0.3, groundAt(t.x, t.z) + 0.12, groundAt(t.x, t.z) + 0.9);
  const { o, a } = KEET.frame;
  const chairs: Thing[] = CHAIRS.map(([x, z, turn]) => ({ kind: 'chair', x: o[0] + x * Math.cos(a) + z * Math.sin(a), z: o[1] - x * Math.sin(a) + z * Math.cos(a), yaw: a + turn }));
  const at = new Map<ThingKind, Place[]>();
  for (const t of [...layOut(marketNow()), ...streetThings(boxes, free), ...chairs]) {
    let list = at.get(t.kind);
    if (!list) at.set(t.kind, (list = []));
    list.push({ x: t.x, y: groundAt(t.footX ?? t.x, t.footZ ?? t.z) + (t.up ?? 0), z: t.z, yaw: t.yaw, lean: t.lean, color: t.color, pile: t.pile });
  }
  const matt = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }));
  const metal = snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.7 }));
  for (const [kind, places] of at) {
    const { shape, ...spec } = SPECS[kind];
    looseProps.add(`thing-${kind}`, { ...spec, geometry: shape(), material: kind === 'tin' || kind === 'can' ? metal : matt, mode: 'rigid', fine: true, passes: true }, places);
  }
}
