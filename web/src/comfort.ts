/**
 * What makes the game easier to see and to play (Settings): the crosshair's colour and size, the size of the texts on the
 * screen and in the menu, and pressing once instead of holding for sprinting and aiming (controls/pressOnce.ts). Set on
 * the page as CSS variables; style.css says which texts grow (--text) and draws the crosshair (--cross, --cross-k).
 */
import { pressOnce } from './controls/pressOnce';

export const CROSS_COLOURS = { white: '#ffffff', yellow: '#ffe11a', green: '#4dff5c', cyan: '#2ff3ff', pink: '#ff5cf0' } as const;
export type CrossColour = keyof typeof CROSS_COLOURS;

export interface Comfort {
  crossColour: CrossColour;
  crossBig: boolean;
  /** 1 to 1.5 */
  text: number;
  sprintOnce: boolean;
  aimOnce: boolean;
}

export const COMFORT: Comfort = { crossColour: 'white', crossBig: false, text: 1, sprintOnce: false, aimOnce: false };

/** Stored by another version, or by hand: what can't be used becomes the default. */
export function cleanComfort(s: Comfort): void {
  if (!Object.hasOwn(CROSS_COLOURS, s.crossColour)) s.crossColour = COMFORT.crossColour;
  if (!(s.text >= 1 && s.text <= 1.5)) s.text = COMFORT.text;
}

export function applyComfort(s: Comfort, root: HTMLElement = document.documentElement): void {
  root.style.setProperty('--cross', CROSS_COLOURS[s.crossColour]);
  root.style.setProperty('--cross-k', s.crossBig ? '1.8' : '1');
  root.style.setProperty('--text', String(s.text));
  pressOnce.sprint = s.sprintOnce;
  pressOnce.aim = s.aimOnce;
}
