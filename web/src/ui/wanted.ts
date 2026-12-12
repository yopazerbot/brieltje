import { sound } from '../sound';
import './wanted.css';

/**
 * The wanted mark (the village police, shared/police.mjs; together the server's `wanted`, alone world/police.ts): one to
 * three small stars along the bottom of the minimap, as GTA shows its wanted level, and nothing at all when nobody looks
 * for you. While an officer sees you a faint red and blue glow pulses along the top edge of the screen; out of their
 * sight the stars blink slowly, as GTA's do while the police search. No card, no words over the game (Yoshi dislikes
 * screens during play). Plain CSS (opacity only, on two small elements), so it costs nothing on Low or a phone.
 * Sounds made in code: a short, quiet siren chirp as the first officer comes, and a soft double click of the cuffs.
 */
export class WantedMark {
  private box = document.createElement('div');
  private edge = document.createElement('div');
  private stars: HTMLSpanElement[] = [];
  private lv = 0;
  private seen = false;

  constructor() {
    this.box.id = 'wanted';
    this.box.hidden = true;
    this.box.setAttribute('aria-hidden', 'true');
    const pill = document.createElement('div'); // a small dark pill: the stars read over the map's light ground too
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
    document.body.append(this.box, this.edge);
  }

  /** The level (0 to 3, checked) and whether an officer sees you now. */
  set(lv: unknown, seen: unknown): void {
    const n = Number.isInteger(lv) ? Math.max(0, Math.min(3, lv as number)) : 0;
    this.lv = n;
    this.seen = seen === true;
    this.paint();
  }

  get level(): number {
    return this.lv;
  }

  private paint(): void {
    this.box.hidden = this.lv === 0;
    this.box.classList.toggle('search', this.lv > 0 && !this.seen);
    this.stars.forEach((s, i) => s.classList.toggle('on', i < this.lv));
    this.edge.hidden = this.lv === 0 || !this.seen;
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
