/**
 * On a single rope: a small arc low on the screen with a mark that leans as you do, so you see which way to push before
 * you feel it (and with Camera movement off, when the view itself stays level). Gone as soon as you are off the rope.
 */

const WIDE = 0.95; // rad the arc goes either way
const R = 74;
const NS = 'http://www.w3.org/2000/svg';

export class BalanceArc {
  private readonly root = document.createElement('div');
  private readonly mark: SVGCircleElement;
  private shown = 0;

  constructor() {
    this.root.className = 'balance-arc';
    this.root.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-80 -92 160 50');
    const arc = (from: number, to: number, cls: string): void => {
      const at = (a: number): string => `${(Math.sin(a) * R).toFixed(1)} ${(-Math.cos(a) * R).toFixed(1)}`;
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M ${at(from)} A ${R} ${R} 0 0 1 ${at(to)}`);
      p.setAttribute('class', cls);
      svg.append(p);
    };
    arc(-WIDE, WIDE, 'ground');
    arc(-WIDE, -WIDE * 0.68, 'edge');
    arc(WIDE * 0.68, WIDE, 'edge');
    arc(-0.05, 0.05, 'mid');
    this.mark = document.createElementNS(NS, 'circle');
    this.mark.setAttribute('r', '6');
    svg.append(this.mark);
    this.root.append(svg);
    document.body.append(this.root);
  }

  /** `lean`: -1 falling to the left, 0 upright, 1 falling to the right; null: not on a rope. */
  show(lean: number | null, dt: number): void {
    const was = this.shown;
    this.shown += ((lean === null ? 0 : 1) - this.shown) * (1 - Math.exp(-dt * 8));
    if (lean === null && this.shown < 0.01) this.shown = 0;
    if (this.shown || was) this.root.style.opacity = this.shown.toFixed(2);
    if (lean === null) return;
    const a = Math.max(-1, Math.min(1, lean)) * WIDE;
    this.mark.setAttribute('cx', (Math.sin(a) * R).toFixed(1));
    this.mark.setAttribute('cy', (-Math.cos(a) * R).toFixed(1));
    this.root.classList.toggle('near', Math.abs(lean) > 0.62);
  }
}
