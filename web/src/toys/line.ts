import { num, t } from '../i18n';
import { keyName } from '../keys';
import { key, type Control } from '../shortcuts';
import type { Offered } from './play';

/** The line at the bottom of the screen by a trampoline, a swing or a bench (toys/toys.ts): what the keys do while it is new to you, what you just did after. */

export type ToyHint = 'climb' | 'bounce' | 'sit' | 'swing' | 'rest' | 'up' | 'dance.how' | 'dance.how.kbm' | Offered | null;

export function toyLine(hint: ToyHint, news: { kind: 'high' | 'far'; m: number; turns: number; best: boolean } | 'robin' | null, control: Control): string {
  const keys = { jump: key('jump', control), down: key('down', control), use: key('use', control) };
  if (hint === 'climb') return t('toy.climb', keys);
  if (hint === 'sit') return t('toy.sit', keys);
  if (hint === 'rest') return t('toy.rest', keys);
  if (hint?.includes('.')) return t(hint as 'darts.play', keys);
  if (news === 'robin') return t('toy.robin');
  if (news) {
    const m = num(news.m, 1);
    const how = news.kind === 'far' ? t(news.best ? 'toy.farBest' : 'toy.far', { m }) : t(news.best ? 'toy.highBest' : 'toy.high', { m });
    return news.turns ? `${t(news.turns > 1 ? 'toy.turns' : 'toy.turn')}  ·  ${how}` : how;
  }
  if (hint === 'bounce') return t('toy.bounce', keys);
  if (hint === 'up') return t('toy.up', keys);
  if (hint === 'swing') {
    if (control === 'kbm') return t('toy.swing.kbm', { up: keyName('KeyW'), down: keyName('KeyS'), jump: keys.jump, use: keys.use });
    return t(control === 'pad' ? 'toy.swing.stick' : 'toy.swing.thumb', { jump: keys.jump, use: keys.use });
  }
  return '';
}
