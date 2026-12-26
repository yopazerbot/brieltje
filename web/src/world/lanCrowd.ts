import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import PLACES from '../data/lan_hall_places.json';
import { CrowdHands, handPose, handRig, LIGHT_HAND, REAL_HAND, type HandGoal, type HandPose, type HandRig } from './crowdHands';
import { treatMaterial } from './treatModels';
import { TreatPool } from './treatPool';
import type { Extra, Villagers } from './villagers';

/**
 * Who is at the LAN party in the hall beside the school (world/lanParty.ts): fifteen at the tables, two on the stools, one behind
 * the bar and one who goes round with drinks. They are nobody of the village and have no names: drawn with the villagers' own
 * figures (world/villagers.ts Extra), on Medium and up and only while you are near.
 *
 * Everyone does small things of their own, as people at a table do: the left hand on the keys and the right one on the mouse, both
 * hands typing a line, a look at the neighbour's screen, leaning back a while, up at the big screen when its picture changes. Now
 * and then something goes right for one of the rows and their arms go up. Each has a pose over the one their clip has
 * (world/crowdHands.ts), eased from what they did into what they are to do, never at once. They look up when you come past.
 */

type Kind = 'man' | 'woman' | 'elder' | 'teen' | 'child';
const KIND = { man: 0, woman: 1, elder: 2, teen: 3, child: 4 } as const;
/** How big they are drawn: the children are ten and eleven, bigger than the village's own */
const SIZE: Record<Kind, number> = { man: 1, woman: 1, elder: 1, teen: 1, child: 1.17 };
/** Bits of a figure's extras (world/villagers.ts): a cap, glasses, two haircuts, a beard */
const [CAP, SPECS, HAIR_A, HAIR_B, BEARD] = [4, 16, 32, 64, 128];
type Who = readonly [kind: Kind, top: string, legs: string, extras: number];
/** At the tables, by their number in tools/lan_hall_plan.py (`who`, from 1) */
const AT_TABLES: readonly Who[] = [
  ['teen', '#3c5a86', '#2b2f3a', HAIR_A], ['child', '#c8503c', '#3a4a63', HAIR_B], ['man', '#4d5a48', '#33343a', BEARD | HAIR_A],
  ['teen', '#26282d', '#3f4a5c', CAP], ['woman', '#8c3f55', '#2c3444', HAIR_A], ['child', '#e0b23c', '#38455c', HAIR_A],
  ['man', '#6b7480', '#2e3138', SPECS | HAIR_B], ['teen', '#7a4a86', '#2a2c34', HAIR_B], ['child', '#4a8f7c', '#454b58', HAIR_A],
  ['woman', '#d8d2c4', '#39435a', SPECS | HAIR_B], ['teen', '#a63f35', '#2d3340', HAIR_A | SPECS], ['man', '#2f3c56', '#4a4640', HAIR_A],
  ['child', '#5877b4', '#3c3f4a', HAIR_B | SPECS], ['woman', '#3f7680', '#30323c', HAIR_A], ['teen', '#93a05a', '#34384a', HAIR_B],
];
const AT_BAR: readonly Who[] = [['elder', '#7d6a55', '#4a4640', SPECS], ['man', '#9a4f3a', '#34384a', HAIR_B]];
const BARKEEP: Who = ['woman', '#1f2a44', '#2a2c34', HAIR_B];
const WALKER: Who = ['man', '#c26a2e', '#2c3040', HAIR_A];
/** The seats' tops (m over the floor): the stacking chairs', the bar stools' (tools/lan_hall_things.py). The clip sits on one of 0.45 */
const CHAIR = 0.467, STOOL = 0.8, CLIP_SEAT = 0.45;
/** m from the keys' and the mouse's tops to the middle of what a hand closes round there */
const OVER_KEYS = 0.02, OVER_MOUSE = 0.018;
/** m: how far off their hands still move every frame, and up to where at all */
const NEAR = 11;
/** m/s of the one with the drinks, and how near you they wait for you to pass */
const PACE = 0.85, WAITS = 0.95;
/** s they stand at a table with the drinks */
const STANDS = 4.5;

type V3 = THREE.Vector3;
type Act = 'play' | 'type' | 'back' | 'watch' | 'talk';
interface Person {
  id: number;
  who: Who;
  kind: Kind;
  e: Extra;
  role: 'table' | 'bar' | 'keep' | 'walk';
  /** At a table: the keys, the mouse, the middle of the screen (world) */
  keys: [V3, V3] | null;
  mouse: V3 | null;
  screen: V3 | null;
  /** Who sits beside them */
  mate: Person | null;
  row: number;
  /** Which of the headsets is theirs (-1: none), where it is on their head (world), and whether it is drawn now */
  headset: number;
  wears: THREE.Matrix4;
  worn: boolean;
  now: HandPose;
  fresh: boolean;
  act: Act;
  /** When they go on to something else, when their arms go up (s, the crowd's clock) and for how long */
  until: number;
  cheer: number;
  glance: number;
  rest: number;
  /** The bone picture's row they were last written into */
  drawn: number;
  head: V3;
}

const lot = (n: number, k: number): number => {
  const x = Math.sin(n * 91.7 + k * 217.3) * 43758.5453;
  return x - Math.floor(x);
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const _want = handPose();
const [_v, _at, _s] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _q = new THREE.Quaternion();
const [_m, _inst, _head] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
const UP = new THREE.Vector3(0, 1, 0);

/** A headset as it sits on a head: its middle between the ears. */
function headset(color: string): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, c: string) => {
    const flat = g.index ? g.toNonIndexed() : g, n = flat.getAttribute('position').count, rgb = new THREE.Color(c);
    flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [rgb.r, rgb.g, rgb.b]).flat(), 3));
    return flat;
  };
  const cup = (x: number) => new THREE.CylinderGeometry(0.036, 0.04, 0.026, 14).rotateZ(Math.PI / 2).translate(x, 0, 0);
  const pad = (x: number) => new THREE.CylinderGeometry(0.032, 0.036, 0.014, 14).rotateZ(Math.PI / 2).translate(x, 0, 0);
  const parts = [
    paint(new THREE.TorusGeometry(0.102, 0.0085, 6, 22, Math.PI).scale(1, 1.2, 1.5), '#1c1d21'),
    paint(cup(0.1), color), paint(cup(-0.1), color), paint(pad(0.082), '#141518'), paint(pad(-0.082), '#141518'),
    paint(new THREE.CylinderGeometry(0.0028, 0.0028, 0.1, 5).rotateX(Math.PI / 2 - 0.35).translate(0.098, -0.03, 0.05), '#1c1d21'),
    paint(new THREE.SphereGeometry(0.008, 8, 6).translate(0.09, -0.046, 0.098), '#1c1d21'),
  ];
  for (const g of parts) g.deleteAttribute('uv');
  return mergeGeometries(parts)!;
}

/** The headsets in one mesh and one draw, each on a bone of its own, as the mugs are (world/treatPool.ts), and of their material. */
function headsets(colours: readonly string[]): THREE.SkinnedMesh {
  const all = colours.map((c, i) => {
    const g = headset(c), n = g.getAttribute('position').count;
    g.setAttribute('rough', new THREE.BufferAttribute(new Float32Array(n).fill(0.5), 1));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, k) => (k % 4 ? 0 : i)), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(n * 4).map((_, k) => (k % 4 ? 0 : 255)), 4, true));
    return g;
  });
  const bones = colours.map(() => new THREE.Bone());
  for (const b of bones) b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false;
  const mesh = new THREE.SkinnedMesh(mergeGeometries(all)!, treatMaterial());
  mesh.bindMode = 'detached';
  mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  mesh.frustumCulled = false; // they are where their bones are
  mesh.raycast = () => {};
  mesh.visible = false;
  mesh.userData.ignoreRay = mesh.userData.noAO = true;
  mesh.name = 'lan headsets';
  return mesh;
}
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Those who are drawn now: the villagers ask for them once a frame. */
let here: readonly Extra[] = [];
let known: Villagers | null = null;

export class LanCrowd {
  readonly group = new THREE.Group();
  /** Their arms went up just now: where (world), for the cheer */
  onCheer: (at: V3) => void = () => {};
  private readonly people: Person[] = [];
  private readonly drawn: Extra[] = [];
  private readonly hands: CrowdHands;
  private readonly rigs: (HandRig | null)[];
  private readonly pool = new TreatPool({ mug: 3 });
  private readonly headsets: THREE.SkinnedMesh;
  private readonly way: V3[];
  private to = 1;
  private stands = 0;
  private walked = 0;
  private clock = 0;
  private dt = 0;
  private frame = 0;
  private slot = 0;
  private fade = 0;
  private nextCheer = 9;
  private lookUp = -1;
  private me: V3 | null = null;
  private readonly big: V3;
  private readonly stride: { duration: number; dist: number } | null;

  private constructor(private readonly villagers: Villagers, got: NonNullable<ReturnType<Villagers['forLan']>>, o: V3) {
    this.hands = new CrowdHands(got.picture, got.lines);
    this.rigs = got.skins.map((s, k) => (k > 4 ? null : handRig(s as THREE.SkinnedMesh, `${got.names[k]}_`, got.tall[k])));
    const spot = (p: readonly number[]) => new THREE.Vector3(o.x + p[0], o.y + p[1], o.z + p[2]);
    const [dx, dz] = PLACES.into, along = Math.atan2(dx, dz);
    const colours: string[] = [];
    const add = (who: Who, role: Person['role'], at: V3, yaw: number, clip: string): Person => {
      const [name] = who;
      const id = this.people.length;
      const e: Extra = { kind: KIND[name], x: at.x, y: at.y, z: at.z, yaw, scale: SIZE[name] * (0.97 + 0.05 * lot(id, 1)), clip, time: 6 * lot(id, 2), pal: -1, fade: 0, flags: 0 };
      const p: Person = { id, who, kind: name, e, role, keys: null, mouse: null, screen: null, mate: null, row: -1, headset: -1, wears: new THREE.Matrix4(), worn: false, now: handPose(), fresh: true, act: 'play', until: 2 + 8 * lot(id, 3), cheer: -9, glance: -1, rest: 0, drawn: -1, head: new THREE.Vector3() };
      e.own = (_, a, b, mix, real) => this.pose(p, a, b, mix, real);
      this.people.push(p);
      return p;
    };
    const sat = (at: V3, seat: number, back: number) => new THREE.Vector3(at.x - dx * back, at.y + seat - CLIP_SEAT, at.z - dz * back);
    PLACES.places.forEach((q, i) => {
      const s = q as { who: number; seat: number[]; head: string; keys?: number[][]; mouse?: number[]; screen?: number[][] };
      if (!s.who || !s.keys || !s.screen) return;
      const who = AT_TABLES[(s.who - 1) % AT_TABLES.length], child = who[0] === 'child';
      const p = add(who, 'table', sat(spot(s.seat), CHAIR, child ? -0.13 : -0.02), along, 'Sit');
      p.keys = [spot(s.keys[0]), spot(s.keys[1])];
      p.mouse = spot(s.mouse!);
      p.screen = spot(s.screen[0]).add(spot(s.screen[2])).multiplyScalar(0.5);
      p.row = Math.floor(i / 8);
      if (s.head === 'on') p.headset = colours.push(['#2b2d33', '#b23a34', '#e8e6e0', '#2f6f9a'][i % 4]) - 1;
    });
    for (const p of this.people) p.mate = this.people.filter((q) => q !== p && q.row === p.row).sort((a, b) => gap(p, a) - gap(p, b))[0] ?? null;
    // At the bar they sit with their faces to it (−u), who is behind it stands with theirs to them.
    const [rx, rz] = PLACES.right, bar = Math.atan2(-rx, -rz);
    PLACES.bar.forEach((q, i) => {
      const at = spot(q);
      add(AT_BAR[i], 'bar', new THREE.Vector3(at.x, at.y + STOOL - CLIP_SEAT, at.z), bar + (i ? 0.5 : -0.45), 'Sit');
    });
    add(BARKEEP, 'keep', spot(PLACES.keep), bar + Math.PI, 'Idle');
    this.way = PLACES.round.map(spot);
    add(WALKER, 'walk', this.way[0].clone(), 0, 'Walk');
    this.stride = villagers.clipOf(KIND.man, 'Walk');
    const [a, , c] = PLACES.flats.big.map(spot);
    this.big = a.add(c).multiplyScalar(0.5);
    const mug = this.pool.mesh;
    this.pool.moveTo(this.way[1].x, o.y, this.way[1].z);
    this.headsets = headsets(colours);
    this.headsets.position.copy(mug.position);
    this.group.add(mug, this.headsets);
    if (known !== villagers) villagers.addExtras(() => here);
    known = villagers;
  }

  /** null: the village's people aren't in yet. `o`: the ground at the hall's origin. */
  static of(villagers: Villagers, o: V3): LanCrowd | null {
    const got = villagers.forLan();
    return got && new LanCrowd(villagers, got, o);
  }

  /**
   * Each frame: whether they are there now, your eyes when you are on foot, where the picture is seen from, and how their room is seen
   * from there (world/cafeRooms.ts sight). From the street they are drawn as people far off are, without what they hold.
   */
  step(dt: number, there: boolean, me: V3 | null, eye: V3, sight: 'none' | 'street' | 'whole'): void {
    this.dt = dt;
    this.clock += dt;
    this.frame++;
    this.slot = 0;
    this.me = me;
    this.fade = Math.max(0, Math.min(1, this.fade + (there ? dt : -dt) / 0.4));
    this.pool.begin();
    this.drawn.length = 0;
    here = this.drawn;
    if (this.fade <= 0) {
      this.undress();
      return;
    }
    if (!this.dress() || sight === 'none') return;
    this.cheers();
    for (const p of this.people) {
      p.e.fade = this.fade;
      p.e.glad = p.cheer > this.clock - 3 ? 0.9 : p.act === 'talk' ? 0.4 : 0.12;
      if (p.role === 'walk') this.walk(p);
      else p.e.time += dt;
      p.e.far = sight === 'street';
      p.worn = this.fade > 0.5 && p.head.distanceToSquared(eye) < 400;
      this.drawn.push(p.e);
    }
  }

  /** Their clothes' rows in the villagers' colours, while they are here; false: there is no room for them now. */
  private dress(): boolean {
    for (const p of this.people) {
      if (p.e.pal >= 0) continue;
      const [name, top, legs, flags] = p.who, got = this.villagers.dressRow(KIND[name], { 2: top, 3: legs }, flags);
      if (!got) return this.undress(), false;
      (p.e.pal = got.pal), (p.e.flags = got.flags);
    }
    return true;
  }

  private undress(): void {
    for (const { e } of this.people) if (e.pal >= 0) this.villagers.freeRow(e.pal), (e.pal = -1);
  }

  /** After the villagers have been drawn from it all. */
  end(): void {
    this.hands.done();
    this.pool.end();
    const { visible } = this.group, o = this.headsets.position;
    let any = false;
    for (const p of this.people) {
      if (p.headset < 0) continue;
      const on = visible && p.worn && this.drawn.length > 0, at = this.headsets.skeleton.bones[p.headset].matrixWorld.copy(on ? p.wears : GONE);
      if (on) (at.elements[12] -= o.x), (at.elements[13] -= o.y), (at.elements[14] -= o.z);
      any ||= on;
    }
    this.headsets.visible = any;
  }

  /** The big screen shows another picture: some look up. */
  changed(): void {
    this.lookUp = this.clock;
  }

  /** Now and then it goes well for a row, or for half the hall: up with the arms, one after the other. */
  private cheers(): void {
    if (this.clock < this.nextCheer) return;
    this.nextCheer = this.clock + 24 + Math.random() * 34;
    const row = Math.floor(Math.random() * 4), all = Math.random() < 0.3;
    let at: V3 | null = null;
    for (const p of this.people) {
      if (p.role !== 'table' || !(all || p.row === row) || Math.random() < 0.18) continue;
      p.cheer = this.clock + Math.random() * 0.55;
      at = p.head;
    }
    if (at) this.onCheer(at);
  }

  /** The one with the drinks goes round: along the aisle, stands at a table, on to the next; waits for you when you are in the way. */
  private walk(p: Person): void {
    const { e } = p, to = this.way[this.to];
    const [dx, dz] = [to.x - e.x, to.z - e.z], left = Math.hypot(dx, dz);
    const turn = (yaw: number, k: number) => (e.yaw += Math.atan2(Math.sin(yaw - e.yaw), Math.cos(yaw - e.yaw)) * (1 - Math.exp(-this.dt * k)));
    this.stands = Math.max(0, this.stands - this.dt);
    const me = this.me, way = me ? [me.x - e.x, me.z - e.z] : null;
    const block = !!way && Math.hypot(way[0], way[1]) < WAITS && way[0] * dx + way[1] * dz > 0;
    const go = this.stands <= 0 && !block;
    const clip = go ? 'Walk' : 'Idle';
    if (clip !== e.clip) Object.assign(e, { from: e.clip, fromTime: e.time, clip, time: go ? this.walked : 0, blend: 0 });
    if ((e.blend ?? 1) < 1) e.blend = Math.min(1, (e.blend ?? 1) + this.dt / 0.3);
    if (!go) {
      e.time += this.dt;
      return;
    }
    turn(Math.atan2(dx, dz), 6);
    const step = Math.min(left, PACE * this.dt);
    e.x += (dx / (left || 1)) * step;
    e.z += (dz / (left || 1)) * step;
    const s = this.stride;
    this.walked = e.time += s && s.dist > 0.1 ? (step * s.duration) / (s.dist * e.scale) : this.dt;
    if (left - step > 0.03) return;
    // A stop beside the aisle is a table: there they stand a while.
    const from = this.way[(this.to + this.way.length - 1) % this.way.length], next = this.way[(this.to + 1) % this.way.length];
    if (Math.hypot(next.x - from.x, next.z - from.z) < 0.3) this.stands = STANDS;
    this.to = (this.to + 1) % this.way.length;
  }

  /** Someone's row in the picture of bones, over their clip's `a` and `b` mixed by `mix`; -1: as the clip has it. */
  private pose(p: Person, a: number, b: number, mix: number, real: boolean): number {
    const rig = this.rigs[p.e.kind], { e } = p, slot = this.slot++;
    if (!rig || slot >= this.hands.size) return -1;
    p.head.set(e.x, e.y + (e.clip === 'Sit' ? 1.22 : 1.62) * e.scale * (rig.rest[rig.head * 3 + 1] / 1.594), e.z);
    // Further off a third of them at a time: they sit, nobody sees it.
    const far = this.me ? p.head.distanceTo(this.me) : 99;
    if (p.role !== 'walk' && far > NEAR && p.drawn >= 0 && (slot + this.frame) % 3 && !p.fresh) return p.drawn;
    const w = _want;
    w.lean = w.twist = w.look = w.yaw = w.pitch = 0;
    for (const g of w.hands) (g.w = 0), (g.mouth = 0), (g.tip = 0), (g.pinch = 0), g.up.set(0, 1, 0), g.along.set(0, 0, 1);
    let mugs = 0;
    if (p.role === 'table') this.table(p, w);
    else if (p.role === 'bar') (mugs = p.id % 2 ? 2 : 0), this.guest(p, w, mugs);
    else if (p.role === 'keep') (mugs = 2), this.keep(p, w);
    else (mugs = 3), this.tray(w);
    if (this.notice(p, p.role === 'table' ? 2.6 : 4)) this.lookAt(p, this.me!, 0.85, w);
    this.ease(p, w, far > NEAR ? 3 : 1);
    p.drawn = this.hands.pose(rig, slot, a, b, mix, p.now, real ? REAL_HAND : LIGHT_HAND);
    _inst.compose(_v.set(e.x, e.y, e.z), _q.setFromAxisAngle(UP, e.yaw), _s.setScalar(e.scale));
    for (const side of [0, 1] as const) if (!e.far && mugs & (1 << side)) this.pool.put('mug', _m.multiplyMatrices(_inst, this.hands.held[side]), 0.8);
    if (p.headset >= 0) {
      const [x, y, z] = [0, 1, 2].map((k) => rig.rest[rig.head * 3 + k]), big = p.kind === 'child' ? 0.9 : 0.93;
      p.wears.multiplyMatrices(_inst, this.hands.headAt(rig, _head)).multiply(_m.makeScale(big, big, big).setPosition(x, y + (p.kind === 'child' ? 0.075 : 0.085), z + 0.012));
    }
    return p.drawn;
  }

  /** At the keys. */
  private table(p: Person, w: HandPose): void {
    const t = this.clock, { id } = p, h = this.big;
    if (t > p.until) {
      const r = Math.random();
      p.act = r < 0.5 ? 'play' : r < 0.68 ? 'type' : r < 0.8 ? 'back' : r < 0.9 ? 'watch' : 'talk';
      p.until = t + (p.act === 'play' ? 9 + 14 * Math.random() : 3 + 5 * Math.random());
    }
    const up = t - p.cheer;
    if (up > 0 && up < 2.6) return this.cheer(p, w, up);
    // Bent to the screen a little, each in their own way; more when it matters.
    const keen = 0.5 + 0.5 * Math.sin(t * 0.21 + id * 1.9), child = p.kind === 'child';
    const [l, r] = w.hands;
    if (p.act === 'back') {
      w.lean = -0.1;
      this.lookAt(p, p.screen!, 0.7, w);
      if (id % 3 === 0) this.keysOf(p, l, 0, 0.6); // one hand stays
      return;
    }
    w.lean = (child ? 0.16 : 0.13) + 0.09 * keen + 0.012 * Math.sin(t * 1.7 + id);
    w.twist = 0.04 * Math.sin(t * 0.37 + id * 2.3);
    const typing = p.act === 'type';
    this.keysOf(p, l, 0, 1, typing ? 1 : 0.3);
    if (typing) this.keysOf(p, r, 1, 1, 1);
    else {
      // The mouse goes about in small strokes, stops, and is lifted back.
      const m = p.mouse!, s = t * (1.1 + 0.5 * lot(id, 5)) + id * 3, go = Math.sin(s) * Math.sin(s * 0.37 + id);
      r.w = 1;
      this.own(p.e, _at.set(m.x, m.y + OVER_MOUSE, m.z), r.at);
      r.at.x += 0.03 * go;
      r.at.z += 0.016 * Math.sin(s * 1.63);
      r.up.set(1, 0.12, 0.05);
      r.along.set(0.12, -0.16, 1);
      r.r = 0.02;
      r.pinch = 0;
    }
    if (p.act === 'watch' || (this.lookUp > 0 && t - this.lookUp < 2.6 && lot(id, Math.floor(this.lookUp)) < 0.35)) this.lookAt(p, h, 0.8, w);
    else if (p.act === 'talk' && p.mate) {
      this.lookAt(p, p.mate.head, 0.75, w);
      w.twist += 0.16 * Math.sign(w.yaw);
    } else this.lookAt(p, _at.copy(p.screen!).setY(p.screen!.y + 0.02 * Math.sin(t * 0.9 + id)), 0.8, w);
  }

  /** Hand `side` on the keys, `much` of it; `busy`: how much the fingers go up and down. */
  private keysOf(p: Person, g: HandGoal, side: 0 | 1, much: number, busy = 0): void {
    const t = this.clock, k = p.keys![side], s = side ? 1 : -1;
    g.w = much;
    this.own(p.e, _at.set(k.x, k.y + OVER_KEYS, k.z), g.at);
    const beat = Math.sin(t * (9 + 3 * lot(p.id, 11 + side)) + side * 2 + p.id) * Math.sin(t * 2.3 + p.id + side);
    g.at.y += 0.006 * busy * Math.max(0, beat) / p.e.scale;
    g.at.x += 0.022 * busy * Math.sin(t * 1.9 + p.id * 1.3 + side * 2) * s;
    g.up.set(s, 0.1, 0.12 * s);
    g.along.set(-0.14 * s, -0.2 + 0.09 * busy * beat, 1);
    g.r = 0.012;
    g.pinch = 0.45;
  }

  /** Up with the arms, shaken twice, and down. */
  private cheer(p: Person, w: HandPose, s: number): void {
    const k = smooth(0, 0.25, s) * (1 - smooth(1.9, 2.5, s)), pump = Math.sin(s * 9 + p.id) * 0.045, both = lot(p.id, 4) < 0.65;
    w.lean = -0.06;
    for (const side of [0, 1] as const) {
      if (!both && side === (p.id & 1)) continue;
      const g = w.hands[side], o = side ? -1 : 1;
      g.w = k;
      g.at.set(0.3 * o, 1.5 + pump, 0.17).multiplyScalar((this.rigs[p.e.kind]!.rest[this.rigs[p.e.kind]!.head * 3 + 1]) / 1.594);
      g.up.set(-o, 0.1, 0);
      g.along.set(0.05 * o, 1, 0.12);
      g.r = 0.03;
    }
    this.lookAt(p, lot(p.id, 9) < 0.5 && p.mate ? p.mate.head : this.big, 0.7, w);
  }

  /** On a stool, with a mug or without: a sip now and then, and a word with the other. */
  private guest(p: Person, w: HandPose, mugs: number): void {
    const t = this.clock + p.id * 3.7, u = t % 11, g = w.hands[1], other = this.people.find((q) => q.role === 'bar' && q !== p);
    w.lean = 0.06;
    if (mugs) {
      const sip = smooth(5.2, 6, u) * (1 - smooth(7.4, 8.2, u));
      g.w = 1;
      g.at.set(-0.13, 1.0, 0.33);
      g.along.set(0.42, 0, 0.9);
      g.r = 0.042;
      g.mouth = sip;
      g.tip = 0.5 * sip;
      g.rim = [0.045, 0.045];
    }
    if (other && u < 5) this.lookAt(p, other.head, 0.8, w);
    else if (u > 8.4) this.lookAt(p, this.big, 0.75, w);
  }

  /** Behind the bar: a mug rubbed dry, a look over the hall. */
  private keep(p: Person, w: HandPose): void {
    const t = this.clock, [l, r] = w.hands;
    r.w = l.w = 1;
    r.at.set(-0.06, 1.12, 0.29);
    r.along.set(0.6, 0, 0.8);
    r.r = 0.042;
    l.at.set(0.05 + 0.03 * Math.sin(t * 4.2), 1.13 + 0.025 * Math.cos(t * 4.2), 0.3);
    l.along.set(-0.8, 0.1, 0.55);
    l.r = 0.05;
    w.lean = 0.05;
    const u = t % 13;
    if (u < 7) this.lookAt(p, _at.set(p.e.x + Math.sin(p.e.yaw) * 0.5, p.e.y + 1.1, p.e.z + Math.cos(p.e.yaw) * 0.5), 0.6, w);
    else this.lookAt(p, this.big, 0.8, w);
  }

  /** A mug in each hand, held level before them. */
  private tray(w: HandPose): void {
    for (const side of [0, 1] as const) {
      const g = w.hands[side], o = side ? -1 : 1;
      g.w = 1;
      g.at.set(0.16 * o, 1.13 + 0.006 * Math.sin(this.clock * 6 + side), 0.31);
      g.up.set(0, 1, 0.05);
      g.along.set(-0.4 * o, 0, 0.9);
      g.r = 0.042;
    }
  }

  /** You close by: they look up now and then, for a second or two. */
  private notice(p: Person, reach: number): boolean {
    const me = this.me;
    if (!me || Math.hypot(me.x - p.head.x, me.z - p.head.z) > reach || p.cheer > this.clock - 2.6) return false;
    if (this.clock > p.rest) {
      p.glance = this.clock + 1 + Math.random() * 1.8;
      p.rest = p.glance + 6 + Math.random() * 12;
    }
    return this.clock < p.glance;
  }

  private lookAt(p: Person, to: V3, much: number, w: HandPose): void {
    const { e, head } = p, [dx, dy, dz] = [to.x - head.x, to.y - head.y, to.z - head.z], [c, s] = [Math.cos(e.yaw), Math.sin(e.yaw)];
    const yaw = Math.atan2(dx * c - dz * s, dx * s + dz * c);
    if (Math.abs(yaw) > 2) return;
    w.yaw = Math.max(-1.1, Math.min(1.1, yaw));
    w.pitch = Math.max(-0.42, Math.min(0.4, Math.atan2(dy, Math.hypot(dx, dz))));
    w.look = much;
  }

  /** A place in the world in someone's own frame, at rest size. */
  private own(e: Extra, at: V3, out: V3): V3 {
    const [dx, dz] = [at.x - e.x, at.z - e.z], c = Math.cos(e.yaw), s = Math.sin(e.yaw);
    return out.set(dx * c - dz * s, at.y - e.y, dx * s + dz * c).divideScalar(e.scale);
  }

  /** What they do goes over into what they are to do (world/marketPeople.ts has the same). `turns`: a frame of theirs is so many. */
  private ease(p: Person, w: HandPose, turns: number): void {
    const n = p.now, dt = this.dt * turns;
    const quick = p.fresh ? 1 : 1 - Math.exp(-dt * 11), slow = p.fresh ? 1 : 1 - Math.exp(-dt * 4.2);
    p.fresh = false;
    n.lean += (w.lean - n.lean) * slow;
    n.twist += (w.twist - n.twist) * slow;
    if (n.look < 0.02) (n.yaw = w.yaw), (n.pitch = w.pitch);
    n.look += (w.look - n.look) * slow;
    if (w.look > 0) (n.yaw += (w.yaw - n.yaw) * slow), (n.pitch += (w.pitch - n.pitch) * slow);
    n.hands.forEach((g, i) => {
      const to = w.hands[i];
      if (to.w > 0) {
        const k = g.w < 0.03 ? 1 : quick;
        g.at.lerp(to.at, k);
        g.up.lerp(to.up, k);
        g.along.lerp(to.along, k);
        (g.r = to.r), (g.rim = to.rim);
        g.pinch += (to.pinch - g.pinch) * k;
        g.tip += (to.tip - g.tip) * k;
      }
      g.mouth += (to.mouth - g.mouth) * quick;
      g.w += (to.w - g.w) * (to.w > g.w ? slow : quick * 0.5);
    });
  }

  /** The nearest row's middle to `eye`, between the faces and their screens: where the screens' light falls on them. */
  lit(eye: V3, out: V3): V3 {
    let best = Infinity, row = 0, left = 0;
    for (const p of this.people) if (p.role === 'table' && p.head.distanceTo(eye) < best) (best = p.head.distanceTo(eye)), (row = p.row), (left = p.id);
    const near = this.people.filter((p) => p.role === 'table' && p.row === row && p.head.distanceTo(this.people[left].head) < 2.6);
    out.set(0, 0, 0);
    for (const p of near) out.addScaledVector(p.screen!, 1 / near.length);
    return out;
  }
}
const gap = (a: Person, b: Person) => Math.hypot(a.e.x - b.e.x, a.e.z - b.e.z);
