/**
 * Every kind of thing the page draws, drawn once as it opens, too faint to see.
 *
 * The browser draws the page's own parts (text, a rounded box, the red edge when you are hit, a line of chat) on the
 * graphics chip as well, with a small shader of its own for each kind, made when that kind first shows. Made in an empty
 * page all of them together take some 25 ms. Beside the running game, with hundreds of shaders of its own in the graphics
 * driver, a single new one took Chromium 0.4 to 2 s, and the whole page stood still for it: at the first hit you took, at
 * the first text in a rounded box (tools/dev/late_page.mjs writes them down). So they are made here, before the game asks
 * the driver for anything. (On the same PC Edge 159 needs no time for them, in play neither. Chrome wasn't there to try.)
 *
 * A kind is what fills the shape (one colour, a gradient of few or many colours, a picture) times how it is cut (plain, see-
 * through, rounded, inside a rounded box, under a mask). And each once more among many curves: a
 * layer full of them the browser smooths with four samples a pixel, and it has shaders of its own for that.
 *
 * On a computer only (src/start.ts). A few samples a picture, so the start page never waits long for them. Nothing here
 * takes a click, the focus or a screen reader's attention, and it is gone within two seconds.
 */

const RED = 'rgba(160,0,0,0.6)';
/** A picture of two dots by two. */
const DOTS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAG0lEQVR42mNwSLD6/32nRgXD/+/PKkRkrf4DAE/YCOgXzSsPAAAAAElFTkSuQmCC';
/** What fills a shape. */
const FILLS = [
  'rgba(13,20,48,0.86)',
  '#1f2a52',
  `radial-gradient(ellipse at center, transparent 40%, ${RED})`,
  `radial-gradient(circle at 50% 50%, ${RED} 0%, #fff 20%, ${RED} 40%, #123 60%, ${RED} 80%, transparent 100%)`,
  'linear-gradient(180deg, #1f2a52, #141d3a)',
  `linear-gradient(90deg, #ff7a1a, #ffd23f, #8fd61f, #2f8cff, ${RED}, #ff4fa3)`,
  `url("${DOTS}") 0 0 / cover`,
];
const SIZE = 'width:44px;height:24px;';
const ROUND = 'border-radius:9px;';
const SHADOW = 'box-shadow:0 5px 20px rgba(0,0,0,0.4);';
const SOFT = 'text-shadow:0 1px 2px rgba(0,0,0,0.85),0 0 10px rgba(0,0,0,0.45);';
const mask = (m: string) => `mask:${m};-webkit-mask:${m};`;

const box = (css: string, ...inside: Node[]): HTMLElement => {
  const d = document.createElement('div');
  d.style.cssText = css;
  d.append(...inside);
  return d;
};
/** Inside a rounded box that cuts off what sticks out. */
const cut = (...inside: Node[]) => box(`${SIZE}${ROUND}overflow:hidden;`, ...inside);

/** How a shape is cut. */
const CUTS: ((fill: string) => HTMLElement)[] = [
  (fill) => box(`${SIZE}background:${fill}`),
  (fill) => box(`${SIZE}background:${fill};opacity:0.5`),
  (fill) => box(`${SIZE}${ROUND}background:${fill}`),
  (fill) => box(`${SIZE}${ROUND}background:${fill};opacity:0.5`),
  (fill) => cut(box(`width:60px;height:30px;background:${fill}`)),
  (fill) => cut(box(`width:60px;height:30px;background:${fill};opacity:0.5`)),
  (fill) => cut(box(`${SIZE}${ROUND}margin:6px;background:${fill}`)),
  (fill) => cut(box(`width:26px;height:14px;margin:-3px 0 0 -3px;background:${fill}`)), // across one corner only
  (fill) => box(`${SIZE}background:${fill};${mask('radial-gradient(circle,transparent 7px,#000 8px)')}`),
  (fill) => box(`${SIZE}background:${fill};${mask('linear-gradient(transparent,#000 12px)')}`),
  (fill) => box(`${SIZE}background:${fill};rotate:20deg`),
];

const NS = 'http://www.w3.org/2000/svg';
/** Curves: filled, and as a line, whole and dashed. */
function curves(css = ''): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.style.cssText = `width:24px;height:24px;overflow:visible;${css}`;
  for (let k = 0; k < 4; k++) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', k === 3 ? 'M2 2 L36 6 L20 38 Z' : `M${k * 3} 2 Q${30 - k} ${k + 4} 20 38 C4 30 ${k} 20 ${k * 3} 2Z`);
    p.setAttribute('fill', k % 2 ? 'none' : '#f7b928');
    p.setAttribute('stroke', k === 0 ? 'none' : '#fff7e6');
    p.setAttribute('stroke-width', '3');
    p.setAttribute('stroke-linecap', 'round');
    if (k === 1) p.setAttribute('stroke-dasharray', '9 5');
    svg.append(p);
  }
  return svg;
}

/** Text in every way the page shows it; `words` gets what is changed afterwards. */
function texts(words: Text[]): HTMLElement[] {
  const text = (css: string) => {
    const w = document.createTextNode('Brieltje 48');
    words.push(w);
    return box(css, w);
  };
  return [
    text(''), text('opacity:0.6'), text(SOFT), text(`${SOFT}opacity:0.6`), text('rotate:12deg'),
    // Across the round corner: well inside it the browser leaves the cut away.
    ...['', SOFT, 'opacity:0.6;', 'font-size:40px;line-height:0.9;'].map((css) => cut(text(`${css}margin:-7px 0 0 -4px`))),
    text(mask('linear-gradient(transparent,#000 12px)')), text(`${SOFT}background:rgba(13,20,48,0.6);${mask('linear-gradient(transparent,#000 12px)')}`),
    text('font-size:58px;line-height:0.9'), text(`font-size:120px;line-height:0.9;${SOFT}`),
  ];
}

/** Shadows, edges and filters. */
const edges = (): HTMLElement[] => [
  box(`${SIZE}background:#141d3a;${SHADOW}`), box(`${SIZE}${ROUND}background:#141d3a;${SHADOW}`),
  box(`${SIZE}${ROUND}background:#141d3a;box-shadow:inset 0 0 0 3px #f7b928,inset 0 1px 8px #000`),
  cut(box(`width:30px;height:16px;margin:6px;background:#1f2a52;${ROUND}${SHADOW}`)), cut(box(`width:30px;height:16px;margin:6px;background:#1f2a52;${SHADOW}`)),
  box(`${SIZE}${ROUND}border:1px solid rgba(245,239,228,0.2)`), box(`${SIZE}border:1px solid rgba(245,239,228,0.2)`), box(`${SIZE}border-left:4px solid #f7b928;background:rgba(13,20,48,0.86)`),
  cut(box(`${SIZE}${ROUND}border:2px solid rgba(245,239,228,0.2)`)), cut(curves('margin:-6px 0 0 -5px;')), cut(curves('margin:-6px 0 0 -5px;opacity:0.5')),
  box(`${SIZE}background:#f7b928;filter:brightness(1.7) drop-shadow(0 0 6px rgba(255,120,110,0.9))`), box(`${SIZE}background:#f7b928;filter:brightness(1.2)`),
];
/** A picture as an element of its own. */
const images = (): HTMLElement[] => ['', 'opacity:0.5;', ROUND, `${ROUND}opacity:0.5;`, 'rotate:20deg;', 'cut'].map((css) => {
  const i = new Image();
  i.src = DOTS;
  i.style.cssText = css === 'cut' ? 'width:26px;height:14px;margin:-3px 0 0 -3px;display:block' : `${SIZE}${css}display:block`;
  return css === 'cut' ? cut(i) : i;
});
/** What always takes the layer with curves in it. */
const bent = (): Element[] => [
  box('width:36px;height:36px;border-radius:50%;border:6px solid transparent;border-top-color:rgba(255,40,30,0.85)'),
  curves('filter:drop-shadow(0 1px 3px rgba(0,0,0,0.6))'), curves('opacity:0.5'), curves('width:120px;height:120px'), cut(curves('width:120px;height:120px;margin:-20px')), box('width:12px;height:12px;background:#11151b;clip-path:polygon(50% 0,100% 100%,50% 75%,0 100%)'),
  box(`width:40px;height:9px;background:#f7b928;${mask(`url("data:image/svg+xml,%3Csvg xmlns='${NS}' viewBox='0 0 200 20'%3E%3Cpath d='M6 13 Q100 1 194 13' fill='none' stroke='black' stroke-width='6'/%3E%3C/svg%3E") center/contain no-repeat`)}`),
];

/** The minimap's and the dials' kind: a picture turned under a round cut, lines, dashes, letters. `more`: over what stands there. */
function flat(c: HTMLCanvasElement, more: boolean): void {
  const g = c.getContext('2d');
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 300;
  const s = stamp.getContext('2d');
  if (!g || !s) return;
  s.fillStyle = '#40603a';
  s.fillRect(0, 0, 300, 300);
  if (!more) g.clearRect(0, 0, 360, 360);
  g.save();
  g.translate(180, 180);
  g.rotate(0.4);
  g.drawImage(stamp, -100, -100, 200, 200);
  g.globalAlpha = 0.6;
  g.drawImage(stamp, -90, -90, 180, 180);
  g.globalAlpha = 1;
  g.beginPath();
  g.arc(0, 0, 170, 0, 7);
  g.clip();
  g.drawImage(stamp, -200, -200, 400, 400);
  g.strokeStyle = '#f7b928';
  g.lineWidth = 5;
  for (const dash of [[], [12, 8]]) {
    g.setLineDash(dash);
    g.beginPath();
    g.moveTo(-120, -80);
    g.quadraticCurveTo(20, 60, 130, 20);
    g.stroke();
  }
  g.fillStyle = '#fff7e6';
  g.beginPath();
  g.moveTo(0, -20);
  g.lineTo(14, 16);
  g.lineTo(-14, 16);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillRect(20, 20, 30, 12);
  g.font = '700 22px sans-serif';
  g.fillText('N', 0, -120);
  g.restore();
}

/** `n` pictures further, or half a second in a tab that isn't drawn. */
const pictures = (n: number) => new Promise<void>((ok) => {
  const next = () => (n-- > 0 ? requestAnimationFrame(next) : ok());
  next();
  setTimeout(ok, 500);
});

/** All of them drawn, a layer of samples at a time, and gone. */
export async function firstPaint(): Promise<void> {
  const words: Text[] = [];
  /** A layer of its own; `bend`: with curves beside every sample. */
  const layer = (bend: boolean, inside: Element[]) =>
    box('position:absolute;left:0;top:0;will-change:transform;display:flex;flex-wrap:wrap;gap:3px;width:900px;height:260px;align-content:flex-start;overflow:hidden', ...(bend ? inside.flatMap((e) => [e, curves()]) : inside));
  const layers = (bend: boolean) => [...CUTS.map((how) => layer(bend, FILLS.map(how))), layer(bend, edges()), layer(bend, images()), layer(bend, texts(words))];
  const root = box("position:fixed;inset:0;z-index:2147483000;opacity:0.01;pointer-events:none;overflow:hidden;contain:strict;font:700 16px/1.2 var(--font, sans-serif);color:#fff7e6");
  root.setAttribute('aria-hidden', 'true');
  root.inert = true;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 360;
  canvas.style.cssText = 'position:absolute;left:0;top:0;width:60px;height:60px';
  document.body.append(root);
  for (const l of layers(false)) {
    root.append(l);
    await pictures(2);
  }
  flat(canvas, false);
  root.append(...layers(true), layer(true, bent()), canvas); // all in one picture: apart they hold too few curves for it
  await pictures(4);
  // And changed in place, as a line of text or a dial is.
  for (const w of words) w.data = 'Brieltje 49';
  flat(canvas, true);
  await pictures(4);
  root.remove();
}
