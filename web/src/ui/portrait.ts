import { lookCode, type Look } from '../../shared/look.mjs';

/**
 * A picture of your character as you left it (ui/lookStep.ts): on the next visit your figure stands beside the start
 * screen at once, without its model, its clothes and three being fetched for that. Your own browser draws it from the
 * figure you chose and it stays in this browser; one for everyday clothes and one for combat gear, as the look may go by
 * the game.
 */
const STORE = 'briel.portrait';
/** Another number once the figures have changed so much that an old picture shows somebody else. */
const VERSION = 1;
/** An older one is drawn afresh: the figures get better by the week. */
const FRESH_MS = 3 * 24 * 3600 * 1000;

interface Kept {
  v: number;
  look: string;
  at: number;
  url: string;
}
const key = (everyday: boolean) => `${STORE}.${everyday ? 'day' : 'gear'}`;

/** Read once, and here for this visit when the browser keeps nothing (a private window) or has no room left. */
const now = new Map<string, Kept>();

function read(everyday: boolean): Kept | null {
  const here = now.get(key(everyday));
  if (here) return here;
  try {
    const k = JSON.parse(localStorage.getItem(key(everyday)) ?? 'null') as Partial<Kept> | null;
    if (!k || typeof k.look !== 'string' || typeof k.at !== 'number' || typeof k.url !== 'string') return null;
    now.set(key(everyday), k as Kept);
    return k as Kept;
  } catch {
    return null;
  }
}

/** Whether the character step was ever passed in this browser. */
export const portraitSeen = (): boolean => !!(read(true) ?? read(false));

/** The picture of `look` in everyday clothes or in combat gear, or null when there is none that still fits. */
export function portraitOf(look: Look, everyday: boolean): string | null {
  const k = read(everyday);
  const fits = k && k.v === VERSION && k.look === lookCode(look) && Date.now() - k.at < FRESH_MS;
  return fits && k.url.startsWith('data:image/') ? k.url : null;
}

/** Keep `picture` as what `look` looks like; without one (no graphics chip for the figure) only that the step was passed. */
export async function keepPortrait(look: Look, everyday: boolean, picture: HTMLCanvasElement | null): Promise<void> {
  const kept: Kept = { v: VERSION, look: lookCode(look), at: Date.now(), url: '' };
  const save = () => {
    now.set(key(everyday), { ...kept });
    try {
      localStorage.setItem(key(everyday), JSON.stringify(kept));
      return true;
    } catch {
      return false;
    }
  };
  save(); // at once: the page may be left before the picture is made
  const blob = picture && (await new Promise<Blob | null>((r) => picture.toBlob(r, 'image/webp', 0.86)));
  if (!blob) return;
  kept.url = await new Promise<string>((r) => {
    const f = new FileReader();
    f.onload = () => r(String(f.result));
    f.onerror = () => r('');
    f.readAsDataURL(blob);
  });
  if (save()) return;
  // No room for a picture: that the step was passed still fits.
  const url = kept.url;
  kept.url = '';
  save();
  now.set(key(everyday), { ...kept, url });
}
