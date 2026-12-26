import { CHURCH_AT, CHURCH_GUESTS, DECKS, inChurch, toMap, toPlan } from '../../shared/churchParty.mjs';
import { sound } from '../sound';
import { Band, type Venue } from './bandSound';
import { DROP, service } from './churchTune';
import { PartyMusic } from './partyMusic';
import type { At } from './tones';

/**
 * The hidden party's music as it sounds in the church (toys/churchParty.ts): the organ that turns into disco (churchTune.ts)
 * through a band of its own (bandSound.ts, the hall's), out of four loudspeakers: two by the choir's arch, two half way down
 * the nave. The organ alone has the whole church's echo; with the beat most of that goes, or it would drown in it. Out on the
 * square it is a soft thump through the doors. The record that is grabbed when somebody pulls the lever back is made here too.
 */

const spot = (u: number, n: number, y: number): At => {
  const [x, z] = toMap(u, n);
  return { x, y: CHURCH_AT.ground + y, z };
};
const CHURCH: Venue = {
  speakers: [spot(7.2, 3, 3.2), spot(7.2, -3, 3.2), spot(-5, 4.2, 3.4), spot(-5, -4.2, 3.4)],
  heard: { hall: [0.6, 18000], house: [0.3, 1300], out: [0.34, 480] }, far: 62, near: 5, dry: true,
};
/** What is left of the church's echo under the beat */
const ECHO = 0.2;
const LOUD = 0.34;
const AT = spot(DECKS.u, DECKS.n + DECKS.apart, DECKS.y);

/** Where (x, y, z) is: in the church, or outside it and how far from its walls (m). */
function hears(x: number, y: number, z: number): ['hall' | 'out', number] {
  const h = y - CHURCH_AT.ground;
  if (inChurch(x, z) && h > -1 && h < 9) return ['hall', 0];
  const [u, n] = toPlan(x, z);
  const off = (u0: number, u1: number, half: number) => Math.hypot(Math.max(0, u0 - u, u - u1), Math.max(0, Math.abs(n) - half), Math.max(0, h - 9));
  return ['out', Math.min(off(-17.5, 13.5, 4.8), off(1, 7.8, 7.9))];
}

export class ChurchMusic {
  private readonly band = new Band(CHURCH);
  private readonly music = new PartyMusic({ band: this.band, play: service, voices: ['pipes', 'bassline', 'piano', 'strings', 'bells'], hands: CHURCH_GUESTS.map((g) => ({ x: g.x, y: g.y + 1.2, z: g.z })), loud: LOUD });
  private here = false;

  /** Somebody is by the lever, or the party is on: its sounds are made, what comes first the first. */
  ready(): void {
    if (!sound.enabled) return;
    if (!this.here) this.band.come();
    this.here = true;
    this.band.voice('pipes');
    this.music.ready();
    for (const v of ['bassline', 'piano', 'strings', 'bells'] as const) this.band.voice(v);
  }

  /** A frame of it, `t` s after the lever; (x, y, z): the ears; `level`: the Music setting. */
  step(t: number, now: number, level: number, ear: At): void {
    this.ready();
    this.band.heard(...hears(ear.x, ear.y, ear.z));
    this.band.echo(t < DROP - 0.05 ? 1 : ECHO, 0.12);
    this.music.step(t, now, level);
  }

  /** It is over; `grabbed`: somebody pulled the lever back, and the record is held under a hand. */
  stop(grabbed: boolean, level: number): void {
    this.music.stop(false);
    if (!grabbed) return;
    this.band.hush(0.05);
    scratch(AT, Math.min(1, 2 * level) * 0.5);
  }

  /** Two hands that meet, at (x, y, z). */
  slap(at: At): void {
    this.band.clap(2, 0.8, at);
    this.band.clap(5, 0.5, at, this.band.now + 0.006);
  }

  /** Nobody is near any more. */
  done(): void {
    if (this.here) this.band.done();
    this.here = false;
  }
}

let held: AudioBuffer | null = null;
/** How fast the record goes under the hand (1: as it plays), and until when (s): on, back, on, back, and it lies still. */
const HAND = [[0.05, 2.4], [0.15, -3.6], [0.23, 3.9], [0.36, -2.4], [0.46, 0]] as const;

/** The record grabbed and pulled back under the needle: some of a chord and a good deal of groove, wherever the hand takes it. */
export function scratchOf(rate: number, roll: () => number = Math.random): Float32Array<ArrayBuffer> {
  const x = new Float32Array(Math.ceil(0.5 * rate));
  const groove = Float32Array.from({ length: 4096 }, () => roll() * 2 - 1);
  let at = 0.3, v = 1, low = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / rate, k = HAND.findIndex((h) => t < h[0]), to = k < 0 ? 0 : HAND[k][1];
    v += (to - v) * (1 - Math.exp(-1 / (0.011 * rate)));
    at += v / rate;
    let y = 0;
    for (const f of [196, 247, 294]) for (let h = 1; h <= 7; h++) y += Math.sin(2 * Math.PI * f * h * at) / h;
    const g = at * 5200, a = Math.floor(g), n = groove[a & 4095] * (1 - (g - a)) + groove[(a + 1) & 4095] * (g - a);
    y = (y * 0.16 + n * 0.8) * Math.min(1, Math.abs(v) / 2.2) ** 1.2;
    low += (y - low) * 0.72;
    x[i] = low * Math.min(1, i / (0.002 * rate)) * Math.min(1, (x.length - i) / (0.02 * rate));
  }
  return x;
}

function scratch(at: At, loud: number): void {
  const ctx = sound.context(), dest = sound.at(at.x, at.y, at.z, 6);
  if (!ctx || !dest || loud <= 0) return;
  if (!held || held.sampleRate !== ctx.sampleRate) {
    const x = scratchOf(ctx.sampleRate);
    held = ctx.createBuffer(1, x.length, ctx.sampleRate);
    held.copyToChannel(x, 0);
  }
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = held;
  g.gain.value = loud;
  s.connect(g).connect(dest);
  s.start();
  s.onended = () => g.disconnect();
}
