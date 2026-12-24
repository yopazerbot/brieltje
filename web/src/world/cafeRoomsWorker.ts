/**
 * Fetches the café Sparrenhof's rooms and unrolls them (world/cafeRoomsPack.ts) beside the game, so no frame waits for
 * it: some 400,000 corners. One question, one answer; the page ends this worker after it.
 */
import { buffers, unpack } from './cafeRoomsPack';

self.onmessage = async (e: MessageEvent<{ url: string; christmas: boolean }>) => {
  const post = (message: unknown, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(message, transfer);
  try {
    const res = await fetch(e.data.url);
    if (!res.ok || !res.body) throw new Error(`${res.status}`);
    const all = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const got = unpack(all, e.data.christmas);
    post({ got }, buffers(got));
  } catch (err) {
    post({ failed: String(err) });
  }
};
