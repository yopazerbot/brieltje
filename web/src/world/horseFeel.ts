import * as THREE from 'three';
import HORSES from '../../shared/horses.json';
import { sound } from '../sound';
import { snort } from './horses';
import { snowCover } from './snowCover';
import { wet } from './wetGround';

/**
 * The feel of speed on horseback (Yoshi, 12 Dec 2026: "Anything else horseriding we can improve?"): dust from the hooves
 * on dry ground at a gallop (not after rain, not on snow), the wind in your ears at a gallop, and a snort or a whinny when
 * you spur it on. Every sound is made in code, as the hooves' (world/horses.ts). The dust is a few puffs from the
 * particles every effect shares (world/effects.ts hoofDust): one a hoof on Low and on a phone, nothing new on the chip.
 */

/** The ground is too wet for dust from this much rain (world/wetGround.ts), or too white from this much snow. */
const WET = 0.2;
const SNOW = 0.15;
/** Seconds between two calls of the horse you spur on. */
const CALL_GAP = 4;

export class HorseFeel {
  /** Low or a phone: the least dust */
  low = false;
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private lastCall = -Infinity;
  private lastBalk = -Infinity;

  /** `puffs` throws n puffs of dust at a point (world/effects.ts hoofDust). */
  constructor(private puffs: (at: THREE.Vector3, n: number) => void) {}

  /** A hind hoof came down at a gallop on soft ground (world/horses.ts onDust): dust, when the ground is dry. */
  dust(at: THREE.Vector3): void {
    if (wet.amount.value > WET || snowCover.value > SNOW) return;
    this.puffs(at, this.low ? 1 : 3);
  }

  /** You spurred it into a gallop (world/horses.ts onSpur): now and then a whinny, else a snort. */
  spur(at: THREE.Vector3): void {
    const now = performance.now() / 1000;
    if (now - this.lastCall < CALL_GAP) return;
    this.lastCall = now;
    if (Math.random() < 0.35) whinny(at);
    else snort(at);
  }

  /** Asked to jump from a stand or a walk (world/horses.ts onBalk): it snorts, and stays down. */
  balk(at: THREE.Vector3): void {
    const now = performance.now() / 1000;
    if (now - this.lastBalk < 0.8) return;
    this.lastBalk = now;
    snort(at);
  }

  /** Every frame: the wind in your ears follows your horse's speed (m/s; null off the horse). */
  update(dt: number, speed: number | null): void {
    const ctx = sound.context();
    if (!ctx) return;
    const u = speed === null ? 0 : Math.min(1, Math.max(0, (Math.abs(speed) - HORSES.trot) / (HORSES.gallop - HORSES.trot)));
    if (u <= 0 && !this.wind) return;
    const w = (this.wind ??= windLoop(ctx));
    if (!w) return;
    const k = Math.min(1, dt * 3);
    const level = 0.11 * u * u;
    w.gain.gain.value += (level - w.gain.gain.value) * k;
    w.filter.frequency.value += (500 + 900 * u - w.filter.frequency.value) * k;
  }
}

/** The wind: a second of noise, looped, through a soft band that opens up with the speed. Made once. */
function windLoop(ctx: AudioContext): { gain: GainNode; filter: BiquadFilterNode } | null {
  const out = sound.out();
  if (!out) return null;
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    last = last * 0.96 + (Math.random() * 2 - 1) * 0.04; // a softer, rushing noise
    d[i] = last * 6;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 0.6;
  filter.frequency.value = 500;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(filter).connect(gain).connect(out);
  src.start();
  return { gain, filter };
}

/** A whinny, made in code: a voice that rises, shakes fast and falls away, with breath through it. */
function whinny(at: THREE.Vector3): void {
  const ctx = sound.context();
  const dest = sound.at(at.x, at.y + 1.6, at.z, 5);
  if (!ctx || !dest) return;
  const t = ctx.currentTime;
  const len = 1.25;
  const voice = ctx.createOscillator();
  voice.type = 'sawtooth';
  voice.frequency.setValueAtTime(520, t);
  voice.frequency.linearRampToValueAtTime(980, t + 0.18);
  voice.frequency.exponentialRampToValueAtTime(700, t + 0.6);
  voice.frequency.exponentialRampToValueAtTime(320, t + len);
  // The shake: fast and wide, as a horse's whinny has.
  const shake = ctx.createOscillator();
  shake.frequency.setValueAtTime(18, t);
  shake.frequency.linearRampToValueAtTime(11, t + len);
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(25, t);
  depth.gain.linearRampToValueAtTime(70, t + len);
  shake.connect(depth).connect(voice.frequency);
  // Two formants through the nose and the throat.
  const nose = ctx.createBiquadFilter();
  nose.type = 'bandpass';
  nose.frequency.value = 1500;
  nose.Q.value = 2.5;
  const throat = ctx.createBiquadFilter();
  throat.type = 'bandpass';
  throat.frequency.value = 800;
  throat.Q.value = 3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.32, t + 0.06);
  g.gain.setValueAtTime(0.3, t + 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  voice.connect(nose).connect(g);
  voice.connect(throat).connect(g);
  g.connect(dest);
  voice.start(t);
  shake.start(t);
  voice.stop(t + len + 0.05);
  shake.stop(t + len + 0.05);
  // And a breath out at the end.
  setTimeout(() => snort(at), len * 800);
}
