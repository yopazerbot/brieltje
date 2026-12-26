/**
 * Things to do (Yoshi, 12 Dec 2026: "after they have spawned, I want to show some kind of a screen that explains all
 * the stuff they can do in the game"): a board of tiles, each a picture from the game, where it is, and a few short
 * tips with the keys of the way you play. A tile with a place has "Show the way": the big map's waypoint is set there
 * and the minimap draws the road to it, as an open world game does from its activity list.
 *
 * It opens with J, or the menu's "Things to do" button; a small line says so on the first visits (ui/firstSteps.ts).
 * It never opens by itself any more (24 Dec 2026). Esc, J, ○ (B) or Options closes it; the D-pad moves between its
 * buttons and ✕ (A) presses one (ui/padNav.ts on the board).
 *
 * This module, its styles and its pictures load only when the board first opens (a dynamic import in main.ts, the
 * pictures as <img> made then), so a phone's start carries none of it. Every text goes in with textContent.
 */
import './thingsBoard.css';
import { onPadLabels } from '../controls/padFamily';
import { onLang, t, type Key } from '../i18n';
import { key, type Action, type Control } from '../shortcuts';
import { marketNow, seasonNow } from '../world/season';
import { onDevice } from '../world/goals';
import { COURSE } from '../world/jumpPlace';
import { PadNav } from './padNav';

/** A tip: plain text, or a key (by its action, or a held one) with what it does. */
type Tip = { text: string; key?: string };

/** A text without {placeholders}: a tile's title and its place. */
type Plain = { [K in Key]: Parameters<typeof t<K>>['length'] extends 1 ? K : never }[Key];

interface Tile {
  id: string;
  title: Plain;
  where: Plain;
  lead: () => string;
  tips: (c: Control) => Tip[];
  /** Where "Show the way" sets the waypoint (model x, z), or none */
  way?: { x: number; z: number };
  /** Its picture (public/things/), when it isn't named after it */
  picture?: () => string;
  /** Whether it is on the board today (the Christmas market); always without */
  on?: () => boolean;
}

const k = (a: Action, c: Control) => key(a, c);

const TILES: Tile[] = [
  {
    id: 'zombies', title: 'todo.zombies.title', where: 'todo.zombies.where', lead: () => t('todo.zombies.lead'),
    tips: (c) => [{ key: k('menu', c), text: t('todo.zombies.solo') }, { text: t('todo.zombies.together') }, { text: t('todo.zombies.coins') }],
  },
  {
    id: 'market', title: 'todo.market.title', where: 'todo.market.where', lead: () => t('todo.market.lead'),
    tips: (c) => [{ key: k('use', c), text: t('todo.market.order') }, { text: t('todo.market.carry') }, { text: t('todo.market.until') }],
    way: { x: 520.5, z: -765.5 }, // before the stalls (shared/christmasMarket.mjs CHALETS)
    on: marketNow,
  },
  {
    id: 'roofs', title: 'todo.roofs.title', where: 'todo.roofs.where', lead: () => t('todo.roofs.lead'),
    tips: () => [{ text: t('todo.roofs.single') }, { text: t('todo.roofs.slide') }],
    way: { x: 507.3, z: -774.2 }, // the foot of the long house's ladder (shared/roofways.json)
  },
  {
    id: 'church', title: 'todo.church.title', where: 'todo.church.where', lead: () => t('todo.church.lead'),
    tips: (c) => {
      const tips: Tip[] = [{ key: k('use', c), text: t('todo.church.candle') }, { text: t('todo.church.tower') }];
      if (seasonNow().christmas) tips.push({ text: t('todo.church.crib') });
      return tips;
    },
    way: { x: 537.2, z: -733 }, // before its front door
  },
  {
    id: 'race', title: 'todo.race.title', where: 'todo.race.where', lead: () => t('todo.race.lead'),
    tips: (c) => [
      { text: t('todo.race.foot') }, { text: t('todo.race.bike') }, { text: t('todo.race.car') },
      c === 'touch' ? { text: t('todo.race.startTouch') } : { key: k('race', c), text: t('todo.race.start') },
    ],
    way: { x: 542, z: -762 }, // the walking route's gate (shared/routes.json foot)
  },
  {
    id: 'jumps', title: 'todo.jumps.title', where: 'todo.jumps.where', lead: () => t('todo.jumps.lead'),
    tips: (c) => [
      { text: t('todo.jumps.horse') }, { key: k('jump', c), text: t('todo.jumps.jump') },
      c === 'touch' ? { text: t('todo.jumps.startTouch') } : { key: k('race', c), text: t('todo.jumps.start') },
      { text: t('todo.jumps.size') },
    ],
    way: { x: Math.round(COURSE.gate.x), z: Math.round(COURSE.gate.z) }, // its way in (shared/jumping.json)
  },
  {
    id: 'track', title: 'todo.track.title', where: 'todo.track.where', lead: () => t('todo.track.lead'),
    tips: (c) => [
      { key: k('use', c), text: t('todo.track.ride') }, { text: t('todo.track.two') }, { text: t('todo.track.jumps') },
      c === 'touch' ? { text: t('todo.race.startTouch') } : { key: k('race', c), text: t('todo.track.race') },
    ],
    way: { x: -323.6, z: -113.9 }, // between the bikes' deck and the quads (shared/trail.mjs)
  },
  {
    id: 'gnome', title: 'todo.gnomes.title', where: 'todo.gnomes.where',
    lead: () => t('todo.gnomes.lead', { total: onDevice().total }),
    tips: () => {
      const { found, total } = onDevice();
      const tips: Tip[] = [{ text: t('todo.gnomes.walk') }, { text: t('todo.gnomes.gold') }];
      if (found > 0) tips.push({ text: t('todo.gnomes.found', { n: found, total }) });
      tips.push({ text: t('todo.gnomes.hearts') }); // the hearts to find (src/hearts.ts): all over the map as well
      return tips;
    },
  },
  {
    id: 'heli', title: 'todo.heli.title', where: 'todo.heli.where', lead: () => t('todo.heli.lead'),
    tips: (c) => [
      { text: t('todo.heli.spots') },
      { key: k('use', c), text: t('todo.heli.in') },
      { key: t('key.hold', { key: k('heliUp', c) }), text: t('todo.heli.start') },
      { key: k('jump', c), text: t('todo.heli.base') },
    ],
    way: { x: -32, z: -8 }, // the pad by the main house (shared/heli.json)
  },
  {
    id: 'spirit', title: 'todo.spirit.title', where: 'todo.spirit.where', lead: () => t('todo.spirit.lead'),
    tips: () => [{ text: t('todo.spirit.find') }, { text: t('todo.spirit.mode') }, { text: t('todo.spirit.fight') }, { text: t('todo.spirit.prize') }],
    way: { x: -46.5, z: 479 }, // the sign on the lane (shared/brookSpirit.json sign)
  },
  {
    id: 'sparrenhof', title: 'todo.sparrenhof.title', where: 'todo.sparrenhof.where', lead: () => t('todo.sparrenhof.lead'),
    tips: () => [{ text: t('todo.sparrenhof.party') }, { text: t('todo.sparrenhof.play') }, { text: t('todo.sparrenhof.out') }],
    way: { x: 655.4, z: 953.7 }, // before its front door
  },
  {
    id: 'cafe', title: 'todo.cafe.title', where: 'todo.cafe.where', lead: () => t('todo.cafe.lead'),
    tips: () => [],
    way: { x: 551.9, z: -759.8 }, // before its front door
  },
  {
    id: 'pool', title: 'todo.pool.title', where: 'todo.pool.where', lead: () => t('todo.pool.lead'),
    tips: (c) => [{ key: k('use', c), text: t('todo.pool.play') }, { text: t('todo.pool.friends') }, { text: t('todo.pool.hall') }],
    way: { x: 542.8, z: -725.9 }, // before the front door of the café across from the church door
  },
  {
    id: 'lan', title: 'todo.lan.title', where: 'todo.lan.where', lead: () => t('todo.lan.lead'),
    tips: (c) => [{ key: k('use', c), text: t('todo.lan.sit') }, { text: t('todo.lan.night') }, { text: t('todo.lan.shut') }],
    way: { x: 485.4, z: -798.2 }, // before the hall's front door, on the lane (tools/lan_hall_plan.py)
  },
  {
    id: 'paintball', title: 'todo.paintball.title', where: 'todo.paintball.where', lead: () => t('todo.paintball.lead'),
    tips: (c) => [{ key: k('menu', c), text: t('todo.paintball.how') }, { text: t('todo.paintball.sticks') }],
  },
  {
    id: 'square', title: 'todo.square.title', where: 'todo.square.where',
    lead: () => t(seasonNow().christmas ? 'todo.square.leadXmas' : 'todo.square.lead'),
    tips: () => {
      const s = seasonNow();
      const tips: Tip[] = [];
      if (s.christmas) tips.push({ text: t(marketNow() ? 'todo.square.xmas' : 'todo.square.tree') });
      if (s.santa) tips.push({ text: t('todo.square.santa') });
      if (s.christmas) tips.push({ text: t('todo.square.baubles') });
      tips.push({ text: t('todo.square.cafe') }, { text: t('todo.square.board') });
      return tips;
    },
    way: { x: 538, z: -775 }, // the church's portal (shared/portals.mjs)
    picture: () => (seasonNow().christmas ? 'square-christmas' : 'square'),
  },
  {
    id: 'playground', title: 'todo.school.title', where: 'todo.school.where', lead: () => t('todo.school.lead'),
    tips: () => [{ text: t('todo.school.tower') }, { text: t('todo.school.ball') }, { text: t('todo.school.calm') }],
    way: { x: 463.5, z: -809 }, // the school's portal
  },
  {
    id: 'ride', title: 'todo.ride.title', where: 'todo.ride.where', lead: () => t('todo.ride.lead'),
    tips: (c) => [
      { key: k('use', c), text: t('todo.ride.use') },
      { text: t('todo.ride.horses') },
      { text: t('todo.ride.portal') },
      { key: k('map', c), text: t('todo.ride.map') },
    ],
  },
];

export class ThingsBoard {
  open = false;
  /** Opened from the menu: it lies over the menu, and closing it leaves the menu as it was. */
  fromMenu = false;
  /** When it closed (performance.now()): the Esc or ○ that closed it must not open or close the menu too. */
  closedAt = -1e9;
  /** Closed; `click`: by a click or tap (the mouse can be captured again then). */
  onClose: (click: boolean) => void = () => {};
  /** "Show the way" to (x, z), by the tile's title. */
  onWay: (x: number, z: number, title: string) => void = () => {};
  private root = document.createElement('div');
  private grid = document.createElement('div');
  private hint = document.createElement('p');
  private control: Control = 'kbm';
  private nav = new PadNav(() => (this.open ? this.root : null));

  constructor() {
    this.root.id = 'things';
    this.root.className = 'hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'things-title');
    document.body.append(this.root);
    // Esc closes it before the game's own Esc (the menu) hears it.
    window.addEventListener('keydown', (e) => {
      if (!this.open || e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      this.close(false);
    }, true);
    // A click on the dimmed edge round the board closes it too.
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close(true);
    });
    onLang(() => this.open && this.build());
    onPadLabels(() => this.open && this.build());
  }

  show(control: Control, fromMenu = false): void {
    this.control = control;
    this.fromMenu = fromMenu;
    this.build();
    this.open = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.root.classList.remove('hidden');
    this.root.classList.toggle('touch', control === 'touch');
    this.grid.scrollTop = 0;
    this.grid.scrollLeft = 0;
    this.nav.reset();
    if (control === 'pad') this.nav.focus(this.root.querySelector<HTMLElement>('#things-close'));
    else if (control === 'kbm') this.root.querySelector<HTMLElement>('#things-close')?.focus({ preventScroll: true });
  }

  close(click: boolean): void {
    if (!this.open) return;
    this.open = false;
    this.closedAt = performance.now();
    this.nav.reset();
    this.root.classList.add('hidden');
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.onClose(click);
  }

  /**
   * A controller while it shows (main.ts, every frame): the D-pad or stick moves between the buttons, ✕ presses the
   * one with the focus, ○ or Options closes.
   */
  pad(p: { navX: number; navY: number; confirmPressed: boolean; deletePressed: boolean; menuPressed: boolean }): void {
    if (!this.open) return;
    if (p.deletePressed || p.menuPressed) return this.close(false);
    if (p.navX || p.navY) this.nav.step(p.navX, p.navY);
    else if (p.confirmPressed) this.nav.press();
  }

  /** The board for the way you play and the language, made new (text only, with textContent). */
  private build(): void {
    const c = this.control;
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text) e.textContent = text;
      return e;
    };
    const panel = el('div', 'things-panel');
    const head = el('header', 'things-head');
    const title = el('h2', '', t('todo.title'));
    title.id = 'things-title';
    const x = el('button', 'things-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', t('todo.close'));
    x.tabIndex = -1; // the controller and Tab go to the buttons below; a mouse still has it
    x.addEventListener('click', () => this.close(true));
    head.append(title, el('p', 'things-sub', t('todo.sub')), x);

    this.grid = el('div', 'things-grid');
    for (const tile of TILES) {
      if (tile.on && !tile.on()) continue;
      const card = el('article', 'things-tile');
      card.dataset.tile = tile.id;
      const pic = el('div', 'things-pic');
      const img = el('img');
      img.src = `/things/${tile.picture?.() ?? tile.id}.webp`;
      img.alt = '';
      img.width = 480;
      img.height = 300;
      img.decoding = 'async';
      img.loading = 'lazy';
      pic.append(img, el('span', 'things-where', t(tile.where)));
      const body = el('div', 'things-body');
      body.append(el('h3', '', t(tile.title)), el('p', 'things-lead', tile.lead()));
      const list = el('ul', 'things-tips');
      for (const tip of tile.tips(c)) {
        const li = el('li', tip.key ? 'has-key' : '');
        if (tip.key) li.append(el('kbd', '', tip.key));
        li.append(el('span', '', tip.text));
        list.append(li);
      }
      if (list.childElementCount) body.append(list);
      if (tile.way) {
        const way = el('button', 'things-way');
        way.type = 'button';
        way.append(el('span', 'things-pin'), el('span', '', t('todo.way')));
        const { x: wx, z: wz } = tile.way;
        way.addEventListener('click', () => {
          this.onWay(wx, wz, t(tile.title));
          this.close(true);
        });
        body.append(way);
      }
      card.append(pic, body);
      this.grid.append(card);
    }

    const foot = el('footer', 'things-foot');
    this.hint = el('p', 'things-hint', c === 'pad' ? t('todo.padHint', { a: key('jump', 'pad'), b: key('down', 'pad') }) : c === 'kbm' ? t('todo.keyHint', { key: key('things', 'kbm') }) : '');
    const close = el('button', 'things-close', t('todo.close'));
    close.type = 'button';
    close.id = 'things-close';
    close.addEventListener('click', () => this.close(true));
    const notes = el('div', 'things-notes');
    notes.append(this.hint);
    const buttons = el('div', 'things-buttons');
    buttons.append(close);
    foot.append(notes, buttons);

    panel.append(head, this.grid, foot);
    this.root.replaceChildren(panel);
  }
}
