/**
 * An opponent's name in a game of two teams: over their head only while you can see them. A name is drawn over everything,
 * so it floated through every wall at any distance: who waits round the corner, and how many (20 Feb 2027's game night).
 * Your own side keeps its names through walls, and so does a game without teams.
 *
 * Whether you see them is looked at in turns: LOOKS players a frame at most, the longest waiting first, each once in
 * TURN_MS, one line to one part of them: the head, else at the next looks one shoulder and the other. A name comes once
 * every look for SURE_MS saw them, so one running past a gap or a corner doesn't flash up; it stays LAST_MS after the last
 * look that did, so a pole or the slats of a fence don't make it flicker.
 */
export const NAME = { TURN_MS: 120, LOOKS: 2, SURE_MS: 220, LAST_MS: 500, FADE_MS: 150, FORGET_MS: 3000 } as const;

/** The head and both shoulders: [m over the feet, m to the side as you see them]. */
const PARTS = [[1.65, 0], [1.25, 0.22], [1.25, -0.22]] as const;

export interface At {
  x: number;
  y: number;
  z: number;
}

interface Look {
  /** Where they are now: their feet, how much lower the head is than standing, in a car's seat */
  at: At;
  low: number;
  seated: boolean;
  asked: number;
  looked: number;
  /** Since when every look saw them, or null */
  since: number | null;
  /** The part looked at (PARTS), and how many looks in a row met something solid */
  part: number;
  missed: number;
  saw: number;
  on: boolean;
  share: number;
}

export class NameSight {
  private readonly looks = new Map<string, Look>();
  private readonly a: At = { x: 0, y: 0, z: 0 };

  /** `sees(eye, point)`: nothing solid between the two (main.ts: the world's blocks and the ground). */
  private readonly sees: (eye: At, point: At) => boolean;

  constructor(sees: (eye: At, point: At) => boolean) {
    this.sees = sees;
  }

  /** How much of the name of `name` is drawn now, 0 to 1. Asked each frame for every opponent; the look itself comes in its turn. */
  share(name: string, at: At, low: number, seated: boolean, now: number, dt: number): number {
    let l = this.looks.get(name);
    if (!l) this.looks.set(name, (l = { at: { x: 0, y: 0, z: 0 }, low, seated, asked: now, looked: -Infinity, since: null, part: 0, missed: 0, saw: -Infinity, on: false, share: 0 }));
    l.at.x = at.x;
    l.at.y = at.y;
    l.at.z = at.z;
    l.low = low;
    l.seated = seated;
    l.asked = now;
    if (l.on && now - l.saw > NAME.LAST_MS) l.on = false;
    const step = (dt * 1000) / NAME.FADE_MS;
    l.share = l.on ? Math.min(1, l.share + step) : Math.max(0, l.share - step);
    return l.share;
  }

  /** This frame's looks, from `eye` (the camera). */
  turn(eye: At, now: number): void {
    for (let i = 0; i < NAME.LOOKS; i++) {
      let next: Look | null = null;
      for (const [name, l] of this.looks) {
        if (now - l.asked > NAME.FORGET_MS) this.looks.delete(name); // gone, or no opponent any more
        else if (now - l.looked >= NAME.TURN_MS && (!next || l.looked < next.looked)) next = l;
      }
      if (!next) return;
      next.looked = now;
      if (this.seen(eye, next)) {
        next.saw = now;
        next.missed = 0;
        next.since ??= now;
        if (now - next.since >= NAME.SURE_MS) next.on = true;
      } else {
        next.part = (next.part + 1) % PARTS.length;
        if (++next.missed >= PARTS.length) next.since = null;
      }
    }
  }

  /** Whether the part of them whose turn it is is in sight; in a seat a little higher (a car's roof over them). */
  private seen(eye: At, l: Look): boolean {
    const { a } = this;
    const [up, side] = PARTS[l.part];
    const [dx, dz] = [l.at.x - eye.x, l.at.z - eye.z];
    const far = Math.hypot(dx, dz) || 1;
    a.x = l.at.x - (dz / far) * side;
    a.y = l.at.y + up + (l.seated ? 0.25 : -l.low);
    a.z = l.at.z + (dx / far) * side;
    return this.sees(eye, a);
  }
}
