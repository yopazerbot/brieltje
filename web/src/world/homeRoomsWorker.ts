/**
 * Unrolls a home's rooms (world/homeRoomsFile.ts) beside the game, so no frame waits for it, and makes its pictures ready to
 * draw. The page fetches the file itself, with its own session, and keeps it. One question, one answer; the page ends this
 * worker after it.
 */
import { buffers } from './cafeRoomsPack';
import { openRooms, PICTURES, type HomeRoomsFile, type Picture } from './homeRoomsFile';

export type Unrolled = Omit<HomeRoomsFile, 'pictures'> & { pictures: Record<Picture, ImageBitmap> };

self.onmessage = async (e: MessageEvent<{ bytes: Uint8Array<ArrayBuffer>; home: string; christmas: boolean }>) => {
  const post = (message: unknown, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(message, transfer);
  try {
    const { got, pictures, volume } = await openRooms(e.data.bytes, e.data.home, e.data.christmas);
    const maps = await Promise.all(PICTURES.map((k) => createImageBitmap(pictures[k], { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
    const out = { got, pictures: Object.fromEntries(PICTURES.map((k, i) => [k, maps[i]])), volume } as Unrolled;
    post({ out }, [...buffers(got), volume.buffer, ...maps]);
  } catch (err) {
    post({ failed: String(err) });
  }
};
