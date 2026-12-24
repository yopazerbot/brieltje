/**
 * A dark curtain between the start screen and the village: down as the start screen goes, up over the first frames of
 * play, so the game fades in instead of jumping into view (24 Dec 2026). One plain layer whose opacity the browser
 * moves beside the page's work; it takes no clicks. Not on phones, which draw nothing extra.
 */
const DOWN_MS = 140;
const UP_MS = 550;
let el: HTMLElement | null = null;

/** Down: over everything, in DOWN_MS. */
export function curtainDown(): void {
  if (el) return;
  el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `position:fixed;inset:0;z-index:60;pointer-events:none;background:#0d1430;opacity:0;transition:opacity ${DOWN_MS}ms ease-in`;
  document.body.append(el);
  void el.offsetWidth; // the transition starts from here
  el.style.opacity = '1';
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
