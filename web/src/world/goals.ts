import * as THREE from 'three';
import { bestKey, cleanTime, dropRace, finishRace, formatTime, newRace, pointsOf, readBest, readFound, readSplits, stepRace, writeBest, writeFound, type By, type Race, type Route } from '../../shared/goals.mjs';
import { lengthOf, onLine } from '../../shared/roadPath.mjs';
import { dist, lang, onLang, plural, t } from '../i18n';
import { typing } from '../keys';
import { seat } from '../seat';
import { me as together } from '../start';
import { key, type Control } from '../shortcuts';
import { GoalsHud } from '../ui/goalsHud';
import type { RaceWay } from '../ui/minimap';
import { ROADS } from '../ui/route';
import { GNOME_IDS, Gnomes, SPOTS } from './gnomes';
import type { Particles } from './particles';
import { alongTrail, trailAt } from '../../shared/trail.mjs';
import { byName, ROUTE_LIST, routeName, Routes, type RunResult } from './routes';

/**
 * Something to do alone in the open world (Yoshi, 14 Nov 2026): garden gnomes to find (world/gnomes.ts) and timed routes
 * (world/routes.ts), with what was found and the best times kept in this browser only (nothing is sent). The one class
 * main.ts talks to: it owns both, the storage and the line at the top (ui/goalsHud.ts). Shown in Explore, Action and
 * Paintball, never during a game or on the start screen (main.ts hides `group`). Playing together, the server times the
 * routes and counts the gnomes itself, for the leaderboards (server/goals.mjs); its word on a result shows for a moment
 * in the same line (`server`).
 */

const FOUND_KEY = 'briel.gnomes';
const BEST_KEY = 'briel.routes';
/** The first-time toast, this long after play begins (s) */
const INTRO_AFTER = 8;
const BEST_KEYS = ROUTE_LIST.map(bestKey);
/** The line says the race stopped this long (ms) */
const NOTICE_MS = 3000;
/** The time so far stays in the line this long after a split (ms) */
const SPLIT_MS = 4000;
/** The server's word on a result (a time or a gnome on the board) stays in the line this long (ms) */
const BOARD_MS = 4000;
/** A finish while playing together with no word from the server this long after it (ms): not counted for the board */
const BOARD_WAIT_MS = 2000;
/** The highest place the line shows (a place is a whole number from 1) */
const PLACE_MAX = 9999;
/** The race key on the keyboard, by its place (src/shortcuts.ts `race`: K on AZERTY and QWERTY) */
const RACE_KEY = 'KeyK';
/** Further than this (m) off the race's line, the way from where you are is worked out again */
const OFF_LINE = 25;
/** How often (s) the line is checked for that */
const OFF_EVERY = 0.25;
/**
 * The points drawn ahead: the next and the two after it. The car's loop comes back along its first street to the
 * finish, and the whole rest drawn there looked like the way already driven.
 */
const POINTS_AHEAD = 3;
type P = [number, number];

export interface Me {
  x: number;
  z: number;
  feet: number;
  yaw: number;
  /** How you move: null as a passenger, on a horse, flying or down (gnomes yes, routes no) */
  by: By | null;
  /** Playing now: no menu, no trip, not down; false hides the line and finds nothing */
  on: boolean;
}

export interface GoalsOptions {
  ground: (x: number, z: number) => number;
  floor: (x: number, z: number, y: number) => number;
  particles: Particles;
  announce: (big: string, small: string) => void;
  count: (text: string) => void;
  low: () => boolean;
}

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage blocked: play goes on, nothing is kept
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked or full: nothing is kept
  }
}

/**
 * What this browser keeps (the menu's leaderboard shows it beside the boards, as "on this device": ui/leaderboard.ts):
 * the best time per route id, and how many gnomes were found. Read from storage, as checked as on loading.
 */
export function onDevice(): { best: Record<string, number>; found: number; total: number } {
  const kept = readBest(load(BEST_KEY), BEST_KEYS);
  const best: Record<string, number> = {};
  for (const r of ROUTE_LIST) if (kept[bestKey(r)] !== undefined) best[r.id] = kept[bestKey(r)];
  return { best, found: readFound(load(FOUND_KEY), GNOME_IDS).found.length, total: SPOTS.length };
}

/** A whole number from `min` to `max`, else null (a value from the server, checked before use). */
function whole(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/** Something else that takes the race key, the line and the prompt before the routes do (the jumping course: world/jumping.ts). */
export interface First {
  /** The race key: true when it was for this */
  press(): boolean;
  line(mode: Control): { clock: string; text: string; to: [number, number] | null; tap: boolean } | null;
  prompt(text: string, mode: Control): string;
}

export class Goals {
  first: First | null = null;
  readonly group = new THREE.Group();
  /** False with ?nogoals on the dev server (for the bench): update returns at once */
  enabled = true;
  readonly gnomes: Gnomes;
  readonly routes: Routes;
  private hud: GoalsHud;
  private list: string[] = [];
  private told = false;
  private played = 0;
  private villageIn = false;
  private look = new THREE.Vector3();
  /** The big map's count shown (the group was visible last frame) */
  private counted = true;
  /** Warm-up frames behind the start screen: drawn, but nothing is found, run or shown in the line */
  private warm = false;
  /** The race asked for, and the offer (shared/goals.mjs stepRace): no ring shows before the race key */
  race: Race = newRace();
  /** The race key (K), the controller's button (main.ts press) or a tap on the line, since the last frame */
  private hit = false;
  /** The offer was in the prompt this frame (main.ts prompt): it counts down only then */
  private shown = false;
  /** Until when the line says the race stopped (ms) */
  private notice = 0;
  /** The server's word on a result while playing together, in the current language, and until when it shows (ms) */
  private board: (() => string) | null = null;
  private boardUntil = 0;
  /** A finish while playing together waits for the server's time until then (ms); 0: waiting for none */
  private boardWait = 0;
  /** How you play, for the key in the texts (main.ts prompt) */
  private mode: Control = 'kbm';
  /**
   * The race's way along the roads for the maps (Yoshi: "Bij een route, toon gps in de minimap"): `first` from where
   * you were to the next point, `rest` on through the two points after it; `key` the route and next point it
   * was worked out for. Worked out when the race is asked for and at each checkpoint, and `first` again only when you
   * are more than OFF_LINE m off it; never each frame.
   */
  private way: { key: string; first: P[]; rest: P[]; points: P[] } | null = null;
  /** The legs between a route's points along the roads, once each (by route and point) */
  private legs = new Map<string, P[]>();
  private offCheck = 0;
  /** Where you were last frame */
  private at: P = [0, 0];
  /** How many times a way was worked out along the roads (the check in tools/dev/goals.mjs counts them) */
  ways = 0;

  constructor(private o: GoalsOptions) {
    this.gnomes = new Gnomes(o.ground, o.floor, o.particles, o.low);
    this.routes = new Routes(o.ground);
    this.group.add(this.gnomes.group, this.routes.group);
    this.hud = new GoalsHud(document.getElementById('hud')!, () => this.press());
    // The race key, as the ping's V (ui/tactics.ts): not while typing, nor in a split-screen seat with its own controller.
    window.addEventListener('keydown', (e) => {
      if (e.code !== RACE_KEY || e.repeat || e.ctrlKey || e.altKey || e.metaKey || typing(e) || (seat && seat.pad >= 0)) return;
      this.hit = true;
    });
    const kept = readFound(load(FOUND_KEY), GNOME_IDS);
    this.list = kept.found;
    this.told = kept.told;
    this.routes.best = readBest(load(BEST_KEY), BEST_KEYS);
    this.routes.splits = readSplits(load(BEST_KEY), BEST_KEYS);
    this.gnomes.setFound(this.list);
    this.gnomes.setGolden(this.allFound());
    this.showCount();
    onLang(() => {
      this.showCount();
      this.hud.set('', '', null);
    });
  }

  private allFound(): boolean {
    return this.list.length >= SPOTS.length;
  }

  private showCount(): void {
    this.o.count(this.counted ? t('map.gnomes', { n: this.list.length, total: SPOTS.length }) : '');
  }

  /** Save what was found, merged with what another tab of this browser saved meanwhile. */
  private saveFound(): void {
    const kept = readFound(load(FOUND_KEY), GNOME_IDS);
    const more = kept.found.filter((id) => !this.list.includes(id));
    if (more.length) {
      this.list.push(...more);
      this.gnomes.setFound(this.list);
      this.gnomes.setGolden(this.allFound());
    }
    this.told ||= kept.told;
    save(FOUND_KEY, writeFound(this.list, this.told));
  }

  /** Save the best times, keeping a better one another tab saved meanwhile. */
  private saveBest(): void {
    const kept = readBest(load(BEST_KEY), BEST_KEYS), splits = readSplits(load(BEST_KEY), BEST_KEYS);
    for (const [key, ms] of Object.entries(kept)) {
      if (this.routes.best[key] <= ms) continue;
      this.routes.best[key] = ms;
      if (splits[key]) this.routes.splits[key] = splits[key];
    }
    save(BEST_KEY, writeBest(this.routes.best, this.routes.splits));
  }

  /**
   * The warm-up frames behind the start screen (main.ts): while on, the rings and the golden gnome are drawn too, each
   * material once, so nothing is drawn for the first time in play; off puts everything back as it was.
   */
  warming(on: boolean): void {
    this.warm = on;
    this.gnomes.warming(on);
    this.routes.warming(on);
  }

  settle(): void {
    this.gnomes.settle();
    this.routes.settle();
  }

  villageReady(): void {
    this.villageIn = true;
    this.gnomes.villageReady();
    this.gnomes.setGolden(this.allFound());
    this.routes.villageReady();
  }

  update(dt: number, camera: THREE.Camera, me: Me): void {
    if (!this.enabled) return;
    if (this.boardWait && performance.now() > this.boardWait) {
      // Finished together, and the server timed nothing: a rule of its refused the run (server/goals.mjs).
      this.boardWait = 0;
      this.say(() => t('board.line.not'));
    }
    this.gnomes.update(dt, camera);
    // The big map's count goes with the rest: not during a game nor for a watcher.
    if (this.group.visible !== this.counted) {
      this.counted = this.group.visible;
      this.showCount();
    }
    const pressed = this.hit && me.on && !this.warm && !this.first?.press();
    const shownMs = this.shown ? dt * 1000 : 0;
    this.hit = this.shown = false;
    if (!this.group.visible) {
      // A game, the start screen or watching: no run goes on through it, no race is asked for, nothing is offered.
      this.routes.stop();
      this.race = { ...dropRace(this.race), offer: null, offerLeft: 0 };
      this.routes.armed = null;
      this.routes.showGates(this.look);
      this.way = null;
      this.hud.set('', '', null);
      return;
    }
    this.at = [me.x, me.z];
    const now = performance.now();
    const step = stepRace(this.race, ROUTE_LIST, me, pressed, now, shownMs);
    this.race = step.race;
    if (step.event === 'stopped') {
      // Out of the car, off the bike, down or away through a portal during a run: the toast, as before. The key, or
      // before the gate: the line says so.
      const r = this.routes.stop();
      if (r && step.why === 'left') this.report(r);
      else this.notice = now + NOTICE_MS;
    }
    this.routes.armed = this.race.armed;
    this.routes.canStart = !!this.race.armed && !this.race.done;
    camera.getWorldPosition(this.look);
    this.routes.showGates(this.look);
    if (!me.on || this.warm) {
      // A menu over the game: the run waits (its clock does not), unless you stopped moving as the route asks. With no
      // run on, where you were is forgotten: a trip, a respawn or a parachute drop is no step through a gate.
      const route = this.routes.route();
      if (route && me.by !== route.by) this.report(this.routes.stop());
      this.routes.forget();
      this.plan(dt);
      this.hud.set('', '', null);
      return;
    }
    this.played += dt;
    if (!this.told && this.played > INTRO_AFTER) {
      this.told = true;
      this.saveFound();
      if (!this.list.length) this.o.announce(t('goals.intro', { total: SPOTS.length }), t('goals.introSub'));
    }
    const i = this.gnomes.near(me.x, me.z, me.feet);
    if (i >= 0) this.find(i, me);
    const run = this.routes.update(me, now);
    // A finish: the gate stays a while with the result; a run stopped on its own (the wrong way, two minutes without a
    // checkpoint) ends the race too.
    if (run?.event === 'finish') this.race = finishRace(this.race, now);
    else if (run?.event === 'stop') this.race = dropRace(this.race);
    this.routes.armed = this.race.armed;
    this.routes.canStart = !!this.race.armed && !this.race.done;
    this.report(run);
    this.plan(dt);
    this.line(camera, me);
  }

  /** A way along the roads (shared/roadPath.mjs), counted. */
  private road(from: P, to: P): P[] {
    this.ways++;
    return ROADS.route(from, to).line;
  }

  /** The way from where you are to a route's point: along the track in the woods when you are on it, else along the roads. */
  private to(route: Route, p: P): P[] {
    return route.trail && trailAt(this.at[0], this.at[1]) ? alongTrail(this.at, p, !this.routes.run) : this.road(this.at, p);
  }

  /** The way along the track in the woods, as it is ridden (shared/trail.mjs), counted with the others. */
  private track(from: P, to: P): P[] {
    this.ways++;
    return alongTrail(from, to);
  }

  /**
   * The race's way for the maps: before the start from where you are to the gate; during a run from where you are to
   * the next checkpoint and on through the two after it. Worked out again only for a new next point, or when you
   * are well off it (checked four times a second); the legs between the route's points once each.
   */
  private plan(dt: number): void {
    const run = this.routes.run;
    const route = this.routes.route() ?? ROUTE_LIST.find((r) => r.id === this.race.armed);
    if (!route || (!run && (!this.race.armed || this.race.done))) {
      this.way = null;
      return;
    }
    const all = pointsOf(route) as P[];
    const from = run ? run.next : -1; // -1: the gate, before the start
    const key = `${route.id}:${from}`;
    if (this.way?.key !== key) {
      const points: P[] = from < 0 ? [route.gate] : all.slice(from, from + POINTS_AHEAD);
      const rest: P[] = [];
      for (let k = Math.max(0, from); k + 1 < Math.min(all.length, from + POINTS_AHEAD) && from >= 0; k++) {
        const id = `${route.id}:${k}`;
        let leg = this.legs.get(id);
        if (!leg) this.legs.set(id, (leg = route.trail ? this.track(all[k], all[k + 1]) : this.road(all[k], all[k + 1])));
        rest.push(...(rest.length ? leg.slice(1) : leg));
      }
      this.way = { key, first: this.to(route, points[0]), rest, points };
      this.offCheck = 0;
      return;
    }
    if ((this.offCheck += dt) < OFF_EVERY) return;
    this.offCheck = 0;
    if (onLine(this.way.first, this.at[0], this.at[1]).d > OFF_LINE) this.way.first = this.to(route, this.way.points[0]);
  }

  /**
   * For the minimap and the big map (main.ts): the way ahead from where you are, the part already behind you left out;
   * the next point, the points after it, and how far the next is along the way. Null with no race, during a game or
   * for a watcher.
   */
  nav(): RaceWay | null {
    const way = this.way;
    if (!way || !this.enabled || !this.group.visible) return null;
    const [x, z] = this.at;
    const on = onLine(way.first, x, z);
    const ahead: P[] = [[x, z], on.p, ...way.first.slice(on.i + 1)];
    return { line: [...ahead, ...way.rest.slice(1)], next: way.points[0], later: way.points.slice(1), toNext: lengthOf(ahead) };
  }

  /** The time so far at one of the run's splits, in the line at the top until then (ms) */
  private split: { n: number; ms: number; behind: number | null; until: number } | null = null;

  /** The controller's race button (main.ts: the D-pad's right), as the K key and a tap on the line. */
  press(): void {
    this.hit = true;
  }

  /** You have taken a few steps (main.ts): a race is on offer from then on, not across the first seconds of a visit. */
  settled = false;

  /**
   * The game's one-line prompt (main.ts): `text` as it is, or when it says nothing the race on offer with its key
   * ("K  Start the timed route: Round Briel by car"). The offer counts down only while it shows here.
   */
  prompt(text: string, mode: Control): string {
    this.mode = mode;
    if (this.first && this.group.visible) text = this.first.prompt(text, mode);
    const route = this.race.offer ? ROUTE_LIST.find((r) => r.id === this.race.offer) : undefined;
    if (text || !route || !this.enabled || !this.group.visible) return text;
    this.shown = true;
    const name = routeName(route.id);
    return mode === 'touch' ? t('route.offerTouch', { route: name }) : t('route.offer', { key: key('race', mode), route: name });
  }

  private find(i: number, me: Me): void {
    const id = SPOTS[i].id;
    if (this.list.includes(id)) return;
    this.list.push(id);
    this.told = true;
    this.saveFound();
    this.gnomes.mark(i);
    this.gnomes.pop(i);
    this.showCount();
    const n = this.list.length, total = SPOTS.length, left = total - n;
    if (left > 0) {
      this.o.announce(t('gnome.found', { n, total }), plural(left, 'gnome.left.one', 'gnome.left.other', { n: left }));
      return;
    }
    this.o.announce(t('gnome.all', { total }), t('gnome.allSub'));
    this.gnomes.fireworks(me.x, me.feet, me.z);
    this.gnomes.setGolden(true);
  }

  private report(r: RunResult | null): void {
    if (!r) return;
    const comma = lang() === 'nl';
    if (r.split) this.split = { ...r.split, until: performance.now() + SPLIT_MS };
    if (r.event === 'stop') this.o.announce(t('route.stopped'), t('route.stoppedSub'));
    else if (r.event === 'finish') {
      const time = formatTime(r.time ?? 0, comma);
      if (r.newBest) this.saveBest();
      if (together) this.boardWait = performance.now() + BOARD_WAIT_MS; // the server times it too (its `race`: server)
      const best = this.routes.best[bestKey(r.route)];
      this.o.announce(time, r.newBest ? t('route.newBest') : t('route.best', { time: formatTime(best ?? r.time ?? 0, comma) }));
    }
  }

  /**
   * The server's word on a result while playing together (main.ts: its `race` and `gnome` messages, to you alone;
   * server/goals.mjs). Checked as anything from the wire: a route id of the page's own list, a time the game keeps,
   * whole numbers in range, booleans; anything else changes nothing. A new best on a board, or a gnome counted, shows
   * for a while in the line at the top; nothing else appears. Its text is the page's own, with numbers only.
   */
  server(m: unknown): void {
    if (!m || typeof m !== 'object') return;
    const o = m as Record<string, unknown>;
    if (typeof o.tonight !== 'boolean') return;
    const tonight = o.tonight;
    if (o.t === 'race') {
      const route = ROUTE_LIST.find((r) => r.id === o.id);
      const ms = cleanTime(o.ms);
      const place = o.place === null ? null : whole(o.place, 1, PLACE_MAX);
      if (!route || ms === null || ms !== o.ms || typeof o.best !== 'boolean' || (o.place !== null && place === null)) return;
      this.boardWait = 0; // counted: no "not counted"
      if (!o.best || place === null) return;
      this.say(() => t(tonight ? 'board.line.raceTonight' : 'board.line.race', { time: formatTime(ms, lang() === 'nl'), n: place }));
    } else if (o.t === 'gnome') {
      const n = whole(o.n, 1, SPOTS.length);
      if (n === null) return;
      this.say(() => t(tonight ? 'board.line.gnomeTonight' : 'board.line.gnome', { n, total: SPOTS.length }));
    }
  }

  /** The line at the top says this for a while (BOARD_MS). */
  private say(text: () => string): void {
    this.board = text;
    this.boardUntil = performance.now() + BOARD_MS;
  }

  /** The arrow's turn towards (x, z): turning left is a positive yaw; on screen it turns clockwise for a point to the right. */
  private turn(camera: THREE.Camera, me: Me, x: number, z: number): number {
    camera.getWorldDirection(this.look);
    return Math.atan2(-this.look.x, -this.look.z) - Math.atan2(-(x - me.x), -(z - me.z));
  }

  /**
   * The line at the top: the run's clock and the next point; with a race asked for, the way to its gate; else the race
   * on offer (a tap on it starts it with touch controls), or for a moment that the race stopped. Tappable only while it
   * offers or shows a race.
   */
  private line(camera: THREE.Camera, me: Me): void {
    const run = this.routes.run;
    const target = this.routes.target();
    if (run && target) {
      const clock = formatTime(performance.now() - run.t0, lang() === 'nl');
      const step = target.finish ? t('route.toFinish') : t('route.next', { n: target.n, total: target.total });
      const d = Math.hypot(target.x - me.x, target.z - me.z);
      const s = this.split;
      if (s && performance.now() < s.until) {
        // The time so far, and how much of it is over or under your best run's.
        const comma = lang() === 'nl';
        const behind = s.behind === null ? '' : ` (${s.behind < 0 ? '−' : '+'}${(Math.abs(s.behind) / 1000).toFixed(1).replace('.', comma ? ',' : '.')} s)`;
        this.hud.set(clock, `${t('route.split', { n: s.n, time: formatTime(s.ms, comma) })}${behind}`, this.turn(camera, me, target.x, target.z), true);
        return;
      }
      this.hud.set(clock, `${step} · ${dist(d)}`, this.turn(camera, me, target.x, target.z), true);
      return;
    }
    const first = this.first?.line(this.mode);
    if (first) {
      this.hud.set(first.clock, first.text, first.to && this.turn(camera, me, ...first.to), first.tap);
      return;
    }
    const armed = ROUTE_LIST.find((r) => r.id === this.race.armed);
    // A small screen (touch controls, a split-screen seat): the short way of saying it, between the wordmark and the map.
    const narrow = document.body.classList.contains('touch') || document.body.classList.contains('compact');
    if (armed && !this.race.done) {
      const [gx, gz] = armed.gate;
      const d = Math.hypot(gx - me.x, gz - me.z);
      const how = d < 15 ? (narrow ? t('route.startShort') : t('route.start', { by: byName(armed.by) })) : t('route.toStart');
      this.hud.set('', `${routeName(armed.id)} · ${how} · ${dist(d)}`, this.turn(camera, me, gx, gz), true);
      return;
    }
    if (this.board && performance.now() < this.boardUntil) {
      this.hud.set('', this.board(), null);
      return;
    }
    if (performance.now() < this.notice) {
      this.hud.set('', t('route.stopped'), null);
      return;
    }
    // On offer, or a finish's result showing: the route, how to start it with touch controls, and your best.
    const offered = (this.settled ? ROUTE_LIST.find((r) => r.id === this.race.offer) : undefined) ?? armed;
    if (!offered) {
      this.hud.set('', '', null);
      return;
    }
    const parts = [routeName(offered.id)];
    if (this.mode === 'touch') parts.push(t('route.offerTap'));
    const best = this.routes.best[bestKey(offered)];
    if (best !== undefined) parts.push(t('route.best', { time: formatTime(best, lang() === 'nl') }));
    this.hud.set('', parts.join(' · '), null, true);
  }

  /** For the big map: found gnomes and, once the village is in, the routes' start gates. Empty while hidden. */
  marks(): { x: number; z: number; color: string; name?: string; kind: 'coin' }[] {
    if (!this.enabled || !this.group.visible) return [];
    const out: { x: number; z: number; color: string; name?: string; kind: 'coin' }[] = SPOTS.filter((s) => this.list.includes(s.id)).map((s) => ({ x: s.x, z: s.z, color: '#d6453d', kind: 'coin' }));
    if (this.villageIn) for (const r of ROUTE_LIST) out.push({ x: r.gate[0], z: r.gate[1], color: r.colour, name: routeName(r.id), kind: 'coin' });
    return out;
  }

  // Development helpers for the checks (tools/dev/goals.mjs).
  /** The ids found */
  found(): string[] {
    return [...this.list];
  }

  /** Forget what was found and the best times (this browser too). */
  reset(): void {
    this.list = [];
    this.told = false;
    this.routes.best = {};
    this.routes.splits = {};
    this.routes.stop();
    this.race = newRace();
    this.routes.armed = null;
    this.way = null;
    save(FOUND_KEY, writeFound([], false));
    save(BEST_KEY, writeBest({}));
    this.gnomes.setFound([]);
    this.gnomes.setGolden(false);
    this.showCount();
  }

  /** Every gnome with its height as settled and whether it is drawn now. */
  spots(): { id: string; x: number; z: number; y: number; floor: boolean; village: boolean; shown: boolean }[] {
    return SPOTS.map((s, i) => ({ id: s.id, x: s.x, z: s.z, y: this.gnomes.heights[i], floor: s.y !== undefined, village: s.village, shown: this.gnomes.isShown(i) }));
  }

  /** The run on now, and the next point. */
  run(): { id: string; next: number; ms: number; target: ReturnType<Routes['target']> } | null {
    const run = this.routes.run;
    return run ? { id: run.id, next: run.next, ms: performance.now() - run.t0, target: this.routes.target() } : null;
  }
}
