import type { Tread } from './roadFeel';

/**
 * How loud and how high a bike's other sounds are (world/bikeSound.ts makes them, of one noise): a back wheel that skids,
 * scraping along a wall, the brakes' blocks, the chain under the push of each leg, and on your own the wind. It had only its
 * tyres and its freewheel. Plain numbers and no page: bikeVoices.test.mjs.
 */
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** One band of the noise: its middle (Hz), how narrow, how loud. */
export interface Voice {
  hz: number;
  q: number;
  gain: number;
}
export const VOICES = ['rub', 'pads', 'chain', 'wind'] as const;
export type Voices = Record<(typeof VOICES)[number], Voice>;
export const silent = (): Voices => ({ rub: { hz: 1200, q: 1, gain: 0 }, pads: { hz: 3300, q: 1.2, gain: 0 }, chain: { hz: 2700, q: 1.6, gain: 0 }, wind: { hz: 500, q: 0.6, gain: 0 } });

/** What it does besides rolling (0..1 each): its back wheel slides, it rubs along a wall, its brakes are pulled, a leg pushes. */
export interface Rubs {
  slips: number;
  scrapes: number;
  brakes: number;
  push: number;
  /** Yours: the wind in your ears */
  own: boolean;
}

/** A skidding tyre on hard ground (a dry howl), stones, and earth or grass: Hz, Q, gain. */
const SKID: Record<'hard' | 'gravel' | 'soft' | 'snow', Voice> = {
  hard: { hz: 1250, q: 3.5, gain: 0.3 },
  gravel: { hz: 950, q: 0.8, gain: 0.17 },
  soft: { hz: 520, q: 0.7, gain: 0.15 },
  snow: { hz: 760, q: 0.7, gain: 0.1 },
};

/** Into `out`: how it sounds at `v` m/s on `tread`, `wet` and `snow` (0..1) as it is. */
export function voices(out: Voices, r: Rubs, v: number, tread: Tread, wet: number, snow: number): Voices {
  const kind = snow > 0.4 ? 'snow' : tread === 'gravel' || tread === 'soft' ? tread : 'hard', skid = SKID[kind];
  const slides = r.slips * clamp(v / 3) * skid.gain * (kind === 'hard' ? 1 - 0.55 * clamp(wet) : 1), scrapes = 0.15 * r.scrapes;
  if (slides > scrapes) Object.assign(out.rub, { hz: skid.hz + 22 * v, q: skid.q, gain: slides });
  else {
    out.rub.gain = scrapes;
    if (scrapes > 0) Object.assign(out.rub, { hz: 1750, q: 0.8 });
  }
  out.pads.gain = 0.016 * r.brakes * clamp(v / 5) * (1 - 0.7 * r.slips);
  out.pads.hz = 3000 + 70 * v;
  out.chain.gain = 0.008 * r.push;
  const rush = r.own ? clamp((v - 5) / 9) : 0;
  out.wind.gain = 0.12 * rush * rush;
  out.wind.hz = 360 + 26 * v;
  return out;
}
