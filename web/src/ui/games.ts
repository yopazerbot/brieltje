import * as THREE from 'three';
import { isGuard, lang, listOf, onLang, plural, serverText, t } from '../i18n';
import { paintball } from '../paintball';
import { keepRun } from '../start';
import type { Crew } from '../../shared/crews.mjs';
import type { LootKind } from '../../shared/loot.mjs';
import { PORTALS } from '../../shared/portals.mjs';
import type { FlagGameView, FlagHud, FlagTeam } from './flagHud';
import { GameClock } from './gameClock';
import type { MatchNow } from './matchCalls';
import type { AssaultView } from '../world/assaultCamp';

/**
 * Games in multiplayer (the admin starts them, the server keeps them): hide and seek, tag, a
 * treasure hunt, the house against the bungalow (two teams) and Zombies (everyone against waves of
 * zombies; alone too, src/main.ts runs it then). Here: the bar at the top with the clock and your
 * role or the score, the seeker's closed eyes while the others hide, the coins, whom you can tag,
 * the choice of team in the menu, and for Zombies the wave, the end screen and how an explorer joins in.
 */

export type Team = 'house' | 'bungalow';
const TEAM_NAMES = { house: 'team.house', bungalow: 'team.bungalow' } as const;
const TITLES: Partial<Record<string, 'game.hide' | 'game.tag' | 'game.treasure' | 'game.teams' | 'game.teamvteam' | 'game.zombies' | 'game.flag' | 'game.assault'>> = { hide: 'game.hide', tag: 'game.tag', treasure: 'game.treasure', teams: 'game.teams', zombies: 'game.zombies', flag: 'game.flag' };

/** The Zombies game in a mode's view (server/zombies.mjs view). */
export interface ZombiesView {
  wave: number;
  left: number;
  big: boolean;
  /** How many big ones the wave brings */
  bigs?: number;
  /** What kind of wave it is (shared/zombies.mjs waveKind) */
  sort?: 'plain' | 'big' | 'rush' | 'fog';
  fighters: number;
  standing: number;
  beaten: Record<string, number>;
  ms: number;
  down: string[];
  /** Player name -> times down in this game */
  downs?: Record<string, number>;
  /** Player name -> teammates helped up in this game */
  helps?: Record<string, number>;
  best: { wave: number; names: string[]; at: string } | null;
  record: boolean;
  /** The admin selected a wave; this run cannot replace the normal record. */
  custom?: boolean;
  /** Who this wave is dressed as, and the next one (shared/crews.mjs); not there: the usual zombies */
  crew?: Crew[];
  next?: Crew[];
  /** No connected survivor while an authenticated teammate is briefly reconnecting. */
  reconnecting?: boolean;
  /** Where it is played (shared/arenas.mjs): home, or a portal in Smetlede */
  place?: string;
  /**
   * The rewards lying ([id, kind, x, y, z]), the claymores down ([id, x, y, z, yaw, owner]) and the rows
   * of stakes ([id, x, y, z, yaw, a, b, standing, owner]): shared/loot.mjs view
   */
  items?: [number, LootKind, number, number, number][];
  mines?: [number, number, number, number, number, string][];
  stakes?: [number, number, number, number, number, number, number, number, string][];
  /** The turrets up: [id, x, y, z, yaw as set up, owner] */
  turrets?: [number, number, number, number, number, string][];
  /** The music boxes playing: [id, x, y, z] */
  lulls?: [number, number, number, number][];
}

export interface ModeView {
  kind: 'free' | 'hide' | 'tag' | 'treasure' | 'teams' | 'zombies' | 'flag';
  phase?: 'hiding' | 'seeking' | 'playing' | 'break' | 'wave' | 'done';
  ms?: number;
  /** The game's name in English (this page names it by `kind`) */
  title?: string;
  seekers?: string[];
  it?: string;
  times?: Record<string, number>;
  coins?: { i: number; x: number; y: number; z: number }[];
  counts?: Record<string, number>;
  /** How it ended, in English; with its code and parameters for this page's language (src/i18n.ts serverText) */
  result?: string;
  resultCode?: unknown;
  resultArgs?: unknown;
  teams?: Record<string, Team | FlagTeam>;
  score?: Record<string, number>;
  goal?: number;
  /** The teams game: the names its sides play under (the evening's blue and red), else their own (House, Bungalow) */
  names?: Partial<Record<Team, 'blue' | 'red'>>;
  /** The teams game from starts the host chose (server/teamStarts.mjs): "Team against team" */
  open?: boolean;
  /** The teams game: where each side starts, a portal's place or the host's own spot near one (`spot`), the metres between */
  starts?: { house: { place: string; spot?: boolean }; bungalow: { place: string; spot?: boolean }; m?: number };
  zombies?: ZombiesView;
  /** Steal the flag: its field and flags (server/flags.mjs view) */
  flag?: FlagGameView;
  /** The host's look for this game (server/modes.mjs LOOKS) */
  look?: 'paint' | 'real';
  /** Free play on a hosted evening (server/host.mjs calm): no "first to 10 kills" round */
  calm?: boolean;
  /** The evening's part for sixteen and older (server/part2.mjs): what this game has of it, each true or not there */
  horror?: boolean;
  hardcore?: boolean;
  blood?: boolean;
}

// Coins as big as a hand (0.35 m), turning and bobbing at chest height, each with a glint that keeps
// its size on screen, so it shows from across the garden. One texture and one material for all.
const COIN_LIFT = 0.6; // m: the coin's middle above where it lies
const coinGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.05, 28).rotateX(Math.PI / 2);
const coinMat = new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: 0.85, roughness: 0.25, emissive: '#5a3c00', emissiveIntensity: 0.5 });
const glintMat = new THREE.SpriteMaterial({ map: glintTexture(), color: '#fff4c2', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, sizeAttenuation: false });

/** A soft four-pointed star on a small canvas, for the coins' glint. */
function glintTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.25, 'rgba(255,236,170,0.55)');
  glow.addColorStop(1, 'rgba(255,220,120,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [w, h] of [[3, 30], [30, 3]]) g.fillRect(32 - w / 2, 32 - h / 2, w, h); // the star's rays
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const REACH = { hide: 2.0, tag: 1.6 }; // a little less than the server allows: network delay

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class Games {
  view: ModeView = { kind: 'free' };
  me = '';
  /** Playing as a guest: the end screen says an account keeps the score (only accounts are on the board). */
  guest = false;
  readonly group = new THREE.Group();
  /** Send a message to the server */
  onSend: (msg: Record<string, unknown>) => void = () => {};
  /** Zombies: a new wave began (its number, how many come, how many big ones are in it): the banner. */
  onWave: (z: ZombiesView) => void = () => {};
  /** A wave was beaten: its number, how many of its zombies were yours, and whether everyone standing is whole again. */
  onBeaten: (wave: number, mine: number, whole: boolean) => void = () => {};
  /** Your zombies beaten when this wave began */
  private mineBefore = 0;
  private readonly clock = new GameClock();
  private zend = document.getElementById('zend')!;
  private zexplore = document.getElementById('zexplore')!;
  private zendKey = '';
  private coins = new Map<number, THREE.Mesh>();
  /** Coins asked for, and when (performance.now()) */
  private asked = new Map<number, number>();
  private bar = document.getElementById('modebar')!;
  private blind = document.getElementById('blindfold')!;
  private spin = 0;
  /** Playing in Explore (no weapon): out of the teams game's fight (see setExploring) */
  private exploring = false;

  /** Steal the flag's bar and flags on screen (ui/flagHud.ts), set by main.ts */
  flagHud: FlagHud | null = null;

  constructor() {
    // The teams are the host's alone (Yoshi, 17 Nov 2026: "team switches should only be done by the admin"): the menu
    // shows them, its buttons switch nothing (the server refuses a switch too, server/modes.mjs choose).
    document.querySelectorAll<HTMLButtonElement>('#team-choice [data-team]').forEach((b) => (b.disabled = true));
    onLang(() => this.showTeams()); // the bar and the blindfold follow each frame
  }

  set(view: ModeView): void {
    const before = this.view;
    this.view = view ?? { kind: 'free' };
    // Zombies: a wave that just began gets its banner.
    const z = this.view.zombies;
    if (this.view.kind === 'zombies' && this.view.phase === 'wave' && z && (before.kind !== 'zombies' || (before.zombies?.wave ?? 0) !== z.wave)) {
      this.mineBefore = this.mineOf(z);
      this.onWave(z);
    }
    // The wave this page fought in is beaten (not one it only heard of on joining).
    if (this.view.kind === 'zombies' && this.view.phase === 'break' && z && before.kind === 'zombies' && before.phase === 'wave' && before.zombies?.wave === z.wave) {
      this.onBeaten(z.wave, Math.max(0, this.mineOf(z) - this.mineBefore), !!z.sort && z.sort !== 'plain');
    }
    this.clock.set(this.view.ms ?? 0);
    this.setOffline(false); // the server's word on the game, fresh
    const keep = new Set((this.view.coins ?? []).map((c) => c.i));
    for (const [i, mesh] of this.coins) {
      if (keep.has(i)) continue;
      mesh.removeFromParent();
      this.coins.delete(i);
    }
    for (const c of this.view.coins ?? []) {
      if (this.coins.has(c.i)) continue;
      const mesh = new THREE.Mesh(coinGeo, coinMat);
      mesh.position.set(c.x, c.y + COIN_LIFT, c.z);
      mesh.userData.ignoreRay = true;
      mesh.userData.y = c.y + COIN_LIFT; // where it bobs around
      const glint = new THREE.Sprite(glintMat);
      glint.position.y = 0.42;
      glint.scale.setScalar(0.05);
      glint.userData.ignoreRay = true;
      mesh.add(glint);
      this.group.add(mesh);
      this.coins.set(c.i, mesh);
    }
    this.asked.clear();
    this.showTeams();
  }

  /**
   * The connection is down (`off`), or back: the bar greys and its clock stops, since the server may
   * have ended the game meanwhile (a restart). The welcome after reconnecting brings the game as it is.
   */
  setOffline(off: boolean): void {
    this.clock.stand('offline', off);
    this.bar.classList.toggle('stale', off);
  }

  /** The host has frozen everyone, or lets go: the game's clock waits, as the server's does. */
  setFrozen(on: boolean): void {
    this.clock.stand('freeze', on);
  }

  /** ms left on the game's clock, for the result screen (ui/results.ts). */
  get left(): number {
    return this.clock.left;
  }

  /** Playing in Explore or not: in the teams game an explorer is told how to take part (the menu's team picker). */
  setExploring(exploring: boolean): void {
    if (exploring === this.exploring) return;
    this.exploring = exploring;
    this.showTeams();
  }

  /** The coins still to find during a hunt, for the maps. */
  coinSpots(): { x: number; y: number; z: number }[] {
    if (this.view.kind !== 'treasure' || this.view.phase !== 'playing') return [];
    return [...this.coins.values()].map((m) => ({ x: m.position.x, y: m.userData.y - COIN_LIFT, z: m.position.z }));
  }

  /** A player's part shown on their figure: "it" in tag, a seeker in hide and seek (also while hiding), else none. */
  roleOf(name: string): 'it' | 'seeker' | null {
    const v = this.view;
    if (v.kind === 'tag' && v.phase === 'playing' && v.it === name) return 'it';
    if (v.kind === 'hide' && v.phase !== 'done' && v.seekers?.includes(name)) return 'seeker';
    return null;
  }

  /** The menu's teams (your own marked; the host sets them), while a team game runs; for an explorer, how to take part. */
  private showTeams(): void {
    const flag = this.view.kind === 'flag';
    const playing = (this.view.kind === 'teams' || flag) && this.view.phase === 'playing';
    document.getElementById('team-pick')!.classList.toggle('hidden', !playing);
    document.getElementById('team-explore')!.classList.toggle('hidden', !playing || !this.exploring);
    if (playing) {
      const teams = Object.values(this.view.teams ?? {});
      // Steal the flag: blue at the church, red at Molenhoek, in the meadow there or at the Sparrenhof (its field). Attack and defend: who defends
      // this round starts at the base, the others in the camp.
      const field = this.view.flag?.field;
      const redAt = field === 'village' ? 'portal.sparrenhof' : field === 'meadow' ? 'portal.meadow' : 'portal.molenhoek';
      const a = this.assault;
      document.querySelectorAll<HTMLButtonElement>('#team-choice [data-team]').forEach((b) => {
        const team = b.dataset.team as Team | FlagTeam;
        const ours = flag === (team === 'blue' || team === 'red');
        b.classList.toggle('hidden', !ours);
        if (!ours) return;
        const n = teams.filter((x) => x === team).length;
        const place = a ? (team === a.def ? t(this.view.flag?.field === 'assaultSparrenhof' ? 'portal.sparrenhof' : 'portal.church') : t('assault.camp'))
          : team === 'house' || team === 'bungalow' ? this.startOf(team) : team === 'blue' ? t('portal.church') : t(redAt);
        b.classList.toggle('selected', this.team === team);
        b.querySelector('span')!.textContent = plural(n, 'games.teamCount.one', 'games.teamCount.other', { n, place });
      });
    }
  }

  /** A side of the teams game by the name it plays under: the evening's (Blue, Red) when the host's teams play it, else its own. */
  sideLabel(side: Team): string {
    const named = this.view.names?.[side];
    return named ? t(named === 'blue' ? 'eteam.blue' : 'eteam.red') : t(TEAM_NAMES[side]);
  }

  /** Where a side of the teams game starts: the house or the bungalow, a place, or the host's own spot near one. */
  private startOf(side: Team): string {
    const s = this.view.open ? this.view.starts?.[side] : null;
    if (!s) return t(side === 'house' ? 'games.atHouse' : 'games.atBungalow');
    const name = PORTALS.some((p) => p.id === s.place) ? t(`portal.${s.place}` as 'portal.church') : s.place;
    return s.spot ? t('games.nearSpot', { place: name }) : name;
  }

  /** The teams game being played (not once its result shows): on the open map, as Steal the flag (server/game.mjs fenced). */
  get teamsOn(): boolean {
    return this.view.kind === 'teams' && this.view.phase === 'playing';
  }

  /** A game is on (not just its result showing). */
  get active(): boolean {
    return this.view.kind !== 'free';
  }

  /**
   * A game in the house is being played (any of the four; not once its result shows): everyone stays
   * near the two houses (shared/bounds.json `party`) and nobody travels. The server holds to it too.
   * The teams game too, for its no trip and no portal; its edge is the open map and it flies (teamsOn, main.ts).
   */
  get fenced(): boolean {
    return this.active && this.view.phase !== 'done' && !this.flagOn; // Steal the flag: its field is the edge (main.ts)
  }

  /** A party game is on: no fighting (the teams game is a fight, and Zombies one against the zombies). */
  get peaceful(): boolean {
    return this.active && this.view.kind !== 'teams' && this.view.kind !== 'zombies' && this.view.kind !== 'flag';
  }

  /** Steal the flag is played (not once its result shows). */
  get flagOn(): boolean {
    return this.view.kind === 'flag' && this.view.phase !== 'done' && !!this.view.flag;
  }

  /** Attack and defend being played (server/assault.mjs: a flag game with its own part), or null. */
  get assault(): AssaultView | null {
    return this.flagOn ? this.view.flag?.assault ?? null : null;
  }

  /** Attack and defend: you defend this round, and may take, carry and place the defenders' traps (as in Zombies). */
  get traps(): boolean {
    const a = this.assault;
    return !!a && this.team === a.def;
  }

  /** You carry a flag in Steal the flag: no portal, trip from the chat or helicopter seat (the server refuses them too). */
  get carrying(): boolean {
    const f = this.flagOn ? this.view.flag : undefined;
    return !!f && (f.flags.blue.by === this.me || f.flags.red.by === this.me);
  }

  /** Steal the flag refuses you a helicopter seat while you carry a flag (each team has a machine by its base). */
  get flagNoHeli(): boolean {
    return this.flagOn && this.carrying;
  }

  /** The Zombies game is played (not once its end screen shows): no cars, horses or flying, the houses shut. */
  get zombies(): boolean {
    return this.view.kind === 'zombies' && this.view.phase !== 'done';
  }

  /** The clowns and strongmen stand aside (hidden) during the Zombies game, its end screen too. */
  get standAside(): boolean {
    return this.view.kind === 'zombies';
  }

  /** Zombies: down, waiting for the wave to be beaten. */
  isDown(name: string): boolean {
    return this.zombies && !!this.view.zombies?.down.includes(name);
  }

  /** Your team in the teams game, or in Steal the flag. */
  get team(): Team | FlagTeam | null {
    return this.view.kind === 'teams' || this.view.kind === 'flag' ? this.view.teams?.[this.me] ?? null : null;
  }

  /** The match between teams as it stands for you (ui/matchCalls.ts), or null: no such game, watching, or in neither team. */
  match(): MatchNow | null {
    const v = this.view;
    const team = this.team;
    if ((v.kind !== 'teams' && v.kind !== 'flag') || !team) return null;
    const a = v.flag?.assault;
    const other = Object.keys(v.score ?? {}).find((k) => k !== team);
    return {
      kind: v.kind, round: a ? String(a.round) : '', playing: v.phase === 'playing' && (!a || a.phase === 'live') && !v.flag?.sudden,
      left: this.clock.left,
      mine: v.score?.[team] ?? 0, theirs: other ? v.score?.[other] ?? 0 : 0, goal: v.kind === 'teams' ? v.goal ?? null : null,
    };
  }

  /** Your zombies beaten in this game (alone the one name there is). */
  private mineOf(z: ZombiesView): number {
    return z.beaten[this.me] ?? (this.me ? 0 : Object.values(z.beaten)[0] ?? 0);
  }

  /** On your team: not to be shot. */
  friend(name: string): boolean {
    return !!this.team && this.view.teams?.[name] === this.team;
  }

  /** Hardcore rules in a game of two teams (shared/hardcore.mjs): hits on your own side count, no names, no opponents on the maps. */
  get hardcore(): boolean {
    return this.view.hardcore === true && (this.view.kind === 'teams' || this.view.kind === 'flag');
  }

  /** What you shoot does nothing to them: on your team, unless hits on your own side count (never on its guards). As server/modes.mjs spares. */
  spares(name: string): boolean {
    return this.friend(name) && !(this.hardcore && !isGuard(name));
  }

  /** Whether the maps show this player: under hardcore rules your own side alone. */
  onMap(name: string): boolean {
    return !this.hardcore || this.friend(name);
  }

  get seeker(): boolean {
    return this.view.kind === 'hide' && !!this.view.seekers?.includes(this.me);
  }

  /** The seeker, eyes shut while the others hide: no moving, no looking. */
  get blindfolded(): boolean {
    return this.seeker && this.view.phase === 'hiding';
  }

  /** In hide and seek names over heads and dots on the map would give the hiders away. */
  get hideOthers(): boolean {
    return this.view.kind === 'hide' && this.view.phase !== 'done';
  }

  /** The player you could tag now (nearest within reach), if you may tag. */
  target(names: string[], at: (name: string) => THREE.Vector3 | null, x: number, feet: number, z: number): string | null {
    const v = this.view;
    let reach = 0;
    let who = names.filter((n) => n !== this.me);
    if (v.kind === 'hide' && v.phase === 'seeking' && this.seeker) {
      reach = REACH.hide;
      who = who.filter((n) => !v.seekers?.includes(n));
    } else if (v.kind === 'tag' && v.phase === 'playing' && v.it === this.me) reach = REACH.tag;
    if (!reach) return null;
    let best: string | null = null;
    let bestD = reach;
    for (const n of who) {
      const p = at(n);
      if (!p || Math.abs(p.y - feet) > 1.4) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) [best, bestD] = [n, d];
    }
    return best;
  }

  tag(name: string): void {
    this.onSend({ t: 'tag', target: name });
  }

  /** Every frame: the clock and your role at the top, the eyes shut, the coins turning and picked up. `use`: the key or button that tags, for the way you play. */
  update(dt: number, x: number, feet: number, z: number, use = 'E'): void {
    const v = this.view;
    const left = this.clock.left;
    this.spin += dt * 2.4;
    glintMat.opacity = 0.55 + 0.45 * Math.sin(this.spin * 2.2); // the glints twinkle together
    for (const [i, mesh] of this.coins) {
      mesh.rotation.y = this.spin;
      mesh.position.y = mesh.userData.y + Math.sin(this.spin * 1.5 + i) * 0.08;
      if (v.kind === 'treasure' && v.phase === 'playing' && performance.now() - (this.asked.get(i) ?? -Infinity) > 500) {
        const c = mesh.position;
        if (Math.hypot(c.x - x, c.z - z) < 1.1 && Math.abs(mesh.userData.y - COIN_LIFT - feet) < 1.5) {
          // The server answers a yes by sending the coins left, and a no not at all: it may still have
          // you a step behind (running, jumping down). So again every half second while you stand on it.
          this.asked.set(i, performance.now());
          this.onSend({ t: 'coin', i });
        }
      }
    }
    this.blind.classList.toggle('show', this.blindfolded);
    if (this.blindfolded) {
      const text = t('games.blind', { n: Math.ceil(Math.max(0, left) / 1000) });
      if (this.blind.textContent !== text) this.blind.textContent = text;
    }
    this.bar.classList.toggle('show', this.active);
    this.bar.classList.toggle('prepare', v.kind === 'zombies' && v.phase === 'break');
    this.bar.classList.toggle('imminent', v.kind === 'zombies' && v.phase === 'break' && left > 0 && left <= 3000);
    // Zombies: an explorer is told how to join in (one tap on Paintball or Action), and the end screen.
    this.zexplore.classList.toggle('show', this.zombies && this.exploring);
    this.showEnd();
    if (!this.active) return;
    const titleKey = v.kind === 'flag' && v.flag?.assault ? 'game.assault' : v.kind === 'teams' && v.open ? 'game.teamvteam' : TITLES[v.kind];
    const title = titleKey ? t(titleKey) : v.title ?? '';
    let text = `${title} · ${clock(left)} · `;
    if (v.phase === 'done') text = `${title} · ${serverText(v.resultCode, v.resultArgs, v.result ?? '')}`;
    else if (v.kind === 'zombies') {
      const z = v.zombies;
      if (!z) text = title;
      else if (z.reconnecting) text = `${title} · ${t('z.reconnecting', { n: Math.max(1, z.wave) })}`;
      else if (v.phase === 'break') text = `${title} · ${z.wave ? t('z.barBreak', { n: z.wave, time: clock(left) }) : t('z.barFirst', { time: clock(left) })} · ${t('tactics.prepare', { n: (z.items ?? []).length })}`;
      else text = `${title} · ${t('z.barWave', { n: z.wave, left: z.left, standing: z.standing, fighters: z.fighters })}`;
    } else if (v.kind === 'hide') {
      const seekers = v.seekers ?? [];
      if (v.phase === 'hiding') text += this.seeker ? t('games.youSeekHide') : plural(seekers.length, 'games.hide.one', 'games.hide.other', { names: listOf(seekers) });
      else text += this.seeker ? t('games.youSeek', { use }) : t('games.stayHidden');
    } else if (v.kind === 'flag') {
      text = this.flagHud?.bar(title, left, v.score, v.flag, this.team === 'blue' || this.team === 'red' ? this.team : null) ?? title;
    } else if (v.kind === 'teams') {
      const s = v.score ?? { house: 0, bungalow: 0 };
      text += t('games.teamsLine', { ta: this.sideLabel('house'), tb: this.sideLabel('bungalow'), h: s.house, b: s.bungalow, goal: v.goal ?? '', team: this.team === 'house' || this.team === 'bungalow' ? this.sideLabel(this.team) : '–' });
    } else if (v.kind === 'tag') {
      const mine = Math.round(v.times?.[this.me] ?? 0);
      text += v.it === this.me ? t('games.youreIt', { n: mine, use }) : t('games.isIt', { name: v.it ?? '', n: mine });
    } else {
      const counts = v.counts ?? {};
      const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      text += t('games.coins', { n: v.coins?.length ?? 0, mine: counts[this.me] ?? 0 }) + (best && best[1] > 0 ? t('games.best', { name: best[0], n: best[1] }) : '');
    }
    if (v.kind === 'zombies' && v.zombies?.custom) text += ` · ${t('z.custom')}`;
    if (this.bar.textContent !== text) this.bar.textContent = text;
  }

  /**
   * The Zombies game's end screen, while its result shows: the wave reached, each player's zombies
   * beaten (most first) and the best wave ever. Drawn again only when something in it changes.
   */
  private showEnd(): void {
    const v = this.view;
    const z = v.zombies;
    const on = v.kind === 'zombies' && v.phase === 'done' && !!z;
    this.zend.classList.toggle('hidden', !on);
    document.body.classList.toggle('zend-on', on); // the death screen steps aside for it (style.css)
    if (!on || !z) {
      this.zendKey = '';
      return;
    }
    // A guest's good run waits on the server for an account made now (src/ui/keepRun.ts): asked once per end screen.
    if (!this.zendKey && this.guest && !z.custom) void keepRun.check();
    const key = JSON.stringify([z, lang(), paintball.on, this.me, this.guest, keepRun.waiting]);
    if (key === this.zendKey) return;
    this.zendKey = key;
    document.getElementById('zend-title')!.textContent = t('z.endTitle', { n: z.wave });
    document.getElementById('zend-sub')!.textContent = t(paintball.on ? 'z.endSubPaint' : 'z.endSub');
    const head = document.createElement('tr');
    // Together also how often each went down and helped someone up.
    const team = Object.keys(z.beaten).length > 1;
    const cols = [
      'combat.player' as const, paintball.on ? 'z.colPaint' as const : 'z.col' as const,
      ...(team ? [paintball.on ? 'z.colDownsPaint' as const : 'z.colDowns' as const, 'z.colHelps' as const] : []),
    ];
    for (const [i, k] of cols.entries()) {
      const th = document.createElement('th');
      if (i) th.className = 'num';
      th.textContent = t(k);
      head.append(th);
    }
    const rows = Object.entries(z.beaten).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => {
      const tr = document.createElement('tr');
      if (name === this.me) tr.className = 'me';
      const a = document.createElement('td');
      a.textContent = name; // a player's name: text, never HTML
      const b = document.createElement('td');
      b.className = 'num';
      b.textContent = String(n);
      tr.append(a, b);
      if (team) {
        for (const list of [z.downs, z.helps]) {
          const c = document.createElement('td');
          c.className = 'num';
          c.textContent = String(list?.[name] ?? 0);
          tr.append(c);
        }
      }
      return tr;
    });
    document.getElementById('zend-table')!.replaceChildren(head, ...rows);
    const best = z.best;
    document.getElementById('zend-best')!.textContent = z.record ? t('z.record', { n: z.wave }) : best ? t('z.best', { n: best.wave, names: listOf(best.names.slice(0, 6)) }) : '';
    const keep = document.getElementById('zend-keep')!;
    keep.textContent = t(keepRun.waiting ? 'z.keepRun' : 'z.keepScore');
    keep.classList.toggle('hidden', !this.guest || !!z.custom);
  }
}
