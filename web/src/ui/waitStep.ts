/**
 * On the way to the village: the start screen's last step on a computer, while the game loads (Yoshi, 25 Dec 2026: "my
 * browers doesn't respond while this loading"). The character is chosen by now (ui/lookStep.ts), so nothing here asks for
 * an answer: how to play, only the way you play; three things to look out for; and a bar that goes on by itself also
 * while the page's own script is busy. Once the village is there one button begins play, and its press is the one a
 * browser wants before it gives the game the mouse (without it the game began with "Click to look around" across it, 24
 * Dec 2026). With a controller there is no mouse to catch: play begins by itself.
 *
 * Nothing here needs three: the pictures are the board's of things to do (public/things/), its texts are in i18n.ts.
 */
import './waitStep.css';
import { onPadLabels } from '../controls/padFamily';
import { onLang, t, type PlainKey } from '../i18n';
import { onKeys } from '../keys';
import { essentials, key } from '../shortcuts';
import { seasonNow } from '../world/season';
import { LoadCreep } from './loadCreep';
import type { LoadView } from './loadView';
import type { ControlMode } from './menu';

/** How far ahead (ms) the bar is told where to be: as long as its transition takes (waitStep.css). */
const AHEAD_MS = 3000;
/** The bar fills up in this time (ms) once the village is there; then the button takes its place. */
const FULL_MS = 380;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface Thing {
  picture: string;
  title: PlainKey;
  lead: PlainKey;
}
const SQUARE = (): Thing => ({ picture: 'square', title: 'todo.square.title', lead: seasonNow().christmas ? 'todo.square.leadXmas' : 'todo.square.lead' });
const RIDE: Thing = { picture: 'ride', title: 'todo.ride.title', lead: 'todo.ride.lead' };
const SPIRIT: Thing = { picture: 'spirit', title: 'todo.spirit.title', lead: 'todo.spirit.lead' }; // it sleeps while you explore
const SCHOOL: Thing = { picture: 'playground', title: 'todo.school.title', lead: 'todo.school.lead' };
const ZOMBIES: Thing = { picture: 'zombies', title: 'todo.zombies.title', lead: 'todo.zombies.lead' };

export interface WaitHooks {
  /** What was picked, in the page's words: alone or together, the game, the place. */
  picked: () => string[];
  zombies: () => boolean;
  together: () => boolean;
  /** Everyday walking about: no gun, so no line about shooting. */
  casual: () => boolean;
  /** Play begins: the start screen is done with. */
  gone: () => void;
}

export class WaitStep implements LoadView {
  /** It shows (the last step of the start screen), until play begins. */
  open = false;
  private mode: ControlMode = 'kbm';
  private creep = new LoadCreep();
  private share = 0;
  private line = '';
  private timer: ReturnType<typeof setInterval> | undefined;
  private begin: (() => void) | null = null;
  private pressed = false;
  private fill = $('wait-fill');
  private bar = $('wait-bar');
  private go = $<HTMLButtonElement>('wait-go');

  constructor(private hooks: WaitHooks) {
    this.go.addEventListener('click', () => {
      if (!this.begin || this.pressed) return;
      this.pressed = true;
      this.go.classList.add('pressed'); // the village comes in behind it: a second press does nothing
      this.begin();
    });
    $('wait-again').addEventListener('click', () => location.reload());
    const again = () => this.open && this.write();
    onLang(again);
    onKeys(again);
    onPadLabels(again);
  }

  /** The step shows for playing with `mode`, and the bar begins. */
  show(mode: ControlMode): void {
    this.mode = mode;
    this.open = true;
    this.write();
    this.timer = setInterval(() => this.draw(), 150);
  }

  progress(share: number, line: string): void {
    this.share = share;
    this.line = line;
    this.draw();
  }

  /** What went wrong stands under the button that loads the page again. */
  failed(line: string): void {
    clearInterval(this.timer);
    this.bar.classList.add('hidden');
    $('mp-msg').textContent = line;
    $('mp-msg').classList.add('bad');
    $('wait-again').classList.remove('hidden');
    $('wait-again').focus({ preventScroll: true });
  }

  /** The village is there, and play begins with `go`: true while it waits here for the button. */
  hold(go: () => void): boolean {
    if (!this.open || this.pressed || this.mode === 'pad') return false;
    this.begin = go;
    this.arrived();
    return true;
  }

  done(): void {
    clearInterval(this.timer);
    this.open = false;
    this.hooks.gone();
  }

  /** The bar full, then the button in its place; a tab left meanwhile says so in its title. */
  private arrived(): void {
    clearInterval(this.timer);
    this.bar.classList.add('full');
    this.fill.style.transform = 'scaleX(1)';
    this.bar.setAttribute('aria-valuenow', '100');
    setTimeout(() => {
      this.bar.classList.add('hidden');
      this.go.classList.remove('hidden');
      this.write();
      this.go.focus({ preventScroll: true });
    }, FULL_MS);
    if (!document.hidden) return;
    const title = document.title;
    document.title = `${t('wait.ready')} · ${title}`;
    document.addEventListener('visibilitychange', () => (document.title = title), { once: true });
  }

  private draw(): void {
    if (this.begin) return;
    // Told where to be in three seconds, the browser moves the bar there by itself, also while the script stands still.
    this.fill.style.transform = `scaleX(${this.creep.at(this.share, performance.now(), AHEAD_MS).toFixed(4)})`;
    this.bar.setAttribute('aria-valuenow', String(Math.round(this.share * 100)));
    const line = $('wait-line');
    if (line.textContent !== this.line) line.textContent = this.line;
  }

  /** Every text, for the language, the keyboard and the way you play. */
  private write(): void {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      e.textContent = text;
      e.className = cls;
      return e;
    };
    $('wait-title').textContent = t(this.go.classList.contains('hidden') ? 'wait.title' : 'wait.ready');
    $('wait-picked').replaceChildren(...this.hooks.picked().map((s) => el('span', s)));
    const keys = this.mode === 'touch' ? [] : essentials(this.mode, !this.hooks.casual());
    $('wait-keys').replaceChildren(...keys.flatMap(([what, how]) => [el('dt', what), el('dd', how)]));
    const zombies = this.hooks.zombies();
    const things = zombies ? [ZOMBIES] : this.hooks.casual() ? [SQUARE(), RIDE, SCHOOL] : [SPIRIT, RIDE, SQUARE()];
    const cards = things.map((thing) => {
      const card = el('article', '', 'wait-thing');
      const picture = new Image(480, 300);
      picture.src = `/things/${thing.picture}.webp`;
      picture.alt = '';
      const text = el('div');
      text.append(el('h3', t(thing.title)), el('p', t(thing.lead)));
      card.append(picture, text);
      return card;
    });
    const tips: string[] = [];
    if (zombies) {
      tips.push(t('todo.zombies.coins'), t('wait.loot'));
      if (this.hooks.together()) tips.push(t('wait.helpUp', { key: key('use', this.mode, true) }));
    }
    $('wait-things').replaceChildren(...cards, ...tips.map((tip) => el('p', tip, 'wait-tip')));
  }
}

let fetched = false;
/** Its pictures, fetched while the game is being picked, so none of them comes in late. */
export function waitPictures(): void {
  if (fetched) return;
  fetched = true;
  for (const picture of ['square', 'ride', 'playground', 'spirit', 'zombies']) new Image().src = `/things/${picture}.webp`;
}
