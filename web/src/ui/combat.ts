import type { MatchCall } from './matchCalls';
import type { Score } from '../net/client';
import { hardness } from '../blows';
import { anyPaint, onPaintball, paintball } from '../paintball';
import { sound } from '../sound';
import { onLang, playerName, t } from '../i18n';
import { LOOT } from '../../shared/loot.mjs';

/**
 * Multiplayer fighting on screen: health, red flash when hit, hit marker,
 * kill feed, death screen with respawn countdown, round banner and the
 * scoreboard (hold Tab or the touchpad). The server decides; this shows it.
 * In paintball (paintball.ts) it says it the friendly way: tagged, not
 * killed, a splash of paint at the edge of the screen instead of red, and
 * the health bar in paint (style.css colours it by the page's `paintball`).
 */

const RESPAWN_S = 3;
const FEED_S = 6;
const $ = (id: string) => document.getElementById(id)!;

function span(text: string, cls = '', color = ''): HTMLSpanElement {
  const s = document.createElement('span');
  s.textContent = text;
  if (cls) s.className = cls;
  if (color) s.style.color = color;
  return s;
}

/**
 * The scoreboard's rows that fit on the screen (no ceiling on the players: a LAN night of 60 ran off it): the best ones,
 * your own row if it is further down, then how many more. Each row is about 33 px high, the title and goal 130 px. On a
 * touch screen everyone: its scoreboard scrolls with a finger (style.css body.touch #scoreboard).
 */
function fitRows(rows: HTMLTableRowElement[], cols: number): HTMLTableRowElement[] {
  const fit = Math.max(8, Math.floor((innerHeight - 180) / 33));
  if (rows.length <= fit || document.body.classList.contains('touch')) return rows;
  const mine = rows.findIndex((r) => r.classList.contains('me'));
  const top = rows.slice(0, mine >= fit - 1 ? fit - 2 : fit - 1);
  const more = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = cols;
  td.className = 'exploring';
  td.textContent = t('online.more', { n: rows.length - top.length - (mine >= top.length ? 1 : 0) });
  more.append(td);
  return mine >= top.length ? [...top, rows[mine], more] : [...top, more];
}

export class Combat {
  hp = 100;
  /** A whole health in this game: less under hardcore rules (setWhole) */
  private whole = 100;
  /** What hearts gave on top of a whole health (shared/hearts.mjs): it goes first, a second part of the bar in its own colour */
  extra = 0;
  /** A vest's armour points left (Zombies) */
  armor = 0;
  alive = true;
  me = '';
  private limit = 10;
  private teams: { goal: number; score: { house: number; bungalow: number }; names: { house: string; bungalow: string } } | null = null;
  private scores: Score[] = [];
  private active = false;
  private held = false;
  private roundLeft = 0;
  private respawnLeft = 0;
  private flash = 0;
  /** s the health bar still shakes: a fall took some of it */
  private jolt = 0;
  /** s it still glows: a heart filled it */
  private filled = 0;
  private marker = 0;
  private dirTime = 0;
  private feed: { el: HTMLElement; left: number }[] = [];
  /** Who beat you, by the name shown; none: a fall did */
  private killer = '';
  private how: 'own' | 'ricochet' | '' = '';
  private winner = '';
  /** Down in the Zombies game: back once the wave is beaten, not after a countdown (its line, or null) */
  waiting: (() => string) | null = null;
  /** You lost health (a shot, a blast, a bite, a fall), `hard` 0..1 (blows.ts hardness): main.ts has your figure flinch and the view knocked */
  onDamage: ((hard: number) => void) | null = null;
  /** The Zombies game for the scoreboard: the wave, everyone's zombies beaten and times down, who is down now; null outside it */
  private zombies: { wave: number; beaten: Record<string, number>; downs: Record<string, number>; down: string[]; best: number | null } | null = null;

  constructor() {
    // Another language: the death screen's and the banner's titles and the scoreboard (the lines under them follow each frame).
    onLang(() => {
      this.drawTitles();
      this.drawBoard();
      for (const tag of document.querySelectorAll('#killfeed .hs')) tag.textContent = t(paintball.on ? 'paint.bullseyeTag' : 'combat.headshotTag');
    });
    onPaintball(() => {
      this.drawTitles();
      this.drawBoard();
    });
  }

  private drawTitles(): void {
    $('death-title').textContent = this.killer ? t(paintball.on ? 'paint.taggedBy' : this.how === 'own' ? 'combat.killedByOwn' : 'combat.killedBy', { name: this.killer }) : t(this.how === 'ricochet' ? 'combat.youRicochet' : 'combat.youFell');
    $('banner-title').textContent = this.winner === this.me ? t('combat.youWin') : t('combat.wins', { name: this.winner });
  }

  /** Alone in free play your health shows too once it isn't whole: whether you play with it now (main.ts) */
  counts: () => boolean = () => false;

  /** Health and the death screen show while you carry a weapon in multiplayer. */
  setActive(on: boolean): void {
    this.active = on;
    this.drawHealth();
  }

  reset(scores: Score[], limit: number, round: { winner: string; ms: number } | null): void {
    this.limit = limit;
    this.respawned();
    this.setScores(scores);
    if (round) this.round(round.winner, round.ms);
    else this.endRound();
  }

  setScores(list: Score[]): void {
    this.scores = list;
    this.drawBoard();
  }

  hurt(hp: number, extra = 0): void {
    const hard = hardness(this.hp + this.extra - hp - extra); // how hard it feels, by what it took
    this.hp = hp;
    this.extra = extra;
    if (!hard) {
      this.drawHealth();
      return;
    }
    this.flash = Math.max(this.flash, 0.3 + 0.7 * hard);
    this.onDamage?.(hard);
    this.drawHealth();
    if (paintball.on) {
      document.body.style.setProperty('--paint', anyPaint()); // each hit its own colour at the edge of the screen
      this.splat();
    } else {
      this.tone(135 - 45 * hard, 0.1 + 0.08 * hard, 0.2 + 0.25 * hard, 'sine');
      this.thud(hard);
    }
  }

  /**
   * A fall took some of it (shared/falls.mjs): the bar drops and shakes. Nothing red over the picture and no flinch: nobody
   * hit you, and the view, the dust and your breath have said it by then (main.ts fell).
   */
  fell(hp: number, extra = 0): void {
    if (hp + extra < this.hp + this.extra) this.jolt = 0.4;
    this.hp = Math.max(0, hp);
    this.extra = extra;
    this.drawHealth();
  }

  /** A heart (shared/hearts.mjs): the bar fills, and past a whole health its second part. */
  healed(hp: number, extra: number): void {
    this.hp = hp;
    this.extra = extra;
    this.filled = 0.7;
    this.drawHealth();
  }

  /** You're out: `killer`, by the name shown; '' a fall. `how`, under hardcore rules: by one of your own side, or your own shot at it came back. */
  died(killer: string, head: boolean, how: 'own' | 'ricochet' | '' = ''): void {
    this.alive = false;
    this.hp = this.extra = 0;
    this.how = how;
    this.flash = killer || how ? 1 : 0;
    this.respawnLeft = this.respawnSeconds;
    this.killer = killer;
    this.drawTitles();
    $('death').dataset.head = head ? '1' : '';
    $('death').classList.remove('hidden');
    this.drawHealth();
    if (paintball.on) this.tone(620, 0.45, 0.3, 'sine', 210); // a cartoon "aww" sliding down
    else this.tone(70, 0.4, 0.5, 'triangle');
  }

  /** Back up: after a respawn at full health, or helped up by a teammate with `hp` (Zombies). */
  respawned(hp = this.whole): void {
    this.alive = true;
    this.hp = hp;
    this.extra = 0;
    this.respawnLeft = 0;
    $('death').classList.add('hidden');
    this.drawHealth();
  }

  /** What a whole health is in the game being played: the bar is full with it. More than that is never yours. */
  setWhole(whole: number): void {
    if (whole === this.whole) return;
    this.whole = whole;
    this.hp = Math.min(this.hp, whole);
    this.drawHealth();
  }

  /**
   * A line in the kill feed, top right. In paintball it reads "X tagged Y" for a player and
   * "X splattered a strongman" for the game's own figures, with the weapon after it. `own`: one of their own side.
   */
  kill(killer: string, victim: string, head: boolean, weapon = '', own = false): void {
    const color = (n: string) => this.scores.find((s) => s.name === n || playerName(s.name) === n)?.color ?? ''; // a guard's name comes in the page's language
    victim = playerName(victim);
    const line = document.createElement('div');
    line.className = 'kf';
    if (killer === this.me || victim === this.me) line.classList.add('me');
    if (paintball.on) {
      const you = victim === t('char.you'); // alone, a strongman tagged you
      const figure = [t('char.strongman'), t('char.clown'), t('char.cat'), t('char.zombie'), t('char.bigZombie')].includes(victim);
      line.append(span(killer, '', color(killer)), span(` ${t(figure ? 'paint.splattered' : 'paint.tagged')} `, 'arrow'), span(you ? t('paint.you') : victim, '', color(victim)));
      if (weapon) line.append(span(` · ${weapon}`, 'arrow'));
    } else line.append(span(killer, '', color(killer)), span(weapon ? ` ${weapon} ` : ' ▸ ', 'arrow'), span(victim, '', color(victim)));
    if (own) line.append(span(t('combat.ownTag'), 'own'));
    else if (head) line.append(span(t(paintball.on ? 'paint.bullseyeTag' : 'combat.headshotTag'), 'hs'));
    this.addLine(line, killer === this.me && !own);
    if (own && killer === this.me) this.ownSide();
  }

  /** Somebody's shot at their own side came back to them (hardcore rules, server/modes.mjs turned): nobody's kill. */
  ricochet(victim: string): void {
    const mine = !victim || victim === this.me;
    const line = document.createElement('div');
    line.className = mine ? 'kf me' : 'kf';
    line.append(span(mine ? t('combat.youRicochet') : t('combat.ricochet', { name: playerName(victim) })));
    this.addLine(line, false);
  }

  /** You hit one of your own side, under hardcore rules: no ding, a dull note and the mark in amber. */
  ownSide(): void {
    this.marker = 0.45;
    $('hitmarker').classList.remove('kill');
    $('hitmarker').classList.add('own');
    this.tone(196, 0.09, 0.22, 'square');
    setTimeout(() => this.tone(147, 0.14, 0.2, 'square'), 90);
  }

  /**
   * The Zombies game: a zombie beaten, in plain words, "Robin beat a zombie · Rifle" ("You beat ..."
   * for your own, `by` empty alone); in paintball "splattered", with the paint gun's name.
   */
  zombie(by: string, zombie: string, weapon = ''): void {
    const mine = !by || by === this.me;
    const line = document.createElement('div');
    line.className = mine ? 'kf me' : 'kf';
    const color = this.scores.find((s) => s.name === by)?.color ?? '';
    line.append(span(mine ? t('char.you') : by, '', mine ? '' : color), span(` ${t(paintball.on ? 'paint.splattered' : 'z.feedBeat')} `, 'arrow'), span(zombie));
    if (weapon) line.append(span(` · ${weapon}`, 'arrow'));
    this.addLine(line, mine);
  }

  /** The Zombies game: one sniper's bullet beat two zombies, "Robin · Double!" ("You · Double!"; the same in paintball). */
  double(by: string): void {
    const mine = !by || by === this.me;
    const line = document.createElement('div');
    line.className = mine ? 'kf me' : 'kf';
    const color = this.scores.find((s) => s.name === by)?.color ?? '';
    line.append(span(mine ? t('char.you') : by, '', mine ? '' : color), span(' · ', 'arrow'), span(t('z.double'), 'hs'));
    this.addLine(line, mine);
  }

  /** The Zombies game: a zombie caught a player, "A zombie caught Robin" ("... caught you"); in paintball "tagged". */
  caught(victim: string, zombie: string): void {
    const mine = !victim || victim === this.me;
    const line = document.createElement('div');
    line.className = mine ? 'kf me' : 'kf';
    const color = this.scores.find((s) => s.name === victim)?.color ?? '';
    line.append(span(zombie.charAt(0).toUpperCase() + zombie.slice(1)), span(` ${t(paintball.on ? 'paint.tagged' : 'z.feedCaught')} `, 'arrow'), span(mine ? t('paint.you') : victim, '', mine ? '' : color));
    this.addLine(line, false);
  }

  /** Someone fell from too high: nobody's kill, so a line without a second name (`victim` '' or your own: you). */
  tumbled(victim: string): void {
    const mine = !victim || victim === this.me;
    const line = document.createElement('div');
    line.className = mine ? 'kf me' : 'kf';
    line.append(span(mine ? t('combat.youFell') : t('combat.fell', { name: playerName(victim) })));
    this.addLine(line, false);
  }

  /** An assist of yours (server/wounds.mjs): a line of your own in the feed, a lighter ding than for a kill. */
  assist(victim: string, points: number): void {
    const line = document.createElement('div');
    line.className = 'kf me';
    line.append(span(t('combat.assist', { name: playerName(victim) })), span(` +${points}`, 'arrow'));
    this.addLine(line, false);
    this.tone(880, 0.07, 0.16, 'sine', 880);
  }

  /** What the match calls out (ui/matchCalls.ts), in a few soft notes. */
  matchCall(call: MatchCall): void {
    const notes = { lead: [523, 784], lost: [523, 392], level: [523, 523], nearly: [659, 784, 1047], nearlyThem: [587, 440, 440], minute: [784, 784], tick: [1047] }[call];
    notes.forEach((f, i) => setTimeout(() => this.tone(f, call === 'tick' ? 0.05 : 0.2, call === 'tick' ? 0.1 : 0.15, 'triangle', f), i * 150));
  }

  /** A line into the kill feed (at most five, each fading after FEED_S); your own kill marks the crosshair and dings. */
  private addLine(line: HTMLElement, mine: boolean): void {
    $('killfeed').append(line);
    this.feed.push({ el: line, left: FEED_S });
    if (this.feed.length > 5) this.feed.shift()?.el.remove();
    if (mine) {
      this.hitMarker(true);
      this.tone(880, 0.07, 0.25, 'sine');
      setTimeout(() => this.tone(1320, 0.1, 0.25, 'sine'), 80);
    }
  }

  /** The Zombies game for the scoreboard (Tab): zombies beaten and times down instead of kills and deaths; null outside it. */
  setZombies(z: { wave: number; beaten: Record<string, number>; downs?: Record<string, number>; down: string[]; best: { wave: number } | null } | null): void {
    this.zombies = z ? { wave: z.wave, beaten: z.beaten, downs: z.downs ?? {}, down: z.down, best: z.best?.wave ?? null } : null;
    this.drawBoard();
  }

  /** A wave beaten: three soft notes up. */
  waveBeaten(): void {
    [659, 831, 988].forEach((f, i) => setTimeout(() => this.tone(f, i === 2 ? 0.5 : 0.22, 0.16, 'triangle', f), i * 120));
  }

  /** Red arc around the crosshair pointing to where a hit came from (radians, 0 = ahead, positive = left). */
  hitFrom(angle: number): void {
    const el = $('hitdir');
    el.style.transform = `translate(-50%, -50%) rotate(${-angle}rad)`;
    this.dirTime = 1.2;
  }

  /** The X around the crosshair: white for a hit, red for a kill. */
  /** `head`: a hit on the head sounds higher, twice. */
  hitMarker(kill = false, head = false): void {
    this.marker = kill ? 0.45 : head ? 0.3 : 0.2;
    $('hitmarker').classList.toggle('kill', kill);
    $('hitmarker').classList.remove('own');
    if (kill) return;
    this.tone(head ? 2500 : 1900, 0.03, 0.15, 'square');
    if (head) setTimeout(() => this.tone(3300, 0.04, 0.13, 'square'), 55);
  }

  round(winner: string, ms: number): void {
    this.roundLeft = ms / 1000;
    this.winner = winner;
    this.drawTitles();
    $('banner').classList.remove('hidden');
  }

  endRound(): void {
    this.roundLeft = 0;
    $('banner').classList.add('hidden');
  }

  showBoard(held: boolean): void {
    this.held = held;
  }

  tick(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.jolt = Math.max(0, this.jolt - dt);
    $('health').classList.toggle('taking-hit', this.flash > .2 && this.alive);
    $('health').classList.toggle('jolted', this.jolt > 0);
    this.filled = Math.max(0, this.filled - dt);
    $('health').classList.toggle('filled', this.filled > 0);
    $('damage').style.opacity = String(this.alive || !this.killer ? this.flash : Math.max(0.55, this.flash));
    this.dirTime = Math.max(0, this.dirTime - dt);
    $('hitdir').style.opacity = String(Math.min(1, this.dirTime));
    this.marker = Math.max(0, this.marker - dt);
    $('hitmarker').style.opacity = String(Math.min(1, this.marker * 8));

    if (!this.alive) {
      this.respawnLeft = Math.max(0, this.respawnLeft - dt);
      const head = $('death').dataset.head ? t(paintball.on ? 'paint.bullseye' : 'combat.headshot') : '';
      const n = Math.ceil(this.respawnLeft);
      const text = this.waiting ? this.waiting() : head + (this.roundLeft > 0 ? t('combat.nextRound') : this.respawnLeft > 0 ? t(paintball.on ? 'paint.backIn' : 'combat.backIn', { n }) : t('combat.respawning'));
      if ($('death-sub').textContent !== text) $('death-sub').textContent = text;
    }
    if (this.roundLeft > 0) {
      this.roundLeft = Math.max(0, this.roundLeft - dt);
      const text = t('combat.newRoundIn', { n: Math.ceil(this.roundLeft) });
      if ($('banner-sub').textContent !== text) $('banner-sub').textContent = text;
    }
    for (const f of this.feed) {
      f.left -= dt;
      f.el.classList.toggle('old', f.left < 0);
    }
    while (this.feed.length && this.feed[0].left < -1) this.feed.shift()?.el.remove();
    $('scoreboard').classList.toggle('hidden', !(this.scores.length && (this.held || this.roundLeft > 0)));
  }

  private drawHealth(): void {
    const box = $('health');
    box.classList.toggle('hidden', !this.active && !((this.hp < this.whole || this.extra > 0) && this.counts()));
    box.classList.toggle('low', this.hp <= 0.34 * this.whole);
    const all = this.hp + this.extra;
    $('hp-value').textContent = this.armor > 0 ? `${all} +${this.armor}` : String(all);
    $('hp-fill').style.width = $('hp-lost').style.width = `${(this.hp / this.whole) * 100}%`;
    $('hp-extra').style.width = `${this.extra}%`;
    $('hp-armor').style.width = `${Math.min(100, (this.armor / LOOT.armor) * 100)}%`;
  }

  /** Armour points of a vest (Zombies): "+50" after your health, and a thin blue bar over it, full with a whole vest. */
  setArmor(n: number): void {
    if (n === this.armor) return;
    this.armor = n;
    this.drawHealth();
  }

  /** The teams game (its goal, the teams' score and the names they play under) for the scoreboard's heading, or null outside it. */
  setTeams(teams: { goal: number; score: { house: number; bungalow: number }; names: { house: string; bungalow: string } } | null): void {
    this.teams = teams;
    this.drawBoard();
  }

  /** Seconds down before coming back (the death screen's countdown): Steal the flag waits 5 (server/flags.mjs). */
  respawnSeconds = RESPAWN_S;
  private flag: { b: number; r: number } | null = null;

  /** Steal the flag's captures for the scoreboard's heading, or null outside it. */
  setFlag(score: { b: number; r: number } | null): void {
    this.flag = score;
    this.drawBoard();
  }

  private calm = false;
  /** Free play on a hosted evening (server/host.mjs calm): no round of "first to 10", so the heading names none. */
  setCalm(calm: boolean): void {
    if (calm === this.calm) return;
    this.calm = calm;
    this.drawBoard();
  }

  private drawBoard(): void {
    if (this.zombies) return this.drawZombies(this.zombies);
    const tm = this.teams;
    $('score-goal').textContent = this.flag ? t('flag.boardGoal', this.flag) : tm
      ? t(paintball.on ? 'paint.teamsGoal' : 'combat.teamsGoal', { n: tm.goal, h: tm.score.house, b: tm.score.bungalow, ta: tm.names.house, tb: tm.names.bungalow })
      : this.calm ? t('combat.calmGoal')
      : t(paintball.on ? 'paint.goal' : 'combat.goal', { n: this.limit });
    const head = document.createElement('tr');
    const titles = paintball.on ? (['combat.player', 'paint.tags', 'combat.assists', 'paint.taggedCol', 'combat.points'] as const) : (['combat.player', 'combat.kills', 'combat.assists', 'combat.deaths', 'combat.points'] as const);
    for (const h of titles) {
      const th = document.createElement('th');
      th.textContent = t(h);
      head.append(th);
    }
    const rows = [...this.scores]
      .sort((a, b) => b.points - a.points || b.kills - a.kills || a.deaths - b.deaths)
      .map((s) => {
        const tr = document.createElement('tr');
        if (s.name === this.me) tr.className = 'me';
        if (!s.alive) tr.classList.add('dead');
        const name = document.createElement('td');
        name.className = 'name';
        name.append(span(playerName(s.name), '', s.color));
        if (!s.armed) name.append(span(t('combat.exploring'), 'exploring'));
        else if (!s.alive) name.append(span(t(paintball.on ? 'paint.out' : 'combat.dead'), 'exploring'));
        const cells = [s.kills, s.assists ?? 0, s.deaths, s.points].map((n) => {
          const td = document.createElement('td');
          td.className = 'num';
          td.textContent = String(n);
          return td;
        });
        tr.append(name, ...cells);
        return tr;
      });
    $('score-table').replaceChildren(head, ...fitRows(rows, 5));
  }

  /** The scoreboard during Zombies: the wave (and the best ever), each player's zombies beaten (most first) and times down; who waits for the wave's end. */
  private drawZombies(z: NonNullable<Combat['zombies']>): void {
    $('score-goal').textContent = z.best ? t('z.boardBest', { n: z.wave, best: z.best }) : t('z.board', { n: z.wave });
    const head = document.createElement('tr');
    for (const h of ['combat.player', paintball.on ? 'z.colPaint' : 'z.col', paintball.on ? 'z.colDownsPaint' : 'z.colDowns'] as const) {
      const th = document.createElement('th');
      th.textContent = t(h);
      head.append(th);
    }
    const down = new Set(z.down);
    const rows = [...this.scores]
      .sort((a, b) => (z.beaten[b.name] ?? 0) - (z.beaten[a.name] ?? 0) || (z.downs[a.name] ?? 0) - (z.downs[b.name] ?? 0))
      .map((s) => {
        const tr = document.createElement('tr');
        if (s.name === this.me) tr.className = 'me';
        if (down.has(s.name)) tr.classList.add('dead');
        const name = document.createElement('td');
        name.className = 'name';
        name.append(span(playerName(s.name), '', s.color));
        if (!s.armed) name.append(span(t('combat.exploring'), 'exploring'));
        else if (down.has(s.name)) name.append(span(t(paintball.on ? 'paint.out' : 'z.down'), 'exploring'));
        const cells = [z.beaten[s.name] ?? 0, z.downs[s.name] ?? 0].map((n) => {
          const td = document.createElement('td');
          td.className = 'num';
          td.textContent = String(n);
          return td;
        });
        tr.append(name, ...cells);
        return tr;
      });
    $('score-table').replaceChildren(head, ...fitRows(rows, 3));
  }

  /** Paintball: hit by paint, a wet splat close by (noise falling in pitch). */
  private splat(): void {
    const ctx = sound.context();
    const out = sound.out();
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.25), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(3000, t);
    low.frequency.exponentialRampToValueAtTime(300, t + 0.25);
    const g = ctx.createGain();
    g.gain.value = 0.45;
    noise.connect(low).connect(g).connect(out);
    noise.start(t);
  }

  /** Hit yourself: a dull knock through your clothes, over the low tone; `hard` 0..1. */
  private thud(hard: number): void {
    const ctx = sound.context();
    const out = sound.out();
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const len = 0.07 + 0.05 * hard;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(1400, t);
    low.frequency.exponentialRampToValueAtTime(220, t + len);
    const g = ctx.createGain();
    g.gain.value = 0.35 + 0.5 * hard;
    noise.connect(low).connect(g).connect(out);
    noise.start(t);
  }

  /** Short sounds made in code: hit tick, kill ding, getting hurt; `to` slides the pitch there. */
  private tone(freq: number, len: number, volume: number, type: OscillatorType, to = freq < 200 ? freq * 0.5 : 0): void {
    const ctx = sound.context();
    const out = sound.out();
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + len + 0.02);
  }
}
