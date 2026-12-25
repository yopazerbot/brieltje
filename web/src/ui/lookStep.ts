/**
 * Your character on the start screen: chosen before the village begins to load (Yoshi, 25 Dec 2026: "it looks like i
 * can't change the charachter due to the loading taking up the browser capacity", "maybe let people chose their
 * charachter before game starts loading?"). It is the start panel's fourth step (ui/startFlow.ts), so nothing else is
 * going on while you choose: the figure turns, a choice shows at once, and the last button is the one that loads.
 *
 * Who comes for the first time gets the step after the start button; on a computer who was here before gets it once,
 * with their own look picked. From then on the chip on the game's step opens it, and the menu's Character panel in the
 * game (ui/character.ts). On a wide screen your figure stands beside the panel from the game's step on: a picture kept
 * from last time (ui/portrait.ts), or the figure itself; smaller, it stands in the step. Three and the figure's files
 * come only for the figure itself (ui/figureStage.ts), and it is gone before the village needs the graphics chip.
 */
import './lookStep.css';
import { FIRST, lookCode, type Look } from '../../shared/look.mjs';
import { phone } from '../device';
import { first } from '../early';
import { loadMode } from '../graphics';
import { onLang, t } from '../i18n';
import { inEveryday, myLook, onMyLook, setMyLook } from '../myLook';
import type { FigureStage } from './figureStage';
import { LookChoices } from './lookChoices';
import { keepPortrait, portraitOf, portraitSeen } from './portrait';
import type { Step } from './startFlow';

/** Room for your figure beside the panel (the panel is 820 px wide: startScreen.css). */
const BESIDE = matchMedia('(min-width: 1200px) and (min-height: 521px)');
/** The figure's own colour on the shoulder: yours in the game when you play alone (main.ts myColour). */
const COLOUR = '#e0733a';
/** How long (ms) your figure may still take to stand there in what you chose, once the village begins to load. */
const LAST_MS = 8000;
/** The dev tools' browser starts without the step unless it has no look or asks for it (?wait). */
const ASKED = !/HeadlessChrome/.test(navigator.userAgent) || /[?&]wait\b/.test(location.search);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface LookHooks {
  /** What starts after this step: the mode, alone or together, the place. */
  summary: () => string;
  /** The game picked is a walk (Explore): a look that goes by the game wears everyday clothes. */
  casual: () => boolean;
  /** The name you play under. */
  name: () => string;
  show: (step: Step) => void;
}

export class LookStep {
  private look: Look = myLook() ?? { ...FIRST };
  private choices = new LookChoices({ ...this.look }, (look, what) => this.changed(look, what));
  private step: Step = 1;
  /** Opened with the chip, to change a look: its button goes back instead of on. */
  private editing = false;
  /** A choice was made since the step opened: an account's own look that arrives late no longer takes its place. */
  private touched = false;
  /** The hair was chosen last: shown in the clothes that go without a helmet, when the outfit goes by the game. */
  private bare = false;
  /** Who waits for the choice (choose). */
  private answer: ((go: boolean) => void) | null = null;
  private stage: FigureStage | null = null;
  private lighting: Promise<FigureStage | null> | null = null;
  /** Counts the times the stage went dark: one still on its way then is not lit any more. */
  private nights = 0;
  /** The village loads: whatever changes from now on is the game's (its menu has the character too). */
  private over = false;
  /** What the figure on the stage is to wear, and what it has on. */
  private wearing = '';
  private worn = '';
  private figure = document.createElement('div');
  private name = document.createElement('p');
  private turn = document.createElement('p');
  /** The picture that stands in for the live figure: the kept one, or the last the stage showed. */
  private picture: HTMLElement | null = null;

  /** Made before the steps themselves (start.ts), so nothing here asks a hook yet. */
  constructor(private hooks: LookHooks) {
    this.figure.className = 'look-figure';
    this.name.className = 'look-name';
    this.turn.className = 'look-turn';
    $('look-choices').append(this.choices.root);
    $('look-go').addEventListener('click', () => this.go());
    $('look-any').addEventListener('click', () => this.choices.random());
    $('look-chip').addEventListener('click', () => {
      this.editing = true;
      this.hooks.show(4);
    });
    onMyLook((look) => {
      if (this.touched || lookCode(look) === lookCode(this.look)) return;
      this.look = look;
      this.choices.set(look);
      this.draw();
    });
    onLang(() => {
      this.choices.draw();
      this.draw();
    });
    BESIDE.addEventListener('change', () => this.draw());
  }

  /** Whether the character comes before the loading: no look is known, or on a computer this step was never passed. */
  due(): boolean {
    return myLook() === null || (!phone && ASKED && !portraitSeen());
  }

  /** Show the step and wait for the choice: true to go on, false when they went back instead. */
  choose(): Promise<boolean> {
    this.settle(false);
    this.editing = false;
    return new Promise((r) => {
      this.answer = r;
      this.hooks.show(4);
    });
  }

  /** The start screen shows `step` (also when only its texts or the game picked changed): your figure where it belongs. */
  shown(step: Step): void {
    const from = this.step;
    this.step = step;
    if (from === 4 && step !== 4) {
      this.editing = this.touched = this.bare = false;
      if (phone) this.rest();
      this.settle(false); // Back, or the session ended: not chosen
    }
    if (step >= 2 && step <= 3 && (this.due() || (!phone && !this.kept()))) void fetchStage(); // its code and files, while you choose the rest
    this.draw();
  }

  /** The village begins to load: the stage goes dark as soon as your figure stands there in what you chose. */
  close(): void {
    this.over = true;
    if (phone || !this.lighting || this.dressed()) return this.rest();
    setTimeout(() => this.rest(), LAST_MS);
  }

  private dressed(): boolean {
    return !!this.worn && this.worn === this.wearing;
  }

  /** Play begins: the picture is let go too. */
  gone(): void {
    this.stand(null);
    document.body.classList.remove('figure-beside');
  }

  /** The stage goes dark: a picture takes the live figure's place and is kept, and its renderer is let go. */
  private rest(): void {
    const s = this.stage;
    const dressed = this.dressed();
    this.nights++;
    this.lighting = this.stage = null;
    this.wearing = this.worn = '';
    this.figure.classList.remove('coming');
    if (!s) return;
    const [picture, portrait] = dressed ? [s.still(), s.portrait()] : [null, null]; // else it still has the look before on
    if (portrait) void keepPortrait(this.look, this.everyday(), portrait);
    if (picture && this.figure.isConnected) this.stand(picture);
    s.canvas.remove();
    s.stop();
  }

  private go(): void {
    if (this.editing) return this.hooks.show(3);
    if (!this.answer) return;
    const mine = myLook();
    if (!mine || lookCode(mine) !== lookCode(this.look)) setMyLook(this.look);
    if (!this.dressed() && !this.kept()) void keepPortrait(this.look, this.everyday(), null); // no figure (yet): the step is passed all the same
    if (phone) this.rest(); // its chip holds one 3D picture at a time
    // On a phone the button fills up here from now on.
    $('look-choices').inert = $<HTMLButtonElement>('look-any').disabled = $('step-back').hidden = true;
    this.settle(true);
  }

  private settle(go: boolean): void {
    const answer = this.answer;
    this.answer = null;
    answer?.(go);
  }

  private changed(look: Look, what: (keyof Look)[]): void {
    this.look = look;
    this.touched = true;
    if (this.editing) setMyLook(look);
    this.bare = what.includes('hair') && !what.includes('suit'); // "Surprise me" changes both
    if (what.includes('body') || what.includes('skin') || what.includes('hair')) this.stage?.face();
    this.draw();
  }

  /** Low, or a phone: the plain figure in its combat gear (net/avatars.ts draws everybody so there). */
  private light(): boolean {
    return phone || loadMode() === 'low';
  }

  private everyday(): boolean {
    return !this.light() && inEveryday(this.look, this.hooks.casual() || this.bare);
  }

  /** The kept picture of this look in these clothes, or null. */
  private kept(): string | null {
    return portraitOf(this.look, this.everyday());
  }

  private draw(): void {
    const { step } = this;
    if (this.over) return;
    if (step === 3) this.drawChip();
    if (step === 4) {
      if (this.answer || this.editing) $('look-choices').inert = $<HTMLButtonElement>('look-any').disabled = false;
      $('look-note').textContent = t(this.light() ? 'look.plain' : 'look.byGame');
      $('look-go').querySelector('b')!.textContent = t(this.editing ? 'look.done' : 'look.go');
      $('look-sum').textContent = this.editing ? '' : this.hooks.summary();
    }
    const beside = BESIDE.matches && step >= 3;
    const host = beside ? $('look-stage') : step === 4 ? $('look-here') : null;
    document.body.classList.toggle('figure-beside', beside);
    if (!host) {
      this.figure.remove(); // the stage draws nothing while its canvas is out of the page
      this.name.remove();
      this.turn.remove();
      return;
    }
    if (this.figure.parentElement !== host) host.replaceChildren(this.figure, this.name, this.turn);
    this.name.textContent = this.hooks.name(); // a player's name: text, never HTML
    this.turn.textContent = step === 4 ? t(phone ? 'look.turnTouch' : 'look.turn') : '';
    if (step === 5) {
      if (this.lighting) void this.live(); // last seen bareheaded for its hair: into the clothes it goes to the village in
      else if (!this.picture) this.standKept();
    } else if (step === 4 || (!phone && !this.kept()) || this.stage) void this.live();
    else this.standKept();
  }

  /** The way to change it, on the game's step: for who has a look and gets no step of its own for it. */
  private drawChip(): void {
    const chip = $('look-chip');
    chip.classList.toggle('hidden', this.due());
    const face = $<HTMLImageElement>('look-face');
    const url = this.kept();
    if (url && face.src !== url) face.src = url;
    chip.classList.toggle('faced', !!url);
  }

  private standKept(): void {
    const url = this.kept();
    if (!url) return this.stand(null);
    if (this.picture instanceof HTMLImageElement && this.picture.src === url) return;
    const img = new Image();
    img.alt = '';
    img.src = url;
    this.stand(img);
  }

  /** `picture` stands there now, or nobody does. */
  private stand(picture: HTMLElement | null): void {
    this.picture?.remove();
    this.picture = picture;
    this.figure.classList.toggle('someone', !!picture);
    if (!picture) return;
    picture.classList.add('look-kept');
    this.figure.append(picture);
  }

  /** The figure itself, in the look and the clothes of now; until it stands there whoever stood there before does. */
  private async live(): Promise<void> {
    const everyday = this.everyday();
    const light = this.light();
    const wish = `${lookCode(this.look)} ${everyday} ${light}`;
    if (this.stage && this.stage.canvas.parentElement !== this.figure) this.figure.prepend(this.stage.canvas);
    if (this.wearing === wish) return;
    this.wearing = wish;
    if (!this.stage) this.standKept();
    this.figure.classList.add('coming');
    const s = await (this.lighting ??= this.lightUp());
    if (!s || s !== this.stage || this.wearing !== wish) return;
    const there = await first(s.wear(this.look, COLOUR, everyday, light));
    if (this.wearing !== wish || s !== this.stage) return;
    this.worn = there ? wish : '';
    if (there) return;
    this.wearing = ''; // it didn't come: asked for again with the next choice
    this.figure.classList.remove('coming');
  }

  /** The stage, once: null without its code or without a graphics chip for a second picture (the choices work all the same). */
  private async lightUp(): Promise<FigureStage | null> {
    const night = this.nights;
    const m = await first(fetchStage());
    if (night !== this.nights) return null;
    const s = m && new m.FigureStage();
    if (!s?.start()) {
      this.figure.classList.remove('coming');
      return null;
    }
    s.canvas.className = 'look-live';
    s.onDrawn = () => {
      this.figure.classList.remove('coming');
      s.canvas.classList.add('there');
      this.stand(null);
      this.figure.classList.add('someone');
      if (this.over) setTimeout(() => this.rest()); // the last picture it had to make: the village has the chip from here
    };
    this.stage = s;
    if (this.figure.isConnected) this.figure.prepend(s.canvas);
    return s;
  }
}

/** The stage's code, and with it three and the figure's files: the game needs them all as well. */
const fetchStage = () => import('./figureStage').catch(() => null);
