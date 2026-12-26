import * as THREE from 'three';
import { sound } from '../sound';
import { COURSE, place, WATCHERS } from './jumpPlace';
import { mood } from './mood';
import { VILLAGER_KIND as K, VILLAGER_UMBRELLA, type Extra, type Villagers } from './villagers';

/**
 * Who watches at the jumping course, and what you hear there: a few of the village along the rail and on the bales when
 * somebody rides, heads after the horse, who clap for a clear round; the knock of a pole, the judges' bell. The figures
 * are the villagers' (world/villagers.ts addExtras: their models, clips and draws), the sounds made here in code. For
 * show only, each page its own, on Medium and up. Fetched with the ring (world/jumping.ts).
 */

/** A knock of wood: a short ring of a pole's own tones, duller on the grass. */
export function knock(at: THREE.Vector3, loud: number, ground: boolean): void {
  const ctx = sound.context(), dest = sound.at(at.x, at.y, at.z, 6);
  if (!ctx || !dest) return;
  const t = ctx.currentTime, off = 0.94 + 0.12 * Math.random();
  for (const [f, g, s] of ground ? [[150, 0.5, 0.09], [236, 0.22, 0.07]] : [[412, 0.42, 0.11], [655, 0.26, 0.08], [1130, 0.13, 0.045]]) {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f * off * 1.06, t);
    o.frequency.exponentialRampToValueAtTime(f * off, t + 0.03);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g * loud, t + 0.003);
    v.gain.exponentialRampToValueAtTime(0.0001, t + s * (1 + loud));
    o.connect(v).connect(dest);
    o.start(t);
    o.stop(t + 0.3);
  }
}

/** The judges' bell: you may start (once), or your round is over (twice). */
export function bell(times: number): void {
  const [x, z] = place(0.5, COURSE.ring.half[1] + 1.2), ctx = sound.context(), dest = sound.at(x, 2.5, z, 22);
  if (!ctx || !dest) return;
  for (let k = 0; k < times; k++) for (const [f, g, s] of [[1180, 0.2, 1.3], [2370, 0.1, 0.8], [3560, 0.05, 0.4]]) {
    const t = ctx.currentTime + k * 0.32, o = ctx.createOscillator(), v = ctx.createGain();
    o.frequency.value = f;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.004);
    v.gain.exponentialRampToValueAtTime(0.0001, t + s);
    o.connect(v).connect(dest);
    o.start(t);
    o.stop(t + s + 0.05);
  }
}

let hands: AudioBuffer | null = null;
/** Two hands together at a place, now and then over `secs`: each at their own pace. */
function clapping(x: number, y: number, z: number, secs: number): void {
  const ctx = sound.context(), dest = sound.at(x, y + 1.2, z, 9);
  if (!ctx || !dest) return;
  if (!hands || hands.sampleRate !== ctx.sampleRate) {
    hands = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
    const d = hands.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / d.length) * 7);
  }
  const f = ctx.createBiquadFilter(), v = ctx.createGain(), pace = 0.21 + 0.07 * Math.random();
  f.type = 'bandpass';
  f.frequency.value = 900 + 900 * Math.random();
  f.Q.value = 0.9;
  v.gain.value = 0.5;
  f.connect(v).connect(dest);
  for (let t = Math.random() * 0.4; t < secs; t += pace * (0.92 + 0.16 * Math.random())) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = hands;
    g.gain.value = Math.min(1, (secs - t) / 1.2) * (0.6 + 0.4 * Math.random());
    s.connect(g).connect(f);
    s.start(ctx.currentTime + t);
  }
}

const SKINS = ['#f3cfb3', '#eac0a0', '#e2b08d', '#d29e7b', '#a46c4c', '#64402b'];
const KINDS = [K.woman, K.child, K.man, K.elder, K.teen, K.woman, K.elder, K.child, K.man];

interface Watcher extends Extra {
  sits: boolean;
  dressed: boolean;
  until: number; // claps until then (this life's own clock)
  from: string;
  fromTime: number;
  blend: number;
}

export class JumpLife {
  private people: Watcher[] = [];
  private shown = 0;
  private clock = 0;
  private built = false;

  constructor(private readonly villagers: Villagers, private readonly ground: (x: number, z: number) => number) {
    villagers.addExtras(() => (this.shown > 0 ? this.people : []));
  }

  private build(): boolean {
    if (!this.villagers.clipOf(K.child, 'Idle')) return false; // the models aren't in yet
    this.built = true;
    WATCHERS.forEach(({ at, sits }, i) => {
      const [x, z] = place(...at), kind = KINDS[i % KINDS.length], [mx, mz] = place(at[0] * 0.8, 0);
      this.people.push({
        kind, x, y: this.ground(x, z), z, yaw: Math.atan2(mx - x, mz - z), scale: 0.96 + ((i * 0.37) % 1) * 0.08, clip: sits && this.villagers.clipOf(kind, 'Sit') ? 'Sit' : i % 3 === 1 ? 'Talk' : 'Idle',
        time: i * 1.7, pal: 0, fade: 0, flags: 0, sits: !!sits, dressed: false, until: -1, from: '', fromTime: 0, blend: 1,
      });
    });
    return true;
  }

  /** They clap: all of them for a clear round (`all`), a few for one that ended with points. */
  applaud(all: boolean): void {
    if (this.shown < 0.3) return;
    this.people.forEach((p, i) => {
      if (p.fade < 0.3 || (!all && i % 3)) return;
      const secs = all ? 4 + (i % 3) * 0.7 : 2;
      clapping(p.x, p.y, p.z, secs);
      p.until = this.clock + secs;
    });
  }

  /** Each frame near the ring: `on`: somebody rides; `at`: that horse, whom they follow. */
  update(dt: number, on: boolean, at: { x: number; z: number } | null): void {
    this.shown = Math.max(0, Math.min(1, this.shown + (on ? dt : -dt * 0.6) / 1.4));
    if (this.shown <= 0 || (!this.built && !this.build())) return;
    this.clock += dt;
    const rain = mood.rain > 0.5, few = rain ? 0.5 : mood.night > 0.6 ? 0.7 : 1;
    this.people.forEach((p, i) => {
      if (!p.dressed) {
        const got = this.villagers.dressRow(p.kind, { 0: SKINS[(i * 5 + 1) % 4] }, 0);
        if (!got) return; // no row free now
        [p.pal, p.flags, p.dressed] = [got.pal, got.flags, true];
      }
      const keep = (i * 0.618) % 1 < few;
      p.fade = Math.min(this.shown, keep ? 1 : Math.max(0, p.fade - dt));
      if (rain && !p.sits) p.flags |= VILLAGER_UMBRELLA;
      else p.flags &= ~VILLAGER_UMBRELLA;
      // Their heads and shoulders go with the horse, those who stand turn with it.
      if (at && !p.sits) {
        const to = Math.atan2(at.x - p.x, at.z - p.z), d = Math.atan2(Math.sin(to - p.yaw), Math.cos(to - p.yaw));
        p.yaw += Math.sign(d) * Math.min(Math.abs(d), Math.max(0, Math.abs(d) - 0.15) * 3 * dt);
      }
      const claps = this.clock < p.until;
      const clip = p.sits ? 'Sit' : claps ? (this.villagers.clipOf(p.kind, 'Cheer') ? 'Cheer' : 'Wave') : rain ? 'StandUmb' : i % 3 === 1 ? 'Talk' : 'Idle';
      const next = this.villagers.clipOf(p.kind, clip) ? clip : 'Idle';
      if (next !== p.clip) [p.from, p.fromTime, p.blend, p.clip, p.time] = [p.clip, p.time, 0, next, 0];
      p.blend = Math.min(1, p.blend + dt / 0.25);
      p.time += dt;
      p.glad = claps ? 1 : 0.35;
    });
  }

  /** Their colours given back. */
  clear(): void {
    for (const p of this.people) if (p.dressed) this.villagers.freeRow(p.pal);
    this.people = [];
    this.built = false;
    this.shown = 0;
  }
}
