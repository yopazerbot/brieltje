/**
 * Your own keys (Settings, Language and keyboard): another key for walking, jumping, using things and so on, remembered
 * in this browser. As the big games' accessibility guides ask: every action can move, and none can get lost.
 *
 * Two keys always swap: put Jump on F, and the space bar does what F did (the FPS counter). So whatever you choose, every
 * action keeps exactly one key and no two share one. The swap is made once, as the key comes in (install): the rest of
 * the game reads e.code as ever and never knows. The hints ask keyFor() which key to name (src/keys.ts keyName).
 *
 * Not to be moved, and not to be chosen: Esc, Enter, Tab, the digits (the weapons, the portals' list), the function keys,
 * Ctrl, Alt and the Windows key (the browser's own shortcuts), and M (the map, read by its letter).
 */
const STORE = 'briel.keys';

/** The keys you can move, by the code the game reads, with the text that names what each does (src/i18n.ts). */
export const MOVABLE = [
  ['KeyW', 'own.forward'], ['KeyS', 'own.back'], ['KeyA', 'own.left'], ['KeyD', 'own.right'], ['Space', 'own.jump'], ['ShiftLeft', 'own.sprint'],
  ['KeyC', 'own.crouch'], ['KeyE', 'own.use'], ['KeyR', 'own.reload'], ['KeyG', 'own.grenade'], ['KeyQ', 'own.lastWeapon'], ['KeyV', 'own.view'],
  ['KeyH', 'own.whistle'], ['KeyK', 'own.race'], ['KeyJ', 'own.things'], ['KeyT', 'own.chat'], ['KeyN', 'own.minimap'],
] as const;

const FREE = /^(Key[A-Z]|Space|Shift(Left|Right)|Arrow(Up|Down|Left|Right)|Semicolon|Quote|Comma|Period|Slash|Backslash|IntlBackslash|Backquote|Bracket(Left|Right)|Minus|Equal|CapsLock|Numpad(Add|Subtract|Multiply|Divide|Decimal)|Insert|Home|End|Page(Up|Down))$/;

/** May this key be chosen? `letter`: what it types (e.key), as the map's M is read by its letter. */
export function allowed(code: string, letter = ''): boolean {
  return FREE.test(code) && letter.toLowerCase() !== 'm';
}

/** Which key does what: pressed key to the code the game reads. Only keys that differ are in it, always in rounds. */
export type Swaps = Map<string, string>;

/** The key that does what `code` does as the game comes. */
export function keyOf(swaps: Swaps, code: string): string {
  for (const [pressed, does] of swaps) if (does === code) return pressed;
  return code;
}

/** `pressed` now does what `code` stands for; what it did goes to the key that did that until now. */
export function swap(swaps: Swaps, code: string, pressed: string): Swaps {
  const out = new Map(swaps);
  const before = keyOf(swaps, code);
  const did = swaps.get(pressed) ?? pressed;
  out.set(pressed, code);
  out.set(before, did);
  for (const [a, b] of [...out]) if (a === b) out.delete(a);
  return out;
}

/** From storage: anything that isn't a clean set of swaps (every key once on both sides, all of them allowed) is dropped whole. */
export function read(text: string | null): Swaps {
  try {
    const rows = Object.entries(JSON.parse(text || '{}') as Record<string, unknown>);
    const from = new Set(rows.map(([a]) => a));
    const to = new Set(rows.map(([, b]) => b));
    if (rows.every(([a, b]) => typeof b === 'string' && a !== b && allowed(a) && allowed(b) && to.has(a) && from.has(b)) && to.size === rows.length) return new Map(rows as [string, string][]);
  } catch {
    // not ours: the standard keys
  }
  return new Map();
}

let swaps: Swaps = new Map();
const listeners = new Set<() => void>();
let waiting: ((code: string, letter: string) => void) | null = null;

/** The key to name for what `code` does. */
export function keyFor(code: string): string {
  return swaps.size ? keyOf(swaps, code) : code;
}

export function anyOwn(): boolean {
  return swaps.size > 0;
}

export function onOwnKeys(fn: () => void): void {
  listeners.add(fn);
}

function set(next: Swaps): void {
  swaps = next;
  try {
    if (next.size) localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(next)));
    else localStorage.removeItem(STORE);
  } catch {
    // private window: for this visit
  }
  for (const fn of listeners) fn();
}

export function choose(code: string, pressed: string): void {
  set(swap(swaps, code, pressed));
}

export function standard(): void {
  set(new Map());
}

/** The next key pressed goes to `fn` and nowhere else (the settings' "press a key"); null stops waiting. */
export function nextKey(fn: ((code: string, letter: string) => void) | null): void {
  waiting = fn;
}

/** Swap the keys as they come in, before anything else hears them. `typing`: letters are letters in a field. */
export function install(typing: (e: Event) => boolean): void {
  try {
    swaps = read(localStorage.getItem(STORE));
  } catch {
    // storage blocked: the standard keys
  }
  const down = new Map<string, string>(); // what a held key was as it went down: its keyup says the same
  const as = (e: KeyboardEvent, code: string) => code !== e.code && Object.defineProperty(e, 'code', { value: code });
  window.addEventListener('keydown', (e) => {
    if (waiting) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) waiting(e.code, e.key);
      return;
    }
    if (!swaps.size || typing(e)) return;
    const does = swaps.get(e.code) ?? e.code;
    down.set(e.code, does);
    as(e, does);
  }, true);
  window.addEventListener('keyup', (e) => {
    const does = down.get(e.code);
    if (does === undefined) return;
    down.delete(e.code);
    as(e, does);
  }, true);
  window.addEventListener('blur', () => down.clear());
}
