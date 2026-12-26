import * as THREE from 'three';
import { CHURCH_AT, CHURCH_SWITCH, ChurchParty, DECKS, inChurch, PRIEST as DJ, toPlan } from '../../shared/churchParty.mjs';
import { PARTY_MS } from '../../shared/party.mjs';
import { ChurchCrowd } from '../world/churchCrowd';
import { ChurchLeads, type Met } from '../world/churchLeads';
import { Dances } from '../world/dances';
import { loadLeads, type Lead, type PartyFigure } from '../world/partyFigure';
import { ChurchLight } from './churchLight';
import { ChurchMusic } from './churchMusic';
import { churchNow } from './churchNow';
import { BEAT, nothing, showAt, OVER } from './churchShow';
import { ChurchThings, knobAt } from './churchThings';
import { PartyLever, secs, smooth, type Lever } from './partySwitch';
import type { PlayDeps } from './play';
import { puff, ring } from './tones';

/**
 * The hidden party in the village church (Yoshi, 26 Dec 2026: "when you pull a lever behind the altar, the church becomes a
 * party scene with disco lights, music, people dancing"). A small old lever on the back of the altar, which you only find when
 * you walk round behind it. Over it goes, and the running order (toys/churchShow.ts) takes the church from a clunk and a dark
 * silence to a disco: its light (churchLight.ts), its things (churchThings.ts), its music (churchTune.ts), the priest at the
 * decks and Jesus, the best dancer in the room (world/churchLeads.ts), and a dozen villagers (world/churchCrowd.ts). Back, or
 * after four and a half minutes, or when the church has been empty for a minute, and all is as it was. The switch itself is
 * the hall's (toys/partySwitch.ts), its rules shared/churchParty.mjs.
 */

/** On the lever's own plan: low down, so you bend to it. Your own eyes look down on it past your chest (lower down they were in it), and up into the church as the lamps go. */
const LEVER: Lever = { stand: [-0.12, 0.62], fore: 0.3, high: 1.62, look: [-0.05, -1.25], after: -0.06, elbow: [0.34, -0.1, 0.95], curl: [0.55, 1.05, 1.1, 1.1, 1.05], knobAt, lean: 0.2, up: [0.35, -0.35], gone: 78 };
/** m from the lever at which what is needed is fetched, and from the church within which its people are drawn */
const OURS = 24;
const SEEN = 34;
/** s it is said that the lever is stuck: the host wants no party here (server/toyTables.mjs) */
const STUCK = 5;
/** Turns a second of a record */
const SPIN = 33.3 / 60;

export class ChurchSwitch extends PartyLever<ChurchParty> {
  private readonly light = new ChurchLight();
  private things: ChurchThings | null = null;
  private thingsOf: THREE.Material | null = null;
  private making = false;
  private leads: Record<Lead, PartyFigure> | null = null;
  private moves: ChurchLeads | null = null;
  private crowd: ChurchCrowd | null = null;
  private dances: Dances | null = null;
  private asked = false;
  private low = false;
  /** It stopped: how far it had come (s), and when */
  private off: { t: number; at: number } | null = null;
  private readonly show = nothing();
  /** Whom he greets, on which stretch of his way */
  private hi: [string, number] | null = null;
  private readonly met = { x: 0, y: 0, z: 0 };
  private readonly spun: [number, number] = [0, 0];
  private readonly where = { jesus: null as THREE.Vector3 | null, priest: null as THREE.Vector3 | null };
  private looked = -9;
  private gone = false;
  private readonly music = new ChurchMusic();
  /** The high five that was heard, and when the server last said that the host keeps it shut (s) */
  private slapped = -1;
  private stuck = -9;

  constructor(deps: PlayDeps) {
    super(CHURCH_SWITCH, deps, new ChurchParty(), LEVER);
    this.rules.inside = () => {
      const p = deps.who?.('');
      return p && inChurch(p.x, p.z) ? [{ name: deps.me() || 'you', x: p.x, z: p.z }] : [];
    };
    deps.group.add(this.root);
  }

  override offer(): 'play' | 'join' | 'full' {
    return secs() - this.stuck < STUCK ? 'full' : super.offer();
  }

  override hear(m: Record<string, unknown>): void {
    if (m.shut === 1 && this.deps.together()) this.stuck = secs();
    super.hear(m);
  }

  ready(): void {
    this.bring();
    this.music.ready();
  }

  /** The figures and their dances: fetched as somebody comes up to the lever, or the party is on. */
  private bring(): void {
    const { deps } = this, low = deps.low();
    if (this.asked && this.low === low) return;
    this.asked = true;
    this.low = low;
    const renderer = deps.renderer?.();
    if (!renderer) return;
    void Promise.all([Dances.load(), loadLeads(renderer, low)]).then(async ([dances, leads]) => {
      if (!leads || this.gone || low !== this.low) return;
      const all = new THREE.Group();
      for (const f of Object.values(leads)) (f.group.visible = true), all.add(f.group);
      await deps.compile(all);
      if (this.gone || low !== this.low) return Object.values(leads).forEach((f) => f.dispose());
      this.drop();
      this.dances = dances;
      this.leads = leads;
      this.moves = new ChurchLeads(dances);
      for (const f of Object.values(leads)) (f.group.visible = false), deps.group.add(f.group);
    }).catch((e) => {
      console.warn('the church party:', e); // (once: it is asked for again when somebody comes by)
      this.asked = false;
    });
  }

  private drop(): void {
    if (this.leads) for (const f of Object.values(this.leads)) f.dispose();
    this.leads = null;
    this.crowd?.dispose();
    this.crowd = null;
  }

  // ---- What it is -----------------------------------------------------------------------------------------------

  protected set(ms: number, s?: Record<string, unknown>): void {
    const was = this.since, now = secs(), h = s?.h;
    this.hi = Array.isArray(h) && typeof h[0] === 'string' && Number.isInteger(h[1]) ? [h[0], h[1] as number] : null;
    this.since = ms >= 0 ? now - ms / 1000 : null;
    if (this.since !== null) {
      if (was !== null && this.since > was - 0.25) this.since = was; // as it was: word of it can come late, never early
      if (was !== null) return;
      this.off = null;
      this.moves?.begin();
    } else if (was !== null) {
      this.off = { t: Math.min(PARTY_MS / 1000, now - was), at: now };
      this.music.stop(this.off.t < PARTY_MS / 1000 - 1, this.deps.music?.() ?? 0.5);
    }
  }

  override quiet(): void {
    super.quiet();
    this.off = null;
  }

  // ---- The church -----------------------------------------------------------------------------------------------

  /** The lever and all the rest, for the church's rooms as they are drawn now. */
  private hang(now: number): void {
    if (this.making || now - this.looked < 1) return;
    this.looked = now;
    const own = this.light.own;
    if (!own || own === this.thingsOf) return;
    const next = ChurchThings.on(this.light);
    if (!next) return;
    this.making = true;
    this.thingsOf = own;
    void this.deps.compile(next.all).then(() => {
      this.making = false;
      if (this.gone) return next.dispose();
      this.things?.dispose();
      this.things = next;
      this.deps.group.add(next.root, next.lever);
      next.show(this.light, 0, this.spun);
      this.light.again();
    });
  }

  update(dt: number, camera: THREE.Vector3): void {
    const { b, deps, show, light } = this;
    const now = secs(), far = Math.hypot(camera.x - b.x, camera.z - b.z);
    this.turns(dt, now, far);
    if (this.since !== null) this.bring();
    if (this.off && now - this.off.at > OVER) this.off = null;
    const calm = (deps.sway?.() ?? 1) <= 0, o = this.off ? now - this.off.at : null;
    // The record held, everybody stands still: a little back from where they were.
    const t = this.t ?? (this.off ? this.off.t - 0.3 * smooth(o! / 0.28) : 0);
    if (this.since === null && !this.off) Object.assign(show, nothing());
    else showAt(this.off?.t ?? t, o, calm, show);
    const near = Math.hypot(camera.x - CHURCH_AT.x, camera.z - CHURCH_AT.z);
    this.people(t, dt, camera, near, calm);
    churchNow.on = this.since !== null && t >= BEAT;
    churchNow.since = this.since === null ? null : this.since + BEAT;
    light.step(now, dt, t, show, camera, this.where, deps.night?.() ?? 0, calm, deps);
    if (this.since !== null) this.music.step(t, now, deps.music?.() ?? 0.5, camera);
    else if (!this.off && far > OURS + 6) this.music.done();
    if (far < OURS || show.any) this.hang(now);
    const { things } = this;
    if (!things) return;
    things.lever.visible = far < OURS;
    things.pull(this.lever);
    // The records turn from the organ on, and are held when it stops.
    if (this.since !== null && t > 2) for (const k of [0, 1]) this.spun[k] += dt * SPIN * 2 * Math.PI * (k || t > BEAT ? 1 : 0);
    things.show(light, light.shade.turn, [this.spun[0], this.spun[1] + (this.moves?.scratch ?? 0)]);
  }

  /** The priest and Jesus, `t` s after the lever. */
  private people(t: number, dt: number, camera: THREE.Vector3, near: number, calm: boolean): void {
    const { leads, moves, show, where } = this;
    where.jesus = where.priest = null;
    if (!leads || !moves) return;
    const on = show.people > 0.02 && near < SEEN;
    if (!on) {
      for (const f of Object.values(leads)) f.group.visible = false;
      this.crowd?.step(0, dt, 0, true, null);
      return;
    }
    if (!this.crowd && this.deps.villagers && this.dances) this.crowd = ChurchCrowd.of(this.dances, this.deps.villagers, this.low);
    const ms = t * 1000, still = this.since === null, d = still ? 0 : dt;
    const { priest, jesus } = leads;
    priest.place(DJ.x, DJ.y, DJ.z, DJ.yaw);
    moves.priest(priest, ms, RECORD, calm);
    priest.draw(d, camera.distanceTo(_v.set(DJ.x, DJ.y + 1.4, DJ.z)));
    where.priest = priest.group.position;
    moves.jesus(jesus, ms, d, this.greeted(), calm);
    jesus.draw(d, camera.distanceTo(_v.copy(jesus.group.position).setY(jesus.group.position.y + 1.4)));
    where.jesus = jesus.group.position;
    this.crowd?.step(ms, dt, show.people, still, where.jesus, this.deps.players?.(), camera);
    // The two hands meet: heard once.
    const { clapped, at } = moves;
    if (clapped < 3.9) return;
    if (this.slapped !== at.leg) this.music.slap(_v);
    this.slapped = at.leg;
  }

  /** Whoever he raises his hand to on this stretch of his way. */
  private greeted(): Met | null {
    if (!this.hi || !this.moves || this.hi[1] !== this.moves.at.leg) return null;
    const [name] = this.hi, p = this.deps.who?.(name === (this.deps.me() || 'you') ? '' : name);
    return p ? Object.assign(this.met, p) : null;
  }

  /** The lever's own sound: iron that wasn't moved in years. */
  protected clack(on: boolean): void {
    const at = this.root.position;
    puff(at, 900, 0.9, 0.3, 0.004, 0.09);
    puff(at, 210, 1.2, 0.6, 0.002, 0.16, 0.02);
    ring(at, on ? 410 : 460, on ? 385 : 440, 0.09, 0.34, 0.002, 'triangle');
    ring(at, on ? 1130 : 1240, on ? 1090 : 1210, 0.035, 0.2, 0.002, 'sine');
  }

  dispose(): void {
    this.gone = true;
    this.set(-1);
    this.off = null;
    churchNow.on = false;
    churchNow.since = null;
    this.light.out();
    this.light.dispose();
    this.music.done();
    this.things?.dispose();
    this.things = null;
    this.drop();
    this.root.removeFromParent();
  }
}

/** The record under his right hand, in his own frame (x to his left, y up from his floor, z before him). */
const RECORD = ((): readonly [number, number, number] => {
  const [u, n] = toPlan(DJ.x, DJ.z);
  return [-(DECKS.n + DECKS.apart - n), CHURCH_AT.ground + DECKS.y - DJ.y, u - DECKS.u];
})();
const _v = new THREE.Vector3();
