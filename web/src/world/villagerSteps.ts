/**
 * The feet of the villagers (world/villagers.ts) and of an officer (net/officer.ts): recorded walks and runs played by
 * the ground covered. A recording's own pace swings a little within each step, the game's figure goes at an even one, so
 * its planted foot slid 4 cm a step and up to 10. Here the frames of a loop are spread over the ground that planted foot
 * covers, instead of over time. Plus the moments in a loop at which the feet pass each other, to set off and stop at.
 */

/** Each frame's left ankle and ball of the foot, then the right ones: how high, and how far ahead (m). Four numbers a frame. */
export interface Feet {
  up: Float32Array;
  ahead: Float32Array;
}
export interface Even {
  /** Which moment of the loop (in frames, 0..frames) each frame should show */
  at: Float32Array;
  /** How far the loop carries the figure (m), as its planted feet have it */
  dist: number;
}

const NEAR = 0.03; // m over its lowest: a foot this high is no longer planted
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** `frames` of a loop recorded over `dist` m, evened out; null when its feet never stand still (left as it is). */
export function evenSteps(feet: Feet, frames: number, dist: number): Even | null {
  const { up, ahead } = feet;
  const mean = dist / frames;
  const low = [0, 1, 2, 3].map((p) => {
    let least = Infinity;
    for (let f = 0; f < frames; f++) least = Math.min(least, up[f * 4 + p]);
    return least;
  });
  // How far the planted foot (its heel, then its ball) goes back under the figure from each frame to the next.
  let gone = new Float32Array(frames);
  let known = 0;
  let sum = 0;
  for (let f = 0; f < frames; f++) {
    const next = (f + 1) % frames;
    let way = 0;
    let weight = 0;
    for (let p = 0; p < 4; p++) {
      const back = ahead[f * 4 + p] - ahead[next * 4 + p];
      const over = Math.max(up[f * 4 + p], up[next * 4 + p]) - low[p];
      const w = Math.max(0, 1 - over / NEAR) ** 2 * clamp((back / mean - 0.4) / 0.3, 0, 1);
      way += w * back;
      weight += w;
    }
    if (weight <= 0.05) continue;
    gone[f] = way / weight;
    sum += gone[f];
    known++;
  }
  if (known < frames * 0.2) return null;
  // In the air: as fast as on the ground. Then smoothed, so no frame is rushed or held.
  const usual = sum / known;
  gone = gone.map((v) => (v ? clamp(v, 0.6 * usual, 1.6 * usual) : usual));
  for (let k = 0; k < 2; k++) gone = gone.map((v, f, a) => (a[(f + frames - 1) % frames] + 2 * v + a[(f + 1) % frames]) / 4);
  const whole = gone.reduce((a, b) => a + b, 0);
  const at = new Float32Array(frames);
  for (let f = 0, j = 0, past = 0; f < frames; f++) {
    const want = (f / frames) * whole;
    while (j < frames - 1 && past + gone[j] < want) past += gone[j++];
    at[f] = j + (want - past) / gone[j];
  }
  return { at, dist: whole };
}

/** The moment of the loop (0..1) to show at `phase` (0..1) of the ground it covers. */
export function evenAt(even: Even | null | undefined, phase: number): number {
  if (!even) return phase;
  const n = even.at.length;
  const f = (((phase % 1) + 1) % 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const b = i + 1 < n ? even.at[i + 1] : n;
  return (even.at[i] + (b - even.at[i]) * (f - i)) / n;
}

/** Where in every walk and run the feet are side by side, the right one swinging through (0..1); half a loop on, the left one. */
export const PASSING = 0.3;

/** Stopping at `phase` (loops): how much further the walk goes for its feet to be side by side; a little back when only just past that. */
export function toPassing(phase: number): number {
  const u = (phase - PASSING) * 2;
  const past = u - Math.floor(u);
  return (past < 0.24 ? -past : 1 - past) / 2;
}
