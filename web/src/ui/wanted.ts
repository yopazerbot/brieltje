import { sound } from '../sound';
import { t, onLang } from '../i18n';
import './wanted.css';

/**
 * The wanted mark (the village police, shared/police.mjs; together the server's `wanted`, alone world/police.ts): one to
 * three small stars along the bottom of the minimap, as GTA shows its wanted level, and nothing at all when nobody looks
 * for you. While an officer sees you a faint red and blue glow pulses along the top edge of the screen; out of their
 * sight the stars blink slowly, as GTA's do while the police search. No card, no words over the game (Yoshi dislikes
 * screens during play). Plain CSS (opacity only, on two small elements), so it costs nothing on Low or a phone.
 * Clearer since 12 Dec 2026 (Yoshi: "it should be more clear once a person gets wanted"), as GTA V and Red Dead do it:
 * the word WANTED beside the stars, the pill pops and flashes red and blue with an alarm when a star is added, and a
 * red and blue ring pulses round the minimap while you are wanted. All placed from the minimap's own box, whatever
 * its size (computer, phone, tablet, small screen).
 * Sounds made in code: a short, quiet siren chirp as the first officer comes, and a soft double click of the cuffs.
 */
export class WantedMark {
  private box = document.createElement('div');
  private edge = document.createElement('div');
  private ring = document.createElement('div');
  private word = document.createElement('b');
  private stars: HTMLSpanElement[] = [];
  private upTimer = 0;
  private lv = 0;
  private seen = false;

  constructor() {
    this.box.id = 'wanted';
    this.box.hidden = true;
    this.box.setAttribute('aria-hidden', 'true');
    const pill = document.createElement('div'); // a small dark pill: the stars read over the map's light ground too
    pill.append(this.word);
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('span');
      s.textContent = '★';
      this.stars.push(s);
      pill.append(s);
    }
    this.box.append(pill);
    this.edge.id = 'wanted-edge';
    this.edge.hidden = true;
    this.edge.setAttribute('aria-hidden', 'true');
    this.ring.id = 'wanted-ring';
    this.ring.hidden = true;
    this.ring.setAttribute('aria-hidden', 'true');
    document.body.append(this.box, this.edge, this.ring);
    addEventListener('resize', () => this.lv > 0 && this.place());
    onLang(() => this.lv > 0 && this.paint());
  }

  /** The level (0 to 3, checked) and whether an officer sees you now. */
  set(lv: unknown, seen: unknown): void {
    const n = Number.isInteger(lv) ? Math.max(0, Math.min(3, lv as number)) : 0;
    if (n > this.lv) this.up();
    this.lv = n;
    this.seen = seen === true;
    this.paint();
  }

  get level(): number {
    return this.lv;
  }

  /** A star added: the pill pops and flashes for a moment, with the alarm. */
  private up(): void {
    this.box.classList.remove('up');
    void this.box.offsetWidth; // start the animation again when stars come quickly after each other
    this.box.classList.add('up');
    clearTimeout(this.upTimer);
    this.upTimer = window.setTimeout(() => this.box.classList.remove('up'), 1600);
    this.alarm();
  }

  /** Beside the minimap, and the ring round it, from where the minimap is now (its size differs per device). */
  private place(): void {
    const r = document.getElementById('minimap')?.getBoundingClientRect();
    const shown = !!r && r.width > 0;
    this.ring.hidden = this.lv === 0 || !shown;
    if (!shown) {
      this.box.style.top = `calc(18px + env(safe-area-inset-top, 0px))`;
      this.box.style.left = '';
      this.box.style.right = `calc(24px + env(safe-area-inset-right, 0px))`;
      this.box.style.width = '';
      return;
    }
    // Beside the minimap, on its left, level with its lower part: inside it the expand button sits, under it the kill feed.
    const h = this.box.offsetHeight || 26;
    Object.assign(this.box.style, { top: `${r.bottom - h - 10}px`, left: 'auto', right: `${innerWidth - r.left + 8}px`, width: '' });
    Object.assign(this.ring.style, { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` });
  }

  private paint(): void {
    this.box.hidden = this.lv === 0;
    this.word.textContent = t('wanted.word');
    if (this.lv > 0) this.place();
    else this.ring.hidden = true;
    this.box.classList.toggle('search', this.lv > 0 && !this.seen);
    this.ring.classList.toggle('search', !this.seen); // out of sight: a slower pulse
    this.stars.forEach((s, i) => s.classList.toggle('on', i < this.lv));
    this.edge.hidden = this.lv === 0 || !this.seen;
  }

  /** Becoming wanted, or one star more: a short rising two-note alert, clearer than the chirp, still short. */
  private alarm(): void {
    const ctx = sound.context();
    const out = sound.out();
    if (!ctx || !out) return;
    const t0 = ctx.currentTime;
    for (const [at, f] of [[0, 740], [0.13, 988]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(0.035, t0 + at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.12);
      o.connect(g).connect(out);
      o.start(t0 + at);
      o.stop(t0 + at + 0.13);
    }
  }

  /** A short two-tone chirp, quiet, as the first officer comes (a siren's "whoop" once, not a wail). */
  siren(): void {
    const ctx = sound.context();
    const out = sound.out();
    if (!ctx || !out) return;
    const t0 = ctx.currentTime;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.03);
    g.gain.setValueAtTime(0.05, t0 + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
    lp.connect(g).connect(out);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    // Up and down twice: whoop-whoop.
    o.frequency.setValueAtTime(600, t0);
    o.frequency.exponentialRampToValueAtTime(1100, t0 + 0.16);
    o.frequency.exponentialRampToValueAtTime(650, t0 + 0.32);
    o.frequency.exponentialRampToValueAtTime(1100, t0 + 0.48);
    o.frequency.exponentialRampToValueAtTime(700, t0 + 0.66);
    o.connect(lp);
    o.start(t0);
    o.stop(t0 + 0.72);
  }

  /** The cuffs close: two soft metal clicks. */
  cuffs(): void {
    const ctx = sound.context();
    const out = sound.out();
    if (!ctx || !out) return;
    for (const at of [0, 0.14]) {
      const t0 = ctx.currentTime + at;
      const len = Math.floor(ctx.sampleRate * 0.03);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len / 6));
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      bp.Q.value = 4;
      const g = ctx.createGain();
      g.gain.value = 0.25;
      src.connect(bp).connect(g).connect(out);
      src.start(t0);
    }
  }
}
