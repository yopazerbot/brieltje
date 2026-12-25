import { puff, ring, type At } from './tones';

/** What is heard of a mug, a waffle or a paper bag in someone's hand (toys/treats.ts): made of the same noise and tones as the café's games. Soft, only near by. */

/** A sip of something hot: air drawn in over the brim, and a swallow. */
export function sip(at: At, loud = 1): void {
  puff(at, 2300, 2.6, 0.035 * loud, 0.16, 0.12, 0, 3300);
  puff(at, 900, 3.4, 0.028 * loud, 0.1, 0.1, 0.05, 1500);
  puff(at, 240, 2.2, 0.05 * loud, 0.03, 0.09, 0.62, 170);
}

/** A bite: a crust that gives, then chewing. */
export function bite(at: At, crisp = 1, loud = 1): void {
  for (let i = 0; i < 4; i++) puff(at, 3400 + Math.random() * 1500, 1.6, 0.03 * crisp * loud, 0.002, 0.022, i * 0.024 + Math.random() * 0.012);
  puff(at, 700, 1.2, 0.045 * loud, 0.01, 0.07);
  for (let i = 0; i < 4; i++) puff(at, 520 + Math.random() * 160, 1.5, 0.014 * loud, 0.03, 0.09, 0.42 + i * 0.27 + Math.random() * 0.05);
}

/** An enamel mug set down on wood: the thud, and its rim ringing a moment. */
export function setDown(at: At, loud = 1): void {
  puff(at, 380, 1.4, 0.12 * loud, 0.002, 0.06);
  ring(at, 1870, 1850, 0.022 * loud, 0.22);
  ring(at, 3120, 3080, 0.012 * loud, 0.13, 0.002);
}

/** Paper, taken or crumpled. */
export function paper(at: At, loud = 1): void {
  for (let i = 0; i < 9; i++) puff(at, 2600 + Math.random() * 3600, 0.9, (0.012 + Math.random() * 0.022) * loud, 0.003, 0.02 + Math.random() * 0.03, i * 0.035 + Math.random() * 0.03);
}
