import { grow, SHEET, type Grown, type Seedling } from './firGrow';

/** Grows the big Christmas tree beside the game (world/firFine.ts): one question, one answer, and the page ends it. */
self.onmessage = (e: MessageEvent<Seedling & { cut: number }>) => {
  const post = (m: { grown?: Grown; failed?: string }, t: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, t);
  try {
    const c = new OffscreenCanvas(SHEET, SHEET).getContext('2d', { willReadFrequently: true })!;
    const grown = grow(e.data, c, e.data.cut);
    post({ grown }, [grown.position, grown.normal, grown.uv, grown.color, grown.lamp, grown.index, ...grown.levels.map((l) => l.data)].map((a) => a.buffer as ArrayBuffer));
  } catch (err) {
    post({ failed: String(err) });
  }
};
