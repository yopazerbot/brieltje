/**
 * Fetches a café's rooms and unrolls them (world/cafeRoomsPack.ts) beside the game, so no frame waits for it: some 400,000
 * corners. One question, one answer; the page ends this worker after it.
 */
import { buffers, type CafeFiles, openCafe } from './cafeRoomsPack';

self.onmessage = async (e: MessageEvent<CafeFiles>) => {
  const post = (message: unknown, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(message, transfer);
  try {
    const got = await openCafe(e.data);
    post({ got }, buffers(got));
  } catch (err) {
    post({ failed: String(err) });
  }
};
