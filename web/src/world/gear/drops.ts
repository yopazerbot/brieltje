import * as THREE from 'three';
import { LOOT, type LootKind } from '../../../shared/loot.mjs';
import { mood } from '../mood';
import type { Bits } from './bits';
import { Glow, type GlowSheet } from './glow';
import { GLOW, joint, land, seeded, slope, soft, stand, step, type GearBatch, type GearHost, type Look } from './kit';
import { gearSound } from './sounds';
import { bundle } from './stakesView';
import { foldedTurret } from './turretView';

/**
 * What lies and stands about in a Zombies game, for Medium and up: the rewards of the street, the claymores down and the
 * music boxes playing (world/rewards.ts says which; tools/gear/field.py makes them). A reward is a real thing on the
 * ground, somewhat larger than life, its front to you as it falls. Which one it is shows by its outline alone; its own
 * colour lies as a soft pool of light under it, faint by day. A slow glint goes over it, and at night a thin warm thread
 * of light stands on it, so that you find it from 25 m. Taken, its lid opens and it goes to the hand that took it.
 */

/** Its size against life, how high its light sits on it (m), and how wide its pool is */
const FORM: Record<LootKind, { size: number; top: number; pool: number }> = {
  ammo: { size: 1.5, top: 0.25, pool: 0.55 }, scope: { size: 1.35, top: 0.33, pool: 0.6 }, claymore: { size: 1.6, top: 0.3, pool: 0.6 }, stakes: { size: 1, top: 0.36, pool: 0.8 },
  turret: { size: 1.1, top: 0.95, pool: 0.6 }, nades: { size: 1.45, top: 0.2, pool: 0.55 }, medkit: { size: 1.4, top: 0.34, pool: 0.6 }, armor: { size: 1.35, top: 0.56, pool: 0.6 },
  lull: { size: 1.5, top: 0.32, pool: 0.6 }, gun: { size: 1.1, top: 0.24, pool: 0.75 }, rifle: { size: 1.3, top: 0.52, pool: 0.75 }, laser: { size: 1.12, top: 0.32, pool: 0.75 },
};
const HOP = 0.42; // s it falls out of its zombie
const TAKE = 0.62; // s from being taken until it is gone
const DOTS = 40; // lights on a playing music box's circle
const PINK = new THREE.Color('#ff9fd0');
const WARM = new THREE.Color('#ffdca8');
const hue = new THREE.Color();

interface Item {
  id: number;
  kind: LootKind;
  at: THREE.Vector3;
  yaw: number;
  normal: THREE.Vector3;
  age: number;
  /** s since it was taken or its time was up, or -1; the hand that took it */
  gone: number;
  hand: THREE.Vector3 | null;
  gun: THREE.Object3D | null;
  open: number;
  soft: boolean;
  mat: string | undefined;
  phase: number;
}
interface Mine { id: number; at: THREE.Vector3; yaw: number; normal: THREE.Vector3; age: number; paint: number; open: number; soft: boolean; mat: string | undefined; said: boolean }
interface Lull { id: number; at: THREE.Vector3; yaw: number; normal: THREE.Vector3; age: number; gone: number; open: number; dots: { at: THREE.Vector3; n: THREE.Vector3 }[] }

const M = Array.from({ length: 4 }, () => new THREE.Matrix4());
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const look: Look = {};
const lamp: Look = {};

/** The claymore on its legs, its front to -z: also in the bag's front as a reward, and on the stall. */
export function mineOnLegs(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look, light: Look): void {
  batch.put('mine', joint(M[2], root, 0, 0.055, 0), level, l);
  for (const s of [-1, 1]) batch.put('mineleg', joint(M[2], root, s * 0.070, 0.052, 0.003), level, l);
  batch.put('minelamp', joint(M[2], root, 0, 0.151, 0.034), level, light);
}

/** Three grenades in their tray; `up`: how far they are lifted out. */
export function nadesInTray(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look, tray: Look, up = 0): void {
  batch.put('nadetray', root, level, tray);
  for (const d of [-0.09, 0, 0.09]) batch.put('nade', joint(M[2], root, d, 0.098 + up, 0, 0, d * 4), level, l);
}

/** The music box: its lid `open` 0 to 1, its drum, crank and bird turned by `turn`. */
export function musicBoxOpen(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look, open: number, turn: number): void {
  batch.put('lull', root, level, l);
  batch.put('lulllid', joint(M[2], root, 0, 0.115, 0.09, 1.83 * open), level, l);
  if (open < 0.15) return;
  batch.put('lullcrank', joint(M[2], root, 0.130, 0.080, 0.034, turn), level, l);
  batch.put('lulldrum', joint(M[2], root, 0, 0.082, 0.034, turn), level, l);
  batch.put('lullbird', joint(M[2], root, 0.052, 0.108 + 0.004 * Math.sin(turn * 4), 0, 0, turn * 0.7), level, l);
}

/** The first-aid bag, its flap open 0 to 1. */
export function aidBag(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look, open: number): void {
  batch.put('aid', root, level, l);
  batch.put('aidflap', joint(M[2], root, 0, 0.212, 0.090, 1.9 * open), level, l);
}

/** The long crate of weapons, its lid open 0 to 1. */
export function weaponsCrate(batch: GearBatch, root: THREE.Matrix4, level: number, l: Look, open: number): void {
  batch.put('crate', root, level, l);
  batch.put('cratelid', joint(M[2], root, 0, 0.202, 0.165, 1.75 * open), level, l);
}

export class DropsView {
  readonly items = new Map<number, Item>();
  private readonly mines = new Map<number, Mine>();
  private readonly lulls = new Map<number, Lull>();
  private clock = 0;
  /** Whether a bundle of stakes among them comes, moves or goes: the wood is then drawn anew */
  woodDirty = false;

  /** `guns`: where the real guns' models stand (they aren't of the batch). `model`: a gun's model as others hold it. */
  constructor(private gear: GearBatch, private host: GearHost, private glow: GlowSheet, private bits: Bits, private guns: THREE.Group,
              private model: (kind: 'rifle' | 'laser') => THREE.Object3D, private colors: Record<LootKind, THREE.Color>) {}

  /** The guns' models came in after they lay there: drawn with them. */
  rearm(): void {
    for (const i of this.items.values()) {
      if (!i.gun) continue;
      i.gun.removeFromParent();
      i.gun = this.hold(i.kind as 'rifle' | 'laser');
    }
  }

  setItems(list: [number, LootKind, number, number, number][], eye: THREE.Vector3): void {
    const ids = new Set(list.map((i) => i[0]));
    for (const [id, i] of this.items) {
      if (ids.has(id) || i.gone >= 0) continue;
      i.gone = 0;
      i.hand = this.host.hand(i.at.x, i.at.y, i.at.z)?.clone() ?? null;
      if (i.hand) this.taken(i);
      if (i.kind === 'stakes') this.woodDirty = true;
    }
    for (const [id, kind, x, y, z] of list) {
      if (this.items.has(id) || !FORM[kind]) continue;
      const random = seeded(id);
      const at = new THREE.Vector3(x, y, z);
      const { mat } = this.host.floor(x, z, y + 0.3);
      this.items.set(id, {
        id, kind, at, yaw: Math.atan2(-(eye.x - x), -(eye.z - z)) + (random() - 0.5) * 0.7, normal: slope(this.host, x, z, y, 0.22, new THREE.Vector3()), age: 0, gone: -1, hand: null,
        gun: kind === 'rifle' || kind === 'laser' ? this.hold(kind) : null, open: this.host.roofed(x, y + 1, z) ? 0 : 1, soft: soft(mat), mat, phase: random() * 6.283,
      });
      if (kind === 'stakes') this.woodDirty = true;
    }
  }

  private taken(i: Item): void {
    if (i.kind === 'medkit' || i.kind === 'armor') gearSound.lid(i.at, 'cloth');
    else if (i.kind === 'gun' || i.kind === 'lull') gearSound.lid(i.at, 'wood');
    else if (i.kind === 'ammo' || i.kind === 'scope' || i.kind === 'laser') gearSound.lid(i.at, 'steel');
    gearSound.take(i.at);
  }

  /** A gun's own model along x, its middle at the origin: on a rack, or with its foot at the origin, in an open case. */
  private hold(kind: 'rifle' | 'laser'): THREE.Object3D {
    const holder = new THREE.Group(), turn = new THREE.Group(), lights: THREE.MeshStandardMaterial[] = [];
    turn.add(this.model(kind));
    turn.rotation.y = Math.PI / 2;
    const lay = new THREE.Group().add(turn);
    if (kind === 'laser') lay.rotation.x = 0.24; // against its case's open lid, so that you see it from the side
    const box = new THREE.Box3().setFromObject(lay), size = box.getSize(v), c = box.getCenter(w);
    const fit = kind === 'laser' ? Math.min(1, 0.77 / Math.max(size.x, 0.01)) : 1;
    lay.position.set(-c.x, kind === 'laser' ? -box.min.y : -c.y, -c.z);
    const s = new THREE.Group().add(lay);
    s.scale.setScalar(fit);
    holder.add(s);
    holder.traverse((o) => {
      o.userData.ignoreRay = true;
      o.castShadow = true;
      // Its own copies of the materials: at night it is lit a little, as the rest of these are.
      const m = o as THREE.Mesh;
      if (!m.isMesh || !(m.material as THREE.MeshStandardMaterial).emissive) return;
      m.material = (m.material as THREE.MeshStandardMaterial).clone();
      lights.push(m.material as THREE.MeshStandardMaterial);
    });
    holder.userData.lights = lights.map((m) => ({ m, was: m.emissive.clone() }));
    holder.userData.tall = size.y * fit;
    this.guns.add(holder);
    return holder;
  }

  setMines(list: [number, number, number, number, number, string][]): void {
    const ids = new Set(list.map((m) => m[0]));
    for (const id of this.mines.keys()) if (!ids.has(id)) this.mines.delete(id);
    for (const [id, x, y, z, yaw] of list) {
      if (this.mines.has(id)) continue;
      const { mat } = this.host.floor(x, z, y + 0.3);
      this.mines.set(id, { id, at: new THREE.Vector3(x, y, z), yaw, normal: slope(this.host, x, z, y, 0.12, new THREE.Vector3()), age: 0, paint: this.host.paint() ? 1 : 0, open: this.host.roofed(x, y + 1, z) ? 0 : 1, soft: soft(mat), mat, said: false });
    }
  }

  /** Claymore `id` went off (the caller draws the blast): its legs and its bag's strap fly. */
  boom(id: number): void {
    const m = this.mines.get(id);
    if (!m) return;
    this.mines.delete(id);
    for (let i = 0; i < 2; i++) {
      v.set(Math.sin(m.yaw) * (1.5 + Math.random() * 2) + (Math.random() - 0.5) * 2.4, 2.4 + Math.random() * 2, Math.cos(m.yaw) * (1.5 + Math.random() * 2) + (Math.random() - 0.5) * 2.4);
      this.bits.add('gear', 'mineleg', w.copy(m.at).setY(m.at.y + 0.08), v, q.random(), 0.012, 8, 1.1, m.paint, m.open);
    }
  }

  setLulls(list: [number, number, number, number][]): void {
    const ids = new Set(list.map((l) => l[0]));
    for (const [id, l] of this.lulls) if (!ids.has(id) && l.gone < 0) {
      l.gone = 0;
      gearSound.lid(l.at, 'wood');
    }
    for (const [id, x, y, z] of list) {
      if (this.lulls.has(id)) continue;
      const { host } = this;
      const g = host.floor(x, z, y + 0.3).y;
      const dots = Array.from({ length: DOTS }, (_, i) => {
        const a = (i / DOTS) * Math.PI * 2;
        const [px, pz] = [x + Math.cos(a) * LOOT.lullReach, z + Math.sin(a) * LOOT.lullReach];
        const at = new THREE.Vector3(px, host.floor(px, pz, y + 0.4).y, pz);
        return { at, n: slope(host, px, pz, at.y, 0.15, new THREE.Vector3()) };
      });
      this.lulls.set(id, { id, at: new THREE.Vector3(x, g, z), yaw: seeded(id)() * 6.283, normal: slope(host, x, z, g, 0.15, new THREE.Vector3()), age: 0, gone: -1, open: host.roofed(x, y + 1, z) ? 0 : 1, dots });
      gearSound.lid(this.lulls.get(id)!.at, 'wood');
      gearSound.wind(this.lulls.get(id)!.at);
    }
  }

  clear(): void {
    for (const i of this.items.values()) i.gun?.removeFromParent();
    if ([...this.items.values()].some((i) => i.kind === 'stakes')) this.woodDirty = true;
    this.items.clear();
    this.mines.clear();
    this.lulls.clear();
  }

  update(dt: number, eye: THREE.Vector3): void {
    this.clock += dt;
    for (const i of this.items.values()) {
      i.age += dt;
      if (i.gone >= 0) i.gone += dt;
      if (i.kind === 'stakes' && (i.age - dt < HOP * 1.7 || i.gone >= 0)) this.woodDirty = true;
      if (i.gone > TAKE) {
        i.gun?.removeFromParent();
        this.items.delete(i.id);
        continue;
      }
      if (i.age - dt < HOP && i.age >= HOP) {
        gearSound.setDown(i.at, i.soft, 0.35);
        this.host.dust(i.at, i.mat, 0);
      }
      this.item(i, eye);
    }
    for (const m of this.mines.values()) {
      m.age += dt;
      if (!m.said && m.age > 0.14) {
        m.said = true;
        gearSound.press(m.at, m.soft);
        this.host.dust(m.at, m.mat, 0);
      }
      this.mine(m);
    }
    for (const l of this.lulls.values()) {
      l.age += dt;
      if (l.gone >= 0) l.gone += dt;
      if (l.gone > 0.9) this.lulls.delete(l.id);
      else this.lull(l, eye);
    }
  }

  /** Where item `i` stands now, into `root`; how large. */
  private place(i: Item, root: THREE.Matrix4, goes: number): number {
    const { size } = FORM[i.kind];
    const down = land(0, HOP, i.age, 0.10);
    const away = i.gone < 0 ? 0 : i.hand ? goes : step(0, TAKE, i.gone);
    v.copy(i.at);
    v.y += 0.75 * (1 - down);
    let k = size * Math.min(1, 0.35 + i.age * 3);
    if (i.hand) {
      v.lerp(i.hand, away * away * (3 - 2 * away));
      v.y += 0.25 * Math.sin(Math.PI * away);
      k *= 1 - 0.72 * away;
      if (away >= 1) k = 0;
    } else k *= 1 - away;
    stand(root, v.x, v.y, v.z, i.normal, i.yaw + 0.5 * away, Math.max(k, 0.0001));
    return k;
  }

  private item(i: Item, eye: THREE.Vector3): void {
    const far = eye.distanceTo(i.at);
    if (far > 120) return;
    const { gear } = this;
    const { top, pool, size } = FORM[i.kind];
    const level = gear.level(i.at.x, i.at.y, i.at.z);
    // Taken: the lid opens first, then it goes.
    const lid = i.gone < 0 ? 0 : i.hand ? step(0, 0.2, i.gone) : 0;
    const goes = i.gone < 0 ? 0 : step(0.14, TAKE - 0.08, i.gone);
    // A case, a tray or a rack stays behind and sinks away; what it held goes.
    const stays = i.kind === 'scope' || i.kind === 'laser' || i.kind === 'nades' || i.kind === 'rifle' || i.kind === 'gun';
    const root = M[0];
    look.paint = this.host.paint() && (i.kind === 'claymore' || i.kind === 'turret' || i.kind === 'nades') ? 1 : 0;
    look.open = i.open * Math.min(1, 0.2 + i.age / 30);
    // A little light of its own, so that its shape is there in the dark too.
    look.hue = OWN;
    look.glow = 0.05 + 0.42 * mood.night + (i.gone >= 0 && i.hand ? 0.5 * Math.sin(Math.PI * Math.min(1, i.gone / 0.3)) : 0);
    let k = this.place(i, root, stays ? 0 : goes);
    if (stays && i.gone >= 0) {
      k = size * (1 - step(0.32, TAKE, i.gone));
      stand(root, i.at.x, i.at.y - 0.12 * (1 - k / size), i.at.z, i.normal, i.yaw, Math.max(k, 0.0001));
    }
    const breathe = Math.sin(this.clock * 1.3 + i.phase);
    switch (i.kind) {
      case 'ammo':
        gear.put('ammo', root, level, look);
        gear.put('ammolid', joint(M[2], root, 0, 0.171, 0.156, 1.9 * lid), level, look);
        break;
      case 'medkit': aidBag(gear, root, level, look, lid + 0.05 + 0.03 * breathe); break;
      case 'armor': gear.put('armor', root, level, look); break;
      case 'turret': foldedTurret(gear, root, level, look); break;
      case 'lull': musicBoxOpen(gear, root, level, look, 1 - lid * 0.9, this.clock * 0.6 + i.phase); break;
      case 'gun': weaponsCrate(gear, root, level, look, 0.07 + 0.02 * breathe + lid); break;
      case 'claymore':
        lamp.glow = 0;
        gear.put('minebag', joint(M[3], root, 0.05, 0, 0.15, 0, 0.2), level, look);
        mineOnLegs(gear, joint(M[3], root, -0.03, 0, -0.03, 0, 0.12), level, look, lamp);
        break;
      case 'scope':
        gear.put('case', root, level, look);
        gear.put('caselid', joint(M[2], root, 0, 0.072, 0.129, 1.83), level, look);
        if (goes <= 0) gear.put('scope', joint(M[2], root, 0, 0.128, 0.01, 0, Math.PI / 2, 0.06, 1.35), level, look);
        else if (goes < 1) {
          this.place(i, M[3], goes);
          gear.put('scope', joint(M[2], M[3], 0, 0.128, 0.01, 0, Math.PI / 2, 0.06, 1.35), level, look);
        }
        break;
      case 'nades':
        look.paint = 0;
        gear.put('nadetray', root, level, look);
        look.paint = this.host.paint() ? 1 : 0;
        if (goes < 1) {
          if (goes > 0) this.place(i, M[3], goes);
          for (const d of [-0.09, 0, 0.09]) gear.put('nade', joint(M[2], goes > 0 ? M[3] : root, d, 0.098, 0, 0, d * 4), level, look);
        }
        break;
      case 'laser':
      case 'rifle': {
        const rack = i.kind === 'rifle';
        if (rack) gear.put('rack', root, level, look);
        else {
          gear.put('longcase', root, level, look);
          gear.put('longlid', joint(M[2], root, 0, 0.080, 0.154, 1.83), level, look);
        }
        const gun = i.gun!;
        gun.visible = goes < 1;
        for (const { m, was } of gun.userData.lights) m.emissive.setRGB(was.r + 0.030 * mood.night, was.g + 0.027 * mood.night, was.b + 0.023 * mood.night);
        if (goes > 0) this.place(i, M[3], goes);
        joint(M[2], goes > 0 ? M[3] : root, 0, rack ? 0.36 : 0.055, rack ? 0 : 0.03);
        M[2].decompose(gun.position, gun.quaternion, gun.scale);
        break;
      }
      case 'stakes': break; // of wood: with the rows (drawWood)
    }
    // Its light: gone as it is taken.
    const lit = (1 - goes) * Math.min(1, i.age * 1.5) * (i.gone >= 0 && !i.hand ? 1 - i.gone / TAKE : 1);
    if (lit <= 0) return;
    const c = this.colors[i.kind], night = mood.night;
    this.glow.put(Glow.pool, i.at.x, i.at.y, i.at.z, pool * 1.5, pool * 1.5, c, lit * (0.017 + 0.083 * night) * (1 + 0.12 * breathe), i.normal);
    // The glint: once every 3.4 s it goes over it, slowly.
    const beat = ((this.clock / 3.4 + i.phase) % 1 + 1) % 1;
    const shine = Math.exp(-(((beat - 0.5) * 11) ** 2));
    const y = i.at.y + top;
    this.glow.put(Glow.glint, i.at.x + 0.05 * (beat - 0.5), y, i.at.z, 0.11, 0.11, WARM, lit * shine * (0.5 + 1.1 * night));
    // A thread in its colour over it, so that you know from afar that something lies there and roughly what: light by
    // night, a tint by day, never under two dots wide. Within 6 m you see the thing itself.
    const away = step(6, 13, far);
    if (away > 0) this.glow.put(Glow.thread, i.at.x, y - 0.05, i.at.z, Math.max(0.014, 0.0022 * far), 0.75, hue.copy(c).lerp(WARM, 0.35 * night), lit * away * (0.48 * (1 - night) + 0.5 * night) * (0.85 + 0.15 * breathe + 0.4 * shine * night), undefined, lit * away * 0.62 * (1 - night));
  }

  /** The bundles of stakes, into the wood's batch. */
  drawWood(wood: GearBatch): void {
    for (const i of this.items.values()) {
      if (i.kind !== 'stakes') continue;
      const goes = i.gone < 0 ? 0 : step(0.06, TAKE - 0.1, i.gone);
      this.place(i, M[0], goes);
      look.paint = 0;
      look.open = i.open;
      look.glow = 0.05 + 0.42 * mood.night;
      look.hue = OWN;
      bundle(wood, M[0], wood.level(i.at.x, i.at.y, i.at.z), look);
    }
  }

  private mine(m: Mine): void {
    const down = land(0, 0.16, m.age, 0);
    // Pressed in: its legs' points go into earth, not into stone.
    stand(M[0], m.at.x, m.at.y + 0.22 * (1 - down) - (m.soft ? 0.018 : -0.004) * step(0.14, 0.3, m.age), m.at.z, m.normal, m.yaw, 1.15);
    look.paint = m.paint;
    look.open = m.open * Math.min(1, 0.25 + m.age / 30);
    look.glow = 0;
    // Armed: one short red blink every 1.6 s; until then a steady amber.
    const armed = m.age > LOOT.armMs / 1000;
    lamp.hue = armed ? GLOW.red : GLOW.amber;
    lamp.glow = armed ? ((m.age % 1.6) < 0.18 ? 1 : 0.06) : 0.6;
    lamp.paint = lamp.open = 0;
    mineOnLegs(this.gear, M[0], this.gear.level(m.at.x, m.at.y, m.at.z), look, lamp);
  }

  private lull(l: Lull, eye: THREE.Vector3): void {
    const down = land(0, 0.25, l.age, 0.1);
    const end = l.gone < 0 ? 1 : 1 - step(0.45, 0.9, l.gone);
    const open = l.gone < 0 ? step(0.25, 0.7, l.age) : 1 - step(0, 0.4, l.gone);
    stand(M[0], l.at.x, l.at.y + 0.3 * (1 - down), l.at.z, l.normal, l.yaw, 1.6 * Math.max(0.001, end));
    look.paint = 0;
    look.open = l.open;
    look.hue = OWN;
    look.glow = 0.06 + 0.4 * mood.night;
    musicBoxOpen(this.gear, M[0], this.gear.level(l.at.x, l.at.y, l.at.z), look, open, l.age * 2.4);
    const k = end * step(0.3, 1.2, l.age);
    this.glow.put(Glow.pool, l.at.x, l.at.y, l.at.z, 1.1, 1.1, WARM, k * (0.05 + 0.15 * mood.night), l.normal);
    if (eye.distanceTo(l.at) > 60) return;
    // How far it reaches: a ring of soft lights on the ground, a slow wave going round it with the tune.
    l.dots.forEach((d, i) => {
      const wave = 0.5 + 0.5 * Math.sin((i / DOTS) * Math.PI * 8 - l.age * 1.8);
      this.glow.put(Glow.pool, d.at.x, d.at.y, d.at.z, 0.20, 0.20, PINK, k * (0.09 + 0.19 * mood.night) * (0.45 + 0.75 * wave), d.n);
    });
  }
}
/** A hue that means: lit a little by itself, in its own colours. */
export const OWN = 2;
