// How the zombies of a wave are dressed, in every Zombies game (Yoshi, 26 Dec 2026): most waves as always, some as a crew. The
// beach crew comes in swimwear, the night shift is a hospital's staff and patients. Clothes only: how many come, how fast they
// are, what they stand and how hard they hit is the same whatever they wear (shared/zombies.mjs knows nothing of this).
//
// A plain function of the game's seed and the wave's number, for the server (server/zombies.mjs, which tells every page) and for
// the page alone (main.ts): the two rooms of a duel see the same crews, and no page chooses one.
import { waveKind } from './zombies.mjs';

/** The crews there are. */
export const CREWS = Object.freeze(['beach', 'ward']);
/** What the host can choose for the games of an evening: by wave as everywhere, always the usual ones, or one crew in every wave. */
export const CLOTHES = Object.freeze(['waves', 'usual', ...CREWS]);

/** The first wave with a crew: the first three are the usual zombies. */
export const CREW_FROM = 4;
/** From this wave on both crews can come in one wave. */
export const MIX_FROM = 18;

/**
 * Between two rushes (waves 7, 12, 17 ...: runners only, and a runner keeps its own clothes) lie four waves; the first time
 * three, 4 to 6. Which of those are a crew's: never two next to each other, so there are always usual ones in between.
 */
const FIRST = [[1], [0, 2], [0, 2]];
const LATER = [[0, 2], [0, 3], [1, 3]];

/** One throw from the seed for the `k`-th stretch: a whole number under 2^32. */
function toss(seed, k) {
  let t = (seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/**
 * Who comes in wave `wave` of the game with this seed: [] (the usual zombies), one crew, or two in one wave (MIX_FROM). The
 * crews take turns, so the same one never comes twice in a row. `clothes`: the host's choice (CLOTHES); anything else is by wave.
 * A rush is never a crew's: nobody in it would look like one.
 */
export function crewsOf(seed, wave, clothes = 'waves') {
  if (clothes === 'usual' || !Number.isSafeInteger(wave) || wave < 1 || waveKind(wave) === 'rush') return [];
  if (CREWS.includes(clothes)) return [clothes];
  if (wave < CREW_FROM) return [];
  const n = seed >>> 0, k = Math.floor((wave - 3) / 5), first = FIRST[toss(n, 0) % FIRST.length];
  const waves = k ? LATER[toss(n, k) % LATER.length].map((i) => 5 * k + 3 + i) : first.map((i) => CREW_FROM + i);
  const at = waves.indexOf(wave);
  if (at < 0) return [];
  const turn = (k ? first.length + 2 * (k - 1) : 0) + at, [a, b] = n & 1 ? CREWS : [...CREWS].reverse();
  const late = Math.floor((MIX_FROM - 3) / 5); // the first stretch with a mixed wave: its second crew's wave, then every third one
  const mixed = turn - (first.length + 2 * (late - 1)) - 1;
  if (mixed >= 0 && mixed % 3 === 0) return [a, b];
  return [(turn - (mixed > 0 ? Math.floor(mixed / 3) + 1 : 0)) % 2 ? b : a];
}
