// What an automatic report (src/ui/faultReport.ts, server/feedback.mjs fault) says of an error: its message and where
// in our own code it happened. Kept apart from the page so it can be tested.

/**
 * The lines of an error's stack that name a place, at most six of 200 characters: the address of the site and
 * anything after a ? are cut (a link's own words never travel), so "at step (/assets/main-abc.js:10:5)" is left.
 */
export function stackLines(stack) {
  if (typeof stack !== 'string') return [];
  return stack
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /:\d+:\d+\)?$/.test(l))
    .map((l) => l.replace(/[a-z][a-z0-9+.-]*:\/\/[^/\s)]*/gi, '').replace(/\?[^:\s)]*/g, '').slice(0, 200))
    .slice(0, 6);
}

/**
 * Not ours to hear of: an error of another site's script (the browser hides it: "Script error."), of a browser
 * extension, or the browser's own note that a size observer ran late.
 */
export function notOurs(message, file = '', stack = '') {
  const m = String(message ?? '');
  if (!m.trim() || /^Script error\.?$/i.test(m) || /ResizeObserver loop/i.test(m)) return true;
  return /^(chrome|moz|safari(-web)?|webkit|ms-browser)-extension:/i.test(String(file)) || /-extension:\/\//i.test(String(stack));
}
