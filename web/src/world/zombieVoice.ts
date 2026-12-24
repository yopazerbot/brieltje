import { phone } from '../device';
import { sound } from '../sound';
import { RATE, type Said, saying, TAKES, THROATS } from './throat';

/**
 * The zombies' voices as the game keeps and places them (the voices themselves: world/throat.ts). Every kind has its own five
 * takes, 2.6 MB in all, worked out a little every frame from when a game is about to begin (all of them in a quarter of a
 * second's work). Not on a phone, and before they are there: `say` gives null and the plain groan of old plays
 * (world/zombies.ts).
 */
const kept = new Map<string, AudioBuffer>();
/** What a first wave needs first: the call of the ones that walk */
const TODO = (['long', 'near', 'hit', 'sigh', 'moan'] as const).flatMap((what) => [0, 2, 3, 1, 4].map((kind) => ({ kind, what })));
const BUDGET = 0.8; // ms a frame
let making: ReturnType<typeof saying> | null = null;

/** A frame's worth of them; nothing once they are all there. */
export function makeVoices(): void {
  const c = kept.size < TODO.length && !phone ? sound.context() : null;
  if (!c) return;
  const until = performance.now() + BUDGET;
  do {
    const { kind, what } = TODO[kept.size];
    making ??= saying(THROATS[kind], TAKES[what], 5 + 77 * kept.size, 500);
    const r = making.next();
    if (!r.done) continue;
    making = null;
    const b = c.createBuffer(1, r.value.length, RATE);
    b.copyToChannel(r.value, 0);
    kept.set(`${kind} ${what}`, b);
  } while (kept.size < TODO.length && performance.now() < until);
}

/** One of `kind` says `what`, heard from `at`: `loud` its gain, `ref` how far it carries at full volume (m). How long it lasts (s); null while the takes aren't there. */
export function say(kind: number, what: Said, at: { x: number; y: number; z: number }, loud: number, ref: number): number | null {
  const b = kept.get(`${kind} ${what}`);
  if (!b) return null;
  const c = sound.context();
  const to = sound.at(at.x, at.y, at.z, ref, true, 'walls');
  if (!c || !to) return 0;
  const s = c.createBufferSource();
  s.buffer = b;
  s.playbackRate.value = 0.92 + Math.random() * 0.16; // no two the same
  const g = c.createGain();
  g.gain.value = loud;
  s.connect(g).connect(to);
  s.start();
  return b.duration / s.playbackRate.value;
}
