/**
 * What the Zombies game tells you while you play, without a card over the game: the banner as a wave begins (a rush, the
 * fog, the big one, or "further than ever"), the moment it is beaten with your own share in it, and the big ones' health,
 * a thin line under the game's bar for as long as one is up. All from what the page already knows (the game's view, the
 * zombies it draws): nothing is asked of the server. Its text goes in with textContent only.
 */
import type { Crew } from '../../shared/crews.mjs';
import { t } from '../i18n';
import type { ZombiesView } from './games';

/**
 * What a wave is called and says as it begins: the big line, the small one. `best`: the furthest anyone came here. `worn`: the
 * crews the zombies are dressed as on this page; a crew that isn't seen isn't announced.
 */
export function waveBanner(z: ZombiesView, worn: readonly Crew[] = []): [string, string] {
  const n = z.wave;
  const bigs = z.bigs ?? (z.big ? 1 : 0);
  const count = z.left;
  const further = !z.custom && !!z.best && n === z.best.wave + 1 ? ` · ${t('z.further')}` : '';
  if (z.sort === 'rush') return [t('z.rush'), t('z.rushSub', { n, count }) + further];
  if (worn.length) {
    const who = worn.length > 1 ? 'z.crewBoth' : worn[0] === 'beach' ? 'z.crewBeach' : 'z.crewWard';
    return [t(who, { n }), t(z.sort === 'fog' ? 'z.crewFog' : bigs > 1 ? 'z.bannerBigs' : bigs ? 'z.bannerBig' : 'z.bannerSub', { count }) + further];
  }
  if (z.sort === 'fog') return [t('z.fog'), t('z.fogSub', { n, count }) + further];
  return [t('z.banner', { n }), t(bigs > 1 ? 'z.bannerBigs' : bigs ? 'z.bannerBig' : 'z.bannerSub', { count }) + further];
}

/** A wave beaten: `mine` zombies of it by you; `whole`: everyone who stands is at full health again. */
export function beatenBanner(wave: number, mine: number, whole: boolean): [string, string] {
  const parts = [mine === 1 ? t('z.mineOne') : t('z.mine', { n: mine })];
  if (whole) parts.push(t('z.whole'));
  return [t('z.beatenTitle', { n: wave }), parts.join(' · ')];
}

/** The big ones' health line under the game's bar. */
export class BigLine {
  private el = document.getElementById('big-line');
  private name = document.createElement('span');
  private fill = document.createElement('i');
  private key = '';

  constructor() {
    const bar = document.createElement('b');
    bar.append(this.fill);
    this.el?.append(this.name, bar);
  }

  /** `bigs`: the health left and the most it had of each one up (none: hidden). */
  set(bigs: { hp: number; max: number }[]): void {
    const el = this.el;
    if (!el) return;
    let hp = 0;
    let max = 0;
    for (const b of bigs) {
      hp += Math.max(0, b.hp);
      max += b.max;
    }
    const part = max > 0 ? Math.max(1, Math.round((hp / max) * 100)) : 0;
    const label = bigs.length > 1 ? t('z.bigLines', { n: bigs.length }) : t('z.bigLine');
    const key = bigs.length ? `${label}|${part}` : '';
    if (key === this.key) return;
    this.key = key;
    el.classList.toggle('hidden', !key);
    if (!key) return;
    this.name.textContent = label;
    this.fill.style.width = `${part}%`;
  }
}
