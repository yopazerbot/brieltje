/**
 * The game's files, fetched while the player still chooses who, what and how to play, so a first visit doesn't wait for
 * them after the last button. Only fetched: the browser keeps them for when the game asks. Nothing is read, unpacked or
 * run, so every step answers at once (Yoshi, 25 Dec 2026: "my browers doesn't respond while this loading"; until then the
 * whole village was built behind the steps, and the page stood still for seconds at a time).
 *
 * The list is the build's (vite.config.ts early): files of the game itself, the same for everyone. Nothing of an account
 * or a private home is ever in it (early.test.mjs).
 */

/** So many at once: they share the line with what the start screen itself still needs. */
const AT_ONCE = 6;

let left: string[] | null = null;
let busy = 0;
/** Something the player is looking at comes first (first()). */
let held = 0;

function more(): void {
  while (left?.length && busy < AT_ONCE && !held) {
    const link = document.createElement('link');
    link.rel = 'prefetch'; // at the lowest priority, and good for the game's own request later without asking the server again
    link.href = left.shift()!;
    busy++;
    link.onload = link.onerror = () => {
      busy--;
      link.remove();
      more();
    };
    document.head.append(link);
  }
}

/** Begins, once. `fine`: with the files only Medium and up asks for, after the rest. */
export function fetchEarly(fine: boolean): void {
  const told = document.getElementById('early')?.textContent;
  if (left || !told || !document.createElement('link').relList?.supports?.('prefetch')) return; // Safari doesn't know it: the game fetches them itself
  const list = JSON.parse(told) as { files: string[]; fine: string[] };
  left = fine ? [...list.files, ...list.fine] : list.files;
  more();
}

/** `job` fetches what shows on the screen: nothing new begins here until it is there. */
export function first<T>(job: Promise<T>): Promise<T> {
  held++;
  const on = () => {
    held--;
    more();
  };
  job.then(on, on);
  return job;
}

/** The game loads, and asks for its files in its own order. */
export function earlyOver(): void {
  left = [];
}
