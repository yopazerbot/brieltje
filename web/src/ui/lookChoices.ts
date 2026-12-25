/**
 * The choices of your character (Yoshi, 18 Dec 2026: "give people more characters and genders to choose from"): the
 * body, the outfit, its colours, the skin and the hair (shared/look.mjs lists them), a row of buttons each. The start
 * screen's character step (ui/lookStep.ts) and the menu's Character panel (ui/character.ts) both show them. Nothing here
 * needs three, so the start screen has them at once, before the figure itself is in. Text only, with textContent.
 */
import './look.css';
import { BODIES, HAIRS, OUTFITS, SKINS, SUITS, type Look } from '../../shared/look.mjs';
import { t, type PlainKey as Key } from '../i18n';

/** The choices' names, by list (the order of shared/look.mjs). */
const BODY_NAMES: Key[] = ['look.man', 'look.woman'];
const OUTFIT_NAMES: Key[] = ['look.auto', 'look.everyday', 'look.combat'];
const SUIT_NAMES: Key[] = ['look.olive', 'look.brown', 'look.sand', 'look.charcoal', 'look.navy', 'look.maroon', 'look.lightGrey', 'look.stone'];
const HAIR_NAMES: Key[] = ['look.hair1', 'look.hair2', 'look.hair3', 'look.hair4', 'look.hair5', 'look.hair6'];
const SKIN_NAMES: Key[] = ['look.skin1', 'look.skin2', 'look.skin3', 'look.skin4', 'look.skin5', 'look.skin6'];

export class LookChoices {
  readonly root = document.createElement('div');

  /** `chosen`: a choice was made; the look as it is now, and what changed. */
  constructor(private look: Look, private chosen: (look: Look, what: (keyof Look)[]) => void) {
    this.root.className = 'look-opts';
    this.draw();
  }

  /** Another look from outside (the account's): shown, not told back. */
  set(look: Look): void {
    this.look = { ...look };
    this.mark();
  }

  /** Surprise me: any body, skin and hair, and another colour than now, so something always changes. */
  random(): void {
    const one = (n: number) => Math.floor(Math.random() * n);
    this.choose({ body: one(BODIES.length), skin: one(SKINS.length), hair: one(HAIRS.length), suit: (this.look.suit + 1 + one(SUITS.length - 1)) % SUITS.length });
  }

  /** The rows in the language showing. */
  draw(): void {
    const row = (label: Key, kind: string, buttons: HTMLButtonElement[]) => {
      const group = document.createElement('div');
      group.className = 'look-group';
      group.setAttribute('role', 'group');
      const name = document.createElement('p');
      name.className = 'look-label';
      name.textContent = t(label);
      group.setAttribute('aria-label', name.textContent);
      const list = document.createElement('div');
      list.className = `look-row ${kind}`;
      list.append(...buttons);
      group.append(name, list);
      return group;
    };
    const button = (key: keyof Look, i: number, cls: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.dataset.key = key;
      b.dataset.i = String(i);
      b.addEventListener('click', () => this.choose({ [key]: i }));
      return b;
    };
    const chips = (key: keyof Look, names: Key[]) => names.map((name, i) => {
      const b = button(key, i, 'look-chip');
      b.textContent = t(name);
      return b;
    });
    const swatches = (key: keyof Look, colours: { main: string; dark?: string }[], names: Key[]) => colours.map((c, i) => {
      const b = button(key, i, 'look-swatch');
      b.style.setProperty('--main', c.main);
      b.style.setProperty('--dark', c.dark ?? c.main);
      b.title = t(names[i]);
      b.setAttribute('aria-label', b.title);
      return b;
    });
    const plain = (list: string[]) => list.map((main) => ({ main }));
    this.root.replaceChildren(
      row('look.body', 'chips', chips('body', BODY_NAMES.slice(0, BODIES.length))),
      row('look.outfit', 'chips', chips('outfit', OUTFIT_NAMES.slice(0, OUTFITS.length))),
      row('look.colours', 'swatches', swatches('suit', SUITS, SUIT_NAMES)),
      row('look.skin', 'swatches', swatches('skin', plain(SKINS), SKIN_NAMES)),
      row('look.hair', 'swatches', swatches('hair', plain(HAIRS), HAIR_NAMES)),
    );
    this.mark();
  }

  private choose(patch: Partial<Look>): void {
    const what = (Object.keys(patch) as (keyof Look)[]).filter((k) => patch[k] !== this.look[k]);
    this.look = { ...this.look, ...patch };
    this.mark();
    this.chosen({ ...this.look }, what);
  }

  /** Which choice is the look's in each row. */
  private mark(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((b) => {
      const on = this.look[b.dataset.key as keyof Look] === Number(b.dataset.i);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
}
