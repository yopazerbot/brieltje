import * as THREE from 'three';
import type { World } from './collision';
import type { Particles, Spawn } from './particles';
import { knock, type Knock } from './propSound';
import { compose, leanQuat, Pole, RigidBody, rotate, stepTogether, type PoleSpec, type Q, type RigidSpec, type RigidWorld, type V3 } from './rigid';
import { PARTICLE } from './sprites';
import { reflectionSkips } from './reflections';
import { castsStandIns } from './sunShadow';

/**
 * The loose things along the streets and in the gardens (Yoshi, 7 Nov 2026: "make the game feel even
 * more polished"): letterboxes and sign posts that bend and wobble when a car hits them (and snap off
 * when it is fast), wheelie bins, parked bikes and garden chairs that tumble, bounce and slide to a
 * stop (world/rigid.ts), and since 28 December 2026 the crates, cones, pots, balls and cans of world/looseThings.ts.
 * A car, a bike or a horse knocks them about; you, the others on foot and the zombies push them; one knocked into
 * another passes it on, and a stack comes down when its foot goes; a blast throws them; a shot makes a post ring.
 * They never stop or move a player or a car, so nothing here can push anyone through a wall or change what the server
 * decides: each page has its own (nothing on the wire), and after half a minute at rest, when nobody looks at the
 * spot, each goes back to its place (a stack all at once).
 *
 * Each kind is two instanced meshes: the ones where they stand (one draw call) and the few that are
 * moving or lie knocked over. Both throw the sun's shadow from Medium.
 * The signs' faces are one more, each face its part of the picture (world/roadside.ts).
 */

export interface KindSpec {
  /** Its shape, its foot's middle at the origin, its front +z */
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** What a bullet hit on it looks and sounds like (a surface name, world/effects.ts) */
  tag: string;
  /** 'pole': on a post in the ground, it leans, wobbles and bends; 'rigid': it tumbles */
  mode: 'pole' | 'rigid';
  sound: Knock;
  /** kg */
  mass: number;
  /** How much a person walking into it moves it: 1 a chair or a bin, less for a bike, a post */
  push: number;
  bounce?: number;
  friction?: number;
  /** Where it touches the ground, in the model's frame; the corners of its box if not given */
  points?: V3[];
  /** Far points that walls stop too, in the model's frame */
  edges?: V3[];
  /** The box its turning follows (min, max) in the model's frame; the geometry's if not given */
  box?: [V3, V3];
  /** How far from its middle a car or a person touches it (m); half its box's width if not given */
  reach?: number;
  pole?: PoleSpec;
  /** A pole: a car faster than this (m/s) snaps it off at its foot, and it tumbles */
  snap?: number;
  /** Faces drawn on it (the signs): their material, each place's faces a part of its picture */
  faces?: THREE.Material;
  /** Each one in its own colour (Place.color) */
  tinted?: boolean;
  /** A ball of this radius (m): it rolls */
  ball?: number;
  /** Share of its speed the air takes in a second: what is light doesn't fly far (rigid.ts) */
  air?: number;
  /** Medium and up: on Low and on a phone it isn't there */
  fine?: boolean;
  /** Drawn while the nearest of them is within this many metres (small things); always if not given */
  far?: number;
  /** A shot marks it, moves it and goes on: it may stand on one page and not on another, so it is nobody's cover */
  passes?: boolean;
}

/** A face on a sign: w x h, its bottom `y` up the post and `z` in front of it, facing +z (or -z: `back`), showing `rect` (u, v, width, height) of the picture; turned by `yaw` round the post (several faces on one post look different ways). */
export interface Face {
  w: number;
  h: number;
  y: number;
  z: number;
  back: boolean;
  rect: [number, number, number, number];
  yaw?: number;
}

/** Where one stands: its foot, its turn (front +z turned by yaw), a lean about its own left-right axis (+ forwards), its height (a post's), its colour, its faces. */
export interface Place {
  x: number;
  y: number;
  z: number;
  yaw: number;
  lean?: number;
  sy?: number;
  color?: string;
  faces?: Face[];
  /** Those with the same number stand on each other: they go back to their places together */
  pile?: number;
}

/** Something that knocks them: a car, a bike or a horse (its box on the plan) or a person (`r`, a circle). */
export interface Mover {
  key: string | number;
  x: number;
  z: number;
  /** Its bottom */
  y: number;
  height: number;
  yaw: number;
  halfL: number;
  halfW: number;
  r: number;
  /** A car or a bike (hard, heavy) rather than a person or a horse */
  vehicle: boolean;
  /** How much harder than a person on foot it shoves (a horse, a big zombie); 1 if not given */
  force?: number;
  /** It only moves what is off its place already: the traffic on its lane and the villagers on their paths */
  strays?: boolean;
  /** Told when it hit a post hard enough to feel it (m/s): the car */
  felt?: { bump(strength: number): void };
}

interface Kind {
  spec: KindSpec;
  com: V3;
  half: V3;
  points: V3[];
  edges: V3[];
  reach: number;
  /** From its middle to its farthest corner (m) */
  size: number;
  /** Not on this preset (KindSpec.fine) */
  off: boolean;
  /** The nearest of them is near enough to draw (KindSpec.far) */
  close: boolean;
  props: Prop[];
  still: THREE.InstancedMesh;
  live: THREE.InstancedMesh;
  slots: (Prop | null)[];
  face: THREE.InstancedMesh | null;
  faceLocal: THREE.Matrix4[];
  stillDirty: boolean;
  liveDirty: boolean;
  /** The faces moved: their bounds (for shots) are worked out again */
  faceDirty: boolean;
}

interface Prop {
  kind: Kind;
  i: number;
  /** Its number among all of them */
  id: number;
  place: Place;
  sy: number;
  homeQ: Q;
  pole: Pole | null;
  body: RigidBody | null;
  /** Its body as it stands in its place, for the others to run into; its own once it is knocked */
  ghost: RigidBody | null;
  /** Its slot among the moving ones, or -1 */
  slot: number;
  /** Not as it was put */
  away: boolean;
  /** Seconds it has lain still away from its place */
  idle: number;
  /** When it last made a sound (s) */
  heard: number;
  /** Its faces in the kind's face mesh */
  faces: number[];
  /** Drawn as it lies at rest among the moving ones: not drawn again until it moves */
  rested: boolean;
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const CELL = 12;
const cellKey = (x: number, z: number) => (Math.floor(x / CELL) + 32768) * 65536 + (Math.floor(z / CELL) + 32768);
/** Seconds at rest before a knocked thing may go back to its place (when nobody looks) */
const RETURN = 30;
/** A shot that would give it less speed than this (m/s) doesn't move it. */
const TAKES = 0.105;
/** The most that move (or lie knocked over) at once per kind: High and up, Low */
const LIVE = 20;
const LIVE_LOW = 8;
/** kg: a blast throws what weighs more than this less far */
const HEAVY = 10;
/** The most pairs looked at in a frame (a blast in a heap of them) */
const PAIRS = 240;
const UP_Q = (yaw: number): Q => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

export class LooseProps {
  readonly group = new THREE.Group();
  /** Low or a phone: fewer move at once, and those throw no shadow */
  low = false;
  private kinds = new Map<string, Kind>();
  private grid = new Map<number, Prop[]>();
  private away = new Set<Prop>();
  private world: World | null = null;
  private particles: Particles | null = null;
  private time = 0;
  private last = new Map<Mover['key'], { n: number; x: number; z: number; vx: number; vz: number }>();
  private met = 0;
  private count = 0;
  /** Pairs touching last frame (a mover's number and a thing's): a person's push on a post is felt once, as it starts */
  private touched = new Set<number>();
  private touchedNow = new Set<number>();
  private piles = new Map<number, Prop[]>();
  /** Those that move this frame, their bodies, and the pairs of them that may knock each other (kept, filled each frame) */
  private awake: Prop[] = [];
  private bodies: RigidBody[] = [];
  private first: RigidBody[] = [];
  private second: RigidBody[] = [];
  private pairs: [Prop, Prop][] = [];
  private hard: number[] = [];
  private beside: Prop[] = [];
  private looked = Infinity;
  /** The movers seen this frame (kept, cleared each frame) */
  private seen = new Set<Mover['key']>();
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private m2 = new THREE.Matrix4();
  private m3 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private sphere = new THREE.Sphere();
  private env: RigidWorld = {
    ground: (x, z, y) => this.world?.groundAt(x, z, y, 0).y ?? 0,
    wall: (a, b, r) => {
      const w = this.world;
      if (!w) return null;
      // Above the ground under it and the kerbs: those are the points' to touch, not walls.
      const lift = w.groundAt(b[0], b[2], b[1] + 0.5, 0).y + r + 0.06;
      const hit = w.collide({ x: a[0], y: Math.max(a[1], lift), z: a[2] }, { x: b[0], y: Math.max(b[1], lift), z: b[2] }, r, true);
      return hit && Math.abs(hit.ny) < 0.5 ? [hit.nx, hit.nz] : null;
    },
    roof: (a, b) => !!this.world?.blocked({ x: a[0], y: a[1], z: a[2] }, { x: b[0], y: b[1], z: b[2] }, 0.05),
  };
  private spawn: Spawn = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size0: 0.1, size1: 0.1,
    c0: new THREE.Color(), c1: new THREE.Color(), alpha: 1, cell: 0, drag: 0, gravity: 0, spin: 0, stretch: 0,
  };
  /** Movers this frame (main.ts sets it once, world/looseMovers.ts): what is ridden and driven, and who is on foot near the eye */
  movers: () => Mover[] = () => [];

  /** Into the game: the collision world they fall in, and the particle pools for their dust. */
  attach(scene: THREE.Scene, world: World, particles: Particles): void {
    this.world = world;
    this.particles = particles;
    scene.add(this.group);
    reflectionSkips.objects.add(this.group); // not in the reflections (world/reflections.ts)
  }

  /** Whether a box w x d (its front turned by yaw) is clear of blocks between y0 and y1 at (x, z): for placing them. */
  free(x: number, z: number, yaw: number, w: number, d: number, y0: number, y1: number): boolean {
    return !this.world || this.world.boxFree(x, z, yaw, d / 2, w / 2, y0, y1);
  }

  /** A kind of thing, and where each of them stands. */
  add(name: string, spec: KindSpec, places: Place[]): void {
    if (!places.length || this.kinds.has(name)) return;
    const g = spec.geometry;
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const [lo, hi] = spec.box ?? [bb.min.toArray() as V3, bb.max.toArray() as V3];
    const com: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    const half: V3 = [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2];
    const corners: V3[] = [];
    for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) corners.push([x, y, z]);
    const n = places.length;
    const mesh = (count: number, live: boolean) => {
      const m = new THREE.InstancedMesh(g, spec.material, count);
      m.name = `loose-${name}`;
      m.userData.material = spec.tag;
      if (spec.passes) m.userData.shotThrough = true; // src/weapon.ts strike
      m.receiveShadow = true;
      m.castShadow = live;
      if (live) {
        m.frustumCulled = false; // a few, anywhere: their bounds change every frame
        m.visible = false; // none moves yet (update: as many drawn as the highest slot taken)
      }
      for (let i = 0; i < count; i++) m.setMatrixAt(i, ZERO);
      if (spec.tinted) for (let i = 0; i < count; i++) m.setColorAt(i, new THREE.Color(places[Math.min(i, n - 1)].color ?? '#ffffff'));
      this.group.add(m);
      return m;
    };
    const kind: Kind = {
      spec, com, half,
      points: spec.points ?? corners,
      edges: spec.edges ?? [],
      reach: spec.reach ?? Math.max(half[0], half[2]),
      size: Math.hypot(...half), off: false, close: true,
      props: [], still: mesh(n, false), live: mesh(LIVE, true), slots: Array(LIVE).fill(null),
      face: null, faceLocal: [], stillDirty: true, liveDirty: true, faceDirty: true,
    };
    kind.live.count = 0;
    const faces = places.reduce((s, p) => s + (p.faces?.length ?? 0), 0);
    if (spec.faces && faces) {
      // One plane per face, each showing its part of the picture (uvRect: u, v, width, height).
      const plane = new THREE.PlaneGeometry(1, 1);
      const rects = new THREE.InstancedBufferAttribute(new Float32Array(faces * 4), 4);
      plane.setAttribute('uvRect', rects);
      const face = new THREE.InstancedMesh(plane, spec.faces, faces);
      face.name = `loose-${name}-faces`;
      // Its shadow cut out by its own part of the picture too (facesMaterial); without that, no shadow.
      face.customDepthMaterial = spec.faces.userData.depth as THREE.MeshDepthMaterial | undefined;
      face.userData.material = spec.tag;
      face.receiveShadow = true;
      kind.face = face;
      this.group.add(face);
      let k = 0;
      for (const p of places) {
        for (const f of p.faces ?? []) {
          rects.setXYZW(k, ...f.rect);
          const local = new THREE.Matrix4().makeRotationY(f.yaw ?? 0);
          local.multiply(new THREE.Matrix4().makeTranslation(0, f.y + f.h / 2, f.z + (f.back ? -0.006 : 0.006)));
          if (f.back) local.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
          kind.faceLocal.push(local.multiply(new THREE.Matrix4().makeScale(f.w, f.h, 1)));
          k++;
        }
      }
    }
    let k = 0;
    places.forEach((place, i) => {
      const lean = place.lean ? [Math.sin(place.lean / 2), 0, 0, Math.cos(place.lean / 2)] as Q : null;
      const homeQ = lean ? compose(UP_Q(place.yaw), lean) : UP_Q(place.yaw);
      const prop: Prop = { kind, i, id: this.count++, place, sy: place.sy ?? 1, homeQ, pole: null, body: null, ghost: null, slot: -1, away: false, idle: 0, heard: 0, faces: [], rested: false };
      for (let f = 0; f < (place.faces?.length ?? 0); f++) prop.faces.push(k++);
      kind.props.push(prop);
      const key = cellKey(place.x, place.z);
      let cell = this.grid.get(key);
      if (!cell) this.grid.set(key, (cell = []));
      cell.push(prop);
      if (place.pile !== undefined) this.piles.set(place.pile, [...(this.piles.get(place.pile) ?? []), prop]);
      this.draw(prop, kind.still, i);
    });
    this.kinds.set(name, kind);
  }

  /** Its frame now (without a post's height): where it stands, its turn, its lean or tumble. */
  private frame(p: Prop, out: THREE.Matrix4): THREE.Matrix4 {
    const { place, body, pole, kind } = p;
    if (body) {
      const c = kind.com;
      this.q.set(body.q[0], body.q[1], body.q[2], body.q[3]);
      out.compose(this.v.set(body.p[0], body.p[1], body.p[2]), this.q, this.s.set(1, 1, 1));
      return out.multiply(this.m2.makeTranslation(-c[0], -c[1] * p.sy, -c[2]));
    }
    const q = pole ? compose(leanQuat(pole.lean[0], pole.lean[1]), p.homeQ) : p.homeQ;
    this.q.set(q[0], q[1], q[2], q[3]);
    return out.compose(this.v.set(place.x, place.y, place.z), this.q, this.s.set(1, 1, 1));
  }

  /** Draw it into `mesh` at instance `i`, its faces with it. */
  private draw(p: Prop, mesh: THREE.InstancedMesh, i: number): void {
    const f = this.frame(p, this.m);
    if (p.sy !== 1) mesh.setMatrixAt(i, this.m2.copy(f).multiply(this.m3.makeScale(1, p.sy, 1)));
    else mesh.setMatrixAt(i, f);
    const face = p.kind.face;
    if (!face) return;
    for (const k of p.faces) face.setMatrixAt(k, this.m2.copy(f).multiply(p.kind.faceLocal[k]));
    face.instanceMatrix.needsUpdate = true;
    p.kind.faceDirty = true;
  }

  /** Where it is now on the plan, its bottom and its top. */
  private where(p: Prop): [number, number, number, number] {
    const b = p.body;
    if (b) {
      // How high its box reaches as it lies.
      const [x, y, z, w] = b.q;
      const h = b.spec.half;
      const r = h[0] * Math.abs(2 * (x * y + w * z)) + h[1] * Math.abs(1 - 2 * (x * x + z * z)) + h[2] * Math.abs(2 * (y * z - w * x));
      return [b.p[0], b.p[2], b.p[1] - r, b.p[1] + r];
    }
    const { place, kind } = p;
    return [place.x, place.z, place.y, place.y + (kind.com[1] + kind.half[1]) * p.sy];
  }

  /** Make it move: a slot among the moving ones (letting go of one lying still if all are taken). False when none is free. */
  private wake(p: Prop): boolean {
    const kind = p.kind;
    const lay = p.body ? p.body.asleep : true;
    if (p.slot < 0) {
      const cap = this.low ? LIVE_LOW : LIVE;
      let slot = kind.slots.findIndex((s, i) => i < cap && s === null);
      if (slot < 0) {
        // The one lying still longest goes back to the still mesh as it lies.
        let best = -1;
        for (let i = 0; i < cap; i++) {
          const o = kind.slots[i]!;
          const resting = (o.body?.asleep ?? true) && (o.pole?.asleep ?? true);
          if (resting && (best < 0 || o.idle > kind.slots[best]!.idle)) best = i;
        }
        if (best < 0) return false;
        const o = kind.slots[best]!;
        this.draw(o, kind.still, o.i);
        kind.stillDirty = true;
        kind.live.setMatrixAt(best, ZERO);
        o.slot = -1;
        slot = best;
      }
      kind.slots[slot] = p;
      p.slot = slot;
      kind.still.setMatrixAt(p.i, ZERO);
      kind.stillDirty = true;
      if (kind.spec.tinted) kind.live.setColorAt(slot, new THREE.Color(p.place.color ?? '#ffffff'));
    }
    if (kind.spec.mode === 'rigid' && !p.body) p.body = p.ghost ?? this.makeBody(p, p.homeQ);
    if (kind.spec.mode === 'pole' && !p.body) p.pole ??= new Pole(kind.spec.pole ?? { hz: 2, damping: 0.12, yield: 0.12, maxBend: 1.3 });
    p.body?.wake();
    p.away = true;
    p.idle = 0;
    p.rested = false;
    this.away.add(p);
    kind.liveDirty = true;
    if (lay && kind.spec.mode === 'rigid') this.stir(p);
    return true;
  }

  /** What rests on it wakes with it: it may be gone from under them. */
  private stir(p: Prop): void {
    const [x, z, , y1] = this.where(p);
    for (const o of this.near(x, z, p.kind.size + 1, [])) {
      if (o === p || o.kind.spec.mode !== 'rigid' || (o.body && !o.body.asleep)) continue;
      const [ox, oz, y0] = this.where(o);
      if (Math.abs(y0 - y1) < 0.08 && Math.hypot(ox - x, oz - z) < p.kind.reach + o.kind.reach) this.wake(o);
    }
  }

  /** It as the others run into it: its body where it stands, asleep; a post is a thin upright box that never gives way. */
  private stand(p: Prop): RigidBody {
    if (p.body) return p.body;
    if (p.ghost) return p.ghost;
    const { kind, place, sy } = p;
    const post = kind.spec.mode === 'pole';
    const r = kind.reach;
    const h = (kind.com[1] + kind.half[1]) * sy;
    const b = post
      ? new RigidBody({ mass: 1000, half: [r, h / 2, r], points: [], bounce: 0.3, friction: 0.4, radius: r }, [place.x, place.y + h / 2, place.z], UP_Q(place.yaw))
      : this.makeBody(p, p.homeQ);
    if (post) b.rouse = () => false;
    b.asleep = true;
    return (p.ghost = b);
  }

  /** A body for it, turned by q, where its frame puts it. */
  private makeBody(p: Prop, q: Q): RigidBody {
    const { kind, place, sy } = p;
    const spec = kind.spec;
    const c = kind.com;
    const scale = (v: V3): V3 => [v[0] - c[0], (v[1] - c[1]) * sy, v[2] - c[2]];
    const wide = Math.max(kind.half[0], ...(place.faces ?? []).map((f) => f.w / 2));
    const rigid: RigidSpec = {
      mass: spec.mass,
      half: [wide, kind.half[1] * sy, kind.half[2]],
      points: kind.points.map(scale),
      edges: kind.edges.map(scale),
      bounce: spec.bounce ?? 0.2,
      friction: spec.friction ?? 0.6,
      radius: spec.ball ?? Math.min(0.3, Math.max(0.08, Math.min(kind.half[0], kind.half[2]))),
      ball: spec.ball,
      air: spec.air,
    };
    const off = rotate(q, [c[0], c[1] * sy, c[2]]);
    const body = new RigidBody(rigid, [place.x + off[0], place.y + off[1], place.z + off[2]], q);
    body.rouse = () => this.wake(p);
    return body;
  }

  /** A pole snapped off at its foot: from here on it tumbles. */
  private snap(p: Prop): void {
    const pole = p.pole!;
    const q = compose(leanQuat(pole.lean[0], pole.lean[1]), p.homeQ);
    p.body = this.makeBody(p, q);
    // It goes on turning as it was, round its foot.
    const h = p.kind.com[1] * p.sy;
    const [wx, wz] = pole.spin;
    p.body.w[0] = wz;
    p.body.w[2] = -wx;
    p.body.v[0] = wx * h;
    p.body.v[2] = wz * h;
    p.pole = null;
  }

  /** Back where it was put, as it was. */
  private home(p: Prop): void {
    const kind = p.kind;
    p.body = p.ghost = null;
    p.pole?.reset();
    p.away = false;
    p.idle = 0;
    p.rested = false;
    this.away.delete(p);
    if (p.slot >= 0) {
      kind.live.setMatrixAt(p.slot, ZERO);
      kind.slots[p.slot] = null;
      p.slot = -1;
      kind.liveDirty = true;
    }
    this.draw(p, kind.still, p.i);
    kind.stillDirty = true;
  }

  /** The things near (x, z) within `reach` m: those where they were put, and every one that is away. */
  private near(x: number, z: number, reach: number, out: Prop[]): Prop[] {
    out.length = 0;
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
      for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
        const cell = this.grid.get((i + 32768) * 65536 + (j + 32768));
        if (cell) for (const p of cell) if (!p.away && !p.kind.off) out.push(p);
      }
    }
    for (const p of this.away) out.push(p);
    return out;
  }

  private sound(p: Prop, at: V3 | [number, number, number], strength: number): void {
    if (this.time - p.heard < 0.12) return;
    p.heard = this.time;
    knock(p.kind.spec.mode === 'pole' && !p.body ? 'post' : p.kind.spec.sound, at[0], at[1], at[2], strength);
  }

  private dust(x: number, y: number, z: number, strength: number): void {
    const parts = this.particles;
    if (!parts) return;
    const s = this.spawn;
    const n = Math.round(Math.min(6, strength) * (this.low ? 0.5 : 1));
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.3 + Math.random() * 0.6;
      Object.assign(s, {
        x: x + Math.cos(a) * 0.15, y: y + 0.05, z: z + Math.sin(a) * 0.15, vx: Math.cos(a) * v, vy: 0.2 + Math.random() * 0.3, vz: Math.sin(a) * v,
        life: 0.8 + Math.random() * 0.6, size0: 0.12, size1: 0.55, alpha: 0.35, cell: PARTICLE.puff, drag: 2.5, gravity: -0.1, spin: (Math.random() - 0.5) * 2, stretch: 0,
      });
      s.c0.set('#b6aa94');
      s.c1.set('#c4baa8');
      parts.spawn(s);
    }
  }

  private pending: Prop[] = [];

  /**
   * One mover against one thing: if it touches, the thing is knocked (a post leans or snaps, a body
   * gets a push where it was struck), never the mover. `vx`, `vz`: the mover's speed on the plan.
   */
  private contact(m: Mover, n: number, vx: number, vz: number, p: Prop): void {
    if (m.strays && !p.body) return;
    const [px, pz, y0, y1] = this.where(p);
    if (y1 < m.y + 0.05 || y0 > m.y + m.height) return;
    const fx = -Math.sin(m.yaw);
    const fz = -Math.cos(m.yaw);
    const dx = px - m.x;
    const dz = pz - m.z;
    const u = dx * fx + dz * fz;
    const w = -dx * fz + dz * fx;
    const cu = Math.max(-m.halfL, Math.min(m.halfL, u));
    const cw = Math.max(-m.halfW, Math.min(m.halfW, w));
    let nu = u - cu;
    let nw = w - cw;
    let d = Math.hypot(nu, nw);
    if (d < 1e-4) {
      // Its middle inside the box: out the nearest side.
      if (m.halfL - Math.abs(u) < m.halfW - Math.abs(w)) [nu, nw] = [Math.sign(u) || 1, 0];
      else [nu, nw] = [0, Math.sign(w) || 1];
      d = 0;
    } else {
      nu /= d;
      nw /= d;
    }
    const reach = p.kind.reach;
    const pen = reach + m.r - d;
    if (pen <= 0) return;
    const nx = nu * fx - nw * fz;
    const nz = nu * fz + nw * fx;
    const pair = n * 65536 + p.id;
    this.touchedNow.add(pair);
    const fresh = !this.touched.has(pair);
    const body = p.body;
    const rel = (vx - (body?.v[0] ?? 0)) * nx + (vz - (body?.v[2] ?? 0)) * nz;
    const spec = p.kind.spec;
    if (spec.mode === 'pole' && !body) {
      if (rel < 0.15) return;
      if (!m.vehicle) {
        // Walked into: a little wobble as you meet it, never a bend.
        if (!fresh) return;
        if (!this.wake(p)) return;
        const pole = p.pole!;
        pole.push(nx, nz, Math.min(rel * 0.6 * spec.push * (m.force ?? 1), 2 * Math.PI * pole.spec.hz * pole.spec.yield * 0.7));
        this.sound(p, [px, m.y + 1, pz], rel * 0.5);
        return;
      }
      if (!this.wake(p)) return;
      const pole = p.pole!;
      // A bumper at about half a metre up: it turns the post at the car's speed over that height.
      const out = pole.spin[0] * nx + pole.spin[1] * nz;
      const want = rel * 1.6;
      if (out < want) pole.push(nx, nz, Math.min(want - out, 14));
      if (fresh) {
        this.sound(p, [px, p.place.y + 0.6, pz], rel);
        if (rel > 2) m.felt?.bump(Math.min(4, rel * 0.35));
        if (spec.snap !== undefined && rel > spec.snap) this.snap(p);
      }
      return;
    }
    if (rel < 0.12) return; // a rigid thing, or a post snapped off and tumbling
    if (!this.wake(p)) return;
    const b = p.body!;
    const k = m.vehicle ? 1 : Math.min(Math.max(1.1, spec.push), spec.push * (m.force ?? 1));
    // A bumper bounces it on ahead (faster than the car) and lifts it a little; a person shoves it at their pace.
    const tx = vx - nx * (vx * nx + vz * nz);
    const tz = vz - nz * (vx * nx + vz * nz);
    const dv = rel * (m.vehicle ? 1.25 : 1.05) * k;
    const lift = m.vehicle ? rel * (0.05 + Math.random() * 0.08) : spec.ball && rel > 2 ? rel * (0.1 + Math.random() * 0.14) : 0; // (a ball kicked at a run leaves the ground)
    const j: V3 = [(nx * dv + tx * 0.25 * k) * spec.mass, lift * spec.mass, (nz * dv + tz * 0.25 * k) * spec.mass];
    // Struck low on its near side: it tips away from the bumper as it goes.
    const hy = Math.min(y1 - 0.05, Math.max(y0 + 0.05, m.y + (m.vehicle ? 0.5 : 0.45)));
    b.impulse(j, [px - nx * reach * 0.8, hy, pz - nz * reach * 0.8]);
    if (m.vehicle && rel > 3) for (let a = 0; a < 3; a++) b.w[a] += (Math.random() - 0.5) * rel * 0.4;
    // Out of the mover's way at once, unless a wall is there.
    const step = Math.min(pen, 0.5);
    if (!this.env.wall(b.p, [b.p[0] + nx * step, b.p[1], b.p[2] + nz * step], b.spec.radius)) {
      b.p[0] += nx * step;
      b.p[2] += nz * step;
    }
    if (fresh || rel > 1.5) this.sound(p, b.p, rel * (m.vehicle ? 1 : 0.6));
  }

  /** A blast at `at` (grenade or rocket) of `radius` m: what is near flies, posts bend, behind walls nothing. */
  blast(at: THREE.Vector3, radius: number): void {
    const list = this.near(at.x, at.z, radius * 1.3, this.pending);
    for (const p of list) {
      const [px, pz, y0, y1] = this.where(p);
      const py = (y0 + y1) / 2;
      const d = Math.hypot(px - at.x, py - at.y, pz - at.z);
      if (d > radius * 1.3 || !this.world) continue;
      if (this.world.blocked({ x: at.x, y: at.y + 0.3, z: at.z }, { x: px, y: py, z: pz })) continue;
      const k = (1 - d / (radius * 1.3)) ** 1.5;
      const h = Math.max(0.3, Math.hypot(px - at.x, pz - at.z));
      const nx = (px - at.x) / h;
      const nz = (pz - at.z) / h;
      if (!this.wake(p)) continue;
      if (p.pole) {
        p.pole.push(nx, nz, 16 * k);
        if (k > 0.55 && p.kind.spec.snap !== undefined) this.snap(p);
      }
      const b = p.body;
      if (b) {
        const heft = Math.min(1, (HEAVY / b.spec.mass) ** 0.7); // (a bale of straw goes over, a tin flies)
        const v = 14 * k * heft;
        b.impulse([nx * v * b.spec.mass, (3 + 6 * k) * heft * b.spec.mass, nz * v * b.spec.mass], [px - nx * Math.min(0.2, b.spec.half[0]), y0 + Math.min(0.1, (y1 - y0) / 3), pz - nz * Math.min(0.2, b.spec.half[0])]);
        for (let a = 0; a < 3; a++) b.w[a] += (Math.random() - 0.5) * 12 * k;
      }
    }
  }

  /**
   * A helicopter's rotor wash this frame (world/rotorWash.ts): within `radius` m of (x, z) on the ground at `y`, the air
   * blowing outward at up to `jet` m/s times `strength`. A post rocks in the gusts; a bin or a chair the wind can move
   * (the drag on its side against what it weighs) is pushed, high on its side, so it rocks, tips or rolls away.
   */
  wash(x: number, z: number, y: number, radius: number, strength: number, jet: number, dt: number): void {
    if (!(dt > 0) || !this.kinds.size) return;
    for (const p of this.near(x, z, radius, this.pending)) {
      const [px, pz, y0, y1] = this.where(p);
      if (y0 > y + 4 || y1 < y - 1) continue;
      const r = Math.hypot(px - x, pz - z);
      const f = r / radius;
      if (f >= 1) continue;
      // The wall jet: little straight under the hub, strongest about a fifth to two fifths out, gone at the rim; gusting.
      const gust = 0.7 + 0.3 * Math.sin(this.time * 7 + px * 0.9 + pz * 1.3);
      const v = jet * strength * Math.min(1, f / 0.2) * (f < 0.4 ? 1 : 1 - ((f - 0.4) / 0.6) ** 1.5) * gust;
      const nx = r > 0.05 ? (px - x) / r : 1;
      const nz = r > 0.05 ? (pz - z) / r : 0;
      const kind = p.kind;
      // Drag on its side: half the air's density times the speed squared, its side's area, a drag of about 1.
      const area = 4 * Math.max(kind.half[0], kind.half[2]) * kind.half[1] * p.sy;
      const force = 0.6 * v * v * area;
      if (kind.spec.mode === 'pole' && !p.body) {
        if (v < 6) continue;
        // Rocks in the gusts, at most a little past what a walker gives it.
        if ((p.pole && !p.pole.asleep) || Math.random() < dt * 3) {
          if (!this.wake(p)) continue;
          p.pole!.push(nx, nz, Math.min(0.5, force * 0.002) * dt * 6);
        }
        continue;
      }
      const mass = kind.spec.mass;
      // Held by its weight until the push beats a little of it (it would only slide a hair).
      if (force < mass * 9.8 * 0.18) continue;
      if (!this.wake(p)) continue;
      const b = p.body!;
      const j = force * dt;
      b.impulse([nx * j, 0, nz * j], [b.p[0] - nx * 0.05, y0 + (y1 - y0) * 0.75, b.p[2] - nz * 0.05]);
    }
  }

  /** A shot hit `on` at `point` coming along `-normal`: a post rings and sways a little, a bin rocks. */
  shot(point: THREE.Vector3, normal: THREE.Vector3, on: THREE.Object3D): void {
    if (!on.name.startsWith('loose-')) return;
    // Only a prop of the kind that was hit (a shot letterbox never rocks the bin beside it).
    const kind = this.kinds.get(on.name.slice('loose-'.length).replace(/-faces$/, ''));
    if (!kind) return;
    let best: Prop | null = null;
    let bd = 2;
    for (const p of this.near(point.x, point.z, 2, this.pending)) {
      if (p.kind !== kind) continue;
      const [px, pz, y0, y1] = this.where(p);
      const d = Math.hypot(px - point.x, pz - point.z, Math.max(0, y0 - point.y, point.y - y1));
      if (d < bd) [best, bd] = [p, d];
    }
    if (!best) return;
    // (an empty can flies, a full crate only rocks, a bale of straw takes it; a bike still rocks)
    const j = -Math.min(2, best.kind.spec.mass * 8);
    if (-j < best.kind.spec.mass * TAKES) return this.sound(best, [point.x, point.y, point.z], 2);
    if (!this.wake(best)) return;
    const h = Math.hypot(normal.x, normal.z) || 1;
    if (best.pole) best.pole.push(-normal.x / h, -normal.z / h, 0.5);
    best.body?.impulse([normal.x * j, normal.y * j, normal.z * j], [point.x, point.y, point.z]);
    this.sound(best, [point.x, point.y, point.z], 3);
  }

  /** Every frame: the movers knock them, the moving ones move, the ones at rest unseen go back. */
  update(dt: number, camera: THREE.Camera): void {
    if (!(dt > 0) || !this.kinds.size) return;
    const d = Math.min(dt, 0.05);
    this.time += dt;
    // The movers' speeds from where they were last frame (a jump: a portal, a respawn, isn't a speed).
    const seen = this.seen;
    seen.clear();
    this.awake.length = 0;
    for (const p of this.away) if (p.body && !p.body.asleep) this.awake.push(p);
    for (const m of this.movers()) {
      seen.add(m.key);
      let last = this.last.get(m.key);
      if (!last) this.last.set(m.key, (last = { n: ++this.met, x: m.x, z: m.z, vx: 0, vz: 0 }));
      const jx = (m.x - last.x) / dt;
      const jz = (m.z - last.z) / dt;
      const jump = Math.hypot(jx, jz) >= 60;
      last.vx = jump ? 0 : last.vx + (jx - last.vx) * 0.6;
      last.vz = jump ? 0 : last.vz + (jz - last.vz) * 0.6;
      last.x = m.x;
      last.z = m.z;
      // Standing still it only stops what comes its way: a ball against your legs, a bin against a parked car.
      const stands = Math.hypot(last.vx, last.vz) < 0.1;
      const reach = Math.max(m.halfL, m.halfW) + m.r + 1;
      for (const p of stands ? this.awake : this.near(m.x, m.z, reach, this.pending)) this.contact(m, last.n, last.vx, last.vz, p);
    }
    for (const key of this.last.keys()) if (!seen.has(key)) this.last.delete(key);
    [this.touched, this.touchedNow] = [this.touchedNow, this.touched];
    this.touchedNow.clear();

    // The moving ones: those near each other together, as they knock each other on.
    this.pairUp(d);
    if (this.first.length) {
      stepTogether(this.bodies, this.first, this.second, this.hard, d, this.env);
      this.pairs.forEach(([p, o], i) => this.metAt(p, o, this.hard[i]));
    } else for (const b of this.bodies) b.step(d, this.env);
    let looked = false;
    for (const kind of this.kinds.values()) {
      for (const p of kind.slots) {
        if (!p) continue;
        p.pole?.step(d);
        const b = p.body;
        if (b) {
          if (b.knock > 1) {
            this.sound(p, b.p, b.knock);
            if (b.knock > 3) this.dust(b.p[0], b.p[1] - kind.half[1] * 0.8, b.p[2], b.knock);
          }
          b.knock = 0;
          // Lost (through the ground, or worse): straight back.
          if (!b.p.every(Number.isFinite) || b.p[1] < p.place.y - 6) {
            this.home(p);
            continue;
          }
        }
        // At rest and drawn so: nothing to send to the graphics chip again.
        const resting = (b?.asleep ?? true) && (p.pole?.asleep ?? true);
        if (resting && p.rested) continue;
        this.draw(p, kind.live, p.slot);
        p.rested = resting;
        kind.liveDirty = true;
      }
    }
    // The ones at rest away from their place go back after a while, once neither spot is in view.
    for (const p of this.away) {
      const resting = (p.body?.asleep ?? true) && (p.pole?.asleep ?? true);
      p.idle = resting ? p.idle + dt : 0;
      if (p.idle < RETURN) continue;
      if (!looked) {
        camera.updateWorldMatrix(true, false);
        this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        looked = true;
      }
      const eye = camera.position;
      const inView = (px: number, py: number, pz: number) =>
        Math.hypot(px - eye.x, pz - eye.z) < 250 && this.frustum.intersectsSphere(this.sphere.set(this.v.set(px, py, pz), 2));
      const unseen = (o: Prop) => {
        const [x, z, y0, y1] = this.where(o);
        return !inView(x, (y0 + y1) / 2, z) && !inView(o.place.x, o.place.y + 0.6, o.place.z);
      };
      // One of a stack: with the others, or the top one would hang in the air.
      const all = p.place.pile === undefined ? null : this.piles.get(p.place.pile)!;
      if (!all) {
        if (unseen(p)) this.home(p);
      } else if (all.every((o) => !o.away || (o.idle >= RETURN && unseen(o)))) for (const o of all) if (o.away) this.home(o);
    }
    // Small things only while one of them is near (looked at twice a second).
    this.looked += dt;
    const look = this.looked > 0.5;
    if (look) this.looked = 0;
    for (const kind of this.kinds.values()) {
      const off = !!kind.spec.fine && this.low;
      if (off && !kind.off) for (const p of kind.props) if (p.away) this.home(p);
      kind.off = off;
      const far = kind.spec.far;
      if (far && look) {
        const eye = camera.position;
        kind.close = kind.props.some((p) => (p.body ? Math.hypot(p.body.p[0] - eye.x, p.body.p[2] - eye.z) : Math.hypot(p.place.x - eye.x, p.place.z - eye.z)) < far);
      }
      kind.still.visible = !off && kind.close;
      const cap = this.low ? LIVE_LOW : LIVE;
      kind.live.castShadow = !this.low;
      // Where they stand they throw the sun's shadow too from Medium, a few dozen thousand triangles in all.
      kind.still.castShadow = !this.low && castsStandIns;
      if (kind.face) kind.face.castShadow = kind.still.castShadow && !!kind.face.customDepthMaterial;
      // Fewer may move on Low: those over the number go back to their place.
      for (let i = cap; i < LIVE; i++) {
        const p = kind.slots[i];
        if (p) this.home(p);
      }
      // As many drawn as the highest slot taken, none (hidden) when nothing moves: the empty ones cost nothing then.
      let top = 0;
      for (let i = 0; i < LIVE; i++) if (kind.slots[i]) top = i + 1;
      if (kind.live.count !== top) {
        kind.live.count = top;
        kind.liveDirty = true;
      }
      kind.live.visible = top > 0 && kind.close;
      if (kind.liveDirty) {
        kind.live.instanceMatrix.needsUpdate = true;
        if (kind.live.instanceColor) kind.live.instanceColor.needsUpdate = true;
        kind.live.computeBoundingSphere(); // for shots
        kind.liveDirty = false;
      }
      if (kind.face && kind.faceDirty) {
        kind.face.computeBoundingSphere(); // for shots
        kind.faceDirty = false;
      }
      if (kind.stillDirty) {
        kind.still.instanceMatrix.needsUpdate = true;
        kind.still.computeBoundingSphere();
        kind.stillDirty = false;
      }
    }
  }

  /** Those that move, and each with what it may knock into this frame: those near it, moving or not. */
  private pairUp(d: number): void {
    const { awake, bodies, first, second, pairs } = this;
    awake.length = bodies.length = first.length = second.length = pairs.length = 0;
    for (const p of this.away) {
      if (!p.body || p.body.asleep) continue;
      awake.push(p);
      bodies.push(p.body);
    }
    for (const p of awake) {
      const b = p.body!;
      const reach = p.kind.size + Math.hypot(b.v[0], b.v[1], b.v[2]) * d + 0.03;
      for (const o of this.near(b.p[0], b.p[2], reach + 1, this.beside)) {
        if (o === p || (o.body && !o.body.asleep && o.id < p.id)) continue; // (two that move: once)
        const [ox, oz] = o.body ? [o.body.p[0], o.body.p[2]] : [o.place.x, o.place.z];
        if (Math.abs(ox - b.p[0]) > reach + o.kind.size || Math.abs(oz - b.p[2]) > reach + o.kind.size) continue;
        if (pairs.length >= PAIRS) return;
        first.push(b);
        second.push(this.stand(o));
        pairs.push([p, o]);
      }
    }
  }

  /** Two of them met at `hard` m/s: both are heard, a post sways. */
  private metAt(p: Prop, o: Prop, hard: number): void {
    if (hard < 0.5 || !p.body) return;
    p.body.knock = Math.max(p.body.knock, hard);
    if (o.body) o.body.knock = Math.max(o.body.knock, hard);
    if (o.kind.spec.mode !== 'pole' || o.body || !this.wake(o)) return;
    const [dx, dz] = [o.place.x - p.body.p[0], o.place.z - p.body.p[2]];
    const l = Math.hypot(dx, dz) || 1;
    o.pole!.push(dx / l, dz / l, Math.min(3, (hard * p.kind.spec.mass) / 15));
    this.sound(o, [o.place.x, o.place.y + 0.6, o.place.z], hard * 0.7);
  }

  /** Dev build: how many are away from their place and how many move, per kind. */
  state(): Record<string, { count: number; away: number; moving: number }> {
    const out: Record<string, { count: number; away: number; moving: number }> = {};
    for (const [name, kind] of this.kinds) {
      out[name] = {
        count: kind.props.length,
        away: kind.props.filter((p) => p.away).length,
        moving: kind.props.filter((p) => (p.body && !p.body.asleep) || (p.pole && !p.pole.asleep)).length,
      };
    }
    return out;
  }

  /** Dev build: where each of a kind was put and is now (its middle on the plan, bottom, top), and whether it is away. */
  spots(name: string): { x: number; y: number; z: number; yaw: number; now: number[]; away: boolean }[] {
    return (this.kinds.get(name)?.props ?? []).map((p) => ({ x: p.place.x, y: p.place.y, z: p.place.z, yaw: p.place.yaw, now: this.where(p), away: p.away }));
  }

  /** Dev build: everything back in its place now. */
  tidy(): void {
    for (const p of [...this.away]) this.home(p);
  }
}

/** The street's and the gardens' loose things: one set for the page (world/roadside.ts and world/yard.ts add to it). */
export const looseProps = new LooseProps();

/**
 * A material that shows a part of its picture per instance (the uvRect attribute: u, v, width, height),
 * for the signs' faces: one draw call for all of them. Its shadow's material does the same (userData.depth: three's
 * own would cut each face out by the whole picture), so a round sign throws a round shadow.
 */
export function facesMaterial(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const rect = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 uvRect;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = uvRect.xy + uv * uvRect.zw;\n#endif');
  };
  material.onBeforeCompile = rect;
  material.customProgramCacheKey = () => 'loose-faces';
  const depth = new THREE.MeshDepthMaterial({ map: material.map, alphaTest: material.alphaTest, side: THREE.DoubleSide });
  depth.onBeforeCompile = rect;
  depth.customProgramCacheKey = () => 'loose-faces-depth';
  material.userData.depth = depth;
  return material;
}
