import { lookCode, OUTFITS, parseLook, type Look } from '../shared/look.mjs';
import { api } from './net/client';

/**
 * Your look (shared/look.mjs; Yoshi, 18 Dec 2026): chosen on the character screen (ui/character.ts), kept on this device
 * and with your account (POST /api/account/look, which the server reads with the same parseLook). In a module of its own
 * because the start screen needs it before the village exists: whether anything is chosen decides if the character comes
 * before the loading (start.ts). The game puts it on your figure and sends it to the others (main.ts, `onMyLook`).
 */
const STORE = 'briel.look';

let mine: Look | null = null;
try {
  mine = parseLook(localStorage.getItem(STORE));
} catch {
  // storage blocked: chosen again on every visit
}
const listeners: ((look: Look) => void)[] = [];

/** Whether a look is everyday clothes: it says so, or it goes by the game and this one is a walk (`casual`: Explore). */
export function inEveryday(look: Look, casual: boolean): boolean {
  const outfit = OUTFITS[look.outfit];
  return outfit === 'everyday' || (outfit === 'auto' && casual);
}

/** Your look, or null while none is chosen. */
export const myLook = (): Look | null => mine;
/** Called with every new look: a choice on this device, or the one your account brings. */
export function onMyLook(fn: (look: Look) => void): void {
  listeners.push(fn);
}

function take(look: Look): void {
  mine = look;
  try {
    localStorage.setItem(STORE, lookCode(look));
  } catch {
    // private window: for this visit
  }
  for (const fn of listeners) fn(look);
}

let saving: ReturnType<typeof setTimeout> | undefined;
/** A new look: here, to whoever listens, and (a moment after the last change) with the account. */
export function setMyLook(look: Look): void {
  take(look);
  clearTimeout(saving);
  if (account) saving = setTimeout(() => void api.setLook(lookCode(look)).catch(() => {}), 1200);
}

/** The account the look was last asked for (its name), or null for a guest and nobody. */
let account: string | null = null;
let answered: Promise<unknown> = Promise.resolve();
/**
 * The session changed (start.ts): the name of a player's account, or null. An account's look comes with it to every
 * device; when it has none yet, it gets this device's own. Asked for once per account.
 */
export function lookOfAccount(name: string | null): void {
  if (name === account) return;
  account = name;
  clearTimeout(saving); // a change not saved yet belongs to who left
  if (!name) return;
  answered = api.account().then((a) => {
    if (account !== name) return; // logged out, or somebody else, before the answer
    const kept = parseLook(a.look);
    if (kept) take(kept);
    else if (mine) return api.setLook(lookCode(mine));
  }).catch(() => undefined); // out of reach: this device's own
}
/** Once it is known whether the account has a look, or after `ms`: a slow server never keeps you from playing. */
export const lookAnswered = (ms: number): Promise<unknown> => Promise.race([answered, new Promise((r) => setTimeout(r, ms))]);
