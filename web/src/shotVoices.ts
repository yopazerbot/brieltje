/**
 * The others' shots as the page hears them (weapon.ts remoteShot): how far they carry, how loud they arrive, and how
 * many sound at once. A LAN night of thirty in a team match fires hundreds of shots a second; each one heard is a
 * handful of audio nodes, and the HRTF panner (the ears' own filtering) is the dearest of them. So:
 *
 * - a shot farther than its reach is not heard at all (the panner holds it at its 120 m level anyway);
 * - beyond PRECISE_M the cheap 'equalpower' panning: so far off, nobody hears the difference;
 * - at most MAX_VOICES at once: a new one louder than the quietest takes its place (the oldest of equals),
 *   a quieter one is not played.
 *
 * Logic only, so node can test it (shotVoices.test.mjs).
 */

/** The most shots of others heard at once */
export const MAX_VOICES = 16;
/** Up to here (m) a shot is placed with HRTF; beyond, with the cheaper equalpower panning */
export const PRECISE_M = 25;
/** How far (m) a shot is heard: the loud guns (a larger reference distance) carry further */
export const reachOf = (ref: number): number => (ref >= 8 ? 200 : 120);

/** How loud a shot arrives (0 to 1, times `volume`), as the panner's inverse distance model has it (sound.ts at). */
export function loudness(distance: number, ref: number, volume = 1, rolloff = 1.1, max = 120): number {
  const d = Math.min(Math.max(distance, ref), max);
  return (volume * ref) / (ref + rolloff * (d - ref));
}

export interface Voice {
  /** How loud it arrives */
  loud: number;
  /** When it has ended (the audio clock, s) */
  end: number;
  /** Silences it at once */
  stop: () => void;
}

/** The shots of others sounding now, at most `cap`. */
export class Voices {
  private list: Voice[] = [];
  readonly cap: number;
  constructor(cap = MAX_VOICES) {
    this.cap = cap;
  }

  get size(): number {
    return this.list.length;
  }

  /** Whether a shot of loudness `loud` may sound at `now`: the ended ones go, and at the cap the quietest (the oldest of equals) makes room for a louder one. */
  admit(loud: number, now: number): boolean {
    this.list = this.list.filter((v) => v.end > now);
    if (this.list.length < this.cap) return true;
    let q = 0;
    for (let i = 1; i < this.list.length; i++) {
      const v = this.list[i];
      if (v.loud < this.list[q].loud || (v.loud === this.list[q].loud && v.end < this.list[q].end)) q = i;
    }
    if (this.list[q].loud > loud) return false;
    this.list[q].stop();
    this.list.splice(q, 1);
    return true;
  }

  add(v: Voice): void {
    this.list.push(v);
  }
}
