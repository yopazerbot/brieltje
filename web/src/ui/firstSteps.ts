/**
 * First steps (Yoshi, 24 Dec 2026: the first minutes should "feel smooth, uninterrupted, low friction"): one small line
 * low in the view with the one thing a new player doesn't seem to have found yet, instead of a card or a board across the
 * game. It asks nothing, takes no click and goes by itself:
 *
 * - `move`: standing still for a while after coming down; gone once you walk.
 * - `sprint`: having walked a way without running once; gone once you run, or after a while.
 * - `todo`: after some calm play, where the Things to do board is (ui/thingsBoard.ts; before, it opened by itself).
 *
 * Who does a thing without being told never sees its line. What was learned is kept on this device (localStorage
 * STORE); `todo` comes back on a few visits until the board was opened once. The rules only: main.ts says what the
 * player does each frame and draws the line.
 */
export const STORE = 'briel.steps';
/** The board's "Don't show this again" from before (24 Dec 2026): still kept to. */
const OLD_OFF = 'briel.thingsToDo';

export type Step = 'move' | 'sprint' | 'todo';
export interface Doing {
  /** A quiet moment on foot: no menu, card, prompt, game or host's word, alive, on the ground, the mouse captured. */
  calm: boolean;
  /** Metres walked since the last frame. */
  walked: number;
  sprinting: boolean;
}

/** Seconds standing still before `move`; metres that count as walking. */
const STILL = 2.5;
const WALKED = 3;
/** Metres walked without running before `sprint`; seconds of it that count as running. */
const FAR = 25;
const RAN = 0.6;
/** Seconds of calm play before `todo`, and the visits that show it at most. */
const SETTLED = 14;
const VISITS = 3;
/** Seconds a line stays at most (`move` stays until you walk). */
const SHOWN = { move: Infinity, sprint: 9, todo: 12 };

type Kept = Pick<Storage, 'getItem' | 'setItem'>;

export class FirstSteps {
  showing: Step | null = null;
  private known = new Set<string>();
  private visits = 0;
  private walked = 0;
  private still = 0;
  private ran = 0;
  private quiet = 0;
  private shown = 0;
  /** `todo` had its time on this visit, and counted as one of its visits. */
  private done = false;
  private counted = false;
  private kept: Kept | null;

  constructor(kept: Kept | null) {
    this.kept = kept;
    try {
      const v = JSON.parse(kept?.getItem(STORE) ?? '{}') as { known?: unknown; visits?: unknown };
      if (Array.isArray(v.known)) for (const k of v.known) this.known.add(String(k));
      if (typeof v.visits === 'number') this.visits = v.visits;
      if (kept?.getItem(OLD_OFF) === 'off') this.known.add('todo');
    } catch {
      // storage blocked or an old value: everything is new
    }
  }

  /** Has walked a few steps on the ground on this visit: from then on the village may offer things (a route's race). */
  get settled(): boolean {
    return this.walked >= FAR / 2;
  }

  /** Every frame of play: the line to show now, or null. */
  step(dt: number, now: Doing): Step | null {
    this.walked += now.walked;
    if (now.sprinting && now.walked > 0) this.ran += dt;
    if (this.walked >= WALKED) this.learned('move');
    if (this.ran >= RAN) this.learned('sprint');
    if (!now.calm) {
      this.still = 0;
      return (this.showing = null);
    }
    this.quiet += dt;
    this.still = now.walked > 0 ? 0 : this.still + dt;
    if (this.showing) {
      this.shown += dt;
      if (this.known.has(this.showing) || this.shown > SHOWN[this.showing]) {
        if (this.showing === 'sprint') this.learned('sprint');
        if (this.showing === 'todo') this.done = true;
        this.showing = null;
      }
      return this.showing;
    }
    const next = !this.known.has('move') && this.still >= STILL ? 'move'
      : !this.known.has('sprint') && this.walked >= FAR ? 'sprint'
        : !this.known.has('todo') && !this.done && this.visits < VISITS && this.quiet >= SETTLED && this.known.has('move') ? 'todo' : null;
    if (next) {
      this.shown = 0;
      if (next === 'todo' && !this.counted) {
        this.counted = true;
        this.visits += 1;
        this.keep();
      }
    }
    return (this.showing = next);
  }

  /** Done without being told, or told: never shown again on this device. */
  learned(step: Step): void {
    if (this.known.has(step)) return;
    this.known.add(step);
    this.keep();
  }

  private keep(): void {
    try {
      this.kept?.setItem(STORE, JSON.stringify({ known: [...this.known], visits: this.visits }));
    } catch {
      // storage blocked: for this visit
    }
  }
}

/** Draws the line in `el`: the key or button, and what it does (text only); null fades it out. */
export function drawStep(el: HTMLElement, line: { key: string; text: string } | null): void {
  const said = line ? `${line.key}\n${line.text}` : '';
  if ((el.dataset.said ?? '') === said) return;
  el.dataset.said = said;
  el.classList.toggle('show', !!line);
  if (!line) return; // its words stay while it fades
  const cap = document.createElement('kbd');
  cap.textContent = line.key;
  const text = document.createElement('span');
  text.textContent = line.text;
  el.replaceChildren(cap, text);
}
