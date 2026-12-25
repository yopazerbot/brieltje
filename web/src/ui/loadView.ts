/**
 * Where the loading after a start button shows. On a computer that is the start screen's last step (ui/waitStep.ts); on
 * a phone, in a seat of the split screen and on the watch page it is the button pressed, which becomes a bar that fills:
 * the percentage takes the place of its arrow and its second line says what is loading. The menu (ui/menu.ts) tells
 * either how far the world is.
 */
export interface LoadView {
  /** How far (0 to 1), and what is loading now. */
  progress(share: number, line: string): void;
  /** The world's code didn't arrive (offline, or a new version replaced it). */
  failed(line: string): void;
  /** The world is in: play begins right after this. */
  done(): void;
}

/** `button` as the bar. The other start buttons are off meanwhile; the name, the mode, the language and joining still work. */
export function buttonLoad(button: HTMLButtonElement): LoadView {
  const line = document.createElement('span');
  line.className = 'load-line';
  button.classList.add('loading');
  button.setAttribute('aria-busy', 'true');
  (button.querySelector('.again-text') ?? button).append(line);
  const others = () => document.querySelectorAll<HTMLButtonElement>('.start-choices .choice.play');
  others().forEach((b) => (b.disabled = b !== button));
  const show = (share: number, text: string) => {
    button.style.setProperty('--load', String(share));
    button.dataset.pct = `${Math.round(share * 100)}%`;
    line.textContent = text;
  };
  return {
    progress: show,
    failed(text) {
      show(0, text);
      button.classList.add('failed');
    },
    done() {
      button.classList.remove('loading');
      button.removeAttribute('aria-busy');
      button.style.removeProperty('--load');
      delete button.dataset.pct;
      line.remove();
      others().forEach((b) => (b.disabled = false));
    },
  };
}
