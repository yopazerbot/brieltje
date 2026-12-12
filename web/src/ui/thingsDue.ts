/**
 * When the Things to do board (ui/thingsBoard.ts) opens by itself: once per visit, soon after the first spawn, at a
 * calm moment (main.ts says what calm is: the controls card gone, no menu, no game, no host's announcement,
 * countdown or freeze, not wanted by the police, alive, on foot; a hosted evening's free play counts as calm). Without such a moment in the first GIVE_UP seconds of play it waits for the next visit.
 * Never on a device where "Don't show this again" was pressed, and never in a headless browser (the dev tools' checks
 * would find a board over their pictures and their keys), unless the page's address asks for it with ?things.
 * Small and without the board itself, so the start loads none of it.
 */

/** On this device: 'off' once "Don't show this again" was pressed. */
export const STORE = 'briel.thingsToDo';
/** Seconds of calm in a row before it opens. */
const CALM = 1.5;
/** Seconds of play after which it no longer opens by itself on this visit. */
const GIVE_UP = 90;

/** On this device the board was asked never to open by itself. */
export function hiddenHere(): boolean {
  try {
    return localStorage.getItem(STORE) === 'off';
  } catch {
    return false; // storage blocked: once per visit, as on any device
  }
}

export class ThingsDue {
  private done: boolean;
  private calm = 0;
  private played = 0;

  constructor() {
    const asked = /[?&]things\b/.test(location.search);
    this.done = hiddenHere() || (!asked && /HeadlessChrome/.test(navigator.userAgent));
  }

  /** Every frame of play (the menu closed): true once, the frame it should open. */
  step(dt: number, calm: boolean): boolean {
    if (this.done) return false;
    this.played += dt;
    this.calm = calm ? this.calm + dt : 0;
    if (this.calm >= CALM) {
      this.done = true;
      return true;
    }
    if (this.played > GIVE_UP) this.done = true;
    return false;
  }

  /** Opened another way (the menu) before it opened by itself: not again by itself on this visit. */
  skip(): void {
    this.done = true;
  }
}
