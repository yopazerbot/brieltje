/**
 * When a walking figure's feet come down, read from its own clip: so a step is heard as the foot is seen to land, and a
 * foot it drags is heard dragging (the zombies': world/zombies.ts). `at` and `len` are shares of the loop (0..1).
 */
export interface Landing {
  /** When it is down */
  at: number;
  /** For how much of the loop before that it scraped along (0: it was lifted clear) */
  scrape: number;
  /** Where it stands then, from the figure's middle: ahead, and to its left (m) */
  ahead: number;
  aside: number;
}

/** One frame of a foot: how high its ankle and its toes are, how far forward and how far to the figure's left (m). */
export interface Foot {
  ankle: number;
  toe: number;
  along: number;
  across?: number;
}

/** A foot counts as down with its ankle below this share of how high it goes. */
const DOWN = 0.22;
/** m: toes that come no higher than this on their way forward drag. */
export const DRAGGED = 0.022;

/** `foot`: the frames of a loop. */
export function landings(foot: readonly Foot[]): Landing[] {
  const n = foot.length;
  const low = Math.min(...foot.map((f) => f.ankle)), top = Math.max(...foot.map((f) => f.ankle)) - low;
  if (n < 3 || top < 0.03) return [];
  const at = (i: number) => foot[((i % n) + n) % n];
  const up = (i: number) => at(i).ankle - low > DOWN * top;
  const floor = Math.min(...foot.map((f) => f.toe));
  const out: Landing[] = [];
  for (let i = 0; i < n; i++) {
    if (up(i) || !up(i - 1) || !up(i - 2)) continue;
    // Its way forward: back from where it was furthest on, for as long as it came on. Its toes come up at the end of it
    // anyway, to land on the heel.
    let end = 0;
    while (end < n && at(i - end - 1).along > at(i - end).along) end++;
    let swing = end + 1;
    while (swing < n && at(i - swing - 1).along < at(i - swing).along) swing++;
    const from = at(i - swing).along, way = at(i - end).along - from;
    let clear = 0;
    for (let k = swing; k > end && at(i - k).along - from < 0.6 * way; k--) clear = Math.max(clear, at(i - k).toe - floor);
    out.push({ at: i / n, scrape: clear < DRAGGED ? swing / n : 0, ahead: at(i).along, aside: at(i).across ?? 0 });
  }
  return out;
}

/** Whether a loop that went from `was` to `now` (in loops, going on past 1) passed `at` on the way. */
export const passed = (was: number, now: number, at: number): boolean => Math.floor(now - at) > Math.floor(was - at);
