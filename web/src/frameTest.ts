/**
 * How long a frame takes, for Auto's choice of preset (src/graphics.ts pickQuality, main.ts autoDetect).
 *
 * Until 23 Dec 2026 five frames were timed one by one right after a preset's first, and that said more about the moment than
 * about the computer. A fast PC (its frames settle at 8 to 10 ms on Ultra) fell to High or even Low, building every
 * preset's shaders on the way:
 * - The chip was behind: one of the five frames stood still for 2.7 s, for shaders and textures asked for before. So the
 *   chip catches up first, and nothing new may come in.
 * - The wait for the chip after each frame fell in step with the screen: 17 ms a frame on every preset, one refresh at
 *   60 Hz. So RUN frames are drawn one after another and waited for once: the screen's beat then adds at most a RUN-th.
 * - The best run counts: a computer that can't keep up has no good run, and one stop doesn't hide the good ones.
 */

/** Frames in a run: more than what is drawn only every second or third frame needs (the far shadows, the glass's views). */
export const RUN = 6;
/** At most this many runs a view. */
const RUNS = 6;
/** A run this far under the limit is enough: no need to look for a better one. */
const EASY = 0.85;
/** Two runs this close to each other, both over the limit: that is the computer's pace. */
const SAME = 0.2;
/** Before the timing: at most this many times a frame that brought new shaders, and this long (ms) of frames without. */
const WAITS = 8;
const QUIET = 500;

/** Whether to draw another run: `runs`, the ms per frame of those so far; `limit`, the ms a frame may take. */
export function goOn(runs: number[], limit: number): boolean {
  const best = Math.min(...runs);
  if (best <= limit * EASY || runs.length >= RUNS) return false;
  const near = runs.filter((r) => r <= best * (1 + SAME)).length;
  return !(near >= 2 && best > limit);
}

/** What a test needs of the page. */
export interface FrameTest {
  /** Draws a frame */
  frame: () => void;
  /** Waits, the page standing still, until the chip has drawn what was asked of it */
  drawn: () => void;
  /** Waits, with the page going on, until the chip has caught up with everything asked of it */
  settled: () => Promise<unknown>;
  /** A number that changes when a shader is made */
  news: () => number;
  /** The ms a frame may take */
  limit: number;
  now?: () => number;
}

/**
 * One view's time per frame. First frames until RUN in a row brought no new shader (the glass's views come in turns, the
 * far shadows every second frame), the chip caught up after each that did; then the timing.
 */
export async function timeFrames({ frame, drawn, settled, news, limit, now = () => performance.now() }: FrameTest): Promise<number> {
  await settled();
  for (let quiet = 0, waits = 0, spent = 0; quiet < RUN && spent < QUIET;) {
    const was = news();
    const t = now();
    frame();
    drawn();
    if (news() === was) {
      quiet++;
      spent += now() - t;
      continue;
    }
    quiet = 0;
    if (++waits > WAITS) break;
    await settled();
  }
  await settled();
  const runs: number[] = [];
  do {
    const t = now();
    for (let i = 0; i < RUN; i++) frame();
    drawn();
    runs.push((now() - t) / RUN);
  } while (goOn(runs, limit));
  return Math.min(...runs);
}
