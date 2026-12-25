// The hearts to find, together (Yoshi, 25 Dec 2026: "there should be some health up hearts across the map to incentivize
// people to wander around"; numbers, places and which lie when: shared/hearts.mjs). The server lays them, sees who walks into
// one from where it has everybody anyway, and gives the health: no message of a page's names a heart or a health.
//
// - In free play `HEARTS.up` lie over the whole map. Whoever fights (armed), on foot, near enough in all three directions
//   and with something to gain takes one; what a whole player gets on top (`extra`) goes first when they are hurt
//   (wound), never comes back by itself, and is gone when they are beaten, start anew or a game begins (Game.respawn).
// - In the Zombies game one lies there from the start of each wave, up on a roof where the place has one, to a whole health
//   at most; the same place for the same wave, so the two rooms of a duel are alike. HEARTS.zombies 0: none.
// - None in a game of two sides (their first-aid is counted out fairly), in a party game or while a result shows.
//
// Pickup forgery: a page can only send where it is, and the server holds that to a person's pace (Game.state's budgets).
// Healing abuse: 25 at a time, 150 in all, and the next one lies 80 m or more away after four minutes; leaving and coming
// back brings no extra along. Flooding: no page makes the server send anything here but by walking to a heart, and one gone
// stays gone. Resource exhaustion: what lies and what is to come are HEARTS.up together, however many are taken. Nothing is
// kept or logged.
import { readFileSync } from 'node:fs';
import { HEARTS, Hearts, heal, ofWave, soak } from '../shared/hearts.mjs';

const { places: PLACES } = JSON.parse(readFileSync(new URL('../shared/hearts.json', import.meta.url), 'utf8'));

/** `amount` of health taken from `p`, what they have on top of it first: what their page is told of it ('hurt'). */
export function wound(p, amount) {
  const { extra, left } = soak(p.extra, amount);
  p.extra = extra;
  p.hp = Math.max(0, p.hp - left);
  return extra ? { hp: p.hp, x: extra } : { hp: p.hp };
}
/** All the health `p` has: what it takes to beat them. */
export const allOf = (p) => p.hp + (p.extra || 0);

export class HeartField {
  constructor(game, places = PLACES, random = Math.random) {
    this.game = game;
    this.hearts = new Hearts(places, random);
    /** What they lie for: 'free', a wave ('z3') or nothing ('') */
    this.on = '';
    /** When to look next whether another one comes up (ms) */
    this.look = 0;
  }

  /** The numbers of the places with a heart now (Game.welcome). */
  get up() {
    return [...this.hearts.lying];
  }

  /** What they should lie for now ('free', a wave or nothing). */
  now() {
    const m = this.game.modes;
    if (!m.active) return this.game.room ? '' : 'free'; // a room keeps its few at its place: none while it waits for its game
    const z = m.zombies;
    if (!z) return '';
    if (z.horde.phase === 'wave') return `z${z.horde.wave}`;
    return this.on === 'free' ? '' : this.on; // between waves the last one stays
  }

  /** From the game's tick: laid for what is on now, taken by whoever walks into one, and the next ones come. */
  tick(now) {
    const g = this.game, h = this.hearts;
    const on = this.now();
    if (on !== this.on) {
      this.on = on;
      h.clear();
      if (on === 'free') h.fill(this.people());
      else if (on) {
        const edge = g.fence();
        for (const i of ofWave(h.places, Number(on.slice(1)), (x, z) => edge.inside(x, z))) h.lay(i);
      }
      g.broadcast({ t: 'hearts', up: this.up });
    }
    if (!on) return;
    const free = on === 'free';
    if (!g.roundOver) for (const [name, p] of g.players) if (this.may(name, p, now)) this.take(name, p, now, free);
    if (!free || now < this.look) return;
    this.look = now + 1000;
    const next = h.tick(now, this.people());
    if (next.on.length || next.off.length) g.broadcast({ t: 'hearts', ...next });
  }

  /** Whether `name` could take one: up, fighting, on their own feet (no seat, saddle, parachute or wings) and not held. */
  may(name, p, now) {
    const g = this.game;
    return p.alive && !p.guard && !p.police && !!p.state?.armed && !p.state.flying && g.onFoot(name) && !g.bikeOf(name) && !g.dropping(p, now) && !g.lan?.holds(p) && !g.police?.holds(p);
  }

  take(name, p, now, free) {
    const { x, y, z } = p.state;
    const i = this.hearts.touched(x, y, z);
    const got = i < 0 ? null : heal(p.hp, p.extra, free ? HEARTS.extra : 0);
    if (!got || !this.hearts.take(i, now, free)) return;
    Object.assign(p, got);
    this.game.send(p.ws, { t: 'heal', hp: p.hp, x: p.extra });
    this.game.broadcast({ t: 'hearts', off: [i], by: name });
  }

  people() {
    return [...this.game.players.values()].filter((p) => p.state).map((p) => ({ x: p.state.x, z: p.state.z }));
  }
}
