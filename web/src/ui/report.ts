import { lang, onLang, t } from '../i18n';
import { PadNav } from './padNav';
import './report.css';

/**
 * Report a problem or idea (Yoshi, 17 Dec 2026: an in-game feedback tool on brieltje.be that everyone can use, guests
 * too; "just capture the state of the game and the user feedback as such, either spoken or written"). F1, or the menu's
 * button, takes the frame first (main.ts, ui/reportLog.ts grabFrame: before anything opens) and then opens this panel,
 * loaded only then: the picture with a red pen to circle or point and a Clear button, a switch to leave the picture
 * out, a note typed or spoken, Send and Cancel. It goes to server/feedback.mjs (POST /api/feedback/report) with the
 * game's state, which the admin page lists and downloads for Yoshi to work through later.
 *
 * Speaking uses the browser's own speech recognition (SpeechRecognition, webkitSpeechRecognition) in the game's
 * language; its words appear in the text box as they come and can be corrected before sending. No sound is recorded
 * or kept here, and none is sent to us: the browser's speech service turns it into text (the privacy policy says
 * whose). Where the browser has none, the microphone button isn't shown and typing is the way.
 *
 * While it shows, no key reaches the game (a listener before all others), and main.ts plays on as it does behind the
 * menu. Everything put in the page is text (textContent), nothing from the server is drawn as HTML.
 */

/** The build this page came from (vite.config.ts define): which version of the game a report is about. */
declare const __BRIEL_BUILD__: string;

export type Control = 'kbm' | 'pad' | 'touch';

export interface ReportOpen {
  /** The frame (ui/reportLog.ts grabFrame), or null when the canvas couldn't be read. */
  frame: HTMLCanvasElement | null;
  /** The game's state when it was taken (main.ts reportState): sent as it is; the server keeps only its own list. */
  state: Record<string, unknown>;
  /** The name typed on the start screen, alone (together the server takes the session's). */
  name: string;
  control: Control;
}

const MAX_TEXT = 2000;
const PIC_BYTES = 500 * 1024; // the server takes at most 512 KiB
const INK = '#ff2d55';
const SEND_TIMEOUT_MS = 60_000; // a phone's upload of half a megabyte can be slow

interface SpeechResultList {
  length: number;
  [i: number]: { isFinal: boolean; 0: { transcript: string } };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: SpeechResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;
const Speech = ((window as unknown as { SpeechRecognition?: RecognitionCtor }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition) ?? null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const MIC = 'M12 3.5a2.8 2.8 0 0 0-2.8 2.8v5.2a2.8 2.8 0 0 0 5.6 0V6.3A2.8 2.8 0 0 0 12 3.5zM6.5 11a5.5 5.5 0 0 0 11 0M12 16.5v4M8.5 20.5h7';

export class ReportPanel {
  open = false;
  private closing: ReturnType<typeof setTimeout> | undefined; // the close after "sent", cleared when the panel opens again
  /** When it closed (performance.now()): the Esc or ○ that closed it must not open or close the menu too. */
  closedAt = -1e9;
  /** Closed; `click`: by a click or tap (the mouse can be captured again then). */
  onClose: (click: boolean) => void = () => {};

  private root = el('div');
  private title = el('h2');
  private x = el('button', 'rp-x', '×');
  private pic = el('canvas', 'rp-pic');
  private hint = el('p', 'rp-hint');
  private clear = el('button', 'rp-btn');
  private withPic = el('input');
  private withPicLabel = el('span');
  private text = el('textarea');
  private mic = el('button', 'rp-mic');
  private micLabel = el('span');
  private status = el('p', 'rp-status');
  private keys = el('span', 'rp-keys');
  private cancel = el('button', 'rp-btn');
  private send = el('button', 'rp-btn rp-send');
  private note = el('p', 'rp-note');
  private nav = new PadNav(() => (this.open ? this.root : null));
  private base: HTMLCanvasElement | null = null; // the frame as taken, for Clear
  private state: Record<string, unknown> = {};
  private name = '';
  private typed = false;
  private spoke = false;
  private rec: Recognition | null = null;
  private sending = false;
  private drawing = false;

  constructor() {
    this.root.id = 'report';
    this.root.className = 'hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.title.id = 'rp-title';
    this.root.setAttribute('aria-labelledby', 'rp-title');
    const panel = el('div', 'rp-panel');
    this.x.type = 'button';
    this.x.tabIndex = -1; // Tab and the controller go to the buttons below; a mouse or a finger still has it
    const shot = el('div', 'rp-shot');
    const tools = el('div', 'rp-tools');
    this.clear.type = 'button';
    const check = el('label', 'rp-check');
    this.withPic.type = 'checkbox';
    this.withPic.checked = true;
    check.append(this.withPic, this.withPicLabel);
    tools.append(this.clear, check);
    shot.append(this.pic, this.hint, tools);
    const form = el('div', 'rp-form');
    const row = el('div', 'rp-row');
    this.text.maxLength = MAX_TEXT;
    this.text.rows = 4;
    this.text.id = 'rp-text';
    this.mic.type = 'button';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', MIC);
    svg.append(path);
    this.mic.append(svg, this.micLabel);
    this.mic.hidden = !Speech; // only where the browser can turn speech into text
    row.append(this.text, this.mic);
    this.status.setAttribute('role', 'status');
    form.append(row);
    const body = el('div', 'rp-body');
    body.append(shot, form);
    const actions = el('div', 'rp-actions');
    this.cancel.type = 'button';
    this.send.type = 'button';
    actions.append(this.keys, this.cancel, this.send);
    panel.append(this.title, this.x, body, this.status, actions, this.note);
    this.root.append(panel);
    document.body.append(this.root);

    this.label();
    onLang(() => this.label());
    this.x.addEventListener('click', () => this.close(true));
    this.cancel.addEventListener('click', () => this.close(true));
    this.send.addEventListener('click', () => void this.submit(true));
    this.clear.addEventListener('click', () => this.redraw());
    this.withPic.addEventListener('change', () => this.root.classList.toggle('no-pic', !this.withPic.checked));
    this.mic.addEventListener('click', () => (this.rec ? this.stopListening() : this.listen()));
    // Typed by hand (not the speech's own words): how the note was given.
    this.text.addEventListener('input', (e) => {
      if (e.isTrusted && !this.rec) this.typed = true;
    });
    this.pen();
    // While it shows, every key is this panel's: none reaches the game, and the browser's F1 help stays shut.
    // Typing in the text box still works (only the event's way on is stopped, not what the key does).
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      e.stopImmediatePropagation();
      if (e.code === 'F1') e.preventDefault();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close(false);
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void this.submit(false);
      }
    }, true);
  }

  show(o: ReportOpen): void {
    clearTimeout(this.closing);
    this.state = o.state;
    this.name = o.name;
    this.typed = this.spoke = false;
    this.sending = false;
    this.text.value = '';
    this.text.readOnly = false;
    this.status.textContent = '';
    this.status.classList.remove('bad');
    this.root.classList.remove('sent', 'no-pic');
    this.withPic.checked = !!o.frame;
    this.withPic.disabled = !o.frame;
    this.clear.disabled = !o.frame;
    this.send.disabled = false;
    this.base = o.frame;
    this.pic.hidden = !o.frame;
    this.hint.hidden = !o.frame;
    this.redraw();
    this.keys.hidden = o.control !== 'kbm';
    this.open = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.root.classList.remove('hidden');
    this.nav.reset();
    if (o.control === 'pad') this.nav.focus(this.text);
    else if (o.control === 'kbm') this.text.focus({ preventScroll: true });
  }

  close(click: boolean): void {
    if (!this.open) return;
    this.stopListening();
    this.open = false;
    this.closedAt = performance.now();
    this.nav.reset();
    this.root.classList.add('hidden');
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.base = null; // the picture goes with the panel
    this.pic.width = this.pic.height = 1;
    this.onClose(click);
  }

  /** A controller while it shows (main.ts, every frame): the D-pad or stick between the controls, ✕ presses, ○ or Options closes. */
  pad(p: { navX: number; navY: number; confirmPressed: boolean; deletePressed: boolean; menuPressed: boolean }): void {
    if (!this.open) return;
    if (p.deletePressed || p.menuPressed) return this.close(false);
    if (p.navX || p.navY) this.nav.step(p.navX, p.navY);
    else if (p.confirmPressed) this.nav.press();
  }

  private label(): void {
    this.title.textContent = t('rp.title');
    this.x.setAttribute('aria-label', t('rp.close'));
    this.hint.textContent = t('rp.draw');
    this.clear.textContent = t('rp.clear');
    this.withPicLabel.textContent = t('rp.sendPic');
    this.text.placeholder = t('rp.text');
    this.text.setAttribute('aria-label', t('rp.textAria'));
    this.micLabel.textContent = t(this.rec ? 'rp.micStop' : 'rp.mic');
    this.mic.setAttribute('aria-pressed', String(!!this.rec));
    this.keys.textContent = t('rp.keys');
    this.cancel.textContent = t('rp.cancel');
    if (!this.sending) this.send.textContent = t('rp.send');
    // What is sent, and the privacy policy in the game's language (a new tab without access to this one).
    const link = el('a', '', t('rp.privacy'));
    link.href = `/legal/privacy.html?lang=${lang()}#${lang()}-reports`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    this.note.replaceChildren(t('rp.what'), ' ', link);
  }

  /** The frame as taken, without the pen's lines. */
  private redraw(): void {
    if (!this.base) return;
    this.pic.width = this.base.width;
    this.pic.height = this.base.height;
    this.pic.getContext('2d')!.drawImage(this.base, 0, 0);
  }

  /** The red pen: a mouse, a finger or a pen, on the picture only while it is to be sent. */
  private pen(): void {
    const g = (): CanvasRenderingContext2D => this.pic.getContext('2d')!;
    const at = (e: PointerEvent): [number, number] => {
      const r = this.pic.getBoundingClientRect();
      return [((e.clientX - r.left) * this.pic.width) / r.width, ((e.clientY - r.top) * this.pic.height) / r.height];
    };
    this.pic.addEventListener('pointerdown', (e) => {
      if (!this.base || !this.withPic.checked || this.sending) return;
      e.preventDefault();
      this.drawing = true;
      this.pic.setPointerCapture(e.pointerId);
      const c = g();
      c.strokeStyle = INK;
      c.lineWidth = Math.max(4, this.pic.width / 220);
      c.lineCap = c.lineJoin = 'round';
      c.beginPath();
      const [x, y] = at(e);
      c.moveTo(x, y);
      c.lineTo(x + 0.01, y); // a tap leaves a dot
      c.stroke();
    });
    this.pic.addEventListener('pointermove', (e) => {
      if (!this.drawing) return;
      const c = g();
      c.lineTo(...at(e));
      c.stroke();
    });
    const up = (): void => void (this.drawing = false);
    this.pic.addEventListener('pointerup', up);
    this.pic.addEventListener('pointercancel', up);
  }

  /** Speech to text in the game's language, into the text box as it comes. */
  private listen(): void {
    if (!Speech || this.rec || this.sending) return;
    let rec: Recognition;
    try {
      rec = new Speech();
    } catch {
      return this.say('rp.micError', true);
    }
    rec.lang = lang() === 'nl' ? 'nl-BE' : 'en-GB';
    rec.continuous = true;
    rec.interimResults = true;
    const before = this.text.value.trimEnd();
    const lead = before ? `${before} ` : '';
    rec.onresult = (e) => {
      let words = '';
      for (let i = 0; i < e.results.length; i++) words += e.results[i][0].transcript;
      words = words.trim();
      if (words) this.spoke = true;
      this.text.value = (lead + words).slice(0, MAX_TEXT);
      this.text.scrollTop = this.text.scrollHeight;
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.say('rp.micDenied', true);
      else if (e.error !== 'no-speech' && e.error !== 'aborted') this.say('rp.micError', true);
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      this.listening(false);
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.rec = null;
      return this.say('rp.micError', true);
    }
    this.listening(true);
    this.say('rp.listening');
  }

  private stopListening(): void {
    const rec = this.rec;
    if (!rec) return;
    this.rec = null;
    try {
      rec.stop();
    } catch {
      // already ended
    }
    this.listening(false);
  }

  private listening(on: boolean): void {
    this.mic.classList.toggle('on', on);
    this.text.readOnly = on; // the words come in as spoken; correct them after
    this.label();
    if (!on && this.status.textContent === t('rp.listening')) this.status.textContent = '';
  }

  private say(key: Parameters<typeof t>[0], bad = false): void {
    this.status.textContent = t(key as 'rp.error');
    this.status.classList.toggle('bad', bad);
  }

  /** The picture as a JPEG under PIC_BYTES, as base64: lower quality first, then smaller. */
  private async jpeg(): Promise<string | null> {
    if (!this.base || !this.withPic.checked) return null;
    let src: HTMLCanvasElement = this.pic;
    for (let shrink = 0; shrink < 4; shrink++) {
      for (const q of [0.85, 0.72, 0.6, 0.48]) {
        const blob = await new Promise<Blob | null>((r) => src.toBlob(r, 'image/jpeg', q));
        if (blob && blob.size <= PIC_BYTES) {
          const url = await new Promise<string>((r, f) => {
            const fr = new FileReader();
            fr.onload = () => r(String(fr.result));
            fr.onerror = () => f(fr.error);
            fr.readAsDataURL(blob);
          });
          return url.slice(url.indexOf(',') + 1);
        }
      }
      const smaller = el('canvas');
      smaller.width = Math.max(1, Math.round(src.width * 0.75));
      smaller.height = Math.max(1, Math.round(src.height * 0.75));
      smaller.getContext('2d')!.drawImage(src, 0, 0, smaller.width, smaller.height);
      src = smaller;
    }
    return null;
  }

  /** Send (a controller's ✕ on Send, Ctrl+Enter or a click). */
  async submit(click: boolean): Promise<void> {
    if (this.sending || !this.open) return;
    this.stopListening();
    const note = this.text.value.trim().slice(0, MAX_TEXT);
    if (!note && !(this.base && this.withPic.checked)) return this.say('rp.empty', true);
    this.sending = true;
    this.send.disabled = true;
    this.send.textContent = t('rp.sending');
    this.say('rp.sending');
    const how = this.spoke && this.typed ? 'both' : this.spoke ? 'spoken' : 'typed';
    const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(SEND_TIMEOUT_MS) : undefined;
    try {
      const picture = await this.jpeg();
      const res = await fetch('/api/feedback/report', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: note, how, name: this.name, picture, state: { ...this.state, build: __BRIEL_BUILD__ } }),
        signal,
      });
      const data = (await res.json().catch(() => ({}))) as { code?: unknown; picture?: unknown };
      if (!res.ok) {
        this.say(data.code === 'tooMany' ? 'rp.tooMany' : data.code === 'fullToday' ? 'rp.fullToday' : data.code === 'badPicture' ? 'rp.badPicture' : 'rp.error', true);
        return;
      }
      this.root.classList.add('sent');
      this.say(picture && data.picture === false ? 'rp.thanksNoPic' : 'rp.thanks');
      this.closing = setTimeout(() => this.close(click), 1600);
    } catch {
      this.say('rp.error', true);
    } finally {
      this.sending = false;
      this.send.textContent = t('rp.send');
      this.send.disabled = this.root.classList.contains('sent');
    }
  }
}
