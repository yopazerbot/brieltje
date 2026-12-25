import { type Loop, make, type Part, PARTS } from './rainDrops';

/** Works the rain's sounds out beside the game (world/rainSound.ts): one question, an answer for each part as it is ready; the page ends this worker after the last. */

export interface Asked {
  rate: number;
  seconds: number;
  stereo: boolean;
}
export interface Made {
  part: Part;
  loop: Loop;
}

self.onmessage = (e: MessageEvent<Asked>) => {
  const { rate, seconds, stereo } = e.data;
  for (const part of PARTS) {
    const work = make(part, rate, seconds, stereo);
    let step = work.next();
    while (!step.done) step = work.next();
    const loop = step.value, answer: Made = { part, loop };
    (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(answer, [...new Set(loop.map((d) => d.buffer))]);
  }
};
