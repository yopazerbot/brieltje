import { lang, t } from '../i18n';
import './horseBreath.css';

/**
 * The gallop's breath while you ride (world/horses.ts stamina): one slim bar just over the health bar, shown only on
 * horseback (Yoshi dislikes cards over the game). Out of breath it turns red and pulses until the horse may gallop again.
 */
export class HorseBreath {
  readonly root = document.createElement('div');
  private label = document.createElement('span');
  private fill = document.createElement('i');
  private last = '';

  constructor(parent: HTMLElement) {
    this.root.id = 'horse-breath';
    this.root.hidden = true;
    this.root.setAttribute('role', 'meter');
    this.root.setAttribute('aria-valuemin', '0');
    this.root.setAttribute('aria-valuemax', '100');
    this.label.className = 'hb-label';
    const track = document.createElement('div');
    track.className = 'hb-track';
    track.setAttribute('aria-hidden', 'true');
    track.append(this.fill);
    this.root.append(this.label, track);
    parent.append(this.root);
  }

  /** The breath (0..1) and whether the horse is out of it; null off the horse. */
  update(state: { breath: number; winded: boolean } | null): void {
    if (this.root.hidden !== (state === null)) this.root.hidden = state === null;
    if (!state) return;
    const pct = Math.round(Math.min(1, Math.max(0, state.breath)) * 100);
    const key = `${lang()}:${pct}:${state.winded}`;
    if (key === this.last) return;
    this.last = key;
    this.label.textContent = t('hud.breath');
    this.fill.style.transform = `scaleX(${pct / 100})`;
    this.root.classList.toggle('winded', state.winded);
    this.root.classList.toggle('full', pct >= 100);
    this.root.setAttribute('aria-label', t('hud.breath'));
    this.root.setAttribute('aria-valuenow', String(pct));
  }
}
