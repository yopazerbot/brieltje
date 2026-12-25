import * as THREE from 'three';

/**
 * The pictures on the cafés' walls (world/cafeArtPaint.ts) as a texture, the same one for every café. Some fifty thousand
 * brush strokes: a worker paints them beside the game. On the page, a few hundred between two frames, they took half a
 * minute and more on a busy one, and the rooms came in no sooner. The page still does where a worker can't draw.
 */
let sheet: Promise<THREE.Texture> | null = null;

/** The sheet: painted when a café first asks for it. */
export function cafeArt(pause: () => Promise<void>): Promise<THREE.Texture> {
  return (sheet ??= besideTheGame()
    .catch(() => onThePage(pause))
    .then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    })
    .catch((e) => {
      sheet = null;
      throw e;
    }));
}

async function besideTheGame(): Promise<THREE.Texture> {
  const worker = new Worker(new URL('./cafeArtWorker.ts', import.meta.url), { type: 'module' });
  try {
    const map = await new Promise<ImageBitmap>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<{ map?: ImageBitmap; failed?: string }>) => (e.data.map ? resolve(e.data.map) : reject(new Error(e.data.failed)));
      worker.onerror = () => reject(new Error('worker'));
      worker.postMessage(null);
    });
    const t = new THREE.Texture(map);
    t.flipY = false; // it comes turned
    return t;
  } finally {
    worker.terminate();
  }
}

async function onThePage(pause: () => Promise<void>): Promise<THREE.Texture> {
  const { paintSheet } = await import('./cafeArtPaint');
  const blank = (side: number) => Object.assign(document.createElement('canvas'), { width: side, height: side });
  return new THREE.CanvasTexture(await paintSheet(blank, pause));
}

/** A tile's corner and side in the sheet (from the foot, as textures count), a hair inside its edge. */
export const tileAt = (i: number): [number, number, number] => [(i % 4) / 4 + 0.002, 1 - (Math.floor(i / 4) + 1) / 4 + 0.002, 0.246];
