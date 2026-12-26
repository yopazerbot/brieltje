// The players who dance at a party in the Sparrenhof's hall, as the page (src/toys/dance.ts) and the server
// (server/toyTables.mjs) both have it: who, which dance, where they stand, and which of the café's guests has come to dance
// facing them. That one is picked here, so everybody sees the same guest cross the floor to the same spot. A page only says
// "I dance, number 3" and "I stop". The church's hidden party has such a floor too (shared/churchParty.mjs CHURCH_FLOOR),
// where nobody comes over: its villagers dance on where they are.

import { FLOOR, GUESTS, guestAt, onFloor } from './partyGuests.mjs';

/** The dances there are to choose from: a number under this (src/toys/dance.ts). */
export const DANCES = 8;
/** Players who dance at once. */
export const DANCERS = 12;
/** m between you and whoever comes to dance with you; m kept from everybody else, and from a table with its chairs. */
const PAIR = 1.3;
const APART = 0.95;
const TABLE = 1.35;
/** m they come from at most; and which way from where you look they stand, the first that has room (rad) */
const COMES = 8.5;
const WAYS = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.5, -1.5, 2, -2];

const whole = (d) => Number.isInteger(d) && d >= 0 && d < DANCES;
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cm = (v) => Math.round(v * 100);

export class DanceFloor {
  /** `guests`: the party's clock for them (shared/party.mjs), `on` while there is dancing; `free`: room on another floor than the hall's, where nobody comes over. */
  constructor(guests, free = null) {
    this.guests = guests;
    this.room = free ?? DanceFloor.free;
    this.meets = !free;
    this.players = [];
    this.now = 0;
    this.look = 0;
  }

  find(name) {
    return this.players.find((q) => q.name === name) ?? null;
  }

  /** `name` dances dance `d` where they stand (`at`: x, z and yaw, a camera's). False: no party, no room, not a dance. */
  join(name, d, at, now) {
    if (!this.guests.on || !whole(d) || this.find(name) || this.players.length >= DANCERS || !this.room(at.x, at.z)) return false;
    const q = { name, d, x: at.x, z: at.z, yaw: at.yaw || 0, from: now, guest: -1, to: null };
    this.players.push(q);
    this.now = now;
    this.meet(q);
    return true;
  }

  /** Another dance. */
  dance(name, d, now) {
    const q = this.find(name);
    if (!q || !whole(d) || q.d === d) return false;
    q.d = d;
    q.from = this.now = now;
    return true;
  }

  leave(name) {
    const i = this.players.findIndex((q) => q.name === name);
    if (i >= 0) this.players.splice(i, 1);
    return i >= 0;
  }

  /** Room on the floor at (x, z), clear of the tables. */
  static free(x, z, edge = 0.15) {
    return onFloor(x, z, edge) && FLOOR.tables.every((t) => far(t, [x, z]) > TABLE - 0.35 + edge * 0.5);
  }

  /** The guest who comes to dance with `q`: the nearest grown-up who is on the floor and with nobody yet, where there is room before them. */
  meet(q) {
    if (!this.meets) return false;
    const ms = this.guests.at(this.now), at = [q.x, q.z];
    const taken = new Set(this.players.map((o) => o.guest));
    const here = GUESTS.filter((g) => !g.child && !taken.has(g.id) && guestAt(g, ms, false, {}).there && far(g.at, at) < COMES).sort((a, b) => far(a.at, at) - far(b.at, at));
    for (const g of here) {
      for (const w of WAYS) {
        const a = q.yaw + w, to = [q.x - Math.sin(a) * PAIR, q.z - Math.cos(a) * PAIR];
        if (!DanceFloor.free(...to, 0.5)) continue;
        if (GUESTS.some((o) => o !== g && !taken.has(o.id) && far(o.at, to) < APART)) continue;
        if (this.players.some((o) => (o !== q && far([o.x, o.z], to) < APART) || (o.to && far(o.to, to) < APART))) continue;
        q.guest = g.id;
        q.to = to;
        return true;
      }
    }
    return false;
  }

  /** True when something changed: the party is over, or someone has come to whoever danced alone. */
  step(now) {
    this.now = now;
    if (!this.guests.on) {
      const had = this.players.length > 0;
      this.players = [];
      return had;
    }
    if (now < this.look) return false;
    this.look = now + 700;
    let came = false;
    for (const q of this.players) if (q.guest < 0) came = this.meet(q) || came;
    return came;
  }

  /** p: each player's name, dance, where they stand (cm), the way they look (hundredths of a rad), how long they have danced it (ms), the guest who dances with them (-1: nobody yet) and where (cm). */
  state() {
    return { p: this.players.map((q) => [q.name, q.d, cm(q.x), cm(q.z), cm(q.yaw), Math.max(0, Math.round(this.now - q.from)), q.guest, q.to ? cm(q.to[0]) : 0, q.to ? cm(q.to[1]) : 0]) };
  }
}
