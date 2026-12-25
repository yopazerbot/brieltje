/**
 * A dark curtain between the start screen and the village: down as the start screen goes, up over the first frames of
 * play, so the game fades in instead of jumping into view (24 Dec 2026). One plain layer whose opacity the browser
 * moves beside the page's work; it takes no clicks. Not on phones, which draw nothing extra.
 */
const DOWN_MS = 140;
const UP_MS = 550;
let el: HTMLElement | null = null;

/** The layer, `opacity` thick. */
function layer(opacity: number): HTMLElement {
  const d = document.createElement('div');
  d.setAttribute('aria-hidden', 'true');
  d.style.cssText = `position:fixed;inset:0;z-index:60;pointer-events:none;background:#0d1430;opacity:${opacity};transition:opacity ${DOWN_MS}ms ease-in`;
  document.body.append(d);
  void d.offsetWidth; // the transition starts from here
  return d;
}

/** Down: over everything, in DOWN_MS. */
export function curtainDown(): void {
  if (el) return;
  el = layer(0);
  el.style.opacity = '1';
}

/**
 * Once while the start screen is still up (main.ts prepaint): the layer, too thin to see, for a moment. The browser makes a
 * GPU program of its own for a see-through layer over everything; made as the curtain came down, it held that up for 0.2
 * to 0.4 s.
 */
export function curtainTried(): void {
  const d = layer(0.004);
  d.style.opacity = '0.008';
  setTimeout(() => d.remove(), DOWN_MS + 200);
}

/** Up again, and gone. */
export function curtainUp(): void {
  const c = el;
  if (!c) return;
  el = null;
  c.style.transition = `opacity ${UP_MS}ms ease-out`;
  c.style.opacity = '0';
  setTimeout(() => c.remove(), UP_MS + 100);
}
