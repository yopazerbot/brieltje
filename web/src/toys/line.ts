import { num, t } from '../i18n';
import { keyName } from '../keys';
import { key, type Control } from '../shortcuts';

/** The line at the bottom of the screen by a trampoline or a swing (toys/toys.ts): what the keys do while it is new to you, what you just did after. */

export type ToyHint = 'climb' | 'bounce' | 'sit' | 'swing' | null;

export function toyLine(hint: ToyHint, news: { kind: 'high' | 'far'; m: number; turns: number; best: boolean } | null, control: Control): string {
  const keys = { jump: key('jump', control), down: key('down', control), use: key('use', control) };
  if (hint === 'climb') return t('toy.climb', keys);
  if (hint === 'sit') return t('toy.sit', keys);
  if (news) {
    const m = num(news.m, 1);
    const how = news.kind === 'far' ? t(news.best ? 'toy.farBest' : 'toy.far', { m }) : t(news.best ? 'toy.highBest' : 'toy.high', { m });
    return news.turns ? `${t(news.turns > 1 ? 'toy.turns' : 'toy.turn')}  ·  ${how}` : how;
  }
  if (hint === 'bounce') return t('toy.bounce', keys);
  if (hint === 'swing') {
    if (control === 'kbm') return t('toy.swing.kbm', { up: keyName('KeyW'), down: keyName('KeyS'), jump: keys.jump, use: keys.use });
    return t(control === 'pad' ? 'toy.swing.stick' : 'toy.swing.thumb', { jump: keys.jump, use: keys.use });
  }
  return '';
}
