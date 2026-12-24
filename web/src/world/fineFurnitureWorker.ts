/**
 * Fetches the finer furniture (world/fineFurniture.ts) and unrolls it beside the game, so no frame waits for it. One question,
 * one answer; the page ends this worker after it.
 */
import { buffers, unpack, type PackHead, type Unpacked } from './cafeRoomsPack';
import { partsOf } from './homeRoomsFile';

/** What the file's first line says more than the café's: where each piece's shade on the floor is in the picture, and where it lies. */
export interface FineHead extends PackHead {
  /** The picture's size, and for each piece its corner, width and height in it, then its lowest x and z in metres and metres a dot */
  shade: { size: [number, number]; at: Record<string, [number, number, number, number, number, number, number]> };
}
export interface FineFile {
  got: Omit<Unpacked, 'head'> & { head: FineHead };
  shade: ImageBitmap;
}

/** The file, fetched and unrolled. */
export async function openFurniture(url: string): Promise<FineFile> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const parts = partsOf(new Uint8Array(await res.arrayBuffer()), 'furniture');
  const [inside, shade] = [parts.get('inside'), parts.get('shade')];
  if (!inside || !shade) throw new Error(`${url}: a part is missing`);
  const all = new Blob([inside]).stream().pipeThrough(new DecompressionStream('gzip'));
  const got = unpack(new Uint8Array(await new Response(all).arrayBuffer()), false) as FineFile['got'];
  return { got, shade: await createImageBitmap(new Blob([shade], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) };
}

// In the worker alone: the page and the tests import this module for openFurniture.
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'importScripts' in self) {
  self.onmessage = async (e: MessageEvent<{ url: string }>) => {
    const post = (message: unknown, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(message, transfer);
    try {
      const out = await openFurniture(e.data.url);
      post({ out }, [...buffers(out.got), out.shade]);
    } catch (err) {
      post({ failed: String(err) });
    }
  };
}
