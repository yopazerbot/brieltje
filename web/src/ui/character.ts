/**
 * Your character in the game (Yoshi, 18 Dec 2026: "give people more characters and genders to choose from. There should
 * be some kind of a character choice that they can make at the beginning of the game, and they can reopen whenever they
 * want"): the menu's Character button opens it, over the game. Before play the same choices are a step of the start
 * screen (ui/lookStep.ts); the rows of choices (ui/lookChoices.ts) and the figure (ui/figureStage.ts) are one and the
 * same in both. Each choice shows at once, on the figure here and on your own in the game; others see it as soon as the
 * server has it (main.ts: the `look` message).
 *
 * Esc, ○ (B) or Options closes it, as Done does; the D-pad moves between its buttons and ✕ (A) presses one (ui/padNav.ts).
 * Loaded only when it first opens; every text goes in with textContent.
 */
import './character.css';
import { FIRST, type Look } from '../../shared/look.mjs';
import { onLang, t } from '../i18n';
import { figuresPlain } from '../net/swat';
import { FigureStage } from './figureStage';
import { LookChoices } from './lookChoices';
import { PadNav } from './padNav';

export type Control = 'kbm' | 'pad' | 'touch';

export class CharacterPanel {
  open = false;
  /** When it closed (performance.now()): the Esc or ○ that closed it must not open or close the menu too. */
  closedAt = -1e9;
  /** A choice was made: the look as it is now. */
  onChange: (look: Look) => void = () => {};
  /** Closed; `click`: by a click or tap (the mouse can be captured again then). */
  onClose: (click: boolean) => void = () => {};
  private root = document.createElement('div');
  private look: Look = { ...FIRST };
  private colour = '';
  private control: Control = 'kbm';
  /** Walking about (Explore): a look that goes by the game wears its everyday clothes. */
  private casual = false;
  private nav = new PadNav(() => (this.open ? this.root : null));
  private choices = new LookChoices(this.look, (look, what) => {
    this.look = look;
    this.onChange({ ...look });
    if (what.includes('body') || what.includes('skin') || what.includes('hair')) this.stage?.face();
    void this.wear();
  });
  /** The figure: its small renderer is made as it opens and let go as it closes. */
  private stage: FigureStage | null = null;
  private place = document.createElement('div');

  constructor() {
    this.root.id = 'char';
    this.root.className = 'hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'char-title');
    this.place.className = 'char-stage';
    document.body.append(this.root);
    window.addEventListener('keydown', (e) => {
      if (!this.open || e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      this.close(false);
    }, true);
    // Keys typed here are the panel's: the game's shortcuts never see them.
    for (const type of ['keydown', 'keyup'] as const) this.root.addEventListener(type, (e) => e.key !== 'Escape' && e.stopPropagation());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close(true);
    });
    onLang(() => {
      this.choices.draw();
      if (this.open) this.build();
    });
  }

  /** Open with `look` (yours now) in your colour. */
  show(look: Look, colour: string, control: Control, casual: boolean): void {
    this.look = { ...look };
    this.colour = colour;
    this.control = control;
    this.casual = casual;
    this.choices.set(look);
    this.build();
    this.open = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.root.classList.remove('hidden');
    this.light();
    this.nav.reset();
    const done = this.root.querySelector<HTMLElement>('.char-done');
    if (control === 'pad') this.nav.focus(done);
    else if (control === 'kbm') done?.focus({ preventScroll: true });
  }

  close(click: boolean): void {
    if (!this.open) return;
    this.open = false;
    this.closedAt = performance.now();
    this.nav.reset();
    this.root.classList.add('hidden');
    this.stage?.stop();
    this.stage?.canvas.remove();
    this.stage = null;
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.onClose(click);
  }

  /** A controller while it shows (main.ts, every frame): the D-pad between the buttons, ✕ presses, ○ or Options closes. */
  pad(p: { navX: number; navY: number; confirmPressed: boolean; deletePressed: boolean; menuPressed: boolean }): void {
    if (!this.open) return;
    if (p.deletePressed || p.menuPressed) return this.close(false);
    if (p.navX || p.navY) this.nav.step(p.navX, p.navY);
    else if (p.confirmPressed) this.nav.press();
  }

  /** The stage, for as long as the panel is open; without WebGL for a second picture the choices work without it. */
  private light(): void {
    const s = new FigureStage();
    if (!s.start()) return;
    this.stage = s;
    s.onDrawn = () => s.canvas.classList.add('there');
    this.place.prepend(s.canvas);
    void this.wear();
  }

  private async wear(): Promise<void> {
    await this.stage?.wear(this.look, this.colour, this.casual, figuresPlain());
  }

  /** The panel in the language showing. */
  private build(): void {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    const button = (cls: string, text: string, press: () => void) => {
      const b = el('button', cls, text);
      b.type = 'button';
      b.addEventListener('click', press);
      return b;
    };
    const panel = el('div', 'char-panel');
    const head = el('header', 'char-head');
    const title = el('h2', '', t('look.title'));
    title.id = 'char-title';
    const x = button('char-x', '×', () => this.close(true));
    x.tabIndex = -1;
    x.setAttribute('aria-label', t('look.close'));
    head.append(title, el('p', 'char-sub', t('look.sub')), x);
    this.place.querySelector('.char-turn')?.remove();
    this.place.append(el('p', 'char-turn', t(this.control === 'touch' ? 'look.turnTouch' : 'look.turn')));
    const opts = el('div', 'char-opts');
    opts.append(this.choices.root, el('p', 'char-more', t(figuresPlain() ? 'look.plain' : 'look.byGame')));
    const body = el('div', 'char-body');
    body.append(this.place, opts);
    const foot = el('footer', 'char-foot');
    foot.append(button('char-any', t('look.random'), () => this.choices.random()), button('char-done', t('look.done'), () => this.close(true)));
    panel.append(head, body, foot);
    this.root.replaceChildren(panel);
  }
}
