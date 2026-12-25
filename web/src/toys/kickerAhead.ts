import { copy, FPS, frame, Kicker, Moves, PUSH, SAMPLES, steer, table, WRAP, type KickerShot, type KickerTable, type Told } from '../../shared/kicker.mjs';

/**
 * The table football as your page plays it (toys/kicker.ts; the rules and the ball: shared/kicker.mjs). Alone it runs the
 * game itself. Together the server does, and what it says is a moment old when it gets here: so this works the table out
 * ahead of it, with your own hands' moves (the server plays them in the same frames) and the other's rods going on as they
 * went. Every word of the server's sets it right, from the frame that word is about up to now; where the ball then lies
 * elsewhere, it glides there. Your men answer at once, and a ball at their feet as well.
 */

/** Frames your moves should reach the server before it plays them: one of its ticks (6) and some for an uneven line. */
const EARLY = 11;
/** Frames ahead of its word when you only watch */
const WATCH = 3;
/** Frames the other's rods go on as they went */
const ON = 7;
/** s without a word: it stands still */
const LOST = 1.2;
const KEPT = 256;
const NONE = [0, 0] as const;

export class Ahead {
  readonly w: KickerTable = table();
  score: [number, number] = [0, 0];
  won = -1;
  /** Frames until the ball comes in; 0 while it is in play */
  next = 0;
  /** What is heard, as it happens here; goals and the ball coming in only when the server says so */
  told: Told | null = null;
  /** The ball as it is drawn */
  readonly ball: [number, number] = [0, 0];
  /** 0 red, 1 blue, -1: you watch */
  side = -1;

  private here: Kicker | null = null;
  private word: KickerShot | null = null;
  private was: KickerShot | null = null;
  private f = 0;
  private part = 0;
  private rate = 1;
  private since = 9;
  private off: [number, number] = [0, 0];
  /** Your moves by frame, four numbers each: the left hand's slide (counted on) and turn (mrad), the right one's */
  private readonly m = new Array<number>(4 * KEPT).fill(0);
  private from = 0;
  private sent = 0;
  private readonly push: [number, number] = [0, 0];
  private readonly v = [0, 0, 0, 0];
  private readonly ts = new Array<number>(8).fill(0);
  private readonly ta = new Array<number>(8).fill(0);

  /** Alone: the game runs here. `level`: how well the computer plays; `side`: where you stand. */
  alone(name: string, level: number, side: 0 | 1): void {
    this.here = new Kicker(1 + Math.floor(Math.random() * 1e6));
    this.here.join(name, level, side);
    this.side = side;
    this.begin();
    this.here.told = (k, v, x, y) => this.told?.(k, v, x, y);
  }

  /** Together: the server runs it. */
  begin(): void {
    this.word = this.was = null;
    this.f = this.part = this.from = this.sent = this.push[0] = this.push[1] = 0;
    this.m.fill(0);
    this.off = [0, 0];
    this.since = 9;
    this.rate = 1;
  }

  end(): void {
    this.here = null;
    this.side = -1;
    this.begin();
    Object.assign(this.w, table());
    this.score = [0, 0];
    this.won = -1;
  }

  /** The server's word, a few numbers twenty times a second. */
  hear(k: unknown): void {
    if (this.here) return;
    const s = Kicker.read(k);
    if (!s || (this.word && s.f <= this.word.f && s.f > this.word.f - 600)) return;
    const before = this.word;
    this.was = before;
    this.word = s;
    this.since = 0;
    if (before) {
      if (s.score[0] > before.score[0] || s.score[1] > before.score[1]) this.told?.('goal', s.score[0] > before.score[0] ? 1 : 2, s.w.b[0], s.w.b[1]);
      if (s.w.on && !before.w.on) this.told?.('in', 1, s.w.b[0], s.w.b[1]);
    }
    this.score = s.score;
    this.won = s.won;
    this.next = s.next;
    // Which frame is it here?
    if (this.side < 0) {
      const to = s.f + WATCH;
      if (!before || Math.abs(to - this.f) > 30) this.f = to;
      this.rate = 1 + Math.max(-0.08, Math.min(0.08, (to - this.f) * 0.015));
    } else {
      const early = s.ahead[this.side];
      if (!this.from || early === 0) {
        // It hasn't had any of your moves yet: a guess, set right by its next words.
        if (!this.from || this.f < s.f + 4 || this.f > s.f + 90) this.jump(s.f + EARLY + 8);
      } else if (Math.abs(EARLY - early) > 14) this.jump(Math.max(s.f + 4, this.f + EARLY - early));
      this.rate = 1 + Math.max(-0.06, Math.min(0.06, (EARLY - early) * 0.008));
    }
    // From the frame it speaks of up to now, once more.
    const [x, y] = [this.w.b[0] + this.off[0], this.w.b[1] + this.off[1]];
    const on = this.w.on;
    copy(s.w, this.w);
    for (let f = s.f + 1; f <= this.f; f++) this.play(f, null);
    const [dx, dy] = [x - this.w.b[0], y - this.w.b[1]];
    this.off = on && this.w.on && Math.hypot(dx, dy) < 0.25 ? [dx, dy] : [0, 0];
  }

  private jump(f: number): void {
    this.f = Math.round(f);
    this.from = this.f + 1;
    this.sent = this.f;
    this.mark(this.f, [this.push[0], 0, this.push[1], 0]);
  }

  /** A frame of the table worked out here: your own hands, and the others' as they went. */
  private play(f: number, told: Told | null): void {
    const { w, ts, ta } = this;
    const [s, was] = [this.word!, this.was];
    const by = was ? Math.max(1, s.f - was.f) : 1;
    const go = was && f - s.f <= ON ? 1 / by : 0;
    for (let i = 0; i < 8; i++) {
      ts[i] = w.s[i] + (was ? (s.w.s[i] - was.w.s[i]) * go : 0);
      ta[i] = w.a[i] + (was ? (s.w.a[i] - was.w.a[i]) * go : 0);
      if (ta[i] > 1.75 || ta[i] < -1.75) ta[i] = w.a[i];
    }
    if (this.side >= 0) {
      const [i, j] = [4 * (f % KEPT), 4 * ((f - 1 + KEPT) % KEPT)];
      const { m, v } = this;
      const known = f > this.from;
      for (const h of [0, 2]) {
        v[h] = known ? gap(m[i + h], m[j + h]) * PUSH : 0;
        v[h + 1] = known ? m[i + h + 1] / 1000 : 0;
      }
      steer(w, this.side, v, ts, ta);
    }
    frame(w, ts, ta, told ?? undefined);
  }

  /** Your hands at frame `f`. */
  private mark(f: number, v: readonly number[]): void {
    for (let j = 0; j < 4; j++) this.m[4 * (f % KEPT) + j] = v[j];
  }

  /** The same on the way from `was` to `to`, `k` of it done: slides and turns spread evenly over the frames that pass. */
  private readonly way = [0, 0, 0, 0];
  private between(was: readonly number[], to: readonly number[], k: number): readonly number[] {
    for (const h of [0, 2]) {
      this.way[h] = Math.round(was[h] + gap(to[h], was[h]) * k + WRAP) % WRAP;
      this.way[h + 1] = Math.round(was[h + 1] + (to[h + 1] - was[h + 1]) * k);
    }
    return this.way;
  }

  /** One frame of the screen, and what your hands did in it: how far each slid (m towards you) and how far it is turned (rad), left and right. */
  step(dt: number, slid: readonly number[] = NONE, turned: readonly number[] = NONE): void {
    const { push } = this;
    for (const j of [0, 1]) push[j] = (((push[j] + slid[j] / PUSH) % WRAP) + WRAP) % WRAP;
    const to = [Math.floor(push[0]), Math.round(turned[0] * 1000), Math.floor(push[1]), Math.round(turned[1] * 1000)];
    this.part += Math.min(dt, 0.1) * FPS * (this.here ? 1 : this.rate);
    const n = Math.floor(this.part);
    this.part -= n;
    const at = 4 * ((this.here ? this.here.f : this.f) % KEPT), was = this.m.slice(at, at + 4);
    if (this.here) {
      const g = this.here;
      for (let i = 1; i <= n; i++) {
        const v = this.between(was, to, i / n);
        this.mark(g.f + 1, v);
        (g as unknown as { moves: Moves[] }).moves[this.side].put(g.f + 1, v);
        g.play();
      }
      copy(g.w, this.w);
      this.score = [g.score[0], g.score[1]];
      this.won = g.won;
      this.next = g.next ? Math.max(0, g.next - g.f) : 0;
      this.ball[0] = this.w.b[0];
      this.ball[1] = this.w.b[1];
      return;
    }
    this.since += dt;
    if (!this.word || this.since > LOST) return;
    for (let i = 1; i <= n; i++) {
      const f = ++this.f;
      if (this.side >= 0) this.mark(f, this.between(was, to, i / n));
      this.play(f, this.told ? (k, v, x, y) => k !== 'goal' && this.told!(k, v, x, y) : null);
    }
    const k = Math.exp(-dt * 13);
    this.off[0] *= k;
    this.off[1] *= k;
    this.ball[0] = this.w.b[0] + this.off[0];
    this.ball[1] = this.w.b[1] + this.off[1];
  }

  /** Your moves since you last sent them, for the server; null when there are none yet. */
  send(): { f: number; v: number[] } | null {
    if (this.here || this.side < 0 || !this.word || this.f <= this.sent) return null;
    const n = Math.min(SAMPLES, this.f - this.sent);
    const v: number[] = [];
    for (let f = this.f - n + 1; f <= this.f; f++) v.push(...this.m.slice(4 * (f % KEPT), 4 * (f % KEPT) + 4));
    this.sent = this.f;
    return { f: this.f, v };
  }

  /** Whether there is a table to be seen: alone, or the server spoke lately. */
  get live(): boolean {
    return !!this.here || (!!this.word && this.since < LOST);
  }
}

const gap = (a: number, b: number): number => ((((a - b + WRAP / 2) % WRAP) + WRAP) % WRAP) - WRAP / 2;
