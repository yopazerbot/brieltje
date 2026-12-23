/**
 * What a match between two teams calls out as it goes: you take the lead or lose it, one tag short of winning, the last
 * minute with how you stand, and the last ten seconds. Big team shooters do it with a voice; here a short banner
 * (ui/hud.ts announce) and a few soft notes, no card over the game. Pure: the page's view of the game in, the calls out.
 */
export interface MatchNow {
  /** The team deathmatch, or a flag game (its captures have lines and sounds of their own: ui/flagHud.ts) */
  kind: 'teams' | 'flag';
  /** The part of the game this is: another round is a match of its own (Attack and defend) */
  round: string;
  playing: boolean;
  /** ms left on the clock */
  left: number;
  mine: number;
  theirs: number;
  /** The score that wins, or null (the clock decides) */
  goal: number | null;
}
export type MatchCall = 'lead' | 'lost' | 'level' | 'nearly' | 'nearlyThem' | 'minute' | 'tick';

/** No lead is called before this many tags in all: at first it changes with every one. */
const LEAD_FROM = 4;
/** This many short of the goal is called (fewer in a short match). */
const nearly = (goal: number) => Math.max(1, Math.min(3, Math.floor(goal / 5)));
/** ms between two calls about the lead: it can change with every tag. */
const LEAD_EVERY = 8000;
const MINUTE = 60_000;

export class MatchCalls {
  private before: MatchNow | null = null;
  private said = new Set<string>();
  /** Who was ahead after the last tag: 1 you, -1 them, 0 level */
  private ahead = 0;
  /** The clock when the lead was last called */
  private leadAt = Infinity;
  private second = 0;

  /** The calls for this moment, most urgent first (usually none). `now` null: no match, or you are in neither team. */
  step(now: MatchNow | null): MatchCall[] {
    const was = this.before;
    this.before = now;
    if (!now || !now.playing) {
      if (!now) this.reset();
      return [];
    }
    if (!was || was.kind !== now.kind || was.round !== now.round || !was.playing || now.mine < was.mine || now.theirs < was.theirs) {
      // A new match, or one joined halfway: what already happened is not called.
      this.reset();
      this.ahead = Math.sign(now.mine - now.theirs);
      if (now.left <= MINUTE) this.said.add('minute');
      if (now.goal && now.goal - now.mine <= nearly(now.goal)) this.said.add('nearly');
      if (now.goal && now.goal - now.theirs <= nearly(now.goal)) this.said.add('nearlyThem');
      return [];
    }
    const out: MatchCall[] = [];
    const once = (call: MatchCall) => {
      if (this.said.has(call)) return;
      this.said.add(call);
      out.push(call);
    };
    if (now.goal) {
      if (now.goal - now.mine <= nearly(now.goal) && now.mine < now.goal) once('nearly');
      if (now.goal - now.theirs <= nearly(now.goal) && now.theirs < now.goal) once('nearlyThem');
    }
    if (now.left <= MINUTE && now.left > MINUTE - 5000) once('minute');
    if (now.kind === 'teams' && !out.length && now.mine + now.theirs >= LEAD_FROM && (now.mine !== was.mine || now.theirs !== was.theirs)) {
      const ahead = Math.sign(now.mine - now.theirs);
      const call = ahead === 0 ? 'level' : ahead !== this.ahead ? (ahead > 0 ? 'lead' : 'lost') : null;
      if (call && this.leadAt - now.left >= LEAD_EVERY) {
        out.push(call);
        this.leadAt = now.left;
      }
      this.ahead = ahead;
    }
    const second = Math.ceil(now.left / 1000);
    if (second !== this.second && second <= 10 && second >= 1) out.push('tick');
    this.second = second;
    return out;
  }

  private reset(): void {
    this.said.clear();
    this.ahead = 0;
    this.leadAt = Infinity;
    this.second = 0;
  }
}
