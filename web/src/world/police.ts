import * as THREE from 'three';
import { homeAt } from '../../shared/homes.mjs';
import { addHeat, cooled, heatLevel, HEAT, newHeat, newOfficer, OFFICER, officerName, seesWay, spawnSpot, stepOfficer, type Heat, type Officer } from '../../shared/police.mjs';
import WEAPONS from '../../shared/weapons.json';
import { noShoot } from '../../shared/zones.mjs';
import type { Blow } from '../net/limp';
import { loadOfficers, officerFigure, officersSettled } from '../net/avatars';
import { clearHands, raiseHands } from '../net/handsUp';
import type { Body } from '../net/swat';
import { WantedMark } from '../ui/wanted';

/**
 * The village police on the page (shared/police.mjs has the numbers and the officer's brain).
 *
 * Together the server decides it all (server/police.mjs): this page shows its own wanted mark (`wanted`), the cuffs
 * when an officer takes someone in (`arrest`), and holds your own moves for the cuffs' moment (the server holds them
 * too). Officers are drawn as players are (net/avatars.ts gives the name "Officer n" the police look).
 *
 * Alone it all runs here, by the same rules: heat from villagers and cats you knock over (cars can't be wrecked alone), the
 * officers coming, walking a path round walls and hedges (never onto the school grounds or into a home), taking you in
 * or shooting at you, and shot down by you. Nothing of it is made before the first misdeed: a phone that never
 * misbehaves has no officer, figure or path in memory.
 */
export interface PoliceDeps {
  /** The scene the officers alone are drawn in. */
  scene: THREE.Object3D;
  /** The camera, for how much detail a figure gets. */
  eye: () => THREE.Vector3;
  /** Whether you play alone now in free play (no server, no Zombies alone). */
  alone: () => boolean;
  /** You, as the officers see you. */
  me: () => { x: number; y: number; z: number; alive: boolean; armed: boolean; onFoot: boolean };
  /** The ground under (x, z) seen from `y` down, and room to stand at (x, z) on ground `y`, and whether eyes at `y` are blocked at (x, z). */
  ground: (x: number, z: number, y: number) => number;
  room: (x: number, z: number, y: number) => boolean;
  solid: (x: number, z: number, y: number) => boolean;
  /** Alone: an officer's shot hit you (`who`: its name on screen). */
  hurt: (amount: number, who: string, from: { x: number; z: number }) => void;
  /** Alone: a shot heard and its flash, from (x, y, z). */
  shot: (from: THREE.Vector3) => void;
  /** Alone: the cuffs ran out: back at a start place (no death). */
  released: () => void;
  /** A line in the kill feed: an officer (its name on screen) took `victim` in ('' for you). */
  caught: (victim: string, officer: string) => void;
  /** An officer's name on screen. */
  name: (officer: string) => string;
}

interface SoloOfficer {
  name: string;
  o: Officer;
  body: Body;
  root: THREE.Group;
  hp: number;
  alive: boolean;
  goneAt: number;
  forward: number;
}

/** ms an officer shot down alone lies before it goes. */
const DOWN_MS = 2500;
/** Alone the path search looks at fewer squares (the page's collision is dearer than the server's grid). */
const SOLO_BUDGET = 3000;

export class PolicePage {
  readonly mark = new WantedMark();
  private cuffedUntil = 0;
  /** The mark shown is the server's (wanted, arrest): it goes when the connection drops (dropped). */
  private told = false;
  // Alone:
  private heat: Heat | null = null;
  private officers: SoloOfficer[] = [];
  private spawnAt = 0;
  private stillAt = { x: 0, z: 0, since: 0 };
  private lastShot = -Infinity;
  private soloCuffs: { until: number; by: string } | null = null;

  constructor(private deps: PoliceDeps) {}

  /** Whether you are in cuffs now (main.ts holds your moves and shots, as in the host's freeze). */
  get cuffed(): boolean {
    return performance.now() < this.cuffedUntil;
  }

  // ------------------------------------------------------------------ together: the server's word

  /** `wanted` from the server: your level and whether an officer sees you; `siren` as the first comes. */
  wanted(m: { lv?: unknown; seen?: unknown; siren?: unknown }): void {
    this.told = true;
    if (typeof m.lv === 'number' && m.lv > 0) void loadOfficers(); // the officers' model, before the first comes (net/officer.ts)
    this.mark.set(m.lv, m.seen);
    if (m.siren === 1) this.mark.siren();
  }

  /**
   * The connection dropped (main.ts net.onStatus): the server's mark and cuffs go with it, so no stars stay up while
   * nobody is after you (the welcome tells them again). The page's own police, alone, are left as they are.
   */
  dropped(): void {
    if (!this.told) return;
    this.told = false;
    this.mark.set(0, false);
    this.cuffedUntil = 0;
    clearHands();
  }

  /** `arrest`: officer `by` took `name` in for `ms` (`mine`: you). Their figure puts its hands up meanwhile (net/handsUp.ts). */
  arrest(m: { name?: unknown; by?: unknown; ms?: unknown }, me: string | null): void {
    if (typeof m.name !== 'string' || typeof m.by !== 'string') return;
    const mine = m.name === me;
    this.deps.caught(mine ? '' : m.name, this.deps.name(m.by));
    const ms = typeof m.ms === 'number' && Number.isFinite(m.ms) ? Math.max(0, Math.min(5000, m.ms)) : OFFICER.cuffMs;
    raiseHands(m.name, ms);
    if (!mine) return;
    this.told = true;
    this.cuffedUntil = performance.now() + ms;
    this.mark.cuffs();
  }

  /** The connection changed (joined, left): the mark starts again from nothing; alone, its own police go. */
  reset(): void {
    this.mark.set(0, false);
    this.cuffedUntil = 0;
    clearHands();
    this.clearSolo();
  }

  // ------------------------------------------------------------------ alone

  /** Alone: a misdeed of yours (`kind`: one of HEAT's), `n` times. Only alone in free play, armed, off the school grounds. */
  crime(kind: 'villager' | 'animal' | 'carjack' | 'officerHit' | 'officerDown', n = 1): void {
    const d = this.deps;
    const me = d.me();
    if (!d.alone() || !me.alive || !me.armed || noShoot(me.x, me.z) || this.soloCuffs) return;
    const now = performance.now();
    void loadOfficers(); // the officers' model, while the heat builds (net/officer.ts)
    this.heat ??= newHeat(now);
    const before = heatLevel(this.heat.pts);
    addHeat(this.heat, HEAT[kind] * n, now);
    if (kind === 'officerHit' || kind === 'officerDown') this.heat.hostile = true;
    if (before === 0 && heatLevel(this.heat.pts) > 0) this.spawnAt = now + 1500;
    this.paintSolo();
  }

  /** Alone: you fired (weapon.ts): in front of an officer, you fight on. */
  fired(): void {
    this.lastShot = performance.now();
    if (this.heat && this.officers.some((s) => s.alive && s.o.seeing)) this.heat.hostile = true;
  }

  /** Alone: your shot hit officer `name` for `amount`: true when it was one of the police (main.ts does nothing more). */
  hit(name: string, amount: number, by?: Blow): boolean {
    const s = this.officers.find((q) => q.name === name);
    if (!s) return false;
    if (!s.alive) return true;
    s.body.flinch?.(by);
    s.hp -= amount;
    if (s.hp <= 0) {
      s.alive = false;
      s.goneAt = performance.now() + DOWN_MS;
      this.crime('officerDown');
    } else this.crime('officerHit');
    return true;
  }

  private paintSolo(): void {
    const lv = this.heat ? heatLevel(this.heat.pts) : 0;
    this.mark.set(lv, lv > 0 && this.officers.some((s) => s.alive && s.o.seeing));
  }

  private clearSolo(): void {
    for (const s of this.officers) this.drop(s);
    this.officers = [];
    this.heat = null;
    this.soloCuffs = null;
  }

  private drop(s: SoloOfficer): void {
    s.root.removeFromParent();
    s.body.dispose?.();
  }

  /** Every frame: alone, the officers come, walk, look, shoot or take you in, and the heat cools. */
  tick(dt: number): void {
    const d = this.deps;
    if (!this.heat && !this.officers.length) return; // nothing made until the first misdeed
    const me = d.me();
    if (!d.alone() || !me.alive) {
      this.clearSolo();
      this.mark.set(0, false);
      return;
    }
    const now = performance.now();
    // The cuffs run out: back at a start place, no death, the heat and the officers gone.
    if (this.soloCuffs) {
      if (now < this.soloCuffs.until) return;
      this.clearSolo();
      this.mark.set(0, false);
      d.released();
      return;
    }
    if (Math.hypot(me.x - this.stillAt.x, me.z - this.stillAt.z) > OFFICER.stillM || now - this.lastShot < 300) this.stillAt = { x: me.x, z: me.z, since: now };
    const env = this.env(me.y);
    const target = {
      x: me.x, y: me.y, z: me.z, alive: me.alive, armed: me.armed, hostile: !!this.heat?.hostile, onFoot: me.onFoot,
      stillMs: now - this.stillAt.since, hidden: !!noShoot(me.x, me.z) || !!homeAt(me.x, me.z, me.y),
    };
    const eye = d.eye();
    for (const s of [...this.officers]) {
      if (!s.alive) {
        this.pose(s, dt, eye, false);
        if (now >= s.goneAt) {
          this.drop(s);
          this.officers.splice(this.officers.indexOf(s), 1);
        }
        continue;
      }
      const at = { x: s.o.x, z: s.o.z };
      env.y = s.o.y;
      const did = stepOfficer(s.o, target, env, now, dt);
      s.forward = Math.hypot(s.o.x - at.x, s.o.z - at.z) / Math.max(dt, 1e-3);
      if (Math.hypot(s.o.x - me.x, s.o.z - me.z) > OFFICER.far) {
        this.drop(s);
        this.officers.splice(this.officers.indexOf(s), 1);
        continue;
      }
      this.pose(s, dt, eye, true);
      if (did === 'arrest') {
        this.soloCuffs = { until: now + OFFICER.cuffMs, by: s.name };
        this.cuffedUntil = now + OFFICER.cuffMs;
        this.mark.cuffs();
        d.caught('', d.name(s.name));
        return;
      }
      if (did) {
        const from = new THREE.Vector3(s.o.x, s.o.y + 1.5, s.o.z);
        const muzzle = s.body.flash();
        d.shot(muzzle ?? from);
        if (!did.miss) d.hurt(WEAPONS[OFFICER.gun as keyof typeof WEAPONS].body, d.name(s.name), { x: s.o.x, z: s.o.z }); // its gun's body hit, as the server's (Game.hit)
      }
    }
    if (!this.heat) return;
    // The radio: one who sees you tells the others.
    const seer = this.officers.find((s) => s.alive && s.o.seeing);
    if (seer) for (const s of this.officers) if (s !== seer && !s.o.seeing) s.o.lastSeen = { ...seer.o.lastSeen! };
    if (seer) this.heat.seenAt = now;
    if (cooled(this.heat, now)) {
      this.clearSolo();
      this.mark.set(0, false);
      return;
    }
    this.paintSolo();
    const lv = heatLevel(this.heat.pts);
    const up = this.officers.filter((s) => s.alive).length;
    if (lv && now >= this.spawnAt && officersSettled() && up < OFFICER.perLevel[lv] && this.officers.length < OFFICER.max && !target.hidden) {
      this.spawnAt = now + OFFICER.spawnMs;
      const spot = spawnSpot(me.x, me.z, env);
      if (!spot) this.spawnAt = now + OFFICER.spawnRetryMs; // nowhere this time: a longer wait (each look costs path searches)
      if (spot) {
        this.add(spot.x, spot.z, me);
        if (!up) this.mark.siren();
      }
    }
  }

  /** The officers' world alone: the page's own collision (world/collision.ts), at about the height of `y`. */
  private env(y: number) {
    const d = this.deps;
    const env = {
      y,
      ground: (x: number, z: number) => d.ground(x, z, env.y + 1.2),
      free: (x: number, z: number) => {
        const g = d.ground(x, z, env.y + 1.2);
        return Math.abs(g - env.y) < 1.2 && !noShoot(x, z) && !homeAt(x, z, g) && d.room(x, z, g);
      },
      solid: (x: number, z: number) => d.solid(x, z, env.y),
      sees: (ax: number, az: number, bx: number, bz: number) => seesWay((x, z) => d.solid(x, z, env.y), ax, az, bx, bz),
      ok: (x: number, z: number) => env.free(x, z),
      budget: SOLO_BUDGET,
      tries: 8,
    };
    return env;
  }

  private add(x: number, z: number, me: { x: number; y: number; z: number }): void {
    let i = 1;
    while (this.officers.some((s) => s.name === officerName(i))) i++;
    const name = officerName(i);
    const y = this.deps.ground(x, z, me.y + 1.2);
    const o = newOfficer(x, y, z, 'me', performance.now(), { x: me.x, z: me.z });
    o.yaw = Math.atan2(-(me.x - x), -(me.z - z));
    const body = officerFigure(name);
    const root = new THREE.Group();
    root.userData.figure = true;
    root.add(body.root);
    this.deps.scene.add(root);
    this.officers.push({ name, o, body, root, hp: OFFICER.hp, alive: true, goneAt: 0, forward: 0 });
  }

  private pose(s: SoloOfficer, dt: number, eye: THREE.Vector3, alive: boolean): void {
    const o = s.o;
    s.root.position.set(o.x, o.y, o.z);
    s.root.rotation.set(0, o.yaw, 0);
    s.body.animate(dt, {
      speed: alive ? s.forward : 0, forward: alive ? s.forward : 0, side: 0, armed: true, aim: o.aim, alive, crouch: false, flying: false,
      pitch: o.pitch, weapon: 'pistol', yaw: o.yaw, air: 0, vy: 0, seat: null, far: eye.distanceTo(s.root.position),
      gesture: (['holster', 'spot', 'cuff'] as const)[o.gs - 1] ?? null,
    });
  }
}
