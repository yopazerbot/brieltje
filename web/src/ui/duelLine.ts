/**
 * The Zombies duel's live line (server/duel.mjs): one small line under the game's bar, "Blue wave 6 · Red wave 5",
 * on every page in both rooms (Yoshi, 16 Nov 2026: no cards over the game while playing). In the warm-up a team's best
 * wave beside its wave after it started again, and the clock; in the final the team that is out with its mark, and the
 * zombies beaten by the other while it tries to pass it; at the end the winner, for the ten seconds the result shows.
 * Zombies in rooms (two to four rooms): the page's own room, the one ahead and the clock, "You: room 2, wave 7 ·
 * Ahead: room 1, wave 8 · 12:30 left"; for who is in none of them each room's wave.
 * Everything in it comes from the server; it goes in with textContent only.
 */
import { t, onLang } from '../i18n';
import type { DuelSide, DuelView } from '../net/client';

const TEAM: Partial<Record<DuelSide, 'eteam.blue' | 'eteam.red'>> = { blue: 'eteam.blue', red: 'eteam.red' };
/** Zombies in rooms: 'r2' is room 2 (server/nightRooms.mjs ROOM_SIDES); null for a duel's team. */
export const roomNumber = (side: string | null | undefined): number | null => (side && /^r[1-4]$/.test(side) ? Number(side[1]) : null);

export class DuelLine {
  private el = document.getElementById('duel-line')!;
  private view: DuelView | null = null;
  /** When the server's `ms` runs out, on this page's clock */
  private ends = 0;
  /** The room this page plays in, or null (src/ui/rooms.ts current; set by main.ts) */
  room: () => string | null | undefined = () => null;

  constructor() {
    onLang(() => this.draw());
  }

  /** The server's line, or null: no duel (any more), or a page that just connected somewhere new. */
  set(view: DuelView | null | undefined): void {
    this.view = view ?? null;
    this.ends = performance.now() + (this.view?.ms ?? 0);
    this.draw();
  }

  /** Every frame (the clock): drawn again only when its text changes. */
  update(): void {
    if (this.view) this.draw();
  }

  private draw(): void {
    const v = this.view;
    this.el.classList.toggle('hidden', !v);
    this.el.classList.toggle('done', v?.phase === 'done');
    if (!v) return;
    const text = (v.kind === 'rooms' ? this.rooms(v) : this.teams(v)).join(' · ');
    if (this.el.textContent !== text) this.el.textContent = text;
  }

  private get left(): string {
    return t('duel.left', { time: clock(Math.max(0, this.ends - performance.now())) });
  }

  /** The rooms nobody passed: the best wave, then the zombies beaten (server/duel.mjs ahead); none while every room is level. */
  private rooms(v: DuelView): string[] {
    const over = (a: DuelView['sides'][number], b: DuelView['sides'][number]) => a.best > b.best || (a.best === b.best && a.beaten > b.beaten);
    const top = v.sides.filter((s) => !v.sides.some((x) => over(x, s)));
    const ahead = top.length < v.sides.length ? top : [];
    const list = ahead.map((s) => roomNumber(s.team)).join(', ');
    if (v.phase === 'done') return [ahead.length > 1 ? t('rooms.share', { list }) : ahead.length ? t('rooms.won', { r: list }) : t('duel.draw'), ...v.sides.map((s) => t('rooms.side', { r: roomNumber(s.team) ?? 0, n: s.best }))];
    const mine = v.sides.find((s) => s.team === this.room());
    if (!mine) return [...v.sides.map((s) => t(s.best > s.wave ? 'rooms.sideBest' : 'rooms.side', { r: roomNumber(s.team) ?? 0, n: s.wave, best: s.best })), this.left];
    const you = t(mine.best > mine.wave ? 'rooms.youBest' : 'rooms.you', { r: roomNumber(mine.team) ?? 0, n: mine.wave, best: mine.best });
    if (!ahead.length) return [you, this.left];
    return [you, ahead.length === 1 && ahead[0] === mine ? t('rooms.youLead') : t('rooms.ahead', { list, n: ahead[0].best }), this.left];
  }

  private teams(v: DuelView): string[] {
    const someoneOut = v.sides.some((s) => s.out);
    const parts = v.sides.map((s) => {
      const team = t(TEAM[s.team] ?? 'eteam.blue');
      if (s.out) return t('duel.sideOut', { team, n: s.wave, k: s.beaten });
      if (v.kind === 'final' && someoneOut) return t('duel.sideBeaten', { team, n: s.wave, k: s.beaten });
      if (s.best > s.wave) return t('duel.sideBest', { team, n: s.wave, best: s.best });
      return t('duel.side', { team, n: s.wave });
    });
    if (v.phase === 'done') parts.unshift(v.winner === 'draw' || !v.winner ? t('duel.draw') : t('duel.won', { team: t(TEAM[v.winner] ?? 'eteam.blue') }));
    else if (v.kind === 'warmup') parts.push(this.left);
    return parts;
  }
}

function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
