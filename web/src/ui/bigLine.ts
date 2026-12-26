// The big line across the screen: one at a time, three seconds long. A new one takes its place at once, but a line
// that has to be read (a wave's name, a warning) stands for a moment first, and what comes after it waits that long.

export interface Line {
  big: string;
  small: string;
  /** Seconds it stands before another may take its place (0: at once). */
  hold: number;
}

/** How long a line stands with nothing after it (s). */
export const STANDS = 3;
/** How long one that has to be read stands at least (s). */
export const READ = 2;

export class BigLine {
  private show: (line: Line | null) => void;
  private left = 0;
  private held = 0;
  /** What has to be read waits in its turn. Of the rest only the newest: an older pickup is no news any more. */
  private turn: Line[] = [];
  private newest: Line | null = null;

  /** `show`: puts a line on the screen, or takes it away (null). */
  constructor(show: (line: Line | null) => void) {
    this.show = show;
  }

  say(big: string, small: string, hold = 0): void {
    const line = { big, small, hold };
    if (this.held <= 0) this.put(line);
    else if (hold > 0) this.turn.push(line);
    else this.newest = line;
  }

  /** Every frame. */
  tick(dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    this.held -= dt;
    if (this.held <= 0) {
      const next = this.turn.shift() ?? this.newest;
      if (next) {
        if (next === this.newest) this.newest = null;
        return this.put(next);
      }
    }
    if (this.left <= 0) this.show(null);
  }

  private put(line: Line): void {
    this.left = Math.max(STANDS, line.hold);
    this.held = line.hold;
    this.show(line);
  }
}
