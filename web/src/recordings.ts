import table from './data/recordings.json';
import { phone } from './device';

/**
 * Recorded footsteps and gunshots (tools/sounds.py cuts them from two CC0 packs, docs/CREDITS.md), each kind one small
 * file holding all its takes. Fetched the first time one is wanted; until it is there, and always on a phone or tablet,
 * the sounds made in code play (src/footsteps.ts, src/weapon.ts): a phone fetches and keeps nothing for this.
 *
 * As big games mix a shot: the takes from close by and those from further off, with the echo of the land in them, over
 * one another by how far away it is; never the same take twice running, each a little higher or lower.
 */

type Bank = 'steps' | 'shots';
interface Held {
  buffer: AudioBuffer;
  /** How much later everything stands in the decoded sound than in the table (s): a decoder's own silence in front */
  shift: number;
}
const FILES: Record<Bank, () => string> = {
  steps: () => new URL('./sounds/steps.mp3', import.meta.url).href,
  shots: () => new URL('./sounds/shots.mp3', import.meta.url).href,
};
const held: Partial<Record<Bank, Held | 'coming' | 'none'>> = {};
const last = new Map<string, number>();

/** By how much the first loud sample lies off its place in the table (s). */
export function shiftOf(data: Float32Array, rate: number, mark: number, level = 0.2): number {
  const end = Math.min(data.length, Math.ceil((mark + 0.2) * rate));
  for (let i = 0; i < end; i++) if (Math.abs(data[i]) > level) return i / rate - mark;
  return 0;
}

/** Fetch a bank, once; not on a phone. */
export async function fetchRecordings(bank: Bank): Promise<void> {
  if (held[bank] || phone) return;
  held[bank] = 'coming';
  try {
    const r = await fetch(FILES[bank]());
    if (!r.ok) throw new Error(String(r.status));
    // Decoded apart from the game's own audio context, which may not run yet.
    const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await r.arrayBuffer());
    held[bank] = { buffer, shift: shiftOf(buffer.getChannelData(0), buffer.sampleRate, table[bank].mark) };
  } catch {
    held[bank] = 'none'; // the sounds made in code stay
  }
}

/** One of `n` takes, not the one before. */
export function another(key: string, n: number, random = Math.random): number {
  const before = last.get(key) ?? -1;
  let i = Math.floor(random() * (before < 0 ? n : n - 1));
  if (before >= 0 && i >= before) i++;
  i = Math.min(i, n - 1);
  last.set(key, i);
  return i;
}

/** A take of `key`, into `dest` at `t` with `gain`: the source, or null while the bank isn't there. */
function play(ctx: AudioContext, bank: Bank, key: string, take: number, dest: AudioNode, t: number, gain: number, rate: number): AudioBufferSourceNode | null {
  const h = held[bank];
  const takes = (table[bank].takes as unknown as Record<string, [number, number][]>)[key];
  if (!h || typeof h === 'string' || !takes) return null;
  const [at, length] = takes[take % takes.length];
  const src = ctx.createBufferSource();
  src.buffer = h.buffer;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(dest);
  src.start(t, Math.max(0, at + h.shift), length);
  return src;
}

/** How loud each gun is: all takes lie at one peak in the file. */
const LOUD: Record<string, number> = { pistol: 0.5, rifle: 0.52, shotgun: 0.72, sniper: 0.85 };
/** Metres over which a shot goes from the close takes to the distant ones. */
const CLOSE = 45;

/** How much of the close and of the distant takes a shot at `far` metres is made of. */
export function mix(far: number): { near: number; far: number } {
  const w = Math.min(1, far / CLOSE);
  return { near: Math.cos((w * Math.PI) / 2), far: 0.4 + 0.6 * Math.sin((w * Math.PI) / 2) };
}

/** A shot of gun `w` from `far` metres, heard at `t`, into `dest`. False: no recording (yet), so make it in code. */
export function recordedShot(ctx: AudioContext, dest: AudioNode, t: number, w: string, far: number): boolean {
  const h = held.shots;
  if (!h) void fetchRecordings('shots');
  if (!h || typeof h === 'string' || !(`${w} near` in table.shots.takes)) return false;
  // The air takes the high tones first.
  const air = ctx.createBiquadFilter();
  air.type = 'lowpass';
  air.Q.value = 0.4;
  air.frequency.value = Math.max(900, 19000 / (1 + (far / 70) ** 1.4));
  air.connect(dest);
  const rate = 0.97 + Math.random() * 0.06;
  const m = mix(far);
  const loud = LOUD[w];
  if (m.near > 0.02) play(ctx, 'shots', `${w} near`, another(`${w} near`, 2), air, t, loud * m.near, rate);
  play(ctx, 'shots', `${w} far`, another(`${w} far`, 2), air, t, loud * m.far, rate);
  return true;
}

/** How a floor colours a recorded step: which takes, up to which tone (Hz), how loud. */
const FLOORS: Record<string, { key: 'earth' | 'stone'; up: number; gain: number }> = {
  grass: { key: 'earth', up: 2400, gain: 0.62 },
  gravel: { key: 'earth', up: 16000, gain: 0.42 },
  stone: { key: 'stone', up: 9000, gain: 0.34 },
  tile: { key: 'stone', up: 14000, gain: 0.32 },
  wood: { key: 'stone', up: 1500, gain: 0.5 },
};
let foot = 0;

/** A step on `surface` at `t`, `volume` 0..1. False: no recording (yet, or not of this floor), so make it in code. */
export function recordedStep(ctx: AudioContext, dest: AudioNode, t: number, surface: string, volume: number): boolean {
  const f = FLOORS[surface];
  const h = held.steps;
  if (!h) void fetchRecordings('steps');
  if (!f || !h || typeof h === 'string') return false;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.5;
  // Softly put down: duller too.
  tone.frequency.value = f.up * (0.55 + 0.45 * Math.min(1, volume));
  tone.connect(dest);
  foot ^= 1; // the takes lie left, right, left, right
  play(ctx, 'steps', f.key, another(`${f.key}${foot}`, 3) * 2 + foot, tone, t, f.gain * volume, 0.93 + Math.random() * 0.14);
  return true;
}

/** Dev build: play as if nothing were fetched, to measure the sounds made in code beside the recorded ones. */
let away: typeof held | null = null;
export function pretendNone(on: boolean): void {
  if (!import.meta.env.DEV) return;
  if (on && !away) {
    away = { ...held };
    held.steps = held.shots = 'none';
  } else if (!on && away) {
    Object.assign(held, away);
    away = null;
  }
}
