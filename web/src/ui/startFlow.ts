/**
 * The start screen's steps, three that ask and two that follow (Yoshi, 8 Nov 2026: "I first want people to select if they
 * play as guests or if they want to log in. Then they choose solo or multiplayer."):
 *
 * 1. Who are you? Play as a guest, with a name ready (src/ui/guestName.ts; typed over or rolled again), so one press goes
 *    on; or log in right in its card (name, password, the eye), folded to one button for anyone who didn't log in here
 *    before, open and first for who did (Yoshi, 24 Dec 2026: "smooth, uninterrupted, low friction as it's the first
 *    impression"). Making an account and logging in with the phone open the account card (src/ui/account.ts). With a
 *    session already (its cookie), a welcome back in place of the two cards, with Switch account and Log out.
 * 2. Alone or together? A guest ticks "I'm 13 or older" for Together; an account did at sign-up. Together pressed first
 *    asks for the tick, and the tick then goes on by itself.
 * 3. The game: Zombies first (Yoshi: "they should be encouraged to pick a specific game mode, for example,
 *    zombie"), then Paintball, Action and Explore; for Zombies where alone, or a room together (to join, or for an
 *    account to open); then the start buttons (src/ui/menu.ts). Zombies is no weapon mode of its own: it plays with
 *    Action's pistol (Paintball's paint guns when that was the mode) and starts its game once play begins
 *    (src/main.ts startIntent). Only rooms' places and sizes show here, never who opened them.
 * 4. Your character, before the village begins to load (Yoshi, 25 Dec 2026: "maybe let people chose their charachter
 *    before game starts loading?"): after the start button for who has none yet, else with the chip on step 3
 *    (src/ui/lookStep.ts).
 * 5. On a computer: how to play, while the village loads (src/ui/waitStep.ts).
 *
 * Back (or ○ on the controller, src/start.ts) goes one step back. The last visit's choices are remembered in this
 * browser (localStorage briel.start: guest or account, alone or together, the controls; the mode and the place
 * are kept by the menu and src/start.ts), so a returning player goes through with one press per step, or with
 * "Play again as before" in one: first on step 1, and its yellow button. Enter presses what is most likely next, also
 * before anything on the page has the focus.
 *
 * What a player or the server typed goes into the page as text only (textContent).
 */
import { onLang, portalName, t } from '../i18n';
import { api, errorText, type Me, type RoomEntry } from '../net/client';
import { guestName, ownName } from './guestName';
import { keepLogin } from './keepLogin';
import type { ControlMode, PlayMode } from './menu';

export type Step = 1 | 2 | 3 | 4 | 5;
type Who = 'guest' | 'account';
type Mp = 'solo' | 'multi';
interface Last {
  who: Who;
  mp: Mp;
  control: ControlMode;
}
const LAST = 'briel.start';
const START_MODE = 'briel.startMode'; // 'zombies', or the weapon mode last picked here
const SOLO_PLACE = 'briel.zombiesPlace'; // shared with the menu's Play tab (src/main.ts)
const ROOM_PLACE = 'briel.roomPlace';
/** What Zombies picked on the start screen starts: alone at a place, a room to join, one to open, or nothing picked yet. */
export type ZombieStart = { kind: 'solo'; place: string } | { kind: 'room'; id: string; place: string } | { kind: 'open'; place: string } | { kind: 'none' };
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null; // storage blocked
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      // private window: for this visit
    }
  },
};
const CONTROLS: ControlMode[] = ['kbm', 'pad', 'touch'];

export interface FlowHooks {
  /** Who the server knows this browser as (the session cookie), alone too; null without one. */
  session: () => Me | null;
  /** A login on its way: the returned function takes its answer, and says whether it still counts (src/start.ts). */
  begin: () => (account: Me) => boolean;
  /** Log out: the session ends (src/start.ts leave). */
  logout: () => void;
  /** "I'm 13 or older" ticked on this device. */
  ageOk: () => boolean;
  /** Press a start button: play with these controls (src/ui/menu.ts begin). */
  start: (mode: ControlMode, from?: HTMLButtonElement) => void;
  /** Who plays is known: the world may begin to load behind the next steps (src/start.ts headStart). */
  known: () => void;
  /** The message under the steps, or none. */
  say: (text: (() => string) | null) => void;
  /** A new guest joins together (step 2), so step 3 can list the rooms: true once joined (src/start.ts join). */
  join: () => Promise<boolean>;
  /** The weapon mode (src/ui/menu.ts). */
  play: () => PlayMode;
  setPlay: (play: PlayMode) => void;
  /** The character comes after the start button (src/ui/lookStep.ts due): the steps' row counts it in. */
  lookDue: () => boolean;
  /** This step shows, or its texts and what is picked changed (src/ui/lookStep.ts). */
  shown: (step: Step) => void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** On a touch screen a focused field opens the keyboard: the focus goes to buttons only there. */
const coarse = () => matchMedia('(pointer: coarse)').matches;

function loadLast(): Last | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST) ?? 'null') as Partial<Last> | null;
    if (v && (v.who === 'guest' || v.who === 'account') && (v.mp === 'solo' || v.mp === 'multi') && CONTROLS.includes(v.control as ControlMode)) return v as Last;
  } catch {
    // storage blocked or an old value: nothing remembered
  }
  return null;
}

export class StartFlow {
  step: Step = 1;
  /** The step the character was opened from: the start button's, or step 1 ("Play again as before"). */
  private lookFrom: Step = 3;
  /** A controller is in use (src/ui/padStart.ts): each step's focus goes to what a console player most likely picks. */
  padMode = false;
  private panel = $('start-panel');
  /** The rooms' list fetched again every few seconds while it shows */
  private roomsTimer: ReturnType<typeof setInterval> | undefined;
  private sections = [...this.panel.querySelectorAll<HTMLElement>('.step')];
  private back = $<HTMLButtonElement>('step-back');
  private nick = $<HTMLInputElement>('nick');
  private loginForm = $<HTMLFormElement>('login-card');
  private loginName = $<HTMLInputElement>('login-name');
  private loginPass = $<HTMLInputElement>('login-pass');
  private loginGo = $<HTMLButtonElement>('login-go');
  private loginMsg = $('login-msg');
  private loginNote: (() => string) | null = null;
  private busy = false;
  private reveal = false;
  private last = loadLast();
  /** The name the game made up (guestName), until it is typed over. */
  private made = '';
  /** Together was pressed without the age tick: the tick goes on by itself. */
  private wantsMulti = false;
  /** Zombies picked (step 3). */
  private zombiesOn = store.get(START_MODE) === 'zombies';
  /** The Zombies rooms open now (together), and the one picked: an id, 'new' (open one) or none. */
  private rooms: RoomEntry[] = [];
  private roomPick: string | null = null;
  private roomsKey = '';
  private zPlace = $<HTMLSelectElement>('z-place');
  private zOpenPlace = $<HTMLSelectElement>('z-open-place');

  constructor(private hooks: FlowHooks) {
    this.back.addEventListener('click', () => this.goBack());
    // Step 1: a guest goes on with a name; a login is checked here; the welcome back goes on, or ends the session.
    $('guest-go').addEventListener('click', () => this.asGuest());
    this.nick.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      this.asGuest();
    });
    // A name is ready for a new guest; the first click on it selects it, so typing replaces it.
    if (!this.nick.value.trim()) this.rollName();
    this.nick.addEventListener('focus', () => this.nick.value === this.made && this.nick.select());
    $('nick-roll').addEventListener('click', () => this.rollName());
    $('login-open').addEventListener('click', () => this.openLogin());
    this.loginForm.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.login();
    });
    for (const input of [this.loginName, this.loginPass]) {
      input.addEventListener('input', () => {
        input.removeAttribute('aria-invalid');
        if (this.loginNote) {
          this.loginNote = null;
          this.draw();
        }
      });
    }
    $('login-eye').addEventListener('click', () => {
      this.reveal = !this.reveal;
      this.draw();
      this.loginPass.focus();
    });
    $('welcome-go').addEventListener('click', () => this.show(2));
    $('welcome-switch').addEventListener('click', () => {
      this.hooks.logout();
      this.openLogin();
    });
    // Step 2: a card is the choice and goes on at once.
    document.querySelectorAll<HTMLButtonElement>('#mp-choice [data-mp]').forEach((b) => b.addEventListener('click', () => this.pickMp(b)));
    $<HTMLInputElement>('mp-age').addEventListener('change', () => {
      this.hooks.say(null);
      const multi = document.querySelector<HTMLButtonElement>('#mp-choice [data-mp=multi]')!;
      if (this.wantsMulti && this.hooks.ageOk() && this.step === 2) this.pickMp(multi);
    });
    $('again').addEventListener('click', () => this.again());
    // A narrow screen shows one who card at a time: the remembered one, else logging in.
    document.querySelectorAll<HTMLButtonElement>('.who-switch [data-who]').forEach((b) => b.addEventListener('click', () => {
      this.showCard(b.dataset.who as 'login' | 'guest');
      this.loginForm.classList.remove('folded'); // asked for: its fields at once
    }));
    // Logged in here before: the login first, with its fields. Anyone else: the guest's card, ready to go.
    const known = this.last?.who === 'account';
    if (known) {
      $('who-box').before(this.loginForm);
      this.loginForm.classList.remove('folded');
      $('who-cards').dataset.first = 'login';
    }
    this.showCard(known ? 'login' : 'guest');
    // Enter with the focus nowhere: the likely next press, as with the button focused.
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.repeat || e.defaultPrevented || document.activeElement !== document.body) return;
      if (this.panel.closest('.hidden') || document.querySelector('dialog[open], #char:not(.hidden)')) return;
      const next = this.defaultControl(this.padMode);
      if (next instanceof HTMLInputElement) next.focus();
      else next?.click();
      e.preventDefault();
    });
    // Remembered: alone or together, picked before anything is pressed.
    if (this.last) this.selectMp(this.last.mp);
    // Step 3: Zombies, or a weapon mode (the menu keeps that one); where Zombies is played, remembered.
    for (const [select, key] of [[this.zPlace, SOLO_PLACE], [this.zOpenPlace, ROOM_PLACE]] as const) {
      const kept = store.get(key);
      if (kept && [...select.options].some((o) => o.value === kept)) select.value = kept;
      select.addEventListener('change', () => store.set(key, select.value));
    }
    this.zOpenPlace.addEventListener('change', () => this.pickRoom('new'));
    document.querySelector('#mode-start [data-start-mode=zombies]')!.addEventListener('click', () => this.pickZombies(true));
    document.querySelectorAll<HTMLButtonElement>('#mode-start [data-play]').forEach((b) => b.addEventListener('click', () => {
      store.set(START_MODE, b.dataset.play!);
      this.pickZombies(false);
    }));
    this.armZombies(); // Zombies remembered: never with Explore's weapon off
    $('z-together').addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button[data-room]');
      if (b && !b.disabled) this.pickRoom(b.dataset.room!);
    });
    $('z-go-solo').addEventListener('click', () => {
      this.selectMp('solo');
      this.hooks.say(null);
      this.draw();
      this.zPlace.focus();
    });
    $('z-go-world').addEventListener('click', () => {
      store.set(START_MODE, this.hooks.play());
      this.pickZombies(false);
      this.defaultControl()?.focus();
    });
    // While the rooms show: the list every few seconds (who joined, which wave), until play begins (close).
    this.roomsTimer = setInterval(() => {
      if (this.step === 3 && this.zombiesOn && this.together() && !this.panel.closest('.hidden')) void this.loadRooms();
    }, 5000);
    onLang(() => this.draw());
    this.show(1, false);
  }

  /** Play begins: the start screen is done with, and the rooms' list no longer fetched. */
  close(): void {
    clearInterval(this.roomsTimer);
  }

  /** The step showing now: what the controller walks (src/ui/padNav.ts). */
  page(): HTMLElement {
    return this.sections[this.step - 1];
  }

  /** Together picked (step 2). */
  together(): boolean {
    return !!document.querySelector('#mp-choice [data-mp=multi].selected');
  }

  /** Show `step`; the focus goes to its likely next press (the remembered choice), unless `focus` is false. */
  show(step: Step, focus = true): void {
    const forward = step > this.step;
    if (step === 4 && this.step !== 4) this.lookFrom = this.step;
    this.step = step;
    for (const s of this.sections) {
      const on = Number(s.dataset.step) === step;
      s.classList.toggle('hidden', !on);
      s.classList.remove('enter-fwd', 'enter-back');
      if (on && focus) {
        void s.offsetWidth; // the animation again from the start
        s.classList.add(forward ? 'enter-fwd' : 'enter-back');
      }
    }
    this.panel.dataset.step = String(step);
    if (step > 1) this.hooks.known();
    this.back.hidden = step === 1 || step === 5; // on the way to the village there is no way back
    this.panel.querySelectorAll<HTMLElement>('.step-dots [data-dot]').forEach((d) => {
      const n = Number(d.dataset.dot);
      if (n === 4) d.hidden = step !== 4 && !this.hooks.lookDue();
      d.classList.toggle('on', n === step);
      d.classList.toggle('done', n < step);
      if (n === step) d.setAttribute('aria-current', 'step');
      else d.removeAttribute('aria-current');
    });
    this.draw();
    if (step === 3 && this.zombiesOn && this.together()) void this.loadRooms();
    if (focus) this.defaultControl(this.padMode)?.focus({ preventScroll: true }); // a controller: never a field (a console's keyboard)
    this.panel.scrollTop = 0;
  }

  /** What Zombies starts once play begins, or null when another mode is picked. */
  zombieStart(): ZombieStart | null {
    if (!this.zombiesOn) return null;
    if (!this.together()) return { kind: 'solo', place: this.zPlace.value };
    return this.roomStart();
  }

  /**
   * The same, with the rooms asked for first when none is picked yet: "Play again as before" starts from step 1,
   * where the list never loaded (src/start.ts togetherNow).
   */
  async zombieStartNow(): Promise<ZombieStart | null> {
    const z = this.zombieStart();
    if (z?.kind !== 'none') return z;
    await this.loadRooms();
    return this.zombieStart();
  }

  /** Together: the room picked, the account's own to open, or none yet. */
  private roomStart(): ZombieStart {
    if (this.roomPick === 'new' && this.canOpen()) return { kind: 'open', place: this.zOpenPlace.value };
    const r = this.rooms.find((x) => x.id === this.roomPick && x.players < x.max);
    return r ? { kind: 'room', id: r.id, place: r.place } : { kind: 'none' };
  }

  /** An account or the admin opens rooms (server/rooms.mjs create); a guest joins them. */
  private canOpen(): boolean {
    const s = this.hooks.session();
    return s?.role === 'player' || s?.role === 'admin';
  }

  /**
   * Zombies with a weapon: Action's pistol, or Paintball's paint guns when that was the mode, or while the admin has
   * made the game child-friendly (the menu refuses Action then). Explore, kept from the game's menu, never plays it.
   */
  armZombies(): void {
    if (!this.zombiesOn || this.hooks.play() !== 'explore') return;
    this.hooks.setPlay('action');
    if (this.hooks.play() === 'explore') this.hooks.setPlay('paintball');
  }

  private pickZombies(on: boolean): void {
    this.zombiesOn = on;
    if (on) {
      store.set(START_MODE, 'zombies');
      this.armZombies();
      if (this.together()) void this.loadRooms();
    }
    this.hooks.say(null);
    this.draw();
  }

  private pickRoom(id: string): void {
    this.roomPick = id;
    this.hooks.say(null);
    this.draw();
  }

  /** The rooms open now (it needs a session: an account, or a guest who joined on step 2). */
  private async loadRooms(): Promise<void> {
    try {
      const { rooms } = await api.rooms();
      this.rooms = Array.isArray(rooms) ? rooms : [];
    } catch {
      this.rooms = [];
    }
    const open = this.rooms.filter((r) => r.players < r.max);
    if (this.roomPick !== 'new' && !open.some((r) => r.id === this.roomPick)) this.roomPick = this.canOpen() ? 'new' : open[0]?.id ?? null;
    this.draw();
  }

  goBack(): void {
    if (this.step === 1 || this.step === 5) return;
    this.hooks.say(null);
    this.show(this.step === 4 ? this.lookFrom : ((this.step - 1) as Step));
  }

  /**
   * The control a step's next press most likely is: the remembered choice, or the first to fill in. `pad`: asked
   * for the controller, whose start button is then the Controller one.
   */
  defaultControl(pad = false): HTMLElement | null {
    const session = this.hooks.session();
    if (this.step === 1) {
      // The last visit again in one press, else going on as the session, the login of who logged in before (with a
      // controller the phone's), or the guest's ready name.
      if (!$('again').classList.contains('hidden')) return $('again');
      if (session) return $('welcome-go');
      if (this.last?.who !== 'account') return this.nick.value.trim() || coarse() ? $('guest-go') : this.nick;
      if (pad && this.padMode) return $('login-phone');
      return coarse() ? $('login-go') : this.loginName.value ? this.loginPass : this.loginName;
    }
    if (this.step === 2) return document.querySelector<HTMLElement>('#mp-choice [data-mp].selected') ?? document.querySelector<HTMLElement>('#mp-choice [data-mp=solo]');
    if (this.step === 4) return $('look-go');
    if (this.step === 5) return $('wait-go').classList.contains('hidden') ? $('wait-title') : $('wait-go');
    if (pad) return $('choose-pad');
    const remembered = this.last && $(`choose-${this.last.control}`);
    if (remembered && !remembered.classList.contains('hidden')) return remembered;
    return document.querySelector<HTMLElement>('.start-choices .choice.play:not(.hidden)');
  }

  /** Who the last visit played as (a guest, an account), or null on a first visit. */
  lastWho(): Who | null {
    return this.last?.who ?? null;
  }

  /** A controller came in: Zombies picked on step 3 unless a mode was picked here before (it is the one to try). */
  recommendZombies(): void {
    if (store.get(START_MODE) !== null || this.zombiesOn) return;
    this.zombiesOn = true;
    this.armZombies();
    this.draw();
  }

  /**
   * The session changed (logged in, out, or found on arrival): step 1 and step 2 follow. `ended`: there was one and it is
   * gone, so back to who you are. Never for "no session" alone: the server's answer on arrival can come late, when a guest
   * is already on step 2 or 3 (it threw them back to step 1 without a word).
   */
  sessionChanged(fromLogin = false, ended = false): void {
    const s = this.hooks.session();
    if (ended && this.step > 1) this.show(1, false);
    this.draw();
    if (s && fromLogin) this.show(2);
  }

  /** Remember this visit's choices for the next one (the world began to load with `control`). */
  remember(control: ControlMode): void {
    const s = this.hooks.session();
    this.last = { who: s && s.role !== 'guest' ? 'account' : 'guest', mp: this.together() ? 'multi' : 'solo', control };
    try {
      localStorage.setItem(LAST, JSON.stringify(this.last));
    } catch {
      // private window: for this visit
    }
  }

  /** Another ready name in the guest's field (its die, and a new visitor's first one). */
  rollName(): void {
    const old = this.nick.value.trim();
    this.made = guestName();
    for (let i = 0; i < 5 && this.made === old; i++) this.made = guestName();
    this.nick.value = this.made;
    this.nick.dispatchEvent(new Event('input', { bubbles: true })); // a complaint about the name goes
    this.draw();
  }

  /** The name a guest typed, not one the game made up: what a new account's form starts with (src/ui/account.ts). */
  typedNick(): string {
    const name = this.nick.value.trim();
    return name === this.made ? '' : name;
  }

  /** The login card with its fields, ready to type in (on a touch screen without its keyboard over it). */
  openLogin(): void {
    this.loginForm.classList.remove('folded');
    this.showCard('login');
    if (!coarse() && !this.padMode) this.loginName.focus();
  }

  /** The guest's name typed: on to step 2, or the field asks for it. */
  private asGuest(): void {
    const name = this.nick.value.trim();
    if (!ownName(name)) {
      this.hooks.say(() => t(name ? 'err.nameOwn' : 'err.nameFirst'));
      this.nick.setAttribute('aria-invalid', 'true');
      this.nick.focus();
      return;
    }
    this.hooks.say(null);
    this.show(2);
  }

  /** Log in from the card: the same call and checks as the account card's (src/ui/account.ts). */
  private async login(): Promise<void> {
    if (this.busy) return;
    const name = this.loginName.value.trim();
    const ask = (text: () => string, field: HTMLInputElement) => {
      this.loginNote = text;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      this.draw();
    };
    if (!name) return ask(() => t('err.nameFirst'), this.loginName);
    if (!this.loginPass.value) return ask(() => t('err.passFirst'), this.loginPass);
    this.busy = true;
    this.loginNote = null;
    this.draw();
    let wrong = false;
    try {
      const finish = this.hooks.begin();
      const account = await api.accountLogin(name, this.loginPass.value, keepLogin());
      this.loginPass.value = '';
      finish(account);
    } catch (e) {
      this.loginNote = errorText(e);
      wrong = /password|login/i.test(String((e as { code?: unknown }).code ?? ''));
      if (wrong) this.loginPass.setAttribute('aria-invalid', 'true');
    } finally {
      this.busy = false;
      this.loginPass.value = ''; // never left lying in the page
      this.reveal = false;
      this.draw();
      if (wrong) this.loginPass.focus();
    }
  }

  /** Which who card shows on a narrow screen (both show where there is room). */
  showCard(which: 'login' | 'guest'): void {
    $('who-cards').dataset.show = which;
    document.querySelectorAll('.who-switch [data-who]').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.who === which)));
  }

  private selectMp(mp: Mp): void {
    document.querySelectorAll('#mp-choice [data-mp]').forEach((o) => o.classList.toggle('selected', (o as HTMLElement).dataset.mp === mp));
  }

  /** Alone or together picked: on to the game. A new guest ticks the age box for Together first. */
  private pickMp(b: HTMLButtonElement): void {
    const multi = b.dataset.mp === 'multi';
    this.selectMp(multi ? 'multi' : 'solo');
    this.wantsMulti = multi;
    if (multi && !this.hooks.session()) {
      if (!this.hooks.ageOk()) {
        this.hooks.say(() => t('err.age'));
        $('mp-age').focus();
        return;
      }
      // A new guest joins now, so the next step knows the rooms; a refusal says why where it can be fixed.
      this.hooks.say(null);
      void this.hooks.join().then((ok) => ok && this.step === 2 && this.show(3));
      return;
    }
    this.hooks.say(null);
    this.show(3);
  }

  /** "Play again as before" can go: the same who as now, and the age tick for a guest together. */
  private againOk(): boolean {
    const l = this.last;
    const s = this.hooks.session();
    if (!l) return false;
    const who: Who | null = s ? (s.role === 'guest' ? 'guest' : 'account') : ownName(this.nick.value) ? 'guest' : null;
    // An account can do whatever its guest did (signed up since): the same choices under the account.
    if ((who !== l.who && !(who === 'account' && l.who === 'guest')) || (l.mp === 'multi' && !s && !this.hooks.ageOk())) return false;
    return !$(`choose-${this.againControl(l)}`).classList.contains('hidden');
  }

  /** The controls "Play again as before" starts with: the controller while one is in use, else the last visit's. */
  private againControl(l: Last): ControlMode {
    return this.padMode ? 'pad' : l.control;
  }

  private again(): void {
    if (!this.last || !this.againOk()) return;
    this.selectMp(this.last.mp);
    this.hooks.start(this.againControl(this.last), $('again') as HTMLButtonElement); // it shows the loading itself
  }

  /** Every text and which parts show, for the session and the language. */
  draw(): void {
    const s = this.hooks.session();
    $('who-cards').classList.toggle('hidden', !!s);
    $('welcome-card').classList.toggle('hidden', !s);
    if (s) {
      $('welcome-name').textContent = s.username; // a player's name: text, never HTML
      $('welcome-note').textContent = t(s.role === 'guest' ? 'start.welcomeGuest' : s.role === 'admin' ? 'start.welcomeAdmin' : 'start.welcomeAcct');
      $('welcome-go').textContent = t('start.goOn', { name: s.username });
      $('welcome-switch').classList.toggle('hidden', s.role === 'guest');
      $('mp-logout').textContent = t(s.role === 'guest' ? 'start.notYou' : 'start.logout');
    }
    // Step 2: what Together gives an account more (a Zombies room of its own); the age tick for a new guest only.
    $('together-sub').textContent = t(s && s.role !== 'guest' ? 'start.togetherRoom' : 'start.togetherSub');
    $('mp-age-row').classList.toggle('hidden', !!s);
    // The login card.
    this.loginGo.textContent = this.busy ? t('acct.busy') : t('acct.goLogin');
    this.loginGo.disabled = this.busy;
    this.loginPass.type = this.reveal ? 'text' : 'password';
    const eye = $('login-eye');
    eye.setAttribute('aria-pressed', String(this.reveal));
    eye.setAttribute('aria-label', t(this.reveal ? 'acct.hidePass' : 'acct.showPass'));
    this.loginMsg.textContent = this.loginNote?.() ?? '';
    this.loginMsg.classList.toggle('bad', !!this.loginNote);
    // Step 3: Zombies picked or not; where alone; the rooms together.
    const together = this.together();
    $('mode-start').classList.toggle('z', this.zombiesOn);
    document.querySelector('#mode-start [data-start-mode=zombies]')!.classList.toggle('selected', this.zombiesOn);
    $('z-start').classList.toggle('hidden', !this.zombiesOn);
    $('z-solo').classList.toggle('hidden', together);
    $('z-together').classList.toggle('hidden', !together);
    $('spawn').parentElement!.classList.toggle('hidden', this.zombiesOn); // Zombies starts at its own place
    if (this.zombiesOn && together) this.drawRooms();
    // Play again as before: its line from the labels on the page, in the language showing.
    const ok = this.step === 1 && this.againOk();
    $('again').classList.toggle('hidden', !ok);
    if (ok && this.last) $('again-sub').textContent = [...this.picked(this.last.mp), t(`choose.${this.againControl(this.last)}`)].join(' · ');
    this.hooks.shown(this.step);
  }

  /** What is picked, in the page's own words: alone or together, the game and the place. */
  picked(mp: Mp = this.together() ? 'multi' : 'solo'): string[] {
    const option = (s: HTMLSelectElement) => s.selectedOptions[0]?.textContent?.trim() ?? '';
    // Zombies together plays at its room's place, never at "Start at": that one once a room is known, else none.
    const room = this.zombiesOn && mp === 'multi' ? this.roomStart() : null;
    return [
      t(mp === 'multi' ? 'start.together' : 'start.alone'),
      this.zombiesOn ? t('game.zombies') : document.querySelector('#mode-start [data-play].selected b')?.textContent?.trim() ?? '',
      room ? (room.kind === 'none' ? '' : portalName({ id: room.place, name: room.place })) : option(this.zombiesOn ? this.zPlace : $<HTMLSelectElement>('spawn')),
    ].filter(Boolean);
  }

  /** Zombies is picked (step 3). */
  zombies(): boolean {
    return this.zombiesOn;
  }

  /** The rooms to join (their place and size, never who opened them), opening one for an account, or what else to do. */
  private drawRooms(): void {
    const canOpen = this.canOpen();
    $('z-open').classList.toggle('hidden', !canOpen);
    $('z-open').querySelector('[data-room=new]')!.setAttribute('aria-pressed', String(this.roomPick === 'new'));
    $('z-none').classList.toggle('hidden', canOpen || this.rooms.some((r) => r.players < r.max));
    const key = JSON.stringify([this.rooms, this.roomPick, document.documentElement.lang]);
    if (key === this.roomsKey) return; // the same: the focus stays where it is
    this.roomsKey = key;
    const list = $('z-room-list');
    const hadFocus = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.room : null;
    list.replaceChildren(...this.rooms.map((r) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'z-room';
      b.dataset.room = r.id;
      const full = r.players >= r.max;
      b.disabled = full;
      b.setAttribute('aria-pressed', String(this.roomPick === r.id));
      const title = document.createElement('b');
      title.textContent = t('zs.roomAt', { place: portalName({ id: r.place, name: r.place }) });
      const sub = document.createElement('span');
      sub.textContent = full ? t('room.full') : `${t('room.players', { n: r.players, max: r.max })} · ${r.playing ? t('room.wave', { n: r.wave }) : t('room.waiting')}`;
      b.append(title, sub);
      return b;
    }));
    if (hadFocus) list.querySelector<HTMLElement>(`[data-room="${CSS.escape(hadFocus)}"]`)?.focus();
  }
}
