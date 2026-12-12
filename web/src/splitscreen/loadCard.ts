/**
 * A seat's loading card on the split screen (src/splitscreen/page.ts, Yoshi, 12 Dec 2026): over its part of the
 * screen until that seat plays, in the player's colour, big enough to read from the couch. All the cards show one
 * picture behind them, fixed to the screen, so the parts read as one screen and not as four start screens.
 *
 *   wait     "Waiting for your turn", with a chip "2 of 4": the seats load one after the other
 *   connect  "Connecting…": its copy of the game is loading its code and asking the server who it is
 *   build    "Building the village", with the seat's own percentage and bar
 *   almost   "Almost ready…": the world is in, the rest is made ready (the last quarter of the bar)
 *   ready    "Ready!", then it fades out and the view shows
 *   error    what went wrong, with a button to try again
 *
 * The page sets the state from what the seat tells it (src/seat.ts tellHost). Every text goes in with textContent.
 */
import { t } from '../i18n';

export type CardState = 'wait' | 'connect' | 'build' | 'almost' | 'ready' | 'error';
const TITLE = { wait: 'split.lc.wait', connect: 'split.lc.connect', build: 'split.lc.build', almost: 'split.lc.almost', ready: 'split.lc.ready', error: 'split.lc.error' } as const;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

export class LoadCard {
  readonly root = el('div', 'load-card');
  private title = el('p', 'lc-title');
  private chip = el('span', 'lc-chip');
  private bar = el('div', 'lc-bar');
  private fill = el('i', '');
  private pctText = el('b', 'lc-pct');
  private why = el('p', 'lc-why');
  private retryBtn = el('button', 'btn lc-retry');
  state: CardState = 'wait';
  pct = 0;
  private error = '';
  private fade = 0;

  /**
   * `n`: the seat; `of`: how many play; `name`: the player's name (one the server accepted); `colour`: theirs.
   * `retry`: what the button does in the error state.
   */
  constructor(private n: number, private of: number, name: string, colour: string, retry: () => void) {
    this.root.style.setProperty('--c', colour);
    const box = el('div', 'lc-box');
    const who = el('p', 'lc-who');
    who.textContent = `${n} · ${name}`;
    this.bar.append(this.fill);
    this.bar.setAttribute('role', 'progressbar');
    this.bar.setAttribute('aria-valuemin', '0');
    this.bar.setAttribute('aria-valuemax', '100');
    const row = el('div', 'lc-row');
    row.append(this.bar, this.pctText);
    this.retryBtn.type = 'button';
    this.retryBtn.addEventListener('click', retry);
    box.append(who, this.title, this.chip, row, this.why, this.retryBtn);
    this.root.append(box);
    this.show();
  }

  set(state: CardState, pct = this.pct, error = ''): void {
    // Once ready it only goes, and a late progress message never brings it back.
    if (this.state === 'ready' && state !== 'error' && state !== 'connect') return;
    this.state = state;
    this.pct = Math.max(0, Math.min(100, pct));
    this.error = error;
    window.clearTimeout(this.fade);
    this.root.hidden = false;
    this.root.classList.remove('gone');
    this.show();
    if (state === 'ready') {
      // "Ready!" for a moment, then it fades (page.css .load-card.gone) and is taken away.
      this.fade = window.setTimeout(() => {
        this.root.classList.add('gone');
        this.fade = window.setTimeout(() => (this.root.hidden = true), 700);
      }, 900);
    }
  }

  /** Taken away at once (the split screen stopped). */
  stop(): void {
    window.clearTimeout(this.fade);
  }

  /** Its texts, in the page's language (again when the language changes). */
  show(): void {
    const s = this.state;
    const r = this.root;
    r.dataset.state = s;
    this.title.textContent = t(TITLE[s]);
    this.chip.textContent = t('split.lc.turn', { n: this.n, of: this.of });
    this.chip.hidden = s !== 'wait';
    const barOn = s === 'build' || s === 'almost' || s === 'ready';
    this.bar.parentElement!.hidden = !barOn;
    const pct = s === 'ready' ? 100 : this.pct;
    this.fill.style.width = `${pct}%`;
    this.bar.setAttribute('aria-valuenow', String(pct));
    this.pctText.textContent = `${pct}%`;
    this.why.textContent = this.error;
    this.why.hidden = s !== 'error' || !this.error;
    this.retryBtn.textContent = t('split.lc.retry');
    this.retryBtn.hidden = s !== 'error';
  }
}
