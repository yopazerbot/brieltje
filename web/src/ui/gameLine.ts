import type { Score } from '../toys/play';
import './gameLine.css';

/**
 * How a game in a café stands, at the top of the screen for as long as you play it (toys/play.ts): who has what, whose
 * turn it is and the darts they have left, and beside it what the last throw or shot did. In the slot of the games' bar
 * (#modebar), which is empty then: no game mode is on while you play darts. Text only through textContent.
 */
export class GameLine {
  private readonly root = document.createElement('div');
  private last = '';

  constructor(parent: HTMLElement) {
    this.root.id = 'game-line';
    this.root.hidden = true;
    parent.append(this.root);
  }

  set(s: Score | null): void {
    const now = s ? JSON.stringify(s) : '';
    if (now === this.last) return;
    const was = this.last;
    this.last = now;
    this.root.hidden = !s;
    if (!s) return;
    const el = (tag: string, name: string, text = '') => {
      const e = document.createElement(tag);
      e.className = name;
      if (text) e.textContent = text;
      return e;
    };
    const seats = s.seats.map((q) => {
      const seat = el('span', `seat${q.up ? ' up' : ''}${q.best ? ' best' : ''}`);
      seat.append(el('span', 'who', q.name), el('b', '', q.n));
      if (q.darts !== undefined) {
        const left = el('span', 'darts');
        for (let i = 0; i < 3; i++) left.append(el('i', i < q.darts ? 'on' : ''));
        seat.append(left);
      }
      if (q.won) {
        const won = el('span', 'won');
        for (let i = 0; i < Math.min(q.won, 5); i++) won.append(el('i', ''));
        seat.append(won);
      }
      return seat;
    });
    const note = el('span', `note${s.fresh ? ' fresh' : ''}`);
    note.hidden = !s.note && !s.says;
    if (s.note) note.append(el('span', s.fresh && !was.includes(JSON.stringify(s.note)) ? 'now' : '', s.note));
    if (s.says) note.append(el('span', `says${was.includes(JSON.stringify(s.says)) ? '' : ' now'}`, `“${s.says}”`));
    this.root.replaceChildren(...seats, note);
  }
}
