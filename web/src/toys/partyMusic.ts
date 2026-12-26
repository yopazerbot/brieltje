import { dayNow, seasonOn } from '../world/season';
import { band, type Band } from './bandSound';
import type { Voice } from './bandSynth';
import { medley, type Player, type Sound } from './partyTune';
import { AUDIENCE, struckAt } from './stage';
import type { At } from './tones';

/**
 * The party's music as it sounds (toys/party.ts): the band's evening (partyTune.ts) out of the hall's two loudspeakers, a
 * little ahead of time on the sound's own clock, so that a slow frame is not heard. Each page plays it from how long the
 * party has been on: whoever comes in later falls in where it is by then. Somebody at the drums on the stage has the drums
 * to themselves, and at the keyboard the tune, which only hums along under theirs. The hidden party in the church plays its
 * own through the same (toys/churchMusic.ts).
 */

/** s ahead of time that sounds are given to the sound's clock */
const AHEAD = 0.3;
/** s after somebody's last blow or key until the band has theirs back; what is left of the tune under somebody's own */
const REST = 2.5;
const UNDER = 0.3;
/** Of the loudspeakers with the Music setting half way, where it is to begin with; and at most */
const LOUD = 0.36;
const MOST = 0.6;
const CLAPS = 0.26;

/** What is played, out of which loudspeakers, and where those who clap stand. */
export interface Evening {
  band: Band;
  play: () => readonly Sound[];
  voices: readonly Voice[];
  hands: readonly At[];
  loud: number;
}
const HALL: Evening = { band, play: () => medley(seasonOn(dayNow()).christmas), voices: ['bassline', 'organ', 'accordion', 'bells'], hands: AUDIENCE, loud: LOUD };

export class PartyMusic {
  private all: readonly Sound[] = [];
  private next = 0;
  /** When it began, on the sound's own clock (s); NaN: it isn't on */
  private from = NaN;
  private hands = 0;

  constructor(private readonly o: Evening = HALL) {}

  /** You are near the switch: what sounds first, made. */
  ready(): void {
    this.o.band.kit();
  }

  /** A frame of it, `t` s since it began, at `now` (s, the page's clock); `level`: the Music setting (0 to 1). */
  step(t: number, now: number, level: number): void {
    const { band } = this.o;
    band.turn(Math.min(MOST, 2 * level * this.o.loud));
    const clock = band.now;
    if (!clock) {
      this.from = NaN; // the sound is off
      return;
    }
    if (Number.isNaN(this.from)) {
      if (!this.all.length) this.all = this.o.play();
      this.ready();
      for (const v of this.o.voices) band.voice(v);
      this.from = clock - t;
      this.seek(t);
    } else if (Math.abs(clock - t - this.from) > 0.07) {
      // The two clocks have come apart (the page lay still for a while): from here on again.
      this.from = clock - t;
      this.seek(t);
    }
    const own = this.o !== HALL, free = { drums: own || now - struckAt.drums > REST, keys: own || now - struckAt.keys > REST };
    for (; this.next < this.all.length && this.all[this.next].at < clock - this.from + AHEAD; this.next++) {
      const s = this.all[this.next];
      const when = this.from + s.at;
      if (when < clock - 0.03) continue; // too late for it
      if (s.who === 'drums' && !free.drums) continue;
      if (s.part) band.hit(s.part, s.hard, 'speakers', when);
      else if (s.voice) band.release(band.press(s.voice, s.n, s.hard * (s.who === 'lead' && !free.keys ? UNDER : 1), 'speakers', when), when + s.long);
      else this.clap(s, when);
    }
  }

  /** It is over: `wound`: switched off, and the last sounds sink away. */
  stop(wound: boolean): void {
    if (Number.isNaN(this.from)) return;
    this.from = NaN;
    if (wound) this.o.band.wind(1.1);
  }

  private seek(t: number): void {
    this.next = this.all.findIndex((s) => s.at >= t - 0.02);
    if (this.next < 0) this.next = this.all.length;
  }

  /** Some of the people in the hall, each a little off the beat. */
  private clap(s: Sound, when: number): void {
    const { band, hands } = this.o;
    for (let i = 0; i < 4; i++) {
      const who = (this.hands++ * 5) % hands.length;
      band.clap(who, CLAPS * s.hard * (0.8 + Math.random() * 0.4), hands[who], when + 0.008 * i + (Math.random() - 0.5) * 0.014);
    }
  }
}

export type { Player };
