/**
 * The clock all players share, as this page knows it: what walks and drives by it (villagers, traffic, cats, horses out
 * in the meadows) is worked out from the server's time alone, on every page and on the server, which says whom a
 * shot or a blast can reach.
 *
 * The welcome says the time. A page that stands still just then, building its shaders as it joins, reads it a second or
 * more after it was sent, and until 27 Dec 2026 kept that error for the whole visit: its cats walked up to a metre behind
 * everybody else's, its cars fifteen. Every ping says the time as well now, every two seconds. A message can only come
 * too late, never too early, so of the last few the one that came quickest is right.
 */

/** Pings looked back over: ten seconds of them. */
const KEEP = 5;
/** ms the clock is put forward for. Less isn't seen, and a car would tremble with every ping. */
const LATE = 60;
/** ms it is put back for: the server's own clock was set. A few slow pings in a row are no reason. */
const BACK = 500;

export class ServerTime {
  /** The server's time minus this page's, for each of the last messages, and what the page goes by */
  private gaps: number[] = [];
  private gap = NaN;

  /** The first word on a new connection: gone by from now on. `local`: performance.now() as it was read. */
  welcome(server: number, local: number): void {
    this.gap = server - local;
    this.gaps = [this.gap];
  }

  /** The time in a ping. What the server's clock says now when the page has to be set by it; null while it is right. */
  heard(server: number, local: number): number | null {
    this.gaps.push(server - local);
    if (this.gaps.length > KEEP) this.gaps.shift();
    const best = Math.max(...this.gaps);
    const off = best - this.gap;
    if (!(off > LATE || off < -BACK)) return null; // (also before a welcome)
    this.gap = best;
    return local + best;
  }
}
