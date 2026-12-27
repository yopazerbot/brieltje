/**
 * The time left in the game that is on (the bar at the top, the calls near the end of a match). The server says it every
 * so often and it runs by itself in between. It stands still while the connection is down, and while the host of a game
 * night has frozen everyone: the server's own clock waits then too (server/modes.mjs hold), and between two of its words
 * the bar counted a second down and jumped back up.
 */
export class GameClock {
  private ends = 0;
  /** ms left while it stands; null: it runs */
  private stood: number | null = null;
  private readonly why = new Set<'offline' | 'freeze'>();

  /** The server's word: `ms` left. */
  set(ms: number): void {
    this.ends = performance.now() + ms;
    if (this.stood !== null) this.stood = ms;
  }

  /** It stands (`on`) for this reason, or no longer does; it runs again once none is left. */
  stand(why: 'offline' | 'freeze', on: boolean): void {
    if (on) this.why.add(why);
    else this.why.delete(why);
    if (this.why.size) this.stood ??= this.ends - performance.now();
    else if (this.stood !== null) {
      this.ends = performance.now() + this.stood;
      this.stood = null;
    }
  }

  /** ms left; below 0 once the time is up and the server hasn't said what comes next. */
  get left(): number {
    return this.stood ?? this.ends - performance.now();
  }
}
