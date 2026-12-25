/**
 * The waiting screen's bar between two reports of the loading (24 Dec 2026): on a first visit the graphics card's driver
 * builds the village's programs for ten seconds and more, one step to the game, so the bar stood at 60 % and looked
 * stuck. It creeps on from each step instead, slower and slower, towards but never up to a part of the way that is left,
 * and it never goes back. Asked `ahead` of time, the bar's own movement can go there meanwhile by itself: a transition of
 * the browser's goes on while the page's script is busy, a number written by the script doesn't (ui/waitStep.ts).
 */
const ROOM = 0.16;
const PACE_MS = 7000;
/** Only the game being ready fills it. */
const TOP = 0.985;

export class LoadCreep {
  private base = 0;
  private since = 0;
  private shown = 0;

  /** The share to show for `share` loaded, at `now` (ms); with `ahead` where it will be that much later (ms) if nothing new comes. */
  at(share: number, now: number, ahead = 0): number {
    if (share >= 1) return (this.shown = 1);
    if (share > this.base || !this.since) {
      this.base = share;
      this.since = now;
    }
    const room = Math.max(0, Math.min(ROOM, TOP - this.base));
    return (this.shown = Math.max(this.shown, this.base + room * (1 - Math.exp(-(now + ahead - this.since) / PACE_MS))));
  }
}
