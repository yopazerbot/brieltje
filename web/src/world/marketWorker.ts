import { growStalls, type Ground, type Stalls } from './marketGrow';

/** Builds the Christmas market from close by beside the game (world/marketFine.ts): one question, one answer, and the page ends it. */
self.onmessage = (e: MessageEvent<Ground>) => {
  const post = (m: { stalls?: Stalls; failed?: string }, t: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, t);
  try {
    const stalls = growStalls(e.data), { twigs, ...solid } = stalls;
    post({ stalls }, [...Object.values(solid), ...Object.values(twigs)].map((a) => a.buffer as ArrayBuffer));
  } catch (err) {
    post({ failed: String(err) });
  }
};
