/** Paints the pictures on the cafés' walls (world/cafeArtPaint.ts) beside the game. One question, one answer; the page ends this worker after it. */
import { paintSheet } from './cafeArtPaint';

self.onmessage = async () => {
  const post = (message: unknown, transfer: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(message, transfer);
  try {
    const sheet = await paintSheet((side) => new OffscreenCanvas(side, side));
    // From the foot up, as textures count: a bitmap isn't turned on its way to the graphics chip.
    const turned = new OffscreenCanvas(sheet.width, sheet.height);
    const g = turned.getContext('2d', { willReadFrequently: true })!; // in memory as well: only the finished picture goes to the chip
    g.setTransform(1, 0, 0, -1, 0, sheet.height);
    g.drawImage(sheet, 0, 0);
    const map = turned.transferToImageBitmap();
    post({ map }, [map]);
  } catch (err) {
    post({ failed: String(err) });
  }
};
