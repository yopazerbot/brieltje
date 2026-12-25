import { phone } from './device';
import { noise, type Part, RATE, type Work } from './handling';
import { sound } from './sound';

/**
 * What you handle, heard (handling.ts makes the numbers): each part is made once and kept, two takes of it (on a phone
 * one), a few kilobytes each. The ones a gun needs are made ahead, one a frame (`ready`, `prepare`).
 */
const TAKES = phone ? 1 : 2;
const kept = new Map<string, AudioBuffer>();
const wanted = new Set<string>();

function take(ctx: AudioContext, part: Part, n: number): AudioBuffer {
  const key = `${part}${n}`;
  let b = kept.get(key);
  if (!b) {
    const d = noise(part, n);
    b = ctx.createBuffer(1, d.length, RATE);
    b.copyToChannel(d, 0);
    kept.set(key, b);
  }
  wanted.delete(key);
  return b;
}

/** These will be wanted soon. */
export function ready(parts: readonly Part[]): void {
  for (const p of parts) for (let n = 0; n < TAKES; n++) if (!kept.has(`${p}${n}`)) wanted.add(`${p}${n}`);
}

/** Every frame: one of them is made, about a millisecond. */
export function prepare(): void {
  const ctx = wanted.size ? sound.context() : null;
  if (!ctx) return;
  const [key] = wanted;
  take(ctx, key.slice(0, -1) as Part, Number(key.at(-1)));
}

/** Plays `works`, `loud` (its gain), at your own hands or from `at`: gives back how to break it off, or null without sound. */
export function hands(works: readonly Work[], loud: number, at?: { x: number; y: number; z: number }): (() => void) | null {
  const ctx = sound.context();
  const dest = works.length ? (at ? sound.at(at.x, at.y, at.z, 2, true, 'walls') : sound.out()) : null;
  if (!ctx || !dest) return null;
  const all = ctx.createGain();
  all.gain.value = loud;
  all.connect(dest);
  for (const w of works) {
    const src = ctx.createBufferSource();
    src.buffer = take(ctx, w.part, Math.floor(Math.random() * TAKES));
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    src.connect(all);
    src.start(ctx.currentTime + w.at);
  }
  return () => {
    all.gain.setValueAtTime(loud, ctx.currentTime);
    all.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.03);
  };
}
