import { clap, note, strike, type Part, type Voice } from './bandSynth';

/** Works the stage's sounds out beside the game (toys/bandSound.ts): one question, one answer; the page ends this worker when nobody is near any more. */

/** Which one: a blow on `part` (its way `way`), the hands of `who`, or key `n` on `voice`; `rate` samples a second. */
export interface Ask {
  id: string;
  rate: number;
  part?: Part;
  way?: number;
  who?: number;
  voice?: Voice;
  n?: number;
}
export interface Answer {
  id: string;
  x: Float32Array<ArrayBuffer>;
  loop: readonly [number, number] | null;
}

self.onmessage = (e: MessageEvent<Ask>) => {
  const { id, rate, part, way, who, voice, n } = e.data;
  const got = part ? { x: strike(part, rate, way), loop: null } : who !== undefined ? { x: clap(rate, who), loop: null } : note(voice!, n!, rate);
  const answer: Answer = { id, x: got.x as Float32Array<ArrayBuffer>, loop: got.loop };
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(answer, [answer.x.buffer]);
};
