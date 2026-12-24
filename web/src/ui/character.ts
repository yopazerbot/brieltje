/**
 * Your character (Yoshi, 18 Dec 2026: "give people more characters and genders to choose from. There should be some
 * kind of a character choice that they can make at the beginning of the game, and they can reopen whenever they want"):
 * a panel with your figure turning slowly on the left (drag to turn it yourself) and the choices on the right: the
 * body, the outfit, its colours and the skin (shared/look.mjs lists them). Each choice shows at once, on the preview
 * and on your own figure in the game; others see it as soon as the server has it (main.ts: the `look` message).
 *
 * main.ts opens it by itself while the game loads after the first start (Yoshi, 19 Dec 2026: "shouldn't we let people
 * pick their character before the game loads?"): the waiting screen, in place of the start panel. It has the controls
 * for the way you play beside the choices, so no card with them opens over the first steps, and its button shows how far
 * loading is and then begins play: the click also gives the game the mouse, which a browser only allows on one. On a
 * phone only for a first visit, without the controls. The menu's "Character" button opens it again. Esc, ○ (B) or Options closes it, as Done does; the D-pad moves between its buttons and ✕ (A)
 * presses one (ui/padNav.ts). Loaded only when it first opens; every text goes in with textContent.
 */
import './character.css';
import * as THREE from 'three';
import { BODIES, HAIRS, OUTFITS, SKINS, SUITS, type Look } from '../../shared/look.mjs';
import { onLang, t, type PlainKey as Key } from '../i18n';
import { figuresPlain, type Body } from '../net/swat';
import { PadNav } from './padNav';

export type Control = 'kbm' | 'pad' | 'touch';

/** The choices' names, by list (the order of shared/look.mjs). */
const BODY_NAMES: Key[] = ['look.man', 'look.woman'];
const OUTFIT_NAMES: Key[] = ['look.auto', 'look.everyday', 'look.combat'];
const SUIT_NAMES: Key[] = ['look.olive', 'look.brown', 'look.sand', 'look.charcoal', 'look.navy', 'look.maroon', 'look.lightGrey', 'look.stone'];
const HAIR_NAMES: Key[] = ['look.hair1', 'look.hair2', 'look.hair3', 'look.hair4', 'look.hair5', 'look.hair6'];
const SKIN_NAMES: Key[] = ['look.skin1', 'look.skin2', 'look.skin3', 'look.skin4', 'look.skin5', 'look.skin6'];

export class CharacterPanel {
  open = false;
  /** When it closed (performance.now()): the Esc or ○ that closed it must not open or close the menu too. */
  closedAt = -1e9;
  /** A choice was made: the look as it is now. */
  onChange: (look: Look) => void = () => {};
  /** Closed; `click`: by a click or tap (the mouse can be captured again then). */
  onClose: (click: boolean) => void = () => {};
  private root = document.createElement('div');
  private look: Look = { body: 0, skin: 3, outfit: 0, suit: 0, hair: 0 };
  private color = '#e0733a';
  private control: Control = 'kbm';
  private first = false;
  /** Opened before play: the button reads Play, and until the game has loaded (`waiting`: how far, 0 to 1) it can't close. */
  private before = false;
  private waiting: number | null = null;
  /** The controls beside the choices before play: what each does and its key (shortcuts.ts essentials). */
  private keys: [string, string][] = [];
  /** Whose figure it is, over the preview before play. */
  private name = '';
  /** What is loading now, on the button. */
  private doing = '';
  /**
   * While the game loads: 'still' as it times its own frames (the graphics test: nothing else may draw, a new figure waits:
   * `stale`), 'slow' while it warms up (a few pictures a second, and a choice shows at once), else null.
   */
  private pace: 'still' | 'slow' | null = null;
  private stale = false;
  private drawn = 0;
  private nav = new PadNav(() => (this.open ? this.root : null));
  // The preview: its own small renderer, made when it opens and let go when it closes.
  private canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 3 / 4, 0.1, 20);
  /** The camera and its two lamps go round the figure, which stands where it is: turned itself, its feet held their
   * place on the floor (as in the game) and it shuffled a foot every three seconds to keep up with its stand. */
  private rig = new THREE.Group();
  private figure: Body | null = null;
  private turn = Math.PI - 0.6; // the face first (the figure stands with its back to the picture at 0), turning through the front
  private drag: number | null = null;
  private last = 0;
  private frame = 0;

  /** `make`: a figure in a look and a colour (net/avatars.ts preview), or null before the model is in. */
  constructor(private make: (look: Look, color: string, by: THREE.WebGLRenderer) => Body | null) {
    this.root.id = 'char';
    this.root.className = 'hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'char-title');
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
    // Turning the figure: drag across it (a mouse or a finger).
    this.canvas.addEventListener('pointerdown', (e) => {
      this.drag = e.clientX;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.drag === null) return;
      this.turn += (e.clientX - this.drag) * 0.012;
      this.drag = e.clientX;
    });
    for (const type of ['pointerup', 'pointercancel'] as const) this.canvas.addEventListener(type, () => (this.drag = null));
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3026, 2.1));
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
    key.position.set(1.5, 3, 2.5);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 1.4);
    rim.position.set(-2, 2, -2.5);
    this.rig.add(this.camera, key, rim);
    this.scene.add(this.rig);
    this.camera.position.set(0, 1.05, 4.15); // the figure fills the picture's height
    this.camera.lookAt(0, 0.92, 0);
    onLang(() => this.open && this.build());
  }

  /**
   * Open with `look` (yours now) in your colour; `first`: by itself, before a look was chosen (a word above, no ×).
   * `before`: before play, with your name over the figure and the controls (none on a phone).
   */
  show(look: Look, color: string, control: Control, first = false, before: { name: string; keys: [string, string][] } | null = null): void {
    this.look = { ...look };
    this.keys = before?.keys ?? [];
    this.name = before?.name ?? '';
    this.color = color;
    this.control = control;
    this.first = first;
    this.before = !!before;
    this.waiting = before ? 0 : null;
    this.build();
    this.open = true;
    this.root.classList.toggle('before', this.before);
    document.body.classList.toggle('waiting', this.before); // the start panel makes room for it (character.css)
    if (document.pointerLockElement) document.exitPointerLock();
    this.root.classList.remove('hidden');
    this.root.classList.toggle('touch', control === 'touch');
    this.startPreview();
    this.nav.reset();
    const done = this.root.querySelector<HTMLElement>('.char-done');
    if (control === 'pad') this.nav.focus(done);
    else if (control === 'kbm') done?.focus({ preventScroll: true });
  }

  close(click: boolean): void {
    if (!this.open || this.waiting !== null) return; // before play it stays until the game has loaded
    this.open = false;
    this.closedAt = performance.now();
    this.nav.reset();
    this.root.classList.add('hidden');
    this.pace = null;
    this.stopPreview();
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

  /** Before play (main.ts): how far the game has loaded (0 to 1) and what it does, or null once it is ready: the button then begins play. */
  setLoading(share: number | null, doing = ''): void {
    if (!this.before || (share === this.waiting && doing === this.doing)) return;
    this.waiting = share;
    this.doing = doing;
    this.showDone();
    if (share !== null || !this.open) return;
    const done = this.root.querySelector<HTMLElement>('.char-done');
    if (this.control === 'pad') this.nav.focus(done);
    else if (this.control === 'kbm') done?.focus({ preventScroll: true });
  }

  /** How the preview goes on while the game loads (`pace`). */
  hold(pace: 'still' | 'slow' | null): void {
    if (this.pace === pace) return;
    this.pace = pace;
    if (pace === 'still' || !this.stale) return;
    this.stale = false;
    this.remakeFigure();
  }

  private showDone(): void {
    const done = this.root.querySelector<HTMLButtonElement>('.char-done');
    if (!done) return;
    done.disabled = this.waiting !== null;
    done.textContent = this.waiting !== null ? `${this.doing || t('look.loading')} ${Math.round(this.waiting * 100)}%` : t(this.before ? 'look.play' : 'look.done');
    done.classList.toggle('ready', this.before && this.waiting === null);
    // While it loads it is a bar that fills, not a button that does nothing (character.css).
    if (this.waiting !== null) {
      done.setAttribute('aria-busy', 'true');
      done.style.setProperty('--share', String(Math.min(1, Math.max(0, this.waiting))));
    } else {
      done.removeAttribute('aria-busy');
      done.style.removeProperty('--share');
    }
  }

  private choose(patch: Partial<Look>): void {
    this.look = { ...this.look, ...patch };
    this.onChange({ ...this.look });
    this.mark();
    this.remakeFigure();
  }

  /** The panel for the language and the choices (text only, with textContent). */
  private build(): void {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    const panel = el('div', 'char-panel');
    const head = el('header', 'char-head');
    const title = el('h2', '', t('look.title'));
    title.id = 'char-title';
    head.append(title, el('p', 'char-sub', t(this.first ? 'look.firstSub' : 'look.sub')));
    if (!this.first && !this.before) {
      const x = el('button', 'char-x', '×');
      x.type = 'button';
      x.tabIndex = -1;
      x.setAttribute('aria-label', t('look.close'));
      x.addEventListener('click', () => this.close(true));
      head.append(x);
    }
    const stage = el('div', 'char-stage');
    if (this.name) stage.append(el('p', 'char-name', this.name)); // a player's name: text, never HTML
    stage.append(this.canvas, el('p', 'char-turn', t(this.control === 'touch' ? 'look.turnTouch' : 'look.turn')));
    const opts = el('div', 'char-opts');
    const group = (label: Key, row: HTMLElement) => {
      const s = el('section', 'char-group');
      s.append(el('h3', '', t(label)), row);
      opts.append(s);
      return s;
    };
    const chips = (names: Key[], n: number, key: keyof Look) => {
      const row = el('div', 'char-row');
      for (let i = 0; i < n; i++) {
        const b = el('button', 'char-chip', t(names[i]));
        b.type = 'button';
        b.dataset.key = key;
        b.dataset.i = String(i);
        b.addEventListener('click', () => this.choose({ [key]: i }));
        row.append(b);
      }
      return row;
    };
    const swatches = (cols: { main: string; dark?: string }[], names: Key[], key: keyof Look) => {
      const row = el('div', 'char-row swatches');
      cols.forEach((c, i) => {
        const b = el('button', 'char-swatch');
        b.type = 'button';
        b.dataset.key = key;
        b.dataset.i = String(i);
        b.style.setProperty('--main', c.main);
        b.style.setProperty('--dark', c.dark ?? c.main);
        b.setAttribute('aria-label', t(names[i]));
        b.title = t(names[i]);
        b.addEventListener('click', () => this.choose({ [key]: i }));
        row.append(b);
      });
      return row;
    };
    group('look.body', chips(BODY_NAMES, BODIES.length, 'body'));
    group('look.outfit', chips(OUTFIT_NAMES, OUTFITS.length, 'outfit'));
    group('look.colours', swatches(SUITS, SUIT_NAMES, 'suit'));
    group('look.skin', swatches(SKINS.map((main) => ({ main })), SKIN_NAMES, 'skin'));
    group('look.hair', swatches(HAIRS.map((main) => ({ main })), HAIR_NAMES, 'hair'));
    opts.append(el('p', 'char-more', t(figuresPlain() ? 'look.plain' : 'look.byGame')));
    const foot = el('footer', 'char-foot');
    const done = el('button', 'char-done', t('look.done'));
    done.type = 'button';
    done.addEventListener('click', () => this.close(true));
    // Surprise me: any body, skin and hair, and another colour than now, so something always changes.
    const any = el('button', 'char-any', t('look.random'));
    any.type = 'button';
    any.addEventListener('click', () => {
      const one = (n: number) => Math.floor(Math.random() * n);
      this.choose({ body: one(BODIES.length), skin: one(SKINS.length), hair: one(HAIRS.length), suit: (this.look.suit + 1 + one(SUITS.length - 1)) % SUITS.length });
    });
    foot.append(any, done);
    const body = el('div', 'char-body');
    body.append(stage, opts);
    if (this.keys.length) {
      const keys = el('section', 'char-keys');
      const list = el('dl', '');
      for (const [what, how] of this.keys) list.append(el('dt', '', what), el('dd', '', how));
      keys.append(el('h3', '', t('cc.title')), list, el('p', 'char-more', t('cc.more')));
      body.append(keys);
    }
    panel.append(head, body, foot);
    this.root.replaceChildren(panel);
    this.mark();
    this.showDone();
  }

  /** Which choice is the look's in each group. */
  private mark(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((b) => {
      const on = this.look[b.dataset.key as keyof Look] === Number(b.dataset.i);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  private startPreview(): void {
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
      } catch {
        this.canvas.hidden = true; // no WebGL left for a second view: the choices work without the preview
        return;
      }
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    }
    this.remakeFigure();
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.open || !this.renderer) return;
      const dt = Math.min(0.12, (now - Math.max(this.last, this.drawn)) / 1000);
      this.last = now;
      // Nothing drawn beside the game's timed frames; while it warms up a few a second, the chip is the game's.
      if (this.pace === 'still' || (this.pace === 'slow' && now - this.drawn < 100)) return void (this.frame = requestAnimationFrame(tick));
      this.drawn = now;
      const w = this.canvas.clientWidth;
      const h = this.canvas.clientHeight;
      // The size the renderer gives the picture (at most 2 pixels a point, rounded down): compared with the screen's own
      // ratio, a phone at 3 never matched and the picture was made again every frame.
      const ratio = Math.min(2, devicePixelRatio);
      if (w && h && (this.canvas.width !== Math.floor(w * ratio) || this.canvas.height !== Math.floor(h * ratio))) {
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
      if (this.drag === null) this.turn += dt * 0.35;
      // Opened before the figure's model was in (from the map at the start): made as soon as it is, else the preview stays empty.
      if (this.missing && now - this.retried > 200) {
        this.retried = now;
        this.remakeFigure();
      }
      if (this.figure) {
        this.rig.rotation.y = -this.turn;
        this.figure.animate(dt, this.standing());
      }
      this.renderer.render(this.scene, this.camera);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private stopPreview(): void {
    cancelAnimationFrame(this.frame);
    this.dropFigure();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
  }

  private retried = 0;
  /** The figure of the look chosen isn't there yet: asked for again until it is. */
  private missing = true;

  /** The figure in the look chosen; until its clothes are in (fetched the first time) the one before stays. */
  private remakeFigure(): void {
    if (this.pace === 'still') return void (this.stale = true);
    const next = this.renderer && this.make(this.look, this.color, this.renderer);
    this.missing = !next;
    if (!next) return;
    this.dropFigure();
    this.figure = next;
    this.scene.add(next.root);
  }

  /** Standing, no gun in hand. */
  private standing(): Parameters<Body['animate']>[1] {
    return { speed: 0, forward: 0, side: 0, armed: false, alive: true, crouch: false, flying: false, pitch: 0, weapon: 'pistol', yaw: 0, air: 0, vy: 0, seat: null, far: 5 };
  }

  private dropFigure(): void {
    if (!this.figure) return;
    this.scene.remove(this.figure.root);
    this.figure.dispose?.();
    this.figure = null;
  }
}
