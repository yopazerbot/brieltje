// The host's controls for a LAN night (Yoshi, 11 Nov 2026: "which admin controls I still need to be able to host a
// relatively big LAN party (about 30 people) ... super user friendly but powerful"; then: flexible for the number who
// come, no helpers, the evening's scoreboard per player and per team, hosted on a local server). Only for the open
// world (not the Zombies rooms), and only ever for the admin: every action comes through POST /api/host, behind the
// admin's session and the same-origin JSON check (server.mjs), and each is checked here again (types, ranges, rate).
// The host's announcements, countdown, start and Stop reach the rooms too (21 Nov 2026): the countdown shows in every
// room, the players' rooms close for the host's game in the house and at Stop (everyone in the house), and none opens
// meanwhile; a Zombies duel still on ends for it as Stop ends it. Freeze, mute, chat off, kick, move and bring reach a
// player wherever they play (where; game.mjs lan): bring takes them out of a room to the host (fetch), and a move in
// the Zombies duel is refused with a code (its rooms play the teams as they were at its start).
//
// - The doors: locked, a newcomer waits outside (the page tries again every few seconds) until the host lets them in;
//   whoever was playing when the doors were locked comes back in on their own (the lock's own list, `admitted`).
// - Announcements on every screen, freezing everyone (no moving or fighting; looking and the menu still work), bringing
//   one player or everyone to where the host stands, muting a player, the chat off, a word filter (server/words.mjs),
//   and a kick for the whole evening besides the kick of ten minutes.
// - Teams for the evening: none, or 2 to 4, shuffled as evenly as can be, a player moved by hand (only the host moves
//   anyone, also during a game: at once; a newcomer joins the smallest, level at random). With two (blue and red),
//   House against bungalow and Steal the flag are played by them, in their colours (blue plays at the house, red at the
//   bungalow). A team game started without them deals everyone evenly at random, and that deal becomes the two (adopt).
// - The programme: the evening's games in order, each with its own length (and goal for the teams game) and its look
//   (server/modes.mjs LOOKS: 'paint', child-friendly for everyone while it runs; 'real', the house rule's child-friendly
//   off for it, a player's own Paintball kept; or none, the house rule); Next starts the next one after a countdown of
//   ten seconds, as does starting one straight away.
// - The evening's scoreboard: every game played gives a point to each who took part and three more to its winners; in
//   Zombies everyone also gets a point for every three waves; in the flag games a point for every 300 of a player's
//   helpers' credit (server/flags.mjs WORTH: captures, flags brought home, carriers stopped, guards' tags, assists), three
//   at most; a won round of free play counts as a game. A team's total is what its players scored while on it. Kept in
//   memory and in the store (server/hostKeep.mjs): a restart goes on with the evening, however long after; Reset ("New evening") begins a new one.

import { words } from './words.mjs';
import { ASSAULT_TITLE, KINDS, LOOKS, shuffled, TEAMS_TITLE } from './modes.mjs';
import { ARENAS } from '../shared/arenas.mjs';
import { DUEL_KINDS, FINAL_FROM } from './duel.mjs';
import { ROOM_SIDES, roomsFor, sizesOf } from './nightRooms.mjs';
import { Form } from './evenTeams.mjs';
import { calmed, Part2 } from './part2.mjs';
import { CLOTHES } from '../shared/crews.mjs';
import { FIELDS } from '../shared/flagFields.mjs';
import { DEFAULT_STARTS, FAR_M, NEAR_M, START_PLACES, nearestPlace } from './teamStarts.mjs';
import { GOAL_MAX, GOAL_MIN, teamGoal } from './teamGoal.mjs';
import { linkOf, serverLoad } from './hostLink.mjs';
import { cutOff } from './cutOff.mjs';
import { guard } from './guard.mjs';

// The first two are the evening's blue and red (Yoshi, 16 Nov 2026: "team blue vs team red").
export const EVENING_TEAMS = [
  { id: 'blue', color: '#4fa3e0' },
  { id: 'red', color: '#e5484d' },
  { id: 'green', color: '#5cc28a' },
  { id: 'purple', color: '#c77dff' },
];
const COUNTDOWN_MS = 10_000;
const ROOMS_TITLE = 'Zombies in rooms';
/**
 * The host's game for everyone: this long before it starts, the players' Zombies rooms close and the Zombies duel ends
 * (gather), so their players are in the house when it begins (a page connects again in well under a second).
 */
export const GATHER_MS = 3_000;
const KNOCK_MS = 30_000; // someone who tried to come in this recently is on the host's list
/** The host's last game this long ago, free play is no longer calm (endCalm): the evening is over */
export const CALM_MS = 8 * 3600_000;
/** Gone this long (ms) outside a hosted evening, a player's team entry goes (left): longer than a move between rooms */
const LEFT_MS = 30_000;
const BRING_MS = 15_000; // brought out of a room: put by the host if their page is back in the open world within this
const EVENING_KICK_MS = 12 * 3600_000;
const PLACES = new Set(ARENAS.map((a) => a.id));
const POINTS = { played: 1, won: 3, wavesPer: 3 };
/** Attack and defend's results with a winning team (server/assault.mjs final). */
const ASSAULT_WON = new Set(['assaultTime', 'assaultOnly', 'assaultFar', 'assaultTags']);
/** The teams that may defend the church first in Attack and defend: tonight's first two (blue, red). */
const DEFENDERS = ['blue', 'red'];
/** Attack and defend's rounds last 1 to this many minutes each (two rounds and a break: an evening's slot). */
export const ASSAULT_MINUTES = 15;
/** The host's own spots for the teams game's starts kept tonight at most (mark): the oldest unused one makes room. */
const MARKS = 12;

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
/** A table keyed by player names without the keys every object has (a player may be called "constructor"). */
const table = () => Object.create(null);
/**
 * A player's connection on the host page's list (Yoshi, 21 Nov 2026: "...the local IP address of the LAN party
 * participants so I can correlate with network logs"): its network address, as server/auth.mjs clientIp read it at the
 * WebSocket's upgrade (game.mjs join: no header is read here), and since when it is connected. Only in the view the host
 * page asks for with GET /api/host?addresses=1 (the admin's session, server.mjs); never in the plain view, which the hall
 * screen's watch page reads too, and never in anything a player's page is sent. Nothing of it is kept anywhere.
 */
const connectionOf = (p) => ({ ip: p.ip ?? null, since: p.joinTime ?? null });

export class Host {
  constructor(game) {
    this.game = game;
    this.locked = false;
    // The lock's own list (shut): who was playing when the doors were locked, and who the host let in or brought over
    // since. Emptied when the doors open and on a new evening. Never the evening's kept names: those stay until the
    // organiser deletes them, and a guest can take any free name, so an old name is no key to locked doors.
    this.admitted = new Set();
    // Those on it who are guests: dropped from it when their session ends (sweepLock), since a guest's name can be taken
    // by someone else afterwards. An account's name is its owner's alone: it passes with an account's session only.
    this.lockGuests = new Set();
    // When each name was put on it: a guest passes only with a session that began no later (shut), so a name taken over
    // after a logout never passes, even before the next sweep.
    this.lockAt = new Map();
    // Let in by the host before anyone of that name knocked or logged in: the first session to come with it is bound to it.
    this.lockAny = new Set();
    this.knocking = new Map(); // name -> { at, role }: tried to come in while locked
    this.leaving = new Map(); // name -> when they left: their team entry goes LEFT_MS on, outside a hosted evening (left)
    this.frozen = null; // { text } while everyone is frozen
    this.muted = new Set();
    // The browsers of muted guests (their guest cookie's id, server/auth.mjs) -> the name muted: a guest can come back
    // under another name in a second, an account can't. In memory only; the names are kept (server/hostKeep.mjs).
    this.mutedBrowsers = new Map();
    this.chatOff = false;
    this.churchShut = false; // the hidden party in the church (server/toyTables.mjs): kept shut
    this.teamCount = 0;
    this.teams = table(); // name -> index into EVENING_TEAMS
    this.programme = []; // { kind, place, minutes, goal, look }
    this.nextIndex = 0;
    this.countdown = null; // { kind, until, timer }
    this.scores = table(); // name -> { points, wins, played }
    this.teamPoints = [0, 0, 0, 0];
    this.history = []; // { kind, at, winners }
    this.awards = []; // tonight's awards, a game at a time (gameOver): { game, n, list: [{ id, name, team, color, n }] }
    this.form = new Form(); // what everyone did in tonight's team games (server/evenTeams.mjs), and whether a team game ended
    this.evenDue = false; // since the host last answered what it says of the teams (even)
    this.part2 = new Part2(); // the evening's part for sixteen and older: off, and off again after every start (server/part2.mjs)
    this.actions = []; // when the host's last actions came (a flood guard)
    this.bringing = new Map(); // name -> { by, until }: brought out of a room, put by the host when they come in (fetch)
    this.clothes = 'waves'; // what the zombies wear in the host's games: one of CLOTHES (shared/crews.mjs); by wave as everywhere until the host says else
    this.starts = { ...DEFAULT_STARTS }; // the teams game's starts tonight: blue's and red's, each a place's id or a spot's
    this.marks = []; // the host's own spots tonight (mark): { id, x, y, z, near, team }
    this.markN = 0;
    this.helpOff = false; // the help for beginners in Team against team (server/beginnerHelp.mjs): on until the host unticks it
    this.hosted = false; // the host started a game from the host page in the last CALM_MS (startIn; `reset` begins a new evening)
    this.hostedAt = 0; // when the host last started one (endCalm)
    this.keeper = null; // keeps this evening over a restart (server/hostKeep.mjs, set by server.mjs)
  }

  /**
   * A hosted evening (calm): the programme has a game still to come, or the host started a game from the host page in the
   * last CALM_MS (and not before the evening's reset). Free play between the host's games is then calm: no "first to 10
   * kills" round starts after a team game and none ends (game.mjs freshRound, damage), until the host starts the next
   * game. CALM_MS after the host's last game, free play is as on an ordinary day again (endCalm); the scoreboard and the
   * teams stay, kept until the organiser deletes them. On an ordinary day (no programme, no game from the host page)
   * nothing changes.
   */
  calm() {
    return this.hosted || this.nextIndex < this.programme.length;
  }

  /** Every second (game.mjs 'sessions'): CALM_MS after the host's last game the hosted evening's calm ends. */
  endCalm(now = Date.now()) {
    if (!this.hosted || now - (this.hostedAt || now) < CALM_MS) return;
    const was = this.calm();
    this.hosted = false;
    this.hostedAt = 0;
    this.calmChanged(was);
  }

  /** After a change of the programme or the evening: every page told when free play's calm changed (its `calm`). */
  calmChanged(was) {
    if (was !== this.calm() && !this.game.modes.active) this.game.modes.send();
  }

  // ------------------------------------------------------------------ the game asks

  /** A newcomer is kept outside: the doors are locked, they aren't the admin, and the lock's own list doesn't let them pass. */
  shut(session) {
    const name = session.username;
    if (!this.locked || session.role === 'admin' || this.passes(session)) return false;
    this.knocking.set(name, { at: Date.now(), role: session.role });
    return true;
  }

  /**
   * Whether `session` passes the locked doors on the lock's own list: its name on it, and the session the one it was put
   * there for. An account's name only with a session that isn't a guest's; a guest's only with a guest session that
   * began no later than the name was put on the list (one that logged in since, under a name left free, is someone else).
   * Let in ahead of anyone (lockAny): the first session to come is bound to it.
   */
  passes(session) {
    const name = session.username;
    if (!this.admitted.has(name)) return false;
    if (this.lockAny.has(name)) {
      this.lockAny.delete(name);
      this.lockIn(name, session.role, Number.isFinite(session.since) ? session.since : Date.now());
      return true;
    }
    if (!this.lockGuests.has(name)) return session.role !== 'guest';
    const at = this.lockAt.get(name);
    return session.role === 'guest' && Number.isFinite(session.since) && Number.isFinite(at) && session.since <= at;
  }

  /**
   * Someone came in (game.mjs join): on a team if there are teams, frozen if all are. Their name is not noted otherwise.
   * Outside a hosted evening their team goes again when they leave (left), so the teams never hold the day's visitors.
   */
  joined(name, player) {
    this.knocking.delete(name);
    const fresh = this.teamCount && !(name in this.teams) && player.role !== 'admin';
    if (fresh) this.teams[name] = this.smallestTeam();
    // Told their team: a newcomer and every page with them (the lists of the others' pages and the hall screen); someone
    // back, their page alone (its welcome forgot it). Before, a newcomer was never told until the host changed the teams.
    if (fresh) this.tellTeams();
    else if (this.teamCount) this.game.send(player.ws, this.teamsMsg());
    if (this.frozen) this.game.send(player.ws, { t: 'freeze', on: true, text: this.frozen.text });
    // Brought out of a room by the host (fetch): by the host now, after the duel put them back where they stood (its back).
    const fetched = this.bringing.get(name);
    this.bringing.delete(name);
    if (fetched && Date.now() < fetched.until) setImmediate(guard('host.fetch', () => this.game.players.get(name) === player && this.game.bring(fetched.by, name)));
  }

  /**
   * Someone left (game.mjs leave, the open world or a room). Outside a hosted evening (`hosted` off) their team entry goes
   * LEFT_MS later if they haven't come back anywhere (a move into a room or the duel is a leave and a join): the teams then
   * hold only who plays. During one, the teams are kept until "Start a new evening".
   */
  left(name, now = Date.now()) {
    if (name in this.teams) this.leaving.set(name, now);
  }

  /** Every second (game.mjs 'sessions'): the teams of those gone for LEFT_MS, outside a hosted evening (left). */
  forgetTeams(now = Date.now()) {
    if (!this.leaving.size) return;
    let gone = false;
    for (const [n, at] of this.leaving) {
      if (now - at < LEFT_MS) continue;
      this.leaving.delete(n);
      if (this.hosted || this.where(n) || !(n in this.teams)) continue;
      delete this.teams[n];
      gone = true;
    }
    if (gone && this.teamCount) this.tellTeams();
  }

  /** Nobody but the host moves or fights while frozen (the server keeps them where they stood). */
  holds(player) {
    return !!this.frozen && player.role !== 'admin';
  }

  /** Muted by the host: by name, and a guest by the browser they play in too. */
  isMuted(name, player) {
    return this.muted.has(name) || (player?.role === 'guest' && !!player.device && this.mutedBrowsers.has(player.device));
  }

  /** Mute or unmute `name`, who plays as `player`. Unmuting a guest also lifts what their browser was muted for. */
  setMuted(name, player, on) {
    const browser = player?.role === 'guest' ? player.device : null;
    if (on) {
      this.muted.add(name);
      if (browser) this.mutedBrowsers.set(browser, name);
      return;
    }
    this.muted.delete(name);
    if (!browser) return;
    this.muted.delete(this.mutedBrowsers.get(browser));
    this.mutedBrowsers.delete(browser);
  }

  /** A player's chat line refused: muted, or the chat off for all but the host. The reason, or ''. */
  silenced(name, player) {
    if (player.role === 'admin') return '';
    if (this.isMuted(name, player)) return 'muted';
    if (this.chatOff) return 'chatOff';
    return '';
  }

  /** With two teams tonight: who plays for the house and who for the bungalow in the teams game (else null). */
  sides(names) {
    if (this.teamCount !== 2) return null;
    const out = table();
    for (const n of names) out[n] = (this.teams[n] ?? this.smallestTeam()) === 0 ? 'house' : 'bungalow';
    return out;
  }

  sideOf(name) {
    return this.teamCount === 2 && name in this.teams ? (this.teams[name] === 0 ? 'house' : 'bungalow') : null;
  }

  /** The teams game played by the host's two teams: its sides in their colours (blue at the house, red at the bungalow). */
  sideColors() {
    return { house: EVENING_TEAMS[0].color, bungalow: EVENING_TEAMS[1].color };
  }

  // ------------------------------------------------------------------ the teams game's starts (server/teamStarts.mjs)

  /** A start a call may name: a known place's id, or one of tonight's spots; else null. */
  startRef(v) {
    return typeof v === 'string' && (START_PLACES.has(v) || this.marks.some((m) => m.id === v)) ? v : null;
  }

  /** The middle of start `ref` ({ x, z }), or null. */
  centre(ref) {
    return this.marks.find((m) => m.id === ref) ?? START_PLACES.get(ref) ?? null;
  }

  /**
   * The teams game's starts as it begins (server/modes.mjs): `refs` the game's own (the programme's entry), else
   * tonight's. Each side's places round its start (server/teamStarts.mjs), facing open ground; `open` when it is not
   * the two houses; `view` what every page is told (each start's place, or the place a spot is near, and the metres
   * between them). Null without the starts' module (a test's game).
   */
  teamStarts(refs) {
    const ts = this.game.teamStarts;
    if (!ts) return null;
    const blue = this.startRef(refs?.blue) ?? this.starts.blue;
    const red = this.startRef(refs?.red) ?? this.starts.red;
    const a = this.centre(blue);
    const b = this.centre(red);
    const one = (ref, toward) => {
      const m = this.marks.find((q) => q.id === ref);
      if (!m) {
        const p = ts.place(ref, toward);
        return { ref, place: ref, spot: false, x: p.x, z: p.z, spots: p.spots ?? [] };
      }
      // Checked when it was marked; a car parked on it since only takes those places.
      const spots = ts.spread(m.x, m.y, m.z, toward);
      return { ref, place: m.near, spot: true, x: m.x, z: m.z, spots: spots.length ? spots : [{ x: m.x, y: m.y, z: m.z, face: ts.face(m.x, m.z, toward) }] };
    };
    const house = one(blue, b);
    const bungalow = one(red, a);
    if (!house.spots.length || !bungalow.spots.length) return null; // never: every place has room (teamStarts.test.mjs)
    const shown = (s) => ({ place: s.place, ...(s.spot ? { spot: true } : {}), x: s.x, z: s.z });
    return {
      open: !(blue === DEFAULT_STARTS.blue && red === DEFAULT_STARTS.red), starts: { house, bungalow },
      view: { house: shown(house), bungalow: shown(bungalow), m: Math.round(Math.hypot(a.x - b.x, a.z - b.z)) },
    };
  }

  /** The teams game's kills to win when the host names none (server/teamGoal.mjs), from the starts `refs` (else tonight's); `hardcore`: under those rules. */
  goalFor(refs, minutes, hardcore = false) {
    const a = this.centre(this.startRef(refs?.blue) ?? this.starts.blue);
    const b = this.centre(this.startRef(refs?.red) ?? this.starts.red);
    return teamGoal(this.game.modes.names().length, Math.hypot(a.x - b.x, a.z - b.z), minutes ?? undefined, hardcore);
  }

  /**
   * "Blue starts here" (or red): the admin's own spot, as the server has it (never a position from the page: a forged
   * one changes nothing), becomes that team's start tonight, once the starts' checks pass (server/teamStarts.mjs check:
   * on the ground in the map, out of every locked home and its garden, not indoors or in the water, with room for a
   * team). { ok, mark } or { error, code }. Only through act (the admin's session; game.mjs the admin's own socket).
   */
  mark(by, team) {
    if (team !== 'blue' && team !== 'red') return { error: 'Out of range', code: 'badValue' };
    const p = this.game.players.get(by);
    const st = p?.state;
    if (!st) return { error: 'Join the game yourself first: stand where the team should start', code: 'notInGame' };
    if (!p.alive || st.flying || this.game.dropping?.(p, Date.now()) || this.game.helis?.of(by)) return { error: 'Stand on the ground: not on a roof or in the air.', code: 'startGround' };
    const r = this.game.teamStarts?.check(st.x, st.y, st.z, this.centre(this.starts[team === 'blue' ? 'red' : 'blue'])) ?? { error: 'No room', code: 'startCramped' };
    if (r.error) return r;
    if (this.marks.length >= MARKS) {
      const used = new Set([this.starts.blue, this.starts.red, ...this.programme.flatMap((e) => [e.blue, e.red])]);
      const i = this.marks.findIndex((m) => !used.has(m.id));
      if (i < 0) return { error: 'Too many spots tonight: give a game in the programme a place first', code: 'tooManySpots' };
      this.marks.splice(i, 1);
    }
    const mark = { id: `m${++this.markN}`, x: Math.round(st.x * 100) / 100, y: r.y, z: Math.round(st.z * 100) / 100, near: nearestPlace(st.x, st.z), team };
    this.marks.push(mark);
    this.starts[team] = mark.id;
    return { ok: true, mark: { id: mark.id, near: mark.near, x: mark.x, z: mark.z } };
  }

  // ------------------------------------------------------------------ the evening's scores

  /** `bonus`: a player's own extra points, by name (a flag game's helpers' credit: server/flags.mjs eveningBonus). */
  award(names, winners, extra = 0, bonus = null) {
    const won = new Set(winners);
    for (const n of new Set(names)) {
      const s = (this.scores[n] ??= { points: 0, wins: 0, played: 0 });
      const got = POINTS.played + extra + (won.has(n) ? POINTS.won : 0) + (bonus?.(n) ?? 0);
      s.points += got;
      s.played++;
      if (won.has(n)) s.wins++;
      if (n in this.teams) this.teamPoints[this.teams[n]] += got;
    }
  }

  /** The evening's points for reaching `wave` in Zombies: one per POINTS.wavesPer (the Zombies duel too, server/duel.mjs). */
  wavePoints(wave) {
    return Math.floor((wave ?? 0) / POINTS.wavesPer);
  }

  /** A party game ended (server/modes.mjs finish): its players' points, from how it ended. */
  gameOver(state, code, args = {}) {
    const here = [...this.game.players.keys()];
    const present = new Set(this.game.players.keys());
    let winners = [];
    let extra = 0;
    if (code === 'hiddenWin' || code === 'huntWon') winners = args.names ?? [];
    else if (code === 'foundAll') winners = [...(state.seekers ?? [])];
    else if (code === 'seekerLeft') winners = here.filter((n) => !state.seekers?.has(n));
    else if (code === 'tagWon') winners = [args.name];
    else if (code === 'teamWon' || code === 'teamsTime' || code === 'flagWon' || code === 'flagTagsWon' || code === 'flagFarBlue' || code === 'flagFarRed' || ASSAULT_WON.has(code)) winners = Object.keys(state.teams ?? {}).filter((n) => state.teams[n] === (args.side ?? args.team)); // the teams game: `side` its own, `team` the name it played under
    else if (code === 'zOver' || code === 'zOverBest') extra = this.wavePoints(args.n);
    winners = winners.filter((n) => typeof n === 'string' && present.has(n));
    // A flag game (Steal the flag, Attack and defend): each player's helpers' credit on top (server/flags.mjs WORTH).
    const f = state.kind === 'flag' ? state.f : null;
    this.award(here, winners, extra, f?.eveningBonus ? (n) => f.eveningBonus(n) : null);
    // The all-time board of party games won (Steal the flag and Attack and defend together as `flag`). A flag game only
    // when a real player was on the other side: a win over the guards alone is no win (win farming).
    const beaten = state.kind !== 'flag' || (winners.length > 0 && here.some((n) => !this.game.players.get(n)?.guard && state.teams?.[n] && !winners.includes(n)));
    if (['hide', 'tag', 'treasure', 'teams', 'flag'].includes(state.kind) && beaten) this.game.partyWon?.(state.kind, winners);
    this.history.push({ kind: state.kind, at: Date.now(), winners });
    if (this.history.length > 50) this.history.shift();
    // Two teams played: what everyone did, for the swap the host page names before the next game (even).
    if (state.kind === 'teams' || state.kind === 'flag') {
      this.form.over(state, f ? f.statsList() : [...(state.acts ?? [])].map(([name, a]) => ({ name, ...a })));
      this.evenDue = true;
    }
    // A team game's awards (server/awards.mjs, chosen by the server from its own counts): kept for tonight's board.
    this.keepAwards(state.kind === 'flag' ? (state.f?.assault ? 'assault' : 'flag') : state.kind === 'zombies' ? 'zombies' : state.open ? 'teamvteam' : 'teams', state.results?.awards ?? []);
  }

  /** A game's awards for tonight's board: `game` the board's word for it, `list` [{ id, name, team, color, n, by? }]. */
  keepAwards(game, list) {
    if (!list.length) return;
    this.awards.push({ game, n: this.history.length, list: list.map((a) => ({ id: a.id, name: a.name, team: a.team, color: a.color, n: a.n, ...(a.by ? { by: a.by } : {}) })) });
    if (this.awards.length > 30) this.awards.shift();
  }

  /**
   * After a team game, what the host page says of tonight's two teams and the one swap that evens them (server/evenTeams.mjs
   * advice), worked out afresh for the teams as they are and who plays now. Null: no team game ended since the host last
   * answered it (act: `even`), there are not two teams, or a game is on.
   */
  even() {
    const g = this.game;
    if (!this.evenDue || this.teamCount !== 2 || g.hub?.duel?.on || (g.modes.active && g.modes.state.phase !== 'done')) return null;
    const here = [...new Set((g.hub?.games() ?? [g]).flatMap((x) => [...x.players].filter(([, p]) => !p.guard).map(([n]) => n)))];
    return this.form.advice(...[0, 1].map((i) => here.filter((n) => this.teams[n] === i)));
  }

  /** A round of free play was won (first to the kill limit): a game too. Those who fought in it took part. */
  roundWon(winner) {
    const fought = [...this.game.players.entries()].filter(([n, p]) => n === winner || p.score.kills + p.score.deaths > 0).map(([n]) => n);
    this.award(fought, [winner]);
    this.history.push({ kind: 'free', at: Date.now(), winners: [winner] });
  }

  /** The evening's scoreboard: everyone who scored tonight, best first; the teams' totals. For the big screen too. */
  board() {
    const players = Object.entries(this.scores).map(([name, s]) => ({ name, ...s, team: this.teamIdOf(name), here: this.game.players.has(name) })).sort((a, b) => b.points - a.points || b.wins - a.wins);
    const teams = EVENING_TEAMS.slice(0, this.teamCount).map((t, i) => ({ ...t, points: this.teamPoints[i], players: Object.keys(this.teams).filter((n) => this.teams[n] === i) }));
    const awards = this.awards.map((g) => ({ game: g.game, n: g.n, list: g.list.map((a) => ({ ...a })) })); // tonight's awards, newest last
    return { players, teams, games: this.history.length, awards, ...this.game.goals?.tonight() }; // tonight's route times and gnomes (server/goals.mjs)
  }

  teamIdOf(name) {
    return name in this.teams && this.teams[name] < this.teamCount ? EVENING_TEAMS[this.teams[name]].id : null;
  }

  /** The team with the fewest players here; level, one of those at random (never the first team always). */
  smallestTeam() {
    const n = Array(this.teamCount).fill(0);
    for (const name of this.game.hub?.games().flatMap((g) => [...g.players.keys()]) ?? this.game.players.keys()) if (name in this.teams && this.teams[name] < this.teamCount) n[this.teams[name]]++; // in the rooms too (the Zombies duel)
    const least = n.map((c, i) => [c, i]).filter(([c]) => c === Math.min(...n));
    return least[Math.floor(Math.random() * least.length)][1];
  }

  /**
   * A team game started without tonight's two teams (server/modes.mjs start; Yoshi, 17 Nov 2026: "team assignment is
   * admin only"): the game's even, random deal (`dealt`: name -> one of `pair`) becomes tonight's two teams, so the host
   * page shows them and moves a player as for teams it made (`move`). The host not counted, as in shuffle. With three
   * or four teams tonight nothing changes here (the game deals its own two).
   */
  adopt(dealt, pair) {
    if (this.teamCount !== 0) return;
    this.teamCount = 2;
    this.teamPoints = [0, 0, 0, 0];
    this.teams = table();
    for (const [n, side] of Object.entries(dealt)) if (this.game.players.get(n)?.role !== 'admin') this.teams[n] = pair.indexOf(side);
    this.tellTeams();
  }

  // ------------------------------------------------------------------ what the host page shows

  /**
   * `addresses`: each player's connection too (connectionOf), for the host page's own call only (server.mjs).
   * `links`: each player's connection quality and the server's own delay (server/hostLink.mjs), the host page's too.
   */
  view({ addresses = false, links = false } = {}) {
    const now = Date.now();
    for (const [n, k] of this.knocking) if (now - k.at > KNOCK_MS || this.game.players.has(n)) this.knocking.delete(n);
    const load = links ? serverLoad() : null;
    const person = (x, name, p) => ({
      ...(load ? { link: linkOf(name, p, load, now) } : {}),
      name, role: p.role, team: this.teamIdOf(name), muted: this.isMuted(name, p), alive: p.alive, ping: p.rttAvg === null ? null : Math.round(p.rttAvg),
      points: this.scores[name]?.points ?? 0, kills: p.score.kills, assists: p.score.assists ?? 0, deaths: p.score.deaths,
      inside: !!x.gate.insideOf(p), // inside a private home: the hall screen shows a card, never the picture
      ...(addresses ? connectionOf(p) : {}),
    });
    const players = [...this.game.players.entries()].filter(([, p]) => !p.guard).map(([name, p]) => person(this.game, name, p)); // the people (the guards: `guards`)
    // The people in the rooms (a players' room, the Zombies duel's): on the host page with the same actions (act: where).
    const duel = new Set(this.game.hub?.duel?.games() ?? []);
    const away = (this.game.hub?.games() ?? []).filter((x) => x !== this.game).flatMap((x) => [...x.players.entries()].filter(([, p]) => !p.guard)
      .map(([name, p]) => ({ ...person(x, name, p), where: duel.has(x) ? `duel-${x.room.duel}` : 'room' })));
    return {
      ...(load ? { load: { busy: load.busy } } : {}),
      players, away, max: this.game.rules.maxPlayers, most: this.game.most, locked: this.locked, knocking: [...this.knocking.keys()],
      frozen: this.frozen, chatOff: this.chatOff, churchParty: !this.churchShut, words: words.list(),
      teams: { count: this.teamCount, list: EVENING_TEAMS },
      programme: this.programme, next: this.nextIndex, countdown: this.countdown ? { kind: this.countdown.kind, ms: Math.max(0, this.countdown.until - now), ...(this.countdown.open ? { open: true } : {}) } : null,
      mode: this.game.modes.view(now), board: this.board(), kinds: KINDS, places: [...PLACES],
      duel: this.game.hub?.duel?.view(now) ?? null, // the Zombies duel, or Zombies in rooms (server/duel.mjs)
      deal: this.roomsPlan(), // Zombies in rooms: how many it would deal now, and how many in each room
      even: this.even(), // after a team game: how the two teams compare, and the one swap that evens them. For the host alone
      // The switch "Part 2 (16+)" and its ticks, and what the game being played has of them (server/part2.mjs).
      part2: { ...this.part2.view(), now: Object.keys((this.game.hub?.duel?.state ?? this.game.modes.state).part2 ?? {}) },
      clothes: this.clothes, // the zombies' clothes in the host's games, in both parts of the evening (shared/crews.mjs)
      inDuel: this.inDuel(), // who plays in its rooms: the hall screen follows them there (admin/watch)
      rooms: [...(this.game.hub?.rooms?.values() ?? [])].filter((r) => r.game.players.size).length, // players' rooms with someone in them: Stop brings them back
      guards: this.game.flagGuards?.view() ?? null, // Steal the flag's guards, per team (server/flagGuards.mjs)
      beginners: !this.helpOff, // the help for beginners in Team against team (server/beginnerHelp.mjs)
      // The teams game's starts: tonight's (blue's, red's), the places there are, the host's spots, and the distances under
      // and over which the page warns (server/teamStarts.mjs). `goals`: the kills to win for 1 to 30 minutes when the host
      // names none, for who is here now (null with fewer than two).
      starts: { now: this.starts, places: [...START_PLACES.values()], marks: this.marks.map(({ id, x, z, near, team }) => ({ id, x, z, near, team })), near: NEAR_M, far: FAR_M, goals: this.game.modes.names().length > 1 ? Array.from({ length: 30 }, (_, i) => this.goalFor(this.starts, i + 1, this.part2.forGame('teams', false)?.hardcore === true)) : null },
    };
  }

  /**
   * Zombies in rooms, for the host page: whether the host is playing, and with (`all`) and without the host (`rest`) how
   * many people it would deal now and how many go in each room, for as few rooms as hold everyone (0) and for 2 to 4.
   */
  roomsPlan() {
    const duel = this.game.hub?.duel;
    if (!duel) return null;
    const plan = (n) => ({ n, sizes: [null, 2, 3, 4].map((asked) => sizesOf(n, roomsFor(n, asked))) });
    const all = duel.everyone(true).length;
    const rest = duel.everyone(false).length;
    return { host: all > rest, all: plan(all), rest: plan(rest) };
  }

  /**
   * Everyone in the Zombies duel's two rooms, or in Zombies in rooms (server/duel.mjs): their side, standing or down, and
   * their counts (the hall screen's "follow the action" watches them change). For the admin only, as the rest of this view.
   */
  inDuel() {
    const st = this.game.hub?.duel?.state;
    if (!st) return [];
    return st.order.flatMap((side) => {
      const g = st.sides[side].game;
      const z = g.modes.state.kind === 'zombies' ? g.modes.state.z : null;
      return [...g.players.entries()].map(([name, p]) => ({
        name, side, alive: p.alive, kills: p.score.kills, deaths: p.score.deaths, beaten: z?.horde.beaten[name] ?? 0, inside: !!g.gate.insideOf(p),
      }));
    });
  }

  // ------------------------------------------------------------------ what the host does

  /** One action from the host page. `by`: the admin's name. Returns { ok } or { error, code }. */
  act(by, b) {
    const now = Date.now();
    this.actions = this.actions.filter((t) => now - t < 1000);
    if (this.actions.length >= 10) return { error: 'Slow down', code: 'tooFast' };
    this.actions.push(now);
    const op = str(b?.op, 20);
    const name = this.resolve(str(b?.name, 20));
    const known = (n) => !!this.where(n) && !this.where(n).players.get(n).guard; // anywhere: the house, a room, the duel's; a guard (server/flagGuards.mjs) is no one to mute, move or kick
    const g = this.game;
    switch (op) {
      case 'lock':
        // Locked: the lock's list is who plays now, anywhere (and whoever the host is bringing over). Opened: emptied.
        if (b.on && !this.locked) {
          this.clearLock();
          for (const [n, role] of this.online()) this.lockIn(n, role);
          const now = Date.now();
          for (const [n, e] of this.bringing) if (e.until > now) this.lockIn(n, e.role); // still on the way: one that never came is no one to let in
        }
        this.locked = !!b.on;
        if (!this.locked) {
          this.knocking.clear();
          this.clearLock();
        }
        g.broadcast({ t: 'system', text: this.locked ? 'The host closed the doors' : 'The host opened the doors', code: this.locked ? 'hostLocked' : 'hostOpened' });
        return { ok: true };
      case 'admit':
        if (!name) return { error: 'Who?', code: 'pickAnother' };
        this.admit(name);
        this.knocking.delete(name);
        return { ok: true };
      case 'refuse':
        this.knocking.delete(name);
        return { ok: true };
      case 'limit': {
        const max = b.max === 0 ? 0 : int(b.max, 2, g.most); // 0: no number, as many as the server carries (server/capacity.mjs)
        if (max === null) return { error: 'Out of range', code: 'badValue' };
        g.setRules({ maxPlayers: max }, by).catch((e) => console.error('rules failed', String(e)));
        return { ok: true };
      }
      case 'announce': {
        const text = words.clean(str(b.text, 120));
        const secs = int(b.secs, 3, 60) ?? 8;
        if (!text) return { error: 'Type a message', code: 'empty' };
        for (const x of g.hub?.games() ?? [g]) x.broadcast({ t: 'announce', text, ms: secs * 1000 }); // every screen: the Zombies duel's rooms too (server/duel.mjs)
        return { ok: true };
      }
      case 'freeze': {
        const on = !!b.on;
        const text = words.clean(str(b.text, 120));
        this.frozen = on ? { text } : null;
        this.everywhere({ t: 'freeze', on, text }); // the rooms too: their games ask this host (game.mjs lan)
        return { ok: true };
      }
      case 'bring': {
        const x = b.name === '*' ? null : this.where(name);
        if (x && x !== g) return this.fetch(by, name, x); // in a room: out of it, then to the host
        return g.bring(by, b.name === '*' ? '*' : name) ? { ok: true } : { error: 'Join the game yourself first: they come to where you stand', code: 'notInGame' };
      }
      case 'mute': {
        if (!known(name)) return { error: 'Not here', code: 'notHere' };
        const x = this.where(name);
        this.setMuted(name, x.players.get(name), !!b.on);
        x.send(x.players.get(name).ws, { t: 'system', text: b.on ? 'The host muted your chat' : 'You can chat again', code: b.on ? 'youMuted' : 'youUnmuted' });
        return { ok: true };
      }
      case 'chat':
        this.chatOff = !b.on;
        this.everywhere({ t: 'system', text: this.chatOff ? 'The host turned the chat off' : 'The chat is on again', code: this.chatOff ? 'chatOffAll' : 'chatOnAll' });
        return { ok: true };
      case 'churchParty': // whether the lever in the church does something: on or off, no more. One that is on ends at the next tick
        if (typeof b.on !== 'boolean') return { error: 'Out of range', code: 'badValue' };
        this.churchShut = !b.on;
        return { ok: true };
      case 'words':
        words.set(b.list);
        return { ok: true };
      case 'kick':
        if (!known(name) || name === by) return { error: 'Pick another player', code: 'pickAnother' };
        this.unlock(name);
        (g.hub ? g.hub.kick(name, by, b.evening ? EVENING_KICK_MS : undefined) : g.kick(name, by, b.evening ? EVENING_KICK_MS : undefined)).catch((e) => console.error('kick failed', String(e)));
        return { ok: true };
      case 'teams': {
        const count = b.count === 0 ? 0 : int(b.count, 2, 4);
        if (count === null) return { error: 'Out of range', code: 'badValue' };
        this.teamCount = count;
        this.teamPoints = [0, 0, 0, 0];
        this.shuffle();
        return { ok: true };
      }
      case 'shuffle':
        if (!this.teamCount) return { error: 'No teams', code: 'noTeams' };
        this.shuffle();
        return { ok: true };
      case 'move': {
        const team = int(b.team, 0, this.teamCount - 1);
        if (!known(name) || team === null) return { error: 'Out of range', code: 'badValue' };
        // In the Zombies duel's room they play for the team they had at its start (server/duel.mjs sideOf): a move now
        // would change nothing there, and its points would go to the other team. Refused, said; after the duel, as ever.
        // Zombies in rooms knows no teams: a move there is tonight's teams alone, as in free play.
        if (!g.hub?.duel?.inRooms && g.hub?.duel?.games().includes(this.where(name))) return { error: 'They play the Zombies duel for their team now. Move them once it is over.', code: 'duelMove' };
        // A team game being played has two sides: with three or four teams tonight a move would change nothing in it.
        if (this.teamCount !== 2 && g.modes.teamGame && g.modes.state.phase === 'playing') return { error: 'This game plays in two teams: set two teams tonight to move players during it.', code: 'twoTeams' };
        this.teams[name] = team;
        this.teamsMoved([name]);
        return { ok: true };
      }
      case 'even': { // the swap the server named after a team game (even): done as it stands on the host's page, or left
        if (typeof b.go !== 'boolean') return { error: 'Out of range', code: 'badValue' };
        const [p, q] = this.even()?.swap ?? [];
        if (b.go && (!p || b.a !== p || b.b !== q)) return { error: 'The teams changed. Look at the swap again.', code: 'evenOld' };
        this.evenDue = false;
        if (!b.go) return { ok: true };
        [this.teams[p], this.teams[q]] = [this.teams[q], this.teams[p]];
        this.teamsMoved([p, q]);
        return { ok: true };
      }
      case 'room': // Zombies in rooms: someone to another room, one of those open now (server/duel.mjs put checks both)
        return g.hub?.duel?.put(name, b.side) ?? { error: 'No rooms here', code: 'roomsOff' };
      case 'programme': {
        const list = Array.isArray(b.list) ? b.list.slice(0, 20).map((e) => this.entry(e)).filter(Boolean) : null;
        if (!list) return { error: 'Out of range', code: 'badValue' };
        const was = this.calm();
        this.programme = list;
        this.nextIndex = Math.min(this.nextIndex, list.length);
        this.calmChanged(was);
        return { ok: true };
      }
      case 'next': {
        const e = this.programme[this.nextIndex];
        if (!e) return { error: 'The programme is done', code: 'programmeDone' };
        this.nextIndex++;
        const r = this.startIn(e, by);
        if (r.error) this.nextIndex--; // not started (the Zombies duel without its two teams): still the next one
        return r;
      }
      case 'start': {
        const e = this.entry(b);
        if (!e) return { error: 'Out of range', code: 'badValue' };
        return this.startIn(e, by);
      }
      case 'cancel':
        this.callOff(true);
        return { ok: true };
      case 'stop':
        this.callOff(); // a game counting down goes too: Stop means nothing plays (before, it started 10 s later anyway)
        g.hub?.duel?.stop(by); // the Zombies duel: both rooms at once
        g.hub?.closeRooms?.(by, 'roomsHostStop', 'The host stopped the games. Everyone is back in the house.'); // the players' rooms: everyone to free play here
        this.corked(() => g.modes.start('free', by));
        return { ok: true };
      case 'starts': { // the teams game's starts tonight: blue's and red's, each a known place or one of tonight's spots
        const blue = this.startRef(b.blue);
        const red = this.startRef(b.red);
        if (!blue || !red) return { error: 'Unknown place', code: 'badValue' };
        this.starts = { blue, red };
        return { ok: true };
      }
      case 'mark': // "Blue starts here": where the server has the host (mark), never a position from the page
        return this.mark(by, b.team);
      case 'swap': // Steal the flag's sides, only at the host's request (server/modes.mjs swapSides: its game, its clock)
        return g.modes.swapSides(now);
      case 'rewind': {
        const was = this.calm();
        this.nextIndex = Math.max(0, Math.min(this.programme.length, int(b.index, 0, 20) ?? 0));
        this.calmChanged(was);
        return { ok: true };
      }
      case 'reset': {
        const was = this.calm();
        this.scores = table();
        this.teamPoints = [0, 0, 0, 0];
        this.history = [];
        this.awards = [];
        this.form = new Form();
        this.evenDue = false;
        this.part2Off();
        this.hosted = false; // a new evening: calm again once the host starts a game (or while the programme has one to come)
        this.hostedAt = 0;
        // And everything tonight's names were kept for (Yoshi, 12 Dec 2026: "new evening" clears it all): who was let in,
        // the mutes, the door lock, the teams and their number (no teams until the host or a team game sets them again; a
        // game being played keeps its own sides). The programme, the chat switch and the zombies' clothes stay: the host's own settings (the
        // programme never sets the number of teams). The lock's own list goes (the doors open below); a lock after the
        // reset takes who plays then (shut).
        const hadTeams = this.teamCount > 0 || Object.keys(this.teams).length > 0;
        this.teamCount = 0;
        this.teams = table();
        if (hadTeams) this.tellTeams();
        this.clearLock(); // the doors open below: the lock's list goes with it
        // The muted told they may chat again, as on the host's own unmute.
        for (const n of this.muted) {
          const x = this.where(n);
          if (x) x.send(x.players.get(n).ws, { t: 'system', text: 'You can chat again', code: 'youUnmuted' });
        }
        this.muted = new Set();
        this.mutedBrowsers.clear();
        this.knocking.clear();
        if (this.locked) {
          this.locked = false;
          g.broadcast({ t: 'system', text: 'The host opened the doors', code: 'hostOpened' });
        }
        this.game.goals?.resetTonight();
        this.keeper?.saveNow(); // the cleared evening written at once: a restart never brings the old one back (server/hostKeep.mjs)
        this.calmChanged(was);
        return { ok: true };
      }
      case 'part2': { // Part 2 (16+): the switch or one of its ticks (server/part2.mjs set: every check)
        const was = this.part2.on;
        const r = this.part2.set(b);
        if (was && !this.part2.on) this.part2Off();
        return r;
      }
      case 'clothes': // the zombies' clothes, from the next Zombies game the host starts: one of the four, never another word
        if (typeof b.value !== 'string' || !CLOTHES.includes(b.value)) return { error: 'Out of range', code: 'badValue' };
        this.clothes = b.value;
        return { ok: true };
      case 'guards': // Steal the flag's guards, a test tool: { team, count, skill }, each checked there (server/flagGuards.mjs set)
        return g.flagGuards?.set(b, now) ?? { error: 'Out of range', code: 'badValue' };
      case 'beginners': // the help for beginners in Team against team: on or off, no more; at once, in the game being played too
        if (typeof b.on !== 'boolean') return { error: 'Out of range', code: 'badValue' };
        this.helpOff = !b.on;
        return { ok: true };
      default:
        return { error: 'Unknown action', code: 'badOp' };
    }
  }

  /**
   * The name an action of the host means, however it is typed ("Uil" for uil): the name as kept when someone here or
   * knocking has it, else the one name among them that differs from it only in case, else the typed name in lower case
   * (as every login keeps a name: server/auth.mjs NAME_RE). That last one is for letting someone in before they knock:
   * admit then takes the role from the sessions, or binds the name to the first session to come (passes). Two names here that
   * differ only in case (none can, today) would both match: then neither does, never the wrong player. A flag game's
   * guard (server/flagGuards.mjs, names with capitals) is nobody's match.
   */
  resolve(name) {
    const here = (this.game.hub?.games() ?? [this.game]).flatMap((x) => [...x.players.entries()]); // the rooms too
    const all = new Set([...here.filter(([, p]) => !p.guard).map(([n]) => n), ...this.knocking.keys()]);
    if (!name || all.has(name)) return name;
    const low = name.toLowerCase();
    const hits = [...all].filter((n) => n.toLowerCase() === low);
    return hits.length === 1 ? hits[0] : hits.length ? '' : low;
  }

  /**
   * A game from the host: a known kind, at a known place, its length in minutes and the teams' goal within reason, and
   * its look: 'paint', 'real' or none (missing, null or ''). Any other look refuses the whole game.
   */
  entry(e) {
    if (!e || typeof e !== 'object' || typeof e.kind !== 'string' || !(Object.hasOwn(KINDS, e.kind) || e.kind === 'duel' || e.kind === 'rooms' || e.kind === 'assault')) return null;
    const none = e.look === undefined || e.look === null || e.look === '';
    if (!none && !LOOKS.includes(e.look)) return null;
    // Attack and defend (server/assault.mjs): who defends the church in round 1 (blue when not said; anything else refuses
    // the game), each round's minutes (1 to ASSAULT_MINUTES, none: ten; more refuses the game).
    if (e.kind === 'assault') {
      const defend = e.defend === undefined || e.defend === null || e.defend === '' ? 'blue' : DEFENDERS.includes(e.defend) ? e.defend : null;
      const given = !(e.minutes === undefined || e.minutes === null || e.minutes === '');
      const minutes = given ? int(e.minutes, 1, ASSAULT_MINUTES) : null; // out of range refuses the game: the host is told, never a quiet 10
      if (!defend || (given && minutes === null)) return null;
      return { kind: 'assault', place: 'assault', defend, minutes, goal: null, look: none ? null : e.look };
    }
    // The Zombies duel (server/duel.mjs): its warm-up (with its minutes) or its final (the wave it begins at, one of
    // FINAL_FROM, none said: the first; anything else refuses the game), always at Sparrenhof.
    if (e.kind === 'duel') {
      const wave = e.duel !== 'final' ? null : e.wave === undefined || e.wave === null || e.wave === '' ? FINAL_FROM[0] : FINAL_FROM.includes(e.wave) ? e.wave : 0;
      if (!DUEL_KINDS.includes(e.duel) || wave === 0) return null;
      return { kind: 'duel', duel: e.duel, place: 'sparrenhof', minutes: e.duel === 'warmup' ? int(e.minutes, 1, 30) : null, goal: null, look: none ? null : e.look, ...(wave > 1 ? { wave } : {}) };
    }
    // Zombies in rooms (server/nightRooms.mjs): the place (one of the Zombies places, none said: the Sparrenhof), the rooms
    // (2 to as many as the server allows, none: as few as hold everyone), the minutes (none: twenty), and whether the host
    // plays too (yes unless said not). Anything else refuses the game.
    if (e.kind === 'rooms') {
      const said = (v) => v !== undefined && v !== null && v !== '';
      const place = said(e.place) ? (PLACES.has(e.place) ? e.place : null) : 'sparrenhof';
      const rooms = said(e.rooms) ? int(e.rooms, 2, ROOM_SIDES.length) : null;
      const minutes = said(e.minutes) ? int(e.minutes, 1, 30) : null;
      if (!place || (said(e.rooms) && !rooms) || (said(e.minutes) && !minutes) || (said(e.host) && typeof e.host !== 'boolean')) return null;
      return { kind: 'rooms', place, rooms, minutes, goal: null, look: none ? null : e.look, ...(e.host === false ? { host: false } : {}) };
    }
    const place = e.kind === 'flag' ? (Object.hasOwn(FIELDS, e.place) && !FIELDS[e.place].assault ? e.place : 'compact') : typeof e.place === 'string' && PLACES.has(e.place) ? e.place : 'house'; // Steal the flag: its field
    // The teams game: where blue and red start (a known place or one of tonight's spots; none said: tonight's starts as
    // they are now). Anything else refuses the game.
    const start = (v, now) => (v === undefined || v === null || v === '' ? now : this.startRef(v));
    const starts = e.kind === 'teams' ? { blue: start(e.blue, this.starts.blue), red: start(e.red, this.starts.red) } : null;
    if (starts && (!starts.blue || !starts.red)) return null;
    return { kind: e.kind, place, minutes: int(e.minutes, 1, 30), goal: e.kind === 'teams' ? int(e.goal, GOAL_MIN, GOAL_MAX) : null, look: none ? null : e.look, ...(starts ?? {}) };
  }

  /** Game `e` is child-friendly for everyone: by its look, or the house rule when it has none. */
  childFriendly(e) {
    return (e.look ?? (this.game.rules.paintball ? 'paint' : 'real')) === 'paint';
  }

  /**
   * Part 2 (16+) goes off (the host's switch, a new evening): what people see of it stops at once, also in a game being
   * played, in the rooms too; that game's own rules stay to its end (server/part2.mjs calmed).
   */
  part2Off() {
    this.part2.clear();
    const duel = this.game.hub?.duel?.state;
    if (duel?.part2) duel.part2 = calmed(duel.part2);
    for (const g of this.game.hub?.games() ?? [this.game]) {
      if (!g.modes.state.part2) continue;
      g.modes.state.part2 = calmed(g.modes.state.part2);
      g.modes.send();
    }
  }

  /** The game starts in ten seconds: everyone sees the countdown. */
  startIn(e, by) {
    const inRooms = e.kind === 'rooms'; // Zombies in rooms: the duel's rooms, for everyone
    const duel = e.kind === 'duel' || inRooms ? this.game.hub?.duel : null;
    if (e.kind === 'duel' || inRooms) {
      const why = duel ? duel.cannot(e) : { error: 'No rooms here', code: inRooms ? 'roomsFew' : 'duelTeams' };
      if (why) return why;
    }
    if (this.countdown) this.clearTimers();
    if (this.childFriendly(e)) this.part2.clear(); // a children's game: Part 2 (16+) is over, the host page shows it at once
    const until = Date.now() + COUNTDOWN_MS;
    const timer = setTimeout(guard('host.countdown', () => {
      if (this.countdown?.timer !== timer) return; // called off or replaced meanwhile: never a stale start
      this.countdown = null;
      const part2 = this.part2.forGame(e.kind, this.childFriendly(e)); // what of Part 2 (16+) this game has, to its end
      if (!duel) return this.corked(() => this.game.modes.start(e.kind === 'assault' ? 'flag' : e.kind, by, e.place, { part2, clothes: this.clothes, minutes: e.minutes, goal: e.goal ?? (e.kind === 'teams' ? this.goalFor(e, e.minutes, part2?.hardcore === true) : null), look: e.look, defend: e.defend, starts: e.kind === 'teams' ? { blue: e.blue, red: e.red } : undefined })); // Attack and defend: a flag game of its own
      if (inRooms && this.game.modes.active) this.corked(() => this.game.modes.start('free', by)); // a game still on in the house ends first: everyone leaves it
      const r = duel.start(e, by, Date.now(), part2, this.clothes);
      if (r.error) this.game.broadcast({ t: 'system', text: `${inRooms ? ROOMS_TITLE : 'The Zombies duel'} could not start: ${r.error}`, code: r.code, args: r.args }); // its reason, in the page's language
    }), COUNTDOWN_MS);
    timer.unref?.();
    const pull = setTimeout(guard('host.gather', () => this.countdown?.timer === timer && this.gather(by, e.kind === 'duel')), COUNTDOWN_MS - GATHER_MS);
    pull.unref?.();
    // `open`: the teams game from starts the host chose, "Team against team" in the countdown's line.
    this.hosted = true; // a hosted evening: calm free play between the games (calm)
    this.hostedAt = Date.now();
    this.countdown = { kind: e.kind, until, timer, pull, place: e.kind === 'flag' ? e.place : undefined, defend: e.kind === 'assault' ? e.defend : undefined, open: e.kind === 'teams' && !(e.blue === DEFAULT_STARTS.blue && e.red === DEFAULT_STARTS.red) };
    this.everywhere(this.countdownMsg(Date.now())); // the open world and every room: the same small line (Yoshi: no card over the game)
    return { ok: true };
  }

  /** The countdown's line, its time left from `now` (a page that comes in during it gets the rest: tellCountdown). */
  countdownMsg(now) {
    const k = this.countdown.open ? 'teamvteam' : this.countdown.kind;
    // `place` (Steal the flag's field) and `defend` (Attack and defend's first defenders): each page's task line on the card
    return { t: 'announce', code: 'nextGame', args: { kind: k, ...(this.countdown.place ? { place: this.countdown.place } : {}), ...(this.countdown.defend ? { defend: this.countdown.defend } : {}) }, text: `Next: ${k === 'teamvteam' ? TEAMS_TITLE : KINDS[k] ?? (k === 'assault' ? ASSAULT_TITLE : k === 'rooms' ? ROOMS_TITLE : 'Zombies duel')}`, ms: Math.max(0, this.countdown.until - now), count: true };
  }

  /**
   * `name` came into `game` (server/rooms.mjs joined: the open world or a room), after its welcome: the countdown's line
   * while one runs, and in a room the freeze while everyone is frozen (the open world's comes with joined).
   */
  cameIn(game, name) {
    const room = game !== this.game;
    if (!this.countdown && !(room && this.frozen)) return;
    setImmediate(guard('host.cameIn', () => {
      const p = game.players.get(name);
      if (p && this.countdown) game.send(p.ws, this.countdownMsg(Date.now()));
      if (p && room && this.frozen) game.send(p.ws, { t: 'freeze', on: true, text: this.frozen.text });
    }));
  }

  /** The game `name` plays in now: the open world, a players' room or one of the duel's (server/rooms.mjs gameOf), or null. */
  where(name) {
    if (!name) return null;
    const g = this.game.hub ? this.game.hub.gameOf(name) : this.game.players.has(name) ? this.game : null;
    return g?.players.get(name) ? g : null;
  }

  /**
   * The host brings `name` out of the room `room` (a players' room or the Zombies duel's): their part in its game ends as
   * by leaving it (game.mjs leave: in the duel's final they count as out), they are let through locked doors, and their
   * page connects to the open world at once (4006, as the duel's own move); there joined() puts them by the host. Out
   * of the duel for the rest of it (its route no longer takes them back: server/duel.mjs sideOf). The host stands in
   * the open world, or nothing happens.
   */
  fetch(by, name, room) {
    const g = this.game;
    if (!g.players.get(by)?.state) return { error: 'Join the game yourself first: they come to where you stand', code: 'notInGame' };
    const duel = g.hub?.duel;
    if (duel?.games().includes(room)) duel.state.members.set(name, null); // sideOf: null, not on a side of this duel any more
    const p = room.players.get(name);
    if (this.locked) this.lockIn(name, p.role);
    this.bringing.set(name, { by, until: Date.now() + BRING_MS, role: p.role });
    room.send(p.ws, { t: 'system', text: 'The host brings you over.', code: 'hostBrings' });
    cutOff(p, 4006, 'To the host'); // src/net/client.ts: again at once, to the open world (its room forgotten)
    return { ok: true };
  }

  /** The names playing now, in the open world and every room (the admin and the flag's guards not counted). */
  online() {
    const out = [];
    for (const x of this.game.hub?.games() ?? [this.game]) for (const [n, p] of x.players) if (!p.guard && p.role !== 'admin') out.push([n, p.role]);
    return out;
  }

  /** `name` on the lock's own list (shut); a guest marked so (sweepLock). */
  lockIn(name, role, at = Date.now()) {
    this.admitted.add(name);
    this.lockAt.set(name, at);
    this.lockAny.delete(name);
    if (role === 'guest') this.lockGuests.add(name);
    else this.lockGuests.delete(name);
  }

  /**
   * The host lets `name` in: with the role of the session that has it (knocking, or logged in somewhere: the sessions
   * say whether it is a guest's or an account's), or, when nobody has it yet, bound to the first session to come (passes).
   */
  admit(name, now = Date.now()) {
    const role = this.knocking.get(name)?.role ?? [...(this.game.auth?.sessions?.values() ?? [])].find((x) => x.username === name && x.expires >= now)?.role;
    if (role) return this.lockIn(name, role, now);
    this.lockIn(name, 'guest', now);
    this.lockAny.add(name);
  }

  /** `name` off the lock's list. */
  unlock(name) {
    this.admitted.delete(name);
    this.lockGuests.delete(name);
    this.lockAt.delete(name);
    this.lockAny.delete(name);
  }

  clearLock() {
    this.admitted = new Set();
    this.lockGuests = new Set();
    this.lockAt = new Map();
    this.lockAny = new Set();
  }

  /**
   * Every second (game.mjs 'sessions'): a guest on the lock's list whose session ended (logged out, expired, kicked) is
   * taken off it. Their name may be someone else's later; they knock again like anyone. `sessions`: auth's, key -> session.
   */
  sweepLock(sessions, now = Date.now()) {
    if (!this.lockGuests.size) return;
    const live = new Set();
    for (const s of sessions.values()) if (s.role === 'guest' && s.expires >= now) live.add(s.username);
    for (const n of this.lockGuests) if (!live.has(n) && !this.lockAny.has(n)) this.unlock(n); // one let in ahead waits for its first session
  }

  /** A message to every page: the open world, the players' rooms and the Zombies duel's (server/rooms.mjs games). */
  everywhere(msg) {
    for (const x of this.game.hub?.games() ?? [this.game]) x.broadcast(msg);
  }

  clearTimers() {
    clearTimeout(this.countdown.timer);
    clearTimeout(this.countdown.pull);
  }

  /**
   * GATHER_MS before the host's game starts: everyone comes to the house for it. Every players' Zombies room closes, its
   * game ended as by its own Stop (no run kept, nothing won: server/rooms.mjs closeRooms); its players are told, and
   * their pages connect to the open world at once (game.mjs close, 4004). A Zombies duel still on ends as the host's
   * Stop ends it (ranked, its points: its own rule, server/duel.mjs stop), its rooms closed at once instead of after its
   * result's ten seconds, so its players and the hall screen's views are in the house in time (back where they stood,
   * duel.mjs back). Not when the game coming is the duel itself: its own rule stays (it takes the teams' players from
   * wherever they play at its start, duel.mjs pull, and leaves the players' rooms alone otherwise).
   */
  gather(by, duel = false) {
    const hub = this.game.hub;
    if (!hub || duel) return;
    if (hub.duel?.on) {
      hub.duel.stop(by);
      hub.duel.close();
    }
    hub.closeRooms?.(by, 'roomsHostGame', "The host's game starts for everyone. Off to the house!");
  }

  /**
   * Why a page can't open a players' Zombies room now (server/rooms.mjs create), or null: the host's next game in the
   * house counts down, or a game is on in the house (a party game: only ever started by the admin). Everyone plays the
   * host's game; a room opened now would only close again (gather). The Zombies duel keeps its own rule: the players'
   * rooms open as before during it and its countdown (server/duel.mjs; its tests). Zombies in rooms is everyone's game and
   * takes the rooms the server has: none opens beside it.
   */
  busy() {
    if (this.countdown && this.countdown.kind !== 'duel') return { error: "The host's next game starts in a moment. No new room now.", code: 'hostSoon', status: 409 };
    if (this.game.modes.active || this.game.hub?.duel?.inRooms) return { error: "The host's game is on for everyone. Open a room once it is over.", code: 'hostPlaying', status: 409 };
    return null;
  }

  /**
   * The game counting down called off (the host's Cancel and Stop, the admin's own Stop or game from the in-game menu:
   * game.mjs): its timer cleared, and every page told by the empty announcement that takes their countdown's bar away.
   * Nothing counting down: nothing happens, and nobody's bar is touched (an announcement of the host's stays), unless
   * `always` (Cancel, as before). The programme's place stays where Next put it, as with Cancel.
   */
  callOff(always = false) {
    const was = !!this.countdown;
    if (was) this.clearTimers();
    this.countdown = null;
    if (was || always) this.everywhere({ t: 'announce', text: '', ms: 0 }); // every room's bar too (startIn told them all)
  }

  /** `fn` with every page's socket corked while it tells them all (game.mjs corked), where the game has that. */
  corked(fn) {
    return this.game.corked ? this.game.corked(fn) : fn();
  }

  /** Everyone here on a team, as evenly as can be, in random order, the extra ones on any team (the host not counted). */
  shuffle() {
    this.teams = table();
    if (!this.teamCount) return this.teamsMoved([]);
    // Every order as likely (Fisher-Yates), the first card to a random team: the extra players land on any team, not
    // always the first (Yoshi, 17 Nov 2026: "Make sure the ctf is fair").
    const names = shuffled([...this.game.players.entries()].filter(([, p]) => p.role !== 'admin' && !p.guard).map(([n]) => n));
    const off = Math.floor(Math.random() * this.teamCount);
    names.forEach((n, i) => (this.teams[n] = (i + off) % this.teamCount));
    this.teamsMoved(names);
  }

  /** Teams changed: everyone is told, and a teams game being played takes the new sides. */
  teamsMoved(names) {
    const s = this.game.modes.state;
    if (s.kind === 'teams' && s.phase === 'playing' && this.teamCount === 2) {
      for (const n of names) if (n in this.teams) s.teams[n] = this.teams[n] === 0 ? 'house' : 'bungalow';
      s.colors = this.sideColors(); // played by the host's teams from now on: blue and red
      s.names = { house: 'blue', bungalow: 'red' }; // and called so (server/modes.mjs sideName)
      this.game.teamsChanged(names);
      this.game.modes.send();
    }
    // Steal the flag being played: the host's move counts there too (blue for the first team, red for the second), a flag
    // in the hand of one moved dropping where they stood.
    if (s.kind === 'flag' && s.phase === 'playing' && this.teamCount === 2) {
      const moved = names.filter((n) => n in this.teams && s.teams[n] !== (this.teams[n] === 0 ? 'blue' : 'red'));
      for (const n of moved) {
        const ev = s.f.release(n, Date.now());
        if (ev) this.game.modes.flagEvents([ev]);
        s.f.arms.rack(n); // a launcher in their hands back on its rack at once
        s.teams[n] = this.teams[n] === 0 ? 'blue' : 'red';
      }
      this.game.teamsChanged(moved);
      this.game.modes.send();
    }
    this.tellTeams();
  }

  /** Every page told tonight's teams. */
  tellTeams() {
    this.game.broadcast(this.teamsMsg());
  }

  /** Tonight's teams for the pages: only those playing now, anywhere (never a name that left). */
  teamsMsg() {
    const here = new Set((this.game.hub?.games() ?? [this.game]).flatMap((x) => [...x.players.keys()]));
    return { t: 'eveningteams', count: this.teamCount, teams: Object.fromEntries(Object.entries(this.teams).filter(([n]) => here.has(n)).map(([n, i]) => [n, EVENING_TEAMS[i].id])) };
  }
}
