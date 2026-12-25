import { sound } from '../sound';
import { phone } from '../device';
import { Around, ECHO, echoes, hidden, muffled, type Echo, type Walls } from './soundPaths';
import { SPREAD_S, StreetEcho } from './streetEcho';

/**
 * The echo of where you are, made in code (no sound files): out of doors only loud sounds come back, off the walls round
 * you (world/soundPaths.ts, which also says what is dulled behind a house), a short one in a house's rooms, a long soft
 * one in the church (its nave, transept and choir under their vaults), a middle one up its tower's stair. Each is a convolver on
 * the master volume (sound.ts) with an impulse response worked out at start-up: noise dying away, darker as it dies,
 * after a few early reflections off the walls. A change of place fades over half a second. Inside, the sounds of out
 * of doors (the wind, the birds, the cars, the bells from a house) come through the walls: muffled and quieter. In
 * the church tower the bells ring loud and long (world/bells.ts).
 *
 * On a phone the responses are shorter and mono: one convolution instead of two, and less of it.
 */

export type Room = 'outdoors' | 'room' | 'church' | 'tower';

interface Preset {
  /** s to die away by 60 dB; on a phone `phone` */
  seconds: number;
  phone: number;
  /** Hz: how bright the tail starts (it darkens to a quarter of this) */
  damp: number;
  /** the send into the echo */
  wet: number;
  /** s before the tail, and the early reflections (s) */
  pre: number;
  early: number[];
  /** how much the walls take off the sounds of out of doors, 0 to 1 */
  muffle: number;
}

export const PRESETS: Record<Exclude<Room, 'outdoors'>, Preset> = {
  room: { seconds: 0.45, phone: 0.35, damp: 5000, wet: 0.18, pre: 0.003, early: [0.004, 0.007, 0.011, 0.016], muffle: 1 },
  // Plastered vaults over some 2300 m3 with a stone floor and wooden chairs, nobody in them: three seconds and more. The first
  // reflections: off the side walls, the vault, the far walls.
  church: { seconds: 3.4, phone: 1.6, damp: 3000, wet: 0.42, pre: 0.026, early: [0.019, 0.029, 0.043, 0.061, 0.082], muffle: 1 },
  tower: { seconds: 1.3, phone: 0.9, damp: 3800, wet: 0.28, pre: 0.006, early: [0.005, 0.009, 0.014, 0.021], muffle: 0.9 },
};

const FADE = 0.5; // s between two places
const HOLD = 0.3; // s a new place must last before the echo changes (no flicker on a doorstep)
const PHONE = phone;
/** What stands between you and a spot: known for `keep` s in cells of `cell` m, at most `fresh` new ones a frame; the spot this much over the ground it may lie on (m). */
const BETWEEN = { keep: 0.5, cell: 2, fresh: 2, up: 0.6 };

/** A small fixed random sequence, so every page makes the same echo. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The impulse response's samples, one array per channel: a few early reflections, then noise that dies away by 60 dB
 * over `seconds` and darkens from `damp` Hz to a quarter of it, peak 0.9. Pure, so it can be tested without a browser.
 */
export function impulse(rate: number, seconds: number, damp: number, channels: number, pre: number, early: number[]): Float32Array<ArrayBuffer>[] {
  const n = Math.max(1, Math.ceil(rate * (seconds + pre)));
  const out: Float32Array<ArrayBuffer>[] = [];
  for (let ch = 0; ch < channels; ch++) {
    const rnd = random(0x5eed + ch * 977);
    const d = new Float32Array(n);
    const start = Math.floor(pre * rate);
    const ramp = Math.max(1, Math.floor(0.0015 * rate));
    let y = 0;
    for (let i = start; i < n; i++) {
      const t = (i - start) / rate;
      const k = t / seconds;
      const a = Math.exp((-2 * Math.PI * damp * Math.pow(0.25, k)) / rate);
      y = (1 - a) * (rnd() * 2 - 1) + a * y;
      d[i] = y * Math.exp(-6.91 * k) * Math.min(1, (i - start) / ramp);
    }
    // The first reflections off the walls, each channel a little apart (they widen the room).
    early.forEach((s, j) => {
      const i = Math.floor((s + (ch ? 0.0007 * (j + 1) : 0)) * rate);
      if (i < n) d[i] += (rnd() < 0.5 ? -1 : 1) * 0.6 * Math.pow(0.75, j);
    });
    out.push(d);
  }
  let peak = 0;
  for (const d of out) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0) for (const d of out) for (let i = 0; i < d.length; i++) d[i] *= 0.9 / peak;
  return out;
}

export class Acoustics {
  /** Where the ears are now (the echo follows once it has lasted HOLD) */
  room: Room = 'outdoors';
  private heard: Room | null = null; // the echo playing in this audio context
  private ctx: AudioContext | null = null;
  private wanted: Room = 'outdoors';
  private held = 0;
  private buffers = new Map<Room, AudioBuffer>();
  private cos: number;
  private sin: number;
  /** What stands in the world (main.ts, once it is there). */
  walls: Walls | null = null;
  private ear = { x: 0, y: 0, z: 0 };
  private around = new Around();
  private street: StreetEcho | null = null;
  private turn = false;
  private clock = 0;
  private fresh = 0;
  private known = new Map<string, { h: number; till: number }>();

  /**
   * `church`: the church's place (shared/church.json: origin and yaw) and its ground height; `indoorsAt`: whether a
   * spot on the map is in a house (main.ts, it changes as insides come in).
   */
  constructor(private church: { origin: number[]; yaw: number; ground: number }, private indoorsAt: (x: number, z: number, y?: number) => boolean) {
    this.cos = Math.cos(church.yaw);
    this.sin = Math.sin(church.yaw);
    sound.setIndoorSpot((x, y, z) => this.spotIndoors(x, y, z));
    if (!PHONE) sound.setPaths({ between: (x, y, z) => { const h = this.between(x, y, z); return h > 0.02 ? muffled(h) : null; }, street: () => (this.street?.now.length ? this.street.into : null) });
  }

  /** On the roof terrace or the outside stair: outdoors. */
  private spotIndoors(x: number, y: number, z: number): boolean {
    return this.indoorsAt(x, z, y) || this.inChurch(x, y, z) !== null;
  }

  /** How much of a house stands between the ears and a spot (0..1). From inside, what is out of doors comes through the walls as a whole (sound.ts `outside`). */
  between(x: number, y: number, z: number): number {
    if (!this.walls || this.room === 'church' || this.room === 'tower' || (this.room === 'room' && !this.spotIndoors(x, y, z))) return 0;
    const key = `${Math.round(x / BETWEEN.cell)},${Math.round(y / BETWEEN.cell)},${Math.round(z / BETWEEN.cell)}`;
    const was = this.known.get(key);
    if (was && (was.till > this.clock || this.fresh >= BETWEEN.fresh)) return was.h;
    if (this.fresh++ >= BETWEEN.fresh) return 0;
    if (this.known.size > 99) this.known.clear();
    const h = hidden(this.walls, this.ear, { x, y: y + BETWEEN.up, z });
    this.known.set(key, { h, till: this.clock + BETWEEN.keep });
    return h;
  }

  /** What comes back off the walls round you now (the dev build's check). */
  get answers(): Echo[] {
    return this.street?.now ?? [];
  }

  /** Out of doors, one way looked at every other frame; a round done, the echoes follow. */
  private lookRound(c: AudioContext): void {
    if (PHONE || !this.walls) return;
    if (this.room !== 'outdoors') return this.street?.set([], this.ear);
    if ((this.turn = !this.turn) || !this.around.look(this.walls, this.ear)) return;
    this.street ??= new StreetEcho(c, sound.outside()!, impulse(c.sampleRate, SPREAD_S, 4200, 1, 0, [])[0], ECHO.most);
    this.street.set(echoes(this.around.d), this.ear);
  }

  /**
   * Where in the church a spot is, by its own walls (tools/church_plan.py): 'church' in the porch between its open doors, the
   * nave, the transept, the choir and on the loft, 'tower' on the stair and among the bells, 'room' in a sacristy; null outside.
   */
  inChurch(x: number, y: number, z: number): 'church' | 'tower' | 'room' | null {
    const dx = x - this.church.origin[0];
    const dz = z - this.church.origin[1];
    // The inverse of shared/church.mjs point(): local x along the nave, north across it.
    const lx = this.cos * dx - this.sin * dz;
    const north = -this.sin * dx - this.cos * dz;
    const ly = y - this.church.ground;
    const side = Math.abs(north);
    if (lx < -18.65 || lx > 13.95 || ly < 0 || ly > 15.4) return null;
    if (lx <= -13.9) return side > 2.02 ? null : ly < 3.2 && north > -1.1 ? 'church' : 'tower';
    if (ly > 9.5) return null;
    if (lx > 8.48 && side > 3.1) return side < 7.8 && ly < 4.1 ? 'room' : null;
    return side < (lx <= 1.04 ? 4.9 : 7.95) ? 'church' : null;
  }

  /**
   * Each frame: `indoors` as the HUD has it (in a house's rooms or on stairs), `surface` what you stand on (a roof
   * named after its floor, "1st floor roof", counts as out of doors here), `ear` the camera.
   */
  update(dt: number, indoors: boolean, surface: string | undefined, ear: { x: number; y: number; z: number }): void {
    const inRoom = indoors && !/roof/i.test(surface ?? '');
    const place: Room = this.inChurch(ear.x, ear.y, ear.z) ?? (inRoom ? 'room' : 'outdoors');
    if (place !== this.wanted) {
      this.wanted = place;
      this.held = 0;
    }
    this.held += dt;
    if (this.held >= HOLD) this.room = this.wanted;
    this.clock += dt;
    this.fresh = 0;
    Object.assign(this.ear, { x: ear.x, y: ear.y, z: ear.z });
    // Only once a click has let sound play (the context made before that stays shut).
    if (!sound.enabled || !(navigator.userActivation?.hasBeenActive ?? true)) return;
    const c = sound.context();
    if (!c) return;
    if (c !== this.ctx) {
      this.ctx = c;
      this.heard = null;
      this.street = null;
      this.buffers.clear();
    }
    this.lookRound(c);
    if (this.room === this.heard) return;
    const room = (this.heard = this.room);
    const p = room === 'outdoors' ? null : PRESETS[room];
    sound.echo(room !== 'outdoors' ? this.buffer(c, room) : null, p?.wet ?? 0, FADE);
    sound.muffle(p?.muffle ?? 0);
    if (import.meta.env.DEV) console.debug(`[acoustics] ${this.room}`);
  }

  /** The room's impulse response for this context, made the first time it is needed. */
  private buffer(c: BaseAudioContext, room: Exclude<Room, 'outdoors'>): AudioBuffer {
    let b = this.buffers.get(room);
    if (!b) {
      const p = PRESETS[room];
      const data = impulse(c.sampleRate, PHONE ? p.phone : p.seconds, p.damp, PHONE ? 1 : 2, p.pre, p.early);
      b = c.createBuffer(data.length, data[0].length, c.sampleRate);
      data.forEach((d, ch) => b!.copyToChannel(d, ch));
      this.buffers.set(room, b);
    }
    return b;
  }
}

/** Set by main.ts once the world is in; world/bells.ts asks it where the ears are. */
export const acoustics: { now: Acoustics | null } = { now: null };
