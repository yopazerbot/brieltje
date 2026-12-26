// The switch by the stage of the Sparrenhof's party hall, as the page (web/src/toys/party.ts) and the server
// (server/toyTables.mjs) both have it: on, off, and off by itself. What a party looks and sounds like is the page's own
// affair, the same on every page from how long it has been on: a message only says "on" or "off". The café's guests who
// come to dance go by a clock of their own (shared/partyGuests.mjs), kept here with it.

import { GuestClock } from './partyGuests.mjs';

/** ms a party lasts: the band's evening (src/toys/partyTune.ts); then the hall is as it was. */
export const PARTY_MS = 272_000;
/** ms between two pulls at the switch, whoever pulls: the light in the hall takes nearly as long to come and go. */
export const PULL_MS = 3000;

export class Party {
  constructor() {
    /** Nobody stays at a switch */
    this.players = [];
    /** ms when it began; -1: it isn't on */
    this.from = -1;
    this.now = 0;
    this.next = 0;
    this.guests = new GuestClock();
  }

  get on() {
    return this.from >= 0;
  }

  /** It is on, or the guests aren't all back at table: whoever comes near hears of it. */
  awake(now) {
    return this.on || this.guests.at(now) > 0;
  }

  /** The switch pulled at `now`, to on or off. False: it is so already, or was pulled a moment ago. */
  pull(on, now) {
    if (now < this.next || on === this.on) return false;
    this.next = now + PULL_MS;
    this.now = now;
    this.from = on ? now : -1;
    this.guests.turn(on, now);
    return true;
  }

  /** Off at once, whoever wants it on. True when it was. */
  stop(now = this.now) {
    const was = this.on;
    this.from = -1;
    if (was) this.guests.turn(false, now);
    return was;
  }

  find() {
    return null;
  }

  join() {
    return false;
  }

  leave() {
    return false;
  }

  /** True when it has ended by itself. */
  step(now) {
    this.now = now;
    return this.on && now - this.from >= PARTY_MS && this.stop();
  }

  /** ms: how long it has been on; -1: it isn't. g: the guests' clock, and how long it stays there before it runs down. */
  state() {
    return { p: [], ms: this.on ? Math.max(0, Math.round(this.now - this.from)) : -1, g: [Math.round(this.guests.at(this.now)), Math.round(this.guests.stays(this.now))] };
  }
}
