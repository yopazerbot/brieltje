import * as THREE from 'three';
import { BINS, TABLES } from '../../shared/christmasMarket.mjs';
import { CHALETS } from '../../shared/christmasMarket.mjs';
import { atStall, TREATS } from '../../shared/marketPeople.mjs';
import { beforeStall, counterAt, readTreat, type Held } from '../../shared/treats.mjs';
import { ASK_S, HAND_OVER, stands, THING } from '../world/marketStands';
import { MUG, toLips, WAFFLE } from '../world/treatModels';
import { TreatPool, type Thing } from '../world/treatPool';
import type { Holding } from './held';
import { bite, paper, setDown, sip } from './treatSound';

/**
 * Hot chocolate at the Christmas market (Yoshi, 24 Dec 2026: "fun but in-theme things to include in the game for people to
 * interact with"). At a counter the use key asks for what is sold there; its seller makes it (world/marketPeople.ts) and holds it
 * out, your hand takes it and has it from then on, wherever you walk. The fire key takes a sip, and now and then you do so by
 * yourself; it gets emptier. A table, a bin or the counter takes it back. Nothing costs anything and nothing is won.
 *
 * One hand is busy with it: no gun and a mug together (main.ts `holdsFire`), and it is gone as soon as you take up a gun, climb,
 * swim, drive or fly. Out of your own eyes you see your own figure's hand (world/footCam.ts), as at the café's drums.
 *
 * Together the server has the last word on who holds what (server/treats.mjs) and tells the others in the ticks; they see your
 * figure hold it and drink. Never on a phone, as the toys (toys/toys.ts); not in Zombies, nor in a game: the market isn't there.
 */

/** s a sip or a bite takes, how far through it the drink goes, and how long you wait before you take one by yourself. */
const SIP = { s: 2.3, at: 0.52, by: [11, 19] } as const;
/** s to take hold of it over the counter, to put it down and to let the hand go down again */
const REACH = 0.6;
const DOWN = { at: 0.55, s: 1.05 };
/** m: a table, a bin within reach (from its middle); how far off somebody's treat is drawn; how long what you put down stays (s) */
const NEAR = 1.25;
const DRAWN = 55;
const STAYS = 120;
/** m from the counters: an empty one is put away by itself there */
const HOME = 40;
/** m over the ground: a standing table's top, a counter's, a bin's rim */
const TOPS = { table: 1.1, counter: 1.025, bin: 0.92 };
/** Before the chest of a figure seen from outside (right, up, ahead of its upper chest's joint, m); before your own eyes; and at your lips there */
const AT: Partial<Record<Thing, readonly [number, number, number]>> = { cone: [0.13, -0.16, 0.3], bauble: [0.15, -0.02, 0.34] };
const AT_ELSE = [0.15, -0.13, 0.3] as const;
const EYES = new THREE.Vector3(0.17, -0.2, -0.42);
const LIPS = new THREE.Vector3(0.012, -0.125, -0.15);
/** How thick it is where the hand has it, whether the hand lies flat along it, and how far its middle is over the hand's (m) */
const GRIP: Partial<Record<Thing, readonly [r: number, flat: number, over: number]>> = { mug: [MUG.r, 0, 0.012], waffle: [WAFFLE.thick / 2, 1, 0], cone: [0.031, 0, 0], candle: [0.036, 0, 0], bauble: [0.004, 0, 0] };

const UP = new THREE.Vector3(0, 1, 0);
const [_v, _fwd, _side, _up, _p] = Array.from({ length: 5 }, () => new THREE.Vector3());
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One hand with something in it: yours, or another player's. */
class Hand implements Holding {
  w = 0;
  r = 0.04;
  flat = 0;
  at: Holding['at'] = AT_ELSE;
  mouth = 0;
  tip = 0;
  rim: Holding['rim'] = [0, 0];
  out = 0;
  readonly place = new THREE.Vector3();
  readonly stand = new THREE.Vector3(0, 1, 0);
  readonly along = new THREE.Vector3(0, 0, -1);
  eyes = false;
  readonly held = new THREE.Matrix4();
  drawn = 0;

  /** How far the thing's middle is over the hand's (m) */
  over = 0;
  item = 0;
  left = 0;
  /** What is in it as drawn: a sip goes down slowly */
  shown = 1;
  /** s into a sip; -1: not at one */
  sip = -1;
  /** Out to a place in the world this much, and where: the counter, a table */
  reach = 0;
  readonly goal = new THREE.Vector3();
  readonly way = new THREE.Vector3(0, 0, -1);
  /** Whether it is in the hand (it reaches out empty) */
  has = false;
  /** `drawn` at the last look, and s since it changed */
  seen = 0;
  still = 9;
  /** The bob of your own steps, before your own eyes */
  bob = 0;

  take(item: number, left: number): void {
    const thing = THING[item]!, [r, flat, over] = GRIP[thing]!;
    Object.assign(this, { item, left, has: true, sip: -1, shown: TREATS[item]!.n ? left / TREATS[item]!.n : 1, r, flat, over, at: AT[thing] ?? AT_ELSE });
  }

  /** One frame: up or down, a sip further. `want`: how much the hand is to be up. True at the moment the sip is taken. */
  step(dt: number, want: number): boolean {
    this.w += Math.sign(want - this.w) * Math.min(Math.abs(want - this.w), dt / 0.32);
    const n = TREATS[this.item]?.n ?? 0;
    this.shown += ((n ? this.left / n : 1) - this.shown) * (1 - Math.exp(-dt * 5));
    let took = false;
    this.mouth = this.tip = 0;
    if (this.sip >= 0) {
      const was = this.sip / SIP.s;
      this.sip += dt;
      const u = this.sip / SIP.s;
      took = was < SIP.at && u >= SIP.at;
      if (u >= 1 || !this.has) this.sip = -1;
      else {
        toLips(THING[this.item]!, u, this.shown, this);
        this.rim = [this.rim[0] + this.over, this.rim[1]];
      }
    }
    this.out = smooth(0, 1, this.reach);
    if (!this.eyes) (this.place.copy(this.goal), this.stand.copy(UP), this.along.copy(this.way));
    this.still = this.drawn === this.seen ? this.still + dt : 0;
    this.seen = this.drawn;
    return took;
  }

  /** Out of your own eyes: where it is before the camera, that goes with the view and a little behind it. */
  see(camera: THREE.Object3D): void {
    camera.getWorldQuaternion(_q);
    _fwd.set(0, 0, -1).applyQuaternion(_q);
    _side.set(1, 0, 0).applyQuaternion(_q);
    _up.set(0, 1, 0).applyQuaternion(_q);
    const m = this.mouth, b = Math.sin(this.bob), c = Math.cos(this.bob * 2);
    _p.copy(EYES).lerp(LIPS, m);
    // On its way up it swings out a little, not straight at the face.
    _p.y -= 0.03 * Math.sin(Math.PI * m);
    _p.x += 0.007 * b * (1 - m);
    _p.y += 0.006 * c * (1 - m) - 0.28 * (1 - smooth(0, 1, this.w));
    this.place.copy(camera.position).addScaledVector(_side, _p.x).addScaledVector(_up, _p.y).addScaledVector(_fwd, -_p.z);
    // It stands as it would in the world, tipped to the lips by the view's own way.
    this.stand.copy(UP).lerp(_up, 0.35 + 0.65 * m).normalize().multiplyScalar(Math.cos(this.tip)).addScaledVector(_fwd, -Math.sin(this.tip));
    this.along.copy(_fwd).addScaledVector(_side, -0.45 - 0.45 * m);
    const o = smooth(0, 1, this.reach);
    this.place.lerp(this.goal, o);
    this.stand.lerp(UP, o).normalize();
    this.along.lerp(this.way, o);
    this.out = 1;
  }

  /** The thing itself, over the middle of the hand. */
  get thing(): THREE.Matrix4 {
    const e = _m.copy(this.held).elements;
    for (const i of [0, 1, 2]) e[12 + i] += e[4 + i] * this.over;
    return _m;
  }

  /** How far its handle is turned round, ahead and away from the face. */
  get turn(): number {
    return THING[this.item] === 'mug' ? -0.7 - 0.9 * this.mouth : 0;
  }
}

/** What the use key does by a stall, a table or a bin. */
interface Offer {
  how: 'take' | 'table' | 'counter' | 'bin';
  item: number;
  at: THREE.Vector3;
}
/** The keys it takes before a gun does (controls/input.ts). */
interface Keys {
  clickPressed: boolean;
  fireHeld: boolean;
  aimHeld: boolean;
  throwPressed: boolean;
  reloadPressed: boolean;
  weaponSlot: number;
  weaponCycle: number;
}
interface Other {
  hand: Hand;
  code: number;
  at: number;
}

export class Treats {
  readonly group = new THREE.Group();
  /** The use key's thing here, looked up each frame (`look`) */
  near: Offer | null = null;
  send: (m: Record<string, unknown>) => void = () => {};
  /** You look out of your own eyes, not from behind your figure */
  eyes: () => boolean = () => true;
  compile: (root: THREE.Object3D) => Promise<unknown> = async () => {};
  /** Your own figure made, for its hand before your eyes (world/footCam.ts) */
  ready: () => void = () => {};

  private readonly mine = new Hand();
  /** Asked for at a counter: since when (s) */
  private ask: { stall: number; item: number; t: number } | null = null;
  /** On its way down onto something: since when (s) */
  private down: { t: number; to: Offer } | null = null;
  private wait = 0;
  /** You have been off from the counters with it, or it is empty: they take it back */
  private away = false;
  private told = 0;
  private others = new Map<string, Other>();
  private left: { thing: Thing; left: number; at: THREE.Matrix4; until: number }[] = [];
  /** Yours, finer, and everyone else's with what was put down */
  private pools: [TreatPool, TreatPool] | null = null;
  private made = false;
  private clock = 0;

  constructor() {
    this.group.name = 'treats-held';
  }

  /** Your hand is at it: asked for, carried, on its way down. */
  get busy(): boolean {
    return !!this.ask || this.mine.has || !!this.down;
  }

  /** For your own figure (main.ts footNow); null: both hands free. */
  get hold(): Holding | null {
    return this.busy || this.mine.w > 0.01 ? this.mine : null;
  }

  /** Your own figure shows before your own eyes meanwhile (world/footCam.ts). */
  get film(): { p: THREE.Vector3; q: THREE.Quaternion; fov: number; w: number; stays: true } | null {
    return this.hold && this.eyes() ? this.stays : null;
  }
  private readonly stays = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 60, w: 1, stays: true as const };

  /** What the use key does for someone standing there at `pace` m/s: ask for what is sold here, or put down what they have. */
  look(p: { x: number; z: number; feet: number; yaw: number }, pace: number): Offer | null {
    this.near = null;
    if (!stands.on || this.ask || this.down || pace > 2.4) return null;
    const ahead = (x: number, z: number) => {
      const [dx, dz] = [x - p.x, z - p.z], d = Math.hypot(dx, dz) || 1;
      return (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d;
    };
    const i = counterAt(p.x, p.z);
    const floor = i >= 0 ? stands.floors[i] - 0.12 : p.feet;
    if (Math.abs(p.feet - floor) > 0.6) return null;
    if (this.mine.has) {
      const near = (list: readonly { x: number; z: number }[]) => list.find((t) => Math.hypot(t.x - p.x, t.z - p.z) < NEAR && ahead(t.x, t.z) > 0.55);
      const bin = near(BINS), table = near(TABLES);
      const to = (how: Offer['how'], x: number, z: number, y: number): Offer => ({ how, item: this.mine.item, at: new THREE.Vector3(x, y, z) });
      if (bin) this.near = to('bin', bin.x, bin.z, p.feet + TOPS.bin);
      else if (table) {
        // On its near side, a little to the right of the way you look, clear of the lantern in the middle.
        const [dx, dz] = [p.x - table.x, p.z - table.z], d = Math.hypot(dx, dz) || 1;
        this.near = to('table', table.x + (dx / d) * 0.22 - (dz / d) * -0.1, table.z + (dz / d) * 0.22 + (dx / d) * -0.1, p.feet + TOPS.table);
      } else if (i >= 0 && this.away && this.faces(i, p)) {
        const [u] = beforeStall(i, p.x, p.z), [x, z] = atStall(CHALETS[i], Math.max(-0.2, Math.min(0.9, u + 0.12)), 0.1);
        this.near = to('counter', x, z, floor + TOPS.counter);
      }
      return this.near;
    }
    const item = SOLD[i];
    if (!item || !this.faces(i, p)) return null;
    const [x, z] = atStall(CHALETS[i], HAND_OVER[0], HAND_OVER[2]);
    return (this.near = { how: 'take', item, at: new THREE.Vector3(x, floor + HAND_OVER[1], z) });
  }

  private faces(i: number, p: { yaw: number }): boolean {
    const c = CHALETS[i];
    return Math.sin(p.yaw) * Math.sin(c.face) + Math.cos(p.yaw) * Math.cos(c.face) > 0.5;
  }

  /** The use key. */
  use(): void {
    const n = this.near;
    if (!n) return;
    this.near = null;
    const h = this.mine;
    h.goal.copy(n.at);
    if (n.how === 'take') {
      const stall = TREATS[n.item]!.stall;
      this.ask = stands.ask = { stall, item: n.item, t: 0 };
      h.take(n.item, 0);
      h.has = false;
      const c = CHALETS[stall];
      h.way.set(-Math.sin(c.face), 0, -Math.cos(c.face));
    } else {
      this.down = { t: 0, to: n };
      h.sip = -1;
      h.goal.y += n.how === 'bin' ? 0.1 : THING[h.item] === 'mug' ? MUG.h / 2 + 0.004 - h.over : 0.05;
    }
  }

  /** A sip or a bite. */
  sip(): void {
    const h = this.mine;
    if (!h.has || this.down || h.sip >= 0 || h.left < 1) return;
    h.sip = 0;
    this.wait = 0;
    this.told++;
  }

  /**
   * The keys, before a gun gets them: the fire key takes a sip; aiming, reloading, a throw or another gun puts it away and
   * the gun comes up. `free`: on your own feet, on the ground, in no game; `guns`: you have them on you.
   */
  keys(f: Keys, free: boolean, guns: boolean): void {
    if (!this.busy) return;
    if (!free || (guns && (f.weaponSlot || f.weaponCycle || f.aimHeld || f.throwPressed || f.reloadPressed))) return this.drop();
    if (f.clickPressed) this.sip();
    f.clickPressed = f.fireHeld = false;
  }

  /** Let go of it at once. */
  drop(): void {
    if (!this.busy) return;
    if (this.mine.has) this.send({ t: 'treat', do: 'down' });
    this.over();
  }

  private over(): void {
    this.ask = this.down = stands.ask = null;
    this.mine.has = false;
    this.mine.sip = -1;
  }

  /** The first times: how to take a sip. */
  get telling(): boolean {
    return this.mine.has && !this.down && this.mine.sip < 0 && this.mine.left > 0 && this.told < 2;
  }

  /** Another player's hand: what the server says they hold (shared/treats.mjs), for their figure; null: nothing. */
  other(name: string, code: number, dt: number): Holding | null {
    let o = this.others.get(name);
    if (!code && !o) return null;
    if (!o) this.others.set(name, (o = { hand: new Hand(), code: 0, at: 0 }));
    const h = o.hand;
    o.at = this.clock;
    if (code !== o.code) {
      const now: Held | null = readTreat(code);
      if (!now) h.has = false;
      else if (!h.has || now.item !== h.item || now.left > h.left) h.take(now.item, now.left);
      else {
        h.left = now.left;
        h.sip = SIP.s * (SIP.at - 0.32); // theirs is under way already
      }
      o.code = code;
    }
    if (h.step(dt, h.has ? 1 : 0)) this.heard(h, 0.7);
    if (!h.has && h.w <= 0) {
      this.others.delete(name);
      return null;
    }
    return h;
  }

  private heard(h: Hand, loud: number): void {
    const at = _v.setFromMatrixPosition(h.held);
    if (THING[h.item] === 'mug') sip(at, loud);
    else bite(at, 1, loud);
  }

  /** Once a frame, after every figure is posed. `camera`: where it is drawn from; `me`: how fast you go, on foot. */
  update(dt: number, camera: THREE.Vector3, pace: number): void {
    this.clock += dt;
    const h = this.mine;
    if (!stands.on && this.ask) this.over();
    h.eyes = this.eyes();
    if (this.ask) {
      this.ask.t += dt;
      const c = CHALETS[this.ask.stall];
      if (Math.hypot(camera.x - c.x, camera.z - c.z) > 5) this.over(); // walked off
      else if (this.ask.t >= ASK_S.have) {
        // It is yours: the seller lets go.
        const item = this.ask.item;
        h.take(item, TREATS[item]!.n);
        this.send({ t: 'treat', do: 'take', at: item });
        this.ask = stands.ask = null;
        this.wait = -3;
        this.away = false;
        if (THING[item] !== 'mug') paper(h.goal, 0.8);
      }
    }
    if (this.down) {
      const d = this.down;
      d.t += dt;
      if (d.t >= DOWN.at && h.has) {
        const thing = THING[h.item]!;
        if (d.to.how !== 'bin') {
          this.left.push({ thing, left: h.shown, at: new THREE.Matrix4().makeRotationY(Math.random() * 6).setPosition(h.goal.x, h.goal.y + h.over, h.goal.z), until: this.clock + STAYS });
          if (this.left.length > 4) this.left.shift();
        }
        if (thing === 'mug') setDown(h.goal);
        else paper(h.goal);
        h.has = false;
        this.send({ t: 'treat', do: 'down' });
      }
      if (d.t >= DOWN.s) this.down = null;
    }
    // Out over the counter as it is held out, onto the table; back from it with the thing, or empty.
    const out = this.ask ? smooth(ASK_S.out - 0.5, ASK_S.out + 0.35, this.ask.t) : this.down ? (this.down.t < DOWN.at + 0.12 ? 1 : 0) : 0;
    h.reach += Math.sign(out - h.reach) * Math.min(Math.abs(out - h.reach), dt / (this.ask ? 0.3 : REACH * 0.8));
    if (h.has) {
      this.away ||= h.left < 1 || counterAt(camera.x, camera.z, 1) < 0;
      // Empty, and nowhere near to give it back: into a pocket.
      const c = CHALETS[1];
      if (h.left < 1 && TREATS[h.item]!.n && Math.hypot(camera.x - c.x, camera.z - c.z) > HOME && (this.wait += dt) > SIP.by[0]) this.drop();
    }
    // By yourself, now and then, standing or at a walk.
    if (h.has && !this.down && h.sip < 0 && h.left > 0) {
      this.wait += dt * (pace < 2.6 ? 1 : 0);
      if (this.wait > SIP.by[0] + ((h.left * 7) % 3) * 0.5 * (SIP.by[1] - SIP.by[0])) {
        h.sip = 0;
        this.wait = 0;
      }
    }
    h.bob += dt * Math.min(9, pace * 3.6 + 0.9);
    if (h.step(dt, this.ask ? (this.ask.t > ASK_S.out - 0.75 ? 1 : 0) : h.has || (this.down && this.down.t < DOWN.at + 0.2) ? 1 : 0)) {
      h.left--;
      this.send({ t: 'treat', do: 'sip' });
      this.heard(h, 1);
    }
    this.draw(camera);
    for (const [name, o] of this.others) if (this.clock - o.at > 1) this.others.delete(name);
  }

  /** What is held and what stands about, put where it is now. */
  private draw(camera: THREE.Vector3): void {
    const h = this.mine;
    const c = CHALETS[1];
    const by = stands.on && Math.hypot(camera.x - c.x, camera.z - c.z) < 30;
    if (!this.pools) {
      if (!by && !this.others.size) return;
      this.pools = [new TreatPool({ mug: 1, waffle: 1, cone: 1, candle: 1, bauble: 1, ball: 1 }, true), new TreatPool({ mug: 6, waffle: 3, cone: 3, candle: 3, bauble: 3, ball: 2 })];
      for (const p of this.pools) this.group.add(p.mesh);
      void this.compile(this.group);
    }
    if (by && !this.made && counterAt(camera.x, camera.z) >= 0) (this.made = true), this.ready();
    const [mine, rest] = this.pools;
    this.left = this.left.filter((l) => l.until > this.clock && stands.on);
    mine.begin();
    if (h.has && h.still < 0.2) {
      mine.moveTo(camera.x, camera.y, camera.z);
      mine.put(THING[h.item]!, h.thing, h.shown, h.turn);
    }
    mine.end();
    rest.begin();
    rest.moveTo(Math.round(camera.x), Math.round(camera.y), Math.round(camera.z));
    for (const { hand: o } of this.others.values()) {
      if (!o.has || o.still > 0.4) continue;
      const e = o.held.elements;
      if (Math.hypot(e[12] - camera.x, e[14] - camera.z) < DRAWN) rest.put(THING[o.item]!, o.thing, o.shown, o.turn);
    }
    for (const l of this.left) rest.put(l.thing, l.at, l.left);
    rest.end();
  }
}

/** What each counter gives when you ask, by its chalet: a number in TREATS. */
const SOLD: readonly number[] = [1, 0, 0, 0];
